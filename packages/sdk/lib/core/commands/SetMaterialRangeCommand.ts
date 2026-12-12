import { Command } from './Command';
import { useDispatchSignal } from "@/hooks";
import App from "../app/App";

/**
 * 将材质的范围属性设置为 `[下限, 上限]`，按传入顺序写入，不校验或交换端点。
 */
class SetMaterialRangeCommand extends Command {
	/** 提供目标材质并接收对象变更通知的场景对象。 */
	public object;
	/** 执行和撤销时修改的材质实例。 */
	public material;
	/** 初始范围的浅拷贝，属性不存在时为 undefined。 */
	public oldValue;
	/** 按下限、上限排列的目标范围。 */
	public newValue;
	/** 存储范围数组的材质属性名。 */
	public attributeName;

	/**
	 * 复制原范围并保存两个新端点。端点单位由目标属性决定。
	 * @param object - 持有目标材质的对象。
	 * @param attributeName - 材质上已有的可迭代范围属性名。
	 * @param newMinValue - 写入数组第一个位置的下限。
	 * @param newMaxValue - 写入数组第二个位置的上限。
	 * @param materialSlot - 多材质对象中的槽位索引，从 0 开始，单材质时忽略。
	 */
	constructor(object, attributeName, newMinValue, newMaxValue, materialSlot ) {
		super();

		this.type = 'SetMaterialRangeCommand';
		this.name = `Set material.${attributeName}`;
		this.updatable = true;

		this.object = object;
		this.material = App.getObjectMaterial( object, materialSlot );

		this.oldValue = ( this.material !== undefined && this.material[ attributeName ] !== undefined ) ? [ ...this.material[ attributeName ] ] : undefined;
		this.newValue = [ newMinValue, newMaxValue ];

		this.attributeName = attributeName;
	}

	/** 写入新范围的副本，标记材质需要更新并通知对象和材质变化。 */
	execute() {
		this.material[ this.attributeName ] = [ ...this.newValue ];
		this.material.needsUpdate = true;

		useDispatchSignal("objectChanged",this.object);
		useDispatchSignal("materialChanged",this.material);
	}

	/**
	 * 将原范围的副本写回材质，并通知对象和材质更新。
	 * @throws 未记录原范围时，展开旧值会抛出 TypeError。
	 */
	undo() {
		this.material[ this.attributeName ] = [ ...this.oldValue ];
		this.material.needsUpdate = true;

		useDispatchSignal("objectChanged",this.object);
		useDispatchSignal("materialChanged",this.material);
	}

	/**
	 * 复制最新端点，保留首次修改前的范围。
	 * @param cmd - 对同一材质范围属性的后续命令。
	 */
	update( cmd ) {
		this.newValue = [ ...cmd.newValue ];
	}

	/**
	 * 分别复制新旧范围，记录中不含材质槽位。
	 * @returns 含对象 UUID、属性名和两组范围数组的记录。
	 * @throws 原范围为 undefined 时，展开旧值会抛出 TypeError。
	 */
	toJSON() {
		const output = super.toJSON();

		output.objectUuid = this.object.uuid;
		output.attributeName = this.attributeName;
		output.oldValue = [ ...this.oldValue ];
		output.newValue = [ ...this.newValue ];

		return output;
	}

	/**
	 * 恢复所属对象、属性名和范围副本。该方法不会重新绑定 material。
	 * @param json - 保存了原范围和目标范围的命令记录。
	 */
	fromJSON( json ) {
		super.fromJSON( json );

		this.attributeName = json.attributeName;
		this.oldValue = [ ...json.oldValue ];
		this.newValue = [ ...json.newValue ];
		this.object = App.getObjectByUuid( json.objectUuid );
	}
}

export { SetMaterialRangeCommand };
