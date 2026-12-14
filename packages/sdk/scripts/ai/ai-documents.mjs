import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import MarkdownIt from "markdown-it";
import { cleanup } from "../../lib/ai/tools/scriptValidation.ts";

// 标题、表格行和代码块各自保留出处，避免整页手册挤掉精确的方法说明。
function* manual(root) {
	const md = new MarkdownIt();
	const pages = readdirSync(root, { recursive: true })
		.filter(path => path.endsWith(".md"))
		.map(path => path.split(sep).join("/"))
		.sort();
	for (const file of pages) {
		const content = readFileSync(join(root, file), "utf8")
			.replace(/\r\n/g, "\n")
			.replace(/^---\n[\s\S]*?\n---\n/, "");
		const headings = [];
		const tokens = md.parse(content, {});
		const lines = content.split("\n");
		for (let i = 0; i < tokens.length; i++) {
			const token = tokens[i];
			if (token.type === "heading_open") {
				headings.length = Number(token.tag[1]) - 1;
				headings.push(tokens[++i].content);
				continue;
			}
			const example = token.type === "fence" || token.type === "code_block";
			if (!example && !["paragraph_open", "tr_open"].includes(token.type)) continue;
			if (!token.map) continue;
			const text = example ? token.content : lines.slice(...token.map).join(" ");
			if (!text.trim() || /^\s*(?:<[^>]+>|\!\[)/.test(text)) continue;
			const title = headings.filter(Boolean).join(" / ");
			yield { kind: example ? "example" : "doc", path: "docs/sdk/" + file, text: title + " " + text.trim().slice(0, 2048) };
		}
	}
}

export function retrievalRows(apis, tools, docs, { events, injected }) {
	const rows = [];
	for (const tool of tools) {
		const add = (kind, text) => rows.push({ toolName: tool.name, kind, text });
		rows.push({ kind: "api", toolName: tool.name, aliases: tool.keywords, text: [tool.name, tool.signature, tool.description].filter(Boolean).join(" ") });
		add("task", [...tool.keywords, ...tool.sideEffects].join(" "));
		for (const example of tool.examples) add("example", tool.name + " " + example);
		if (tool.script) add("script", tool.description + " 先调用 listScriptApi，校验通过后写入并挂载。");
	}
	for (const api of apis) {
		const parts = [api.signature];
		if (api.access === "type-only") parts.push("仅为类型说明，包入口未导出该构造函数。");
		parts.push(api.description);
		for (const arg of api.parameters ?? []) {
			if (arg.description) parts.push(arg.name + " " + arg.description);
			if (arg.defaultValue !== undefined) parts.push(arg.name + " 默认为 " + arg.defaultValue);
		}
		if (api.returns?.description) parts.push("返回 " + api.returns.description);
		parts.push(...(api.remarks ?? []), ...(api.throws ?? []), ...api.examples, api.source);
		rows.push({
			kind: "sdk",
			apiId: api.id,
			path: api.path,
			toolName: api.toolName,
			aliases: api.aliases,
			text: parts.filter(Boolean).join(" ").replace(/\s+/g, " "),
		});
	}
	rows.push({
		kind: "script",
		toolName: "listScriptApi",
		path: "Viewer.installScripts",
		text: "this 绑定挂载对象。注入变量 " + injected.join(", ") + "。" + cleanup,
	});
	for (const [event, args] of Object.entries(events)) {
		rows.push({
			kind: "script",
			toolName: "listScriptApi",
			path: "Viewer." + event,
			text: "运行时事件 function " + event + "(" + args.join(", ") + ")，delta 的单位为秒。",
		});
	}
	return [...rows, ...manual(docs)];
}
