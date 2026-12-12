/**
 * @file Package.ts
 * @description 场景打包解包
 * @create 2024-07-31
 * @update 2025-02-14
 * @version 5.0.0
 */
import { Mesh, Group, Bone, BufferAttribute } from "three";
import type { InterleavedBufferAttribute, Texture } from "three";
import { BASE64_TYPES, TYPED_ARRAYS } from "@/constant";
import { fetchController, waitAstralZipConstructor, readAstralZipArrayBuffer, getAstralZipWorkers, readAstralZipText, readAstralZipBlob } from "@/utils";
import { PackageSkeleton } from "@/core/loader/Package.Skeleton";
import { useDispatchSignal } from "@/hooks";
import { ObjectLoader } from "./ObjectLoader";
import App from "@/core/app/App";
import type Viewer from "@/core/viewer/Viewer";

interface IPackConfig {
	name: string; // 首包名称
	layer?: number; // 拆分的最深层级 0:拆分至最深层
	zipUploadFun: (zip: File) => Promise<any>; // 压缩包上传接口函数，多压缩包
	onProgress?: (progress: number) => void; // 打包进度回调
	onComplete?: (_: { firstUploadResult: any; totalSize: number; totalZipNumber: number }) => void; // 打包完成回调
}

interface IUnpackConfig {
	url: string; // 首包url
	onSceneLoad?: (sceneJson: ISceneJson, configJson: IAppProject.Config | undefined) => void; // 场景首包加载完成回调
	onProgress?: (progress: number) => void; // 场景加载进度回调
	onComplete?: () => void; // 场景加载完成回调.
	onError?: (error: Error) => void; // 场景分包加载失败回调
}

interface SourceData {
	name: string;
	json?: string | ArrayBuffer;
	texture?: string | ArrayBuffer;
	geometry?: string;
	drawing?: string;
}

interface IZipGenerateFile {
	name: string;
	data: Uint8Array;
	options?: IAstralZip.FileOptions;
}

/**
 * 复用文本编码器，避免场景分包时重复创建编码器对象。
 */
const ASTRAL_ZIP_TEXT_ENCODER = new TextEncoder();

/**
 * ZIP 打包热路径统一使用同一种二进制输入，避免大场景下在 JS/WASM 边界重复走字符串桥接。
 * 这里在进入 AstralZip 之前完成一次收口，后续打包只处理 Uint8Array。
 * @param data 原始场景分包数据
 * @returns {Uint8Array} 返回可直接传入 AstralZip 的二进制内容
 */
const toAstralZipUint8Array = (data: string | ArrayBuffer): Uint8Array => {
	if (typeof data === "string") {
		return ASTRAL_ZIP_TEXT_ENCODER.encode(data);
	}

	return new Uint8Array(data.slice(0));
};

/**
 * File 构造在严格类型下要求可确定为 ArrayBuffer 的 BlobPart。
 * 这里把 Uint8Array 统一收口成独立的 ArrayBuffer，避免 SharedArrayBuffer 联合类型干扰保存链路。
 * @param data ZIP 二进制内容
 * @returns {ArrayBuffer} 返回可直接用于 File/Blob 构造的独立缓冲区
 */
const toStandaloneArrayBuffer = (data: Uint8Array): ArrayBuffer => {
	if (data.buffer instanceof ArrayBuffer) {
		return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
	}

	return Uint8Array.from(data).buffer as ArrayBuffer;
};

/**
 * Package 分包需要跟随材质一起补齐的贴图槽
 */
const PACKAGE_MATERIAL_TEXTURE_PROPERTIES: ITHREEScene.MaterialTextureProperty[] = [
	"map",
	"matcap",
	"alphaMap",
	"lightMap",
	"aoMap",
	"bumpMap",
	"normalMap",
	"displacementMap",
	"roughnessMap",
	"metalnessMap",
	"emissiveMap",
	"specularMap",
	"specularIntensityMap",
	"specularColorMap",
	"envMap",
	"gradientMap",
	"clearcoatMap",
	"clearcoatRoughnessMap",
	"clearcoatNormalMap",
	"iridescenceMap",
	"iridescenceThicknessMap",
	"transmissionMap",
	"thicknessMap",
	"anisotropyMap",
	"sheenColorMap",
	"sheenRoughnessMap",
];

interface GroupJson {
	images: any[];
	geometries: any[];
	object: {
		children: any[];
		//groupChildren: string[]
	};
}

/** 通过 viewer.package 读写当前视口的场景分包。一次任务的资源索引、进度和解包状态由实例持有。 */
export class Package {
	protected viewer: Viewer;
	/**
	 * 将分包请求加入共享队列，最多同时发起 10 个请求，默认不设超时。
	 * @param url - 已拼接资源前缀与分包名的 ZIP 地址。
	 * @param options - 需传入请求选项，通过 onSuccess 获取响应，通过 onError 接收请求错误。
	 */
	static _fetch = fetchController(10, false);

	private totalSize: number = 0; // 总包体大小

	private geometryArr: any[];
	private imagesArr: any[];
	private materialsArr: any[];
	private textureArr: any[];
	private skeletonsArr: any[];

	// 解压时 对应文件夹前缀url
	private prefix_url: string;
	private loader: ObjectLoader;

	private geometryMap: Map<string, any>;
	private imagesMap: Map<string, any>;
	private materialsMap: Map<string, any>;
	private textureMap: Map<string, any>;
	private callFunNum: { value: number };
	private skeletonClass: PackageSkeleton;

