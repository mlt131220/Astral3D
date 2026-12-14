import { parse, type AnyNode } from "acorn";
import type { ScriptApi, ToolOutput } from "../../../types/AI";

export const cleanup = "按对象卸载只会移除 Viewer 事件，不能依赖 beforeDestroy 清理。请使用内置事件，不创建定时器、外部监听或需释放的资源。";

const resources = new Set([
	"setInterval",
	"setTimeout",
	"requestAnimationFrame",
	"requestIdleCallback",
	"setAnimationLoop",
	"addEventListener",
	"subscribe",
	"observe",
	"connect",
	"listen",
	"load",
	"loadAsync",
]);
const unsupported = new Set([
	"eval",
	"Function",
	"constructor",
	"__proto__",
	"prototype",
	"window",
	"globalThis",
	"document",
	"self",
	"fetch",
	"XMLHttpRequest",
	"WebSocket",
	"localStorage",
	"sessionStorage",
	"indexedDB",
	"navigator",
]);

function checkBody(node: AnyNode, event: string) {
	if (node.type === "ImportExpression" || node.type === "WithStatement") throw Error("不支持动态导入或 with 语句");
	let key = node.type === "Identifier" ? node.name : "";
	if (node.type === "MemberExpression" && node.computed) {
		if (node.property.type !== "Literal") throw Error("请使用明确的属性名称，避免动态访问");
		key = String(node.property.value);
	}
	if (resources.has(key)) throw Error(cleanup);
	if (unsupported.has(key)) throw Error(`不支持访问 ${key}`);
	if (node.type === "NewExpression") {
		const ctor = node.callee;
		if (
			ctor.type !== "MemberExpression" ||
			ctor.object.type !== "Identifier" ||
			ctor.object.name !== "THREE" ||
			ctor.property.type !== "Identifier" ||
			!/^(Vector[234]|Euler|Quaternion|Color|Matrix[34]|Box[23]|Sphere)$/.test(ctor.property.name)
		) {
			throw Error(cleanup);
		}
	}
	if ((event === "afterRender" || event === "beforeRender") && key === "render") {
		throw Error("渲染事件内不能递归调用 render()");
	}
	for (const value of Object.values(node)) {
		if (Array.isArray(value)) {
			for (const child of value) if (child?.type) checkBody(child, event);
		} else if (value?.type) checkBody(value, event);
	}
}

export function validate(source: string, { events, injected }: ScriptApi): ToolOutput {
	try {
		const program = parse(source, { ecmaVersion: "latest", sourceType: "script" });
		const handlers = new Set<string>();
		for (const stmt of program.body) {
			if (stmt.type === "EmptyStatement") continue;
			if (stmt.type === "VariableDeclaration") {
				for (const { id, init } of stmt.declarations) {
					if (
						id.type !== "Identifier" ||
						injected.includes(id.name) ||
						Object.prototype.hasOwnProperty.call(events, id.name) ||
						(init && init.type !== "Literal")
					)
						throw Error("顶层只允许声明未初始化或字面量初始化的局部变量，不能覆盖运行时参数");
				}
				continue;
			}
			if (stmt.type !== "FunctionDeclaration" || !stmt.id || stmt.async || stmt.generator) {
				throw Error("请使用顶层同步 function 声明 Viewer 事件，禁止在挂载阶段直接执行代码");
			}
			const name = stmt.id.name;
			if (!Object.prototype.hasOwnProperty.call(events, name)) throw Error(`不支持事件 ${name}，请先调用 listScriptApi`);
			if (handlers.has(name)) throw Error(`重复定义了事件 ${name}`);
			const expected = events[name];
			if (stmt.params.length !== expected.length || stmt.params.some((param, index) => param.type !== "Identifier" || param.name !== expected[index])) {
				throw Error(`事件签名应为 ${name}(${expected.join(", ")})`);
			}
			checkBody(stmt.body, name);
			handlers.add(name);
		}
		if (!handlers.size) throw Error("脚本至少需要一个受支持的事件函数");
		return { success: true, message: "脚本已通过静态检查，未执行源码", handlers: [...handlers] };
	} catch (error) {
		return { success: false, reason: "INVALID_SCRIPT", message: (error as Error).message };
	}
}
