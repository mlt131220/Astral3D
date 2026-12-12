/**
 * @author ErSan
 * @email  mlt131220@163.com
 * @date   2024/5/18 13:49
 * @description 动态烟着色器材质
 * @from https://glslsandbox.com/e#109550.0
 */
import {DoubleSide, ShaderMaterial, Vector2} from "three";
import {useDispatchSignal} from "@/hooks";

const vertex = `
varying vec2 vUv;

void main () {
    vUv = uv;
    
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragment = /*glsl*/`
#ifdef GL_ES
precision highp float;
#endif

#define NUM_OCTAVES 6

varying vec2 vUv;
uniform float uTime;
uniform vec2 uResolution;

mat3 rotX(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat3(
        1, 0, 0,
        0, c, -s,
        0, s, c
    );
}

mat3 rotY(float a) {
    float c = cos(a);
    float s = sin(a);
    return mat3(
        c, 0, -s,
        0, 1, 0,
        s, 0, c
    );
}

float random(vec2 pos) {
    return fract(sin(dot(pos.xy, vec2(13.9898, 78.233))) * 43758.5453123);
}

float noise(vec2 pos) {
    vec2 i = floor(pos);
    vec2 f = fract(pos);
    float a = random(i + vec2(0.0, 0.0));
    float b = random(i + vec2(1.0, 0.0));
    float c = random(i + vec2(0.0, 1.0));
    float d = random(i + vec2(1.0, 1.0));
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
}

float fbm(vec2 pos) {
    float v = 0.0;
    float a = 0.5;
    vec2 shift = vec2(100.0);
    mat2 rot = mat2(cos(0.5), sin(0.5), -sin(0.5), cos(0.5));
    for (int i = 0; i < NUM_OCTAVES; i++) {
        float dir = mod(float(i), 2.0) > 0.5 ? 1.0 : -1.0;
        v += a * noise(pos - 0.05 * dir * uTime);

        pos = rot * pos * 2.0 + shift;
        a *= 0.5;
    }
    return v;
}

