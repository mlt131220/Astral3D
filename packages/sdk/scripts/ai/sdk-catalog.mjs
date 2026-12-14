import { relative, resolve, sep } from "node:path";
import ts from "typescript";

const compact = text => text.replace(/\s+/g, " ").trim();
const comment = value =>
	(typeof value === "string" ? value : (value?.map(part => part.getText()).join("") ?? "")).replace(/\r\n/g, "\n").trim().replace(/^-\s+/, "");
const isType = node => ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node);
const isPublic = node =>
	!(ts.getCombinedModifierFlags(node) & (ts.ModifierFlags.Private | ts.ModifierFlags.Protected)) && !(node.name && ts.isPrivateIdentifier(node.name));

// 事件表决定脚本能订阅哪些事件，ViewerEventMap 还包含仅供引擎使用的事件。
function readScriptApi(file, checker) {
	const viewer = file.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === "Viewer");
	const install = viewer?.members.find(node => node.name?.text === "installScripts");
	const eventMap = file.statements.find(node => ts.isInterfaceDeclaration(node) && node.name.text === "ViewerEventMap");
	if (!install || !eventMap) throw Error("Viewer.ts 缺少 installScripts 或 ViewerEventMap");

	function find(node, match) {
		return match(node) ? node : ts.forEachChild(node, child => find(child, match));
	}

	function receiver(node, method) {
		if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === method) {
			return node.expression.expression;
		}
	}

	const variable = (scope, name) => find(scope, node => ts.isVariableDeclaration(node) && node.name.text === name)?.initializer;
	const table = variable(file, "events");
	const params = variable(install, "scriptWrapParams");
	if (!table || !ts.isObjectLiteralExpression(table) || !params || !ts.isStringLiteralLike(params)) {
		throw Error("无法从 Viewer.ts 提取脚本事件表或注入变量");
	}
	const injected = params.text.split(",").map(name => name.trim());

	// 普通回调按 Object.values(params) 传参，以派发时的属性顺序为准。外部派发的事件沿用类型声明。
	const fields = new Map();
	function readDispatch(node) {
		if (receiver(node, "dispatchEvent")?.kind === ts.SyntaxKind.ThisKeyword) {
			const payload = node.arguments[0];
			if (ts.isObjectLiteralExpression(payload)) {
				const name = payload.properties.find(p => p.name?.text === "type")?.initializer?.text;
				fields.set(
					name,
					payload.properties.map(p => p.name.text).filter(key => key !== "type" && key !== "target")
				);
			}
		}
		ts.forEachChild(node, readDispatch);
	}
	readDispatch(viewer);

	// 点击事件先按对象过滤，脚本只接收 boundFn 实际传给回调的参数。
	const handler = variable(install, "boundFn");
	const branch = handler && find(handler, node => ts.isIfStatement(node) && receiver(node.expression, "includes"));
	const names = branch && receiver(branch.expression, "includes");
	const call = branch && find(branch.thenStatement, node => ts.isCallExpression(node) && receiver(node.expression, "bind"));
	if (!names || !ts.isArrayLiteralExpression(names) || !call) throw Error("无法从 Viewer.installScripts 提取对象回调参数");
	const args = call.arguments.map(arg => ts.skipOuterExpressions(arg).text);
	for (const name of names.elements) fields.set(name.text, args);

	const events = {};
	for (const { name } of table.properties) {
		const event = eventMap.members.find(item => item.name.text === name.text);
		if (!event) throw Error("ViewerEventMap 缺少脚本事件 " + name.text);
		const parameters =
			fields.get(name.text) ??
			checker
				.getTypeAtLocation(event)
				.getProperties()
				.map(field => field.name);
		if (parameters.some(param => !param)) throw Error("无法读取脚本事件参数 " + name.text);
		events[name.text] = parameters;
	}
	return { events, injected };
}

