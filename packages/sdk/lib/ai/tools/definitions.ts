import type { ToolDefinition } from "../../../types/AI";

const text = { type: "string", minLength: 1, maxLength: 256, pattern: "\\S" };
const vector = { type: "array", items: { type: "number" }, minItems: 3, maxItems: 3 };
const color = { type: "string", pattern: "^#[0-9a-fA-F]{6}$" };
const positive = { type: "number", exclusiveMinimum: 0 };
const ratio = { type: "number", minimum: 0, maximum: 1 };
const target = { id: { ...text, description: "对象 UUID" }, name: text, type: text, parentId: text };
const query = { ...target, offset: { type: "integer", minimum: 0 }, limit: { type: "integer", minimum: 1, maximum: 50 } };
const transform = { position: vector, rotation: { ...vector, description: "局部欧拉角，单位为度" }, scale: vector };
const shape = { enum: ["box", "sphere", "plane", "cylinder", "cone", "torus"] };
const dimensions = { width: positive, height: positive, depth: positive, radius: positive, tube: positive };
const script = { name: text, source: { type: "string", minLength: 1, maxLength: 32768 } };
const binding = { name: text, targetIds: { type: "array", minItems: 1, maxItems: 50, uniqueItems: true, items: text } };
const scriptExample = { name: "旋转", source: "function afterAnimation(delta, toBeRender) { this.rotation.y += delta; toBeRender(true); }" };
const bindingExample = { name: "旋转", targetIds: ["对象 UUID"] };
const box = { name: "DemoBox" };
const id = { type: "string", minLength: 1, maxLength: 128 };

function tool(
	name: string,
	description: string,
	properties: Record<string, unknown>,
	example: object,
	options: {
		required?: string[];
		defaults?: Record<string, unknown>;
		effect?: string;
		common?: boolean;
		keywords?: string[];
		script?: boolean;
		selection?: boolean;
		oneOf?: object[];
	} = {}
): ToolDefinition {
	const { effect, script, common, selection, required = [], defaults = {}, keywords = [] } = options;
	return {
		name,
		description,
		dispatch: "local",
		target: name,
		enabled: true,
		parameters: { type: "object", properties, required, additionalProperties: false, oneOf: options.oneOf },
		defaults,
		preconditions: selection ? ["selection"] : [],
		script,
		sideEffects: effect ? [effect] : [],
		examples: [JSON.stringify(example)],
		keywords: [name, ...keywords],
		common,
	};
}

