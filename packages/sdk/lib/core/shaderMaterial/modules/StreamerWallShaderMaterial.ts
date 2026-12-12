/**
 * @author ErSan
 * @email  mlt131220@163.com
 * @date   2024/5/18 13:49
 * @description 流光墙着色器材质
 * @from http://t.csdnimg.cn/zSxq0
 */
import {DoubleSide, ShaderMaterial,RepeatWrapping,TextureLoader} from "three";
import {useDispatchSignal} from "@/hooks";

const vertex = `
     varying vec2 vUv;
     varying vec3 vPosition;
     void main(){
           vUv = uv;
           vPosition = position;
           vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
           gl_Position = projectionMatrix * mvPosition;
     }
`;

const fragment = /*glsl*/`
    varying vec2 vUv;
    uniform float uTime;
    uniform sampler2D uFlowTexture;
    uniform sampler2D uBgTexture;
    void main( void ) {
         vec2 position = vUv;
         vec4 colorA = texture2D(uFlowTexture, vec2(vUv.x, fract(vUv.y - uTime)));
         vec4 colorB = texture2D(uBgTexture, position.xy);
         gl_FragColor = colorB + colorB * colorA;
    }
`;

/** 在渐变背景上叠加沿 UV 的 V 轴循环移动的流光纹理，生成双面透明流光墙。 */
export class StreamerWallShaderMaterial{
    /** 使用同一组纹理和流光偏移量的共享材质，初始化前尚未赋值。 */
    static _ShaderMaterial: ShaderMaterial;
    /** 流光墙材质名称，管理器用它关联场景中的材质 UUID。 */
    static Name = "StreamerWallShaderMaterial";

    /**
     * 首次读取时调用 Init 创建共享材质并开始加载背景和流光纹理。
     * @returns 后续访问会复用的流光墙材质，返回时纹理可能仍在加载。
     */
    static get Material() {
        if (!StreamerWallShaderMaterial._ShaderMaterial) {
            StreamerWallShaderMaterial.Init();
        }
        return StreamerWallShaderMaterial._ShaderMaterial;
    }

    /**
     * 直接绑定已有流光墙材质，不触发实例化信号，也不释放原材质或纹理。
     * @param value - 包含 uTime、uFlowTexture 和 uBgTexture 的流光墙材质。
     */
    static set Material(value: ShaderMaterial) {
        StreamerWallShaderMaterial._ShaderMaterial = value;
    }

    /**
     * 每次读取都创建独立预览，重新发起两张纹理的加载。
     * @returns 可单独调整流光偏移量的预览材质。
     */
    static get PreviewMaterial() {
        return StreamerWallShaderMaterial.InstanceShaderMaterial();
    }

    /**
     * 从 `/static/images/resource/material/shader/texture2D/` 异步加载 GradationBlue.png 和 FlowTexture.png。
     * @returns 初始流光偏移量为 0 的双面透明材质，关闭深度测试和深度写入。
     */
    static InstanceShaderMaterial(){
        const bgTexture = new TextureLoader().load("/static/images/resource/material/shader/texture2D/GradationBlue.png");

        const flowTexture = new TextureLoader().load("/static/images/resource/material/shader/texture2D/FlowTexture.png");
        flowTexture.wrapS = RepeatWrapping;

        const material = new ShaderMaterial({
            uniforms: {
                uTime: {value: 0.0},
                uFlowTexture: {value: flowTexture},
                uBgTexture: {value: bgTexture}
            },
            vertexShader: vertex,
            fragmentShader: fragment,
            side: DoubleSide,
            transparent: true,
            depthTest: false,
            depthWrite: false
        });
        material.name = StreamerWallShaderMaterial.Name;
        return material;
    }

    /**
     * 重建共享流光墙材质，在纹理加载完成前即可发出 instantiateShaderMaterial 信号。
     * @returns 本次创建并缓存的流光墙材质。
     */
    static Init() {
        StreamerWallShaderMaterial._ShaderMaterial = StreamerWallShaderMaterial.InstanceShaderMaterial();

        useDispatchSignal("instantiateShaderMaterial",StreamerWallShaderMaterial);

        return StreamerWallShaderMaterial._ShaderMaterial;
    }

    /** 共享材质存在时，每次调用将 uTime 增加 0.01，相当于沿 V 轴移动一个纹理周期的 1%。 */
    static Update() {
        if(!StreamerWallShaderMaterial._ShaderMaterial) return;

        StreamerWallShaderMaterial._ShaderMaterial.uniforms.uTime.value += .01
    }

    /**
     * 将指定预览的流光偏移量 uTime 增加 0.01 个纹理周期。
     * @param previewMaterial - 需要更新流光位置且包含 uTime 的预览材质。
     */
    static UpdatePreview(previewMaterial: ShaderMaterial) {
        previewMaterial.uniforms.uTime.value += .01
    }
}


