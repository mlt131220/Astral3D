import { Command } from './Command';
import { useDispatchSignal } from "@/hooks";
import App from "../app/App";

/**
 * 更改场景对象的 UUID，不会同步迁移以旧 UUID 为键的脚本等数据。
 */
class SetUuidCommand extends Command {
	/** 要更换 UUID 的对象。 */
	public object;
	/** 撤销时恢复的原 UUID。 */
	public oldValue;
	/** 执行时写入的目标 UUID。 */
	public newValue;

	/**
	 * 记录对象当前的 UUID 及目标值。
	 * @param object - 要更新标识的场景或场景对象。
	 * @param newValue - 新的 UUID 字符串，调用方负责保证唯一性。
	 */
	constructor(object, newValue ) {
		super();

		this.type = 'SetUuidCommand';
		this.name = `Update uuid`;

		this.object = object;

		this.oldValue = ( object !== undefined ) ? object.uuid : undefined;
		this.newValue = newValue;

	}

	/** 写入新 UUID，通知对象和场景树发生变化。 */
	execute() {
		this.object.uuid = this.newValue;
		useDispatchSignal("objectChanged",this.object);
		useDispatchSignal("sceneGraphChanged");
	}

	/** 恢复原 UUID，通知对象和场景树发生变化。 */
	undo() {
		this.object.uuid = this.oldValue;
		useDispatchSignal("objectChanged",this.object);
		useDispatchSignal("sceneGraphChanged");
	}

	/**
	 * 记录可用于定位对象的两个标识。
	 * @returns 含原 UUID 和目标 UUID 的命令记录。
	 */
	toJSON() {
		const output = super.toJSON();
		output.oldValue = this.oldValue;
		output.newValue = this.newValue;

		return output;
	}

	/**
	 * 先用原 UUID 查找对象，找不到时再用新 UUID 查找。
	 * @param json - 保存了新旧 UUID 的命令记录。
	 */
	fromJSON( json ) {
		super.fromJSON( json );

		this.oldValue = json.oldValue;
		this.newValue = json.newValue;
		this.object = App.getObjectByUuid( json.oldValue );

		if ( this.object === undefined ) {
			this.object = App.getObjectByUuid( json.newValue );
		}
	}
}

export { SetUuidCommand };
