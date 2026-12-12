/**
 * @author ErSan
 * @email  mlt131220@163.com
 * @date   2025/4/22 10:16
 * @description 应用单例和全局场景管理
 */
import * as THREE from 'three';
// 原生three的扩展
import '../expansion';
import Logger from "@/utils/log/Logger";
import { normalizeMaterialBlending } from "@/utils/scene/blending";
import { Config, Storage, Project, Selector, History as _History, Resource, CSM } from "./modules";
import { AnimationManager } from "../animation/AnimationManager";
import { useAddSignal, useDispatchSignal, useSetSignalActive } from '@/hooks';
import Loader from "@/core/loader/Loader.ts";
import { AddScriptCommand, RemoveScriptCommand } from "@/core/commands/Commands.ts";
import Viewer from "@/core/viewer/Viewer.ts";

const _DEFAULT_CAMERA = new THREE.PerspectiveCamera(45, 1, 0.01, 100 * 1000);
_DEFAULT_CAMERA.name = "默认相机";
_DEFAULT_CAMERA.position.set(0, 5, 10);
_DEFAULT_CAMERA.lookAt(new THREE.Vector3());

/** 管理主场景、视口状态、资源索引和编辑历史。SDK 入口以 App 名称导出共享实例。 */
export class App {
    /**
     * 默认场景
     */
    public scene: THREE.Scene = new THREE.Scene();

    /**
     * 辅助场景
     */
    public sceneHelpers: THREE.Scene = new THREE.Scene();

    /**
     * 场景默认相机
     */
    public camera: THREE.PerspectiveCamera = _DEFAULT_CAMERA.clone();

    /**
     * 当前视口正在使用的相机
     */
    public viewportCamera: THREE.Camera = this.camera;

    /**
     * 当前视口渲染模式
     */
    public viewportShading: string = 'default';

    /**
     * 场景中的几何数据集合
     */
    public geometries: { [uuid: string]: THREE.BufferGeometry } = {};

    /**
     * 场景中的材质集合
     */
    public materials: { [uuid: string]: THREE.Material } = {};

    /**
     * 场景中的贴图集合
     */
    public textures: { [uuid: string]: THREE.Texture } = {};

    /**
     * 场景中的脚本集合
     */
    public scripts: ISceneJson['scripts'] = {};

    /**
     * 场景中的辅助集合
     */
    public helpers: Record<number, THREE.Object3D> = {};

    /**
     * 场景中的相机集合
     */
    public cameras: { [uuid: string]: THREE.Camera } = {};

    /**
     * 场景元数据（即记录更改前的数据以等待还原）
     */
    public metadata: Record<string, any> = {};

    /**
     * 跟踪材质使用的频率
     */
    protected materialsRefCounter: Map<object, number> = new Map();

    /**
     * 场景选中的模型
     */
    public selected: THREE.Object3D | null = null;

    /**
     * 场景锁定的模型
     */
    public locked: THREE.Object3D | null = null;

    /**
     * 日志记录
     */
    public log: typeof Logger = Logger;

    /**
     * 使用 localForage 保存模型、通用数据和配置的本地存储。
     */
    public storage: Storage = new Storage();

    /**
     * 配置项
     */
    public config: Config = new Config(this.storage);

    /**
     * 当前工程相关，包括当前工程配置
     */
    public project: Project = new Project(this);

    /**
     * 模型选择器
     */
    public selector: Selector = new Selector();

    /**
     * 历史记录
     */
    public history: _History = new _History();

    /**
     * 资源管理
     */
    public resource: Resource = new Resource();

    /**
     * 全局动画管理
     */
    public animationManager: AnimationManager = new AnimationManager();

    /**
     * 级联阴影映射
     */
    public csm: CSM = new CSM(this.project.getKey("csm") as IAppProject.CSM);

    /**
     * 限制帧率时两帧之间的最短间隔，单位为秒，0 表示不限帧。
     */
    public singleFrameTime: number = 1 / this.FPS;

    /**
     * 当前视口实例，创建视口时赋值。
     */
    public viewer: Viewer | null = null;

    /** 初始化默认场景和应用模块，登记默认相机并订阅按 UUID 聚焦对象的信号。 */
    constructor() {
        this.scene.name = "默认场景";

        this.addCamera(this.camera);

        useAddSignal("objectFocusByUuid", this.focusByUuid.bind(this))
    }

