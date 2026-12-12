import { Object3D } from 'three';
import { Command } from './Command';
import { useDispatchSignal } from "@/hooks";
import App from "../app/App";

/**
 * 修改脚本的单个属性。历史记录合并同一对象、同一脚本和同一属性的连续修改时不限制时间间隔。
 */
class SetScriptValueCommand extends Command {
	private object: Object3D;
	private script: IScript.IStruct;
	private attributeName: string;
	private oldValue: any;
	private newValue: string;

	/**
	 * 记录脚本属性当前值，供撤销时恢复。
	 * @param object - 脚本所属的场景对象。
	 * @param script - 该对象在 App.scripts 中的脚本实例。
	 * @param attributeName - 脚本上直接读写的属性名。
	 * @param newValue - 执行时写入属性的字符串。
	 */
	constructor(object:Object3D, script:IScript.IStruct, attributeName:string, newValue:string) {
		super();

		this.type = 'SetScriptValueCommand';
		this.name = `Set script.${attributeName}`;
		this.updatable = true;

		this.object = object;
		this.script = script;

		this.attributeName = attributeName;
		this.oldValue = ( script !== undefined ) ? script[ this.attributeName ] : undefined;
		this.newValue = newValue;
	}

	/** 写入新值并通过 scriptChanged 通知监听者属性名、所属对象和脚本。 */
	execute() {
		this.script[this.attributeName] = this.newValue;

		useDispatchSignal("scriptChanged",this.attributeName,this.object,this.script);
	}

	/** 恢复首次修改前的属性值并发出 scriptChanged 信号。 */
	undo() {
		this.script[this.attributeName] = this.oldValue;

		useDispatchSignal("scriptChanged",this.attributeName,this.object,this.script);
	}

	/**
	 * 仅替换待写入的值，保留首次修改前的值。
	 * @param cmd - 对同一脚本属性的后续修改命令。
	 */
	update(cmd) {
		this.newValue = cmd.newValue;
	}

	/**
	 * 按引用查找脚本在当前列表中的索引。
	 * @returns 含对象 UUID、脚本索引、属性名和新旧值的记录，找不到脚本时索引为 -1。
	 * @throws 所属对象没有脚本列表时抛出 TypeError。
	 */
	toJSON() {
		const output = super.toJSON();

		output.objectUuid = this.object.uuid;
		output.index = App.scripts[this.object.uuid].indexOf(this.script);
		output.attributeName = this.attributeName;
		output.oldValue = this.oldValue;
		output.newValue = this.newValue;

		return output;
	}

	/**
	 * 按对象 UUID 和记录的索引重新关联脚本，恢复时需保持脚本顺序一致。
	 * @param json - 包含脚本位置和属性改动的命令记录。
	 * @throws 所属对象没有脚本列表时抛出 TypeError。
	 */
	fromJSON(json) {
		super.fromJSON(json);

		this.oldValue = json.oldValue;
		this.newValue = json.newValue;
		this.attributeName = json.attributeName;
		this.object = App.getObjectByUuid(json.objectUuid) as Object3D;
		this.script = App.scripts[json.objectUuid][json.index];
	}
}

export { SetScriptValueCommand };
