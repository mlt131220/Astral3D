import * as THREE from 'three';
import {useDispatchSignal} from "@/hooks";

interface IModelExplodeData {
    // 爆炸方向
    worldDir: THREE.Vector3;
    // 爆炸距离：mesh中心点到爆炸中心的距离
    worldDistance:THREE.Vector3;
    // 原始坐标
    originPosition:THREE.Vector3;
    // mesh中心
    meshCenter:THREE.Vector3;
    // 爆炸中心
    explodeCenter:THREE.Vector3;
}

/**
 * 按各网格的包围盒中心相对模型中心的距离展开或收拢模型。
 * 同一实例可记录多个模型的初始位置，调用 restore 时一起还原。
 * @example
 * const view = new ModelExplode();
 * view.explodeModel(model, 2);
 * view.restore();
 */
class ModelExplode{
    // 模型爆炸的展开数据
    meshExplodeData = new Map<string,Map<string,IModelExplodeData>>();

    // 已执行模型爆炸未还原的模型
    unrestoredModel:THREE.Object3D[] = [];

    /** 创建空的展开记录，首次操作模型时再采集网格位置。 */
    constructor() {
    }

    /**
     * 以当前姿态重新计算模型中心、网格中心和各网格的世界坐标原点。
     * 再次调用会覆盖该模型的还原基准。
     * @param model - 要遍历的根对象，按其 UUID 缓存网格数据。
     */
    computedExplodeData(model:THREE.Object3D):void{
        if(!model) return;

        // 计算模型中心
        const modelBox = new THREE.Box3();
        modelBox.setFromObject(model);
        const explodeCenter = this.getWorldCenterPosition(modelBox);

        const meshBox = new THREE.Box3();

        const dataMap:Map<string,IModelExplodeData> = new Map();
        model.traverse((child) => {
            if(!child || !child.isMesh || child.isLine || child.isSprite) return;

            meshBox.setFromObject(child);
            const meshCenter = this.getWorldCenterPosition(meshBox);
            const worldDistance =  new THREE.Vector3().subVectors(meshCenter,explodeCenter)
            const meshExplodeData:IModelExplodeData = {
                worldDir: worldDistance.clone().normalize(),
                worldDistance:worldDistance,
                originPosition:child.getWorldPosition(new THREE.Vector3()),
                meshCenter:meshCenter.clone(),
                explodeCenter:explodeCenter.clone(),
            }

            dataMap.set(child.uuid,meshExplodeData);
        })

        this.meshExplodeData.set(model.uuid,dataMap);
    }

    /**
     * 对包围盒两个对角点求和后乘以系数。
     * @param box - 与目标模型处于同一坐标系的包围盒。
     * @param scalar - 对角点之和的乘数，默认 0.5 时结果为中心点。
     * @returns 新建的坐标向量，沿用输入包围盒的坐标系。
     */
    getWorldCenterPosition(box:THREE.Box3,scalar = 0.5){
        return new THREE.Vector3().addVectors(box.max,box.min).multiplyScalar(scalar);
    }

    /**
     * 根据缓存的初始距离设置每个网格的局部位置，并派发 sceneGraphChanged。
     * 每次都以缓存为基准计算，连续调用不会叠乘。
     * @param model - 要调整的根对象，首次调用会自动计算展开数据。
     * @param scalar - 网格中心到模型中心的距离倍数。1 对应初始距离，大于 1 向外展开，默认 0.5 向内收拢。
     */
    explodeModel(model:THREE.Object3D,scalar:number = 0.5){
        if(!this.meshExplodeData.has(model.uuid)){
            this.computedExplodeData(model);
        }

        const dataMap =  this.meshExplodeData.get(model.uuid);
        if(!dataMap) return;

        model.traverse((child) => {
            if(!dataMap.has(child.uuid)) return;

            const data = dataMap.get(child.uuid);
            if(!data) return;

            const distance = data.worldDir.clone().multiplyScalar(data.worldDistance.length() * scalar);
            const offset = new THREE.Vector3().subVectors(data.meshCenter,data.originPosition);
            const center = data.explodeCenter;
            const newPosition = new THREE.Vector3().copy(center).add(distance).sub(offset);
            const localPosition = child.parent?.worldToLocal(newPosition);

            if(localPosition){
                child.position.copy(localPosition);
            }
        })

        useDispatchSignal("sceneGraphChanged");

        this.unrestoredModel.push(model);
    }

    /** 将所有仍有缓存的已操作网格移回记录的世界位置，再清空待还原列表和缓存。 */
    restore(){
        this.unrestoredModel.forEach(model=>{
            const dataMap =  this.meshExplodeData.get(model.uuid);
            if(!dataMap) return;

            model.traverse((child) => {
                if(!dataMap.has(child.uuid)) return;

                const data = dataMap.get(child.uuid);
                if(!data) return;

                const _originPosition = child.parent?.worldToLocal(data.originPosition);

                if(_originPosition){
                    child.position.copy(_originPosition);
                }
            })

            useDispatchSignal("sceneGraphChanged");
        })

        this.unrestoredModel = [];

        this.clear();
    }

    /** 丢弃所有模型的展开基准，保留当前网格位置。需要恢复位置时应先调用 restore。 */
    clear(){
        this.meshExplodeData.clear();
    }
}

export {ModelExplode};
