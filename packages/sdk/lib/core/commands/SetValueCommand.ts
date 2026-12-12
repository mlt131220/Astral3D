import { Command } from './Command';
import { useDispatchSignal } from "@/hooks";
import App from "../app/App";

/**
 * 通过直接赋值修改场景对象的单个属性。对象类型的值按引用保存，后续原地修改也会影响撤销结果。
 */
class SetValueCommand extends Command {
	/** 直接持有目标属性的场景对象。 */
	public object;
	/** 用于读写对象属性的键。 */
	public attributeName;
	/** 首次修改前的属性值。 */
	public oldValue;
	/** 下次执行时写入的属性值。 */
	public newValue;

	/**
	 * 读取当前属性值并保存待写入的值。
	 * @param object - 要修改的场景对象。
	 * @param attributeName - 对象上的属性名，不解析点分路径。
	 * @param newValue - 直接赋给该属性的新值。
	 */
	constructor(object, attributeName, newValue) {

		super();

		this.type = 'SetValueCommand';
		this.name = `Set ${attributeName}`;
		this.updatable = true;

		this.object = object;
		this.attributeName = attributeName;
		this.oldValue = ( object !== undefined ) ? object[ attributeName ] : undefined;
		this.newValue = newValue;
	}

	/** 写入属性并发出 objectChanged 和 sceneGraphChanged 信号。 */
	execute() {
		this.object[ this.attributeName ] = this.newValue;
		useDispatchSignal("objectChanged",this.object);
		useDispatchSignal("sceneGraphChanged");
	}

	/** 写回旧值并通知对象和场景树更新。原先不存在的属性会被赋值为 undefined。 */
	undo() {
		this.object[ this.attributeName ] = this.oldValue;
		useDispatchSignal("objectChanged",this.object);
		useDispatchSignal("sceneGraphChanged");
	}

	/**
	 * 合并连续修改，只替换待写入的值。
	 * @param cmd - 针对同一对象和属性的后续命令。
	 */
	update( cmd ) {
		this.newValue = cmd.newValue;
	}

	/**
	 * 将新旧属性值直接放入记录，不执行深拷贝。
	 * @returns 含对象 UUID、属性名和新旧值的命令记录。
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
	 * 按 UUID 查找对象，并从记录中读取属性名和新旧值。
	 * @param json - 保存了对象属性变更的命令记录。
	 */
	fromJSON( json ) {
		super.fromJSON( json );

		this.attributeName = json.attributeName;
		this.oldValue = json.oldValue;
		this.newValue = json.newValue;
		this.object = App.getObjectByUuid( json.objectUuid );
	}
}

export { SetValueCommand };