    /**
     * 读取项目设置的渲染帧率上限。
     * @returns 每秒允许渲染的最大帧数，默认 60，0 表示不限帧。
     */
    get FPS(): number {
        return this.project.getKey("renderer.fps");
    }

    /**
     * 写入项目帧率配置并同步更新 singleFrameTime。
     * @param fps - 每秒允许渲染的最大帧数，设为 0 取消限制。
     */
    set FPS(fps: number) {
        this.project.setKey("renderer.fps", fps, false);

        this.singleFrameTime = fps ? (1 / fps) : 0;
    }

    /**
     * 合并应用初始配置并启动异步同步，本地已保存的偏好优先。
     * @param _config - 要合并到应用默认配置中的键值。
     */
    setConfig(_config: Record<string, any>) {
        this.config.setConfig(_config);
    }

    /**
     * 将来源场景的属性和 UUID 复制到当前场景，并把来源场景的子节点逐个移入。
     * 保留当前场景已有的子节点，迁移结束后统一派发 sceneGraphChanged。
     * @param scene - 与当前场景不同的来源场景，迁移后其子节点列表为空。
     * @returns 原地更新的当前场景。
     */
    setScene(scene: THREE.Scene) {
        this.scene.copy(scene, false)
        // copy方法不会复制uuid，需要手动赋值
        this.scene.uuid = scene.uuid;
        if (this.scene.animations && this.scene.animations.length > 0) this.clipAction(this.scene);

        // 避免对象渲染
        useSetSignalActive('sceneGraphChanged', false);

        while (scene.children.length > 0) {
            this.addObject(scene.children[0]);
        }

        useSetSignalActive('sceneGraphChanged', true);
        useDispatchSignal('sceneGraphChanged');

        return this.scene;
    }

    /**
     * 为对象创建或复用独立的动画混合器，按剪辑 UUID 登记动画动作。
     * @param object - 包含动画的节点，其 animations 中的剪辑会被替换为对应动作。
     */
    clipAction(object: THREE.Object3D) {
        if (!object.animations || !object.animations.length) return;

        // 每个包含动画的模型都会有自己的混合器，因为如果采用共用scene混合器方案会造成全场景动画播放进度统一的情况
        let mixer = this.animationManager.mixerMap.get(object.uuid);
        if (!mixer) {
            mixer = new THREE.AnimationMixer(object);
            this.animationManager.mixerMap.set(object.uuid, mixer);
        }

        object.animations.forEach((animation, index) => {
            if ((animation instanceof THREE.AnimationAction) && animation.getClip()) {
                this.animationManager.actionMap.set(animation.getClip().uuid, animation)

                return;
            }

            if (!(animation instanceof THREE.AnimationClip)) return;

            const action = (<THREE.AnimationMixer>mixer).clipAction(animation, object);
            // @ts-ignore
            object.animations[index] = action;

            this.animationManager.actionMap.set(animation.uuid, action);
        })
    }

    /**
     * 挂载对象并登记子树的动画、几何体、材质、相机和辅助对象，跳过标记为 ignore 的子树。
     * 为参与登记的非灯光节点开启阴影投射与接收，随后派发 objectAdded 和 sceneGraphChanged。
     * @param object - 待添加的对象，缺少 traverseByCondition 的节点会改用 SDK 的 Object3D 原型。
     * @param parent - 目标父节点。省略时追加到主场景，显式指定时应先将对象从原父节点移除。
     * @param index - 仅指定父节点时有效的子节点插入索引，默认为 0。
     */
    addObject(object: THREE.Object3D, parent?: THREE.Object3D, index?: number) {
        // 使用自己版本threejs(比如插件)创建的物体调用此方法时需要递归修复原型链
        const fixPrototypeChain = (obj: THREE.Object3D) => {
            if (!obj.traverseByCondition) {
                Object.setPrototypeOf(obj, THREE.Object3D.prototype);
            }
            obj.children.forEach(child => child.traverse(c => fixPrototypeChain(c)));
        };

        fixPrototypeChain(object);

        object.traverseByCondition((child) => {
            if (child.animations && child.animations.length > 0) this.clipAction(child);
            if (child.geometry !== undefined) this.addGeometry(child.geometry);
            if (child.material !== undefined) this.addMaterial(child.material);
            this.addCamera(child);
            this.addHelper(child);

            // 20250325: 除灯光外默认全打开接收与投射阴影
            if (child.isLight) return;

            child.castShadow = true;
            child.receiveShadow = true;
        }, (child) => !child.ignore);

        if (parent === undefined) {
            this.scene.add(object);
        } else {
            parent.children.splice(index || 0, 0, object);
            object.parent = parent;
        }

        useDispatchSignal('objectAdded', object);
        useDispatchSignal('sceneGraphChanged');
    }

