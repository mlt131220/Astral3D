import {
	AddObjectCommand,
	AmbientLight,
	App,
	Box,
	DirectionalLight,
	HemisphereLight,
	OrthographicCamera,
	PerspectiveCamera,
	PointLight,
	SetGeometryCommand,
	SetMaterialColorCommand,
	SetMaterialMapCommand,
	SetMaterialValueCommand,
	SetPositionCommand,
	SetRotationCommand,
	SetScaleCommand,
	Spotlight,
} from "@astral3d/engine";
import {
	BoxGeometry,
	ConeGeometry,
	CylinderGeometry,
	Euler,
	MathUtils,
	PlaneGeometry,
	SphereGeometry,
	TorusGeometry,
	Vector3,
	type Mesh,
	type MeshStandardMaterial,
	type Object3D,
	type Texture,
} from "three";
import type { Args, Executor, ToolOutput } from "../../../types/AI";
import { execute, materialsOf, refOf, texturesOf, visit } from "./scene";

function invalid(message: string): ToolOutput {
	return { success: false, reason: "INVALID_ARGUMENT", message };
}

function geometry(type: string, { width = 1, height = 1, depth = 1, radius = 1, tube = 0.25 }: Args) {
	switch (type) {
		case "box":
			return new BoxGeometry(width, height, depth);
		case "sphere":
			return new SphereGeometry(radius);
		case "plane":
			return new PlaneGeometry(width, height);
		case "cylinder":
			return new CylinderGeometry(radius, radius, height);
		case "cone":
			return new ConeGeometry(radius, height);
		case "torus":
			return new TorusGeometry(radius, tube);
		default:
			throw new Error("不支持的几何体类型");
	}
}

function rotation([x, y, z]: number[], order: Euler["order"]) {
	return new Euler(MathUtils.degToRad(x), MathUtils.degToRad(y), MathUtils.degToRad(z), order);
}

export function create(object: Object3D, args: Args, signal: AbortSignal): ToolOutput {
	object.name = args.name ?? args.type ?? object.name;
	if (args.position) object.position.fromArray(args.position);
	if (args.rotation) object.rotation.copy(rotation(args.rotation, object.rotation.order));
	if (args.scale) object.scale.fromArray(args.scale);
	execute(new AddObjectCommand(object), signal);
	return {
		success: true,
		message: `已创建并选中 ${object.name}`,
		createdRefs: [refOf(object)],
		affectedNodeIds: [object.uuid],
		materialIds: materialsOf(object).map(material => material.uuid),
	};
}

export const createPrimitive: Executor = (args, signal) => {
	const { type, color, materialId } = args;
	if (materialId && color) return invalid("复用已有材质时不能同时指定颜色");
	// 使用 SDK 的网格原型和材质，使模型保留编辑器扩展的遍历和序列化能力。
	const mesh: Mesh = Box();
	if (type !== "box" || args.width || args.height || args.depth) mesh.geometry = geometry(type, args);
	if (materialId) {
		const material = App.getMaterialByUuid(materialId);
		if (!material?.isMaterial) return invalid("未找到指定材质");
		mesh.material = material;
	} else if (color) {
		(mesh.material as MeshStandardMaterial).color.set(color);
	}
	return create(mesh, args, signal);
};

export const createLight: Executor = (args, signal) => {
	const constructors = {
		ambient: AmbientLight,
		directional: DirectionalLight,
		point: PointLight,
		spot: Spotlight,
		hemisphere: HemisphereLight,
	};
	const Light = constructors[args.type as keyof typeof constructors];
	const light = Light();
	if (args.color) light.color.set(args.color);
	if (args.intensity !== undefined) light.intensity = args.intensity;
	return create(light, args, signal);
};

export const createCamera: Executor = (args, signal) => {
	const { near = 0.1, far = 2000, fov = 50, height = 10 } = args;
	if (near >= far) return invalid("相机近裁剪面必须小于远裁剪面");
	const aspect = App.camera.aspect;
	const half = height / 2;
	const camera =
		args.type === "perspective"
			? Object.assign(PerspectiveCamera(), { fov, aspect, near, far })
			: Object.assign(OrthographicCamera(), { left: -half * aspect, right: half * aspect, top: half, bottom: -half, near, far });
	camera.updateProjectionMatrix();
	return create(camera, args, signal);
};

