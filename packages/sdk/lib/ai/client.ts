import meta from "./generated/meta.json";
import callableManifest from "./generated/callableManifest.json";
import { loadFullManifest } from "./sdkKnowledge";
import type { Capabilities, ToolCall, ToolDefinition, TurnInput } from "../../types/AI";

export const version = meta.aiArtifactVersion;
export const manifest: ReadonlyMap<string, ToolDefinition> = new Map((callableManifest as ToolDefinition[]).map(tool => [tool.name, tool]));

function missingVersion(error: unknown) {
	return error instanceof AiError && error.status === 404 && error.code === "AI_ARTIFACT_NOT_FOUND";
}

async function request(url: string, signal: AbortSignal, body?: object) {
	const response = await fetch(url, {
		method: body ? "POST" : "GET",
		headers: body ? { "Content-Type": "application/json" } : undefined,
		body: body && JSON.stringify(body),
		cache: "no-store",
		signal,
	});
	if (!response.ok) {
		const error = await response.json().catch(() => ({}));
		throw new AiError(error.message || "请求失败 HTTP " + response.status, error.code, response.status);
	}
	return response;
}

export class AiClient {
	private readonly lifetime = new AbortController();
	private registration?: Promise<void>;

	constructor(private readonly baseUrl: string) {}

	dispose() {
		this.lifetime.abort();
	}

	private async json(path: string, body?: object) {
		const response = await request(this.baseUrl + "/" + path, this.lifetime.signal, body);
		return response.json();
	}

	private async register() {
		const register = () => this.json("artifacts/register", { aiArtifactVersion: version });
		try {
			await register();
		} catch (error) {
			if (!missingVersion(error)) throw error;
			const [fullManifest, { default: ragNdjson }] = await Promise.all([loadFullManifest(), import("./generated/rag.ndjson?raw")]);
			await this.json("artifacts/publish", { aiArtifactVersion: version, fullManifest, callableManifest, ragNdjson, meta });
			await register();
		}
	}

	private ensureRegistered() {
		this.registration ??= this.register().catch(error => {
			this.registration = undefined;
			throw error;
		});
		return this.registration;
	}

	async connect() {
		const [, capabilities] = await Promise.all([
			this.ensureRegistered(),
			this.json("capabilities").catch(error => {
				if (error.status === 401) throw error;
				return undefined;
			}) as Promise<Capabilities | undefined>,
		]);
		return capabilities;
	}

	async stop(sessionId: string): Promise<string> {
		const result = await this.json("chat/stop", { sessionId, aiArtifactVersion: version });
		return result.sessionId;
	}

	async stream(sessionId: string, input: TurnInput, signal: AbortSignal, update: (text: string) => void, generating: () => void) {
		const path = "responseId" in input ? "tool-result/stream" : "stream";
		const send = () => request(this.baseUrl + "/chat/" + path, signal, { sessionId, aiArtifactVersion: version, ...input });
		const registered = this.registration;
		let response;
		try {
			response = await send();
		} catch (error) {
			// 已打开的页面可能遇到 Redis 淘汰。只在流开始前明确缺版本时恢复一次，沿用原消息标识。
			if (!missingVersion(error)) throw error;
			signal.throwIfAborted();
			if (this.registration === registered) this.registration = undefined;
			await this.ensureRegistered();
			signal.throwIfAborted();
			response = await send();
		}
		if (!response.body || !response.headers.get("content-type")?.includes("text/event-stream")) {
			throw new AiError("服务端未返回事件流");
		}
		return readTurn(response.body, sessionId, version, update, generating);
	}
}

class AiError extends Error {
	code: string;
	status: number;

	constructor(message: string, code = "AI_STREAM_ERROR", status = 0) {
		super(message);
		this.code = code;
		this.status = status;
	}
}

async function* events(stream: ReadableStream<Uint8Array>) {
	const reader = stream.getReader();
	const decoder = new TextDecoder("utf-8", { fatal: true });
	let buffer = "";
	let name = "";
	let data: string[] = [];
	try {
		for (;;) {
			const { done, value } = await reader.read();
			buffer += decoder.decode(value, { stream: !done });
			// 跨块的 CRLF 只算一个换行，尾帧可能没有空行。
			if (done) buffer += "\n\n";
			const end = !done && buffer.endsWith("\r") ? buffer.length - 1 : buffer.length;
			const lines = buffer.slice(0, end).split(/\r\n|\r|\n/);
			buffer = lines.pop()! + buffer.slice(end);
			for (const line of lines) {
				if (!line) {
					if (data.length) yield { name, data: JSON.parse(data.join("\n")) };
					name = "";
					data = [];
				} else if (line.startsWith("event:")) name = line.slice(6).trim();
				else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
			}
			if (done) break;
		}
	} finally {
		await reader.cancel().catch(() => {});
		reader.releaseLock();
	}
}

async function readTurn(stream: ReadableStream<Uint8Array>, sessionId: string, version: string, update: (text: string) => void, generating: () => void) {
	const calls = new Map<string, ToolCall>();
	let responseId = "";
	let answer = "";
	let terminal = "";
	let meta = false;
	for await (const { name, data } of events(stream)) {
		if (name === "error") throw new AiError(data.message || "模型请求失败", data.code);
		if (terminal) throw new AiError("结束事件后收到了额外数据");
		switch (name) {
			case "meta":
				if (meta || data.sessionId !== sessionId || !data.requestId || !data.traceId || !data.turnType) {
					throw new AiError("会话标识错误或缺少请求信息");
				}
				meta = true;
				break;
			case "status":
				if (data.phase) generating();
				break;
			case "assistant_delta":
			case "assistant_done":
				if (typeof (name === "assistant_delta" ? data.delta : data.text) !== "string") throw new AiError("回答格式异常");
				answer = name === "assistant_delta" ? answer + data.delta : data.text;
				update(answer);
				break;
			case "tool_calls":
				if (!Array.isArray(data) || !data.length) throw new AiError("工具批次为空");
				for (const call of data) {
					if (call?.manifestVersion !== version) throw new AiError("工具清单版本不匹配");
					if (
						![call.responseId, call.callId, call.name].every(s => typeof s === "string" && s.trim()) ||
						(responseId && responseId !== call.responseId) ||
						!call.arguments ||
						typeof call.arguments !== "object" ||
						Array.isArray(call.arguments)
					)
						throw new AiError("工具调用不完整或混入了其他批次");
					responseId = call.responseId;
					const prior = calls.get(call.callId);
					if (prior && JSON.stringify(prior) !== JSON.stringify(call)) throw new AiError("同一调用包含不同参数");
					calls.set(call.callId, call);
				}
				break;
			case "done":
				terminal = data.terminalState;
				break;
		}
	}
	if (!meta || terminal !== (calls.size ? "awaiting_tool_result" : "completed")) {
		throw new AiError("连接中断或批次不完整，本批工具未执行");
	}
	return [...calls.values()];
}
