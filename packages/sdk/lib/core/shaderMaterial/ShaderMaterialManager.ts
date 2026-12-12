import {ShaderMaterial, Vector2} from "three";
import {useAddSignal} from "@/hooks";
import {CircleGridShaderMaterial} from "@/core/shaderMaterial/modules/CircleGridShaderMaterial";
import {DynamicCheckerboardShaderMaterial} from "@/core/shaderMaterial/modules/DynamicCheckerboardShaderMaterial";
import {FlickerShaderMaterial} from "@/core/shaderMaterial/modules/FlickerShaderMaterial";
import {SlowSmokeShaderMaterial} from "@/core/shaderMaterial/modules/SlowSmokeShaderMaterial";
import {StreamerWallShaderMaterial} from "@/core/shaderMaterial/modules/StreamerWallShaderMaterial";
import { SnowingShaderMaterial } from "@/core/shaderMaterial/modules/SnowingShaderMaterial";
import App from "@/core/app/App";

/** 视口按类名登记的着色器材质，更新方法可直接访问该类持有的共享材质。 */
interface IShaderMaterialClass {
    Name: string,
    _ShaderMaterial: ShaderMaterial,
    Resolution?: Vector2,
    /** 更新此材质当前帧的着色器参数。 */
    Update: () => void,
}

/** 管理视口中需要逐帧更新的着色器材质，并在场景元数据中登记类名与材质 UUID 的对应关系。 */
export class ShaderMaterialManager {
    shaderMaterials: IShaderMaterialClass[] = [];
    classMap: { [className: string]: string } = {};

    /** 监听材质实例化、视口尺寸变化和场景加载完成信号。 */
    constructor() {
        useAddSignal("instantiateShaderMaterial", (shaderMaterialClass: IShaderMaterialClass) => {
            this.push(shaderMaterialClass);
        })
        useAddSignal("sceneResize", (width: number, height: number) => {
            const resolution = new Vector2(width, height);
            this.shaderMaterials.forEach(sm => {
                sm.Resolution = resolution;
            })
        })
        useAddSignal("sceneLoadComplete", () => {
            this.init();
        })
    }

    /**
     * 判断视口是否需要持续渲染这些材质。
     * @returns 已登记至少一个着色器材质类时为 true，不检查使用它的对象是否可见。
     */
    get needRender() {
        return this.shaderMaterials.length > 0;
    }

    /** 按场景元数据为内置着色器类重新绑定材质，并追加到更新列表。重复调用不会去重。 */
    init() {
        if(!App.metadata._ShaderMaterialClassMap) return;

        this.classMap = App.metadata._ShaderMaterialClassMap;
        if (this.classMap) {
            for (let className in this.classMap) {
                const material = App.materials[this.classMap[className]] as ShaderMaterial;

                switch (className) {
                    case "CircleGridShaderMaterial":
                        CircleGridShaderMaterial.Material = material;
                        this.shaderMaterials.push(CircleGridShaderMaterial);
                        break;
                    case "DynamicCheckerboardShaderMaterial":
                        DynamicCheckerboardShaderMaterial.Material = material;
                        this.shaderMaterials.push(DynamicCheckerboardShaderMaterial);
                        break;
                    case "FlickerShaderMaterial":
                        FlickerShaderMaterial.Material = material;
                        this.shaderMaterials.push(FlickerShaderMaterial);
                        break;
                    case "SlowSmokeShaderMaterial":
                        SlowSmokeShaderMaterial.Material = material;
                        this.shaderMaterials.push(SlowSmokeShaderMaterial);
                        break;
                    case "StreamerWallShaderMaterial":
                        StreamerWallShaderMaterial.Material = material;
                        this.shaderMaterials.push(StreamerWallShaderMaterial);
                        break;
                    case "SnowingShaderMaterial":
                        SnowingShaderMaterial.Material = material;
                        this.shaderMaterials.push(SnowingShaderMaterial);
                        break;
                }
            }
        }
    }

    /**
     * 追加一个着色器材质类，并将其材质 UUID 写入 App.metadata。
     * @param sm - 已创建 _ShaderMaterial 且提供 Name 和 Update 的材质类。
     */
    push(sm: IShaderMaterialClass) {
        this.shaderMaterials.push(sm);

        this.classMap[sm.Name] = sm._ShaderMaterial.uuid;
        App.metadata._ShaderMaterialClassMap = this.classMap;
    }

    /** 按登记顺序调用各材质类的 Update 方法。 */
    update() {
        for (let i = 0; i < this.shaderMaterials.length; i++) {
            this.shaderMaterials[i].Update();
        }
    }
}
