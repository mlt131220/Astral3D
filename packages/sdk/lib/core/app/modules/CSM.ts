import * as THREE from 'three';
import { CSM as _CSM } from 'three/examples/jsm/csm/CSM.js';
import { useDispatchSignal } from '@/hooks';
import App from "@/core/app/App";

/** 为当前视口相机管理四级级联阴影映射。未启用时，材质和光照更新操作会跳过。 */
class CSM {
    instance:_CSM | null = null;

    /**
     * 按初始开关决定是否创建级联阴影。
     * @param options - 仅读取 enabled，创建实例时从 App.project 读取其余参数。
     */
    constructor(options:IAppProject.CSM){
        this.enabled = options.enabled;
    }

    /**
     * 查询级联阴影的实际启用状态。
     * @returns 已创建阴影实例时为 true。
     */
    get enabled(){
        return !!this.instance;
    }

    /**
     * 创建或释放级联光源和材质着色器扩展，并通知场景树更新。
     * @param isEnabled - true 按项目配置创建或重建实例，false 移除并释放实例。
     */
    set enabled(isEnabled:boolean){
        if (!isEnabled){
            if(!this.instance) return;

            // 移除csm创建的对象
            this.instance.remove();
            // 销毁csm插入的shader
            this.instance.dispose();

            this.instance = null;

            useDispatchSignal("sceneGraphChanged");
            return;
        }

        /* 以下是启用csm的逻辑 */
        if(this.instance){
            this.reset();
            return;
        }

        const _config = App.project.getKey("csm");
        this.instance = new _CSM({
            maxFar: _config.maxFar,
            cascades: 4,
            mode: _config.mode,
            shadowMapSize: _config.shadowMapSize,
            lightDirection: new THREE.Vector3(_config.lightDirectionX, _config.lightDirectionY, _config.lightDirectionZ).normalize(),
            lightIntensity: _config.lightIntensity,
            lightNear: 0.1,
            lightFar: _config.maxFar * 2,
            lightMargin: 200,
            camera: App.viewportCamera,
            parent: App.scene
        });

        this.instance.fade = _config.fade;

        this.instance.lights.forEach(light => {
            // 忽略对csm相关object的处理
            light.ignore = true;
            light.target.ignore = true;

            // 设置的灯光颜色
            light.color = new THREE.Color(_config.lightColor);
            light.shadow.bias = -0.00001;
        })

        // 将场景中的全部材质添加到csm
        Object.values(App.materials).forEach(material => {
            this.setupMaterial(material);
        })

        this.instance.updateFrustums();

        useDispatchSignal("sceneGraphChanged");
    }

    /** 已启用时按当前项目配置和视口相机重新创建级联阴影。 */
    reset() {
        if (!this.instance) return;

        this.enabled = false;
        this.enabled = true;
    }

    /**
     * 为材质接入级联阴影着色器并将阴影投射面改为背面。
     * @param material - 要就地修改的场景材质。
     */
    setupMaterial(material:THREE.Material){
        if(!this.instance) return;

        material.shadowSide = THREE.BackSide;
        this.instance.setupMaterial(material);
    }

    /**
     * 修改运行中实例的属性并更新各级视锥，不回写项目配置。
     * @param key - 实例属性名，例如 fade、mode 或 maxFar。
     * @param value - 属性新值，其中 maxFar 以场景单位表示。
     */
    updateProperty(key,value){
        if (!this.instance) return;

        this.instance[key] = value;

        this.instance.updateFrustums();

        useDispatchSignal("sceneGraphChanged");
    }

    /**
     * 统一设置各级平行光的颜色。
     * @param color - THREE.Color 接受的颜色字符串，例如 #ffffff。
     */
    updateLightColor(color: string){
        if (!this.instance) return;

        this.instance.lights.forEach(light => {
            light.color = new THREE.Color(color);
        })

        useDispatchSignal("sceneGraphChanged");
    }

    /**
     * 同步更新阴影实例和各级平行光的强度。
     * @param intensity - 应用到每个光源的光照强度。
     */
    updateLightIntensity(intensity: number){
        if (!this.instance) return;

        this.instance.lightIntensity = intensity;

        this.instance.lights.forEach(light => {
            light.intensity = intensity;
        })

        useDispatchSignal("sceneGraphChanged");
    }

    /**
     * 直接修改光照方向的一个分量，不重新归一化。
     * @param direction - 要修改的坐标轴，取 x、y 或 z。
     * @param value - 该轴上的方向分量。
     */
    updateLightDirection(direction: "x" | "y" | "z", value: number){
        if (!this.instance) return;

        this.instance.lightDirection[direction] = value;

        useDispatchSignal("sceneGraphChanged");
    }

    /** 重新计算各级阴影视锥，并派发 sceneGraphChanged 信号。 */
    updateFrustums(){
        if (!this.instance) return;

        this.instance.updateFrustums();

        useDispatchSignal("sceneGraphChanged");
    }

    /** 更新视口相机的世界矩阵，再按相机姿态调整各级阴影。 */
    update(){
        if (!this.instance) return;

        App.viewportCamera.updateMatrixWorld();
        this.instance.update();
    }
}

export {CSM}