	/**
	 * 为当前视口创建分包索引和对象加载器，允许跨包引用暂未加载的骨骼。
	 * @param viewer - 提供场景、相机、控制器和资源请求基础地址的视口。
	 */
	constructor(viewer: Viewer) {
		this.viewer = viewer;

		// 存储已参与打包过的geometry uuid
		this.geometryArr = [];
		// 存储已参与打包过的images uuid
		this.imagesArr = [];
		// 存储已参与打包过的materials uuid
		this.materialsArr = [];
		// 存储已参与打包过的texture uuid
		this.textureArr = [];
		// 存储已参与打包过的skeleton uuid
		this.skeletonsArr = [];

		/**  下面都是解包用  */
		this.prefix_url = "";
		this.loader = new ObjectLoader();

		this.geometryMap = new Map<string, any>();
		this.imagesMap = new Map<string, any>();
		this.materialsMap = new Map<string, any>();
		this.textureMap = new Map<string, any>();

		this.callFunNum = { value: 0 };

		this.skeletonClass = new PackageSkeleton();
		this.loader.createMissingSkeletonBones = true;
	}

	/*  -------------------------------------------- 切片打包 ---------------------------------------------------   */
	/**
	 * 将图像写入待压缩列表，优先保留导入时的 KTX2 原始数据。
	 * @param imageJson - 含 UUID 和图像地址或像素数据的图像记录。
	 * @param zipData - 当前分包的文件列表，方法会向末尾追加一项。
	 * @param ktx2SourceData - 导入时保留的 KTX2 二进制，存在时优先于 imageJson.url。
	 * @returns 供场景 JSON 引用的包内文件名，数值型像素数据使用 .env 后缀。
	 * @throws 缺少原始 KTX2 数据且无法从图像记录取得像素类型时抛出错误。
	 */
	handleImage(imageJson: ITHREEScene.ImageJSON, zipData: SourceData[], ktx2SourceData?: ITHREEScene.KTX2SourceData): string {
		if (ktx2SourceData?.buffer instanceof ArrayBuffer) {
			const name = imageJson.uuid + ".ktx2";
			zipData.push({ name, texture: ktx2SourceData.buffer });
			return name;
		}

		if (typeof imageJson.url === "string") {
			const name = imageJson.uuid + `.${BASE64_TYPES[imageJson.url.split(",")[0]]}`;
			zipData.push({ name, texture: imageJson.url });
			return name;
		}

		if ("isPackageKTX2Texture" in imageJson.url) {
			const name = imageJson.uuid + ".ktx2";
			zipData.push({ name, texture: imageJson.url.data });
			return name;
		}

		// 20250707:three的toJSON方法暂不支持KTX2纹理，会返回{url:{},uuid:"xxxxx"}
		if (!imageJson.url.type) {
			throw new Error(`Package.handleImage: 缺少 KTX2 原始二进制，image uuid=${imageJson.uuid}`);
		}

		const name = `${imageJson.url.type}!${imageJson.url.width}!${imageJson.url.height}!${imageJson.uuid}.env`;
		const buffer = new TYPED_ARRAYS[imageJson.url.type](imageJson.url.data);
		zipData.push({ name, texture: buffer.buffer });
		return name;
	}

	/**
	 * 将 interleaved 属性转为独立 BufferAttribute，避免 three.js 序列化带 byteOffset 的共享底层 buffer
	 * @param attribute GLTF/meshopt 解码后可能带偏移视图的 interleaved 属性
	 * @returns {BufferAttribute} 返回只包含当前属性有效顶点范围的独立属性
	 */
	private createStandaloneBufferAttribute(attribute: InterleavedBufferAttribute): BufferAttribute {
		const sourceArray = attribute.array;
		const AttributeArray = sourceArray.constructor as ITHREEScene.BufferAttributeArrayConstructor;
		const array = new AttributeArray(attribute.count * attribute.itemSize);
		const stride = attribute.data.stride;
		const offset = attribute.offset;

		for (let vertexIndex = 0; vertexIndex < attribute.count; vertexIndex++) {
			const sourceIndex = vertexIndex * stride + offset;
			const targetIndex = vertexIndex * attribute.itemSize;

			for (let componentIndex = 0; componentIndex < attribute.itemSize; componentIndex++) {
				array[targetIndex + componentIndex] = sourceArray[sourceIndex + componentIndex];
			}
		}

		const bufferAttribute = new BufferAttribute(array, attribute.itemSize, attribute.normalized);
		if (attribute.name) bufferAttribute.name = attribute.name;
		bufferAttribute.setUsage(attribute.data.usage);

		return bufferAttribute;
	}

	/**
	 * 序列化 Mesh，并在序列化窗口内规避 InterleavedBufferAttribute 共享 buffer 边界丢失
	 * @param mesh 当前 Mesh 对象
	 * @returns {ITHREEScene.MeshJSON} 返回用于 Package 分包的 Mesh JSON
	 */
	private serializeMeshJSON(mesh: Mesh): ITHREEScene.MeshJSON {
		const geometry = mesh.geometry;
		if (!geometry?.attributes) {
			return mesh.toJSON() as unknown as ITHREEScene.MeshJSON;
		}

		const restoredAttributes: ITHREEScene.InterleavedAttributeRestore[] = [];

		for (const attributeName in geometry.attributes) {
			const attribute = geometry.attributes[attributeName];
			if ((attribute as InterleavedBufferAttribute).isInterleavedBufferAttribute !== true) continue;

			const interleavedAttribute = attribute as InterleavedBufferAttribute;
			restoredAttributes.push({ name: attributeName, attribute: interleavedAttribute });
			geometry.setAttribute(attributeName, this.createStandaloneBufferAttribute(interleavedAttribute));
		}

		try {
			return mesh.toJSON() as unknown as ITHREEScene.MeshJSON;
		} finally {
			for (const restoredAttribute of restoredAttributes) {
				geometry.setAttribute(restoredAttribute.name, restoredAttribute.attribute);
			}
		}
	}