    /**
     * 更换对象的父节点并更新场景树。局部变换保持不变，世界变换可能改变。
     * @param object - 要移动的对象。
     * @param parent - 目标父节点，传入 undefined 时使用主场景。
     * @param before - 插入位置之后的已有子节点，传入 undefined 时追加到末尾。
     */
    moveObject(object: THREE.Object3D, parent: THREE.Object3D, before: THREE.Object3D) {
        if (parent === undefined) {
            parent = this.scene;
        }

        parent.add(object);

        // 对子数组进行排序
        if (before !== undefined) {
            const index = parent.children.indexOf(before);
            parent.children.splice(index, 0, object);
            parent.children.pop();
        }

        useDispatchSignal('sceneGraphChanged');
    }

    /**
     * 直接重命名对象并通知场景树更新。
     * @param object - 要重命名的节点。
     * @param name - 写入对象 name 属性的新名称。
     */
    nameObject(object: THREE.Object3D, name: string) {
        object.name = name;
        useDispatchSignal('sceneGraphChanged');
    }

    /**
     * 从父节点移除对象，注销子树中的相机和辅助对象，并减少材质引用计数。
     * @param object - 要移除的对象。没有父节点或标记为 ignore 时跳过。
     */
    removeObject(object: THREE.Object3D) {
        // 由于含有ignore属性的对象与业务关联，不受scene管控
        // object.parent === null避免删除相机或场景
        if (object.parent === null || object.ignore) return;

        object.traverseByCondition((child: THREE.Object3D) => {
            this.removeCamera(child);
            this.removeHelper(child);
            if (child.material !== undefined) this.removeMaterial(child.material);
        }, (child: THREE.Object3D) => !child.ignore);

        object.parent.remove(object);

        useDispatchSignal('objectRemoved', object);
        useDispatchSignal('sceneGraphChanged');
    }

    /**
     * 按 UUID 登记几何体，替换同 UUID 的旧记录。
     * @param geometry - 要加入几何体索引的实例。
     */
    addGeometry(geometry: THREE.BufferGeometry) {
        this.geometries[geometry.uuid] = geometry;
    }

    /**
     * 重命名几何体并通知场景树更新。
     * @param geometry - 要修改的几何体，共用该实例的网格均可见此变化。
     * @param name - 几何体的新名称。
     */
    setGeometryName(geometry: THREE.BufferGeometry, name: string) {
        geometry.name = name;
        useDispatchSignal('sceneGraphChanged');
    }

    /**
     * 逐项增加材质引用计数，完成后派发一次 materialAdded 信号。
     * @param material - 单个材质或材质数组，同一实例重复出现会分别计数。
     */
    addMaterial(material: THREE.Material | THREE.Material[]) {
        if (Array.isArray(material)) {
            for (let i = 0, l = material.length; i < l; i++) {
                this.addMaterialToRefCounter(material[i]);
            }
        } else {
            this.addMaterialToRefCounter(material);
        }

        useDispatchSignal('materialAdded');
    }

    /**
     * 规范化材质混合设置并增加一次引用。首次引用时按 UUID 登记材质，接入已启用的级联阴影。
     * @param material - 按对象引用计数的材质实例。
     */
    addMaterialToRefCounter(material: THREE.Material) {
        normalizeMaterialBlending(material);
        let materialsRefCounter = this.materialsRefCounter;
        let count = materialsRefCounter.get(material);

        if (count === undefined) {
            materialsRefCounter.set(material, 1);
            this.materials[material.uuid] = material;

            // 材质添加到csm
            this.csm.setupMaterial(material);
            material.needsUpdate = true;
        } else {
            count++;
            materialsRefCounter.set(material, count);
        }
    }

    /**
     * 逐项减少材质引用计数，完成后派发一次 materialRemoved 信号。
     * @param material - 已登记的单个材质或材质数组，应与增加引用时的实例和次数匹配。
     */
    removeMaterial(material: THREE.Material | THREE.Material[]) {
        if (Array.isArray(material)) {
            for (let i = 0, l = material.length; i < l; i++) {
                this.removeMaterialFromRefCounter(material[i]);
            }
        } else {
            this.removeMaterialFromRefCounter(material);
        }

        useDispatchSignal('materialRemoved');
    }

