import * as THREE from "three";
import {RoomEnvironment} from "three/examples/jsm/environments/RoomEnvironment.js";
import {ShaderPass} from "three/examples/jsm/postprocessing/ShaderPass.js";
import {Effect} from "./Effect";
import {useAddSignal} from "@/hooks";
import Viewer from "../Viewer";
import App from "@/core/app/App";
import {focusObject} from "@/utils/scene/controls.ts";

/** 将应用信号转为视口操作，同步渲染配置、场景、选择状态和脚本。 */
export class Signals {
    private readonly viewer: Viewer;

    private useBackgroundAsEnvironment = false;

    /**
     * 创建信号处理器并立即调用 `init` 注册监听。
     * @param viewer - 响应应用状态变化的视口。
     */
    constructor(viewer:Viewer) {
        this.viewer = viewer;

        this.init();
    }

    /** 注册视口使用的应用信号监听。构造时已调用，再次调用会绑定一组新的回调。 */
    init() {
        useAddSignal("sceneCleared", this.sceneCleared.bind(this));
        useAddSignal("transformModeChanged", this.transformModeChanged.bind(this));
        useAddSignal("snapChanged", this.snapChanged.bind(this));
        useAddSignal("spaceChanged", this.spaceChanged.bind(this));
        useAddSignal("effectEnabledChange", this.effectEnabledChange.bind(this));

        useAddSignal("rendererUpdated", this.rendererUpdated.bind(this));
        useAddSignal("rendererCreated", this.rendererCreated.bind(this));
        useAddSignal("rendererConfigUpdate", this.rendererConfigUpdate.bind(this));
        useAddSignal("rendererDetectKTX2Support", this.rendererDetectKTX2Support.bind(this));

        useAddSignal("sceneBackgroundChanged", this.sceneBackgroundChanged.bind(this));
        useAddSignal("sceneEnvironmentChanged", this.sceneEnvironmentChanged.bind(this));
        useAddSignal("sceneGraphChanged", this.sceneGraphChanged.bind(this));
        useAddSignal("cameraChanged", this.cameraChanged.bind(this));
        useAddSignal("cameraReset", this.viewer.updateAspectRatio.bind(this.viewer));
        useAddSignal("viewportCameraChanged", this.viewportCameraChanged.bind(this));
        useAddSignal("viewportShadingChanged", this.viewportShadingChanged.bind(this));

        useAddSignal("objectSelected", this.objectSelected.bind(this));
        useAddSignal("objectFocused", this.objectFocused.bind(this));
        useAddSignal("objectAdded", this.objectAdded.bind(this));
        useAddSignal("objectChanged", this.objectChanged.bind(this));
        useAddSignal("objectRemoved", this.objectRemoved.bind(this));

        useAddSignal("geometryChanged", this.geometryChanged.bind(this));
        useAddSignal("materialChanged", this.materialChanged.bind(this));

        useAddSignal("sceneResize", this.sceneResize.bind(this));
        useAddSignal("showGridChanged", this.showGridChanged.bind(this));

        useAddSignal("scriptAdded",this.scriptAdded.bind(this));
        useAddSignal("scriptRemoved",this.scriptRemoved.bind(this));
        useAddSignal("scriptChanged",this.scriptChanged.bind(this));
    }

    /**
     * 判断对象能否作为视口选择目标，仅排除空值、场景根节点和视口自身的相机。
     * @param object - 待检查的场景对象，取消选择时传 `null`。
     * @returns 对象通过上述筛选时为 `true`，不检查可见性或射线命中情况。
     */
    objectIsCanPick(object:THREE.Object3D | null){
        return object !== null && object !== this.viewer.scene && object !== this.viewer.camera;
    }