	/**
	 * 收集 GLTF/KTX2 加载阶段保留的原始 KTX2 二进制，避免把运行时 mipmap 展开成 JSON
	 * @param mesh 当前正在打包的 Mesh
	 * @returns {Map<string, ITHREEScene.KTX2SourceData>} 以 Source uuid 为键的 KTX2 原始数据
	 */
	private collectPackageKTX2Images(mesh: Mesh): Map<string, ITHREEScene.KTX2SourceData> {
		const packageKTX2Images = new Map<string, ITHREEScene.KTX2SourceData>();
		if (!mesh.material) return packageKTX2Images;

		const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

		for (const material of materials) {
			if (!material) continue;

			const materialRecord = material as unknown as Record<ITHREEScene.MaterialTextureProperty, Texture | undefined>;
			for (const textureProperty of PACKAGE_MATERIAL_TEXTURE_PROPERTIES) {
				const texture = materialRecord[textureProperty];
				const source = texture?.source as ITHREEScene.KTX2TextureSource | undefined;
				const sourceUuid = source?.uuid;
				const ktx2SourceData = source?.__astralPackageKTX2;
				if (!sourceUuid || !(ktx2SourceData?.buffer instanceof ArrayBuffer)) continue;

				packageKTX2Images.set(sourceUuid, ktx2SourceData);
			}
		}

		return packageKTX2Images;
	}

	/**
	 * 序列化节点并追加到父级记录，按 UUID 跨包去重几何体、图像、纹理、材质和骨架。
	 * @param mesh - 待序列化的网格，交错顶点属性只在序列化期间被临时替换。
	 * @param json - 当前场景或分组的 JSON，原地补充资源表和子节点。
	 * @param zipData - 当前压缩包的文件列表，新增的图像会写入此处。
	 */
	handleMesh(mesh: Mesh, json: ITHREEScene.SceneJSON, zipData: SourceData[]) {
		const meshJson: any = this.serializeMeshJSON(mesh);
		const packageKTX2Images = this.collectPackageKTX2Images(mesh);

		// 处理几何数据
		if (meshJson.geometries) {
			const geometries: any = [];
			meshJson.geometries.forEach(geometry => {
				if (this.geometryArr.indexOf(geometry.uuid) === -1) {
					this.geometryArr.push(geometry.uuid);
					geometries.push(geometry);
				}
			});

			!json.geometries && (json.geometries = []);
			json.geometries.push(...geometries);
		}

		// 处理贴图image
		if (meshJson.images) {
			meshJson.images.forEach(image => {
				if (this.imagesArr.indexOf(image.uuid) === -1) {
					this.imagesArr.push(image.uuid);

					!json.images && (json.images = []);

					const name = this.handleImage(image, zipData, packageKTX2Images.get(image.uuid));
					if (name) {
						json.images.push(name);
					}
				}
			});
		}

		// 处理贴图texture
		if (meshJson.textures) {
			meshJson.textures.forEach(texture => {
				if (this.textureArr.indexOf(texture.uuid) === -1) {
					this.textureArr.push(texture.uuid);

					!json.textures && (json.textures = []);

					json.textures.push(texture);
				}
			});
		}

		// 处理材质material
		if (meshJson.materials) {
			meshJson.materials.forEach(material => {
				if (this.materialsArr.indexOf(material.uuid) === -1) {
					this.materialsArr.push(material.uuid);

					!json.materials && (json.materials = []);

					json.materials.push(material);
				}
			});
		}

		// 处理骨骼动画
		if (meshJson.skeletons) {
			meshJson.skeletons.forEach(skeleton => {
				if (this.skeletonsArr.indexOf(skeleton.uuid) === -1) {
					this.skeletonsArr.push(skeleton.uuid);

					!json.skeletons && (json.skeletons = []);

					json.skeletons.push(skeleton);
				}
			});
		}

		// 处理动画
		if (meshJson.animations) {
			!json.animations && (json.animations = []);

			json.animations.push(...meshJson.animations);
		}

		// object 字段存入group json(parent json)
		if (meshJson.object) {
			!json.object.children && (json.object.children = []);

			json.object.children.push(meshJson.object);
		}
	}

