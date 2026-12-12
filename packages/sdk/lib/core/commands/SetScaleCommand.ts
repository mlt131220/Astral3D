import { Vector3 } from 'three';
import { Command } from './Command';
import { useDispatchSignal } from "@/hooks/useSignal";
import App from "../app/App";

/**
 * 设置对象局部坐标系各轴的缩放系数，支持合并连续缩放。
 */
class SetScaleCommand extends Command {
	/** 要缩放的场景对象。 */
	public object;
	/** 撤销时恢复的三轴缩放系数副本。 */
	public oldValue;
	/** 执行时采用的三轴缩放系数副本。 */
	public newValue;

	/**
	 * 复制初始和目标缩放向量。
	 * @param object - 要更新 scale 的对象。
	 * @param newValue - 直接写入各轴的无量纲缩放系数，1 表示该轴保持原始尺寸。
	 * @param optionaloldValue - 撤销时使用的缩放系数，传入 undefined 时读取对象当前的 scale。
	 */
	constructor(object, newValue, optionaloldValue ) {
		super();

		this.type = 'SetScaleCommand';
		this.name = `Set scale`;
		this.updatable = true;

		this.object = object;

		if ( object !== undefined && newValue !== undefined ) {
			this.oldValue = object.scale.clone();
			this.newValue = newValue.clone();
		}

		if ( optionaloldValue !== undefined ) {
			this.oldValue = optionaloldValue.clone();
		}
	}

	/** 将目标系数复制到 scale，更新世界矩阵并发出 objectChanged 信号。 */
	execute() {
		this.object.scale.copy( this.newValue );
		this.object.updateMatrixWorld( true );
		useDispatchSignal("objectChanged",this.object);
	}

	/** 恢复初始缩放系数，更新世界矩阵并通知对象变化。 */
	undo() {
		this.object.scale.copy( this.oldValue );
		this.object.updateMatrixWorld( true );
		useDispatchSignal("objectChanged",this.object);
	}

	/**
	 * 复制最新缩放系数，保留首次缩放前的值。
	 * @param command - 针对同一对象的后续缩放命令。
	 */
	update( command ) {
		this.newValue.copy( command.newValue );
	}

	/**
	 * 按 x、y、z 顺序保存各轴缩放系数。
	 * @returns 含对象 UUID 和两组三轴缩放系数数组的记录。
	 */
	toJSON() {
		const output = super.toJSON();

		output.objectUuid = this.object.uuid;
		output.oldValue = this.oldValue.toArray();
		output.newValue = this.newValue.toArray();

		return output;
	}

	/**
	 * 按 UUID 查找对象，并从数组重建初始和目标缩放向量。
	 * @param json - 保存了缩放前后各轴系数的命令记录。
	 */
	fromJSON( json ) {
		super.fromJSON( json );

		this.object = App.getObjectByUuid( json.objectUuid );
		this.oldValue = new Vector3().fromArray( json.oldValue );
		this.newValue = new Vector3().fromArray( json.newValue );
	}
}

export { SetScaleCommand };
