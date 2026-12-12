/**
 * THREE JSON 解析器
 * @author ErSan
 * @version 2.0.0
 * @description 来自于THREE.ObjectLoader，修改了部分代码，添加了部分功能
 */
import * as THREE from 'three';
import {KTX2Loader} from 'three/examples/jsm/loaders/KTX2Loader.js';
import {TYPED_ARRAYS,TEXTURE_MAPPING,TEXTURE_WRAPPING,TEXTURE_FILTER} from '@/constant/index';
import {useDispatchSignal} from "@/hooks";
import ParticleEmitter from "@/core/objects/ParticleEmitter";
import Billboard from "@/core/objects/Billboard";
import {HtmlPanel, HtmlSprite} from "@/core/objects/HtmlPanel";
import {normalizeMaterialBlending} from "@/utils/scene/blending";

/** 通过 Loader.objectLoader 还原 Three.js 对象 JSON，并支持 SDK 的粒子、广告牌、HTML 面板和场景分包资源。 */
class ObjectLoader extends THREE.Loader {
    /**
     * 创建对象解析器，默认只使用对象树中已有的骨骼。
     * @param {THREE.LoadingManager} [manager] - 用于文件和图像请求的加载管理器，省略时使用 Three.js 默认管理器。
     */
    constructor(manager) {
        super(manager);
        this.createMissingSkeletonBones = false;
    }

    /**
     * 下载并解析对象文件。未设置 resourcePath 时，从加载路径或文件所在目录解析相对资源地址。
     * @param {string} url - 包含 metadata 和 object 的 JSON 文件地址。
     * @param {Function} onLoad - 接收解析后的根对象，调用时机由 parse 决定。
     * @param {Function} [onProgress] - 接收 JSON 文件的下载进度事件。
     * @param {Function} [onError] - 接收文件请求、JSON 语法或文件类型错误。
     */
    load(url, onLoad, onProgress, onError) {
        const scope = this;

        const path = (this.path === '') ? THREE.LoaderUtils.extractUrlBase(url) : this.path;
        this.resourcePath = this.resourcePath || path;

        const loader = new THREE.FileLoader(this.manager);
        loader.setPath(this.path);
        loader.setRequestHeader(this.requestHeader);
        loader.setWithCredentials(this.withCredentials);
        loader.load(url, function (text) {

            let json = null;

            try {

                json = JSON.parse(text);

            } catch (error) {

                if (onError !== undefined) onError(error);

                console.error('THREE:ObjectLoader: Can\'t parse ' + url + '.', error.message);

                return;

            }

            const metadata = json.metadata;

            if (metadata === undefined || metadata.type === undefined || metadata.type.toLowerCase() === 'geometry') {

                if (onError !== undefined) onError(new Error('THREE.ObjectLoader: Can\'t load ' + url));

                console.error('THREE.ObjectLoader: Can\'t load ' + url);
                return;

            }

            scope.parse(json, onLoad);

        }, onProgress, onError);

    }

    /**
     * 下载对象文件，并通过 parseAsync 等待图像资源解析。
     * @param {string} url - 对象或场景 JSON 地址，不能为独立几何体文件。
     * @param {Function} [onProgress] - 接收 JSON 文件的下载进度事件。
     * @returns {Promise<THREE.Object3D>} 完成资源绑定的根对象。
     * @throws 请求失败、缺少有效元数据或资源解析失败时拒绝 Promise。
     */
    async loadAsync(url, onProgress) {

        const scope = this;

        const path = (this.path === '') ? THREE.LoaderUtils.extractUrlBase(url) : this.path;
        this.resourcePath = this.resourcePath || path;

        const loader = new THREE.FileLoader(this.manager);
        loader.setPath(this.path);
        loader.setRequestHeader(this.requestHeader);
        loader.setWithCredentials(this.withCredentials);

        const text = await loader.loadAsync(url, onProgress);

        const json = JSON.parse(text);

        const metadata = json.metadata;

        if (metadata === undefined || metadata.type === undefined || metadata.type.toLowerCase() === 'geometry') {

            throw new Error('THREE.ObjectLoader: Can\'t load ' + url);

        }

        return await scope.parseAsync(json);

    }

