import {Object3D} from "three";
import { Command } from './Command';
import { useDispatchSignal } from "@/hooks";
import App from "../app/App";

/**
 * 按脚本名称记录首个匹配位置。执行时按索引移除，撤销时插回传入的脚本。
 */
class RemoveScriptCommand extends Command {
	private object: Object3D;
	private script: any;
	private index: number = -1;

	/**
	 * 在对象已有的脚本列表中定位要删除的条目。
	 * @param object - 已在 App.scripts 中登记脚本列表的场景对象。
	 * @param script - 要删除的脚本，应传入首个同名条目以便撤销时还原原实例。
	 * @throws 对象和脚本均已传入但脚本列表不存在时抛出 TypeError。
	 */
	constructor(object:Object3D, script) {
		super();

		this.type = 'RemoveScriptCommand';
		this.name = 'Remove script';

		this.object = object;
		this.script = script;
		if (this.object && this.script) {
			this.index = App.scripts[this.object.uuid].findIndex((i) => i.name === this.script.name);
		}
	}

	/** 列表存在时按记录的索引删除脚本。未匹配到名称时仍会发出 scriptRemoved 信号。 */
	execute() {
		if (App.scripts[ this.object.uuid ] === undefined) return;

		if (this.index !== -1) {
			App.scripts[this.object.uuid].splice( this.index, 1 );
		}

		useDispatchSignal("scriptRemoved",this.object,this.script);
	}

	/** 必要时创建列表，按原索引插入脚本并发出 scriptAdded 信号。索引为 -1 时按 splice 规则插入。 */
	undo() {
		if (App.scripts[ this.object.uuid ] === undefined) {
			App.scripts[ this.object.uuid ] = [];
		}

		App.scripts[this.object.uuid].splice(this.index, 0, this.script);

		useDispatchSignal("scriptAdded",this.object,this.script);
	}

	/**
	 * 保存撤销删除所需的脚本及位置。
	 * @returns 含所属对象 UUID、脚本引用和构造时索引的记录。
	 */
	toJSON() {
		const output = super.toJSON();

		output.objectUuid = this.object.uuid;
		output.script = this.script;
		output.index = this.index;

		return output;
	}

	/**
	 * 关联场景中的所属对象并沿用记录中的索引，不再按名称查找。
	 * @param json - 包含脚本及删除位置的命令记录。
	 */
	fromJSON(json) {
		super.fromJSON( json );

		this.script = json.script;
		this.index = json.index;
		this.object = App.getObjectByUuid(json.objectUuid) as Object3D;
	}
}

export { RemoveScriptCommand };
