import * as THREE from 'three';
import { WebGLPathTracer } from 'three-gpu-pathtracer';

/** 通过 viewer.pathtracer 控制路径追踪。初始化前，更新方法会直接返回。 */
class ViewerPathTracer {
	private readonly renderer: THREE.WebGLRenderer;
	pathTracer:WebGLPathTracer | null = null;

	/**
	 * 记录视口的渲染器，首次调用 init 时才创建路径追踪器。
	 * @param renderer - 路径追踪与常规渲染共用的 WebGL 渲染器。
	 */
	constructor(renderer:THREE.WebGLRenderer) {
		this.renderer = renderer;
	}

	/**
	 * 将场景和相机交给路径追踪器，后续调用复用同一实例。
	 * @param scene - 要重新建立追踪数据的场景。
	 * @param camera - 生成采样射线的相机。
	 */
	init(scene:THREE.Scene, camera:THREE.Camera) {
		if (this.pathTracer === null ) {
			this.pathTracer = new WebGLPathTracer(this.renderer);
			this.pathTracer.filterGlossyFactor = 0.5;
		}

		this.pathTracer.setScene(scene, camera);
	}

	/** 画布尺寸变化后刷新追踪相机，尺寸由追踪器从画布获取。 */
	setSize() {
		if (this.pathTracer === null) return;

		// 路径跟踪器大小会根据画布自动更新
		this.pathTracer.updateCamera();
	}

	/** 从上次绑定的场景重新读取背景和环境设置。 */
	setBackground() {
		if (this.pathTracer === null) return;

		// 根据初始化的场景字段更新环境设置
		this.pathTracer.updateEnvironment();
	}

	/** 环境贴图改变后刷新追踪器的环境数据。 */
	setEnvironment() {
		if (this.pathTracer === null) return;

		this.pathTracer.updateEnvironment();
	}

	/** 将现有场景的材质属性变更同步给追踪器。 */
	updateMaterials() {
		if (this.pathTracer === null) return;

		this.pathTracer.updateMaterials();
	}

	/** 请求路径追踪器执行一次采样。 */
	update() {
		if (this.pathTracer === null) return;

		this.pathTracer.renderSample();
	}

	/** 从绑定相机更新追踪参数，使后续采样使用新的视角。 */
	reset() {
		if (this.pathTracer === null) return;

		this.pathTracer.updateCamera();
	}

	/**
	 * 读取当前画面的累计采样数。
	 * @returns 追踪器报告的样本数，尚未初始化时返回 undefined。
	 */
	getSamples() {
		if (this.pathTracer === null) return;

		return this.pathTracer.samples;
	}
}

export { ViewerPathTracer };