    /**
     * 还原对象树并绑定骨架与灯光目标。含分包 KTX2 图像时改用异步解析。
     * @param {object} json - 已解析的场景或对象 JSON，含 object 及其引用的资源表。
     * @param {Function} [onLoad] - 接收根对象。无需等待图像时可能在本方法返回前触发。
     * @returns {THREE.Object3D|null} 普通资源返回根对象，此时外部图片可能仍在下载。
     * 含分包 KTX2 图像时立即返回 null，请通过回调获取对象或直接调用 parseAsync。
     */
    parse(json, onLoad) {

        const hasPackageKTX2Images = Array.isArray(json.images) && json.images.some(image => image?.url?.isPackageKTX2Texture === true);
        if (hasPackageKTX2Images) {
            this.parseAsync(json).then(object => {
                if (onLoad !== undefined) onLoad(object);
            }).catch(error => {
                console.error('THREE.ObjectLoader: Can\'t parse package KTX2 texture.', error);
                throw error;
            });

            return null;
        }

        const animations = this.parseAnimations(json.animations);
        const shapes = this.parseShapes(json.shapes);
        const geometries = this.parseGeometries(json.geometries, shapes);

        const images = this.parseImages(json.images, function () {

            if (onLoad !== undefined) onLoad(object);

        });

        const textures = this.parseTextures(json.textures, images);
        const materials = this.parseMaterials(json.materials, textures);

        const object = this.parseObject(json.object, geometries, materials, textures, animations);
        const skeletons = this.parseSkeletons(json.skeletons, object);

        this.bindSkeletons(object, skeletons);
        this.bindLightTargets(object);

        //

        if (onLoad !== undefined) {

            let hasImages = false;

            for (const uuid in images) {

                if (images[uuid].data instanceof HTMLImageElement) {

                    hasImages = true;
                    break;

                }

            }

            if (hasImages === false) onLoad(object);

        }

        return object;

    }

    /**
     * 等待图像和压缩纹理就绪后还原材质与节点，再绑定骨架和灯光目标。
     * @param {object} json - 含 object 及其资源表的场景或对象 JSON。
     * @returns {Promise<THREE.Object3D>} 完成上述绑定的根对象。
     */
    async parseAsync(json) {

        const animations = this.parseAnimations(json.animations);
        const shapes = this.parseShapes(json.shapes);
        const geometries = this.parseGeometries(json.geometries, shapes);

        const images = await this.parseImagesAsync(json.images);

        const textures = this.parseTextures(json.textures, images);
        const materials = this.parseMaterials(json.materials, textures);

        const object = await this.parseObject(json.object, geometries, materials, textures, animations);
        const skeletons = this.parseSkeletons(json.skeletons, object);

        this.bindSkeletons(object, skeletons);
        this.bindLightTargets(object);

        return object;

    }

    /**
     * 还原挤出等几何体引用的二维轮廓。
     * @param {object[]} [json] - 场景的 shapes 数组。
     * @returns {Record<string, THREE.Shape>} 按轮廓 UUID 索引的对象，未提供数据时为空。
     */
    parseShapes(json) {

        const shapes = {};

        if (json !== undefined) {

            for (let i = 0, l = json.length; i < l; i++) {

                const shape = new THREE.Shape().fromJSON(json[i]);

                shapes[shape.uuid] = shape;

            }

        }

        return shapes;

    }

    /**
     * 从节点树收集骨骼并重建骨架。开启 createMissingSkeletonBones 时为尚未加载的骨骼创建同 UUID 的占位节点。
     * @param {object[]} json - 骨架记录数组，未提供时不创建骨架。
     * @param {THREE.Object3D} object - 供遍历查找骨骼的根对象。
     * @returns {Record<string, THREE.Skeleton>} 按骨架 UUID 索引的对象，尚需调用 bindSkeletons 绑定网格。
     */
    parseSkeletons(json, object) {

        const skeletons = {};
        const bones = {};

        // generate bone lookup table

        object.traverse(function (child) {

            if (child.isBone) bones[child.uuid] = child;

        });

        // create skeletons

        if (json !== undefined) {

            for (let i = 0, l = json.length; i < l; i++) {
                if (this.createMissingSkeletonBones === true && Array.isArray(json[i]?.bones)) {
                    json[i].bones.forEach(uuid => {
                        if (bones[uuid] !== undefined) return;

                        const bone = new THREE.Bone();
                        bone.uuid = uuid;
                        // Package 分包解包时 Bone 可能在后续分包才出现，先保留索引和 uuid 让 PackageSkeleton 原位替换
                        bone.userData.__astralPackageSkeletonPlaceholder = true;
                        bones[uuid] = bone;
                    });
                }

                const skeleton = new THREE.Skeleton().fromJSON(json[i], bones);

                skeletons[skeleton.uuid] = skeleton;

            }

        }

        return skeletons;

    }

