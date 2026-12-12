import {Object3D, AnimationAction,LoopOnce, LoopRepeat, LoopPingPong} from "three";
import type {AnimationActionLoopStyles} from "three";

/** 在脚本中按剪辑名称控制单个对象的动画，记录最近一次成功播放的动作。 */
export class Animation {
    object:Object3D;
    actionsMap:Map<string,  AnimationAction>;
    lastPlayAction:AnimationAction | undefined;
    /** 下次播放时应用的重复次数，默认无限循环。 */
    repetitions:number = Infinity;

    /** 可传给 play 的单次、重复和往返播放模式。 */
    static ActionLoop = {
        LoopOnce: LoopOnce,
        LoopRepeat: LoopRepeat,
        LoopPingPong: LoopPingPong,
    }

    /**
     * 为对象现有的动画动作建立名称索引。
     * @param object - animations 已由 App.clipAction 等方式转换为 AnimationAction 的对象。
     */
    constructor(object:Object3D) {
        this.object = object;

        this.actionsMap = this.getActionsMap();
    }

    /**
     * 重新读取对象的 animations，不替换已有的 actionsMap。
     * @returns 以剪辑名称为键的新映射，重名时保留最后一个动作。
     */
    getActionsMap():Map<string,  AnimationAction> {
        const actionsMap = new Map<string,  AnimationAction>();
        const animations = this.object.animations as unknown as AnimationAction[];
        if (animations.length > 0) {
            for (let animation of animations ) {
                actionsMap.set(animation.getClip().name, animation);
            }
        }

        return actionsMap;
    }

    /**
     * 从当前索引获取可直接控制的动作。
     * @param name - 动画剪辑名称。
     * @returns 对应的动作，未找到时返回 undefined。
     */
    getAction(name:string):AnimationAction | undefined {
        return this.actionsMap.get(name);
    }

    /**
     * 列出名称索引中的动作。
     * @returns 包含原动作引用的新数组。
     */
    get actions():AnimationAction[] {
        return Array.from(this.actionsMap.values());
    }

    /**
     * 播放或继续指定动作并记录为最近播放项，不停止其他动作。
     * @param name - 剪辑名称，未找到时保持状态不变。
     * @param loop - 播放模式，默认为 LoopRepeat，重复次数取自 repetitions。
     * @param timeScale - 播放速度倍率，默认为 1，负值表示倒放。
     * @returns 当前控制器，支持链式调用。
     */
    play(name:string, loop:AnimationActionLoopStyles = Animation.ActionLoop.LoopRepeat, timeScale:number = 1):Animation {
        const action = this.actionsMap.get(name);
        if (action) {
            action.paused = false;
            action.repetitions = this.repetitions;
            action.loop = loop;
            action.timeScale = timeScale;
            action.play();

            this.lastPlayAction = action;
        }

        return this;
    }

    /**
     * 暂停动作，保留当前播放进度。
     * @param name - 剪辑名称，传入 undefined 时暂停最近播放的动作。
     * @returns 当前控制器，未找到动作时也可继续链式调用。
     */
    pause(name:string | undefined):Animation {
        if(name === undefined){
            this.lastPlayAction && (this.lastPlayAction.paused = true);

            return this;
        }

        const action = this.actionsMap.get(name);
        if (action) {
            action.paused = true;
        }

        return this;
    }

    /**
     * 停止并重置动作。若停止的是最近播放的动作，同时清除该记录。
     * @param name - 剪辑名称，传入 undefined 时停止最近播放的动作。
     * @returns 当前控制器，未找到动作时也可继续链式调用。
     */
    stop(name:string | undefined):Animation {
        if (name === undefined) {
            this.lastPlayAction &&this.lastPlayAction.stop();

            this.lastPlayAction = undefined;
            return this;
        }

        const action = this.actionsMap.get(name);
        if (action) {
            action.stop();
        }

        if (this.lastPlayAction === action) {
            this.lastPlayAction = undefined;
        }

        return this;
    }
}
