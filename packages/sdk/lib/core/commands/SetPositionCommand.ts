import { Vector3 } from 'three';
import { Command } from './Command';
import { useDispatchSignal } from '@/hooks';
import App from "../app/App";

/**
 * 修改对象相对父节点的局部位置，支持将连续移动合并为一次撤销操作。
 */
class SetPositionCommand extends Command {
	/** 需要移动的场景对象。 */
	public object;
	/** 撤销时恢复的局部位置副本。 */
	public oldValue;
	/** 执行时应用的局部位置副本。 */
	public newValue;

	/**
	 * 复制起点和终点，后续修改传入的向量不会改变命令中的位置。
	 * @param object - 要更新 position 的对象。
	 * @param newValue - 父节点坐标系中的目标位置，使用场景长度单位。
	 * @param optionaloldValue - 撤销时使用的起点，默认取对象当前位置。拖动后创建命令时可传入拖动前的位置。
	 */
	constructor(object, newValue, optionaloldValue? ) {
		super();

		this.type = 'SetPositionCommand';
		this.name = `Set position`;
		this.updatable = true;
		this.object = object;
		if ( object !== undefined && newValue !== undefined ) {
			this.oldValue = object.position.clone();
			this.newValue = newValue.clone();
		}

		if ( optionaloldValue !== undefined ) {
			this.oldValue = optionaloldValue.clone();
		}
	}

	/** 将目标位置复制到 position，更新对象及子级的世界矩阵并发出 objectChanged 信号。 */
	execute() {
		this.object.position.copy( this.newValue );
		this.object.updateMatrixWorld( true );
		useDispatchSignal("objectChanged",this.object)
	}

	/** 将对象移回记录的起点，更新世界矩阵并通知对象变化。 */
	undo() {
		this.object.position.copy( this.oldValue );
		this.object.updateMatrixWorld( true );
		useDispatchSignal("objectChanged",this.object);
	}

	/**
	 * 仅复制最新终点，保留原起点。
	 * @param command - 同一对象的后续位置命令。
	 */
	update( command ) {
		this.newValue.copy( command.newValue );
	}

	/**
	 * 按 x、y、z 顺序保存两个局部位置。
	 * @returns 含对象 UUID、起点和终点坐标数组的命令记录。
	 */
	toJSON() {
		const output = super.toJSON();

		output.objectUuid = this.object.uuid;
		output.oldValue = this.oldValue.toArray();
		output.newValue = this.newValue.toArray();

		return output;
	}

	/**
	 * 按 UUID 定位对象，并从坐标数组重建两个位置向量。
	 * @param json - 含移动前后局部坐标的位置命令记录。
	 */
	fromJSON( json ) {
		super.fromJSON( json );
		this.object = App.getObjectByUuid( json.objectUuid );
		this.oldValue = new Vector3().fromArray( json.oldValue );
		this.newValue = new Vector3().fromArray( json.newValue );
	}
}

export { SetPositionCommand };