    /**
     * 场景清空后让相机重新对准原点，恢复项目帧率、阴影和色调映射配置，按需加载环境并重绘。
     */
    sceneCleared() {
        this.viewer.modules.controls.setTarget(0, 0, 0,true);
        this.viewer.pathtracer?.reset();

        const rendererConfig = App.project.getKey("renderer");
        App.FPS = rendererConfig.fps;
        this.viewer.renderer.shadowMap.enabled = rendererConfig.shadow.enabled;
        this.viewer.renderer.shadowMap.type = rendererConfig.shadow.type;
        this.viewer.renderer.toneMapping = rendererConfig.toneMapping;
        this.viewer.renderer.toneMappingExposure = rendererConfig.toneMappingExposure

        if(this.viewer.options.hdr){
            this.viewer.loadEnv(true);
        }

        this.viewer.initPT();
        this.viewer.render();
    }

    /**
     * 切换已创建的变换控制器的操作模式。
     * @param mode - `translate` 平移、`rotate` 旋转或 `scale` 缩放。
     */
    transformModeChanged(mode) {
        this.viewer.modules.transformControls?.setMode(mode);
    }

    /**
     * 设置变换控制器的平移吸附步长。
     * @param dist - 相邻吸附位置之间的距离，使用场景长度单位。
     */
    snapChanged(dist:number) {
        this.viewer.modules.transformControls?.setTranslationSnap(dist);
    }

    /**
     * 切换变换控制器使用的坐标系。
     * @param space - `world` 使用世界坐标系，`local` 使用对象自身的局部坐标系。
     */
    spaceChanged(space:"world" | "local") {
        this.viewer.modules.transformControls?.setSpace(space);
    }

    /**
     * 后处理开关变化时切换选中高亮方式并重绘视口。
     * @param enabled - 开启时隐藏包围框并使用可用的轮廓通道，关闭时清除轮廓并重算选中包围框。
     */
    effectEnabledChange(enabled:boolean){
        if(enabled){
            this.viewer.selectionBox.visible = false;

            if (this.objectIsCanPick(App.selected) && this.viewer.modules.effect.outlinePass) {
                this.viewer.modules.effect.outlinePass.selectedObjects = [App.selected as THREE.Object3D];
            }
        }else{
            if(this.viewer.modules.effect.outlinePass){
                this.viewer.modules.effect.outlinePass.selectedObjects = [];
            }

            if (this.objectIsCanPick(App.selected)) {
                this.viewer.box.setFromObject(App.selected as THREE.Object3D, true);
                if (!this.viewer.box.isEmpty()) {
                    this.viewer.selectionBox.visible = true;
                }
            }
        }

        this.render();
    }

    /**
     * 将场景对象的材质标记为需要更新，并立即重绘视口。
     */
    rendererUpdated() {
        this.viewer.scene.traverse(function (child) {
            if (child.material !== undefined) {
                (<THREE.Material>child.material).needsUpdate = true;
            }
        });
        this.viewer.render();
    }

    /**
     * 将新渲染器交给视口安装，更新画布和渲染循环。
     * @param newRenderer - 已创建的 WebGL 渲染器。
     */
    rendererCreated(newRenderer: THREE.WebGLRenderer) {
        this.viewer.engineCreated(newRenderer);
    }

    /** 根据当前项目配置重新创建并安装渲染器。 */
    rendererConfigUpdate(){
        this.viewer.createEngine();
    }

    /**
     * 使用当前视口的渲染器检测可用的压缩纹理格式。
     * @param ktx2Loader - 接收检测结果的 KTX2 加载器。
     */
    rendererDetectKTX2Support( ktx2Loader ) {
        ktx2Loader.detectSupport(this.viewer.renderer);
    }