    /**
     * 减少一次引用。计数归零时移除材质索引，不调用材质的 dispose。
     * @param material - 已通过 addMaterialToRefCounter 登记的材质实例。
     */
    removeMaterialFromRefCounter(material: THREE.Material) {
        let materialsRefCounter = this.materialsRefCounter;
        let count = materialsRefCounter.get(material) as number;
        count--;

        if (count === 0) {
            materialsRefCounter.delete(material);
            delete this.materials[material.uuid];
        } else {
            materialsRefCounter.set(material, count);
        }
    }

    /**
     * 查询应用的材质索引。
     * @param uuid - 材质的 UUID。
     * @returns 已登记的材质实例，未找到时返回 undefined。
     */
    getMaterialByUuid(uuid: string) {
        return this.materials[uuid];
    }

    /**
     * 重命名材质并通知场景树更新。
     * @param material - 要修改的材质，共用该实例的对象均可见此变化。
     * @param name - 材质的新名称。
     */
    setMaterialName(material: THREE.Material, name: string) {
        material.name = name;
        useDispatchSignal('sceneGraphChanged');
    }

    /**
     * 按 UUID 登记贴图，覆盖同 UUID 的旧记录。
     * @param texture - 已创建的纹理实例。
     */
    addTexture(texture: THREE.Texture) {
        this.textures[texture.uuid] = texture;
    }

    /**
     * 按 UUID 登记相机并派发 cameraAdded 信号，不改变场景层级。
     * @param camera - 带有 isCamera 标记的相机。
     */
    addCamera(camera: THREE.Camera) {
        if (camera.isCamera) {
            this.cameras[camera.uuid] = camera;
            useDispatchSignal('cameraAdded', camera);
        }
    }

    /**
     * 从索引中注销已登记的相机并派发 cameraRemoved 信号，不改变场景层级。
     * @param camera - 提供待查 UUID 的场景节点。
     */
    removeCamera(camera: THREE.Camera | THREE.Object3D) {
        if (this.cameras[camera.uuid] !== undefined) {
            delete this.cameras[camera.uuid];
            useDispatchSignal('cameraRemoved', camera);
        }
    }

    /**
     * 将辅助对象挂到辅助场景，并按目标对象的数字 ID 建立索引。
     * @param object - 需要辅助显示的节点。
     * @param helper - 自定义辅助对象。省略时为相机、支持的灯光、蒙皮网格或根骨骼创建辅助对象和拾取代理。
     */
    addHelper(object: any, helper?: THREE.Object3D) {
        if (helper === undefined) {
            if (object.isCamera) {
                helper = new THREE.CameraHelper(object);
            } else if (object.isPointLight) {
                helper = new THREE.PointLightHelper(object, 1);
            } else if (object.isDirectionalLight) {
                helper = new THREE.DirectionalLightHelper(object, 1);
            } else if (object.isSpotLight) {
                helper = new THREE.SpotLightHelper(object);
            } else if (object.isHemisphereLight) {
                helper = new THREE.HemisphereLightHelper(object, 1);
            } else if (object.isSkinnedMesh && object.skeleton?.bones) {
                helper = new THREE.SkeletonHelper(object.skeleton.bones[0]);
            } else if (object.isBone && object.parent?.isBone !== true) {
                helper = new THREE.SkeletonHelper(object);
            } else {
                // no helper for this object type
                return;
            }

            let geometry = new THREE.SphereGeometry(2, 4, 2);
            let material = new THREE.MeshBasicMaterial({ color: 0xff0000, visible: false });
            const picker = new THREE.Mesh(geometry, material);
            picker.name = 'picker';
            picker.proxy = object;
            helper.add(picker);
        }

        this.sceneHelpers.add(helper);
        this.helpers[object.id] = helper;
    }

    /**
     * 将关联的辅助对象从父节点移除，同时删除其索引。
     * @param object - 辅助对象对应的目标节点。
     */
    removeHelper(object: THREE.Object3D) {
        if (this.helpers[object.id] !== undefined) {
            const helper = this.helpers[object.id];
            helper.parent?.remove(helper);
            delete this.helpers[object.id];
        }
    }

