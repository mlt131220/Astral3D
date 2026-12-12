import { Command } from './Command';
import { ObjectLoader } from '../loader/ObjectLoader';
import App from "../app/App";

/**
 * 移除场景对象，保留原父节点和子级顺序以便撤销。
 */
class RemoveObjectCommand extends Command {
	/** 待移除的场景对象。 */
	public object;
	/** 撤销时重新挂载对象的父节点。 */
	public parent;
	/** 对象在原父节点的 children 数组中的索引，从 0 开始。 */
	public index;

	/**
	 * 记录对象当前的父节点及插入位置。
	 * @param object - 已挂载且由场景管理的对象。
	 * @throws 若对象的 parent 为 null，读取子级列表时会抛出 TypeError。
	 */
	constructor( object ) {
		super();

		this.type = 'RemoveObjectCommand';
		this.name = 'Remove object';

		this.object = object;
		this.parent = ( object !== undefined ) ? object.parent : undefined;
		if ( this.parent !== undefined ) {
			this.index = this.parent.children.indexOf( this.object );
		}
	}

	/** 通过 App 移除对象并取消当前选择。App 会跳过标有 ignore 的对象。 */
	execute() {
		App.removeObject( this.object );
		App.deselect();
	}

	/** 将对象插回原父节点记录的位置并选中它。 */
	undo() {
		App.addObject( this.object, this.parent, this.index );
		App.select( this.object );
	}

	/**
	 * 保存被移除对象的内容及其在场景中的原位置。
	 * @returns 包含对象数据、父节点 UUID 和子级索引的命令记录。
	 */
	toJSON() {
		const output = super.toJSON();
		output.object = this.object.toJSON();
		output.index = this.index;
		output.parentUuid = this.parent.uuid;

		return output;
	}

	/**
	 * 按 UUID 查找父节点和对象。找不到父节点时使用当前场景，找不到对象时从记录重建。
	 * @param json - 保存了对象及其原位置的移除命令记录。
	 */
	fromJSON( json ) {
		super.fromJSON( json );

		this.parent = App.getObjectByUuid( json.parentUuid );
		if ( this.parent === undefined ) {
			this.parent = App.scene;
		}

		this.index = json.index;
		this.object = App.getObjectByUuid( json.object.object.uuid );

		if ( this.object === undefined ) {
			const loader = new ObjectLoader();
			this.object = loader.parse( json.object );
		}
	}
}

export { RemoveObjectCommand };
