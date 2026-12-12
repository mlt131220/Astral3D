import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { TGALoader } from 'three/examples/jsm/loaders/TGALoader.js';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { MTLLoader } from "three/examples/jsm/loaders/MTLLoader.js";
import { unzipSync, strFromU8 } from 'three/examples/jsm/libs/fflate.module.js';
import type { IFCLoader } from "web-ifc-three/IFCLoader";
import { AddObjectCommand } from '../commands/AddObjectCommand';
import { SetSceneCommand } from '../commands/Commands';
import {useDispatchSignal} from "@/hooks";
import { ObjectLoader } from './ObjectLoader';
import App from "@/core/app/App";
import MaterialCreator = MTLLoader.MaterialCreator;

const LoaderUtils = {
	createFilesMap: function (files: FileList | File[]) {
		const map = {};

		for ( let i = 0; i < files.length; i ++ ) {
			const file = files[ i ];
			map[ file.name ] = file;
		}

		return map;
	},
	getFilesFromItemList: function ( items: DataTransferItem[], onDone: (files: File[], filesMap) => void ) {
		// TOFIX: setURLModifier() breaks when the file being loaded is not in root
		let itemsCount = 0;
		let itemsTotal = 0;

		const files: File[] = [];
		const filesMap = {};

		function onEntryHandled() {

			itemsCount ++;

			if ( itemsCount === itemsTotal ) {

				onDone( files, filesMap );

			}

		}

		function handleEntry( entry ) {

			if ( entry.isDirectory ) {

				const reader = entry.createReader();
				reader.readEntries( function ( entries ) {

					for ( let i = 0; i < entries.length; i ++ ) {

						handleEntry( entries[ i ] );

					}

					onEntryHandled();

				} );

			} else if ( entry.isFile ) {

				entry.file( function ( file ) {

					files.push( file );

					filesMap[ entry.fullPath.slice( 1 ) ] = file;
					onEntryHandled();

				} );

			}

			itemsTotal ++;

		}

		for ( let i = 0; i < items.length; i ++ ) {

			const item = items[ i ];

			if ( item.kind === 'file' ) {

				handleEntry( item.webkitGetAsEntry() );

			}

		}

	}

};

/** 负责模型、场景和纹理导入，按需创建并缓存各格式的加载器。同一实例的 IFC 解析请求依次执行。 */
class Loader {
	protected texturePath:string = '';
	protected _objectLoader:ObjectLoader | null = null;
	protected _dracoLoader:DRACOLoader | null = null;
	protected _ktx2Loader:KTX2Loader | null = null;
    public _ifcLoader: IFCLoader | null = null;
    private ifcQueue = Promise.resolve();
    protected hdrLoader: HDRLoader | null = null;
    protected tgaLoader:TGALoader | null = null;
    protected _exrLoader:EXRLoader | null = null;
    protected textureLoader:THREE.TextureLoader | null = null;

	/** 创建资源加载器，首次访问各格式的加载器时再初始化对应实例。 */
	constructor(){}

    /**
     * 获取用于反序列化场景和对象的 SDK 加载器。
     * @returns 已设置或首次读取时创建的对象加载器。
     */
    get objectLoader():ObjectLoader{
        if(!this._objectLoader){
            this._objectLoader = new ObjectLoader();
        }

        return this._objectLoader;
    }

    /**
     * 替换后续对象反序列化使用的加载器。
     * @param value - 要复用的对象加载器，传 `null` 后下次读取时重新创建。
     */
    set objectLoader(value:ObjectLoader | null){
        this._objectLoader = value;
    }

    /**
     * 获取 Draco 几何解码器。首次创建时将解码资源目录设为应用基础路径下的 `libs/draco/gltf/`。
     * @returns 缓存的 Draco 加载器，供 glTF 等格式复用。
     */
    get dracoLoader():DRACOLoader{
        if(!this._dracoLoader){
            this._dracoLoader = new DRACOLoader();
            this._dracoLoader.setDecoderPath(new URL(import.meta.env.BASE_URL + 'libs/draco/gltf', import.meta.url).href + "/");
        }

        return this._dracoLoader;
    }

    /**
     * 替换 Draco 加载器引用，不释放旧实例。
     * @param value - 已配置的加载器，传 `null` 清空缓存。
     */
    set dracoLoader(value:DRACOLoader | null) {
        this._dracoLoader = value;
    }

    /**
     * 获取 KTX2 纹理加载器。首次创建时设置 `libs/basis/` 转码目录并派发 `rendererDetectKTX2Support` 信号。
     * @returns 供 glTF 压缩纹理转码复用的加载器。
     */
    get ktx2Loader():KTX2Loader{
        if(!this._ktx2Loader){
            this._ktx2Loader = new KTX2Loader();
            this._ktx2Loader.setTranscoderPath(new URL(import.meta.env.BASE_URL + 'libs/basis', import.meta.url).href + "/");
            useDispatchSignal("rendererDetectKTX2Support",this._ktx2Loader);
        }

        return this._ktx2Loader;
    }