	/**
	 * 先上传包含场景、相机、脚本、配置和可选图纸的首包，再按分组顺序逐包上传。
	 * @param packConfig - name 指定首包名，layer 指定拆分深度，省略或为 0 时拆到最深层。
	 * 每个 ZIP 文件交给 zipUploadFun 上传，onProgress 接收分组进度，onComplete 接收最终统计。
	 * @returns 所有上传完成后返回首包上传结果 firstUploadResult、压缩文件总字节数 totalSize 和含首包的文件数 totalZipNumber。
	 * @throws 压缩或上传失败会拒绝 Promise，已经上传的文件不会自动回滚。
	 */
	async pack(packConfig: IPackConfig) {
		packConfig.layer = packConfig.layer || 0;

		this.totalSize = 0;

		// 首包保存scene基本信息,不clone子级
		const newScene = this.viewer.scene.clone(false);
		newScene.children = [];

		const sceneJson = newScene.toJSON() as unknown as ITHREEScene.SceneJSON;
		// scene uuid需要和原来一致，防止绑定在scene的脚本无法还原
		sceneJson.object.uuid = this.viewer.scene.uuid;
		sceneJson.object.children = [];

		// 20250718: 环境类型是ModelViewer时需要特殊处理，因为scene.toJSON()不会处理renderTargetTexture
		if (newScene.environment && newScene.environment.isRenderTargetTexture) {
			sceneJson.object.environmentType = "ModelViewer";
		}

		const sceneZipData: SourceData[] = [];
		// 处理背景和环境贴图
		if (!sceneJson.images) sceneJson.images = [];
		sceneJson.images = sceneJson.images.map(image => this.handleImage(image as ITHREEScene.ImageJSON, sceneZipData));

		// 保存场景中需打包的group数组
		let groupArr: Group[] = [];

		// 处理 scene 子级
		this.viewer.scene.children.forEach(child => {
			if (child.ignore) return;

			if (child.type === "Group" || child.children?.length > 0) {
				sceneJson.object.children?.push(child.uuid);

				child.groupLayer = 1;
				groupArr.push(child as Group);

				child.traverseByCondition(
					c => {
						// 不递归自身
						if (c.uuid === child.uuid) return;

						if (c.type === "Group" || c.children?.length > 0) {
							c.groupLayer = c.parent.groupLayer + 1;
							if (c.groupLayer <= <number>packConfig.layer || packConfig.layer === 0) {
								groupArr.push(c);
							}
						}
					},
					c => !c.ignore
				);
			} else {
				this.handleMesh(<Mesh>child, sceneJson, sceneZipData);
			}
		});

		// 将所有几何数据取出 单独存储
		if (sceneJson.geometries) {
			// 为避免数据量过大超过V8引擎对于字符串2^32的限制，分为多个切片（10个几何数据为一组）json
			const transferNum = Math.ceil(sceneJson.geometries.length / 10);
			for (let i = 0; i < transferNum; i++) {
				const name = `geometries_${i}.json`;
				const geometry = JSON.stringify(sceneJson.geometries.slice(i * 10, (i + 1) * 10));
				sceneZipData.push({ name, geometry });
			}
			sceneJson.geometries = [];
		}

		const drawingInfo: IAppProject.Drawing = App.project.getKey("drawing");
		const sceneInfo = Object.assign(App.project.getKey("sceneInfo"), {
			// 覆盖原zip包位置
			zip: "",
			hasDrawing: drawingInfo.isUploaded ? 1 : 0,
		});

		// 图纸
		if (drawingInfo.isUploaded) {
			// 图片
			sceneZipData.push({
				name: sceneInfo.id + `.${BASE64_TYPES[drawingInfo.imgSrc.split(",")[0]]}`,
				drawing: drawingInfo.imgSrc,
			});

			// 标记
			sceneZipData.push({ name: "drawingMark.txt", drawing: JSON.stringify(drawingInfo.markList) });

			// 图片信息(宽高信息等，以便于其他地方使用可计算标记左上距离百分比)
			sceneZipData.push({ name: "drawingImgInfo.json", drawing: JSON.stringify(drawingInfo.imgInfo) });
		}

		// 项目配置
		sceneZipData.push({
			name: "config.json",
			json: JSON.stringify({
				// 项目运行是否启用xr
				xr: App.project.getKey("xr"),
				// 项目渲染器配置
				renderer: App.project.getKey("renderer"),
				// 项目级联阴影映射
				csm: App.project.getKey("csm"),
				// 项目后处理配置
				effect: App.project.getKey("effect"),
				// 项目天气配置
				weather: App.project.getKey("weather"),
			}),
		});

		const totalNum = groupArr.length + 1;
		sceneZipData.push({
			name: "scene.json",
			json: JSON.stringify({
				// 解包时需要还原的编辑器场景信息
				metadata: App.metadata,
				camera: this.viewer.camera.toJSON(),
				scene: sceneJson,
				scripts: App.scripts,
				controls: {
					state: this.viewer.modules.controls.toJSON(),
				},
				totalZipNumber: totalNum,
				sceneInfo: sceneInfo,
			}),
		});

		// 首包上传
		const firstUploadResult = await this.zip(sceneZipData, packConfig.name, packConfig.zipUploadFun);

		// 进度
		let progress = 0;
		packConfig.onProgress && packConfig.onProgress(parseFloat(((progress / groupArr.length) * 100).toFixed(2)));

		// 遍历打包group并上传
		for (const group of groupArr) {
			// clone(false) 不克隆子元素
			const g = group.clone(false);
			g.children = [];

			// 空 group
			let json: any = g.toJSON() as unknown as ITHREEScene.SceneJSON;
			json.geometries = [];
			json.images = [];
			json.textures = [];
			json.materials = [];
			json.object.uuid = group.uuid;
			json.object.children = [];

			// 存储待压缩数据
			const zipData: SourceData[] = [];

			group.children.forEach(child => {
				// 被groupArr包含的子级后面会单独处理，此处仅引用其uuid
				if (groupArr.find(item => item.uuid === child.uuid)) {
					json.object.children?.push(child.uuid);
					return;
				}

				this.handleMesh(<Mesh>child, json, zipData);
			});

			// 将所有几何数据取出 单独存储
			if (json.geometries) {
				// 为避免数据量过大超过V8引擎对于字符串2^32的限制，分为多个切片（10个几何数据为一组）json
				const transferNum = Math.ceil(json.geometries.length / 10);
				for (let i = 0; i < transferNum; i++) {
					const name = `geometries_${i}.json`;
					const geometry = JSON.stringify(json.geometries.slice(i * 10, (i + 1) * 10));
					zipData.push({ name, geometry });
				}
				json.geometries = [];
			}

			// json 打包
			// 还原uuid
			json.object.uuid = group.uuid;
			const name = `${group.uuid}.json`;
			const content = JSON.stringify(json);
			zipData.push({ name, json: content });

			await this.zip(zipData, group.uuid, packConfig.zipUploadFun);

			progress++;
			packConfig.onProgress && packConfig.onProgress(parseFloat(((progress / groupArr.length) * 100).toFixed(2)));
		}

		// reset
		groupArr = [];
		this.geometryArr = [];
		this.imagesArr = [];
		this.materialsArr = [];
		this.textureArr = [];

		packConfig.onComplete && packConfig.onComplete({ firstUploadResult, totalSize: this.totalSize, totalZipNumber: totalNum });

		return { firstUploadResult, totalSize: this.totalSize, totalZipNumber: totalNum };
	}

