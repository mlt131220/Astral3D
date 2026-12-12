import {Scene} from "three";
import { Command } from './Command';
import { SetUuidCommand } from './SetUuidCommand';
import { SetValueCommand } from './SetValueCommand';
import { AddObjectCommand } from './AddObjectCommand';
import {useSignal} from "@/hooks";
import App from "../app/App";

const {setActive,dispatch} = useSignal();

/**
 * 用一组可整体撤销的命令导入场景的 UUID、名称、userData 和子节点。当前场景原有的子节点会保留。
 */
class SetSceneCommand extends Command {
	private cmdArray: any[];
	/**
	 * 通过 JSON 复制 userData，并立即从末尾逐个取出源场景的子节点，生成添加命令。
	 * @param scene - 待导入的源场景，构造结束后其 children 数组为空。
	 * @throws 若 userData 包含循环引用等无法序列化的数据，JSON 序列化会抛出异常。
	 */
	constructor(scene:Scene) {
		super();

		this.type = 'SetSceneCommand';
		this.name = 'Set scene';

		this.cmdArray = [];

		if (scene !== undefined) {
			this.cmdArray.push( new SetUuidCommand(App.scene, scene.uuid));
			this.cmdArray.push( new SetValueCommand(App.scene, 'name', scene.name));
			this.cmdArray.push( new SetValueCommand(App.scene, 'userData', JSON.parse(JSON.stringify(scene.userData))));

			while ( scene.children.length > 0 ) {
				const child = scene.children.pop();
				this.cmdArray.push(new AddObjectCommand(child));
			}
		}
	}

	/** 更新当前场景属性，按源列表的逆序追加子节点，完成后统一发出 sceneGraphChanged 信号。 */
	execute() {
		setActive("sceneGraphChanged",false);

		for (let i = 0; i < this.cmdArray.length; i++) {
			this.cmdArray[i].execute();
		}

		setActive("sceneGraphChanged",true);
		dispatch("sceneGraphChanged");
	}

	/** 逆序撤销子命令，移除导入对象并还原当前场景的属性。源场景的子级列表仍为空。 */
	undo() {
		setActive("sceneGraphChanged",false);

		for (let i = this.cmdArray.length - 1; i >= 0; i--) {
			this.cmdArray[i].undo();
		}

		setActive("sceneGraphChanged",true);
		dispatch("sceneGraphChanged");
	}

	/**
	 * 按执行顺序序列化各个子命令。
	 * @returns 含命令信息和子命令记录数组 cmds 的对象。
	 */
	toJSON() {
		const output = super.toJSON();

		const cmds:string[] = [];
		for ( let i = 0; i < this.cmdArray.length; i ++ ) {
			cmds.push(this.cmdArray[ i ].toJSON());
		}

		output.cmds = cmds;

		return output;
	}

	/**
	 * 按类型从 window 获取构造器，还原子命令并追加到已有命令列表。
	 * @param json - 含有序子命令数组 cmds 的场景导入记录。
	 * @throws window 上没有对应类型的可用构造器时，无法实例化子命令。
	 */
	fromJSON(json) {
		super.fromJSON( json );

		const cmds = json.cmds;
		for ( let i = 0; i < cmds.length; i ++ ) {
			// @ts-ignore
			const cmd = new window[cmds[i].type]();	// 创建类型为“json.type”的新对象
			cmd.fromJSON(cmds[i]);
			this.cmdArray.push(cmd);
		}
	}
}

export { SetSceneCommand };