    /**
     * 解析缓冲几何体，或使用对应 Three.js 几何体的 fromJSON 方法还原参数化几何体。
     * @param {object[]} json - 含类型和 UUID 的几何体记录数组。
     * @param {Record<string, THREE.Shape>} shapes - 由 parseShapes 建立的轮廓索引。
     * @returns {Record<string, THREE.BufferGeometry>} 按 UUID 索引的几何体。
     * @throws 类型不受支持或缺少对应的 fromJSON 方法时无法还原几何体。
     */
    parseGeometries(json, shapes) {

        const geometries = {};

        if (json !== undefined) {

            const bufferGeometryLoader = new THREE.BufferGeometryLoader();

            for (let i = 0, l = json.length; i < l; i++) {

                let geometry;
                const data = json[i];

                switch (data.type) {

                    case 'BufferGeometry':
                    case 'InstancedBufferGeometry':

                        geometry = bufferGeometryLoader.parse(data);
                        break;

                    default:

                        if (data.type in THREE) {

                            geometry = THREE[data.type].fromJSON(data, shapes);

                        } else {

                            console.warn(`THREE.ObjectLoader: Unsupported geometry type "${data.type}"`);

                        }

                }

                geometry.uuid = data.uuid;

                if (data.name !== undefined) geometry.name = data.name;
                if (data.userData !== undefined) geometry.userData = data.userData;

                geometries[data.uuid] = geometry;

            }

        }

        return geometries;

    }

    /**
     * 使用已有纹理创建材质，统一混合设置，同一批记录内重复的 UUID 复用首个材质。
     * @param {object[]} json - 材质记录数组。
     * @param {Record<string, THREE.Texture>} textures - 由 parseTextures 建立的纹理索引。
     * @returns {Record<string, THREE.Material>} 按材质 UUID 索引的对象。
     */
    parseMaterials(json, textures) {

        const cache = {}; // MultiMaterial
        const materials = {};

        if (json !== undefined) {

            const loader = new THREE.MaterialLoader();
            loader.setTextures(textures);

            for (let i = 0, l = json.length; i < l; i++) {

                const data = json[i];

                if (cache[data.uuid] === undefined) {

                    cache[data.uuid] = normalizeMaterialBlending(loader.parse(data));

                }

                materials[data.uuid] = cache[data.uuid];

            }

        }

        return materials;

    }

    /**
     * 将动画记录解析为剪辑，尚未交给混合器创建动作。
     * @param {object[]} [json] - 场景的 animations 记录数组。
     * @returns {Record<string, THREE.AnimationClip>} 按剪辑 UUID 索引的对象。
     */
    parseAnimations(json) {

        const animations = {};

        if (json !== undefined) {

            for (let i = 0; i < json.length; i++) {

                const data = json[i];

                const clip = THREE.AnimationClip.parse(data);

                animations[clip.uuid] = clip;

            }

        }

        return animations;

    }

    /**
     * 启动图像下载或直接还原已有像素数据。立方体贴图按输入顺序保留各面的图像。
     * @param {object[]} json - 图像记录数组，地址可以是相对路径、完整 URL 或像素数据。
     * @param {Function} [onLoad] - 图像管理器完成下载时调用。仅含像素数据时不会启动下载。
     * @returns 以图像 UUID 为键的纹理源索引，外部图片可能仍未加载完成。
     */
    parseImages(json, onLoad) {

        const scope = this;
        const images = {};

        let loader;

        function loadImage(url) {

            scope.manager.itemStart(url);

            return loader.load(url, function () {

                scope.manager.itemEnd(url);

            }, undefined, function () {

                scope.manager.itemError(url);
                scope.manager.itemEnd(url);

            });

        }

        function deserializeImage(image) {

            if (typeof image === 'string') {

                const url = image;

                const path = /^(\/\/)|([a-z]+:(\/\/)?)/i.test(url) ? url : scope.resourcePath + url;

                return loadImage(path);

            } else {

                if (image.data) {
                    return {
                        data: new TYPED_ARRAYS[image.type](image.data),
                        width: image.width,
                        height: image.height
                    };

                } else {

                    return null;

                }

            }

        }

        if (json !== undefined && json.length > 0) {

            const manager = new THREE.LoadingManager(onLoad);

            loader = new THREE.ImageLoader(manager);
            loader.setCrossOrigin(this.crossOrigin);

            for (let i = 0, il = json.length; i < il; i++) {

                const image = json[i];
                const url = image.url;

                if (Array.isArray(url)) {

                    // load array of images e.g CubeTexture

                    const imageArray = [];

                    for (let j = 0, jl = url.length; j < jl; j++) {

                        const currentUrl = url[j];

                        const deserializedImage = deserializeImage(currentUrl);

                        if (deserializedImage !== null) {

                            if (deserializedImage instanceof HTMLImageElement) {

                                imageArray.push(deserializedImage);

                            } else {

                                // special case: handle array of data textures for cube textures

                                imageArray.push(new THREE.DataTexture(deserializedImage.data, deserializedImage.width, deserializedImage.height));

                            }

                        }

                    }

                    images[image.uuid] = new THREE.TextureSource(imageArray);

                } else {

                    // load single image

                    const deserializedImage = deserializeImage(image.url);
                    images[image.uuid] = new THREE.TextureSource(deserializedImage);


                }

            }

        }

        return images;

    }

