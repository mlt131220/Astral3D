import { Command } from './Command';
import { useDispatchSignal } from "@/hooks/useSignal";
import App from "../app/App";

/**
 * 修改对象当前几何体上的单个属性。共享该几何体的其他对象也会看到修改。
 */
class SetGeometryValueCommand extends Command {
	/** 执行和撤销时用于取得几何体的对象。 */
	public object;
	/** 几何体上直接赋值的属性名。 */
	public attributeName;
	/** 构造时从几何体读取的属性值。 */
	public oldValue;
	/** 执行时赋给几何体的属性值。 */
	public newValue;

	/**
	 * 读取几何体的原属性值，对象类型的值按引用保存。
	 * @param object - 持有 geometry 的场景对象。
	 * @param attributeName - geometry 上的属性名，不解析嵌套路径。
	 * @param newValue - 要直接写入该属性的值。
	 */
	constructor(object, attributeName, newValue ) {
		super();

		this.type = 'SetGeometryValueCommand';
		this.name = `Set geometry.${attributeName}`;

		this.object = object;
		this.attributeName = attributeName;
		this.oldValue = ( object !== undefined ) ? object.geometry[ attributeName ] : undefined;
		this.newValue = newValue;

	}

	/** 写入新值并通知对象、几何体和场景树更新。 */
	execute() {
		this.object.geometry[ this.attributeName ] = this.newValue;
		useDispatchSignal("objectChanged",this.object);
		useDispatchSignal("geometryChanged",this.object);
		useDispatchSignal("sceneGraphChanged");
	}

	/** 将旧值写回对象当前的几何体，并发出与执行时相同的更新信号。 */
	undo() {
		this.object.geometry[ this.attributeName ] = this.oldValue;
		useDispatchSignal("objectChanged",this.object);
		useDispatchSignal("geometryChanged",this.object);
		useDispatchSignal("sceneGraphChanged");
	}

	/**
	 * 用所属对象的 UUID 标识几何体的访问位置。
	 * @returns 含对象 UUID、几何体属性名和新旧值的记录。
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
	 * 按 UUID 查找所属对象并读取属性变更数据，不创建几何体。
	 * @param json - 保存了几何体属性改动的命令记录。
	 */
	fromJSON( json ) {
		super.fromJSON( json );

		this.object = App.getObjectByUuid( json.objectUuid );
		this.attributeName = json.attributeName;
		this.oldValue = json.oldValue;
		this.newValue = json.newValue;
	}
}

export { SetGeometryValueCommand };
