import {Object3D} from "three";
import { Command } from './Command';
import { useDispatchSignal } from "@/hooks";
import App from "../app/App";

/**
 * 按对象 UUID 向 App.scripts 追加脚本，撤销时按引用查找脚本。
 */
class AddScriptCommand extends Command {
	private object: Object3D;
	private script: any;

	/**
	 * 保存脚本和所属对象，执行前不修改脚本列表。
	 * @param object - 挂载脚本的场景对象。
	 * @param script - 要追加的脚本实例，允许同名脚本共存。
	 */
	constructor(object:Object3D, script) {
		super();

		this.type = 'AddScriptCommand';
		this.name = 'Add script';

		this.object = object;
		this.script = script;
	}

	/** 必要时创建脚本列表，将脚本追加到末尾并发出 scriptAdded 信号。 */
	execute() {
		if (App.scripts[this.object.uuid] === undefined) {
			App.scripts[this.object.uuid] = [];
		}

		App.scripts[this.object.uuid].push(this.script);

		useDispatchSignal("scriptAdded", this.object,this.script);
	}

	/** 列表存在时移除第一个引用相同的脚本，并在查找后发出 scriptRemoved 信号。 */
	undo() {
		if (App.scripts[ this.object.uuid ] === undefined ) return;

		const index = App.scripts[ this.object.uuid ].indexOf( this.script );

		if (index !== -1) {
			App.scripts[ this.object.uuid ].splice( index, 1 );
		}

		useDispatchSignal("scriptRemoved", this.object,this.script);
	}

	/**
	 * 将脚本本身写入命令记录。
	 * @returns 包含所属对象 UUID 和脚本引用的记录。
	 */
	toJSON() {
		const output = super.toJSON();

		output.objectUuid = this.object.uuid;
		output.script = this.script;

		return output;
	}

	/**
	 * 按 UUID 查找所属对象，直接使用记录中的脚本，不在现有列表中匹配实例。
	 * @param json - 包含对象 UUID 和脚本数据的添加命令记录。
	 */
	fromJSON(json) {
		super.fromJSON( json );

		this.script = json.script;
		this.object = App.getObjectByUuid(json.objectUuid) as Object3D;
	}
}

export { AddScriptCommand };
