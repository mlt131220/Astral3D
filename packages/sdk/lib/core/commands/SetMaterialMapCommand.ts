import { Command } from './Command';
import { ObjectLoader } from '../loader/ObjectLoader';
import { useDispatchSignal } from "@/hooks";
import App from "../app/App";

/**
 * 替换或清空材质的贴图属性。执行时会对原纹理调用 dispose，即使其他材质也在使用它。
 */
class SetMaterialMapCommand extends Command {
	/** 用于选取材质和记录 UUID 的场景对象。 */
	public object;
	private material;
	private oldMap;
	private newMap;
	private mapName;

	/**
	 * 绑定目标材质并保留原贴图引用。
	 * @param object - 持有目标材质的场景对象。
	 * @param mapName - 材质上的贴图属性名，例如 map 或 normalMap。
	 * @param newMap - 要绑定的纹理，传入 null 可移除贴图。
	 * @param materialSlot - 材质数组中从 0 开始的索引，单材质时忽略。
	 */
	constructor( object, mapName, newMap, materialSlot ) {
		super();

		this.type = 'SetMaterialMapCommand';
		this.name = `Set material.${mapName}`;

		this.object = object;
		this.material = App.getObjectMaterial( object, materialSlot );

		this.oldMap = ( object !== undefined ) ? this.material[ mapName ] : undefined;
		this.newMap = newMap;

		this.mapName = mapName;
	}

	/** 释放原贴图的渲染资源，写入新贴图并标记材质需要更新，随后发出 materialChanged 信号。 */
	execute() {
		if ( this.oldMap !== null && this.oldMap !== undefined ) this.oldMap.dispose();

		this.material[ this.mapName ] = this.newMap;
		this.material.needsUpdate = true;
		
		useDispatchSignal("materialChanged",this.material)
	}

	/** 恢复原贴图引用，标记并通知材质更新。撤销不会对新贴图调用 dispose。 */
	undo() {
		this.material[ this.mapName ] = this.oldMap;
		this.material.needsUpdate = true;

		useDispatchSignal("materialChanged",this.material)
	}

	/**
	 * 序列化纹理、关联图像和 sourceFile，缺失的贴图记为 null。记录中不含材质槽位。
	 * @returns 包含对象 UUID、贴图属性名和两份贴图数据的记录。
	 */
	toJSON() {
		const output = super.toJSON();

		output.objectUuid = this.object.uuid;
		output.mapName = this.mapName;
		output.newMap = serializeMap( this.newMap );
		output.oldMap = serializeMap( this.oldMap );

		return output;

		// serializes a map (THREE.Texture)

		function serializeMap( map ) {

			if ( map === null || map === undefined ) return null;

			const meta = {
				geometries: {},
				materials: {},
				textures: {},
				images: {}
			};

			const json = map.toJSON( meta );
			const images = extractFromCache( meta.images );
			if ( images.length > 0 ) json.images = images;
			json.sourceFile = map.sourceFile;

			return json;

		}

		// Note: The function 'extractFromCache' is copied from Object3D.toJSON()

		// extract data from the cache hash
		// remove metadata on each item
		// and return as array
		function extractFromCache( cache ) {

			const values:any = [];
			for ( const key in cache ) {

				const data = cache[ key ];
				delete data.metadata;
				values.push( data );

			}

			return values;
		}
	}

	/**
	 * 按 UUID 恢复对象并解析纹理，将 null 贴图还原为 undefined。材质引用沿用构造时的值。
	 * @param json - 包含贴图属性名和新旧纹理数据的命令记录。
	 */
	fromJSON( json ) {
		super.fromJSON( json );

		this.object = App.getObjectByUuid( json.objectUuid );
		this.mapName = json.mapName;
		this.oldMap = parseTexture( json.oldMap );
		this.newMap = parseTexture( json.newMap );

		function parseTexture( json ) {
			let map;
			if ( json !== null ) {
				const loader = new ObjectLoader();
				const images = loader.parseImages( json.images,()=>{} );
				const textures = loader.parseTextures( [ json ], images );
				map = textures[ json.uuid ];
				map.sourceFile = json.sourceFile;
			}

			return map;
		}
	}
}

export { SetMaterialMapCommand };
