import * as THREE from "three";
import CameraControls from "camera-controls";
import Viewer from "../Viewer"

/**
 * 管理场景相机的交互限制和六个标准视图。切换视图时先旋转相机，再按场景包围球调整取景。
 *
 * @author ErSan
 * @email  mlt131220@163.com
 * @date   2024/10/21 21:16
 */
export class CameraManage {
    private readonly viewer: Viewer;

    /**
     * 默认交互相机参数
     */
    options: {};

    private readonly controls: CameraControls;

    /**
     * 绑定相机控制器并立即应用视口的默认交互参数。
     * @param viewer - 提供场景、相机和默认交互参数的视口。
     * @param cameraControls - 负责旋转和调整取景的相机控制器。
     */
    constructor(viewer:Viewer,cameraControls:CameraControls) {
        this.viewer = viewer;
        this.controls = cameraControls;

        this.options = this.viewer.options.control;

        this.init();
    }

    /** 将 `options` 中的默认交互参数重新应用到控制器。 */
    init(){
        this.setInteract(this.options);
    }

    /**
     * 将配置与默认交互参数合并，只写入控制器上已有且值已定义的属性。
     * @param config - 本次覆盖的控制器参数，角度使用弧度。未指定的参数沿用 `options` 中的值。
     */
    setInteract(config){
        const opt = Object.assign({}, this.options, config);

        Object.keys(opt).forEach(key => {
            if(this.controls[key] !== undefined){
                this.controls[key] = opt[key];
            }
        })
    }

    /**
     * 锁定方位角和极角，切换到从正 Z 方向观察场景的前视图。
     * @returns 启动旋转后即以当前相机兑现的 Promise，不等待旋转或取景完成。
     */
    front() {
        return new Promise((resolve, reject) => {
            try {
                this.setInteract({
                    minAzimuthAngle: 0,
                    maxAzimuthAngle: 0,
                    minPolarAngle: Math.PI / 2,
                    maxPolarAngle: Math.PI / 2,
                })

                this.controls.rotateTo(THREE.MathUtils.degToRad(0), THREE.MathUtils.degToRad(90), true).then(() => {
                    this.controls.fitToSphere(this.viewer.scene, true);
                })

                resolve(this.viewer.camera);
            } catch (e) {
                reject(e)
            }
        })
    }

    /**
     * 锁定方位角和极角，切换到从负 Z 方向观察场景的后视图。
     * @returns 启动旋转后即以当前相机兑现的 Promise，不等待旋转或取景完成。
     */
    rear() {
        return new Promise((resolve, reject) => {
            try {
                this.setInteract({
                    minAzimuthAngle: -Math.PI,
                    maxAzimuthAngle: -Math.PI,
                    minPolarAngle: Math.PI / 2,
                    maxPolarAngle: Math.PI / 2,
                });

                this.controls.rotateTo(THREE.MathUtils.degToRad(-180), THREE.MathUtils.degToRad(90), true).then(() => {
                    this.controls.fitToSphere(this.viewer.scene, true);
                })

                resolve(this.viewer.camera);
            } catch (e) {
                reject(e)
            }
        })
    }

    /**
     * 将方位角限制在负 π/2、极角限制在 π/2，切换到左视图。
     * @returns 启动旋转后即以当前相机兑现的 Promise，不等待旋转或取景完成。
     */
    left() {
        return new Promise((resolve, reject) => {
            try {
                this.setInteract({
                    minAzimuthAngle: -Math.PI / 2,
                    maxAzimuthAngle: -Math.PI / 2,
                    minPolarAngle: Math.PI / 2,
                    maxPolarAngle: Math.PI / 2,
                });

                this.controls.rotateTo(THREE.MathUtils.degToRad(-180), THREE.MathUtils.degToRad(180), true).then(() => {
                    this.controls.fitToSphere(this.viewer.scene, true);
                })

                resolve(this.viewer.camera);
            } catch (e) {
                reject(e)
            }
        })
    }

    /**
     * 将方位角和极角都限制在 π/2，切换到右视图。
     * @returns 启动旋转后即以当前相机兑现的 Promise，不等待旋转或取景完成。
     */
    right() {
        return new Promise((resolve, reject) => {
            try {
                this.setInteract({
                    minAzimuthAngle: Math.PI / 2,
                    maxAzimuthAngle: Math.PI / 2,
                    minPolarAngle: Math.PI / 2,
                    maxPolarAngle: Math.PI / 2
                });

                this.controls.rotateTo(THREE.MathUtils.degToRad(180), THREE.MathUtils.degToRad(180), true).then(() => {
                    this.controls.fitToSphere(this.viewer.scene, true);
                })

                resolve(this.viewer.camera);
            } catch (e) {
                reject(e)
            }
        })
    }

    /**
     * 解除方位角限制并将极角锁定为零，从正 Y 方向俯视场景。
     * @returns 启动旋转后即以当前相机兑现的 Promise，不等待旋转或取景完成。
     */
    top() {
        return new Promise((resolve, reject) => {
            try {
                this.setInteract({
                    minAzimuthAngle: -Infinity,
                    maxAzimuthAngle: Infinity,
                    minPolarAngle: 0,
                    maxPolarAngle: 0,
                })
                this.controls.rotatePolarTo(0,true).then(() => {
                    this.controls.fitToSphere(this.viewer.scene, true);
                });

                resolve(this.viewer.camera);
            } catch (e) {
                reject(e)
            }
        })
    }

    /**
     * 解除方位角限制并将极角锁定为 π，从负 Y 方向仰视场景。
     * @returns 启动旋转后即以当前相机兑现的 Promise，不等待旋转或取景完成。
     */
    bottom() {
        return new Promise((resolve, reject) => {
            try {
                this.setInteract({
                    minAzimuthAngle: -Infinity,
                    maxAzimuthAngle: Infinity,
                    minPolarAngle: Math.PI,
                    maxPolarAngle: Math.PI,
                });

                this.controls.rotatePolarTo(Math.PI,true).then(() => {
                    this.controls.fitToSphere(this.viewer.scene, true);
                });

                resolve(this.viewer.camera);
            } catch (e) {
                reject(e)
            }
        })
    }
}