    /**
     * 依次解析图像。分包 KTX2 数据在渲染器能力检测后转码，并保留原始二进制供再次保存。
     * @param {object[]} [json] - 图像、立方体各面或分包压缩纹理的记录数组。
     * @returns 完成加载的纹理源索引，以图像 UUID 为键。临时 KTX2 加载器在本次解析结束时释放。
     */
    async parseImagesAsync(json) {

        const scope = this;
        const images = {};

        let loader;
        let ktx2Loader;

        /**
         * 创建并初始化 Package KTX2 解包专用 Loader
         * @returns {KTX2Loader} 返回已完成渲染器能力检测的 KTX2Loader
         */
        function getKTX2Loader() {
            if (!ktx2Loader) {
                ktx2Loader = new KTX2Loader();
                ktx2Loader.setTranscoderPath(new URL(import.meta.env.BASE_URL + 'libs/basis', import.meta.url).href + "/");
                useDispatchSignal("rendererDetectKTX2Support", ktx2Loader);
            }

            return ktx2Loader;
        }

        /**
         * 将 Package 内的原始 KTX2 二进制恢复为 CompressedTexture
         * @param image Package 解包阶段构造的 KTX2 图片描述
         * @returns {Promise<THREE.CompressedTexture>} 返回恢复后的压缩纹理
         */
        async function parsePackageKTX2Texture(image) {
            return await new Promise((resolve, reject) => {
                // KTX2Loader 会把入参 buffer 转交 worker，必须传副本，原始 buffer 保留给后续再次保存
                getKTX2Loader().parse(image.data.slice(0), texture => {
                    texture.source.__astralPackageKTX2 = {
                        buffer: image.data,
                        mimeType: image.mimeType || "image/ktx2"
                    };

                    resolve(texture);
                }, reject);
            });
        }

        async function deserializeImage(image) {

            if (typeof image === 'string') {

                const url = image;

                const path = /^(\/\/)|([a-z]+:(\/\/)?)/i.test(url) ? url : scope.resourcePath + url;

                return await loader.loadAsync(path);

            } else {

                if (image.isPackageKTX2Texture === true) {
                    return await parsePackageKTX2Texture(image);
                }

                if (image.data) {

                    return {
                        data: new TYPED_ARRAYS[image.type](image.data),
                        width: image.width,
                        height: image.height
                    };

                } else {

                    return null;

                }

            }

        }

        if (json !== undefined && json.length > 0) {

            loader = new THREE.ImageLoader(this.manager);
            loader.setCrossOrigin(this.crossOrigin);

            try {
                for (let i = 0, il = json.length; i < il; i++) {

                    const image = json[i];
                    const url = image.url;

                    if (Array.isArray(url)) {

                        // load array of images e.g CubeTexture

                        const imageArray = [];

                        for (let j = 0, jl = url.length; j < jl; j++) {

                            const currentUrl = url[j];

                            const deserializedImage = await deserializeImage(currentUrl);

                            if (deserializedImage !== null) {

                                if (deserializedImage instanceof HTMLImageElement) {

                                    imageArray.push(deserializedImage);

                                } else {

                                    // special case: handle array of data textures for cube textures

                                    imageArray.push(new THREE.DataTexture(deserializedImage.data, deserializedImage.width, deserializedImage.height));

                                }

                            }

                        }

                        images[image.uuid] = new THREE.TextureSource(imageArray);

                    } else {

                        // load single image

                        const deserializedImage = await deserializeImage(image.url);
                        const source = deserializedImage?.isCompressedTexture === true
                            ? new THREE.TextureSource(deserializedImage.image)
                            : new THREE.TextureSource(deserializedImage);
                        if (deserializedImage?.isCompressedTexture === true) {
                            // 压缩贴图的 Source.data 必须保持为 image 描述，不能塞入 Texture 实例
                            source.__astralPackageKTX2Texture = deserializedImage;

                            if (deserializedImage.source?.__astralPackageKTX2) {
                                source.__astralPackageKTX2 = deserializedImage.source.__astralPackageKTX2;
                            }
                        }
                        images[image.uuid] = source;

                    }

                }
            } finally {
                if (ktx2Loader) {
                    ktx2Loader.dispose();
                    ktx2Loader = null;
                }
            }

        }

        return images;

    }

