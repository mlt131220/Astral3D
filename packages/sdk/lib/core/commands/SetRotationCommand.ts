import { Euler } from 'three';
import { Command } from './Command';
import { useDispatchSignal } from "@/hooks";
import App from "../app/App";

/**
 * 用局部欧拉角设置对象朝向，同时记录旋转顺序，支持合并连续旋转。
 */
class SetRotationCommand extends Command {
	/** 要旋转的场景对象。 */
	public object;
	/** 撤销时恢复的欧拉角及旋转顺序。 */
	public oldValue;
	/** 执行时采用的欧拉角及旋转顺序。 */
	public newValue;

	/**
	 * 分别复制旋转前后的 Euler 实例。
	 * @param object - 要更新 rotation 的对象。
	 * @param newValue - 相对父节点的目标欧拉角，各轴角度以弧度为单位。
	 * @param optionaloldValue - 撤销时恢复的局部欧拉角，传入 undefined 时取对象当前的 rotation。
	 */
	constructor(object, newValue, optionaloldValue ) {
		super();

		this.type = 'SetRotationCommand';
		this.name = `Set rotation`;
		this.updatable = true;

		this.object = object;

		if ( object !== undefined && newValue !== undefined ) {
			this.oldValue = object.rotation.clone();
			this.newValue = newValue.clone();
		}

		if ( optionaloldValue !== undefined ) {
			this.oldValue = optionaloldValue.clone();
		}
	}

	/** 复制目标欧拉角和旋转顺序，更新世界矩阵并发出 objectChanged 信号。 */
	execute() {
		this.object.rotation.copy( this.newValue );
		this.object.updateMatrixWorld( true );
		useDispatchSignal("objectChanged",this.object);
	}

	/** 恢复起始欧拉角和旋转顺序，更新世界矩阵并通知对象变化。 */
	undo() {
		this.object.rotation.copy( this.oldValue );
		this.object.updateMatrixWorld( true );
		useDispatchSignal("objectChanged",this.object);
	}

	/**
	 * 合并旋转时仅更新目标欧拉角和旋转顺序。
	 * @param command - 同一对象的后续旋转命令。
	 */
	update( command ) {
		this.newValue.copy( command.newValue );
	}

	/**
	 * 将欧拉角保存为 `[x, y, z, order]`，前三项以弧度为单位。
	 * @returns 含对象 UUID 和旋转前后欧拉角数组的命令记录。
	 */
	toJSON() {
		const output = super.toJSON();

		output.objectUuid = this.object.uuid;
		output.oldValue = this.oldValue.toArray();
		output.newValue = this.newValue.toArray();

		return output;
	}

	/**
	 * 按 UUID 查找对象，并从记录重建含旋转顺序的两组欧拉角。
	 * @param json - 保存了原朝向和目标朝向的旋转命令记录。
	 */
	fromJSON( json ) {
		super.fromJSON( json );

		this.object = App.getObjectByUuid( json.objectUuid );
		this.oldValue = new Euler().fromArray( json.oldValue );
		this.newValue = new Euler().fromArray( json.newValue );
	}
}

export { SetRotationCommand };