    /**
     * 替换 KTX2 加载器引用，不释放旧实例，也不为传入实例执行格式检测。
     * @param value - 已配置的加载器，传 `null` 后下次读取时重新创建并请求检测。
     */
    set ktx2Loader(value:KTX2Loader | null) {
        this._ktx2Loader = value;
    }

    /**
     * 获取加载 OpenEXR 纹理所用的实例。
     * @returns 已设置或首次读取时创建的 EXR 加载器。
     */
    get exrLoader():EXRLoader{
        if(!this._exrLoader){
            this._exrLoader = new EXRLoader();
        }

        return this._exrLoader;
    }

    /**
     * 指定后续 EXR 纹理请求使用的加载器。
     * @param value - 要复用的 EXR 加载器，传 `null` 清空缓存。
     */
    set exrLoader(value:EXRLoader | null) {
        this._exrLoader = value;
    }

    private parseIFC(buffer: ArrayBuffer) {
        // 单个 Worker 的解析器复用当前模型和临时几何，按顺序执行导入。
        const result = this.ifcQueue.then(async () => {
            if (!this._ifcLoader?.ifcManager.state?.worker.active) {
                const { IFCLoader } = await import("web-ifc-three/IFCLoader");
                const loader = new IFCLoader();
                const assetsUrl = new URL(import.meta.env.BASE_URL + "libs/web-ifc", import.meta.url);
                const manager = loader.ifcManager;
                await manager.useWebWorkers(true, assetsUrl.href + "/IFCWorker.js");
                // web-ifc 以 Worker 所在目录为前缀查找 WASM。
                await manager.setWasmPath("./");
                await manager.applyWebIfcConfig({ USE_FAST_BOOLS: true });
                this._ifcLoader = loader;
            }

            return this._ifcLoader.parse(buffer);
        });

        this.ifcQueue = result.then(() => undefined, () => undefined);
        return result;
    }

	/**
	 * 递归收集拖入的文件和目录，按相对路径建立资源映射后异步导入。批量加载拒绝时写入应用日志。
	 * @param items - 拖放事件中的数据项列表，仅处理支持 `webkitGetAsEntry` 的文件项。
	 */
	loadItemList(items) {
		LoaderUtils.getFilesFromItemList( items, ( files, filesMap )=>{
			this.loadFiles(files, filesMap).catch(error => App.log.error("模型导入失败：" + String(error)));
		} );
	}

	/**
	 * 使用同一资源管理器并行导入文件，各模型完成时分别加入场景。存在 MTL 时先预加载首份材质库。
	 * 当前 MTL 分支不会结束单文件加载，包含 MTL 的批次可能一直等待。
	 * @param files - 逐项传给 `loadFile` 的文件列表。
	 * @param filesMap - 将资源相对路径映射到本地文件的对象，传空值时按文件名构建。
	 * @returns 全部完成时按输入顺序给出对象数组的 Promise。列表为空或任一加载被拒绝时拒绝，不回滚已导入对象。
	 */
	loadFiles(files, filesMap): Promise<THREE.Object3D[]> {
        return new Promise((resolve, reject) => {
            const promises: Promise<THREE.Object3D>[] = [];

            if (files.length > 0) {
                filesMap = filesMap || LoaderUtils.createFilesMap(files);
                const manager = new THREE.LoadingManager();
                manager.setURLModifier(function (url) {
                    url = url.replace(/^(\.?\/)/, ''); // remove './'
                    const file = filesMap[url];
                    if (file) {
                        return URL.createObjectURL(file);
                    }
                    return url;
                });
                manager.addHandler(/\.tga$/i, new TGALoader());
                manager.addHandler(/\.mtl$/i, new MTLLoader());

                /** 2023/02/03 二三：判断是否存在mtl文件，存在则提前解析 **/
                // @ts-ignore
                const mtlIndex = Object.values(files).findIndex((item: File) => item.name?.split('.').pop().toLowerCase() === "mtl");
                let mtlMaterials: MaterialCreator | null = null;
                if (mtlIndex !== -1) {
                    const mtlLoader = new MTLLoader();
                    const reader = new FileReader();
                    reader.addEventListener('load', (event) => {
                        const contents = event.target?.result as string;
                        const materials = mtlLoader.parse(contents, "");
                        materials.preload();
                        mtlMaterials = materials;
                        for (let i = 0; i < files.length; i++) {
                            promises.push(this.loadFile(files[i], manager, mtlMaterials));
                        }
                        Promise.all(promises).then((models) => {
                            resolve(models);
                        }).catch(error => {
                            reject(error);
                        });
                    }, false);
                    reader.readAsText(files[mtlIndex]);
                } else {
                    for (let i = 0; i < files.length; i++) {
                        promises.push(this.loadFile(files[i], manager));
                    }
                    Promise.all(promises).then((models) => {
                        resolve(models);
                    }).catch(error => {
                        reject(error);
                    });
                }
            }else{
                reject("No files to load.");
            }
        })
	}