    /**
     * 通过可撤销命令将脚本追加到对象的脚本列表。
     * @param object - 挂载脚本的场景节点。
     * @param script - 要追加的脚本实例，允许同名脚本。
     */
    addScript(object: THREE.Object3D, script: ISceneScript) {
        this.execute(new AddScriptCommand(object, script));
    }

    /**
     * 通过可撤销命令移除首个同名脚本。
     * @param object - 已在 scripts 中登记脚本列表的场景节点。
     * @param script - 要移除的脚本，请传入首个同名实例以便撤销时还原。
     * @throws 对象尚无脚本列表时抛出 TypeError。
     */
    removeScript(object: THREE.Object3D, script: ISceneScript) {
        this.execute(new RemoveScriptCommand(object, script));
    }

    /**
     * 读取对象材质或指定槽位。
     * @param object - 要查询的场景对象。
     * @param slot - 从 0 开始的材质数组索引，单材质对象忽略此参数。
     * @returns 对应材质，缺失时为 undefined。多材质对象传入 undefined 时返回整个数组。
     */
    getObjectMaterial(object: THREE.Object3D, slot: number) {
        let material = object.material;

        if (Array.isArray(material) && slot !== undefined) {
            material = material[slot];
        }
        return material;
    }

    /**
     * 规范化新材质的混合设置并直接赋值，不调整材质引用计数。
     * @param object - 要修改的场景对象。
     * @param slot - 多材质对象要替换的数组索引，传入 undefined 时替换整个 material 属性。
     * @param newMaterial - 要使用的材质实例。
     */
    setObjectMaterial(object: THREE.Object3D, slot: number | undefined, newMaterial: THREE.Material) {
        normalizeMaterialBlending(newMaterial);
        if (Array.isArray(object.material) && slot !== undefined) {
            object.material[slot] = newMaterial;
        } else {
            object.material = newMaterial;
        }
    }

    /**
     * 切换当前视口相机并派发 viewportCameraChanged 信号。
     * @param uuid - 已在 cameras 中登记的相机 UUID。无效值会使 viewportCamera 变为 undefined。
     */
    setViewportCamera(uuid: string) {
        this.viewportCamera = this.cameras[uuid];
        useDispatchSignal('viewportCameraChanged');
    }

    /**
     * 切换视口着色模式并通知视图更新。
     * @param value - Viewer 处理的模式名，例如 solid、normals、wireframe 或 realistic。
     */
    setViewportShading(value: string) {
        this.viewportShading = value;
        useDispatchSignal("viewportShadingChanged");
    }

    /**
     * 清除 IFC 构件高亮，并通过选择器更新当前选中对象。
     * @param object - 要选中的场景对象。
     */
    select(object: THREE.Object3D) {
        this.selector.select(object);
    }

    /**
     * 按数字 ID 选择默认相机或场景节点。没有匹配项时保留当前选择。
     * @param id - 对象在当前运行时的数字 ID。
     */
    selectById(id: number) {
        if (id === this.camera.id) {
            this.select(this.camera);
            return;
        }

        const obj = this.scene.getObjectById(id);

        obj && this.select(obj);
    }

    /**
     * 遍历主场景并选中 UUID 匹配的节点，未找到时保留当前选择。
     * @param uuid - 目标节点的 UUID。
     */
    selectByUuid(uuid: string) {
        const scope = this;
        this.scene.traverse(function (child: THREE.Object3D) {
            if (child.uuid === uuid) {
                scope.select(child);
            }
        });
    }

    /**
     * 取消对象选择并清除 IFC 构件高亮和属性展示。
     */
    deselect() {
        this.selector.deselect();
    }

    /**
     * 记录锁定对象并派发 objectLocked 信号。
     * @param object - 需要锁定的对象，省略或传入 null 时使用当前选中对象。没有目标时跳过。
     */
    lock(object?: THREE.Object3D | null) {
        if (!object) {
            object = this.selected;
        }

        if (object) {
            this.locked = object;
            useDispatchSignal('objectLocked', object);
        }
    }

    /**
     * 清空锁定对象并派发 objectUnlocked 信号。
     */
    unlock() {
        this.locked = null;
        useDispatchSignal('objectUnlocked');
    }

