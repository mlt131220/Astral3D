const adapters = {
	string: { type: "string", minLength: 1, maxLength: 128, pattern: "\\S" },
	number: { type: "number" },
	boolean: { type: "boolean" },
	"THREE.Box3": { type: "string", minLength: 1, maxLength: 128, pattern: "\\S", description: "以此场景对象 UUID 计算世界包围盒" },
	"THREE.Object3D": { type: "string", minLength: 1, maxLength: 128, pattern: "\\S", description: "当前场景中的对象 UUID" },
	"THREE.Vector2": { type: "array", items: { type: "number", minimum: 0, maximum: 1 }, minItems: 2, maxItems: 2 },
};

// 符号提供真实签名，策略决定能否执行和输入约束，绑定表负责将 SDK 对象转为轻量结果。
export function compileSdkTools(apis, policies, bindings) {
	const unused = new Set(bindings);
	const tools = policies.map(policy => {
		const { path, effect, example, keywords, defaults = {}, extraProperties = {} } = policy;
		const matches = apis.filter(
			api => api.path === path && api.owner === "sdk" && api.access !== "type-only" && ["function", "method", "getter"].includes(api.apiKind)
		);
		if (matches.length !== 1) throw Error("SDK 执行策略必须匹配唯一的自有公开函数或方法 " + path);
		const api = matches[0];
		const split = path.lastIndexOf(".");
		const target = split < 0 ? "SDK" : path.slice(0, split);
		const method = path.slice(split + 1);
		const key = target + "." + method;
		if (!unused.delete(key)) throw Error("SDK 执行器缺失或重复 " + key);
		const name = "sdk_" + path.replaceAll(".", "_");
		const properties = {};
		const required = [];
		const args = api.parameters.map(param => {
			const { name, type, optional, rest } = param;
			const adapter = policy.adapters?.[name] ?? type;
			if (rest || !Object.hasOwn(adapters, adapter)) throw Error("未适配的 SDK 参数 " + path + "." + name + " " + type);
			const schema = adapters[adapter];
			const description = [schema.description, param.description].filter(Boolean).join("。");
			properties[name] = { ...schema, ...extraProperties[name], ...(description && { description }) };
			if (!optional && !Object.hasOwn(defaults, name)) required.push(name);
			return { name, adapter };
		});
		for (const key of Object.keys(policy.adapters ?? {})) {
			if (!Object.hasOwn(properties, key)) throw Error("适配器没有对应参数 " + path + "." + key);
		}
		for (const [key, schema] of Object.entries(extraProperties)) properties[key] ??= schema;
		for (const key of Object.keys(defaults)) {
			if (!Object.hasOwn(properties, key)) throw Error("默认值没有对应参数 " + path + "." + key);
		}
		const description = policy.description ?? api.description;
		if (!description) throw Error("缺少 SDK 方法说明 " + path);
		return {
			name,
			dispatch: "sdk",
			target,
			method,
			args,
			path,
			apiId: api.id,
			source: api.source,
			signature: api.signature,
			description: effect ? description + " " + effect + "。" : description,
			parameters: { type: "object", properties, required, additionalProperties: false },
			defaults,
			preconditions: [],
			sideEffects: effect ? [effect] : [],
			examples: [JSON.stringify(example)],
			aliases: [...new Set([path, ...(api.aliases ?? []), ...(policy.aliases ?? [])])],
			keywords,
			enabled: true,
		};
	});
	if (unused.size) throw Error("存在未声明策略的 SDK 绑定 " + [...unused].join(", "));
	return tools;
}
