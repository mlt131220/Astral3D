import { Command } from './Command';
import { useDispatchSignal } from "@/hooks/useSignal";
import App from "../app/App";

/**
 * 用 CSS 颜色字符串修改对象上的颜色属性，保留原有 Color 实例。
 */
class SetColorCommand extends Command {
	/** 持有颜色属性的对象，例如灯光。 */
	public object;
	/** 指向 Color 实例的属性名。 */
	public attributeName;
	/** 由 getStyle 读取的原颜色字符串。 */
	public oldValue;
	/** 传递给 setStyle 的目标颜色字符串。 */
	public newValue;

	/**
	 * 读取当前颜色样式作为撤销值。
	 * @param object - 要修改颜色的场景对象。
	 * @param attributeName - 对象上支持 getStyle 和 setStyle 的颜色属性名。
	 * @param newValue - Color.setStyle 接受的 CSS 颜色字符串，例如 `#ff6600`。
	 */
	constructor(object, attributeName, newValue ) {
		super();
		this.type = 'SetColorCommand';
		this.name = `Set ${attributeName}`;
		this.updatable = true;

		this.object = object;
		this.attributeName = attributeName;
		this.oldValue = (object !== undefined) ? this.object[this.attributeName].getStyle() : undefined;
		this.newValue = newValue;
	}

	/** 在原颜色实例上应用目标样式并发出 objectChanged 信号。 */
	execute() {
		this.object[ this.attributeName ].setStyle(this.newValue);
		useDispatchSignal("objectChanged",this.object);
	}

	/** 从保存的颜色字符串恢复原样式并通知对象更新。 */
	undo() {
		this.object[ this.attributeName ].setStyle(this.oldValue);
		useDispatchSignal("objectChanged",this.object);
	}

	/**
	 * 合并连续调色，保留第一次修改前的样式。
	 * @param cmd - 同一对象上同一颜色属性的后续命令。
	 */
	update( cmd ) {
		this.newValue = cmd.newValue;
	}

	/**
	 * 以颜色样式字符串记录修改前后的颜色。
	 * @returns 包含对象 UUID、属性名和两种颜色样式的命令记录。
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
	 * 按 UUID 重新关联对象并读取颜色属性名和两种样式。
	 * @param json - 保存了颜色样式变更的命令记录。
	 */
	fromJSON( json ) {
		super.fromJSON( json );

		this.object = App.getObjectByUuid( json.objectUuid );
		this.attributeName = json.attributeName;
		this.oldValue = json.oldValue;
		this.newValue = json.newValue;
	}

}

export { SetColorCommand };
