import { Box3, Color, Euler, Quaternion, Vector2, Vector3 } from "three";
import { sdkBindings } from "./sdkBindings";
import { resolveObject } from "./tools/scene";
import type { Executor, ToolDefinition, ToolOutput } from "../../types/AI";

export function invokeSdk(tool: ToolDefinition, params: Record<string, any>, signal: AbortSignal) {
	const key = tool.target + "." + tool.method;
	if (!Object.prototype.hasOwnProperty.call(sdkBindings, key)) throw Error("未授权的 SDK 方法");
	const args: unknown[] = [];
	for (const { name, adapter } of tool.args!) {
		const value = params[name];
		if (value === undefined) {
			args.push(undefined);
			continue;
		}
		switch (adapter) {
			case "number":
			case "boolean":
			case "string":
				args.push(value);
				break;
			case "THREE.Vector2":
				args.push(new Vector2().fromArray(value));
				break;
			case "THREE.Box3":
			case "THREE.Object3D": {
				const object = resolveObject({ id: value });
				if ("success" in object) return object as ToolOutput;
				if (adapter === "THREE.Box3") {
					object.updateWorldMatrix(true, false);
					const box = new Box3().setFromObject(object);
					if (box.isEmpty()) return { success: false, reason: "EMPTY_BOUNDS", message: "对象没有可测量的包围盒" };
					args.push(box);
				} else args.push(object);
				break;
			}
			default:
				throw Error("不支持的 SDK 参数类型");
		}
	}
	return sdkBindings[key](params, signal, ...args);
}

export const callThreeMethod: Executor = ({ method, id, vector, euler, quaternion, color }) => {
	const ok = (value: number[] | string) => ({ success: true, message: "计算完成", value });
	const v = new Vector3();
	switch (method) {
		case "applyEuler":
			return ok(
				v
					.fromArray(vector)
					.applyEuler(new Euler(...euler))
					.toArray()
			);
		case "applyQuaternion": {
			const q = new Quaternion().fromArray(quaternion);
			if (!q.lengthSq()) throw Error("四元数不能为零");
			return ok(v.fromArray(vector).applyQuaternion(q.normalize()).toArray());
		}
		case "getHexString":
			return ok(new Color(color).getHexString());
	}
	const object = resolveObject({ id });
	if ("success" in object) return object as ToolOutput;
	switch (method) {
		case "worldToLocal":
			return ok(object.worldToLocal(v.fromArray(vector)).toArray());
		case "localToWorld":
			return ok(object.localToWorld(v.fromArray(vector)).toArray());
		case "getWorldPosition":
			return ok(object.getWorldPosition(v).toArray());
		case "getWorldQuaternion":
			return ok(object.getWorldQuaternion(new Quaternion()).toArray());
		case "getWorldScale":
			return ok(object.getWorldScale(v).toArray());
		default:
			throw Error("未授权的 Three.js 方法");
	}
};
