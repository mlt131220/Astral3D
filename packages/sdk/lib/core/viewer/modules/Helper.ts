import { ViewportGizmo, GizmoOptions } from "three-viewport-gizmo";
import CameraControls from "camera-controls";
import { useAddSignal, useRemoveSignal } from "@/hooks";
import App from "@/core/app/App";
import Viewer from "../Viewer";
import {getOsTheme} from "@/utils";

let _updateFn;
/** 在视口右下角绘制方向辅助器，并同步辅助器与相机控制器的视角。 */
export class Helper {
    private viewer: Viewer;
    private gizmo: ViewportGizmo | undefined;
    private controls: CameraControls;

    /**
     * 保存视口和控制器引用，调用 `init` 后创建方向辅助器。
     * @param viewer - 提供相机、渲染器和挂载容器的视口。
     * @param controls - 与方向辅助器共享观察目标的相机控制器。
     */
    constructor(viewer: Viewer, controls: CameraControls) {
        this.viewer = viewer;
        this.controls = controls;
    }

    /**
     * 查询方向辅助器的视角过渡状态。
     * @returns 视角动画进行中为 `true`，辅助器尚未创建时为 `false`。
     */
    get animating() {
        if (this.gizmo) {
            return this.gizmo.animating;
        }

        return false;
    }

    /**
     * 设置方向辅助器元素的显示状态并更新观察目标。元素尚未创建时忽略设置。
     * @param value - 传 `true` 显示元素，传 `false` 隐藏元素。
     */
    set hidden(value: boolean) {
        if (this.gizmo) {
            const dom = document.querySelector(`#${this.gizmo.options.id}`) as HTMLElement;
            if (!dom) return;
            dom.style.display = value ? "block" : "none";

            this.update();
        }
    }

    /** 订阅相机变化和视口尺寸变化信号。渲染器可用时创建方向辅助器并绑定交互事件。 */
    init() {
        _updateFn = this.update.bind(this);
        useAddSignal('cameraChanged', _updateFn);
        useAddSignal('sceneResize', _updateFn);

        if (!this.viewer.renderer) return;

        this.gizmo = new ViewportGizmo(this.viewer.camera, this.viewer.renderer, this.getGizmoConfig());
        this.controls.getTarget(this.gizmo.target);

        this.initEvent();
    }

    /**
     * 绑定方向辅助器事件，交互期间暂停相机控制器，视角变化时同步相机位置并重绘。
     */
    initEvent() {
        if (!this.gizmo) return;

        this.gizmo.addEventListener("start", () => {
            this.controls.enabled = false;
            this.viewer.render();
        });
        this.gizmo.addEventListener("end", () => {
            this.controls.enabled = true;
            this.viewer.render();
        });
        this.gizmo.addEventListener("change", () => {
            this.controls.setPosition(...this.viewer.camera.position.toArray());
            this.viewer.render();
        });

        this.initDomEvent();
    }

    /**
     * 在方向辅助器元素上监听指针移动，触发视口重绘以显示悬停效果。
     */
    initDomEvent() {
        if (!this.gizmo?.options?.id) return;

        const dom = document.querySelector(`#${this.gizmo.options.id}`);
        if (!dom) return;

        dom.addEventListener("pointermove", () => {
            this.viewer.render();
        })
    }

    /**
     * 根据应用主题生成方向辅助器配置，球形辅助器沿用默认配色。
     * @param type - 辅助器形状，默认 `cube` 为立方体，`sphere` 为球体。
     * @returns 包含容器、右下角位置及适用主题配色的配置。
     */
    getGizmoConfig(type = "cube") {
        const _opt = {
            type,
            id: "astral-viewer-helper",
            container: this.viewer.container,
            placement: "bottom-right",
        } as GizmoOptions;

        if (type === "sphere") return _opt;

        const configTheme = App.config.getKey('theme');
        if (configTheme === "os") {
            if (getOsTheme() !== "dark") {
                return _opt;
            }
        } else if (configTheme === "light") {
            return _opt;
        }

        let colors = {
            color: 0x333333,
            labelColor: 0xdddddd,
            hover: {
                color: App.config.getKey('mainColor') || "#7FE7C4",
                labelColor: 0xffffff,
            },
        };
        let background = {
            color: 0x444444,
            hover: { color: 0x444444 },
        };

        return {
            ..._opt,
            background: background,
            corners: colors,
            edges: colors,
            right: colors,
            top: colors,
            front: colors,
        } as GizmoOptions;
    }

    /**
     * 按当前主题和主色重新设置立方体辅助器，重新绑定指针事件并重绘视口。
     */
    setConfig() {
        if (!this.gizmo) return;

        this.gizmo.set(this.getGizmoConfig());

        this.initDomEvent();

        this.viewer.render();
    }

    /** 将相机控制器的观察目标同步到方向辅助器，并更新辅助器布局。 */
    update() {
        if (!this.gizmo) return;

        this.controls.getTarget(this.gizmo.target);
        this.gizmo.update(false);
    }

    /** 绘制已创建的方向辅助器。 */
    render() {
        if (!this.gizmo) return;

        this.gizmo.render();
    }

    /** 释放方向辅助器并取消相机变化和视口尺寸变化的信号订阅。 */
    dispose() {
        if (this.gizmo) this.gizmo.dispose();

        if(_updateFn){
            useRemoveSignal('cameraChanged', _updateFn);
            useRemoveSignal('sceneResize', _updateFn);
            _updateFn = null;
        }
    }
}