	/**
	 * 将场景分包源数据转换为 AstralZip 一次性打包文件列表。
	 * @param sourceData 待打包数据
	 * @returns {IZipGenerateFile[]} 返回 AstralZip 静态打包所需的文件描述列表
	 */
	private toAstralZipFiles(sourceData: SourceData[]): IZipGenerateFile[] {
		return sourceData.reduce((result, item) => {
			if (item.texture !== undefined) {
				result.push({
					name: `Textures/${item.name}`,
					data: toAstralZipUint8Array(item.texture),
					options: {
						compression: "DEFLATE",
						compressionOptions: {
							level: 7,
						},
					},
				});
				return result;
			}

			if (item.geometry !== undefined) {
				result.push({
					name: `Geometries/${item.name}`,
					data: toAstralZipUint8Array(item.geometry),
					options: {
						compression: "DEFLATE",
						compressionOptions: {
							level: 7,
						},
					},
				});
				return result;
			}

			if (item.drawing !== undefined) {
				result.push({
					name: `Drawing/${item.name}`,
					data: toAstralZipUint8Array(item.drawing),
					options: {
						compression: "DEFLATE",
						compressionOptions: {
							level: 9,
						},
					},
				});
				return result;
			}

			if (item.json !== undefined) {
				result.push({
					name: item.name,
					data: toAstralZipUint8Array(item.json),
					options: {
						compression: "DEFLATE",
						compressionOptions: {
							level: 7,
						},
					},
				});
			}

			return result;
		}, [] as IZipGenerateFile[]);
	}

	/**
	 * zip 打包
	 * @param sourceData 待打包数据
	 * @param {string | number} zipName 打包文件名
	 * @return {Promise<any>} 返回包上传接口结果
	 */
	private async zip(sourceData: SourceData[], zipName: string | number, zipUploadFun: (zip: File) => Promise<any>): Promise<any> {
		const AstralZip = await waitAstralZipConstructor();
		const files = this.toAstralZipFiles(sourceData);

		const content = (await AstralZip.generateAsync(files, {
			type: "uint8array",
			compression: "DEFLATE",
			compressionOptions: {
				level: 7,
			},
			workers: getAstralZipWorkers(),
		})) as Uint8Array;

		if (!content) {
			throw new Error("zip 打包失败");
		}

		const zipFile = new File([toStandaloneArrayBuffer(content)], `${zipName}.zip`, { type: "application/zip" });

		this.totalSize += zipFile.size;

		// 上传zip包
		return await zipUploadFun(zipFile);
	}

	/*  -------------------------------------------- 解包 ---------------------------------------------------   */
	/**
	 * 还原贴图
	 * @param imageName
	 * @param data
	 */
	private unGzipImage(imageName: string, data) {
		const nameSplit = imageName.split(".");
		if (nameSplit[1] === "env") {
			const urlSplit = nameSplit[0].split("!");
			this.imagesMap.set(urlSplit[3], {
				uuid: urlSplit[3],
				url: {
					type: urlSplit[0],
					width: parseInt(urlSplit[1]),
					height: parseInt(urlSplit[2]),
					/**
					 * sceneJson打zip包前原数据为Array,此处解压后我们使用ArrayBuffer，不还原为Array
					 * 还原为Array这样写 Array.from(new TYPED_ARRAYS[urlSplit[0]](textureMap.get(urlSplit[3] + ".env")))
					 **/
					data: data,
				},
			});
		} else if (nameSplit[1] === "ktx2") {
			this.imagesMap.set(nameSplit[0], {
				uuid: nameSplit[0],
				url: {
					isPackageKTX2Texture: true,
					data,
					mimeType: "image/ktx2",
				},
			});
		} else {
			this.imagesMap.set(nameSplit[0], {
				uuid: nameSplit[0],
				url: data,
			});
		}
	}

	/**
	 * 记录materials、texture、geometry已加载的uuid
	 * @param object3D 模型json
	 */
	private recordUuid(object3D) {
		if (object3D.geometries) {
			object3D.geometries.forEach(geometry => {
				this.geometryMap.set(geometry.uuid, geometry);
			});
		}
		if (object3D.materials) {
			object3D.materials.forEach(material => {
				this.materialsMap.set(material.uuid, material);
			});
		}
		if (object3D.textures) {
			object3D.textures.forEach(texture => {
				this.textureMap.set(texture.uuid, texture);
			});
		}
	}