// 只从包入口解析符号，避免把源码目录中的内部导出和导入依赖注册成 SDK 接口。
export function scanSdk(root) {
	const config = ts.readConfigFile(resolve(root, "tsconfig.json"), ts.sys.readFile);
	const options = ts.parseJsonConfigFileContent(config.config, ts.sys, root, { allowJs: true, noEmit: true });
	const program = ts.createProgram(options.fileNames, options.options);
	const checker = program.getTypeChecker();
	const entry = program.getSourceFile(resolve(root, "lib/index.ts"));
	const source = node => relative(root, node.getSourceFile().fileName).split(sep).join("/");
	const inside = node => node && source(node).startsWith("lib/");
	const typeName = (type, node) => compact(checker.typeToString(type, node, ts.TypeFormatFlags.NoTruncation).replace(/import\("[^"]+"\)\./g, ""));
	const entries = [];
	const modules = new Set();
	const classes = new Map();
	const pending = [];
	const members = new Map();
	const ids = new Set();

	function record(node, path, apiKind, signature, data = {}) {
		const file = source(node);
		const docs = ts.getJSDocCommentsAndTags(node).filter(ts.isJSDoc);
		const tags = ts.getJSDocTags(node);
		const tag = name =>
			tags
				.filter(t => t.tagName.text === name)
				.map(t => comment(t.comment))
				.filter(Boolean);
		const description =
			docs
				.map(doc => comment(doc.comment))
				.filter(Boolean)
				.join("\n") || tag("description").join("\n");
		const key = path + "#" + apiKind;
		let id = key;
		for (let i = 2; ids.has(id); i++) id = key + i;
		ids.add(id);
		const item = {
			kind: "sdk-api",
			id,
			path,
			apiKind,
			source: file,
			owner: file.startsWith("lib/core/libs/") ? "third-party" : "sdk",
			enabled: false,
			signature,
			description,
			examples: tag("example"),
			...data,
		};
		const remarks = tag("remarks");
		const errors = [...tag("throws"), ...tag("exception")];
		if (remarks.length) item.remarks = remarks;
		if (errors.length) item.throws = errors;
		if (ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Static) item.static = true;
		entries.push(item);
		return item;
	}

	function callable(node, path, apiKind, signature) {
		const tags = ts.getJSDocTags(node);
		const params = signature.parameters.map(symbol => {
			// 使用 arguments 的 JavaScript 函数可能只有编译器推断的剩余参数。
			const p = symbol.valueDeclaration ?? symbol.declarations?.[0];
			const name = p?.name.getText() ?? symbol.name;
			const type = p?.type ? compact(p.type.getText()) : typeName(checker.getTypeOfSymbolAtLocation(symbol, node), node);
			const tag = tags.find(t => ts.isJSDocParameterTag(t) && t.name.getText() === name);
			const optional = !p || !!(p.questionToken || p.initializer || p.dotDotDotToken || tag?.isBracketed);
			const arg = { name, type, optional, description: comment(tag?.comment) };
			if (!p || p.dotDotDotToken) arg.rest = true;
			if (p?.initializer && !ts.isFunctionLike(p.initializer)) arg.defaultValue = compact(p.initializer.getText()).slice(0, 160);
			return arg;
		});
		const result = checker.getReturnTypeOfSignature(signature);
		const returns = { type: typeName(result, node), description: comment(tags.find(ts.isJSDocReturnTag)?.comment) };
		const args = params.map(p => (p.rest ? "..." : "") + p.name + (p.optional && !p.rest ? "?" : "") + ": " + p.type);
		const prefix = apiKind === "getter" ? "get " : apiKind === "setter" ? "set " : "";
		record(node, path, apiKind, prefix + path + "(" + args.join(", ") + "): " + returns.type, { parameters: params, returns });
		if (apiKind !== "constructor") pending.push([result, path + (apiKind === "getter" ? "" : "()")]);
	}

	function inspectType(node, path, access) {
		if (classes.has(node)) {
			const item = classes.get(node);
			if (item.path !== path && !path.startsWith(item.path + ".") && !item.aliases?.includes(path)) {
				(item.aliases ??= []).push(path);
			}
			return;
		}
		const kind = ts.isInterfaceDeclaration(node) ? "interface" : "class";
		const type = node.name?.text ?? path;
		const signature = access === "export" ? kind + " " + path : path + ": " + type;
		const parent = record(node, path, kind, signature, { access, type });
		if (type !== path && access !== "export") parent.aliases = [type];
		classes.set(node, parent);
		const start = entries.length;
		for (const member of node.members) {
			if (!isPublic(member) || ts.isIndexSignatureDeclaration(member)) continue;
			if (ts.isConstructorDeclaration(member)) {
				callable(member, path + ".constructor", "constructor", checker.getSignatureFromDeclaration(member));
				continue;
			}
			if (!member.name) continue;
			// 公开实例只能提供实例成员。保留静态成员的类名，避免把 Package._fetch 解释成 viewer.package._fetch。
			const isStatic = ts.getCombinedModifierFlags(member) & ts.ModifierFlags.Static;
			const receiver = access !== "export" && isStatic ? type : path;
			const name = receiver + "." + member.name.getText();
			if (ts.isFunctionLike(member)) {
				const kind = ts.isGetAccessorDeclaration(member) ? "getter" : ts.isSetAccessorDeclaration(member) ? "setter" : "method";
				callable(member, name, kind, checker.getSignatureFromDeclaration(member));
			} else {
				inspectValue(member, name, "property");
			}
		}
		members.set(parent, entries.slice(start));
	}

	function inspectValue(node, path, kind) {
		const type = checker.getTypeAtLocation(node);
		const signatures = checker.getNonNullableType(type).getCallSignatures();
		if (signatures.length) {
			for (const signature of signatures) callable(node, path, kind === "property" ? "method" : "function", signature);
			return;
		}
		const cls = type.symbol?.declarations?.find(ts.isClassDeclaration);
		if (kind === "constant" && inside(cls)) {
			inspectType(cls, path, "singleton");
			return;
		}
		const name = node.type ? compact(node.type.getText()) : typeName(checker.getBaseTypeOfLiteralType(type), node);
		record(node, path, kind, path + ": " + name);
		pending.push([type, path]);
		if (kind !== "constant" || !node.initializer || !ts.isObjectLiteralExpression(node.initializer)) return;
		for (const property of node.initializer.properties) {
			if (!property.name) continue;
			const signature = checker.getTypeAtLocation(property).getCallSignatures()[0];
			if (signature && inside(signature.declaration)) callable(property, path + "." + property.name.getText(), "method", signature);
		}
	}

	function visit(module, prefix = "") {
		if (modules.has(module)) return;
		modules.add(module);
		for (const exposed of checker.getExportsOfModule(module)) {
			const symbol = exposed.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exposed) : exposed;
			const node = symbol.valueDeclaration ?? symbol.declarations?.[0];
			const path = prefix + exposed.name;
			if (!node) throw Error("SDK 导出未解析 " + path);
			if (path === "version") {
				record(node, path, "constant", "version: string");
			} else if (!inside(node)) {
				continue;
			} else if (ts.isSourceFile(node) || ts.isModuleDeclaration(node)) {
				record(node, path, "namespace", "namespace " + path);
				visit(symbol, path + ".");
			} else if (isType(node)) {
				inspectType(node, path, "export");
			} else if (ts.isFunctionDeclaration(node)) {
				for (const declaration of symbol.declarations.filter(ts.isFunctionDeclaration)) {
					callable(declaration, path, "function", checker.getSignatureFromDeclaration(declaration));
				}
			} else if (ts.isEnumDeclaration(node)) {
				record(node, path, "enum", path + " { " + node.members.map(m => m.name.getText()).join(", ") + " }");
			} else if (ts.isTypeAliasDeclaration(node)) {
				record(node, path, "type", path + " = " + compact(node.type.getText()));
			} else {
				inspectValue(node, path, "constant");
			}
		}
	}

	visit(checker.getSymbolAtLocation(entry));
	// 优先采用包的公开导出名，再沿实例、返回类型、数组和信号索引补查。类型去重可终止 App 与 Viewer 的相互引用。
	const expanded = new Set();
	for (const [value, path] of pending) {
		const type = checker.getNonNullableType(value);
		const cls = type.symbol?.declarations?.find(isType);
		if (inside(cls)) inspectType(cls, path, "instance");
		if (expanded.has(type)) continue;
		expanded.add(type);
		if (inside(cls)) {
			const index = type.getStringIndexType();
			if (index && index !== type) pending.push([index, path + "[]"]);
		} else if (checker.isArrayType(type)) {
			pending.push([type.getNumberIndexType(), path + "[]"]);
		}
	}
	for (const [parent, children] of members) {
		for (const item of children) {
			if (parent.access !== "export" && (item.static || item.apiKind === "constructor")) {
				item.access = "type-only";
			} else if (parent.aliases && !item.static && item.apiKind !== "constructor") {
				item.aliases = parent.aliases.map(alias => alias + item.path.slice(parent.path.length));
			}
		}
	}
	return { apis: entries, scriptApi: readScriptApi(program.getSourceFile(resolve(root, "lib/core/viewer/Viewer.ts")), checker) };
}
