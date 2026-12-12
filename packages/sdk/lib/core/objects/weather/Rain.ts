/**
 * @author ErSan
 * @email  mlt131220@163.com
 * @date   2025/01/07 
 * @description 贴相机的下雨效果
 */
import * as THREE from 'three';
import type CameraControls from 'camera-controls';

interface IRainOption {
    speed: number,
    color: string,
    size: number,
    radian: number,
    alpha: number,
}

/** 跟随相机观察目标移动的降雨平面，由 Weather 负责加入场景和逐帧更新。 */
export default class Rain{
    options: IRainOption;
    mesh:THREE.Mesh;
    controls: CameraControls;

    /**
     * 合并雨效参数并创建平面，按当前相机位置计算初始高度。
     * @param option - 雨丝速度、颜色、大小、倾斜角和透明度。radian 传入角度值，写入着色器时转换为弧度。
     * @param controls - 提供相机位置和观察目标的视口控制器。
     */
    constructor(option: IRainOption, controls: CameraControls) {
        const defaultOption: IRainOption = {
            speed: 0.4,
            color: "#ffffff",
            size: 0.5,
            radian: 95 * THREE.MathUtils.DEG2RAD,
            alpha: 0.4
        };

        this.options = Object.assign({}, defaultOption, option);

        this.controls = controls;
        
        this.mesh = this.createMesh();

        this.updatePosition();
    }

    /**
     * 根据当前配置创建使用噪声着色器的降雨平面。
     * @returns 宽高各为 200 个场景单位的新网格，调用方负责挂载。
     */
    createMesh(){
        const geometry = new THREE.PlaneGeometry(200, 200);

        const uniforms = {
            u_time: {
                type: "f",
                value: 0.0
            },
            tDiffuse: { value: null },
            u_resolution: {
                type: "v2",
                value: new THREE.Vector2(window.innerWidth, window.innerHeight).multiplyScalar(window.devicePixelRatio)
            },
            alpha: {
                type: "f",
                value: this.options.alpha,
            },
            size: { value: this.options.size },
            radian: { value: this.options.radian * THREE.MathUtils.DEG2RAD },
            speed: { value: this.options.speed },
            color: { value: new THREE.Color(this.options.color) }
        };

        const material = new THREE.ShaderMaterial({
            transparent: true,
            uniforms: uniforms,
            side: 2,
            vertexShader: `
                #define GLSLIFY 1
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = vec4( position, 1.0 );
                }
            `,
            fragmentShader: `
                uniform sampler2D tDiffuse;
                uniform vec2 u_resolution;
                uniform float u_time;
                uniform float speed;
                uniform vec3 color;
                uniform float radian;
                uniform float alpha;
                uniform float size;
                varying highp vec2 vUv;
                float hash(vec2 p){
                    p  = 50.0*fract( p*0.3183099 + vec2(0.71,0.113));
                    return -1.0+2.0*fract( p.x*p.y*(p.x+p.y) );
                }
                float noise( in vec2 p ){
                    vec2 i = floor( p );
                    vec2 f = fract( p );
                    vec2 u = f*f*(3.0-2.0*f);
                    return mix( mix( hash( i + vec2(0.0,0.0) ), 
                            hash( i + vec2(1.0,0.0) ), u.x),
                        mix( hash( i + vec2(0.0,1.0) ), 
                            hash( i + vec2(1.0,1.0) ), u.x), u.y);
                }
            
                void main(){
                    vec3 col=texture(tDiffuse,vUv).rgb;
                    vec2 q = gl_FragCoord.xy/u_resolution.xy;
                    vec2 p = -1.0+2.0*q;
                    vec2 st =  (p * vec2(.5, .01)+vec2(u_time)*0.05*speed)-vec2(q.y*cos(radian),0.0);
                    st*= (1000.0 - size * 500.0);
                    float f = noise(st) * noise(st*.773)* 1.55;
                    f = clamp(pow(abs(f), 23.0) * 13.0, 0.0, q.y*.14) * 2.7;
                    col += clamp(f,0.0,1.0)*color;
                    gl_FragColor = vec4(col, alpha);
                }
        `
        });

        return new THREE.Mesh(geometry, material);
    }

    /** 让平面中心在 XZ 方向跟随观察目标。相机高度低于 100 时平面高度设为 -100，否则设为 0。 */
    updatePosition() {
        if (this.controls && this.mesh) {
            const position = this.controls.getPosition(new THREE.Vector3());
            const center = this.controls.getTarget(new THREE.Vector3());
            this.mesh.position.copy(center);
            if (position.y < 100) {
                this.mesh.position.y = -100;
            } else {
                this.mesh.position.y = 0;
            }
        }
    }

    /**
     * 合并传入字段并同步同名着色器参数。
     * @param option - 要变更的雨效参数，颜色会转换为 Three.js 颜色，倾斜角按度输入。
     */
    updateOptions(option) {
        const material = <THREE.ShaderMaterial>this.mesh.material;
        for (const key in option) {
            this.options[key] = option[key];

            if (material.uniforms[key]) {
                let value = option[key];

                switch(key){
                    case "radian":
                        value *= THREE.MathUtils.DEG2RAD;
                        break;
                    case "color":
                        value = new THREE.Color(value);
                        break;
                }
                material.uniforms[key].value = value;
            }
        }
    }

    /**
     * 更新降雨平面的位置和着色器累计时间。
     * @param deltaTime - 自上次更新经过的秒数。
     */
    update(deltaTime){
        this.updatePosition();

        if (this.mesh.material && this.mesh.material instanceof THREE.ShaderMaterial) {
            this.mesh.material.uniforms.u_time.value += deltaTime;
        }
    }

    /** 释放降雨平面的几何体和材质，并从父节点移除网格。 */
    dispose(){
        this.mesh.geometry.dispose();
        (<THREE.Material>this.mesh.material).dispose();
        this.mesh.removeFromParent();        
    }
}
