import { App, RemoveObjectCommand } from "@astral3d/engine";
import { callThreeMethod } from "../engine";
import type { Executor } from "../../../types/AI";
import { searchSdkApi } from "../sdkKnowledge";
import { execute, focus, inspect, list, onObject } from "./scene";
import { createCamera, createLight, createPrimitive, move, replaceGeometry, setCameraView, setMaterial, setTransform } from "./edit";
import { diagnoseScene, getSceneStats, measurePerformance } from "./performance";
import { attachScriptToTargets, detachScriptFromTargets, listScriptApi, upsertScriptAsset, validateScriptAsset } from "./scripts";

export { sceneContext } from "./scene";

export const executors: Record<string, Executor> = {
	searchSdkApi,
	listSceneObjects: args => list(args, false),
	searchSceneObjects: args => list(args, true),
	inspectObject: onObject(inspect),
	inspectSelection: () => inspect(App.selected!),
	selectObject: onObject(object => {
		App.select(object);
		return inspect(object);
	}),
	focusObject: onObject(focus),
	callThreeMethod,
	removeObject: onObject((object, _, signal) => {
		execute(new RemoveObjectCommand(object), signal);
		return { success: true, message: "已删除对象，可在历史面板撤销", affectedNodeIds: [object.uuid] };
	}),
	setCameraView,
	createPrimitive,
	createLight,
	createCamera,
	setTransform: onObject(setTransform),
	moveObject: onObject(move),
	replaceGeometry: onObject(replaceGeometry),
	setMaterial: onObject(setMaterial),
	getSceneStats,
	diagnoseScene,
	measurePerformance,
	listScriptApi,
	validateScriptAsset,
	upsertScriptAsset,
	attachScriptToTargets,
	detachScriptFromTargets,
};