    /**
     * 根据图像源创建纹理，写回采样和变换参数，并清除图像源上的临时 KTX2 纹理引用。
     * @param {object[]} json - 引用图像 UUID 的纹理记录数组。
     * @param {object} images - parseImages 或 parseImagesAsync 生成的图像源索引。
     * @returns {Record<string, THREE.Texture>} 按纹理 UUID 索引的对象，可传给 parseMaterials。
     * @throws 缺少记录引用的图像源时读取图像数据会抛出错误。
     */
    parseTextures(json, images) {

        function parseConstant(value, type) {

            if (typeof value === 'number') return value;

            console.warn('THREE.ObjectLoader.parseTexture: Constant should be in numeric form.', value);

            return type[value];

        }

        const textures = {};

        if (json !== undefined) {

            for (let i = 0, l = json.length; i < l; i++) {

                const data = json[i];

                if (data.image === undefined) {

                    console.warn('THREE.ObjectLoader: No "image" specified for', data.uuid);

                }

                if (images[data.image] === undefined) {

                    console.warn('THREE.ObjectLoader: Undefined image', data.image);

                }

                const source = images[data.image];
                const image = source.data;
                const compressedSourceTexture = source.__astralPackageKTX2Texture || (image?.isCompressedTexture === true ? image : null);

                let texture;

                if (Array.isArray(image)) {

                    texture = new THREE.CubeTexture();

                    if (image.length === 6) texture.needsUpdate = true;

                } else if (compressedSourceTexture?.isCompressedTexture === true) {

                    texture = compressedSourceTexture.clone();
                    if (image?.isCompressedTexture === true) {
                        source.data = compressedSourceTexture.image;
                    }

                } else {

                    if (image && image.data) {

                        texture = new THREE.DataTexture();

                    } else {

                        texture = new THREE.Texture();

                    }

                    if (image) texture.needsUpdate = true; // textures can have undefined image data

                }

                texture.source = source;
                if (compressedSourceTexture?.isCompressedTexture === true) texture.needsUpdate = true;

                texture.uuid = data.uuid;

                if (data.name !== undefined) texture.name = data.name;

                if (data.mapping === 306 || data.mapping === 'CubeUVReflectionMapping') {
                    // r187 从原始环境贴图生成立方体 PMREM，旧预滤图集不能直接采样。
                    const width = image?.naturalWidth || image?.width;
                    const height = image?.naturalHeight || image?.height;
                    if (texture.isCubeTexture && image.length === 6) {
                        texture.mapping = THREE.CubeReflectionMapping;
                    } else if (height > 0 && width === height * 2) {
                        texture.mapping = THREE.EquirectangularReflectionMapping;
                    } else {
                        console.warn('缺少可用于重建 PMREM 的原始环境贴图，已跳过旧图集', data.uuid);
                        continue;
                    }
                } else if (data.mapping !== undefined) {
                    texture.mapping = parseConstant(data.mapping, TEXTURE_MAPPING);
                }
                if (data.channel !== undefined) texture.channel = data.channel;

                if (data.offset !== undefined) texture.offset.fromArray(data.offset);
                if (data.repeat !== undefined) texture.repeat.fromArray(data.repeat);
                if (data.center !== undefined) texture.center.fromArray(data.center);
                if (data.rotation !== undefined) texture.rotation = data.rotation;

                if (data.wrap !== undefined) {

                    texture.wrapS = parseConstant(data.wrap[0], TEXTURE_WRAPPING);
                    texture.wrapT = parseConstant(data.wrap[1], TEXTURE_WRAPPING);

                }

                if (data.format !== undefined) texture.format = data.format;
                if (data.internalFormat !== undefined) texture.internalFormat = data.internalFormat;
                if (data.type !== undefined) texture.type = data.type;
                if (data.colorSpace !== undefined) texture.colorSpace = data.colorSpace;

                if (data.minFilter !== undefined) texture.minFilter = parseConstant(data.minFilter, TEXTURE_FILTER);
                if (data.magFilter !== undefined) texture.magFilter = parseConstant(data.magFilter, TEXTURE_FILTER);
                if (data.anisotropy !== undefined) texture.anisotropy = data.anisotropy;

                if (data.flipY !== undefined) texture.flipY = data.flipY;

                if (data.generateMipmaps !== undefined) texture.generateMipmaps = data.generateMipmaps;
                if (data.premultiplyAlpha !== undefined) texture.premultiplyAlpha = data.premultiplyAlpha;
                if (data.unpackAlignment !== undefined) texture.unpackAlignment = data.unpackAlignment;
                if (data.compareFunction !== undefined) texture.compareFunction = data.compareFunction;

                if (data.userData !== undefined) texture.userData = data.userData;

                textures[data.uuid] = texture;

            }

        }

        for (const uuid in images) {
            delete images[uuid].__astralPackageKTX2Texture;
        }

        return textures;

    }

