import { App } from "@astral3d/engine";
import { Box3, MathUtils, type Material, type Object3D, type Texture } from "three";
import type { Args, Executor, ResourceRef, ToolOutput } from "../../../types/AI";

export function execute(command: { updatable: boolean }, signal: AbortSignal) {
	signal.throwIfAborted();
	// 每次工具调用均为独立编辑，避免相邻命令被拖拽历史合并。
	command.updatable = false;
	App.execute(command);
}

export function refOf(object: Object3D | Material): ResourceRef {
	return { id: object.uuid, name: object.name, type: object.type };
}

function isSceneNode(object: Object3D) {
	return !object.ignore && !object.isHelper && !object.type.endsWith("Helper");
}

// 拾取结果和选区可能来自辅助场景。与场景遍历一样，忽略整棵辅助子树。
export function inScene(object: Object3D | null) {
	for (let node = object; node && isSceneNode(node); node = node.parent) {
		if (node.parent === App.scene) return true;
	}
	return false;
}

export function focus(object: Object3D): ToolOutput {
	App.focus(object);
	return { success: true, message: "已请求聚焦对象", affectedNodeIds: [object.uuid] };
}

export function visit(callback: (object: Object3D) => void) {
	App.scene.traverseByCondition((object: Object3D) => {
		if (object !== App.scene) callback(object);
	}, isSceneNode);
}

function summary(object: Object3D) {
	return {
		...refOf(object),
		parentId: object.parent?.uuid,
		position: object.position.toArray(),
		rotation: [object.rotation.x, object.rotation.y, object.rotation.z].map(MathUtils.radToDeg),
		scale: object.scale.toArray(),
		scripts: (App.scripts[object.uuid] ?? []).map(script => script.name),
	};
}

export function sceneContext(): Record<string, unknown> {
	let objectCount = 0;
	const types: Record<string, number> = Object.create(null);
	let selection: ReturnType<typeof summary> | null = null;
	visit(object => {
		objectCount++;
		types[object.type] = (types[object.type] ?? 0) + 1;
		if (object === App.selected) selection = summary(object);
	});
	return { objectCount, types, selection, cameraPosition: App.viewportCamera.position.toArray() };
}

function matches({ id, name, type, parentId, offset = 0, limit = 20 }: Args, fuzzy = false) {
	const objects: Object3D[] = [];
	let total = 0;
	visit(object => {
		if ((id && id !== object.uuid) || (type && type !== object.type) || (parentId && parentId !== object.parent?.uuid)) return;
		if (name && !(fuzzy ? object.name.toLowerCase().includes(name.toLowerCase()) : name === object.name)) return;
		if (total++ >= offset && objects.length < limit) objects.push(object);
	});
	return { total, objects };
}

export function list(args: Args, fuzzy: boolean): ToolOutput {
	const { total, objects } = matches(args, fuzzy);
	return { success: true, message: `匹配到 ${total} 个对象`, total, objects: objects.map(summary) };
}

export function resolveObject(args: Args): Object3D | ToolOutput {
	if (!args.id && !args.name && !args.type && !args.parentId) {
		return { success: false, reason: "MISSING_TARGET", message: "请指定对象 UUID、名称、类型或父对象 UUID" };
	}
	const { objects, total } = matches(args);
	if (!total) return { success: false, reason: "OBJECT_NOT_FOUND", message: "当前场景中未找到匹配对象" };
	if (total > 1)
		return {
			success: false,
			reason: "AMBIGUOUS_OBJECT",
			message: "匹配到多个对象，请根据候选 UUID 指定目标",
			total,
			candidates: objects.map(summary),
		};
	return objects[0];
}

export function onObject(action: (object: Object3D, args: Args, signal: AbortSignal) => ToolOutput): Executor {
	return (args, signal) => {
		const object = resolveObject(args);
		return "success" in object ? (object as ToolOutput) : action(object, args, signal);
	};
}

export function materialsOf(object: Object3D): Material[] {
	return Array.isArray(object.material) ? object.material : object.material ? [object.material] : [];
}

export function texturesOf(material: Material) {
	return Object.entries(material).filter((pair): pair is [string, Texture] => pair[1]?.isTexture);
}

export function describeMaterial(material: Material) {
	const { color, roughness, metalness } = material as import("three").MeshStandardMaterial;
	return {
		...refOf(material),
		color: color && "#" + color.getHexString(),
		roughness,
		metalness,
		opacity: material.opacity,
		transparent: material.transparent,
		textures: texturesOf(material).map(([slot, texture]) => ({ slot, id: texture.uuid, name: texture.name })),
	};
}

export function inspect(object: Object3D): ToolOutput {
	object.updateWorldMatrix(true, false);
	const box = new Box3().setFromObject(object);
	const children = object.children.filter(isSceneNode);
	const geometry = object.geometry;
	const materials = materialsOf(object);
	return {
		success: true,
		message: "已读取对象，位置和旋转为局部坐标，旋转单位为度，包围盒为世界坐标",
		object: {
			...summary(object),
			visible: object.visible,
			parent: object.parent && refOf(object.parent),
			childCount: children.length,
			children: children.slice(0, 20).map(refOf),
			boundingBox: box.isEmpty() ? null : { min: box.min.toArray(), max: box.max.toArray() },
			geometry: geometry && {
				id: geometry.uuid,
				name: geometry.name,
				type: geometry.type,
				vertices: geometry.attributes.position?.count,
				indices: geometry.index?.count,
			},
			materialCount: materials.length,
			materials: materials.slice(0, 20).map(describeMaterial),
		},
	};
}
