import { Command } from './Command';
import { useDispatchSignal } from "@/hooks";
import App from "../app/App";

/**
 * 用 RGB 整数原地修改材质的颜色属性。共享材质的所有对象都会受到影响。
 */
class SetMaterialColorCommand extends Command {
	/** 构造时提供材质的场景对象。 */
	public object;
	/** 执行和撤销时直接修改的材质实例。 */
	public material;
	/** 通过 getHex 读取的初始颜色值。 */
	public oldValue;
	/** 要传给 setHex 的目标颜色值。 */
	public newValue;
	/** 材质上的颜色属性名。 */
	public attributeName;

	/**
	 * 选定材质并保存颜色的初始整数值。
	 * @param object - 持有目标材质的场景对象。
	 * @param attributeName - 材质上的 Color 属性名，例如 color 或 emissive。
	 * @param newValue - 目标颜色的 RGB 整数，例如 `0xff6600`。
	 * @param materialSlot - 多材质对象的材质索引，从 0 开始，单材质时忽略。
	 */
	constructor(object, attributeName, newValue, materialSlot ) {
		super();

		this.type = 'SetMaterialColorCommand';
		this.name = `Set material.${attributeName}`;
		this.updatable = true;

		this.object = object;
		this.material = (this.object !== undefined) ? App.getObjectMaterial(object, materialSlot) : undefined;

		this.oldValue = (this.material !== undefined) ? this.material[attributeName].getHex() : undefined;
		this.newValue = newValue;

		this.attributeName = attributeName;
	}

	/** 将目标值写入现有颜色实例并发出 materialChanged 信号。 */
	execute() {
		this.material[ this.attributeName ].setHex( this.newValue );
		useDispatchSignal("materialChanged",this.material);
	}

	/** 用初始整数值还原材质颜色并通知材质更新。 */
	undo() {
		this.material[ this.attributeName ].setHex( this.oldValue );
		useDispatchSignal("materialChanged",this.material);
	}

	/**
	 * 仅替换目标颜色，沿用当前命令绑定的材质。
	 * @param cmd - 对同一材质颜色属性的后续命令。
	 */
	update( cmd ) {
		this.newValue = cmd.newValue;
	}

	/**
	 * 保存颜色的整数值，不记录材质实例或槽位。
	 * @returns 含对象 UUID、颜色属性名和新旧 RGB 整数的记录。
	 */
	toJSON() {
		const output = super.toJSON();

		output.objectUuid = this.object.uuid;
		output.attributeName = this.attributeName;
		output.oldValue = this.oldValue;
		output.newValue = this.newValue;

		return output;
	}

	/**
	 * 恢复对象引用、属性名和颜色值。该方法不会重新绑定 material，执行前需确保材质引用正确。
	 * @param json - 保存了材质颜色变更的命令记录。
	 */
	fromJSON( json ) {
		super.fromJSON( json );

		this.object = App.getObjectByUuid( json.objectUuid );
		this.attributeName = json.attributeName;
		this.oldValue = json.oldValue;
		this.newValue = json.newValue;
	}
}

export { SetMaterialColorCommand };
