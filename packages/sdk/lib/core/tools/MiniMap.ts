import {MathUtils, OrthographicCamera, PerspectiveCamera, Scene, WebGLRenderer,Object3D} from "three";
import Viewer from "@/core/viewer/Viewer";

interface IMiniMapOptions {
    mapSize: number,  // 决定了摄像机看到的内容大小, mapSize * mapSize 大小内容
    mapRenderSize: number,  // 决定了小地图2D平面的大小
    followTarget:Object3D, // 小地图画面主要跟随对象
    isShow: boolean // 是否显示小地图
}

/** 使用独立的正交相机和 WebGL 画布俯视主场景及辅助场景，朝向跟随指定对象。 */
class MiniMap {
    _miniMapCamera: OrthographicCamera | PerspectiveCamera | null = null;
    _miniMapRenderer: WebGLRenderer | null = null;
    _followTarget: Object3D;

    private scene: Scene;
    private sceneHelpers: Scene;
    private mapRenderSize: number;
    // @ts-ignore
    public dom: HTMLDivElement;

    isShow: boolean = false;

    /**
     * 在视口容器右上方挂载小地图并同步初始视角。
     * @param viewer - 提供主场景、辅助场景和挂载容器的视口。
     * @param options - 小地图配置，包含 mapSize、mapRenderSize、followTarget 和 isShow。
     * @param options.mapSize - 正交相机覆盖的正方形边长，单位为场景单位。
     * @param options.mapRenderSize - 画布边长，单位为像素。显示窗口从四边各裁去 50 像素。
     * @param options.followTarget - 提供位置和 Y 轴旋转角的跟随对象。
     * @param options.isShow - 挂载时是否显示小地图。
     * @throws 缺少主场景或跟随对象时抛出错误。
     */
    constructor(viewer:Viewer, options:IMiniMapOptions) {
        this.scene = viewer.scene;
        this.sceneHelpers = viewer.sceneHelpers;
        this.mapRenderSize = options.mapRenderSize;
        this._followTarget = options.followTarget;
        this.isShow = options.isShow;

        if (!this.scene) {
            throw new Error("scene不能为空");
        }
        if (!this._followTarget) {
            throw new Error("target不能为空，表示小地图画面主要跟随对象");
        }

        this.dom = this.createDomElement();
        viewer.container.appendChild(this.dom);

        // 初始化小地图相机
        this._miniMapCamera = new OrthographicCamera(
            -options.mapSize / 2,
            options.mapSize / 2,
            options.mapSize / 2,
            -options.mapSize / 2,
            1, 100 * 1000
        );

        // 更新地图相机位置和朝向
        this.updateCamera();
    }

    /**
     * 新建透明渲染器，替换实例保存的渲染器引用并组装小地图容器。
     * @returns 包含画布的 div，挂载由构造器完成。
     */
    createDomElement() {
        // 初始化小地图渲染器
        const mapRenderer = new WebGLRenderer({alpha: true});
        mapRenderer.setSize(this.mapRenderSize, this.mapRenderSize);
        // mapRenderer.setClearColor(0x7d684f);
        mapRenderer.shadowMap.enabled = false;
        mapRenderer.autoClear = false;
        this._miniMapRenderer = mapRenderer;

        const pDiv = document.createElement("div");
        pDiv.id = "es-3d-mini-map";
        pDiv.style.position = "absolute";
        pDiv.style.right = "10px";
        pDiv.style.top = "10px";
        pDiv.style.zIndex = "1001";
        pDiv.style.border = "1px solid #FFF";
        pDiv.style.background = "rgba(0, 0, 0, 0.40)";
        pDiv.style.width = this.mapRenderSize - 100 + "px";
        pDiv.style.height = this.mapRenderSize - 100 + "px";
        pDiv.style.overflow = "hidden";
        pDiv.style.display = this.isShow ? "block" : "none";

        mapRenderer.domElement.style.transform = `rotateZ(0deg)`;
        mapRenderer.domElement.style.width = this.mapRenderSize + "px";
        mapRenderer.domElement.style.height = this.mapRenderSize + "px";
        mapRenderer.domElement.style.position = "absolute";
        mapRenderer.domElement.style.left = "-50px";
        mapRenderer.domElement.style.top = "-50px";

        pDiv.appendChild(mapRenderer.domElement);

        return pDiv;
    }

    /** 显示已挂载的小地图。画面刷新由调用方调用 update 驱动。 */
    open(){
        this.dom.style.display = "block";
        this.isShow = true;
    }

    /** 隐藏小地图，保留画布和渲染器供再次显示。 */
    close(){
        this.dom.style.display = "none";
        this.isShow = false;
    }

    /**
     * 将相机放到目标上方 10 个场景单位，并根据目标绕 Y 轴的旋转角转动画布。
     * 直接读取目标的局部 position 和 rotation，未合成父级变换。
     */
    updateCamera() {
        // 更新小地图css旋转角度，与玩家同步
        let targetRotateY = MathUtils.radToDeg(this._followTarget.rotation.y - Math.PI);
        (this._miniMapRenderer as WebGLRenderer).domElement.style.transform = `rotateZ(${targetRotateY}deg)`;

        // 更新地图相机位置和朝向
        let targetPos = this._followTarget.position;
        (this._miniMapCamera as OrthographicCamera).position.set(
            targetPos.x,
            targetPos.y + 10,
            targetPos.z
        );
        (this._miniMapCamera as OrthographicCamera).lookAt(targetPos.x, 2, targetPos.z);
    }

    /** 同步跟随视角，依次绘制主场景和辅助场景。隐藏时也会绘制，调用方可按 isShow 跳过。 */
    update() {
        // 更新地图相机位置和朝向
        this.updateCamera();

        const renderer = this._miniMapRenderer as WebGLRenderer;

        renderer.autoClear = false;

        // 渲染小地图
        renderer.render(this.scene, this._miniMapCamera as OrthographicCamera);

        renderer.render(this.sceneHelpers, this._miniMapCamera as OrthographicCamera);

        renderer.autoClear = true;
    }
}

export {MiniMap}
