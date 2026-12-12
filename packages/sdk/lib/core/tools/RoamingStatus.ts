/**
 * @author ErSan
 * @email  mlt131220@163.com
 * @date   2024/8/29 22:10
 * @description 漫游的人物动画状态机
 */
import * as THREE from "three";

/** 根据移动、冲刺和跳跃按键切换角色动画，并在动作循环时衔接待机或落地状态。 */
export class RoamingStatus{
    // 键盘按下状态
    keyDownStatus = {
        w:false,
        s:false,
        a:false,
        d:false,
        shift:false,
        space:false
    }

    fadeTime = 0.2;

    person: THREE.Group; // 人物
    mixer: THREE.AnimationMixer; // 动画混合器
    private clipAction: { [s: string]: THREE.AnimationAction } = {}; // 动画 action

    /**
     * 为角色创建动画混合器并按片段名称建立动作索引。
     * @param person - 动画轨道绑定的角色根组。
     * @param clips - 角色动画片段。移动逻辑使用 Idle、Walking、WalkingBackward、Running 和 Jumping，入场衔接使用 Enter。
     */
    constructor(person:THREE.Group,clips:THREE.AnimationClip[]) {
        this.person = person;
        this.mixer = new THREE.AnimationMixer(this.person);
        clips.forEach(clip => {
            this.clipAction[clip.name] = (this.mixer as THREE.AnimationMixer).clipAction(clip);
        })

        this.mixer.addEventListener('loop', (e) => {
            switch (e.action.getClip().name){
                case "Enter":
                    this.fadeIn("Idle");
                    setTimeout(() => {
                        this.clipAction.Enter.stop();
                    },200)
                    break;
                case "Jumping":
                    this.setStatus("space",false);
                    break;
            }
        });
    }

    /** 启动角色的 Idle 待机动作。 */
    init(){
        this.clipAction.Idle.play();
    }

    /**
     * 检查是否按下了支持冲刺的方向键。
     * @returns 按下 W、A、D 中任意一个时为 true，单独后退不算前进。
     */
    get isWalkingForward(){
        return this.keyDownStatus.w || this.keyDownStatus.a || this.keyDownStatus.d;
    }

    /**
     * 更新按键标记并切换相应动作，所有标记释放后恢复待机。
     * @param key - 按键标识，支持 w、a、s、d、shift 和 space。
     * @param value - true 表示按下，false 表示释放。
     */
    setStatus(key:string,value: boolean){
        this.keyDownStatus[key] = value;

        switch (key){
            case "w":
            case "a":
            case "d":
                // 前进动画处理
                if(!this.keyDownStatus.w && !this.keyDownStatus.a && !this.keyDownStatus.d){
                    this.fadeOut("Walking");

                    if(this.clipAction.Running.isRunning()){
                        this.keyDownStatus.shift = false;
                        this.fadeOut("Running")
                    }
                }else{
                    if(!this.clipAction.Walking.isRunning()){
                        this.fadeIn("Walking");
                    }
                }
                break;
            case "s":
                // 后退处理
                if(value){
                    this.fadeIn("WalkingBackward");
                }else{
                    this.fadeOut("WalkingBackward")
                }
                break;
            case "space":
                // 跳跃处理
                if(value){
                    this.fadeIn("Jumping");

                    if(this.clipAction.Walking.isRunning()){
                        this.fadeOut("Walking")
                    }
                    if(this.clipAction.Running.isRunning()){
                        this.fadeOut("Running")
                    }
                }else{
                    if(this.keyDownStatus.shift){
                        if(!this.clipAction.Running.isRunning()){
                            this.fadeIn("Running")
                        }
                    }else if(this.isWalkingForward){
                        if(!this.clipAction.Walking.isRunning()){
                            this.fadeIn("Walking")
                        }
                    }

                    this.fadeOut("Jumping")
                }
                break;
            case "shift":
                if(value){
                    this.fadeIn("Running");

                    this.fadeOut("Walking")
                }else{
                    if(this.isWalkingForward){
                        if(!this.clipAction.Walking.isRunning()){
                            this.fadeIn("Walking");
                            this.fadeOut("Running");
                        }
                    }
                }
                break;
        }

        if(!Object.values(this.keyDownStatus).includes(true)){
            if(!this.clipAction.Idle.isRunning()){
                this.fadeIn("Idle");
            }
        }else{
            if(this.clipAction.Idle.isRunning()){
                this.fadeOut("Idle");
            }
        }
    }

    /**
     * 直接播放指定动作，当前实现没有渐入过渡。
     * @param name - 构造时登记的动画片段名称，区分大小写。
     */
    fadeIn(name: string) {
        // if(!this.clipAction[name].isScheduled()){
        //     this.clipAction[name].reset();
        //     this.clipAction[name].play();
        // }
        //
        // this.clipAction[name].fadeIn(this.fadeTime);

        this.clipAction[name].play();
    }

    /**
     * 立即停止并重置指定动作。
     * @param name - 要停止的动画片段名称，必须已在混合器中登记。
     */
    fadeOut(name:string){
        // this.clipAction[name].fadeOut(this.fadeTime)
        // setTimeout(() => {
        //     this.clipAction[name].stop();
        // },this.fadeTime * 100)

        this.clipAction[name].stop();
    }

    /** 停止混合器中的全部动作，保留当前按键标记。 */
    stopAllAction(){
        // 停用混合器上所有预定的动作
        this.mixer.stopAllAction();
    }


    /**
     * 推进动画，在跳跃动作已停止但未收到循环事件时清除跳跃标记。
     * @param delta - 自上次更新起经过的秒数。
     */
    update(delta:number){
        this.mixer.update(delta);

        // THREE.AnimationMixer loop事件不一定有用，此处添加一个检测
        if(!this.clipAction.Jumping.isRunning() && this.keyDownStatus.space){
            //console.log("THREE.AnimationMixer loop事件未生效，手动设置")
            this.keyDownStatus.space = false;
        }
    }

    /** 停止角色的全部动作。角色模型及其几何、材质仍由外部管理。 */
    dispose(){
        this.stopAllAction();
    }
}
