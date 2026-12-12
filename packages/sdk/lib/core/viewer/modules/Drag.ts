import * as THREE from "three";
import {DragControls} from '@/core/controls/DragControls.js';
import {useDispatchSignal} from "@/hooks";
import Viewer from "../Viewer";
import App from "@/core/app/App";
import {Measure} from "@/core/tools";

// dragControls 绑定函数
let dragStartFn,dragFn, dragEndFn,clickblankFn;

/** 管理视口中的可拖拽对象，协调拖拽、相机交互和测量标记重绘。 */
class Drag {
    protected _dragObjects: THREE.Object3D[] = []; // 拖拽对象
    public dragControls: any;
    private onDownPosition: { x: number; y: number } = {x:-1,y:-1};

    public viewer:Viewer;
    public measureInstance:Measure | null = null;
    public isDragging = false;

    /**
     * 在渲染画布上创建拖拽控制器并绑定事件，初始状态下停用指针监听。
     * @param viewer - 提供相机、渲染画布和交互控制器的视口。
     */
    constructor(viewer:Viewer) {
        this.viewer = viewer;

        // 物体拖拽控制器
        this.dragControls = new DragControls(this._dragObjects, viewer.camera, viewer.renderer.domElement);
        this.dragControls.deactivate(); // 默认禁用
        dragStartFn = this.dragControlsStart.bind(this);
        this.dragControls.addEventListener("dragstart", dragStartFn);
        dragFn = this.drag.bind(this);
        this.dragControls.addEventListener("drag", dragFn);
        dragEndFn = this.dragControlsEnd.bind(this);
        this.dragControls.addEventListener("dragend", dragEndFn);
        // 点击可拖拽物体之外
        clickblankFn = this.clickblank.bind(this);
        this.dragControls.addEventListener("clickblank", clickblankFn);
    }

    /**
     * 将拖拽控制器切换到指定元素，在该元素上禁用浏览器触摸手势并启用指针监听。
     * @param element - 接收拖拽指针事件的元素。
     */
    set domElement(element: HTMLElement) {
        this.dragControls.setDomElement(element);
    }

    /**
     * 绑定拖动测量标记时负责重绘的测量工具。
     * @param measureInstance - 接收标记重绘及重绘完成通知的测量实例。
     */
    setMeasureInstance(measureInstance: Measure) {
        this.measureInstance = measureInstance;
    }

    /**
     * 更新控制器的拾取列表。原列表为空时直接采用传入数组，有对象时激活控制器。
     * 用空数组替换非空列表会停用控制器，逐项移除到空列表则保留监听。
     * @param objects - 要设置、追加或按引用移除的对象。替换时保留数组引用。
     * @param type - 默认 `eq` 替换列表，`push` 追加，`remove` 移除。
     */
    setDragObjects(objects: THREE.Object3D[], type: "eq" | "push" | "remove" = "eq") {
        // 当前拖拽对象为空时加入对象需激活控制器
        if (this._dragObjects.length === 0) {
            if (objects.length > 0) {
                this.dragControls.activate();
            }

            this._dragObjects = objects;
        } else {
            // 当前拖拽对象不为空时
            if (type === "eq") {
                // 是清空拖拽对象的设置，则禁用控制器
                if (objects.length === 0) {
                    this.dragControls.deactivate();
                }

                this._dragObjects = objects;
            } else if (type === "push") {
                this._dragObjects.push(...objects);
            } else if (type === "remove") {
                this._dragObjects = this._dragObjects.filter((item) => !objects.includes(item));
            }
        }

        this.dragControls.setObjects(this._dragObjects)
    }

    /**
     * 开始拖拽时记录按下位置并暂停相机和变换控制器。忽略右键、无类型标记或不可见的目标以及隐藏的辅助场景。
     * @param e - 含目标 `object` 和原始指针事件 `e` 的拖拽开始事件。
     */
    dragControlsStart(e) {
        // 右键拖拽不响应
        if(e.e.button === 2 || !e.object.userData.type || !e.object.visible || !App.sceneHelpers.visible) return;

        e.e.preventDefault();

        // 拖拽时禁用其他控制器
        this.viewer.modules.controls.enabled = false;
        this.viewer.modules.transformControls && (this.viewer.modules.transformControls.enabled = false);

        this.isDragging = true;

        // 记录拖拽按下的位置和对象
        this.onDownPosition = {x: e.e.clientX, y: e.e.clientY};

        switch (e.object.userData.type) {
            case "measure-marker":
                this.measureInstance?.redraw(e.object);
                break;
        }
    }

    /**
     * 拖动期间派发 `objectChanged` 信号。
     * @param e - `object` 指向当前拖动对象的事件。
     */
    drag(e) {
        useDispatchSignal("objectChanged", e.object)
    }

    /**
     * 拖拽结束后恢复控制器并完成测量标记重绘。按下和释放坐标相同时调用对象的点击回调。
     * @param e - 含目标 `object` 和原始指针事件 `e` 的拖拽结束事件。
     */
    dragControlsEnd(e) {
        // 右键拖拽不响应
        if(e.e.button === 2 || !e.object.visible || !App.sceneHelpers.visible) return;

        // 拖拽结束启用其他控制器
        this.viewer.modules.controls.enabled = true;
        this.viewer.modules.transformControls && (this.viewer.modules.transformControls.enabled = true);

        this.isDragging = false;

        if (!e.object.userData.type) return;

        // 判断位置是否有变化,没有变化则为点击
        if(this.onDownPosition.x === e.e.clientX && this.onDownPosition.y === e.e.clientY) {
            if(e.object.userData.onClick){
                e.object.userData.onClick(e);
            }
        }

        switch (e.object.userData.type) {
            case "measure-marker":
                this.measureInstance?.redrawComplete();
                break;
        }
    }

    /**
     * 接收未命中拖拽对象的点击事件，当前不改变视口状态。
     * @param e - 通过 `e` 字段提供原始指针事件的空白处点击事件。
     */
    clickblank(e){
        if (e.e.button === 2) return;
    }

    /** 清空模块的拖拽列表，移除拖拽开始和结束回调并停用控制器的指针监听。 */
    dispose() {
        this._dragObjects = [];

        this.dragControls.removeEventListener("dragstart", dragStartFn);
        this.dragControls.removeEventListener("dragend", dragEndFn);
        this.dragControls.dispose();
    }
}

export {Drag};