	/**
	 * 根据文件名扩展名异步读取并解析单个资源。IFC 按请求顺序解析，glTF 的动画附加到返回的场景上。
	 * 旧版 JS 或 JSON 文件包含 `postMessage` 时会作为 Worker 脚本运行，仅应加载可信文件。
	 * @param file - 具有文件名和扩展名的本地文件。
	 * @param manager - 用于解析关联资源的加载管理器，默认新建。
	 * @param mtlMaterials - 供 OBJ 解析使用的预加载材质库，默认为 `null`。
	 * @param addToScene - 默认通过命令添加对象或设置场景。传 `false` 跳过命令，应用级 JSON 仍会恢复主场景。
	 * @returns 成功时解析为模型或场景的 Promise。读取失败或格式不支持时拒绝，单独传入 MTL 或 JSON 语法错误时保持等待。
	 */
	loadFile(file, manager:THREE.LoadingManager = new THREE.LoadingManager(),mtlMaterials:MaterialCreator | null = null,addToScene = true):Promise<THREE.Object3D> {
        return new Promise((resolve, reject) => {
            const filename = file.name;
            const extension = filename.split('.').pop().toLowerCase();

            const reader = new FileReader();
            reader.addEventListener('error', () => reject(reader.error), { once: true });
            const onLoad = (load: (event: ProgressEvent<FileReader>) => Promise<void>) => {
                reader.addEventListener('load', (event) => load(event).catch(reject), { once: true });
            };
            // reader.addEventListener( 'progress', function ( event ) {
            // 	const size = '(' + Math.floor( event.total / 1000 ).format() + ' KB)';
            // 	const progress = Math.floor( ( event.loaded / event.total ) * 100 ) + '%';
            // 	console.log( 'Loading', filename, size, progress );
            // } );

            switch (extension) {
                case '3dm':
                    reader.addEventListener('load', async function (event) {
                        const contents = event.target?.result;

                        const { Rhino3dmLoader } = await import('three/examples/jsm/loaders/3DMLoader.js');

                        const loader = new Rhino3dmLoader();
                        loader.setLibraryPath('../examples/jsm/libs/rhino3dm/');
                        loader.parse(contents as ArrayBufferLike, function (object) {
                            addToScene && App.execute(new AddObjectCommand(object));

                            resolve(object);
                        });
                    }, false);
                    reader.readAsArrayBuffer(file);
                    break;
                case '3ds':
                    reader.addEventListener('load', async function (event) {
                        const { TDSLoader } = await import('three/examples/jsm/loaders/TDSLoader.js');

                        const loader = new TDSLoader();
                        //@ts-ignore
                        const object = loader.parse(event.target.result);

                        addToScene && App.execute(new AddObjectCommand(object));

                        resolve(object);
                    }, false);
                    reader.readAsArrayBuffer(file);
                    break;
                case '3mf':
                    reader.addEventListener('load', async function (event) {
                        const { ThreeMFLoader } = await import('three/examples/jsm/loaders/3MFLoader.js');
                        const loader = new ThreeMFLoader();
                        const object = loader.parse(event.target?.result as ArrayBuffer);

                        addToScene && App.execute(new AddObjectCommand(object));

                        resolve(object);
                    }, false);
                    reader.readAsArrayBuffer(file);
                    break;
                case 'amf':
                    reader.addEventListener('load', async function (event) {
                        const { AMFLoader } = await import('three/examples/jsm/loaders/AMFLoader.js');

                        const loader = new AMFLoader();
                        const amfobject = loader.parse(event.target?.result as ArrayBuffer);

                        addToScene && App.execute(new AddObjectCommand(amfobject));

                        resolve(amfobject);
                    }, false);
                    reader.readAsArrayBuffer(file);

                    break;
                case 'dae':
                    onLoad(async (event) => {
                        const contents = event.target?.result as string;

                        const { ColladaLoader } = await import('three/examples/jsm/loaders/ColladaLoader.js');

                        const loader = new ColladaLoader(manager);
                        const collada = loader.parse(contents, '');
                        if (!collada) throw new Error('无法解析 Collada 模型：' + filename);

                        collada.scene.name = filename;

                        addToScene && App.execute(new AddObjectCommand(collada.scene));

                        resolve(collada.scene);
                    });
                    reader.readAsText(file);

                    break;
                case 'drc':
                    reader.addEventListener('load', async (event) => {
                        const contents = event.target?.result as ArrayBuffer;

                        // this.dracoLoader.setDecoderPath(new URL(import.meta.env.BASE_URL + 'libs/draco/', import.meta.url).href);
                        this.dracoLoader.parse(contents, (geometry) => {
                            let object;
                            if (geometry.index !== null) {
                                const material = new THREE.MeshStandardMaterial();

                                object = new THREE.Mesh(geometry, material);
                                object.name = filename;
                            } else {
                                const material = new THREE.PointsMaterial({ size: 0.01 });
                                material.vertexColors = geometry.hasAttribute('color');

                                object = new THREE.Points(geometry, material);
                                object.name = filename;
                            }

                            this.dracoLoader.dispose();
                            this.dracoLoader = null;

                            addToScene && App.execute(new AddObjectCommand(object));

                            resolve(object);
                        });
                    }, false);
                    reader.readAsArrayBuffer(file);

                    break;
                case 'fbx':
                    reader.addEventListener('load', async function (event) {
                        const contents = event.target?.result;

                        const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');

                        const loader = new FBXLoader(manager);
                        //@ts-ignore
                        const object = loader.parse(contents as ArrayBuffer);

                        addToScene && App.execute(new AddObjectCommand(object));

                        resolve(object);
                    }, false);
                    reader.readAsArrayBuffer(file);
                    break;
                case 'glb':
                    reader.addEventListener('load', async (event) => {
                        const contents = event.target?.result as ArrayBuffer;

                        const loader = await this.createGLTFLoader(manager);
                        loader.parse(contents, '', (result) => {
                            const scene = result.scene;
                            scene.name = filename;

                            scene.animations.push(...result.animations);
                            addToScene && App.execute(new AddObjectCommand(scene));

                            this.disposeGLTFLoaderEffects(loader);

                            resolve(scene);
                        });
                    }, false);
                    reader.readAsArrayBuffer(file);

                    break;
                case 'gltf':
                    reader.addEventListener('load', async (event) => {
                        const contents = event.target?.result as ArrayBuffer;
                        const loader = await this.createGLTFLoader(manager);

                        loader.parse(contents, '', (result) => {
                            const scene = result.scene;
                            scene.name = filename;

                            scene.animations.push(...result.animations);
                            addToScene && App.execute(new AddObjectCommand(scene));

                            this.disposeGLTFLoaderEffects(loader);

                            resolve(scene);
                        });
                    }, false);
                    reader.readAsArrayBuffer(file);

                    break;
                case 'js':
                case 'json':
                    reader.addEventListener('load', (event) => {
                        const contents: string = event.target?.result as string;

                        // 2.0
                        if (contents.indexOf('postMessage') !== - 1) {
                            const blob = new Blob([contents], { type: 'text/javascript' });
                            const url = URL.createObjectURL(blob);

                            const worker = new Worker(url);

                            worker.onmessage = (event) => {
                                event.data.metadata = { version: 2 };
                                this.handleJSON(event.data,addToScene).then(object => resolve(object as THREE.Object3D)).catch(error => reject(error));
                            };

                            worker.postMessage(Date.now());
                            return;
                        }

                        // >= 3.0

                        let data;
                        try {
                            data = JSON.parse(contents);
                        } catch (error) {
                            App.log.error(error as string);
                            return;
                        }
                        this.handleJSON(data,addToScene).then(object => resolve(object as THREE.Object3D)).catch(error => reject(error));
                    }, false);
                    reader.readAsText(file);

                    break;
                case 'ifc':
                    onLoad(async (event) => {
                        const model = await this.parseIFC(event.target?.result as ArrayBuffer);
                        model.name = filename;
                        Object.assign(model, { isIFC: true });
                        addToScene && App.execute(new AddObjectCommand(model));

                        resolve(model);
                    });
                    reader.readAsArrayBuffer(file);

                    break;
                case 'kmz':
                    reader.addEventListener('load', async function (event) {
                        const { KMZLoader } = await import('three/examples/jsm/loaders/KMZLoader.js');

                        const loader = new KMZLoader();
                        const collada = loader.parse(event.target?.result as ArrayBuffer);
                        collada.scene.name = filename;
                        addToScene && App.execute(new AddObjectCommand(collada.scene));

                        resolve(collada.scene);
                    }, false);
                    reader.readAsArrayBuffer(file);
                    break;
                case 'ldr':
                case 'mpd':
                    onLoad(async (event) => {
                        const { LDrawLoader } = await import('three/examples/jsm/loaders/LDrawLoader.js');
                        const { LDrawConditionalLineMaterial } = await import('three/examples/jsm/materials/LDrawConditionalLineMaterial.js');

                        const loader = new LDrawLoader();
                        loader.setConditionalLineMaterial(LDrawConditionalLineMaterial);
                        loader.setPartsLibraryPath('three/examples/models/ldraw/officialLibrary/');
                        loader.parse(event.target?.result as string, (group) => {
                            group.name = filename;
                            // 将 LDraw 坐标系绕 X 轴旋转 180 度。
                            group.rotation.x = Math.PI;

                            addToScene && App.execute(new AddObjectCommand(group));

                            resolve(group);
                        }, reject);
                    });
                    reader.readAsText(file);
                    break;
                case 'md2':
                    reader.addEventListener('load', async function (event) {
                        const contents = event.target?.result as ArrayBuffer;

                        const { MD2Loader } = await import('three/examples/jsm/loaders/MD2Loader.js');

                        const geometry = new MD2Loader().parse(contents);
                        const material = new THREE.MeshStandardMaterial();

                        const mesh = new THREE.Mesh(geometry, material);
                        //@ts-ignore
                        mesh.mixer = new THREE.AnimationMixer(mesh);
                        mesh.name = filename;
                        //@ts-ignore
                        mesh.animations.push(...geometry.animations);
                        addToScene && App.execute(new AddObjectCommand(mesh));

                        resolve(mesh);
                    }, false);
                    reader.readAsArrayBuffer(file);

                    break;
                case 'obj':
                    reader.addEventListener('load', async function (event) {
                        const contents = event.target?.result as string;

                        const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js');
                        const objLoader = new OBJLoader();

                        /** 2023/02/03 二三：判断是否存在已解析的mtl文件 **/
                        if (mtlMaterials !== null) {
                            objLoader.setMaterials(mtlMaterials);
                        }

                        const object = objLoader.parse(contents);
                        object.name = filename;

                        addToScene && App.execute(new AddObjectCommand(object));

                        resolve(object);
                    }, false);
                    reader.readAsText(file);

                    break;
                case 'mtl':
                    //mtl文件已经提前预加载
                    break;
                case 'pcd':
                    reader.addEventListener('load', async function (event) {
                        const contents = event.target?.result as ArrayBuffer;

                        const { PCDLoader } = await import('three/examples/jsm/loaders/PCDLoader.js');

                        const points = new PCDLoader().parse(contents);
                        points.name = filename;

                        addToScene && App.execute(new AddObjectCommand(points));

                        resolve(points);
                    }, false);
                    reader.readAsArrayBuffer(file);

                    break;
                case 'ply':
                    onLoad(async (event) => {
                        const contents = event.target?.result as ArrayBuffer;
                        const { PLYLoader } = await import('three/examples/jsm/loaders/PLYLoader.js');

                        const geometry = new PLYLoader().parse(contents);
                        // 保持 PLY 顶点属性为单精度浮点，供 WebGL 和光追几何合并共用。
                        for (const [name, attribute] of Object.entries(geometry.attributes)) {
                            if (!(attribute.array instanceof Float32Array)) {
                                geometry.setAttribute(name, new THREE.Float32BufferAttribute(attribute.array, attribute.itemSize));
                            }
                        }
                        let object;

                        if (geometry.index !== null) {
                            const material = new THREE.MeshStandardMaterial();

                            object = new THREE.Mesh(geometry, material);
                            object.name = filename;
                        } else {
                            const material = new THREE.PointsMaterial({ size: 0.01 });
                            material.vertexColors = geometry.hasAttribute('color');

                            object = new THREE.Points(geometry, material);
                            object.name = filename;
                        }

                        addToScene && App.execute(new AddObjectCommand(object));

                        resolve(object);
                    });
                    reader.readAsArrayBuffer(file);
                    break;
                case 'stl':
                    reader.addEventListener('load', async function (event) {
                        const contents = event.target?.result as ArrayBuffer;

                        const { STLLoader } = await import('three/examples/jsm/loaders/STLLoader.js');

                        const geometry = new STLLoader().parse(contents);
                        const material = new THREE.MeshStandardMaterial();

                        const mesh = new THREE.Mesh(geometry, material);
                        mesh.name = filename;

                        addToScene && App.execute(new AddObjectCommand(mesh));

                        resolve(mesh);
                    }, false);

                    if (reader.readAsBinaryString !== undefined) {
                        reader.readAsBinaryString(file);
                    } else {
                        reader.readAsArrayBuffer(file);
                    }

                    break;
                case 'svg':
                    onLoad(async (event) => {
                        const contents = event.target?.result as string;
                        const { SVGLoader } = await import('three/examples/jsm/loaders/SVGLoader.js');

                        const loader = new SVGLoader();
                        const paths = loader.parse(contents).paths;

                        const group = new THREE.Group();
                        group.scale.multiplyScalar(0.1);
                        group.scale.y *= - 1;

                        for (let i = 0; i < paths.length; i++) {
                            const path = paths[i];

                            const material = new THREE.MeshBasicMaterial({
                                color: path.color,
                                depthWrite: false
                            });

                            const shapes = path.toShapes();

                            for (let j = 0; j < shapes.length; j++) {
                                const shape = shapes[j];

                                const geometry = new THREE.ShapeGeometry(shape);
                                const mesh = new THREE.Mesh(geometry, material);

                                group.add(mesh);
                            }
                        }

                        addToScene && App.execute(new AddObjectCommand(group));

                        resolve(group);
                    });
                    reader.readAsText(file);

                    break;
                case 'usdz':
                    onLoad(async (event) => {
                        const contents = event.target?.result as ArrayBuffer;

                        const { USDLoader } = await import('three/examples/jsm/loaders/USDLoader.js');

                        const group = new USDLoader().parse(contents);
                        group.name = filename;

                        addToScene && App.execute(new AddObjectCommand(group));

                        resolve(group);
                    });
                    reader.readAsArrayBuffer(file);
                    break;
                case 'vox':
                    onLoad(async (event) => {
                        const contents = event.target?.result as ArrayBuffer;
                        const { VOXLoader, buildMesh } = await import('three/examples/jsm/loaders/VOXLoader.js');

                        const { chunks, scene } = new VOXLoader().parse(contents);

                        const group = new THREE.Group();
                        group.name = filename;

                        if (scene) {
                            group.add(scene);
                        } else {
                            for (const chunk of chunks) {
                                const mesh = buildMesh(chunk);
                                // 无场景节点的旧文件沿用 r176 导入时的原点。
                                mesh.geometry.translate(0, 0, 1);
                                group.add(mesh);
                            }
                        }

                        addToScene && App.execute(new AddObjectCommand(group));

                        resolve(group);
                    });
                    reader.readAsArrayBuffer(file);
                    break;
                case 'vtk':
                case 'vtp':
                    reader.addEventListener('load', async function (event) {
                        const contents = event.target?.result as ArrayBuffer;

                        const { VTKLoader } = await import('three/examples/jsm/loaders/VTKLoader.js');
                        //@ts-ignore
                        const geometry = new VTKLoader().parse(contents);
                        const material = new THREE.MeshStandardMaterial();

                        const mesh = new THREE.Mesh(geometry, material);
                        mesh.name = filename;

                        addToScene && App.execute(new AddObjectCommand(mesh));

                        resolve(mesh);
                    }, false);
                    reader.readAsArrayBuffer(file);
                    break;
                case 'wrl':
                    reader.addEventListener('load', async function (event) {
                        const contents = event.target?.result as string;
                        const { VRMLLoader } = await import('three/examples/jsm/loaders/VRMLLoader.js');
                        //@ts-ignore
                        const result = new VRMLLoader().parse(contents);
                        addToScene && App.execute(new SetSceneCommand(result));

                        resolve(result);
                    }, false);
                    reader.readAsText(file);
                    break;
                case 'xyz':
                    reader.addEventListener('load', async function (event) {
                        const contents = event.target?.result as string;

                        const { XYZLoader } = await import('three/examples/jsm/loaders/XYZLoader.js');

                        //@ts-ignore
                        const geometry = new XYZLoader().parse(contents);

                        const material = new THREE.PointsMaterial();
                        //@ts-ignore
                        material.vertexColors = geometry.hasAttribute('color');

                        const points = new THREE.Points(geometry as THREE.BufferGeometry, material);
                        points.name = filename;

                        addToScene && App.execute(new AddObjectCommand(points));

                        resolve(points);
                    }, false);
                    reader.readAsText(file);
                    break;
                case 'zip':
                    reader.addEventListener('load', (event) => {
                        this.handleZIP(event.target?.result,addToScene).then(object => resolve(object as THREE.Object3D)).catch(error => reject(error));
                    }, false);
                    reader.readAsArrayBuffer(file);
                    break;
                default:
                    App.log.warn(`不支持的文件格式: ${extension}`);
                    reject(`不支持的文件格式: ${extension}`);
                    break;
            }
        })
	}

