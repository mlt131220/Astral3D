/**
 * @author ErSan
 * @email  mlt131220@163.com
 * @date   2025/7/30 18:49
 * @description 资源预览类
 */
import * as THREE from 'three';
import CameraControls from 'camera-controls';
import {CSS3DRenderer} from "three/examples/jsm/renderers/CSS3DRenderer.js";
import {PreviewOptions} from "@/core/preview/PreviewOptions.ts";
import Loader from "@/core/loader/Loader.ts";
import {createDivContainer, deepAssign, parseMaterialZip} from "@/utils";
import {getDefaultBillboardOptions} from "@/core/objects";
import {POSITION} from "@/constant";
import {Emitter} from '@/core/libs/three-nebula';
import ParticleEmitter from "@/core/objects/ParticleEmitter.ts"
import Billboard from "@/core/objects/Billboard.ts";
import {focusObject} from "@/utils/scene/controls.ts";
import {ParticleSystem} from "@/core/viewer/modules";

export interface PreviewerEventMap {
    // 场景当前动画帧循环完成之后渲染之前触发，每一次渲染执行一次
    beforeRender: { };

    // 场景当前帧渲染完成之后触发，每一次渲染执行一次
    afterRender: {  };
}

export interface PreviewerModules {
    controls: CameraControls,
    particleSystem: ParticleSystem,
}

CameraControls.install({
    THREE: {
        Vector2: THREE.Vector2,
        Vector3: THREE.Vector3,
        Vector4: THREE.Vector4,
        Quaternion: THREE.Quaternion,
        Matrix4: THREE.Matrix4,
        Spherical: THREE.Spherical,
        Box3: THREE.Box3,
        Sphere: THREE.Sphere,
        Raycaster: THREE.Raycaster,
    }
});

/** 使用独立的场景、相机和渲染循环预览单项资源，支持模型、材质、贴图、标牌和环境贴图。 */
export default class Preview extends THREE.EventDispatcher<PreviewerEventMap>  {
    public _container: HTMLElement;
    public options: IPreviewSetting;
    public renderer: THREE.WebGLRenderer;
    public camera: THREE.PerspectiveCamera;
    public scene: THREE.Scene;
    public modules: PreviewerModules;
    public css3DRenderer: CSS3DRenderer;

    public timer = new THREE.Timer();
    private resizeObserver: ResizeObserver | null = null;
    private resize: () => void;

    /**
     * 创建并挂载 WebGL 画布和 CSS3D 图层，启动渲染循环并监听容器尺寸。环境贴图异步加载。
     * @param options - 预览配置。省略 `container` 时自动创建容器，省略 `hdr` 时不加载初始环境。
     */
    constructor(options: IPreviewSetting) {
        super();

        this._container = options.container || createDivContainer();

        this.options = PreviewOptions();
        deepAssign(this.options, options);

        const {camera, scene, renderer,css3DRenderer} = this.basicCreation();
        this.camera = camera;
        this.scene = scene;
        this.renderer = renderer;
        this.css3DRenderer = css3DRenderer;
        this._container.appendChild(renderer.domElement);
        this._container.appendChild(css3DRenderer.domElement);

        this.modules = this.initModules();

        this.loadEnv({setBg:true});

        this.renderer.setAnimationLoop(this.animate.bind(this));

        this.resize = this.onResize();
        this.resize();
    }

    /**
     * 读取当前预览容器。
     * @returns 挂载 WebGL 画布并用于测量预览尺寸的元素。
     */
    get container(): HTMLElement {
        return this._container;
    }

    /**
     * 把 WebGL 画布移到新容器并重新监听尺寸，CSS3D 图层仍留在原容器中。
     * @param container - 接收画布的新元素。
     */
    set container(container: HTMLElement) {
        this._container.removeChild(this.renderer.domElement);

        if(this.resizeObserver){
            this.resizeObserver.unobserve(this._container);
            this.resizeObserver.disconnect();
        }

        this._container = container;

        this._container.appendChild(this.renderer.domElement);

        this.resize = this.onResize();
    }

