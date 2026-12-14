import { Object3D,InstancedMesh,Mesh,Matrix4,AnimationAction,AnimationClip } from "three";
import App from "@/core/app/App";

export * from "./material";
export * from "./Stats";
export * from "./controls";

/**
 * 沿父链收集属性，按从上到下的顺序拼接路径。找不到指定祖先时从根节点开始。
 * @param parentObject - 路径中排除的祖先节点。
 * @param object - 路径末端对象。
 * @param attr - 每个节点提供路径片段的属性名，默认为 name。
 * @param splitter - 路径分隔符，默认为斜杠。
 * @returns 拼接后的路径。两节点相同时直接返回该属性值，任一节点缺失时返回空字符串。
 */
export function getParentPath(parentObject:Object3D,object:Object3D,attr = 'name',splitter = '/'){
    if(!parentObject || !object) return '';

    if(parentObject === object) return object[attr];

    let path = [object[attr]];

    const getPath = (obj) => {
        if(!obj.parent) return;

        if(obj.parent === parentObject) return;

        path.unshift(obj.parent[attr]);

        getPath(obj.parent);
    }
    getPath(object);

    return path.join(splitter);
}

/**
 * 将视口坐标换算成相对元素左上角的比例坐标。
 * @param dom - 用于测量边界的元素。
 * @param x - 鼠标的 clientX，单位为 CSS 像素。
 * @param y - 鼠标的 clientY，单位为 CSS 像素。
 * @returns 依次为向右、向下的比例，元素外的点可超出 0 到 1。
 */
export function getMousePosition(dom: HTMLElement, x: number, y: number) {
    const rect = dom.getBoundingClientRect();
    return [(x - rect.left) / rect.width, (y - rect.top) / rect.height];
}

/**
 * 为每个实例创建共享原几何体和材质的网格，仅写入世界矩阵。
 * @param instancedMesh - 已更新 matrixWorld 的实例化网格。
 * @returns 按实例索引排列的网格数组，局部变换仍为默认值。
 */
export function getMeshByInstancedMesh(instancedMesh:InstancedMesh){
    const meshes:Mesh[] = [];
    // if (instancedMesh.material === undefined) return meshes;

    const matrixWorld = instancedMesh.matrixWorld;
    const count = instancedMesh.count;

    for (let instanceId = 0; instanceId < count; instanceId++) {
        const _mesh = new Mesh();
        const _instanceLocalMatrix = new Matrix4();
        const _instanceWorldMatrix = new Matrix4();

        _mesh.geometry = instancedMesh.geometry;
        _mesh.material = instancedMesh.material;

        // 计算每个实例的世界矩阵
        instancedMesh.getMatrixAt(instanceId, _instanceLocalMatrix);

        _instanceWorldMatrix.multiplyMatrices(matrixWorld, _instanceLocalMatrix);

        // 网格表示这个单一实例
        _mesh.matrixWorld = _instanceWorldMatrix;

        meshes.push(_mesh);
    }

    return meshes;
}

/**
 * 识别分组，兼容导入后类型为 Object3D 的父节点。
 * @param object3D - 要检查的场景节点。
 * @returns 节点标记为 Group 或至少有一个子节点时为 true。
 */
export function isGroup(object3D:Object3D){
    return (object3D.isGroup || object3D.children.length > 0)
}

/**
 * 检查节点是否代理粒子发射器。
 * @param object - 候选节点，可为 null。
 * @returns Particle 节点的 emitter 属性，类型不符时为 false，输入为空时为 null。
 */
export function isParticleObject(object:Object3D | null){
    return object && object.type === "Particle" && object.emitter;
}

/**
 * 检查节点是否为带配置的广告牌。
 * @param object - 候选节点，可为 null。
 * @returns Billboard 节点的 options 属性，类型不符时为 false，输入为空时为 null。
 */
export function isBillboardObject(object:Object3D | null){
    return object && object.type === "Billboard" && object.options;
}

/**
 * 检查 HTML 面板或 HTML 精灵关联的元素。
 * @param object - 候选节点，可为 null。
 * @returns 命中标记时返回 element 属性，否则返回假值。
 */
export function isHtmlPanelObject(object:Object3D | null){
    return object && (object.isHtmlPanel || object.isHtmlSprite) && object.element;
}

/**
 * 按遍历顺序汇总根节点和全部后代的 animations 条目。
 * @param object - 遍历起点，默认为 App.scene。
 * @returns 保留原始动画引用和重复项的新数组。
 */
export function getAnimations(object:Object3D = App.scene) {
    const animations: any = [];

    object.traverse(function (object) {
        animations.push(...object.animations);
    });

    return animations;
}

/**
 * 遍历节点子树，收集动画剪辑，并从 AnimationAction 提取关联剪辑。
 * @param object - 包含在遍历中的根节点，默认为 App.scene。
 * @returns 按遍历顺序排列的剪辑数组，同一剪辑可重复出现。
 */
export function getAnimationClips(object:Object3D = App.scene) {
    const animations: any = [];

    object.traverse(function (object) {
        object.animations.forEach(animation => {
            if(animation instanceof AnimationAction){
                animations.push(animation.getClip());
            }

            if(animation instanceof AnimationClip){
                animations.push(animation);
            }
        })
    });

    return animations;
}