	/**
	 * 按元数据类型解析缓冲几何体、对象或应用场景。应用类型会调用 `App.fromJSON` 清空并恢复主场景。
	 * @param data - 已解析的 JSON 对象，会就地补充或修正 `metadata` 中的类型和版本。
	 * @param addToScene - 默认通过命令加入网格、对象或设置场景，传 `false` 跳过命令，对应用类型无效。
	 * @returns 解析为网格、对象或场景的 Promise。旧版 `Geometry` 会被拒绝，未知类型没有完成回调。
	 */
	handleJSON(data,addToScene = true) {
        return new Promise((resolve, reject) => {
            if (data.metadata === undefined) { // 2.0
                data.metadata = { type: 'Geometry' };
            }

            if (data.metadata.type === undefined) { // 3.0
                data.metadata.type = 'Geometry';
            }

            if (data.metadata.formatVersion !== undefined) {
                data.metadata.version = data.metadata.formatVersion;
            }

            switch (data.metadata.type.toLowerCase()) {
                case 'buffergeometry':
                    {
                        const loader = new THREE.BufferGeometryLoader();
                        const result = loader.parse(data);

                        const mesh = new THREE.Mesh(result);

                        addToScene && App.execute(new AddObjectCommand(mesh));

                        resolve(mesh);
                        break;
                    }
                case 'geometry':
                    App.log.warn("Loader:不再支持“几何图形”");
                    reject("Loader:不再支持“几何图形”");
                    break;
                case 'object':
                    {
                        const loader = this.objectLoader;
                        loader.setResourcePath(this.texturePath);

                        loader.parse(data, function (result: any) {
                            if (result.isScene) {
                                addToScene && App.execute(new SetSceneCommand(result));

                                resolve(result);
                            } else {
                                addToScene && App.execute(new AddObjectCommand(result));

                                resolve(result);
                            }
                        });
                        break;
                    }
                case 'app':
                    resolve(App.fromJSON(data));
                    break;
            }
        })
	}