    /**
     * 通过 objectFocused 信号请求视图聚焦指定对象。
     * @param object - 作为取景目标的场景对象。
     */
    focus(object: THREE.Object3D) {
        if (object !== undefined) {
            useDispatchSignal('objectFocused', object);
        }
    }

    /**
     * 在主场景中查找对象，找到后请求视图聚焦。
     * @param id - 目标对象在当前运行时的数字 ID。
     */
    focusById(id: number) {
        const obj = this.scene.getObjectById(id);

        obj && this.focus(obj);
    }

    /**
     * 按 UUID 查找场景对象，找到后请求视图聚焦。
     * @param uuid - 目标对象的 UUID。收到 undefined 时取消选择。
     */
    focusByUuid(uuid: string) {
        if (uuid === undefined) {
            this.deselect();
            return;
        }

        const obj = this.getObjectByUuid(uuid);
        obj && this.focus(obj);
    }

    /**
     * 在主场景及其后代中递归查找节点。
     * @param uuid - 要匹配的对象 UUID。
     * @returns 首个匹配节点，未找到时返回 undefined。
     */
    getObjectByUuid(uuid: string) {
        return this.scene.getObjectByProperty('uuid', uuid);
    }

    /**
     * 将对象包含的网格收集为一维数组。
     * @param object - 遍历起点。
     * @returns 网格数组。起点是网格时数组中只有该节点，否则按遍历顺序收集所有后代网格。
     */
    traverseMeshToArr(object: THREE.Object3D) {
        if (object.isMesh) return [object];

        const arr: THREE.Mesh[] = [];
        object.traverse((item: THREE.Object3D) => {
            if (item.isMesh) {
                arr.push(item as THREE.Mesh);
            }
        })

        return arr;
    }

    /**
     * 同步遍历源对象与递归克隆中的对应节点
     * @param sourceObject 源对象
     * @param clonedObject 克隆对象
     * @param callback 节点处理回调
     * @returns 无返回值
     */
    private traverseClonedObjectPair(sourceObject: THREE.Object3D, clonedObject: THREE.Object3D, callback: (source: THREE.Object3D, cloned: THREE.Object3D) => void): void {
        callback(sourceObject, clonedObject);

        sourceObject.children.forEach((sourceChild, index) => {
            this.traverseClonedObjectPair(sourceChild, clonedObject.children[index], callback);
        });
    }

    /**
     * 递归克隆对象并为每个节点复制动画剪辑。轨道名首段匹配源子树节点 UUID 时，
     * 将该段替换为对应副本的 UUID，其余轨道名不变。
     * @param object - 需要连同后代一起复制的根节点。
     * @returns 尚未加入场景的副本，动画动作已转换为独立剪辑。
     */
    cloneObject(object: THREE.Object3D): THREE.Object3D {
        const clonedObject = object.clone();
        const clonedUuidMap = new Map<string, string>();

        this.traverseClonedObjectPair(object, clonedObject, (source, cloned) => {
            clonedUuidMap.set(source.uuid, cloned.uuid);
        });

        this.traverseClonedObjectPair(object, clonedObject, (source, cloned) => {
            const clonedAnimations: THREE.AnimationClip[] = [];

            source.animations.forEach(animation => {
                const sourceClip = animation instanceof THREE.AnimationAction ? animation.getClip() : animation;
                if (!(sourceClip instanceof THREE.AnimationClip)) return;

                const clonedClip = sourceClip.clone();
                clonedClip.tracks.forEach(track => {
                    const separatorIndex = track.name.indexOf('.');
                    if (separatorIndex < 0) return;

                    const clonedUuid = clonedUuidMap.get(track.name.slice(0, separatorIndex));
                    if (clonedUuid) track.name = clonedUuid + track.name.slice(separatorIndex);
                });
                clonedAnimations.push(clonedClip);
            });

            cloned.animations = clonedAnimations;
        });

        return clonedObject;
    }

    /**
     * 复制场景并跳过标记为 ignore 的直属子节点。保留下来的子树不再逐层过滤。
     * @returns 场景和各节点均沿用原 UUID 的场景副本。
     */
    getSceneWithoutIgnore() {
        const newScene = this.scene.clone(false);
        newScene.uuid = this.scene.uuid;
        this.scene.children.forEach((item) => {
            if (!item.ignore) {
                const model = item.clone();
                this.traverseClonedObjectPair(item, model, (source, cloned) => {
                    cloned.uuid = source.uuid;
                });
                newScene.add(model);
            }
        })

        return newScene;
    }

