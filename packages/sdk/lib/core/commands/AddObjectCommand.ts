import { Command } from './Command';
import { ObjectLoader } from '../loader/ObjectLoader';
import App from "../app/App";

/**
 * 将对象及其子级添加到当前场景根节点，支持撤销和重做。
 */
class AddObjectCommand extends Command {
	/** 执行和撤销时操作的同一个对象。 */
	public object;

	/**
	 * 保存对象引用，执行时才将对象加入场景。
	 * @param object - 要加入场景的对象，撤销时不会恢复它原来的父节点。
	 */
	constructor( object ) {
		super();

		this.type = 'AddObjectCommand';
		this.object = object;
		if ( object !== undefined ) {
			this.name = `Add object`;
		}
	}

	/** 通过 App 注册对象及其资源，并选中该对象。 */
	execute() {
		App.addObject(this.object);
		App.select(this.object);
	}

	/** 从场景移除该对象并取消当前选择。 */
	undo() {
		App.removeObject( this.object );
		App.deselect();
	}

	/**
	 * 序列化对象及其子级，以便对象离开场景后仍可重建。
	 * @returns 含命令信息和对象完整序列化数据的历史记录。
	 */
	toJSON() {
		const output = super.toJSON();
		output.object = this.object.toJSON();
		return output;
	}

	/**
	 * 优先复用场景中 UUID 相同的对象，找不到时用 ObjectLoader 重建对象。
	 * @param json - 包含对象序列化数据的添加命令记录。
	 */
	fromJSON( json ) {
		super.fromJSON( json );
		this.object = App.getObjectByUuid( json.object.object.uuid );

		if ( this.object === undefined ) {
			const loader = new ObjectLoader();
			this.object = loader.parse( json.object );
		}
	}
}

export { AddObjectCommand };
