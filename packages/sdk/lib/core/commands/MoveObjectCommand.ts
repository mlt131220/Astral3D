import { Command } from './Command';
import { useDispatchSignal } from "@/hooks";
import App from "../app/App";

/**
 * 调整对象的父节点或同级顺序。移动保留局部变换，换父节点后世界变换可能改变。
 */
class MoveObjectCommand extends Command {
    /** 需要移动的对象。 */
    public object;
    /** 移动前的父节点。 */
    public oldParent;
    /** 对象在原父节点中的子级索引，从 0 开始。 */
    public oldIndex;
    /** 移动后的父节点，可以与原父节点相同。 */
    public newParent;
    /** 移除对象后在目标子级列表中的插入索引，从 0 开始。 */
    public newIndex;
    /** 构造时用于确定插入位置的后继节点，历史记录仅保存计算出的索引。 */
    public newBefore;

	/**
	 * 记录原位置并计算目标索引。同级后移时会扣除移出对象留下的位置。
	 * @param object - 已挂载到父节点的对象。
	 * @param newParent - 接收对象的目标父节点。
	 * @param newBefore - 要紧跟在对象之后的目标子节点，传入 undefined 时追加到末尾。
	 * @throws 若对象的 parent 为 null，读取原位置时会抛出 TypeError。
	 */
	constructor(object, newParent, newBefore ) {
		super();

		this.type = 'MoveObjectCommand';
		this.name = 'Move object';

		this.object = object;
		this.oldParent = ( object !== undefined ) ? object.parent : undefined;
		this.oldIndex = ( this.oldParent !== undefined ) ? this.oldParent.children.indexOf( this.object ) : undefined;
		this.newParent = newParent;

		if ( newBefore !== undefined ) {
			this.newIndex = ( newParent !== undefined ) ? newParent.children.indexOf( newBefore ) : undefined;
		} else {
			this.newIndex = ( newParent !== undefined ) ? newParent.children.length : undefined;
		}

		if ( this.oldParent === this.newParent && this.newIndex > this.oldIndex ) {
			this.newIndex--;
		}

		this.newBefore = newBefore;
	}

	/** 从原父节点移出对象，插入目标位置并通知场景树更新。 */
	execute() {
		this.oldParent.remove(this.object);

        /** 放置到新组下时不改变世界坐标 **/
        // this.newParent.updateWorldMatrix(true, false);
        // const _m1 = new Matrix4();
        // _m1.copy(this.newParent.matrixWorld).invert();
        // if (this.object.parent !== null) {
        //     this.object.parent.updateWorldMatrix( true, false );
        //     _m1.multiply( this.object.parent.matrixWorld );
        // }
        // this.object.applyMatrix4( _m1 );
        /** 放置到新组下时不改变世界坐标 End **/

        const children = this.newParent.children;
		children.splice( this.newIndex, 0, this.object );
		this.object.parent = this.newParent;

        /** 放置到新组下时不改变世界坐标 **/
        // this.object.updateWorldMatrix( false, true );
        /** 放置到新组下时不改变世界坐标 End **/

		this.object.dispatchEvent({ type: 'added' });
        useDispatchSignal("sceneGraphChanged");
	}

	/** 将对象移回原父节点的原索引并通知场景树更新。 */
	undo() {
		this.newParent.remove(this.object);

        /** 撤销时不改变世界坐标 **/
        // this.oldParent.updateWorldMatrix(true, false);
        // const _m1 = new Matrix4();
        // _m1.copy(this.oldParent.matrixWorld).invert();
        // if (this.object.parent !== null) {
        //     this.object.parent.updateWorldMatrix(true, false);
        //     _m1.multiply( this.object.parent.matrixWorld );
        // }
        // this.object.applyMatrix4(_m1);
        /** 撤销时不改变世界坐标 End **/

		const children = this.oldParent.children;
		children.splice( this.oldIndex, 0, this.object );
		this.object.parent = this.oldParent;

        /** 撤销时不改变世界坐标 **/
        // this.object.updateWorldMatrix( false, true );
        /** 撤销时不改变世界坐标 End **/

		this.object.dispatchEvent( { type: 'added' } );
        useDispatchSignal("sceneGraphChanged");
	}

	/**
	 * 保存移动前后的挂载位置。
	 * @returns 含对象 UUID、新旧父节点 UUID 和对应子级索引的命令记录。
	 */
	toJSON() {
		const output = super.toJSON();

		output.objectUuid = this.object.uuid;
		output.newParentUuid = this.newParent.uuid;
		output.oldParentUuid = this.oldParent.uuid;
		output.newIndex = this.newIndex;
		output.oldIndex = this.oldIndex;

		return output;
	}

	/**
	 * 按 UUID 关联场景对象并恢复两处索引。任一父节点缺失时以当前场景替代该节点。
	 * @param json - 记录对象和两处挂载位置的移动命令数据。
	 */
	fromJSON(json) {
		super.fromJSON(json);

		this.object = App.getObjectByUuid(json.objectUuid);
		this.oldParent = App.getObjectByUuid(json.oldParentUuid);
		if (this.oldParent === undefined) {
			this.oldParent = App.scene;
		}

		this.newParent = App.getObjectByUuid(json.newParentUuid);

		if (this.newParent === undefined) {
			this.newParent = App.scene;
		}

		this.newIndex = json.newIndex;
		this.oldIndex = json.oldIndex;
	}
}

export { MoveObjectCommand };
