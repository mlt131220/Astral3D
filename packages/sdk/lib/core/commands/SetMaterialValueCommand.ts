import { Command } from './Command';
import { useDispatchSignal } from "@/hooks";
import { getConfiguredPremultipliedAlpha, normalizeMaterialBlending } from "@/utils/scene/blending";
import App from "../app/App";

/**
 * 设置指定槽位的材质属性。修改 blending 或 premultipliedAlpha 时会根据混合模式调整渲染所用的预乘透明度。
 */
class SetMaterialValueCommand extends Command {
	/** 用于定位材质槽位的场景对象。 */
	public object;
	/** 当前命令绑定的材质，其他共享该实例的对象也会受到修改影响。 */
	public material;
	/** 原属性值。对于 premultipliedAlpha，保存用户配置值。 */
	public oldValue;
	/** 最近一次指定的目标属性值。 */
	public newValue;
	/** 材质上直接读写的属性名。 */
	public attributeName;
	private materialSlot: number;

	/**
	 * 绑定指定材质并读取属性旧值。对象类型的值按引用保存。
	 * @param object - 持有目标材质的场景对象。
	 * @param attributeName - 需要修改的材质属性名，不解析嵌套路径。
	 * @param newValue - 属性的新配置值，类型由目标属性决定。
	 * @param materialSlot - 材质数组中从 0 开始的索引，默认 0，单材质时忽略。
	 */
	constructor(object, attributeName, newValue, materialSlot = 0 ) {
		super();

		this.type = 'SetMaterialValueCommand';
		this.name = `Set material.${attributeName}`;
		this.updatable = true;

		this.object = object;
		this.materialSlot = materialSlot;
		this.material = App.getObjectMaterial( object, materialSlot );

		if (this.material) {
			this.oldValue = attributeName === "premultipliedAlpha"
				? getConfiguredPremultipliedAlpha(this.material)
				: this.material[attributeName];
		}
		this.newValue = newValue;

		this.attributeName = attributeName;
	}

	/** 应用新配置，标记材质需要更新并发出 objectChanged 和 materialChanged 信号。 */
	execute() {
		this.applyValue(this.newValue);
	}

	/** 恢复原配置并通知更新。乘法和减法混合仍会在渲染时启用预乘透明度。 */
	undo() {
		this.applyValue(this.oldValue);
	}

	private applyValue(value) {
		if (this.attributeName === "premultipliedAlpha") {
			normalizeMaterialBlending(this.material, value);
		} else {
			this.material[this.attributeName] = value;
			if (this.attributeName === "blending") normalizeMaterialBlending(this.material);
		}
		this.material.needsUpdate = true;
		useDispatchSignal("objectChanged",this.object);
		useDispatchSignal("materialChanged",this.material);
	}

	/**
	 * 仅替换目标值，原材质、槽位和撤销值保持不变。
	 * @param cmd - 同一材质槽位和属性的后续修改命令。
	 */
	update( cmd ) {
		this.newValue = cmd.newValue;
	}

	/**
	 * 保存属性配置和材质所在槽位。
	 * @returns 含对象 UUID、材质索引、属性名及新旧配置值的命令记录。
	 */
	toJSON() {
		const output = super.toJSON();

		output.objectUuid = this.object.uuid;
		output.attributeName = this.attributeName;
		output.materialSlot = this.materialSlot;
		output.oldValue = this.oldValue;
		output.newValue = this.newValue;

		return output;
	}

	/**
	 * 按 UUID 查找对象并重新绑定指定槽位的材质。记录缺少槽位时使用索引 0。
	 * @param json - 保存了材质属性和所属对象的命令记录。
	 */
	fromJSON( json ) {
		super.fromJSON( json );

		this.attributeName = json.attributeName;
		this.oldValue = json.oldValue;
		this.newValue = json.newValue;
		this.object = App.getObjectByUuid( json.objectUuid );
		this.materialSlot = json.materialSlot ?? 0;
		this.material = App.getObjectMaterial(this.object, this.materialSlot);
	}

}

export { SetMaterialValueCommand };