export const setCameraView: Executor = ({ preset, position, target }, signal) => {
	if (!!preset === !!position) return invalid("请选择预设视角或指定相机位置，两者只能选一项");
	if (!App.viewer || App.viewportCamera !== App.camera) return invalid("请切换到编辑器默认相机后设置视角");
	const directions: Record<string, number[]> = {
		front: [0, 0, 1],
		back: [0, 0, -1],
		top: [0, 1, 0],
		bottom: [0, -1, 0],
		left: [-1, 0, 0],
		right: [1, 0, 0],
		isometric: [1, 1, 1],
	};
	const controls = App.viewer.modules.controls;
	const center = new Vector3().fromArray(target);
	const eye = preset ? new Vector3().fromArray(directions[preset]).setLength(controls.distance).add(center) : new Vector3().fromArray(position);
	if (eye.equals(center)) return invalid("相机位置不能与观察目标重合");
	signal.throwIfAborted();
	controls.setLookAt(eye.x, eye.y, eye.z, center.x, center.y, center.z, false);
	controls.update(0);
	App.viewer.render();
	return { success: true, message: "已设置视角", position: App.camera.position.toArray(), target };
};

function updated(object: Object3D): ToolOutput {
	return { success: true, message: `已更新 ${object.name || object.uuid}`, updatedRefs: [refOf(object)], affectedNodeIds: [object.uuid] };
}

export function setTransform(object: Object3D, args: Args, signal: AbortSignal) {
	if (!args.position && !args.rotation && !args.scale) return invalid("请指定位置、旋转或缩放");
	if (args.position) execute(new SetPositionCommand(object, new Vector3().fromArray(args.position)), signal);
	if (args.rotation) execute(new SetRotationCommand(object, rotation(args.rotation, object.rotation.order), undefined), signal);
	if (args.scale) execute(new SetScaleCommand(object, new Vector3().fromArray(args.scale), undefined), signal);
	return { ...updated(object), position: object.position.toArray() };
}

export function move(object: Object3D, { delta }: Args, signal: AbortSignal) {
	const position = new Vector3().fromArray(delta).add(object.position);
	execute(new SetPositionCommand(object, position), signal);
	return { ...updated(object), position: object.position.toArray() };
}

export function replaceGeometry(object: Object3D, args: Args, signal: AbortSignal) {
	if (!object.isMesh || object.isSkinnedMesh || object.isBatchedMesh) return invalid("只能替换普通网格的几何体");
	const { geometryId, shape } = args;
	if (!!geometryId === !!shape) return invalid("请指定 shape 或 geometryId 其中一项");
	const replacement = geometryId ? App.geometries[geometryId] : geometry(shape, args);
	if (!replacement?.isBufferGeometry) return invalid("未找到可用几何体");
	if (replacement !== object.geometry) {
		execute(new SetGeometryCommand(object as Mesh, replacement), signal);
		App.addGeometry(replacement);
	}
	return { ...updated(object), geometryId: replacement.uuid };
}

export function setMaterial(object: Object3D, args: Args, signal: AbortSignal) {
	const { slot, color, roughness, metalness, opacity, textureId, map } = args;
	const material = materialsOf(object)[slot];
	if (!material) return invalid("对象没有指定材质槽");
	const values = { roughness, metalness, opacity, transparent: opacity === undefined ? undefined : opacity < 1 };
	const changes = Object.entries(values).filter(([, value]) => value !== undefined);
	if (!color && !changes.length && textureId === undefined) return invalid("请指定要更新的材质属性");
	if (
		(color && !(material as MeshStandardMaterial).color?.isColor) ||
		changes.some(([key]) => !(key in material)) ||
		(textureId !== undefined && !(map in material))
	)
		return invalid("当前材质不支持指定属性");

	// 载入的场景可能只在材质上持有贴图，按实际引用查找并报告所有受影响对象。
	let texture: Texture | null = textureId ? App.textures[textureId] : null;
	const affectedNodeIds: string[] = [];
	visit(node => {
		const materials = materialsOf(node);
		if (materials.includes(material)) affectedNodeIds.push(node.uuid);
		if (textureId && !texture?.isTexture) {
			for (const item of materials) {
				const found = texturesOf(item).find(([, value]) => value.uuid === textureId);
				if (found) {
					texture = found[1];
					break;
				}
			}
		}
	});
	if (textureId && !texture?.isTexture) return invalid("未找到指定贴图");
	if (color) execute(new SetMaterialColorCommand(object, "color", parseInt(color.slice(1), 16), slot), signal);
	for (const [key, value] of changes) {
		if (Reflect.get(material, key) !== value) execute(new SetMaterialValueCommand(object, key, value, slot), signal);
	}
	if (textureId !== undefined && Reflect.get(material, map) !== texture) {
		execute(new SetMaterialMapCommand(object, map, texture, slot), signal);
	}
	return { ...updated(object), affectedNodeIds, materialIds: [material.uuid] };
}
