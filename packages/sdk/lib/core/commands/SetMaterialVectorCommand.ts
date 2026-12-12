import { Command } from './Command';
import { useDispatchSignal } from "@/hooks";
import App from "../app/App";

/** 根据点分路径定位材质的向量属性，用分量数组原地更新向量。 */
class SetMaterialVectorCommand extends Command {
	/** 构造时用于选取材质的场景对象。 */
	public object;
	private material;
	private oldValue;
	private newValue;
	private attributeName;

	/**
	 * 将原向量转为数组，保留目标数组的引用。
	 * @param object - 持有目标材质的场景对象。
	 * @param attributeName - 相对于材质的点分路径，末端属性需支持 toArray 和 fromArray。
	 * @param newValue - 按目标向量分量顺序排列的数值数组。
	 * @param materialSlot - 多材质对象中的槽位索引，从 0 开始，单材质时忽略。
	 */
	constructor(object, attributeName, newValue, materialSlot) {
		super();

		this.type = 'SetMaterialColorCommand';
		this.name = `Set material.${attributeName}`;
		this.updatable = true;

		this.object = object;
		this.material = App.getObjectMaterial( object, materialSlot );

		this.attributeName = attributeName;

		this.oldValue = (this.material !== undefined) ? this.attribute.toArray() : undefined;
		this.newValue = newValue;
	}

	/**
	 * 从绑定的材质开始逐级读取属性路径。
	 * @returns 路径末端的属性引用，末级键不存在时为 undefined。
	 * @throws 中间属性为 null 或 undefined 时，继续读取会抛出 TypeError。
	 */
	get attribute() {
		return this.attributeName.split('.').reduce((obj, key) => obj[key], this.material);
	}

	/** 用目标数组填充原向量，并发出 materialChanged 信号。 */
	execute() {
		this.attribute.fromArray(this.newValue);
		useDispatchSignal("materialChanged",this.material)
	}

	/** 用初始分量数组恢复原向量，并通知材质更新。 */
	undo() {
		this.attribute.fromArray(this.oldValue);
		useDispatchSignal("materialChanged",this.material)
	}

	/**
	 * 仅替换目标数组引用，保留原分量和材质绑定。
	 * @param cmd - 对同一材质向量属性的后续修改命令。
	 */
	update( cmd ) {
		this.newValue = cmd.newValue;
	}

	/**
	 * 保存属性路径和分量数组。当前实现将类型写为 SetMaterialColorCommand，按类型重建时会选中颜色命令。
	 * @returns 含对象 UUID、属性路径和新旧分量数组的记录，不含材质槽位。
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
	 * 读取属性路径和分量数组，并按 UUID 恢复对象。材质引用沿用构造时的值。
	 * @param json - 包含材质向量变更数据的命令记录。
	 */
	fromJSON( json ) {
		super.fromJSON( json );

		this.object = App.getObjectByUuid( json.objectUuid );
		this.attributeName = json.attributeName;
		this.oldValue = json.oldValue;
		this.newValue = json.newValue;
	}
}

export { SetMaterialVectorCommand };