	/**
	 * 从首包恢复场景并按引用加载分组，完成后安装场景脚本并派发 loaded 事件。仅加载可信场景包。
	 * @param unpackConfig - url 会拼接到视口请求基础地址。onSceneLoad 接收首包场景和配置，
	 * onProgress 接收进度，onComplete 表示全部分包加载完成，onError 接收分包加载失败的错误。
	 * @remarks 方法立即返回，首包回调触发时部分子节点可能仍未加载。
	 */
	public unpack(unpackConfig: IUnpackConfig) {
		unpackConfig.onProgress && unpackConfig.onProgress(0);
		let totalZipNumber = 0,
			progress = 0;

		const match = unpackConfig.url.match(/(.*[\\/])?([a-zA-Z0-9]+-V\d+)(?=[\\/]|$)/);
		this.prefix_url = this.viewer.options.request?.baseUrl + (match ? match[0] : unpackConfig.url.substring(0, unpackConfig.url.lastIndexOf("/")));

		// indexDb存储
		// const db = window.VIEWPORT.modules["db"];
		//const dbKey = `${useProjectState.getState().sceneId}-${useProjectState.getState().version.id}`;

		const that = this;
		this.callFunNum = new Proxy(
			{ value: 0 },
			{
				set(target, p, value) {
					if (target[p] < value) {
						progress += ((value - target[p]) / totalZipNumber) * 100;
						unpackConfig.onProgress && unpackConfig.onProgress(progress);
					}
					target[p] = value;

					if (value <= 0) {
						const done = () => {
							// 重置清除map
							that.geometryMap.clear();
							that.imagesMap.clear();
							that.materialsMap.clear();
							that.textureMap.clear();
							// @ts-ignore 清除loader
							that.loader = undefined;
						};

						const complete = () => {
							done();

							// 场景内容加载完毕后注入脚本执行逻辑
							that.viewer.installScripts();

							that.viewer.dispatchEvent({ type: "loaded" });

							that.skeletonClass.clear();

							// 关闭IndexDB 否则新的标签页无法正常打开
							// db.close();

							unpackConfig.onComplete && unpackConfig.onComplete();
						};

						complete();
					}
					return true;
				},
			}
		);

		const pending = this.callFunNum;
		let failed = false;
		const load = {
			isActive: () => !failed && this.callFunNum === pending,
			fail: (error: Error) => {
				if (!load.isActive()) return;
				failed = true;
				if (unpackConfig.onError) unpackConfig.onError(error);
				else console.error(error);
			},
		};

		// map 存储 json 解析完成后执行的 function; key 为 uuid
		const funcMap = new Map<string, Function>();

		const loadScene = (sceneJson: ISceneJson, drawingInfo: IDrawingInfo | null, configJson: IAppProject.Config | undefined) => {
			App.fromJSON(sceneJson).then(async scene => {
				// 还原控制器
				if (sceneJson.controls?.state) {
					this.viewer.modules.controls.fromJSON(sceneJson.controls.state, true);
				}

				if (drawingInfo) {
					const projectDrawing = App.project.getKey("drawing");

					projectDrawing.isCad = drawingInfo.imgSrc.split(".").pop() === "dxf";
					projectDrawing.imgSrc = drawingInfo.imgSrc;
					projectDrawing.markList = drawingInfo.markList;
					projectDrawing.imgInfo = drawingInfo.imgInfo;
					projectDrawing.isUploaded = true;
				}

				// 还原项目配置
				if (configJson) {
					App.project.setKey("xr", configJson.xr || false);

					if (configJson.renderer) {
						App.project.setKey("renderer", configJson.renderer);
						// fps需要通过 App.FPS 进行set才能正确计算单帧渲染时长
						App.FPS = Number(configJson.renderer.fps);
					}

					if (configJson.csm) {
						const projectCSM = App.project.getKey("csm");
						let _csmNotChange = true;

						Object.keys(configJson.csm).forEach(csmKey => {
							if (projectCSM[csmKey] !== configJson.csm[csmKey]) {
								projectCSM[csmKey] = configJson.csm[csmKey];
								_csmNotChange = false;
							}
						});

						if (!_csmNotChange) {
							App.csm.enabled = projectCSM.enabled;
						}
					}

					if (configJson.effect) {
						Object.keys(configJson.effect).forEach(key => {
							App.project.setKey(`effect.${key}`, configJson.effect[key]);
						});
					}

					if (configJson.weather) {
						const projectWeather = App.project.getKey("weather");

						if (configJson.weather.fog) {
							Object.keys(configJson.weather.fog).forEach(key => {
								projectWeather.fog[key] = configJson.weather.fog[key];
							});
							useDispatchSignal("sceneFogSettingsChanged");
						}

						if (configJson.weather.rain) {
							Object.keys(configJson.weather.rain).forEach(key => {
								projectWeather.rain[key] = configJson.weather.rain[key];
							});
							useDispatchSignal("sceneRainSettingsChanged");
						}

						if (configJson.weather.snow) {
							Object.keys(configJson.weather.snow).forEach(key => {
								projectWeather.snow[key] = configJson.weather.snow[key];
							});
							useDispatchSignal("sceneSnowSettingsChanged");
						}
					}
				}

				// 添加indexDB表存储zip包
				// await db.addStore(dbKey);

				unpackConfig.onSceneLoad && unpackConfig.onSceneLoad(sceneJson, configJson);

				// 防止项目只有一个包的情况造成不触发proxy set
				if (this.callFunNum.value === 0) {
					this.callFunNum.value = 0;
					unpackConfig.onProgress && unpackConfig.onProgress(100);
				}

				// 开始执行funcMap中的function
				funcMap.forEach((func, uuid) => {
					func.call(this, uuid, scene, uuid, load);
				});
			});
		};

		const networkGet = () => {
			// 下载场景包
			fetch(this.viewer.options.request?.baseUrl + unpackConfig.url)
				.then(zipRes => zipRes.blob())
				.then(async file => {
					unpackConfig.onProgress && unpackConfig.onProgress(1);

					let sceneJson: ISceneJson | undefined = undefined,
						configJson: IAppProject.Config | undefined = undefined;

					// 开始解压首包
					const AstralZip = await waitAstralZipConstructor();

					// 几何数据数组
					let geometries: Array<any> = [];

					// 图纸信息
					let drawingInfo: IDrawingInfo = {
						imgSrc: "",
						markList: [],
						imgInfo: {
							width: 0,
							height: 0,
						},
					};

					const res = await AstralZip.loadAsync(file);

					try {
						/**
						 * res.files()里包含整个zip里的文件描述、目录描述列表
						 */
						for (const fileMeta of res.files()) {
							//判断是否是目录
							if (!fileMeta.dir) {
								const fileName = fileMeta.name;

								//找到我们压缩包所需要的json文件
								if (fileName === "scene.json") {
									// 场景json
									const content = await readAstralZipText(res, fileName);
									//得到scene.json文件的内容
									sceneJson = JSON.parse(content);
								} else if (fileName === "config.json") {
									// 项目配置json
									const content = await readAstralZipText(res, fileName);
									configJson = JSON.parse(content);
								} else if (fileName.substring(0, 9) === "Textures/") {
									/**
									 * 贴图
									 * 分为两种情况：
									 * 1.贴图为env格式（type!width!height!uuid.env），转换为arraybuffer格式，存入map
									 * 2.贴图为普通图片格式，直接存入map
									 **/
									if (/\.(env|ktx2)$/.test(fileName)) {
										// 转换回贴图原始信息，存入map
										const content = await readAstralZipArrayBuffer(res, fileName);
										this.unGzipImage(fileName.replace("Textures/", ""), content);
									} else {
										const content = await readAstralZipText(res, fileName);
										this.unGzipImage(fileName.replace("Textures/", ""), content);
									}
								} else if (/^Geometries\/geometries_\d*\.json$/.test(fileName)) {
									const content = await readAstralZipText(res, fileName);
									geometries.push(...JSON.parse(content));
								} else if (/^Geometries\/geometries_\d*\.zip$/.test(fileName)) {
									/** 此处为兼容整体打包的版本 **/
									// geometry切片zip包，内部是json文件
									const content = await readAstralZipBlob(res, fileName);
									const zipRes = await AstralZip.loadAsync(content);
									try {
										for (const zipFileMeta of zipRes.files()) {
											if (zipFileMeta.dir) continue;

											const content = await readAstralZipText(zipRes, zipFileMeta.name);
											geometries.push(...JSON.parse(content));
										}
									} finally {
										zipRes.dispose();
									}
								} else if (fileName.substring(0, 8) === "Drawing/") {
									/**
									 * 图纸文件夹下的文件
									 * 1. drawingMarking.txt 为图纸标注文件，须解压
									 * 2. sceneId开头的图片是图纸
									 */
									if (fileName === "Drawing/drawingMark.txt") {
										const content = await readAstralZipText(res, fileName);
										drawingInfo.markList = JSON.parse(content);
									} else if (fileName === "Drawing/drawingImgInfo.json") {
										drawingInfo.imgInfo = JSON.parse(await readAstralZipText(res, fileName));
									} else {
										drawingInfo.imgSrc = await readAstralZipText(res, fileName);
									}
								}
							}
						}
					} finally {
						res.dispose();
					}

					/**
					 * scene.json ????????????????????????
					 * ?????????????????????????
					 */
					if (!sceneJson) {
						throw new Error("?????? scene.json");
					}

					totalZipNumber = sceneJson.totalZipNumber || 0;

					// 贴图还原至sceneJson
					sceneJson.scene.images = sceneJson.scene.images.map(item => {
						const nameSplit = item.split(".");
						if (nameSplit[1] === "env") {
							const urlSplit = nameSplit[0].split("!");
							return this.imagesMap.get(urlSplit[3]);
						} else {
							return this.imagesMap.get(nameSplit[0]);
						}
					});

					// 几何数据还原至sceneJson
					sceneJson.scene.geometries = geometries;

					this.recordUuid(sceneJson.scene);

					const newChildren: any = [];
					// 遍历sceneJson.object.children,拉取group zip还原
					sceneJson.scene.object.children?.forEach(objectJsonOruuid => {
						if (typeof objectJsonOruuid === "string") {
							// 保存uuid对应的function
							funcMap.set(objectJsonOruuid, this.unpackGroup);

							this.callFunNum.value++;
						} else {
							newChildren.push(objectJsonOruuid);
						}
					});
					sceneJson.scene.object.children = newChildren;

					// 图档信息
					const _drawingInfo = drawingInfo.imgSrc ? drawingInfo : null;
					loadScene(sceneJson, _drawingInfo, configJson);
				});
		};

		networkGet();
	}