    /**
     * 替换场景背景，派发 `onSceneBackgroundChange` 并更新路径追踪背景和视口。
     * 环境使用背景时，更换全景贴图也会同步环境贴图和旋转角。
     * @param backgroundType - 背景模式，空字符串清空背景，其他值分别选择纯色、普通贴图或全景贴图。
     * @param backgroundColor - `Color` 模式使用的颜色字符串。
     * @param backgroundTexture - `Texture` 模式使用的普通贴图。
     * @param backgroundEquirectangularTexture - 全景背景贴图，将设置为等距柱状反射映射。
     * @param backgroundBlurriness - 全景背景模糊度，0 表示不模糊。
     * @param backgroundIntensity - 全景背景亮度的乘数。
     * @param backgroundRotation - 全景背景绕 Y 轴旋转的角度，单位为度。
     */
    sceneBackgroundChanged(backgroundType:"" | "Color" | "Texture" | "Equirectangular", backgroundColor:string, backgroundTexture, backgroundEquirectangularTexture, backgroundBlurriness:number,backgroundIntensity:number, backgroundRotation:number){
        this.viewer.scene.background = null;

        switch (backgroundType) {
            case 'Color':
                this.viewer.scene.background = new THREE.Color(backgroundColor);
                break;
            case 'Texture':
                if (backgroundTexture) {
                    this.viewer.scene.background = backgroundTexture;
                }
                break;
            case 'Equirectangular':
                if (backgroundEquirectangularTexture) {
                    backgroundEquirectangularTexture.mapping = THREE.EquirectangularReflectionMapping;

                    this.viewer.scene.background = backgroundEquirectangularTexture;
                    this.viewer.scene.backgroundBlurriness = backgroundBlurriness;
                    this.viewer.scene.backgroundIntensity = backgroundIntensity;
                    this.viewer.scene.backgroundRotation.y = backgroundRotation * THREE.MathUtils.DEG2RAD;

                    if (this.useBackgroundAsEnvironment) {
                        this.viewer.scene.environment = this.viewer.scene.background as THREE.Texture;
                        this.viewer.scene.environmentRotation.y = backgroundRotation * THREE.MathUtils.DEG2RAD;
                    }
                }
                break;
        }

        this.viewer.dispatchEvent({type:"onSceneBackgroundChange",backgroundType:backgroundType,background:this.viewer.scene.background})

        this.viewer.updatePTBackground();
        this.render();
    }

    /**
     * 重新设置场景环境，派发 `onSceneEnvironmentChange` 并更新路径追踪环境和视口。
     * @param environmentType - 空字符串清空环境，`Background` 复用背景贴图和旋转角，`Equirectangular` 使用全景贴图，`ModelViewer` 生成室内环境。
     * @param environmentEquirectangularTexture - 全景模式使用的环境贴图，将设置为等距柱状反射映射。
     * @throws 背景为 `null` 时选择 `Background` 会因无法设置贴图映射而抛出异常。
     */
    sceneEnvironmentChanged(environmentType: '' | 'Background' | 'Equirectangular' | 'ModelViewer', environmentEquirectangularTexture: THREE.Texture){
        this.viewer.scene.environment = null;
        this.useBackgroundAsEnvironment = false;

        switch (environmentType) {
            case 'Background':
                this.useBackgroundAsEnvironment = true;

                this.viewer.scene.environment = this.viewer.scene.background as THREE.Texture;
                this.viewer.scene.environment.mapping = THREE.EquirectangularReflectionMapping;
                this.viewer.scene.environmentRotation.y = this.viewer.scene.backgroundRotation.y;
                break;
            case 'Equirectangular':
                if (environmentEquirectangularTexture) {
                    this.viewer.scene.environment = environmentEquirectangularTexture;
                    this.viewer.scene.environment.mapping = THREE.EquirectangularReflectionMapping;
                }
                break;
            case 'ModelViewer':
                if(!this.viewer.pmremGenerator){
                    // 创建一个PMREMGenerator，从立方体映射环境纹理生成预过滤的 Mipmap 辐射环境贴图
                    this.viewer.pmremGenerator = new THREE.PMREMGenerator(this.viewer.renderer);
                    this.viewer.pmremGenerator.compileEquirectangularShader();
                }

                this.viewer.scene.environment = this.viewer.pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;

                break;
        }

        this.viewer.dispatchEvent({type:"onSceneEnvironmentChange",environmentType:environmentType,environment:this.viewer.scene.environment})

        this.viewer.updatePTEnvironment();

        this.render();
    }

