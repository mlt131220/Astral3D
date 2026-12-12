/**
 * @author ErSan
 * @email  mlt131220@163.com
 * @date   2024/5/18 13:49
 * @description 圆网格着色器材质
 * @from https://www.shadertoy.com/view/7dG3zy
 */
import {DoubleSide, ShaderMaterial} from "three";
import {useDispatchSignal} from "@/hooks";

const vertex = `
varying vec2 vUv;

void main () {
    vUv = uv;
    
    // 从贴图中采样颜色值
    // vec3 newPosition = normal*vec3(0,0,0)+position;
    //gl_Position = projectionMatrix * modelViewMatrix * vec4(newPosition, 1.0);
    
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
    `;

const fragment = /*glsl*/`
// 片元着色器中所有浮点数精度为中精度
precision mediump float;

varying vec2 vUv;
uniform float uTime;

vec3 palette( float t ) {
 vec3 a = vec3(0.5, 0.5, 0.5);
 vec3 b = vec3(0.5, 0.5, 0.5);
 vec3 c = vec3(1.0, 1.0, 1.0);
 vec3 d = vec3(0.263,0.416,0.557);

 return a + b*cos( 6.28318*(c*t+d) );
}

void main() {
    vec2 uv = vUv;
    uv-=.5;  // 使坐标范围从-0.5到0.5
    uv*=3.;  // 使坐标范围从-1.5到1.5
    vec2 uv0 = uv;
    vec3 finalColor = vec3(0.0);
    
    for (float i = 0.0; i < 4.0; i++) {
        uv = fract(uv * 1.5) - 0.5;
        float d = length(uv) * exp(-length(uv0));

        vec3 col = palette(length(uv0) + i*.4 + uTime*.4);

        d = sin(d*8. + uTime)/8.;
        d = abs(d);

        d = pow(0.01 / d, 1.2);

        finalColor += col * d;
    }
 
  gl_FragColor = vec4(finalColor,1.);
}
    `;

/** 在模型 UV 上叠加四层彩色圆环网格，通过 uTime 同步改变环纹和色彩。 */
export class CircleGridShaderMaterial {
    /** 供场景共享和 Update 推进动画的材质，首次初始化前尚未赋值。 */
    static _ShaderMaterial: ShaderMaterial;
    /** 圆环材质的实例名称，也是材质管理器记录 UUID 时使用的键。 */
    static Name = "CircleGridShaderMaterial";

    /**
     * 获取共享圆环材质，首次读取时调用 Init 并通知材质管理器。
     * @returns 后续读取会复用的圆环网格材质。
     */
    static get Material() {
        if (!CircleGridShaderMaterial._ShaderMaterial) {
            CircleGridShaderMaterial.Init();
        }
        return CircleGridShaderMaterial._ShaderMaterial;
    }

    /**
     * 替换共享引用，不发出实例化信号，也不释放原材质。
     * @param value - 场景中已有的圆环材质，需包含 uTime。
     */
    static set Material(value: ShaderMaterial) {
        CircleGridShaderMaterial._ShaderMaterial = value;
    }

    /**
     * 为预览创建独立的圆环动画，不修改场景中的共享材质。
     * @returns 每次读取时新建的材质，使用 UpdatePreview 推进动画。
     */
    static get PreviewMaterial() {
        return CircleGridShaderMaterial.InstanceShaderMaterial();
    }

    /**
     * 创建双面圆环网格材质，启用透明渲染，片元输出的透明度固定为 1。
     * @returns uTime 初始值为 1 的独立材质，尚未登记到材质管理器。
     */
    static InstanceShaderMaterial(){
        const material = new ShaderMaterial({
            uniforms: {
                uTime: {value: 1.0},
            },
            vertexShader: vertex,
            fragmentShader: fragment,
            side: DoubleSide,
            transparent: true,
        });
        material.name = CircleGridShaderMaterial.Name;
        return material;
    }

    /**
     * 新建并缓存共享材质，每次调用都发出 instantiateShaderMaterial 信号。
     * @returns 本次创建的圆环网格材质。
     */
    static Init() {
        CircleGridShaderMaterial._ShaderMaterial = CircleGridShaderMaterial.InstanceShaderMaterial();

        useDispatchSignal("instantiateShaderMaterial",CircleGridShaderMaterial);

        return CircleGridShaderMaterial._ShaderMaterial;
    }

    /** 每次调用将共享圆环材质的 uTime 增加 0.01。尚未初始化时直接返回。 */
    static Update() {
        if(!CircleGridShaderMaterial._ShaderMaterial) return;

        CircleGridShaderMaterial._ShaderMaterial.uniforms.uTime.value += .01
    }

    /**
     * 将指定圆环预览的 uTime 增加 0.01，步长与调用间隔无关。
     * @param previewMaterial - 包含 uTime 的圆环预览材质。
     */
    static UpdatePreview(previewMaterial: ShaderMaterial) {
        previewMaterial.uniforms.uTime.value += .01
    }
}

// export class  CircleGridShaderMaterial {
//     static Instance: CircleGridShaderMaterial | null = null;
//     shaderMaterial: ShaderMaterial | undefined;
//     name = "CircleGridShaderMaterial";
//
//     constructor(reuse = true) {
//         if(reuse && CircleGridShaderMaterial.Instance){
//             return CircleGridShaderMaterial.Instance;
//         }
//
//         this.shaderMaterial = new ShaderMaterial({
//             uniforms: {
//                 uTime: {value: 1.0},
//             },
//             vertexShader: vertex,
//             fragmentShader: fragment,
//             side: DoubleSide,
//             transparent: true,
//         });
//
//         useDispatchSignal("instantiateShaderMaterial",this)
//     }
//
//     update() {
//         (this.shaderMaterial as ShaderMaterial).uniforms.uTime.value += .0001
//     }
// }