void main(void) {
    vec2 uv = vUv;
    vec2 p = (uv * 3.0 - 1.0) * 0.5;
    // 屏幕适配
    if (uResolution.x > uResolution.y) {
        p.x *= uResolution.x / uResolution.y;
    } else {
        p.y *= uResolution.y / uResolution.x;
    }
    
    p -= vec2(12.0, 0.0);

    float t = 0.0, d;

    float time2 = 1.0;

    vec2 q = vec2(0.0);
    q.x = fbm(p + 0.00 * time2);
    q.y = fbm(p + vec2(1.0));
    vec2 r = vec2(0.0);
    r.x = fbm(p + 1.0 * q + vec2(1.7, 1.2) + 0.15 * time2);
    r.y = fbm(p + 1.0 * q + vec2(8.3, 2.8) + 0.126 * time2);
    float f = fbm(p + r);

    vec3 color = mix(
        vec3(1.0, 1.0, 2.0),
        vec3(1.0, 1.0, 1.0),
        clamp((f * f) * 5.5, 1.2, 15.5)
    );

    color = mix(
        color,
        vec3(1.0, 1.0, 1.0),
        clamp(length(q), 2.0, 2.0)
    );

    color = mix(
        color,
        vec3(0.3, 0.2, 1.0),
        clamp(length(r.x), 0.0, 5.0)
    );

    color = (f * f * f * 1.0 + 0.5 * 1.7 * 0.0 + 0.9 * f) * color;

    float alpha = 50.0 - max(pow(100.0 * distance(uv.x, -1.0), 0.0), pow(2.0 * distance(uv.y, 0.5), 5.0));
    gl_FragColor = vec4(color * 100.0, color.r);
    gl_FragColor = vec4(color, alpha * color.r);
}
    `;

/** 在模型 UV 上叠加多层噪声生成缓慢流动的烟雾，按视口宽高比校正采样坐标。 */
export class SlowSmokeShaderMaterial {
    /** 接收动画和分辨率更新的共享烟雾材质，初始化前尚未赋值。 */
    static _ShaderMaterial: ShaderMaterial;
    /** 烟雾材质的实例名称，管理器用它记录对应的材质 UUID。 */
    static Name = "SlowSmokeShaderMaterial";

    /**
     * 获取共享烟雾材质，首次读取时调用 Init 并读取视口尺寸。
     * @returns 由材质管理器更新的共享烟雾实例。
     * @throws 首次创建时若页面缺少 `#viewport` 元素，读取尺寸会抛出 TypeError。
     */
    static get Material() {
        if (!SlowSmokeShaderMaterial._ShaderMaterial) {
            SlowSmokeShaderMaterial.Init();
        }
        return SlowSmokeShaderMaterial._ShaderMaterial;
    }

    /**
     * 恢复已有材质的共享引用，不触发实例化信号或释放旧材质。
     * @param value - 包含 uTime 和 uResolution 的烟雾材质。
     */
    static set Material(value: ShaderMaterial) {
        SlowSmokeShaderMaterial._ShaderMaterial = value;
    }

    /**
     * 读取当前视口尺寸并创建独立烟雾预览。
     * @returns 每次读取时新建的预览材质，后续修改 Resolution 不会更新该实例。
     * @throws 页面缺少 `#viewport` 元素时抛出 TypeError。
     */
    static get PreviewMaterial() {
        return SlowSmokeShaderMaterial.InstanceShaderMaterial();
    }

    /**
     * 读取 `#viewport` 的布局宽高，某一维为 0 时改用窗口对应的内部尺寸。
     * @returns 每次读取时新建的宽高向量，x 为宽度，y 为高度，单位为 CSS 像素。
     * @throws 找不到 `#viewport` 元素时抛出 TypeError。
     */
    static get Resolution() {
        const viewportDom = document.getElementById("viewport") as HTMLCanvasElement;
        return new Vector2(viewportDom.offsetWidth || window.innerWidth, viewportDom.offsetHeight || window.innerHeight);
    }

    /**
     * 仅更新共享材质的 uResolution，读取 Resolution 时仍按页面布局计算。
     * @param value - 用于宽高比校正的正数尺寸，x、y 分别为视口宽、高，单位为像素。
     * @throws 共享材质尚未初始化时抛出 TypeError。
     */
    static set Resolution(value: Vector2) {
        SlowSmokeShaderMaterial._ShaderMaterial.uniforms.uResolution.value.set(value.x, value.y);
    }

    /**
     * 创建双面透明烟雾材质，用当前 Resolution 初始化 uResolution。
     * @returns uTime 初始值为 1 的独立烟雾材质。
     * @throws 页面缺少 `#viewport` 元素时无法读取初始尺寸。
     */
    static InstanceShaderMaterial() {
        const material = new ShaderMaterial({
            uniforms: {
                uTime: {value: 1.0},
                uResolution: {value: SlowSmokeShaderMaterial.Resolution},
            },
            vertexShader: vertex,
            fragmentShader: fragment,
            side: DoubleSide,
            transparent: true,
        });
        material.name = SlowSmokeShaderMaterial.Name;
        return material;
    }

    /**
     * 按当前视口尺寸重新创建共享烟雾材质，并发出 instantiateShaderMaterial 信号。
     * @returns 本次创建并缓存的烟雾材质。
     * @throws 页面缺少 `#viewport` 元素时抛出 TypeError。
     */
    static Init() {
        SlowSmokeShaderMaterial._ShaderMaterial = SlowSmokeShaderMaterial.InstanceShaderMaterial();

        useDispatchSignal("instantiateShaderMaterial", SlowSmokeShaderMaterial);

        return SlowSmokeShaderMaterial._ShaderMaterial;
    }

    /** 共享材质存在时，每次调用将烟雾动画的 uTime 增加 0.01。 */
    static Update() {
        if(!SlowSmokeShaderMaterial._ShaderMaterial) return;

        SlowSmokeShaderMaterial._ShaderMaterial.uniforms.uTime.value += .01
    }

    /**
     * 将预览烟雾的 uTime 增加 0.01，保持原分辨率。
     * @param previewMaterial - 包含 uTime 的烟雾预览材质。
     */
    static UpdatePreview(previewMaterial: ShaderMaterial) {
        previewMaterial.uniforms.uTime.value += .01
    }
}