    /**
     * 场景层级变化后重新初始化路径追踪并重绘视口。
     */
    sceneGraphChanged(){
        this.viewer.initPT();
        this.render();
    }

    /**
     * 相机参数变化后重置路径追踪累积结果并重绘视口。
     */
    cameraChanged(){
        this.viewer.pathtracer?.reset();
        this.render();
    }

    /**
     * 更新视口相机的投影并重绘。只有使用应用默认相机时才启用相机控制器。
     */
    viewportCameraChanged(){
        const viewportCamera = App.viewportCamera;
        if ( viewportCamera.isPerspectiveCamera || viewportCamera.isOrthographicCamera ) {
            this.viewer.updateAspectRatio();
        }

        if (viewportCamera.isPerspectiveCamera) {
            (<THREE.PerspectiveCamera>viewportCamera).aspect = App.camera.aspect;
            viewportCamera.projectionMatrix.copy(App.camera.projectionMatrix);
        } else if ( viewportCamera.isOrthographicCamera ) {
            // TODO
        }

        // 设置用户Camera时禁用EditorControls
        this.viewer.modules.controls.enabled = (viewportCamera === App.camera);

        // 替换控制器相机
        // this.viewer.modules.controls.camera = viewportCamera;

        this.viewer.initPT();
        this.render();
    }

    /**
     * 应用当前着色模式，写实模式初始化路径追踪，实体、法线和线框模式分别清除或设置覆盖材质。
     * 启用轮廓后处理时，场景覆盖材质可能不生效。
     * @link https://github.com/mrdoob/three.js/issues/30577
     */
    viewportShadingChanged(){
        const viewportShading = App.viewportShading;

        switch (viewportShading) {
            case 'realistic':
                this.viewer.pathtracer?.init(this.viewer.scene, this.viewer.camera);
                break;
            case 'solid':
                this.viewer.scene.overrideMaterial = null;
                break;
            case 'normals':
                this.viewer.scene.overrideMaterial = new THREE.MeshNormalMaterial();
                break;
            case 'wireframe':
                console.log("wireframe")
                this.viewer.scene.overrideMaterial = new THREE.MeshBasicMaterial({color: 0x000000, wireframe: true});
                break;
        }

        this.render();
    }

    /**
     * 隐藏旧包围框并解绑变换控制器，再为可选目标显示轮廓或包围框并绑定控制器。
     * @param object - 当前选中的场景对象，取消选择时传 `null`。
     */
    objectSelected(object){
        this.viewer.selectionBox.visible = false;

        this.viewer.modules.transformControls?.detach();
        if (this.objectIsCanPick(object)) {
            if(this.viewer.modules.effect.enabled && this.viewer.modules.effect.outlinePass){
                this.viewer.modules.effect.outlinePass.selectedObjects = [object];
            }else{
                this.viewer.box.setFromObject(object, true);
                if (!this.viewer.box.isEmpty()) {
                    this.viewer.selectionBox.visible = true;
                }
            }
            this.viewer.modules.transformControls?.attach(object);
        }
        this.render();
    }

    /**
     * 通过相机控制器将视角聚焦到目标对象。
     * @param object - 用于计算取景范围的场景对象。
     */
    objectFocused(object){
        focusObject(object,this.viewer.modules.controls);
    }

    /**
     * 对象加入场景后重新计算场景包围框。
     */
    objectAdded(){
        this.viewer.computedSceneBox3();
    }

    /**
     * 按对象类型刷新透视投影和辅助对象，重新初始化路径追踪并重绘。选中对象变化时还会重算包围框。
     * @param object - 属性发生变化的场景对象。
     */
    objectChanged(object){
        if (App.selected === object) {
            this.viewer.box.setFromObject(object, true);

            this.viewer.computedSceneBox3();
        }
        if (object.isPerspectiveCamera) {
            object.updateProjectionMatrix();
        }
        const helper = App.helpers[object.id];
        if (helper !== undefined && !helper.isSkeletonHelper) {
            helper.update();
        }

        this.viewer.initPT();
        this.render();
    }