	/**
	 * 同步解压 ZIP，解析根目录的 `model.obj` 与 `materials.mtl` 组合，并继续处理包内的 FBX、GLB 和 glTF。
	 * @param contents - ZIP 文件的二进制内容。
	 * @param addToScene - 默认将每个解析成功的模型加入场景，传 `false` 跳过添加命令。
	 * @returns 解析为最先完成的模型的 Promise，不等待其余模型。解压失败时拒绝，缺少支持的模型时保持等待。
	 */
	async handleZIP(contents,addToScene = true) {
        return new Promise(async (resolve, reject) => {
            try {
                const zip = unzipSync(new Uint8Array(contents));

                // Poly
                if (zip['model.obj'] && zip['materials.mtl']) {
                    const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js');

                    //@ts-ignore
                    const materials = new MTLLoader().parse(strFromU8(zip['materials.mtl']));
                    const object = new OBJLoader().setMaterials(materials).parse(strFromU8(zip['model.obj']));
                    addToScene && App.execute(new AddObjectCommand(object));

                    resolve(object);
                }

                for (const path in zip) {
                    const file = zip[path];

                    const manager = new THREE.LoadingManager();
                    manager.setURLModifier(function (url) {
                        const file = zip[url];

                        if (file) {
                            const blob = new Blob([file.buffer as ArrayBuffer], { type: 'application/octet-stream' });
                            return URL.createObjectURL(blob);
                        }

                        return url;
                    });

                    const extension = path.split(".").pop()?.toLowerCase();
                    switch (extension) {
                        case 'fbx':
                            {
                                const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
                                const loader = new FBXLoader(manager);
                                //@ts-ignore
                                const object = loader.parse(file.buffer);

                                addToScene && App.execute(new AddObjectCommand(object));

                                resolve(object);
                                break;
                            }
                        case 'glb':
                            {
                                const loader = await this.createGLTFLoader();

                                loader.parse(file.buffer as ArrayBuffer, '', (result) => {
                                    const scene = result.scene;

                                    scene.animations.push(...result.animations);
                                    addToScene && App.execute(new AddObjectCommand(scene));

                                    this.disposeGLTFLoaderEffects(loader);

                                    resolve(scene);
                                });
                                break;
                            }
                        case 'gltf':
                            {
                                const loader = await this.createGLTFLoader(manager);

                                loader.parse(strFromU8(file), '', (result)=> {
                                    const scene = result.scene;
                                    scene.animations.push(...result.animations);
                                    addToScene && App.execute(new AddObjectCommand(scene));

                                    this.disposeGLTFLoaderEffects(loader);

                                    resolve(scene);
                                });
                                break;
                            }
                    }
                }
            }catch (error) {
                reject(error);
            }
        })
	}