    /**
     * 按节点类型创建实例并递归还原子节点，未知类型使用普通 Object3D。
     * @param {object} data - 单个节点的记录，对应完整文件的 object 字段或其子节点。
     * @param {object} geometries - 节点可引用的几何体 UUID 索引。
     * @param {object} materials - 材质 UUID 索引，支持单材质和材质数组。
     * @param {object} textures - 背景、环境等属性引用的纹理 UUID 索引。
     * @param {object} animations - 节点引用的动画剪辑 UUID 索引。
     * @returns {THREE.Object3D} 还原后的节点，骨架和灯光目标需在整棵树建立后绑定。
     */
    parseObject(data, geometries, materials, textures, animations) {
        let object;

        function getGeometry(name) {
            if (geometries[name] === undefined) {
                console.warn('THREE.ObjectLoader: Undefined geometry', name);
            }

            return geometries[name];
        }

        function getMaterial(name) {
            if (name === undefined) return undefined;

            if (Array.isArray(name)) {
                const array = [];

                for (let i = 0, l = name.length; i < l; i++) {
                    const uuid = name[i];

                    if (materials[uuid] === undefined) {
                        console.warn('THREE.ObjectLoader: Undefined material', uuid);
                    }

                    array.push(materials[uuid]);
                }

                return array;
            }

            if (materials[name] === undefined) {
                console.warn('THREE.ObjectLoader: Undefined material', name);
            }

            return materials[name];
        }

        function getTexture(uuid) {
            if (textures[uuid] === undefined) {
                console.warn('THREE.ObjectLoader: Undefined texture', uuid);
            }

            return textures[uuid];
        }

        let geometry, material;

        switch (data.type) {
            case 'Scene':

                object = new THREE.Scene();

                if (data.background !== undefined) {

                    if (Number.isInteger(data.background)) {

                        object.background = new THREE.Color(data.background);

                    } else {

                        object.background = getTexture(data.background) ?? null;

                    }

                }

                if (data.environment !== undefined) {

                    object.environment = getTexture(data.environment) ?? null;

                }

                if (data.fog !== undefined) {

                    if (data.fog.type === 'Fog') {

                        object.fog = new THREE.Fog(data.fog.color, data.fog.near, data.fog.far);

                    } else if (data.fog.type === 'FogExp2') {

                        object.fog = new THREE.FogExp2(data.fog.color, data.fog.density);

                    }

                    if (data.fog.name !== '') {

                        object.fog.name = data.fog.name;

                    }

                }

                if (data.backgroundBlurriness !== undefined) object.backgroundBlurriness = data.backgroundBlurriness;
                if (data.backgroundIntensity !== undefined) object.backgroundIntensity = data.backgroundIntensity;
                if (data.backgroundRotation !== undefined) object.backgroundRotation.fromArray(data.backgroundRotation);

                if (data.environmentIntensity !== undefined) object.environmentIntensity = data.environmentIntensity;
                if (data.environmentRotation !== undefined) object.environmentRotation.fromArray(data.environmentRotation);

                break;

            case 'PerspectiveCamera':

                object = new THREE.PerspectiveCamera(data.fov, data.aspect, data.near, data.far);

                if (data.focus !== undefined) object.focus = data.focus;
                if (data.zoom !== undefined) object.zoom = data.zoom;
                if (data.filmGauge !== undefined) object.filmGauge = data.filmGauge;
                if (data.filmOffset !== undefined) object.filmOffset = data.filmOffset;
                if (data.view !== undefined) object.view = Object.assign({}, data.view);

                break;

            case 'OrthographicCamera':

                object = new THREE.OrthographicCamera(data.left, data.right, data.top, data.bottom, data.near, data.far);

                if (data.zoom !== undefined) object.zoom = data.zoom;
                if (data.view !== undefined) object.view = Object.assign({}, data.view);

                break;

            case 'AmbientLight':

                object = new THREE.AmbientLight(data.color, data.intensity);

                break;

            case 'DirectionalLight':

                object = new THREE.DirectionalLight(data.color, data.intensity);
                object.target = data.target || '';

                break;

            case 'PointLight':

                object = new THREE.PointLight(data.color, data.intensity, data.distance, data.decay);

                break;

            case 'RectAreaLight':

                object = new THREE.RectAreaLight(data.color, data.intensity, data.width, data.height);

                break;

            case 'SpotLight':

                object = new THREE.SpotLight(data.color, data.intensity, data.distance, data.angle, data.penumbra, data.decay);
                object.target = data.target || '';

                break;

            case 'HemisphereLight':

                object = new THREE.HemisphereLight(data.color, data.groundColor, data.intensity);

                break;

            case 'LightProbe':

                object = new THREE.LightProbe().fromJSON(data);

                break;

            case 'SkinnedMesh':

                geometry = getGeometry(data.geometry);
                material = getMaterial(data.material);

                object = new THREE.SkinnedMesh(geometry, material);

                if (data.bindMode !== undefined) object.bindMode = data.bindMode;
                if (data.bindMatrix !== undefined) object.bindMatrix.fromArray(data.bindMatrix);
                if (data.skeleton !== undefined) object.skeleton = data.skeleton;

                break;

            case 'Mesh':

                geometry = getGeometry(data.geometry);
                material = getMaterial(data.material);

                object = new THREE.Mesh(geometry, material);

                break;

            case 'InstancedMesh':

                geometry = getGeometry(data.geometry);
                material = getMaterial(data.material);
                const count = data.count;
                const instanceMatrix = data.instanceMatrix;
                const instanceColor = data.instanceColor;

                object = new THREE.InstancedMesh(geometry, material, count);
                object.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(instanceMatrix.array), 16);
                if (instanceColor !== undefined) object.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(instanceColor.array), instanceColor.itemSize);

