/**
 * @author ErSan
 * @email  mlt131220@163.com
 * @date   2024/4/24 10:39
 * @description 迁移App.ts中的一些方法（也有新增）提供脚本使用，因为脚本在运行态时执行，应该与原环境隔离
 */
import {Scene,Object3D} from "three";
import {Animation} from "./Animation";

/** 在脚本运行场景中查找和移动对象，直接操作场景树，不写入编辑历史。 */
export class Helper {
    scene: Scene;

    /** 供脚本创建动画控制器的构造函数。 */
    Animation: typeof Animation;

    /**
     * 将脚本工具绑定到运行时场景。
     * @param scene - 对象查找的根节点和移动时的默认父节点。
     */
    constructor(scene: Scene) {
        this.scene = scene;

        this.Animation = Animation;

        // 注册一个资源管理类，用于管理资源的加载和释放

        // 注册一个flyControls类，用于控制场景中的物体的飞行动画
    }

    /**
     * 从绑定场景开始递归查找对象。
     * @param uuid - 要匹配的对象 UUID。
     * @returns 首个匹配节点，未找到时返回 undefined。
     */
    objectByUuid(uuid: string) {
        return this.scene.getObjectByProperty('uuid', uuid);
    }

    /**
     * 将对象移入目标父节点，保留局部变换。
     * @param object - 要移动的对象。
     * @param parent - 目标父节点，传入 undefined 时使用绑定场景。
     * @param before - 对象要插到哪个已有子节点之前，传入 undefined 时追加到末尾。
     */
    moveObject(object: Object3D, parent: Object3D, before: Object3D) {
        if (parent === undefined) {
            parent = this.scene;
        }

        parent.add(object);

        // 对子数组进行排序
        if (before !== undefined) {
            const index = parent.children.indexOf(before);
            parent.children.splice(index, 0, object);
            parent.children.pop();
        }
    }

    /**
     * 从父节点移除对象，保留几何体、材质等资源。
     * @param object - 要移除的节点，没有父节点时跳过。
     */
    removeObject(object: Object3D) {
        if (object.parent === null) return;

        // TODO 未处理材质的释放
        object.parent.remove(object);
    }
}
