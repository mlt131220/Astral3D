/**
 * @author ErSan
 * @email  mlt131220@163.com
 * @date   2025/4/6 12:02
 * @description 广告牌对象
 */
import * as THREE from 'three'
import {POSITION} from "@/constant";
import BillboardTexture from "./texture/BillboardTexture";
import {deepAssign} from "@/utils";

export interface BillboardEventMap extends THREE.Object3DEventMap {
    imgLoaded: { url:string };

    redraw: { url:string }
}

/**
 * 创建位于原点的广告牌配置，图像和文本初始均隐藏。
 * @returns 一份独立的配置，默认图像为 32 × 32 像素，文字大小为 16 像素。
 */
export const getDefaultBillboardOptions = () => ({
    name: "Billboard",
    position: [0, 0, 0],
    image: {
        // 图像地址
        url: '',
        // 可见性
        visible: false,
        // 宽度
        width: 32,
        // 高度
        height: 32,
        // 旋转角度 deg
        rotate: 0,
        // 与文本的间距
        margin: 2,
        // 位置
        position: POSITION.CENTER,
        // 置顶
        top: false,
    },
    text: {
        // 内容
        value: '',
        // 可见性
        visible: false,
        // 字体大小
        fontSize: 16,
        // 字体颜色
        fontColor: "#ffffff",
        // 字体
        fontFamily: `sans-serif,"Source Han Sans SC","Source Han Sans","WenQuanYi Micro Hei", "Times New Roman", "隶书", "幼圆"`,
        // 加粗
        fontWeight: 400,
        // 字体风格（斜体）
        fontStyle: "normal",
        // 行间距
        lineGap: 0,
        // 内边距
        padding: 0,
        // 对齐方式, left, center, right
        align: "center" as CanvasTextAlign,
        // 文本基线, top, middle, bottom,alphabetic,hanging,ideographic
        baseline: "top" as CanvasTextBaseline,
        // 描边宽度
        strokeWidth: 0,
        // 描边颜色
        strokeColor: "#FFFFFF",
        // 是否填充
        fill: false,
        // 填充颜色
        fillColor: "#000000",
    }
})

/**
 * 将图像和文本合成为面向相机的精灵贴图。
 * 图像加载后转发 imgLoaded，纹理重绘后按宽高比更新几何并转发 redraw。
 */
export default class Billboard extends THREE.Sprite<BillboardEventMap> {
    type = 'Billboard';
    isBillboard = true;

    options = getDefaultBillboardOptions();

    /**
     * 将传入配置合并到广告牌默认值，设置对象名称和局部位置，并创建动态贴图。
     * @param options - 广告牌的名称、位置及图文排版设置，图像旋转角以度为单位。
     * @param material - 可复用的精灵材质。传入时会保留原贴图的采样和变换设置，并将其 map 替换为广告牌贴图。
     */
    constructor(options: IBillboard.options, material?: THREE.SpriteMaterial) {
        super()

        deepAssign(this.options, options);

        this.name = this.options.name;

        const texture = new BillboardTexture(this.options, material?.map?.image);
        texture.colorSpace = THREE.SRGBColorSpace;

        if (material) {
            if (material.map) {
                texture.mapping = material.map.mapping;
                texture.wrapS = material.map.wrapS;
                texture.wrapT = material.map.wrapT;
                texture.magFilter = material.map.magFilter;
                texture.minFilter = material.map.minFilter;
                texture.anisotropy = material.map.anisotropy;
                texture.format = material.map.format;
                texture.type = material.map.type;
                texture.colorSpace = material.map.colorSpace;
                texture.repeat.copy(material.map.repeat);
                texture.offset.copy(material.map.offset);
                texture.center.copy(material.map.center);
                texture.matrix.copy(material.map.matrix);
            }

            this.material = material;
            this.material.map = texture;
        } else {
            this.material = new THREE.SpriteMaterial({
                map: texture,
                sizeAttenuation: true,
                depthWrite: true,
            });
        }

        // @ts-ignore
        texture.addEventListener("imgLoaded", (event) => {
            this.material.needsUpdate = true;

            // @ts-ignore
            this.dispatchEvent({type: "imgLoaded", url: event.url})
        })
        // @ts-ignore
        texture.addEventListener("redraw", (event) => {
            const wh = {
                width: texture.width,
                height: texture.height,
            }
            if (wh.width > wh.height) {
                wh.width = wh.width / wh.height;
                wh.height = 1;
            } else {
                wh.height = wh.height / wh.width;
                wh.width = 1;
            }

            this.geometry = new THREE.PlaneGeometry(wh.width, wh.height);

            // @ts-ignore
            this.dispatchEvent({type: "redraw", url: event.url})
        })

        this.position.set(this.options.position[0], this.options.position[1], this.options.position[2]);

        // this.center = new THREE.Vector2(0.5, 0);
    }

    /**
     * 将当前名称和局部位置写入配置副本，再附到精灵序列化结果中。
     * @param meta - Three.js 序列化时共用的资源缓存，单独导出可省略。
     * @returns 含 object.options 的对象记录，原始 options 保持不变。
     */
    toJSON(meta?: THREE.JSONMeta) {
        const options = JSON.parse(JSON.stringify(this.options));
        options.name = this.name;
        options.position = this.position.toArray();

        const superJSON = super.toJSON(meta);
        superJSON.object.options = options;

        return superJSON;
    }

    /**
     * 从图文配置和已解析的材质重建广告牌。
     * @param json - 含 options 和 SpriteMaterial 实例的记录，材质需先由加载器解析。
     * @returns 使用该材质并重建动态贴图的广告牌。
     */
    static fromJSON(json: { material: THREE.SpriteMaterial, options: IBillboard.options }) {
        return new Billboard(json.options, json.material);
    }
}
