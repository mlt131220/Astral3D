/**
 * @author ErSan
 * @email  mlt131220@163.com
 * @date   2024/5/18 13:49
 * @description 闪烁着色器材质
 */
import {DoubleSide, ShaderMaterial,Color} from "three";
import {useDispatchSignal} from "@/hooks";

const vertex = `
     uniform float uTime;
     uniform float uHeight;
     varying float vOpacity;

     void main() {
         vec3 vPosition = position;
         vOpacity = mix(1.0, 0.0, position.y / uHeight * 1.0) * (1.0 + sin(uTime) * 0.5);
         gl_Position = projectionMatrix * modelViewMatrix * vec4(vPosition, 1);
     }
`;

const fragment = /*glsl*/`
    uniform vec3 uColor;
    uniform float uOpacity;
    varying float vOpacity;
    void main() {
        gl_FragColor = vec4(uColor, vOpacity * uOpacity);
    }
`;

/** 让材质沿模型局部 Y 轴逐渐淡出，并用正弦函数周期性改变透明度。 */
export class FlickerShaderMaterial{
    /** 场景中共享闪烁相位的材质，初始化前尚未赋值。 */
    static _ShaderMaterial: ShaderMaterial;
    /** 闪烁材质的名称，管理器用它关联场景中的材质 UUID。 */
    static Name = "FlickerShaderMaterial";

    /**
     * 读取共享闪烁材质，没有缓存时调用 Init 创建并登记材质。
     * @returns 共享颜色、高度和闪烁相位的材质实例。
     */
    static get Material() {
        if (!FlickerShaderMaterial._ShaderMaterial) {
            FlickerShaderMaterial.Init();
        }
        return FlickerShaderMaterial._ShaderMaterial;
    }

    /**
     * 绑定已有闪烁材质，不发出实例化信号，也不释放旧材质。
     * @param value - 已包含闪烁着色器和 uTime 的材质实例。
     */
    static set Material(value: ShaderMaterial) {
        FlickerShaderMaterial._ShaderMaterial = value;
    }

    /**
     * 每次读取都以默认参数生成新的闪烁预览。
     * @returns 与共享材质的颜色和相位相互独立的预览材质。
     */
    static get PreviewMaterial() {
        return FlickerShaderMaterial.InstanceShaderMaterial();
    }

    /**
     * 创建双面透明闪烁材质。默认颜色为 `#00ffff`，基础透明度为 0.5，初始相位为 1 弧度。
     * 局部 Y 坐标从 0 增至 uHeight 时，透明度线性衰减到 0。uHeight 默认为 10 个模型长度单位。
     * @returns 带有独立颜色和闪烁参数的新材质。
     */
    static InstanceShaderMaterial(){
        const material = new ShaderMaterial({
            uniforms: {
                uTime: {value: 1.0},
                uHeight: {
                    value: 10,
                },
                uOpacity: {
                    value: 0.5,
                },
                uColor: {
                    value: new Color("#00ffff"),
                }
            },
            vertexShader: vertex,
            fragmentShader: fragment,
            side: DoubleSide,
            transparent: true
        });
        material.name = FlickerShaderMaterial.Name;
        return material
    }

    /**
     * 用默认参数替换共享材质，并发出 instantiateShaderMaterial 信号。
     * @returns 本次创建并缓存的闪烁材质。
     */
    static Init() {
        FlickerShaderMaterial._ShaderMaterial = FlickerShaderMaterial.InstanceShaderMaterial();

        useDispatchSignal("instantiateShaderMaterial",FlickerShaderMaterial);

        return FlickerShaderMaterial._ShaderMaterial;
    }

    /** 共享材质存在时，每次调用将闪烁相位 uTime 增加 0.02 弧度。 */
    static Update() {
        if(!FlickerShaderMaterial._ShaderMaterial) return;

        FlickerShaderMaterial._ShaderMaterial.uniforms.uTime.value += .02
    }

    /**
     * 将指定预览材质的闪烁相位增加 0.02 弧度。
     * @param previewMaterial - 通过 uTime 控制闪烁的预览材质。
     */
    static UpdatePreview(previewMaterial: ShaderMaterial) {
        previewMaterial.uniforms.uTime.value += .02
    }
}


