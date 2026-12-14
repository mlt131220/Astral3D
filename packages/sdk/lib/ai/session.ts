import { App, Hooks } from "@astral3d/engine";
import { sceneContext } from "./tools";
import { AiClient } from "./client";
import { runBatch } from "./executor";
import { checkFile, encodeAttachments } from "./attachments";
import type {
	AssistantOptions,
	AssistantState,
	Continuation,
	Job,
	MessageOptions,
	PendingFile,
	Phase,
	Retry,
	ToolCall,
	TurnInput,
	UserMessage,
} from "../../types/AI";

/** 创建独立会话，使用当前 App 场景。宿主退出时调用 dispose 释放信号与请求。 */
export function createAssistant(options: AssistantOptions = {}) {
	const client = new AiClient(options.baseUrl ?? "/api/ai");
	const state: AssistantState = { phase: "Ready", messages: [], busy: false, ready: false, error: "" };
	const drafts = new Map<string, string>();
	const executed = new Set<string>();
	let controller = new AbortController();
	let sessionId: Promise<string> = Promise.resolve(crypto.randomUUID());
	let temporaryId = crypto.randomUUID();
	let sceneId = App.scene.uuid;
	let currentProject = project();
	const queue: Job[] = [];
	let replyIndex = 0;
	let running: Promise<void> | undefined;
	let retry: Retry | undefined;

	function project() {
		return String(App.project.getKey("sceneInfo.id") || temporaryId);
	}

	function update(phase: Phase, error = "") {
		state.phase = phase;
		state.busy = !["Ready", "Stopped", "Failed", "Completed"].includes(phase);
		state.error = error;
		state.retry = phase === "Failed" ? retry?.kind : undefined;
		options.onChange?.({ ...state });
	}

	/** 取消请求并丢弃未完成批次，保留已执行的场景编辑。 */
	function clear() {
		controller.abort();
		controller = new AbortController();
		sessionId = Promise.resolve(crypto.randomUUID());
		drafts.clear();
		executed.clear();
		state.messages = [];
		queue.length = 0;
		retry = undefined;
		options.onClear?.();
		update("Ready");
	}

	function sceneChanged() {
		temporaryId = crypto.randomUUID();
		sceneId = App.scene.uuid;
		currentProject = project();
		clear();
	}

	function checkScene() {
		if (sceneId !== App.scene.uuid || currentProject !== project()) sceneChanged();
	}

	Hooks.useAddSignal("sceneCleared", sceneChanged);
	Hooks.useAddSignal("sceneGraphChanged", checkScene);

	/** 解除与当前视口的关联，停止会话。 */
	function dispose() {
		Hooks.useRemoveSignal("sceneCleared", sceneChanged);
		Hooks.useRemoveSignal("sceneGraphChanged", checkScene);
		client.dispose();
		state.ready = false;
		clear();
	}

	function fail(cause: unknown, signal: AbortSignal) {
		if (!signal.aborted) update("Failed", cause instanceof Error ? cause.message : String(cause));
	}

	/** 查询模型能力并注册这份 SDK 的工具清单。 */
	async function connect() {
		if (state.busy) return;
		const previous = state.phase;
		state.ready = false;
		const { signal } = controller;
		update("Connecting");
		try {
			const capabilities = await client.connect();
			if (signal.aborted) return;
			state.capabilities = capabilities;
			state.ready = true;
			update(previous === "Completed" || previous === "Stopped" ? previous : "Ready");
		} catch (cause) {
			if (signal.aborted) return;
			state.ready = false;
			fail(cause, signal);
		}
	}

	async function perform(calls: ToolCall[], signal: AbortSignal) {
		const responseId = calls[0].responseId;
		if (executed.has(responseId)) throw Error("该批次已经执行，拒绝重复操作");
		executed.add(responseId);
		update("Executing");
		const results = await runBatch(calls, signal, drafts);
		signal.throwIfAborted();
		return { responseId, results };
	}

	async function converse(data: TurnInput, signal: AbortSignal) {
		const id = await sessionId;
		for (;;) {
			signal.throwIfAborted();
			if ("responseId" in data) {
				retry = { kind: "result", batch: data };
				update("Returning results");
			}
			const last = state.messages[replyIndex];
			let answer = last?.role === "assistant" ? last : undefined;
			const calls = await client.stream(
				id,
				data,
				signal,
				text => {
					if (signal.aborted || !text) return;
					if (!answer) {
						answer = { role: "assistant", text };
						// 各轮回答按顺序插入后续排队的用户消息之前。
						state.messages.splice(replyIndex, 0, answer);
					}
					answer.text = text;
					update("Generating");
				},
				() => {
					if (!signal.aborted) update("Generating");
				}
			);
			checkScene();
			signal.throwIfAborted();
			retry = undefined;
			if (!calls.length) return;
			data = await perform(calls, signal);
			if (answer) replyIndex++;
		}
	}

	function discardQueue() {
		for (const job of queue) job.message.status = "Not sent";
		queue.length = 0;
	}

	// 同一会话串行处理指令，每条消息执行前读取上一条实际修改后的场景。
	async function run(batch?: Continuation) {
		const { signal } = controller;
		update(batch ? "Returning results" : "Connecting");
		try {
			if (batch) await converse(batch, signal);
			while (!signal.aborted && queue.length) {
				const { message, messageId, input } = queue.shift()!;
				replyIndex = state.messages.indexOf(message) + 1;
				message.status = undefined;
				const { files = [], screenshot = false } = input;
				retry = { kind: "message", messageId, message, files: files.map(file => file.name) };
				update("Connecting");
				const selected: PendingFile[] = files.map(file => ({ file, mimeType: checkFile(file, state.capabilities) }));
				const attachments = await encodeAttachments(selected, screenshot, state.capabilities, signal);
				signal.throwIfAborted();
				checkScene();
				signal.throwIfAborted();
				const context = { ...sceneContext(), projectId: currentProject, sceneId };
				await converse({ messageId, message: message.text, sceneContext: context, ...attachments }, signal);
			}
			if (!signal.aborted) update("Completed");
		} catch (cause) {
			if (signal.aborted) return;
			discardQueue();
			fail(cause, signal);
		}
	}

	/** 立即显示新消息，若上一条尚未完成则按发送顺序排队。 */
	async function send(text: string, input: MessageOptions = {}) {
		text = text.trim();
		if (!text || !state.ready || state.retry === "result") return;
		checkScene();
		const files = input.files?.map(file => file.name) ?? [];
		if (input.screenshot) files.unshift("viewport");
		const message: UserMessage = { role: "user", text, files };
		state.messages.push(message);
		queue.push({ message, messageId: crypto.randomUUID(), input });
		options.onSubmitted?.();
		if (state.busy) {
			message.status = "Queued";
			update(state.phase);
		} else {
			running = run();
		}
		return running;
	}

	/** 停止当前请求和后续排队任务，保留对话、脚本草稿及已经完成的编辑。 */
	function stop() {
		if (!state.busy || !state.ready) return;
		controller.abort();
		controller = new AbortController();
		discardQueue();
		retry = undefined;
		// 先释放服务端未完成的调用。断网时启用新会话，避免迟到的旧批次阻塞后续指令。
		sessionId = sessionId.then(id => client.stop(id)).catch(() => crypto.randomUUID());
		update("Stopped");
	}

	/** 重试消息时重新读取附件和场景。回传失败时只能补交原结果。 */
	async function resend(input: MessageOptions = {}) {
		if (state.busy || !retry || !state.ready) return;
		if (retry.kind === "result") {
			running = run(retry.batch);
		} else {
			if (retry.files.some(name => !input.files?.some(file => file.name === name))) {
				update("Failed", "请重新选择原附件 " + retry.files.join("、"));
				return;
			}
			queue.push({ message: retry.message, messageId: retry.messageId, input });
			options.onSubmitted?.();
			running = run();
		}
		return running;
	}

	return { state, connect, clear, send, stop, resend, dispose };
}