	/**
	 * 异步解压group zip
	 * @param uuid
	 * @param parent
	 * @param rootGroupUuid
	 * @param load 同一次场景加载共享的失败状态
	 */
	private unpackGroup(uuid: string, parent, rootGroupUuid, load: { isActive: () => boolean; fail: (error: Error) => void }) {
		if (!load.isActive()) return;
		// map 存储 json 解析完成后执行的 function; key 为 uuid
		const funcMap = new Map<string, Function>();

		const check = (object, group) => {
			// 检查数据是否已完善
			let isDone = true;
			object.children.forEach(child => {
				// 检查几何数据是否都已拥有
				if (child.geometry && group.geometries?.findIndex(geometry => geometry.uuid === child.geometry) === -1) {
					if (!this.geometryMap.has(child.geometry)) {
						isDone = false;
					} else {
						group.geometries.push(this.geometryMap.get(child.geometry));
					}
				}

				// material->texture->image
				if (child.material) {
					const materialUuids = Array.isArray(child.material) ? child.material : [child.material];

					for (const materialUuid of materialUuids) {
						if (!materialUuid) continue;
						if (!group.materials) group.materials = [];
						if (!group.textures) group.textures = [];
						if (!group.images) group.images = [];

						let material = group.materials.find(item => item.uuid === materialUuid);
						if (!material) {
							if (!this.materialsMap.has(materialUuid)) {
								isDone = false;
								continue;
							}

							material = this.materialsMap.get(materialUuid);
							group.materials.push(material);
						}

						for (const textureProperty of PACKAGE_MATERIAL_TEXTURE_PROPERTIES) {
							const textureUuid = material[textureProperty];
							if (!textureUuid) continue;

							let texture = group.textures.find(item => item.uuid === textureUuid);
							if (!texture) {
								if (!this.textureMap.has(textureUuid)) {
									isDone = false;
									continue;
								}

								texture = this.textureMap.get(textureUuid);
								group.textures.push(texture);
							}

							if (texture.image && group.images.findIndex(image => image.uuid === texture.image) === -1) {
								if (!this.imagesMap.has(texture.image)) {
									isDone = false;
								} else {
									group.images.push(this.imagesMap.get(texture.image));
								}
							}
						}
					}
				}

				if (child.children?.length > 0 && isDone) {
					isDone = check(child, group);
				}
			});

			return isDone;
		};

		const parse = json => {
			if (!load.isActive()) return;
			if (check(json.object, json)) {
				this.loader.parse(json, group => {
					if (!load.isActive()) return;
					const bones: Bone[] = [];
					group.getObjectsByProperty("type", "Bone", bones);
					if (bones.length > 0) {
						this.skeletonClass.addBones(bones);
					}

					// 如果存在Skeleton（骨架），须存下来后面替换回原骨骼。
					// 因为loader.parse时如果对应骨骼（Bone）还未加载，会生成新的空骨骼替代，
					if (json.skeletons) {
						this.skeletonClass.handleSkeletons(json.skeletons, group);
					}

					group.uuid = uuid;

					App.addObject(group, parent);

					this.callFunNum.value--;

					// 开始执行funcMap中的function
					funcMap.forEach((func, uuid) => {
						func.call(this, uuid, group, rootGroupUuid, load);
					});
				});
			} else {
				const timer = setTimeout(() => {
					clearTimeout(timer);
					parse(json);
				}, 200);
			}
		};

		const getByNetwork = () => {
			new Promise<Response>((resolve, reject) => {
				Package._fetch(`${this.prefix_url}/${uuid}.zip`, { onSuccess: resolve, onError: reject });
			})
				.then(async zipRes => {
					if (!load.isActive()) return;
					if (!zipRes.ok) throw new Error(`HTTP ${zipRes.status}`);
					const file = await zipRes.blob();
					const AstralZip = await waitAstralZipConstructor();
					let json: GroupJson;

					// 几何数据数组
					let geometries: Array<any> = [];

					const unzipDone = () => {
						// 贴图还原至sceneJson
						json.images = json.images.map(item => {
							const nameSplit = item.split(".");
							if (nameSplit[1] === "env") {
								const urlSplit = nameSplit[0].split("!");
								return this.imagesMap.get(urlSplit[3]);
							} else {
								return this.imagesMap.get(nameSplit[0]);
							}
						});

						// 几何数据还原至sceneJson
						json.geometries = geometries;

						this.recordUuid(json);

						// 遍历children,拉取group zip还原
						const children: any = [];
						json.object.children.forEach(uuid => {
							if (typeof uuid === "string") {
								// 保存uuid对应的function
								funcMap.set(uuid, this.unpackGroup);

								this.callFunNum.value++;
							} else {
								children.push(uuid);
							}
						});
						json.object.children = children;

						parse(json);
					};

					const res = await AstralZip.loadAsync(file);
					try {
						await Promise.all(
							res.files().map(async fileMeta => {
								//判断是否是目录
								if (fileMeta.dir) return;

								const fileName = fileMeta.name;

								//找到我们压缩包所需要的json文件
								if (fileName === `${uuid}.json`) {
									// 场景json
									const content = await readAstralZipText(res, fileName);
									//得到scene.json文件的内容
									json = JSON.parse(content);
								} else if (fileName.substring(0, 9) === "Textures/") {
									/**
									 * 贴图
									 * 分为两种情况：
									 * 1.贴图为env格式（type!width!height!uuid.env），转换为arraybuffer格式，存入map
									 * 2.贴图为普通图片格式，直接存入map
									 **/
									if (/\.(env|ktx2)$/.test(fileName)) {
										// 转换回贴图原始信息，存入map
										const content = await readAstralZipArrayBuffer(res, fileName);
										if (load.isActive()) this.unGzipImage(fileName.replace("Textures/", ""), content);
									} else {
										const content = await readAstralZipText(res, fileName);
										if (load.isActive()) this.unGzipImage(fileName.replace("Textures/", ""), content);
									}
								} else if (/^Geometries\/geometries_\d*\.json$/.test(fileName)) {
									const content = await readAstralZipText(res, fileName);
									geometries.push(...JSON.parse(content));
								}
							})
						);
					} finally {
						res.dispose();
					}

					if (!load.isActive()) return;
					if (!json) throw new Error(`缺少 ${uuid}.json`);
					unzipDone();
				})
				.catch(cause => load.fail(new Error(`场景分包 ${uuid}.zip 加载失败：${String(cause)}`)));
		};

		getByNetwork();
	}

	/**
	 * 清空打包索引与解包缓存，释放加载器、骨架处理器和视口引用。视口本身仍可用，此实例不可再复用。
	 */
	dispose() {
		// 1. 清空所有数组
		this.geometryArr = [];
		this.imagesArr = [];
		this.materialsArr = [];
		this.textureArr = [];
		this.skeletonsArr = [];

		// 2. 清空所有映射
		this.geometryMap.clear();
		this.imagesMap.clear();
		this.materialsMap.clear();
		this.textureMap.clear();

		// 3. 销毁 loader 和骨架处理器
		if (this.loader) {
			this.loader = null as any; // 清空引用
		}

		if (this.skeletonClass) {
			this.skeletonClass.clear(); // 清除骨架数据
			this.skeletonClass = null as any; // 清空引用
		}

		// 4. 重置其他属性
		this.prefix_url = "";
		this.callFunNum = { value: 0 }; // 重置为初始状态
		this.totalSize = 0;

		// 5. 释放 viewer 引用（注意：不销毁 viewer，仅移除引用）
		this.viewer = null as any;
	}
}