	/**
	 * 创建支持 Draco、KTX2 和 Meshopt 的 glTF 加载器。解析 KTX2 时在纹理源上保留原始二进制副本供打包使用。
	 * @param manager - 解析外部缓冲和纹理引用的加载管理器，省略时使用 glTF 加载器的默认管理器。
	 * @returns Meshopt 模块导入并完成配置后解析为新 glTF 加载器的 Promise，共享当前实例的 Draco 和 KTX2 加载器。
	 */
	async createGLTFLoader(manager?:THREE.LoadingManager) {
		const { MeshoptDecoder } = await import( 'three/examples/jsm/libs/meshopt_decoder.module.js' );

		const loader = new GLTFLoader(manager);
		loader.setDRACOLoader(this.dracoLoader);
		loader.setKTX2Loader(this.ktx2Loader);
		// KTX2Loader 会把源文件转码成运行时 CompressedTexture，Package 需要额外保留原始 KTX2 二进制
		loader.register((parser: any) => {
			const originalKTX2 = new Map<number | string, Promise<ArrayBuffer>>();
			return {
				name: "KHR_texture_basisu",
				loadTexture(textureIndex: number) {
					const json = parser.json;
					const textureDef = json.textures?.[textureIndex];
					const extension = textureDef?.extensions?.KHR_texture_basisu;
					if (!extension) return null;

					const ktx2Loader = parser.options.ktx2Loader;
					if (!ktx2Loader) {
						if (json.extensionsRequired?.includes("KHR_texture_basisu")) {
							throw new Error("THREE.GLTFLoader: setKTX2Loader must be called before loading KTX2 textures");
						}

						return null;
					}

					const sourceIndex = extension.source;
					const sourceDef = json.images?.[sourceIndex];
					if (!sourceDef) return null;
					if (sourceDef.bufferView === undefined && sourceDef.uri === undefined) {
						throw new Error(`THREE.GLTFLoader: Image ${sourceIndex} is missing URI and bufferView`);
					}

					const key = sourceDef.bufferView ?? sourceDef.uri;
					let originalBuffer = originalKTX2.get(key);
					if (!originalBuffer) {
						const source: Promise<ArrayBuffer> = sourceDef.bufferView !== undefined
							? parser.getDependency("bufferView", sourceDef.bufferView)
							: parser.fileLoader.loadAsync(THREE.LoaderUtils.resolveURL(sourceDef.uri, parser.options.path));
						// 转码 Worker 会接管输入缓冲，场景归档保留独立副本供共享源贴图使用。
						originalBuffer = source.then(buffer => buffer.slice(0));
						originalKTX2.set(key, originalBuffer);
					}

					const texturePromise: Promise<THREE.Texture | null> = parser.loadTextureImage(textureIndex, sourceIndex, ktx2Loader);
					return Promise.all([texturePromise, originalBuffer]).then(([texture, ktx2Buffer]) => {
						if (!texture) throw new Error("无法载入 KTX2 贴图：" + sourceIndex);

						const source = texture.source as ITHREEScene.KTX2TextureSource;
						source.__astralPackageKTX2 = {
							buffer: ktx2Buffer,
							mimeType: sourceDef.mimeType || "image/ktx2",
						};

						return texture;
					});
				},
			};
		});
		loader.setMeshoptDecoder(MeshoptDecoder);

		return loader;
	}