    /**
     * 创建标准 PBR 材质，先应用属性再加载贴图。normal 与 bump 同时存在时仅加载 normal。
     * @param textures - 槽位到 URL 或纹理的映射，默认为空。支持 baseColor、normal、bump、
     * displacement、roughness、metalness、ao、emissive、alpha、env 和 light。
     * @param properties - 直接赋给材质的属性，默认为空。未指定 displacementScale 时取 0。
     * @returns 所选贴图全部就绪后以新材质兑现的 Promise。
     * @throws 任一所选贴图加载失败时，Promise 被拒绝，原因为对应的加载错误。
     */
    createPBRMaterial(textures: { [type: string]: string | THREE.Texture } = {}, properties: any = {}): Promise<THREE.MeshStandardMaterial> {
        return new Promise((resolve, reject) => {
            const material = new THREE.MeshStandardMaterial({
                // 位移贴图对网格的影响程度默认设置为0
                displacementScale: 0
            });

            properties && Object.keys(properties).forEach(key => {
                material[key] = properties[key];
            });
            normalizeMaterialBlending(material);

            const num = new Proxy({ value: 10 }, {
                set(target: { value: number }, p: string | symbol, newValue: any): boolean {
                    target[p] = newValue;
                    if (p === 'value' && newValue === 0) {
                        resolve(material);
                    }

                    return true;
                }
            })

            // 基础颜色贴图(高光反射/光泽度工作流:diffuse, 金属/粗糙度工作流:baseColor)
            if (textures.baseColor) {
                this.resource.loadURLTexture(textures.baseColor, (texture => {
                    material.map = texture;

                    num.value--;
                }), err => {
                    reject(err);
                });
            } else {
                num.value--;
            }

            // 法线贴图
            if (textures.normal) {
                this.resource.loadURLTexture(textures.normal, (texture => {
                    material.normalMap = texture;

                    num.value--;
                }), err => {
                    reject(err);
                });
            } else if (textures.bump) {
                // 凹凸贴图(如果定义了法线贴图，则将忽略该贴图)
                this.resource.loadURLTexture(textures.bump, (texture => {
                    material.bumpMap = texture;

                    num.value--;
                }), err => {
                    reject(err);
                });
            } else {
                num.value--;
            }

            // 置换贴图(位移贴图)
            if (textures.displacement) {
                this.resource.loadURLTexture(textures.displacement, (texture => {
                    material.displacementMap = texture;

                    num.value--;
                }), err => {
                    reject(err);
                });
            } else {
                num.value--;
            }

            // 粗糙度贴图
            if (textures.roughness) {
                this.resource.loadURLTexture(textures.roughness, (texture => {
                    material.roughnessMap = texture;

                    num.value--;
                }), err => {
                    reject(err);
                });
            } else {
                num.value--;
            }

            // 金属度贴图
            if (textures.metalness) {
                this.resource.loadURLTexture(textures.metalness, (texture => {
                    material.metalnessMap = texture;

                    num.value--;
                }), err => {
                    reject(err);
                });
            } else {
                num.value--;
            }

            // 环境遮挡贴图
            if (textures.ao) {
                this.resource.loadURLTexture(textures.ao, (texture => {
                    material.aoMap = texture;

                    num.value--;
                }), err => {
                    reject(err);
                });
            } else {
                num.value--;
            }

            // 自发光贴图
            if (textures.emissive) {
                this.resource.loadURLTexture(textures.emissive, (texture => {
                    material.emissiveMap = texture;

                    num.value--;
                }), err => {
                    reject(err);
                });
            } else {
                num.value--;
            }

            // 透明贴图
            if (textures.alpha) {
                this.resource.loadURLTexture(textures.alpha, (texture => {
                    material.alphaMap = texture;

                    num.value--;
                }), err => {
                    reject(err);
                });
            } else {
                num.value--;
            }

            // 环境贴图（一般不会设置，因为会使用scene.environment）
            if (textures.env) {
                this.resource.loadURLTexture(textures.env, (texture => {
                    material.envMap = texture;

                    num.value--;
                }), err => {
                    reject(err);
                });
            } else {
                num.value--;
            }

            // 光照贴图
            if (textures.light) {
                this.resource.loadURLTexture(textures.light, (texture => {
                    material.lightMap = texture;

                    num.value--;
                }), err => {
                    reject(err);
                });
            } else {
                num.value--;
            }
        })
    }