                break;

            case 'BatchedMesh':

                geometry = getGeometry(data.geometry);
                material = getMaterial(data.material);

                object = new THREE.BatchedMesh(data.maxInstanceCount, data.maxVertexCount, data.maxIndexCount, material);
                object.geometry = geometry;
                object.perObjectFrustumCulled = data.perObjectFrustumCulled;
                object.sortObjects = data.sortObjects;

                object._drawRanges = data.drawRanges;
                object._reservedRanges = data.reservedRanges;

                object._visibility = data.visibility;
                object._active = data.active;
                object._bounds = data.bounds.map(bound => {

                    const box = new THREE.Box3();
                    box.min.fromArray(bound.boxMin);
                    box.max.fromArray(bound.boxMax);

                    const sphere = new THREE.Sphere();
                    sphere.radius = bound.sphereRadius;
                    sphere.center.fromArray(bound.sphereCenter);

                    return {
                        boxInitialized: bound.boxInitialized,
                        box: box,

                        sphereInitialized: bound.sphereInitialized,
                        sphere: sphere
                    };

                });

                object._maxInstanceCount = data.maxInstanceCount;
                object._maxVertexCount = data.maxVertexCount;
                object._maxIndexCount = data.maxIndexCount;

                object._geometryInitialized = data.geometryInitialized;
                object._geometryCount = data.geometryCount;

                object._matricesTexture = getTexture(data.matricesTexture.uuid);
                if (data.colorsTexture !== undefined) object._colorsTexture = getTexture(data.colorsTexture.uuid);

                break;

            case 'LOD':

                object = new THREE.LOD();

                break;

            case 'Line':

                object = new THREE.Line(getGeometry(data.geometry), getMaterial(data.material));

                break;

            case 'LineLoop':

                object = new THREE.LineLoop(getGeometry(data.geometry), getMaterial(data.material));

                break;

            case 'LineSegments':

                object = new THREE.LineSegments(getGeometry(data.geometry), getMaterial(data.material));

                break;

            case 'PointCloud':
            case 'Points':

                object = new THREE.Points(getGeometry(data.geometry), getMaterial(data.material));

                break;

            case 'Sprite':

                object = new THREE.Sprite(getMaterial(data.material));

                break;

            case 'Group':

                object = new THREE.Group();

                break;

            case 'Bone':

                object = new THREE.Bone();

                break;

            // 粒子对象
            case 'Particle':
                object = ParticleEmitter.fromJSON(data);
                break;

            // 广告牌
            case 'Billboard':
                object = Billboard.fromJSON({
                    material: getMaterial(data.material),
                    options: data.options
                });
                break;

            // HtmlPanel
            case 'HtmlPanel':
                object = HtmlPanel.fromJSON(data);
                break;

            // HtmlSprite
            case 'HtmlSprite':
                object = HtmlSprite.fromJSON(data);
                break;