export const localTools: ToolDefinition[] = [
	tool(
		"searchSdkApi",
		"查阅 SDK 的公开类、方法、参数、返回值和示例。query 优先使用完整路径，也支持单个中文关键词。资料不能作为工具调用。",
		{
			query: text,
			limit: { type: "integer", minimum: 1, maximum: 5 },
		},
		{ query: "PointCloudReconstructor.reconstruct" },
		{ required: ["query"], defaults: { limit: 3 }, common: true, keywords: ["SDK", "API", "使用示例", "接口文档", "JSDoc", "方法签名"] }
	),
	tool(
		"listSceneObjects",
		"分页列出场景对象，可按 UUID、名称、类型、父对象 UUID 精确过滤。",
		query,
		{ limit: 20 },
		{ defaults: { limit: 20, offset: 0 }, keywords: ["层级", "场景树"] }
	),
	tool("searchSceneObjects", "按名称片段搜索，支持 UUID、类型和父对象 UUID 过滤。重名时先核对候选。", query, box, {
		defaults: { limit: 20, offset: 0 },
		common: true,
		keywords: ["查找", "搜索", "定位"],
	}),
	tool("inspectObject", "按 UUID 或精确名称读取对象的变换、层级、包围盒、几何、材质、贴图和脚本摘要。", target, box, {
		common: true,
		keywords: ["位置", "坐标", "属性", "查看"],
	}),
	tool("inspectSelection", "读取当前选中对象详情。", {}, {}, { selection: true, keywords: ["选区", "选中"] }),
	tool("selectObject", "按 UUID 或精确名称选中对象。", target, box, { effect: "更改选区", keywords: ["选择"] }),
	tool("focusObject", "按 UUID 或精确名称聚焦对象。", target, box, { effect: "移动视口相机", common: true, keywords: ["聚焦", "对准"] }),
	tool(
		"setCameraView",
		"设置视口相机预设或 position，target 默认为原点。",
		{
			preset: { enum: ["front", "back", "top", "bottom", "left", "right", "isometric"] },
			position: vector,
			target: vector,
		},
		{ preset: "front" },
		{ effect: "移动视口相机", defaults: { target: [0, 0, 0] }, keywords: ["相机", "俯视", "视角"] }
	),
	tool(
		"createPrimitive",
		"创建基础几何体。长方体用 width、height、depth，球用 radius，圆环管径用 tube。",
		{
			type: shape,
			name: text,
			color,
			...dimensions,
			...transform,
			materialId: text,
		},
		{ ...box, type: "box", color: "#ff0000", position: [0, 0, 0] },
		{ effect: "创建并选中网格", common: true, required: ["type"], keywords: ["立方体", "盒子", "球体", "平面", "圆柱", "圆锥", "圆环"] }
	),
	tool(
		"createLight",
		"创建环境光、平行光、点光源、聚光灯或半球光。",
		{
			type: { enum: ["ambient", "directional", "point", "spot", "hemisphere"] },
			name: text,
			color,
			intensity: { type: "number", minimum: 0 },
			...transform,
		},
		{ type: "point", position: [1, 3, 1] },
		{ effect: "创建并选中光源", required: ["type"], keywords: ["灯光", "照明"] }
	),
	tool(
		"createCamera",
		"创建透视或正交相机。fov 单位为度，height 为正交视野高度。",
		{
			type: { enum: ["perspective", "orthographic"] },
			name: text,
			fov: { ...positive, exclusiveMaximum: 180 },
			height: positive,
			near: positive,
			far: positive,
			...transform,
		},
		{ type: "perspective", position: [0, 0, 10] },
		{ effect: "创建并选中相机", required: ["type"], keywords: ["摄像机", "相机"] }
	),
	tool(
		"setTransform",
		"按 UUID 或名称设置局部绝对位置、旋转（度）或缩放。",
		{ ...target, ...transform },
		{ ...box, position: [2, 0, 0] },
		{ effect: "修改对象变换", common: true, keywords: ["位置", "旋转", "缩放"] }
	),
	tool(
		"moveObject",
		"按 UUID 或名称沿父级坐标轴相对移动，delta 是 XYZ 增量。",
		{ ...target, delta: vector },
		{ ...box, delta: [2, 0, 0] },
		{ effect: "移动对象", common: true, required: ["delta"], keywords: ["平移", "移动", "偏移"] }
	),
	tool(
		"replaceGeometry",
		"按 UUID 或名称替换网格几何体，指定 shape 或已有 geometryId。",
		{
			...target,
			shape,
			geometryId: text,
			...dimensions,
		},
		{ ...box, shape: "sphere", radius: 1 },
		{ effect: "替换几何", keywords: ["几何体", "形状", "尺寸"] }
	),
	tool(
		"setMaterial",
		"按 UUID 或名称修改材质。共享材质同步变更。textureId 使用已有贴图 UUID，null 移除贴图。",
		{
			...target,
			slot: { type: "integer", minimum: 0 },
			color,
			roughness: ratio,
			metalness: ratio,
			opacity: ratio,
			textureId: { anyOf: [text, { type: "null" }] },
			map: { enum: ["map", "roughnessMap", "metalnessMap", "normalMap", "alphaMap"] },
		},
		{ ...box, color: "#0000ff" },
		{
			effect: "修改材质及其引用对象",
			common: true,
			defaults: { slot: 0, map: "map" },
			keywords: ["材质", "颜色", "改蓝", "粗糙度", "金属度", "透明度", "纹理", "贴图"],
		}
	),
	tool("getSceneStats", "统计当前场景对象、网格、几何体、材质、贴图和三角形数量。", {}, {}, { keywords: ["统计", "面数"] }),
	tool("diagnoseScene", "定位三角形较多的网格、重复使用的几何与材质，给出附带对象 UUID 的优化建议。", {}, {}, { keywords: ["诊断", "优化", "性能"] }),
	tool(
		"measurePerformance",
		"在当前 Viewer 请求并采样多帧实际渲染，返回 FPS、帧耗时、绘制调用、三角形、几何与纹理。",
		{
			frames: { type: "integer", minimum: 3, maximum: 120 },
		},
		{ frames: 30 },
		{ defaults: { frames: 30 }, keywords: ["帧率", "帧耗时", "卡顿", "性能", "FPS"] }
	),
	tool(
		"listScriptApi",
		"编写脚本前读取运行时事件签名、注入变量、this 绑定、模板和资源释放约束。",
		{},
		{},
		{ script: true, keywords: ["脚本", "生命周期", "事件"] }
	),
	tool(
		"validateScriptAsset",
		"静态校验脚本语法、生命周期、事件参数和资源清理，不执行源码。",
		{ source: script.source },
		{ source: scriptExample.source },
		{ script: true, required: ["source"], keywords: ["脚本", "校验"] }
	),
	tool("upsertScriptAsset", "校验并写入当前会话同名脚本草稿。随后调用 attachScriptToTargets 才更新目标并随场景保存。", script, scriptExample, {
		script: true,
		required: ["name", "source"],
		effect: "写入脚本草稿",
		keywords: ["脚本", "编写", "更新"],
	}),
	tool("attachScriptToTargets", "重新校验并向指定对象挂载脚本，已有同名脚本则更新。", binding, bindingExample, {
		script: true,
		required: ["name", "targetIds"],
		effect: "挂载或更新脚本",
		keywords: ["脚本", "绑定", "挂载"],
	}),
	tool("detachScriptFromTargets", "按名称从指定对象卸载脚本。", binding, bindingExample, {
		script: true,
		required: ["name", "targetIds"],
		effect: "卸载脚本",
		keywords: ["脚本", "解绑", "移除"],
	}),
	tool(
		"callThreeMethod",
		"只读计算。对象坐标转换用 id 和 vector，旋转向量用 XYZ 欧拉角（弧度）或 XYZW 四元数。颜色转换接受 sRGB 十六进制。",
		{
			method: {
				enum: [
					"localToWorld",
					"worldToLocal",
					"getWorldPosition",
					"getWorldQuaternion",
					"getWorldScale",
					"applyEuler",
					"applyQuaternion",
					"getHexString",
				],
			},
			id,
			vector,
			euler: vector,
			quaternion: { ...vector, minItems: 4, maxItems: 4 },
			color,
		},
		{ method: "getWorldPosition", id: "对象 UUID" },
		{
			required: ["method"],
			keywords: ["坐标转换", "世界坐标", "欧拉角", "四元数", "颜色"],
			oneOf: [
				{ properties: { method: { enum: ["localToWorld", "worldToLocal"] } }, required: ["id", "vector"] },
				{ properties: { method: { enum: ["getWorldPosition", "getWorldQuaternion", "getWorldScale"] } }, required: ["id"] },
				{ properties: { method: { const: "applyEuler" } }, required: ["vector", "euler"] },
				{ properties: { method: { const: "applyQuaternion" } }, required: ["vector", "quaternion"] },
				{ properties: { method: { const: "getHexString" } }, required: ["color"] },
			],
		}
	),
	tool(
		"removeObject",
		"按 UUID 删除指定对象及其子对象。操作会记录到历史。",
		{ id },
		{ id: "对象 UUID" },
		{ required: ["id"], effect: "删除对象及子对象", keywords: ["删除对象", "移除模型"] }
	),
];

