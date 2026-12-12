/**
 * @author ErSan
 * @email  mlt131220@163.com
 * @date   2024/5/18 13:49
 * @description 动态棋盘着色器材质
 * @from  https://glslsandbox.com/e#109552.0
 */
import {DoubleSide, ShaderMaterial} from "three";
import {useDispatchSignal} from "@/hooks";

const vertex = `
varying vec2 vUv;

void main () {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
    `;

const fragment = /*glsl*/`
#ifdef GL_ES
precision mediump float;
#endif

varying vec2 vUv;
uniform float uTime;

void main() {
 vec2 uv = vUv;

 float cycle = fract(uTime);

 vec2 grid = vec2(10, 10);
 vec2 position = (uv * grid) - vec2(cycle,0);

 float color = 0.0;
 
 if (mod(position.y,2.0) < 1.0) {
  if (fract(position.x) < cycle) color = 1.0;
 } else {
  if (fract(position.x) > cycle) color = 1.0;
 }
 
 if (mod(floor(uTime), 2.0) < 1.0) color = 1.0 - color;
  
 gl_FragColor = vec4( color, color, color, 1.0 );
}`;

/** 在模型 UV 上绘制 10×10 动态棋盘。黑白分界线沿水平方向移动，uTime 每跨过一个整数就反转颜色。 */
export class DynamicCheckerboardShaderMaterial {
    /** 用于场景动画的共享棋盘材质，初始化前尚未赋值。 */
    static _ShaderMaterial: ShaderMaterial;
    /** 创建棋盘材质时使用的名称，也是管理器关联材质 UUID 的键。 */
    static Name = "DynamicCheckerboardShaderMaterial";

    /**
     * 读取共享棋盘材质。尚未绑定材质时会调用 Init。
     * @returns 由 Update 统一推进动画的棋盘材质。
     */
    static get Material() {
        if (!DynamicCheckerboardShaderMaterial._ShaderMaterial) {
            DynamicCheckerboardShaderMaterial.Init();
        }
        return DynamicCheckerboardShaderMaterial._ShaderMaterial;
    }

    /**
     * 直接绑定已有的棋盘材质，不触发实例化信号或释放原实例。
     * @param value - 具有 uTime 的棋盘材质，后续 Update 将修改该实例。
     */
    static set Material(value: ShaderMaterial) {
        DynamicCheckerboardShaderMaterial._ShaderMaterial = value;
    }

    /**
     * 每次读取都从初始动画状态创建棋盘预览。
     * @returns 可单独调用 UpdatePreview 更新的新材质。
     */
    static get PreviewMaterial() {
        return DynamicCheckerboardShaderMaterial.InstanceShaderMaterial();
    }

    /**
     * 创建双面黑白棋盘，启用透明渲染，颜色输出的透明度为 1。
     * @returns uTime 从 1 开始的独立材质，不占用共享实例。
     */
    static InstanceShaderMaterial() {
        const material = new ShaderMaterial({
            uniforms:{
                uTime: {
                    value: 1.0
                }
            },
            vertexShader: vertex,
            fragmentShader: fragment,
            side: DoubleSide,
            transparent: true,
        });
        material.name = DynamicCheckerboardShaderMaterial.Name;
        return material;
    }

    /**
     * 重建共享棋盘材质并发出 instantiateShaderMaterial 信号，重复调用会替换原引用。
     * @returns 新缓存的棋盘材质。
     */
    static Init() {
        DynamicCheckerboardShaderMaterial._ShaderMaterial = DynamicCheckerboardShaderMaterial.InstanceShaderMaterial();

        useDispatchSignal("instantiateShaderMaterial", DynamicCheckerboardShaderMaterial);

        return DynamicCheckerboardShaderMaterial._ShaderMaterial;
    }

    /** 共享材质存在时，每次调用将 uTime 增加 0.01，推进棋盘的水平动画。 */
    static Update() {
        if(!DynamicCheckerboardShaderMaterial._ShaderMaterial) return;

        DynamicCheckerboardShaderMaterial._ShaderMaterial.uniforms.uTime.value += .01
    }

    /**
     * 将预览棋盘的 uTime 增加 0.01，不读取共享实例。
     * @param previewMaterial - 需要推进动画的棋盘预览材质，需包含 uTime。
     */
    static UpdatePreview(previewMaterial : ShaderMaterial) {
        previewMaterial.uniforms.uTime.value += .01
    }
}