    /**
     * 按当前容器尺寸创建预览用的场景、透视相机和渲染器。
     * @returns 新建的相机、场景、WebGL 渲染器和 CSS3D 渲染器，尚未挂载到容器。
     */
    basicCreation(){
        const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100 * 1000);
        camera.name = "Camera";
        camera.position.set(0, 5, 10);
        camera.lookAt(new THREE.Vector3());

        const scene = new THREE.Scene();
        scene.name = "Scene";

        const renderer = new THREE.WebGLRenderer({
            antialias: true,
            alpha: true,
            preserveDrawingBuffer: false,
            powerPreference: "high-performance",
        });
        renderer.autoClear = false;
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.autoUpdate = false;
        renderer.shadowMap.type = THREE.PCFShadowMap;
        renderer.xr.enabled = false;
        renderer.setClearColor(0x272727, 1);
        renderer.setPixelRatio(Math.max(Math.ceil(window.devicePixelRatio), 1));
        renderer.setSize(this._container.offsetWidth, this._container.offsetHeight);

        const css3DRenderer = new CSS3DRenderer();
        css3DRenderer.setSize(this._container.offsetWidth, this._container.offsetHeight);
        css3DRenderer.domElement.setAttribute("id", "astral-3d-preview-css3DRenderer");
        css3DRenderer.domElement.style.position = 'absolute';
        css3DRenderer.domElement.style.top = '0px';
        css3DRenderer.domElement.style.pointerEvents = 'none';

