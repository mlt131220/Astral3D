import {
	AmbientLight,
	App,
	Box,
	Capsule,
	Circle,
	Cylinder,
	DirectionalLight,
	Dodecahedron,
	DoubleCone,
	Group,
	HemisphereLight,
	Icosahedron,
	ModelExplode,
	Octahedron,
	OrthographicCamera,
	PerspectiveCamera,
	Plane,
	PointLight,
	Ring,
	Sphere,
	Spotlight,
	Sprite,
	Teapot,
	Tetrahedron,
	Torus,
	TorusKnot,
	Tube,
	Utils,
} from "@astral3d/engine";
import type { AnimationAction, AnimationClip, Box3, Color, Light, Material, Object3D, Vector2 } from "three";
import { withScreenshot } from "./attachments";
import { create } from "./tools/edit";
import { describeMaterial, focus, inScene, refOf } from "./tools/scene";
import type { Binding, Executor, ToolOutput } from "../../types/AI";

function colored(factory: () => Object3D & { material: { color: Color } }): Executor {
	return (params, signal) => {
		const object = factory();
		if (params.color) object.material.color.set(params.color);
		return create(object, params, signal);
	};
}

function light(factory: () => Light): Executor {
	return (params, signal) => {
		const object = factory();
		if (params.color) object.color.set(params.color);
		if (params.intensity !== undefined) object.intensity = params.intensity;
		return create(object, params, signal);
	};
}

function materialInfo(material?: Material): ToolOutput {
	if (!material?.isMaterial) return { success: false, message: "未找到材质", reason: "MATERIAL_NOT_FOUND" };
	return { success: true, message: "已读取材质", material: describeMaterial(material), materialIds: [material.uuid] };
}

function predicate(test: (object: Object3D) => unknown): Binding {
	return (_, __, object: Object3D) => ({
		success: true,
		message: "已检查对象类型",
		object: refOf(object),
		value: Boolean(test(object)),
	});
}

function clipInfo(clip: AnimationClip) {
	return { id: clip.uuid, name: clip.name, duration: clip.duration, trackCount: clip.tracks.length };
}

function animationInfo(animation: AnimationAction | AnimationClip) {
	if (!("getClip" in animation)) return clipInfo(animation);
	return { ...clipInfo(animation.getClip()), time: animation.time, paused: animation.paused, running: animation.isRunning() };
}

