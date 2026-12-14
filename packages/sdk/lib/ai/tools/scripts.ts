import { AddScriptCommand, App, RemoveScriptCommand, Script, SetScriptValueCommand } from "@astral3d/engine";
import type { Object3D } from "three";
import type { Args, Executor, ResourceRef, ToolOutput } from "../../../types/AI";
import { manifest } from "../client";
import { execute, refOf, visit } from "./scene";
import { cleanup, validate } from "./scriptValidation";

const scriptApi = manifest.get("listScriptApi")!.scriptApi!;

export const listScriptApi: Executor = () => ({
	success: true,
	message: "使用模板中的同步函数声明形式，事件参数名称及顺序见 events。",
	...scriptApi,
	thisBinding: "当前挂载对象 Object3D",
	template: Script.Source,
	cleanup,
	details: "delta 为秒。afterAnimation 可调用 toBeRender(true) 请求绘制。onPick 和 onDoubleClick 只收到本对象的交点。loaded 仅在场景加载完成时触发。",
});

export const validateScriptAsset: Executor = ({ source }) => validate(source, scriptApi);

export const upsertScriptAsset: Executor = ({ name, source }, signal, drafts) => {
	const result = validate(source, scriptApi);
	if (!result.success) return result;
	signal.throwIfAborted();
	drafts.set(name, source);
	return { ...result, message: "已写入当前会话草稿，调用 attachScriptToTargets 后才更新对象并随场景保存", scriptIds: [name] };
};

function bind({ name, targetIds }: Args, signal: AbortSignal, attach: boolean, drafts: Map<string, string>): ToolOutput {
	const missing = new Set<string>(targetIds);
	const targets: Object3D[] = [];
	const sources = new Set<string>();
	let source = attach ? drafts.get(name) : undefined;
	visit(object => {
		if (missing.delete(object.uuid)) targets.push(object);
		if (!attach || source) return;
		const script = App.scripts[object.uuid]?.find(item => item.name === name);
		if (script) sources.add(script.source);
	});
	if (missing.size)
		return {
			success: false,
			reason: "OBJECT_NOT_FOUND",
			message: "存在无效目标，未修改任何脚本",
			missing: [...missing],
		};
	if (attach) {
		if (!source && sources.size === 1) source = sources.values().next().value;
		if (!source)
			return {
				success: false,
				reason: "SCRIPT_NOT_FOUND",
				message: "未找到唯一脚本来源，请先调用 upsertScriptAsset 写入草稿",
			};
		const result = validate(source, scriptApi);
		if (!result.success) return result;
	}

	const updatedRefs: ResourceRef[] = [];
	for (const object of targets) {
		const existing = App.scripts[object.uuid]?.find(item => item.name === name);
		if (source === undefined) {
			if (!existing) continue;
			execute(new RemoveScriptCommand(object, existing), signal);
		} else if (existing) {
			if (existing.source === source) continue;
			execute(new SetScriptValueCommand(object, existing, "source", source), signal);
		} else {
			execute(new AddScriptCommand(object, { name, source }), signal);
		}
		updatedRefs.push(refOf(object));
	}
	const affectedNodeIds = updatedRefs.map(item => item.id);
	return {
		success: true,
		message: `已${attach ? "挂载或更新" : "卸载"} ${updatedRefs.length} 个对象的脚本`,
		updatedRefs,
		affectedNodeIds,
		scriptIds: affectedNodeIds.map(id => id + ":" + name),
	};
}

export const attachScriptToTargets: Executor = (args, signal, drafts) => bind(args, signal, true, drafts);
export const detachScriptFromTargets: Executor = (args, signal, drafts) => bind(args, signal, false, drafts);
