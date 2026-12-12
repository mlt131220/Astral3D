import { Command } from './Command';
import { BufferGeometry,Mesh, InstancedBufferGeometry} from 'three';
import { ObjectLoader } from '../loader/ObjectLoader';
import {useDispatchSignal} from "@/hooks";
import App from "../app/App";

/**
 * 替换网格的几何体。执行和撤销都会对换下的几何体调用 dispose，包括其他网格共享的几何体。
 */
class SetGeometryCommand extends Command {
	/** 需要替换几何体的网格。 */
	object:Mesh;
	private oldGeometry: BufferGeometry | InstancedBufferGeometry | undefined;
	private newGeometry: BufferGeometry | InstancedBufferGeometry

	/**
	 * 保留原几何体和目标几何体的引用。
	 * @param object - 当前持有待替换几何体的网格。
	 * @param newGeometry - 执行时直接赋给网格的缓冲几何体。
	 */
	constructor(object:Mesh, newGeometry:BufferGeometry) {
		super();

		this.type = 'SetGeometryCommand';
		this.name = 'Set geometry';
		this.updatable = true;

		this.object = object;
		this.oldGeometry = ( object !== undefined ) ? object.geometry : undefined;
		this.newGeometry = newGeometry;

	}

	/** 释放当前几何体的渲染资源，换入新几何体并计算包围球，通知几何体和场景树更新。 */
	execute() {
		this.object.geometry.dispose();
		this.object.geometry = this.newGeometry;
		this.object.geometry.computeBoundingSphere();

		useDispatchSignal("geometryChanged",this.object);
		useDispatchSignal("sceneGraphChanged");
	}

	/** 释放当前几何体的渲染资源，恢复原几何体并重算包围球，通知几何体和场景树更新。 */
	undo() {
		this.object.geometry.dispose();
		this.oldGeometry && (this.object.geometry = this.oldGeometry);
		this.object.geometry.computeBoundingSphere();

		useDispatchSignal("geometryChanged",this.object);
		useDispatchSignal("sceneGraphChanged");
	}

	/**
	 * 合并连续替换操作，保留最初的几何体用于撤销。
	 * @param cmd - 通过 newGeometry 提供最新目标几何体的命令。
	 */
	update(cmd: { newGeometry: BufferGeometry | InstancedBufferGeometry; }) {
		this.newGeometry = cmd.newGeometry;
	}

	/**
	 * 将调用时网格上的几何体写入 oldGeometry。执行后立即序列化时，两份几何体数据可能相同。
	 * @returns 含网格 UUID、当前几何体和目标几何体数据的记录。
	 */
	toJSON() {
		const output = super.toJSON();

		output.objectUuid = this.object.uuid;
		output.oldGeometry = this.object.geometry.toJSON();
		output.newGeometry = this.newGeometry.toJSON();

		return output;
	}

	/**
	 * 按 UUID 定位网格，用 ObjectLoader 分别解析撤销和执行所用的几何体。
	 * @param json - 含 oldGeometry 和 newGeometry 数据的命令记录。
	 */
	fromJSON( json ) {
		super.fromJSON( json );

		this.object = App.getObjectByUuid( json.objectUuid ) as Mesh;
		this.oldGeometry = parseGeometry( json.oldGeometry );
		this.newGeometry = parseGeometry( json.newGeometry );

		function parseGeometry(data) {
			const loader = new ObjectLoader();
			return loader.parseGeometries( [ data ] )[ data.uuid ];
		}
	}
}

export { SetGeometryCommand };