export const sdkBindings: Record<string, Binding> = {
	"SDK.Group": (params, signal) => create(Group(), params, signal),
	"SDK.Box": colored(Box),
	"SDK.Capsule": colored(Capsule),
	"SDK.Circle": colored(Circle),
	"SDK.Cylinder": colored(Cylinder),
	"SDK.Dodecahedron": colored(Dodecahedron),
	"SDK.Icosahedron": colored(Icosahedron),
	"SDK.DoubleCone": colored(DoubleCone),
	"SDK.Octahedron": colored(Octahedron),
	"SDK.Plane": colored(Plane),
	"SDK.Ring": colored(Ring),
	"SDK.Sphere": colored(Sphere),
	"SDK.Sprite": colored(Sprite),
	"SDK.Tetrahedron": colored(Tetrahedron),
	"SDK.Torus": colored(Torus),
	"SDK.TorusKnot": colored(TorusKnot),
	"SDK.Tube": colored(Tube),
	"SDK.Teapot": colored(Teapot),
	"SDK.AmbientLight": light(AmbientLight),
	"SDK.DirectionalLight": light(DirectionalLight),
	"SDK.HemisphereLight": light(HemisphereLight),
	"SDK.PointLight": light(PointLight),
	"SDK.Spotlight": light(Spotlight),
	"SDK.OrthographicCamera": (params, signal) => create(OrthographicCamera(), params, signal),
	"SDK.PerspectiveCamera": (params, signal) => create(PerspectiveCamera(), params, signal),
	"App.deselect": () => {
		App.deselect();
		return { success: true, message: "已取消选中" };
	},
	"App.select": (_, __, object: Object3D) => {
		App.select(object);
		return { success: true, message: "已选中对象", selection: refOf(object) };
	},
	"App.focus": (_, __, object: Object3D) => focus(object),
	"App.getObjectByUuid": (_, __, uuid: string) => {
		const object = App.getObjectByUuid(uuid);
		if (!object || !inScene(object)) return { success: false, message: "当前场景中未找到对象", reason: "OBJECT_NOT_FOUND" };
		return { success: true, message: "已读取对象引用", object: refOf(object) };
	},
	"App.getMaterialByUuid": (_, __, uuid: string) => materialInfo(App.getMaterialByUuid(uuid)),
	"App.getObjectMaterial": (_, __, object: Object3D, slot: number) => {
		if (slot > 0 && !Array.isArray(object.material)) return materialInfo();
		return materialInfo(App.getObjectMaterial(object, slot));
	},
	"App.traverseMeshToArr": (_, __, object: Object3D) => {
		const meshes = App.traverseMeshToArr(object).filter(inScene);
		return { success: true, message: "已读取网格列表", total: meshes.length, meshes: meshes.slice(0, 20).map(refOf) };
	},
	"App.FPS": () => ({ success: true, message: "已读取帧率上限，0 表示不限帧", frameLimit: App.FPS }),
	"Utils.getParentPath": (_, __, parent: Object3D, object: Object3D, attr?: string, splitter?: string) => {
		if (parent.getObjectByProperty("uuid", object.uuid) !== object) {
			return { success: false, reason: "INVALID_ANCESTOR", message: "父对象不包含此节点" };
		}
		return { success: true, message: "已读取节点路径", path: Utils.getParentPath(parent, object, attr, splitter) };
	},
	"Signals.objectIsCanPick": (_, __, object: Object3D) => ({
		success: true,
		message: "已检查视口选择条件",
		value: App.viewer!.modules.registerSignal.objectIsCanPick(object),
	}),
	"Viewer.enableScript": () => ({ success: true, message: "已读取脚本开关", enabled: App.viewer!.enableScript }),
	"Viewer.pathtracer.getSamples": () => {
		const samples = App.viewer!.pathtracer?.getSamples();
		return samples === undefined
			? { success: false, message: "路径追踪尚未初始化", reason: "NO_PATH_TRACER" }
			: { success: true, message: "已读取路径追踪采样数", samples };
	},
	"ParticleSystem.needsUpdate": () => ({
		success: true,
		message: "已检查粒子逐帧更新状态",
		needsUpdate: App.viewer!.modules.particleSystem.needsUpdate,
	}),
	"Effect.enabled": () => ({ success: true, message: "已读取后处理开关", enabled: App.viewer!.modules.effect.enabled }),
	"CSM.enabled": () => ({ success: true, message: "已检查级联阴影实例", enabled: App.csm.enabled }),
	"ModelExplode.getWorldCenterPosition": (_, __, box: Box3, scalar?: number) => ({
		success: true,
		message: "已计算包围盒坐标",
		value: new ModelExplode().getWorldCenterPosition(box, scalar).toArray(),
	}),
	"Utils.isGroup": predicate(Utils.isGroup),
	"Utils.isParticleObject": predicate(Utils.isParticleObject),
	"Utils.isBillboardObject": predicate(Utils.isBillboardObject),
	"Utils.isHtmlPanelObject": predicate(Utils.isHtmlPanelObject),
	"Utils.getAnimations": (_, __, object?: Object3D) => {
		const animations: (AnimationAction | AnimationClip)[] = Utils.getAnimations(object);
		return { success: true, message: "已读取动画状态", total: animations.length, animations: animations.slice(0, 20).map(animationInfo) };
	},
	"Utils.getAnimationClips": (_, __, object?: Object3D) => {
		const clips: AnimationClip[] = Utils.getAnimationClips(object);
		return { success: true, message: "已读取动画剪辑", total: clips.length, clips: clips.slice(0, 20).map(clipInfo) };
	},
	"Viewer.getIntersects": (_, __, point: Vector2) => {
		const hits = App.viewer!.getIntersects(point)
			.filter(hit => inScene(hit.object))
			.slice(0, 10);
		return {
			success: true,
			message: "已拾取视口对象",
			hits: hits.map(hit => ({
				...refOf(hit.object),
				distance: hit.distance,
				point: hit.point.toArray(),
			})),
		};
	},
	"Viewer.getViewportImage": (_, signal) =>
		withScreenshot(signal, async image => ({
			success: true,
			message: "已获取截图尺寸，未发送图像",
			width: image.naturalWidth,
			height: image.naturalHeight,
		})),
};