            default:
                object = new THREE.Object3D();

        }

        this.copyAttrByData(object, data,geometries, materials, textures, animations);

        return object;
    }

    /**
     * 原地恢复节点标识、变换和渲染属性，并追加子节点、动画与 LOD 层级。矩阵优先于独立变换分量。
     * @param {THREE.Object3D} object - 已按类型创建的目标节点，现有子节点和动画不会清空。
     * @param {object} data - 保存节点属性及子节点的记录。
     * @param {object} [geometries] - 供子节点查找几何体的 UUID 索引。
     * @param {object} [materials] - 供子节点查找材质的 UUID 索引。
     * @param {object} [textures] - 供子节点查找纹理的 UUID 索引。
     * @param {object} [animations] - 供当前节点和子节点查找动画剪辑的 UUID 索引。
     */
    copyAttrByData(object, data,geometries = {}, materials = {}, textures = {}, animations = {}) {
        object.uuid = data.uuid;

        if (data.name !== undefined) object.name = data.name;

        if (data.matrix !== undefined) {

            object.matrix.fromArray(data.matrix);

            if (data.matrixAutoUpdate !== undefined) object.matrixAutoUpdate = data.matrixAutoUpdate;
            if (object.matrixAutoUpdate) object.matrix.decompose(object.position, object.quaternion, object.scale);
            object.matrixWorldNeedsUpdate = true;

        } else {

            if (data.position !== undefined) object.position.fromArray(data.position);
            if (data.rotation !== undefined) object.rotation.fromArray(data.rotation);
            if (data.quaternion !== undefined) object.quaternion.fromArray(data.quaternion);
            if (data.scale !== undefined) object.scale.fromArray(data.scale);

        }

        if (data.up !== undefined) object.up.fromArray(data.up);

        if (data.castShadow !== undefined) object.castShadow = data.castShadow;
        if (data.receiveShadow !== undefined) object.receiveShadow = data.receiveShadow;

        if (data.shadow) {

            if (data.shadow.intensity !== undefined) object.shadow.intensity = data.shadow.intensity;
            if (data.shadow.bias !== undefined) object.shadow.bias = data.shadow.bias;
            if (data.shadow.normalBias !== undefined) object.shadow.normalBias = data.shadow.normalBias;
            if (data.shadow.radius !== undefined) object.shadow.radius = data.shadow.radius;
            if (data.shadow.mapSize !== undefined) object.shadow.mapSize.fromArray(data.shadow.mapSize);
            if (data.shadow.camera !== undefined) object.shadow.camera = this.parseObject(data.shadow.camera);

        }

        if (data.visible !== undefined) object.visible = data.visible;
        if (data.frustumCulled !== undefined) object.frustumCulled = data.frustumCulled;
        if (data.renderOrder !== undefined) object.renderOrder = data.renderOrder;
        if (data.userData !== undefined) object.userData = data.userData;
        if (data.layers !== undefined) object.layers.mask = data.layers;

        if (data.children !== undefined) {
            const children = data.children;

            for (let i = 0; i < children.length; i++) {
                object.add(this.parseObject(children[i], geometries, materials, textures, animations));
            }
        }

        if (data.animations !== undefined) {

            const objectAnimations = data.animations;

            for (let i = 0; i < objectAnimations.length; i++) {

                const uuid = objectAnimations[i];

                object.animations.push(animations[uuid]);

            }

        }

        if (data.type === 'LOD') {

            if (data.autoUpdate !== undefined) object.autoUpdate = data.autoUpdate;

            const levels = data.levels;

            for (let l = 0; l < levels.length; l++) {

                const level = levels[l];
                const child = object.getObjectByProperty('uuid', level.object);

                if (child !== undefined) {

                    object.addLevel(child, level.distance, level.hysteresis);

                }

            }

        }
    }

    /**
     * 遍历蒙皮网格，按节点记录的骨架 UUID 和绑定矩阵恢复绑定。缺少对应骨架时仅输出警告。
     * @param {THREE.Object3D} object - 包含待绑定网格的对象树根节点。
     * @param {Record<string, THREE.Skeleton>} skeletons - 由 parseSkeletons 建立的骨架索引。
     */
    bindSkeletons(object, skeletons) {

        if (Object.keys(skeletons).length === 0) return;

        object.traverse(function (child) {

            if (child.isSkinnedMesh === true && child.skeleton !== undefined) {

                const skeleton = skeletons[child.skeleton];

                if (skeleton === undefined) {

                    console.warn('THREE.ObjectLoader: No skeleton found with UUID:', child.skeleton);

                } else {

                    child.bind(skeleton, child.bindMatrix);

                }

            }

        });

    }

    /**
     * 将平行光和聚光灯的目标 UUID 替换为树中对应的对象，未找到时使用新的空节点。
     * @param {THREE.Object3D} object - 同时包含灯光和目标节点的根对象。
     */
    bindLightTargets(object) {

        object.traverse(function (child) {

            if (child.isDirectionalLight || child.isSpotLight) {

                const uuid = child.target;

                const target = object.getObjectByProperty('uuid', uuid);

                if (target !== undefined) {

                    child.target = target;

                } else {

                    child.target = new THREE.Object3D();

                }

            }

        });
    }
}

export {ObjectLoader};