    /**
     * 清空编辑历史，重置默认相机、场景位置、旋转和环境，移除未标记 ignore 的直属子节点。
     * 清空几何体、材质、纹理和脚本索引，停止动画并取消选择，最后派发 sceneCleared。
     */
    clear() {
        this.history.clear();
        this.camera.copy(_DEFAULT_CAMERA);
        useDispatchSignal('cameraReset');
        this.scene.name = '默认场景';
        this.scene.position.set(0, 0, 0);
        this.scene.rotation.set(0, 0, 0);
        this.scene.userData = {};
        this.scene.background = null;
        this.scene.environment = null;
        this.scene.fog = null;

        for (let i = this.scene.children.length - 1; i >= 0; i--) {
            this.removeObject(this.scene.children[i]);
        }

        this.geometries = {};
        this.materials = {};
        this.textures = {};
        this.scripts = {};

        this.materialsRefCounter.clear();
        this.animationManager.mixerMap.forEach(mixer => mixer.stopAllAction());

        this.deselect();

        useDispatchSignal('sceneCleared');
    }

    /**
     * 先清空当前场景并重置图纸，再异步恢复相机、脚本和场景对象。
     * @param sceneJson - 已解析的场景数据。应用接管其 metadata 并将输入的该字段置为空对象，脚本表按引用复用。
     * @returns 恢复后的主场景。
     * @throws 相机或场景解析失败时，Promise 被拒绝，原场景已清空。
     */
    async fromJSON(sceneJson: ISceneJson) {
        //先清空场景
        this.clear();

        // 清除图纸状态
        this.project.resetDrawing();

        this.metadata = sceneJson.metadata || {};
        sceneJson.metadata = {};

        let loader = Loader.objectLoader;
        let camera = await loader.parseAsync(sceneJson.camera) as THREE.Camera;

        this.camera.copy(camera as THREE.PerspectiveCamera);
        useDispatchSignal('cameraReset');

        if (sceneJson.scripts) {
            this.scripts = sceneJson.scripts;
        }

        const scene = this.setScene(await loader.parseAsync(sceneJson.scene) as THREE.Scene);

        // 20250718: 环境类型是ModelViewer时需要手动设置，因为scene.toJSON()不会处理renderTargetTexture
        switch (sceneJson.scene.object.environmentType) {
            case "ModelViewer":
                useDispatchSignal("sceneEnvironmentChanged", 'ModelViewer');
                useDispatchSignal("sceneGraphChanged");
                break
        }

        return scene;
    }

    /**
     * 序列化场景和相机，并从当前脚本表删除空列表和所属对象已不存在的条目。
     * @returns 含空 metadata、部分项目设置、相机、场景和原脚本表引用的对象，不含编辑历史。
     */
    toJSON() {
        // 脚本清理
        let scene = this.scene;
        let scripts = this.scripts;

        for (let key in scripts) {
            let script = scripts[key];
            if (script.length === 0 || scene.getObjectByProperty('uuid', key) === undefined) {
                delete scripts[key];
            }
        }

        const projectRender = this.project.getKey("renderer");
        return {
            metadata: {},
            project: {
                xr: this.project.getKey("xr"),
                antialias: projectRender.antialias,
                shadows: projectRender.shadow.enabled,
                shadowType: projectRender.shadow.type,
                toneMapping: projectRender.toneMapping,
                toneMappingExposure: projectRender.toneMappingExposure,
            },
            camera: this.camera.toJSON(),
            scene: this.scene.toJSON(),
            scripts: this.scripts,
            //history: this.history.toJSON(),
        };
    }

    /**
     * 执行编辑命令并交给历史管理器记录或合并，同时清空重做栈。
     * @param cmd - 支持执行和撤销的命令实例。
     * @param optionalName - 覆盖历史记录中的命令名称，省略时沿用原名。
     */
    execute(cmd, optionalName?: string) {
        this.history.execute(cmd, optionalName);
    }

    /**
     * 撤销最近一条可撤销命令，历史为空时不执行操作。
     */
    undo() {
        this.history.undo();
    }

    /**
     * 重新执行最近撤销的命令，重做栈为空时不执行操作。
     */
    redo() {
        this.history.redo();
    }
}

/** SDK 入口导出的共享应用实例，保存当前场景与编辑状态。 */
const app = new App();
export default app;
