import { App } from "@astral3d/engine";
import type { InstancedMesh, Material } from "three";
import type { Executor, ToolOutput } from "../../../types/AI";
import { materialsOf, refOf, texturesOf, visit } from "./scene";

function inventory(diagnose = false) {
	const materials = new Set<Material>();
	const textures = new Set<string>();
	const geometries = new Set<string>();
	let objectCount = 0;
	let triangles = 0;
	let meshCount = 0;
	const largest: { id: string; name: string; triangles: number }[] = [];
	const groups = new Map<string, string[]>();
	visit(object => {
		objectCount++;
		const geometry = object.geometry;
		const slots = materialsOf(object);
		for (const material of slots) {
			if (materials.has(material)) continue;
			materials.add(material);
			for (const [, texture] of texturesOf(material)) textures.add(texture.uuid);
		}
		if (!geometry) return;
		geometries.add(geometry.uuid);
		if (!object.isMesh) return;
		meshCount++;
		const count = geometry.index?.count ?? geometry.attributes.position?.count ?? 0;
		const faces = Math.floor(count / 3) * (object.isInstancedMesh ? (object as InstancedMesh).count : 1);
		triangles += faces;
		if (!diagnose) return;
		if (faces > 0 && (largest.length < 5 || faces > largest[4].triangles)) {
			largest.push({ ...refOf(object), triangles: faces });
			largest.sort((a, b) => b.triangles - a.triangles);
			largest.length = Math.min(5, largest.length);
		}
		if (object.isInstancedMesh || object.isSkinnedMesh || object.isBatchedMesh) return;
		const key = [geometry.uuid, ...slots.map(material => material.uuid)].join("/");
		const group = groups.get(key);
		if (group) group.push(object.uuid);
		else groups.set(key, [object.uuid]);
	});
	return {
		stats: { objectCount, meshCount, triangles, geometries: geometries.size, materials: materials.size, textures: textures.size },
		largest,
		groups,
	};
}

export const getSceneStats: Executor = () => ({
	success: true,
	message: "按场景引用去重统计资源，三角形为网格全量估算，包含隐藏对象和实例",
	stats: inventory().stats,
});

export const diagnoseScene: Executor = () => {
	const { stats, largest, groups } = inventory(true);
	const suggestions: { message: string; evidence: unknown[] }[] = [];
	if (largest.length)
		suggestions.push({
			message: "需要减少三角形时，可优先检查这些网格是否适合简化或设置多级细节。",
			evidence: largest,
		});
	const repeated = [...groups.values()].filter(ids => ids.length > 1).sort((a, b) => b.length - a.length);
	if (repeated.length)
		suggestions.push({
			message: "下列网格使用相同几何和材质。如无需独立编辑，可评估实例化以减少绘制调用。",
			evidence: repeated.slice(0, 5).map(ids => ({ count: ids.length, ids: ids.slice(0, 10) })),
		});
	return { success: true, message: "已分析场景资源，实际帧率请调用 measurePerformance", stats, suggestions };
};

export const measurePerformance: Executor = ({ frames }, signal) => {
	const viewer = App.viewer;
	const info = viewer?.renderer?.info;
	if (!viewer || !info) return { success: false, message: "当前视口没有可采样的渲染器", reason: "NO_RENDERER" };
	signal.throwIfAborted();
	return new Promise<ToolOutput>(resolve => {
		let count = 0;
		let first = 0;
		let start = 0;
		let duration = 0;
		let calls = 0;
		let triangles = 0;
		let baselineCalls = 0;
		let baselineTriangles = 0;
		let pending = false;
		const autoReset = info.autoReset;

		const finish = (output: ToolOutput) => {
			viewer.removeEventListener("afterAnimation", request);
			viewer.removeEventListener("beforeRender", before);
			viewer.removeEventListener("afterRender", after);
			viewer.removeEventListener("beforeDestroy", abort);
			signal.removeEventListener("abort", abort);
			clearTimeout(timeout);
			info.autoReset = autoReset;
			resolve(output);
		};

		function abort() {
			finish({ success: false, message: "已取消性能采样", reason: "ABORTED" });
		}

		function request({ toBeRender }: { toBeRender: (needed: boolean) => void }) {
			pending = true;
			toBeRender(true);
		}

		const before = () => {
			if (!pending) return;
			// Viewer 一帧可能有后处理、辅助场景和视图控件等多次绘制，需累加各次计数。
			if (autoReset) info.reset();
			info.autoReset = false;
			baselineCalls = info.render.calls;
			baselineTriangles = info.render.triangles;
			start = performance.now();
		};

		const after = () => {
			if (!pending) return;
			pending = false;
			const now = performance.now();
			info.autoReset = autoReset;
			if (count === 0) first = now;
			count++;
			duration += now - start;
			calls += info.render.calls - baselineCalls;
			triangles += info.render.triangles - baselineTriangles;
			if (count < frames) return;

			const frameMs = (now - first) / (count - 1);
			const metrics = {
				fps: frameMs > 0 ? 1000 / frameMs : null,
				frameMs,
				renderMs: duration / count,
				calls: calls / count,
				triangles: triangles / count,
				geometries: info.memory.geometries,
				textures: info.memory.textures,
			};
			const unavailable = Object.keys(metrics).filter(key => !Number.isFinite(Reflect.get(metrics, key)));
			finish({
				success: true,
				message:
					"按 Viewer 完成帧采样，frameMs 为平均帧间隔，renderMs 为 CPU 提交耗时。绘制调用和三角形为每帧均值，资源数取末帧。缺失指标见 unavailable。",
				frames: count,
				...metrics,
				unavailable,
			});
		};

		const timeout = setTimeout(
			() =>
				finish({
					success: false,
					message: "未在 10 秒内获得足够的 Viewer 渲染帧",
					reason: "INSUFFICIENT_FRAMES",
					frames: count,
				}),
			10000
		);
		signal.addEventListener("abort", abort);
		viewer.addEventListener("beforeDestroy", abort);
		viewer.addEventListener("afterAnimation", request);
		viewer.addEventListener("beforeRender", before);
		viewer.addEventListener("afterRender", after);
	});
};
