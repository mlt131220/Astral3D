import Ajv from "ajv";
import { App } from "@astral3d/engine";
import { manifest, version } from "./client";
import { invokeSdk } from "./engine";
import { executors } from "./tools";
import { inScene } from "./tools/scene";
import type { ToolCall, ToolOutput, ToolResult } from "../../types/AI";

const ajv = new Ajv({ ownProperties: true, strictRequired: false });
const validators = new Map([...manifest].map(([name, tool]) => [name, ajv.compile(tool.parameters)]));

function fail(reason: string, message: string): ToolOutput {
	return { success: false, reason, message };
}

async function execute(call: ToolCall, signal: AbortSignal, drafts: Map<string, string>): Promise<ToolOutput> {
	const tool = manifest.get(call.name);
	if (call.manifestVersion !== version) return fail("VERSION_MISMATCH", "工具版本不匹配");
	if (!tool?.enabled) return fail("UNKNOWN_TOOL", "工具未开放");
	if (tool.preconditions.includes("selection") && !inScene(App.selected)) return fail("NO_SELECTION", "请先选中场景对象");
	const params = { ...tool.defaults, ...call.arguments };
	const validate = validators.get(call.name)!;
	if (!validate(params)) return fail("INVALID_ARGUMENTS", "参数不符合工具定义，" + ajv.errorsText(validate.errors));
	const output = await (tool.dispatch === "sdk" ? invokeSdk(tool, params, signal) : executors[tool.name](params, signal, drafts));
	const content = JSON.stringify(output);
	if (new TextEncoder().encode(content).length <= 32 * 1024) return output;
	return {
		success: output.success,
		message: output.message.slice(0, 256) + "，返回内容过长，请缩小查询范围",
		reason: output.reason,
		truncated: true,
		affectedNodeIds: output.affectedNodeIds?.slice(0, 10),
	};
}

/** 按模型调用顺序执行。跨批次的脚本草稿仅属于当前会话。 */
export async function runBatch(calls: ToolCall[], signal: AbortSignal, drafts = new Map<string, string>()) {
	const results: ToolResult[] = [];
	for (const call of calls) {
		signal.throwIfAborted();
		let output: ToolOutput;
		try {
			output = await execute(call, signal, drafts);
		} catch (error) {
			signal.throwIfAborted();
			output = fail("EXECUTION_FAILED", error instanceof Error ? error.message.slice(0, 256) : "执行失败");
		}
		results.push({ callId: call.callId, toolName: call.name, output });
	}
	return results;
}