        return { camera,scene,renderer,css3DRenderer };
    }

    /**
     * 为当前相机和画布创建控制器，向预览场景添加粒子组。
     * @returns 新建的相机控制器和粒子系统。
     */
    initModules():PreviewerModules {
        const controls = new CameraControls(this.camera,this.renderer.domElement);
        controls.addEventListener("update", () => {});

        return {
            controls,
            // 粒子系统
            particleSystem: new ParticleSystem(this),
        }
    }

    /**
     * 异步加载 `options.hdr` 对应的环境贴图并重绘。未配置地址时直接返回，不触发回调。
     * @param options - `setBg` 默认同时设置背景，`extension` 默认从地址推断。成功重绘后调用 `onLoad`，加载失败时调用 `onError`。
     */
    loadEnv(
        options?:{
            setBg?: boolean,
            extension?: string,
            onLoad?: (texture: THREE.Texture) => void,
            onError?: (error: Error) => void
        }
    ) {
        if (!this.options.hdr) return;

        const params = Object.assign({
            setBg: true,
            extension: this.options.hdr.split(".").pop()?.toLowerCase() || 'hdr'
        },options)

        Loader.loadUrlTexture(params.extension, this.options.hdr, (texture: THREE.Texture) => {
            texture.mapping = THREE.EquirectangularReflectionMapping;
            this.scene.environment = texture;
            params.setBg && (this.scene.background = texture);

            this.render();

            params.onLoad && params.onLoad(texture)
        },(err) => params.onError && params.onError(err));
    }

    /**
     * 先清空普通场景对象，再加载资源。模型、材质球、贴图平面和标牌加入场景后自动聚焦，HDR 替换环境和背景。
     * @param fileOrUrl - 本地资源文件或可访问的资源地址。材质使用 ZIP 包。
     * @param type - 预览类型，默认为 `Model`，还支持 `Material`、`Texture`、`Billboard` 和 `HDR`。
     * @returns 成功时解析为预览对象或环境纹理的 Promise。标牌无需等待图片加载完成。类型不支持或加载器报告错误时拒绝。
     */
    load(fileOrUrl:string | File,type:string = "Model") {
        return new Promise(async (resolve, reject) => {
            this.clear();

            let file = fileOrUrl;
            if(!(fileOrUrl instanceof File) && !["Texture","Billboard","HDR"].includes(type)) {
                const response = await fetch(fileOrUrl);
                if (!response.ok) {
                    reject('The network is responding abnormally');
                    return;
                }

                const filename = fileOrUrl.substring(fileOrUrl.lastIndexOf("/") + 1);

                const blob = await response.blob();
                file = new File([blob], filename,{ type: blob.type });
            }

            switch (type) {
                case "Model":
                    Loader.loadFile(file, new THREE.LoadingManager(),null,false).then((model) => {
                        this.scene.add(model);
                        focusObject(model,this.modules.controls);

                        resolve(model);
                    }).catch(error => {
                        reject(error);
                    })
                    break;
                case "Material":
                    parseMaterialZip(file as File)
                        .then((material) => {
                            const geometry = new THREE.SphereGeometry(1, 32, 32, 0, Math.PI * 2, 0, Math.PI);
                            const mesh = new THREE.Mesh(geometry, material);
                            this.scene.add(mesh);

                            focusObject(mesh,this.modules.controls);

                            resolve(mesh);
                        })
                        .catch(error => {
                            reject(error);
                        })
                    break;
                case "Texture":
                    let mapPath = file;
                    if(file instanceof File){
                        mapPath = URL.createObjectURL(file);
                    }

                    const geometry = new THREE.PlaneGeometry(1, 1);
                    const material = new THREE.MeshStandardMaterial({
                        side: THREE.DoubleSide,
                        map: new THREE.TextureLoader().load(mapPath as string,(texture) => {
                            texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
                            texture.repeat.set(1, 1);
                            if(file instanceof File){
                                URL.revokeObjectURL(mapPath as string)
                            }

                            const panel = new THREE.Mesh(geometry, material);

                            this.scene.add(panel);
                            focusObject(panel, this.modules.controls);

                            resolve(panel);
                        },undefined,(err) => reject(err))
                    });

                    break;
                case "Billboard":
                    const _ops = getDefaultBillboardOptions();
                    _ops.image.visible = true;
                    _ops.image.position = POSITION.LEFT;
                    if(file instanceof File){
                        _ops.name = file.name;
                        _ops.image.url = URL.createObjectURL(file);
                    } else {
                        _ops.name = file.substring(file.lastIndexOf("/") + 1);
                        _ops.image.url = file;
                    }

                    const billboard = new Billboard(_ops);

                    const handleBillboardImgLoaded = () => {
                        if(file instanceof File){
                            URL.revokeObjectURL(_ops.image.url);
                        }

                        billboard.removeEventListener("imgLoaded", handleBillboardImgLoaded);
                    }
                    billboard.addEventListener("imgLoaded", handleBillboardImgLoaded);

                    this.scene.add(billboard);
                    focusObject(billboard, this.modules.controls);

                    resolve(billboard);
                    break;
                case "HDR":
                    let hdrPath = file, extension = "hdr";
                    if(file instanceof File){
                        hdrPath = URL.createObjectURL(file);
                        extension = file.name.split(".").pop()?.toLowerCase() || "hdr"
                    }else {
                        extension = file.split(".").pop()?.toLowerCase() || "hdr";
                    }

                    this.options.hdr = hdrPath as string;
                    this.loadEnv({
                        setBg:true,
                        extension:extension,
                        onLoad:(texture) => {
                            if(file instanceof File){
                                URL.revokeObjectURL(hdrPath as string);
                            }

                            resolve(texture);
                        },
                        onError: (error) => {
                            if(file instanceof File){
                                URL.revokeObjectURL(hdrPath as string);
                            }

                            reject(error)
                        }
                    })
                    break;
                default:
                    reject("A type for which previews are not yet supported");
                    break;
            }

            this.render();
        })
    }

    /**
     * 监听容器尺寸变化，以 16 毫秒的间隔合并更新相机投影和 WebGL 画布尺寸。
     * @returns 可立即调用的尺寸同步函数。
     */
    onResize(){
        const resize = () => {
            this.camera.aspect = this._container.offsetWidth / this._container.offsetHeight;
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(this._container.offsetWidth, this._container.offsetHeight);
        }

        let timer: NodeJS.Timeout | null = null;
        this.resizeObserver = new ResizeObserver(() => {
            if (timer) return;
            timer = setTimeout(() => {
                resize();

                timer = null;
            }, 16)
        });
        this.resizeObserver.observe(this._container);

        return resize;
    }

    /**
     * 移除预览场景中未标记 `ignore` 的直接子对象并重绘。保留环境和背景，不释放移除对象的资源。
     */
    clear(){
        for(let i = this.scene.children.length - 1; i >= 0; i--){
            const child = this.scene.children[i];
            if(!child.parent || child.ignore) continue;

            child.parent.remove(child);
        }

        this.render();
    }

    /** 读取帧间隔，更新相机控制器和粒子系统后绘制当前帧。 */
    animate(){
        this.timer.update();

        const delta = this.timer.getDelta();
		
        this.modules.controls.update(delta);

        this.modules.particleSystem.update(delta);

        this.render();
    }

    /** 依次渲染 WebGL 和 CSS3D 图层，在绘制前后分别派发 `beforeRender` 和 `afterRender`。 */
    render(){
        this.dispatchEvent({type: 'beforeRender'});

        this.renderer.autoClear = false;

        this.renderer.render(this.scene, this.camera);

        this.css3DRenderer.render(this.scene, this.camera);

        this.renderer.autoClear = true;

        this.dispatchEvent({type: 'afterRender'});
    }

    /**
     * 停止尺寸监听和动画循环，释放控制器、粒子系统和 WebGL 渲染器，清空环境并移除画布。
     * CSS3D 图层仍留在挂载容器中。
     */
    dispose() {
        this.resizeObserver?.unobserve(this._container);
        this.resizeObserver?.disconnect();

        Object.keys(this.modules).forEach(key => {
            if (this.modules[key].dispose) {
                this.modules[key].dispose();
            }
        })

        this.modules.controls.disconnect();

        this.clear();
        this.scene.background = null;
        this.scene.environment = null;

        this._container.removeChild(this.renderer.domElement);

        this.renderer.setAnimationLoop(null);
        this.renderer.dispose();
        // @ts-ignore
        this.renderer = null;

        // @ts-ignore 清空EventDispatcher监听
        if(this._listeners){
            // @ts-ignore
            Object.keys(this._listeners).forEach(type => {
                // @ts-ignore
                this._listeners[type].forEach(listener => {
                    // @ts-ignore
                    this.removeEventListener(type, listener);
                })
            })
        }
    }

    /* -----------------暂时放在Preview下的工具方法-------------------- */

    /**
     * 将发射器注册到精灵粒子系统，并把包装后的粒子对象加入预览场景。
     * @param emitter - 驱动粒子发射的实例。
     * @param body - 按粒子对象 UUID 缓存的精灵或网格。
     * @param name - 粒子对象名称，默认为 `Particles`。
     * @returns 已加入预览场景的粒子对象。
     */
    addParticle(emitter: Emitter, body: THREE.Sprite | THREE.Mesh, name: string = "Particles") {
        const particleEmitter = new ParticleEmitter(emitter);
        particleEmitter.name = name;

        ParticleSystem.Body3DMap.set(particleEmitter.uuid, body);

        this.modules.particleSystem.spriteSystem.addEmitter(emitter);

        this.scene.add(particleEmitter);

        return particleEmitter;
    }

    /**
     * 重绘并截取 WebGL 画布，不包含 CSS3D 图层。使用完图片后由调用方释放 `image.src` 对应的对象 URL。
     * @returns 设置图片地址后即解析的 Promise，不等待图片解码。画布未生成图像数据时拒绝。
     */
    getViewportImage() {
        return new Promise<HTMLImageElement>((resolve, rejcet) => {
            // @ts-ignore
            const _preserveDrawingBuffer = this.renderer.getContext().preserveDrawingBuffer;
            // @ts-ignore
            this.renderer.getContext().preserveDrawingBuffer = true;
            this.render();

            this.renderer.domElement.toBlob((blob) => {
                if (blob === null) {
                    rejcet('Screenshots fail');
                    return;
                }

                const image = new Image();
                image.src = URL.createObjectURL(blob);

                // @ts-ignore
                this.renderer.getContext().preserveDrawingBuffer = _preserveDrawingBuffer;
                this.render();

                resolve(image);
            });
        });
    }
}
