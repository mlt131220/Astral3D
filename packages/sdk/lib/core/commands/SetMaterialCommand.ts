import { Command } from './Command';
import { ObjectLoader } from '../loader/ObjectLoader';
import {useDispatchSignal} from "@/hooks";
import { serializeMaterial } from "@/utils/scene/blending";
import App from "../app/App";

/**
 * 替换对象的单个材质或材质数组中的一个槽位，保留原材质引用用于撤销。
 */
class SetMaterialCommand extends Command {
	private object;
	private materialSlot;
	private oldMaterial;
	private newMaterial;

	/**
	 * 读取即将换下的材质，不复制材质实例。
	 * @param object - 持有待替换材质的场景对象。
	 * @param newMaterial - 执行时绑定到对象的新材质。
	 * @param materialSlot - 材质数组中从 0 开始的槽位。省略时读写整个 material 属性，适用于单材质对象。
	 */
	constructor(object, newMaterial, materialSlot? ) {
		super();

		this.type = 'SetMaterialCommand';
		this.name = 'Set new material';

		this.object = object;
		this.materialSlot = materialSlot;

		this.oldMaterial = App.getObjectMaterial( object, materialSlot );
		this.newMaterial = newMaterial;
	}

	/** 按混合模式调整新材质的预乘透明度设置，绑定材质并发出 materialChanged 信号。 */
	execute() {
		App.setObjectMaterial( this.object, this.materialSlot, this.newMaterial );
		useDispatchSignal("materialChanged",this.newMaterial);
	}

	/** 将原材质重新绑定到同一位置，并通知监听者恢复后的材质。 */
	undo() {
		App.setObjectMaterial( this.object, this.materialSlot, this.oldMaterial );
		useDispatchSignal("materialChanged",this.oldMaterial);
	}

	/**
	 * 按用户配置的预乘透明度序列化两个材质。记录中不含材质槽位。
	 * @returns 含对象 UUID 和新旧材质数据的命令记录。
	 */
	toJSON() {
		const output = super.toJSON();
		output.objectUuid = this.object.uuid;
		output.oldMaterial = serializeMaterial(this.oldMaterial);
		output.newMaterial = serializeMaterial(this.newMaterial);
		return output;
	}

	/**
	 * 按 UUID 定位对象，从图像、纹理和材质数据重建两个材质。槽位沿用构造时的值。
	 * @param json - 含 oldMaterial 和 newMaterial 数据的替换记录。
	 */
	fromJSON( json ) {
		super.fromJSON( json );

		this.object = App.getObjectByUuid( json.objectUuid );
		this.oldMaterial = parseMaterial( json.oldMaterial );
		this.newMaterial = parseMaterial( json.newMaterial );

		function parseMaterial( json ) {
			const loader = new ObjectLoader();
			//@ts-ignore
			const images = loader.parseImages( json.images );
			const textures = loader.parseTextures( json.textures, images );
			const materials = loader.parseMaterials( [ json ], textures );
			return materials[ json.uuid ];
		}
	}
}

export { SetMaterialCommand };