    /**
     * 恢复相机交互，解除变换控制器对已移除对象的绑定并重算场景包围框。
     * @param object - 已从场景移除的对象。
     */
    objectRemoved(object){
        this.viewer.modules.controls.enabled = true;
        if (this.viewer.modules.transformControls && object === this.viewer.modules.transformControls.object) {
            this.viewer.modules.transformControls.detach();
        }

        this.viewer.computedSceneBox3();
    }

    /**
     * 几何体变化后更新选择范围、重新初始化路径追踪并重绘。
     * @param object - 几何体所属对象，传 `undefined` 时跳过选择范围计算。
     */
    geometryChanged(object){
        if (object !== undefined) {
            this.viewer.box.setFromObject(object, true);
        }

        this.viewer.initPT();
        this.render();
    }

    /**
     * 材质变化后刷新路径追踪材质并重绘视口。
     */
    materialChanged(){
        this.viewer.updatePTMaterials();
        this.render();
    }

    /**
     * 按容器尺寸更新投影、渲染器、已启用的后处理和路径追踪，刷新方向辅助器和级联阴影视锥后重绘。
     */
    sceneResize(){
        this.viewer.updateAspectRatio();
        this.viewer.renderer?.setSize(this.viewer.container.offsetWidth,this.viewer.container.offsetHeight);
        if(this.viewer.modules.effect.enabled && this.viewer.modules.effect.composer){
            this.viewer.modules.effect.composer.setSize(this.viewer.container.offsetWidth,this.viewer.container.offsetHeight);
            if(Effect.PassMap.has("FXAA")){
                const FXAA = Effect.PassMap.get("FXAA") as ShaderPass;
                const pixelRatio = this.viewer.renderer.getPixelRatio();
                FXAA.material.uniforms[ 'resolution' ].value.x = 1 / (this.viewer.container.offsetWidth * pixelRatio);
                FXAA.material.uniforms[ 'resolution' ].value.y = 1 / (this.viewer.container.offsetHeight * pixelRatio);
            }
        }
        this.viewer.pathtracer?.setSize();

        this.viewer.css3DRenderer.setSize(this.viewer.container.offsetWidth,this.viewer.container.offsetHeight);
        
        this.viewer.modules.viewHelper.update();

        App.csm.updateFrustums();
        this.render();
    }

    /**
     * 更新已有场景网格的可见性并重绘。
     * @param showGrid - 传 `true` 显示网格，传 `false` 隐藏网格。
     */
    showGridChanged(showGrid:boolean){
        if(this.viewer.grid){
            this.viewer.grid.visible = showGrid;
        }

        this.render();
    }

    /**
     * 脚本添加后按对象 UUID 安装该对象的脚本。
     * @param object - 挂载脚本的场景对象。
     * @param _ - 信号携带的新增脚本，安装时从应用脚本列表读取实际内容。
     */
    scriptAdded(object:THREE.Object3D, _:ISceneScript){
        this.viewer.installScripts([object.uuid]);
    }

    /**
     * 按对象 UUID 和脚本名称卸载脚本。
     * @param object - 原先挂载脚本的场景对象。
     * @param sc - 提供待卸载脚本名称的脚本记录。
     */
    scriptRemoved(object:THREE.Object3D, sc:ISceneScript){
        this.viewer.uninstallScriptsByUuid(object.uuid,sc.name);
    }

    /**
     * 仅在脚本源码变化时按对象和脚本名重新安装脚本。
     * @param attributeName - 发生变化的脚本属性，只有 `source` 触发安装。
     * @param object - 挂载脚本的场景对象。
     * @param sc - 提供脚本名称的变更记录。
     */
    scriptChanged(attributeName:string,object:THREE.Object3D, sc:ISceneScript){
        if(attributeName !== "source") return;

        this.viewer.installScripts([object.uuid],sc.name);
    }

    /**
     * 请求此信号处理器绑定的视口渲染一帧。
     */
    render(){
        this.viewer.render();
    }
}