    /**
     * 释放 glTF 使用的 Draco 和 KTX2 加载器，清除匹配的共享缓存并断开 Meshopt 引用。
     * 其他加载任务可能共用这些解码资源，应在任务结束后调用。
     * @param loader - 已完成解析且仍持有 KTX2 加载器的 glTF 加载器。
     * @throws 缺少 KTX2 加载器或对同一实例重复释放时，调用空引用的 `dispose` 会抛出异常。
     */
    disposeGLTFLoaderEffects(loader:any){
        if(this._dracoLoader && loader.dracoLoader === this._dracoLoader){
            this._dracoLoader.dispose();
            this._dracoLoader = null;

            loader.dracoLoader = null;
        }else{
            loader.dracoLoader?.dispose();
            loader.dracoLoader = null;
        }

        if(this._ktx2Loader && loader.ktx2Loader === this._ktx2Loader){
            this._ktx2Loader?.dispose();
            this._ktx2Loader = null;

            loader.ktx2Loader = null;
        }else{
            loader.ktx2Loader.dispose();
            loader.ktx2Loader = null;
        }

        loader.meshoptDecoder = null;
    }

	/**
	 * 按扩展名异步加载纹理，成功后将两个方向均设为重复平铺并标记纹理需要更新。
	 * @param extension - 不带点的小写扩展名。`hdr`、`tga`、`exr` 使用专用加载器，其他值使用普通纹理加载器。
	 * @param url - 纹理的资源地址或对象 URL。
	 * @param onload - 纹理加载并完成平铺设置后接收纹理的回调。
	 * @param onerror - 加载失败时接收错误的回调。
	 * @returns 立即返回的纹理对象，图像数据在异步加载成功后可用。
	 */
	loadUrlTexture(extension: string, url: string, onload?: (tex: THREE.Texture) => void,onerror?: (err: any) => void) {
		switch (extension) {
			case 'hdr': {
                if(!this.hdrLoader) this.hdrLoader = new HDRLoader();

                this.hdrLoader.setDataType(THREE.HalfFloatType);
				return this.hdrLoader.load(url, (hdrTexture) => {
                    hdrTexture.wrapS = THREE.RepeatWrapping;
                    hdrTexture.wrapT = THREE.RepeatWrapping;
                    hdrTexture.needsUpdate = true;

					onload && onload(hdrTexture);
				},()=>{},(err)=>{
                    onerror && onerror(err);
                });
			}
			case 'tga': {
                if(!this.tgaLoader) this.tgaLoader = new TGALoader();

				return this.tgaLoader.load(url, (tagTex) => {
                    tagTex.wrapS = THREE.RepeatWrapping;
                    tagTex.wrapT = THREE.RepeatWrapping;
                    tagTex.needsUpdate = true;

					onload && onload(tagTex);
				},()=>{},(err)=>{
                    onerror && onerror(err);
                });
			}
			case "exr": {
				return this.exrLoader.load(url, (exrTex) => {
                    exrTex.wrapS = THREE.RepeatWrapping;
                    exrTex.wrapT = THREE.RepeatWrapping;
                    exrTex.needsUpdate = true;

					onload && onload(exrTex);
				},()=>{},(err)=>{
                    onerror && onerror(err);
                });
			}
			default: {
                if(!this.textureLoader) this.textureLoader = new THREE.TextureLoader();

				return this.textureLoader.load(url, (tex) => {
                    tex.wrapS = THREE.RepeatWrapping;
                    tex.wrapT = THREE.RepeatWrapping;
                    tex.needsUpdate = true;

					onload && onload(tex);
				},()=>{},(err)=>{
                    onerror && onerror(err);
                });
			}
		}
	}
}

/** SDK 共享的资源加载单例，供场景导入、模型预览和纹理加载复用。 */
const loader = new Loader();
export default loader;