// SDK 工厂与本地工具共用名称、变换和颜色约束。
const namedTransform = { name: text, ...transform };
const colored = { ...namedTransform, color };
const light = { ...colored, intensity: { type: "number", minimum: 0 } };
const object = { object: "对象 UUID" };
const adapters = { object: "THREE.Object3D" };

function factory(path: string, keywords: string[], extraProperties: Record<string, object> = colored) {
	const example = { name: keywords[0], position: [0, 1, 0], ...("color" in extraProperties && { color: "#4488ff" }) };
	return { path, keywords, example, extraProperties, effect: "在场景根节点创建并选中对象，可撤销" };
}

export const sdkPolicies = [
	factory("Group", ["空组", "分组"], namedTransform),
	factory("Box", ["立方体", "盒子", "方块"]),
	factory("Capsule", ["胶囊体", "胶囊"]),
	factory("Circle", ["圆盘", "圆形"]),
	factory("Cylinder", ["圆柱体", "圆柱"]),
	factory("Dodecahedron", ["正十二面体", "十二面体"]),
	factory("Icosahedron", ["正二十面体", "二十面体"]),
	factory("DoubleCone", ["双锥体", "双锥"]),
	factory("Octahedron", ["正八面体", "八面体"]),
	factory("Plane", ["平面", "矩形面"]),
	factory("Ring", ["平面圆环", "圆环面片"]),
	factory("Sphere", ["球体", "球面"]),
	factory("Sprite", ["精灵", "精灵图"]),
	factory("Tetrahedron", ["正四面体", "四面体"]),
	factory("Torus", ["圆环体", "甜甜圈"]),
	factory("TorusKnot", ["环面扭结", "三叶结", "圆环结"]),
	factory("Tube", ["曲线管道", "管状体"]),
	factory("Teapot", ["茶壶", "犹他茶壶"]),
	factory("AmbientLight", ["环境光", "全局照明"], light),
	factory("DirectionalLight", ["平行光", "方向光"], light),
	factory("HemisphereLight", ["半球光", "天空光"], light),
	factory("PointLight", ["点光源", "点光"], light),
	factory("Spotlight", ["聚光灯", "聚光源"], light),
	factory("OrthographicCamera", ["正交相机", "正交摄像机"], namedTransform),
	factory("PerspectiveCamera", ["透视相机", "透视摄像机"], namedTransform),
	{ path: "App.deselect", keywords: ["取消选中", "清除选择"], example: {}, effect: "取消当前选区" },
	{ path: "App.select", keywords: ["选中对象"], example: object, effect: "更改选区" },
	{ path: "App.focus", keywords: ["聚焦对象", "对准对象"], example: object, effect: "移动视口相机" },
	{ path: "App.getObjectByUuid", keywords: ["对象引用", "按 UUID 查询对象"], example: { uuid: "对象 UUID" } },
	{ path: "App.getMaterialByUuid", keywords: ["材质引用", "材质信息"], example: { uuid: "材质 UUID" } },
	{
		path: "App.getObjectMaterial",
		keywords: ["对象材质", "材质槽"],
		example: { ...object, slot: 0 },
		defaults: { slot: 0 },
		extraProperties: { slot: { type: "integer", minimum: 0 } },
	},
	{ path: "App.traverseMeshToArr", keywords: ["网格列表", "子网格"], example: object },
	{ path: "App.FPS", keywords: ["帧率上限", "限帧设置"], example: {}, description: "读取项目帧率上限，0 表示不限帧。查询实际 FPS 请用 measurePerformance。" },
	{
		path: "Utils.getParentPath",
		keywords: ["层级路径", "父级路径", "节点路径"],
		example: { ...object, parentObject: "父级 UUID" },
		adapters: { ...adapters, parentObject: "THREE.Object3D" },
		extraProperties: { attr: { enum: ["name", "type", "uuid"] }, splitter: { type: "string", maxLength: 8 } },
	},
	{ path: "Utils.isGroup", keywords: ["判断分组", "父节点"], example: { object3D: "对象 UUID" }, adapters: { object3D: "THREE.Object3D" } },
	{ path: "Utils.isParticleObject", keywords: ["判断粒子", "粒子发射器"], example: object, adapters },
	{ path: "Utils.isBillboardObject", keywords: ["判断广告牌"], example: object, adapters },
	{ path: "Utils.isHtmlPanelObject", keywords: ["判断 HTML 面板", "HTML 精灵"], example: object, adapters },
	{
		path: "Utils.getAnimations",
		keywords: ["动画动作", "播放状态", "动画进度"],
		example: {},
		adapters,
		description: "读取场景或指定对象子树的动画动作和播放状态，最多返回前 20 项。",
	},
	{
		path: "Utils.getAnimationClips",
		keywords: ["动画剪辑", "动画时长", "轨道数"],
		example: object,
		adapters,
		description: "读取场景或指定对象子树的动画剪辑、时长和轨道数，最多返回前 20 项。",
	},
	{ path: "Signals.objectIsCanPick", keywords: ["可以拾取", "可选中", "拾取条件"], example: object, adapters },
	{ path: "Viewer.enableScript", keywords: ["脚本开关", "脚本是否启用"], example: {} },
	{ path: "Viewer.pathtracer.getSamples", keywords: ["路径追踪采样", "累计采样数"], example: {} },
	{ path: "ParticleSystem.needsUpdate", keywords: ["粒子更新", "活跃发射器"], example: {} },
	{ path: "Effect.enabled", keywords: ["后处理开关", "后处理是否开启"], example: {} },
	{ path: "CSM.enabled", keywords: ["级联阴影开关", "级联阴影是否启用"], example: {} },
	{
		path: "ModelExplode.getWorldCenterPosition",
		keywords: ["包围盒中心", "世界中心点", "模型中心"],
		example: { box: "对象 UUID" },
		description: "传入对象 UUID，读取包含子对象的世界包围盒中心坐标。scalar 默认为 0.5。",
	},
	{ path: "Viewer.getIntersects", keywords: ["射线拾取", "视口坐标", "归一化坐标"], example: { point: [0.5, 0.5] } },
	{
		path: "Viewer.getViewportImage",
		keywords: ["视口截图尺寸", "不上传图像"],
		example: {},
		description: "读取当前视口截图的宽度和高度，仅返回尺寸，不上传图像。",
	},
];
