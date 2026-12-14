import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import Ajv from "ajv";
import { localTools, sdkPolicies } from "../../lib/ai/tools/definitions.ts";
import { scanSdk } from "./sdk-catalog.mjs";
import { compileSdkTools } from "./sdk-tools.mjs";
import { retrievalRows } from "./ai-documents.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = path => readFileSync(root + path, "utf8").replace(/\r\n/g, "\n");
const parse = path => ts.createSourceFile(path, read(path), ts.ScriptTarget.Latest, true);
const hash = content => createHash("sha256").update(content).digest("hex");
const sdkVersion = JSON.parse(read("package.json")).version;

// 读取显式的执行器表，构建过程不导入依赖浏览器的引擎实例。
function readExecutorKeys(path, variable) {
	const declaration = parse("lib/ai/" + path)
		.statements.filter(ts.isVariableStatement)
		.flatMap(s => [...s.declarationList.declarations])
		.find(d => d.name.getText() === variable);
	const table = declaration?.initializer;
	if (!table || !ts.isObjectLiteralExpression(table)) throw Error("缺少执行器表 " + variable);
	const keys = table.properties.map(p => p.name?.text);
	if (keys.some(key => !key) || new Set(keys).size !== keys.length) throw Error("执行器需逐项具名且不能重复 " + variable);
	return keys;
}
const local = readExecutorKeys("tools/index.ts", "executors");
const { apis, scriptApi } = scanSdk(resolve(root));
localTools.find(tool => tool.name === "listScriptApi").scriptApi = scriptApi;
const sdkTools = compileSdkTools(apis, sdkPolicies, readExecutorKeys("sdkBindings.ts", "sdkBindings"));
const tools = [...localTools, ...sdkTools];
const callableManifest = tools.filter(tool => tool.enabled);
const ajv = new Ajv({ strictRequired: false });
const names = new Set();
for (const tool of tools) {
	if (names.has(tool.name) || !/^[a-zA-Z0-9_-]{1,64}$/.test(tool.name)) throw Error("重复或无效的工具名 " + tool.name);
	names.add(tool.name);
	if (tool.enabled && tool.dispatch === "local" && !local.includes(tool.name)) throw Error("缺少执行器 " + tool.name);
	const validate = ajv.compile(tool.parameters);
	for (const example of tool.examples) {
		if (!validate({ ...tool.defaults, ...JSON.parse(example) })) throw Error(tool.name + " 示例错误 " + ajv.errorsText(validate.errors));
	}
}

const bindings = new Map(sdkTools.map(tool => [tool.apiId, tool]));
for (const api of apis) {
	const tool = bindings.get(api.id);
	if (tool) {
		api.toolName = tool.name;
		api.aliases = [...new Set([...(api.aliases ?? []), ...tool.keywords])];
	}
}
const fullManifest = [...tools, ...apis];
const rows = retrievalRows(apis, callableManifest, resolve(root, "../docs/src/notes/sdk"), scriptApi);
const ragNdjson = rows.map(row => JSON.stringify(row)).join("\n") + "\n";
const manifestHash = hash(JSON.stringify([fullManifest, callableManifest]));
const ragHash = hash(ragNdjson);
const aiArtifactVersion = hash([sdkVersion, manifestHash, ragHash].join(":"));
const out = root + "lib/ai/generated/";
mkdirSync(out, { recursive: true });
function save(file, content) {
	if (!existsSync(file) || readFileSync(file, "utf8") !== content) writeFileSync(file, content);
}
for (const [name, data] of Object.entries({ fullManifest, callableManifest, meta: { sdkVersion, manifestHash, ragHash, aiArtifactVersion } })) {
	save(out + name + ".json", JSON.stringify(data));
}
save(out + "rag.ndjson", ragNdjson);
console.log(
	"AI 工具版本 " +
		aiArtifactVersion +
		"，API " +
		apis.length +
		"，可用工具 " +
		callableManifest.length +
		"（SDK " +
		sdkTools.length +
		"），检索资料 " +
		rows.length +
		" 条"
);
