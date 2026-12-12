import ThreeStats from 'three/examples/jsm/libs/stats.module.js';
import Viewer from "@/core/viewer/Viewer.ts";

/** 利用 Viewer 的渲染事件驱动 stats.js 采样，默认显示所有可用面板。 */
export class Stats {
    private viewer: Viewer;
    private threeStats: ThreeStats;
    private panel = 0;
    private _visible = true;

    private fns:{
        beforeRender:null | (() => void);
        afterRender:null | (() => void);
    } = {
        beforeRender: null,
        afterRender: null,
    }

    /**
     * 创建面板并注册渲染监听器，容器由调用方挂载。
     * @param viewer - 提供渲染开始和结束事件的视图。
     */
    constructor(viewer: Viewer) {
        this.viewer = viewer;
        this.threeStats = new ThreeStats();

        this.initEvent();

        this.init();
    }

    /**
     * 获取性能面板的挂载节点。
     * @returns 包含各项统计画布的容器。
     */
    get domElement():HTMLElement {
        return this.threeStats.dom;
    }

    /**
     * 查询监视器的显示开关。
     * @returns 是否显示并采样，初始为 true。
     */
    get visible(){
        return this._visible;
    }

    /**
     * 切换整个监视器的显示状态。
     * @param visible - 设为 false 时隐藏容器并暂停采样。
     */
    set visible(visible:boolean) {
        this._visible = visible;

        this.domElement.style.display = visible ? "block" : 'none';
    }

    /** 注册渲染前后的采样回调。构造时已注册，重复调用会增加监听器。 */
    initEvent(){
        this.fns.beforeRender = () => {
            if(!this.visible) return;

            this.threeStats.begin();
        };
        this.viewer.addEventListener("beforeRender",this.fns.beforeRender);

        this.fns.afterRender = () => {
            if(!this.visible) return;

            this.threeStats.end();
        };
        this.viewer.addEventListener("afterRender",this.fns.afterRender);
    }

    /** 显示全部统计画布，并把每块画布设为宽 5rem、高 3rem。 */
    init(){
        const canvases = this.domElement.querySelectorAll("canvas");
        canvases.forEach(canvas => {
            canvas.style.width = "5rem";
            canvas.style.height = "3rem";
            canvas.style.display = "block";
        });
    }

    /**
     * 切换到单个面板并记住选择。
     * @param type - 从 0 开始的面板索引，或帧率 fps、耗时 ms、内存 mb。内存面板依赖浏览器支持。
     */
    showPanel(type: number | 'fps' | 'ms' | 'mb') {
        if (typeof type === 'number') {
            this.threeStats.showPanel(type);
            this.panel = type;
            return;
        }

        switch (type.toLowerCase()) {
            case 'fps':
                this.threeStats.showPanel(0);
                this.panel = 0;
                break;
            case 'ms':
                this.threeStats.showPanel(1);
                this.panel = 1;
                break;
            case 'mb':
                this.threeStats.showPanel(2);
                this.panel = 2;
                break;
        }
    }

    /**
     * 在全部面板和单个面板之间切换。
     * @param show - true 显示全部，false 恢复上次选择的面板，默认恢复第一块。
     */
    showAllPanels(show:boolean) {
        const canvases = this.domElement.querySelectorAll("canvas");
        canvases.forEach(canvas => {
            canvas.style.display = show ? "block" : "none";
        });

        if(!show){
            this.showPanel(this.panel);
        }
    }

    /** 移除渲染监听器并释放统计实例。已挂载的容器由调用方移除。 */
    dispose(){
        if(this.fns.beforeRender){
            this.viewer.removeEventListener("beforeRender",this.fns.beforeRender);
            this.fns.beforeRender = null;
        }

        if(this.fns.afterRender){
            this.viewer.removeEventListener("afterRender",this.fns.afterRender);
            this.fns.afterRender = null;
        }

        // @ts-ignore
        this.threeStats = null;
    }
}
