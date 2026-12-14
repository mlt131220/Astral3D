import type { Entry, Executor, SdkApi } from "../../types/AI";

let catalog: Promise<Entry[]> | undefined;

// 首次发布和按需查阅共用一份惰性加载的资料。避免在面板初始化时解析整个 SDK。
export function loadFullManifest(): Promise<Entry[]> {
	catalog ??= import("./generated/fullManifest.json?raw")
		.then(file => JSON.parse(file.default))
		.catch(error => {
			catalog = undefined;
			throw error;
		});
	return catalog;
}

function searchApis(entries: Entry[], query: string, limit: number) {
	const keyword = query.trim().toLowerCase().replace(/\(\)$/, "");
	if (!keyword) return { total: 0, apis: [] };
	const matches: { score: number; api: SdkApi }[] = [];
	for (const api of entries) {
		if (!("kind" in api) || api.kind !== "sdk-api") continue;
		const paths = [api.path, ...(api.aliases ?? [])].map(path => path.toLowerCase());
		let score = 0;
		if (paths.includes(keyword)) score = 5;
		else if (paths.some(path => path.endsWith("." + keyword))) score = 4;
		else if (paths.some(path => path.startsWith(keyword))) score = 3;
		else if (paths.some(path => path.includes(keyword))) score = 2;
		else if (
			[api.description, api.signature, api.source, api.returns?.description, ...(api.parameters ?? []).map(p => p.description), ...api.examples]
				.join(" ")
				.toLowerCase()
				.includes(keyword)
		)
			score = 1;
		if (score) matches.push({ score, api });
	}
	matches.sort((a, b) => b.score - a.score);
	return {
		total: matches.length,
		apis: matches.slice(0, limit).map(({ api }) => {
			// 隐藏内部绑定关系，模型只能从当轮提供的函数列表决定调用权限。
			const { toolName, enabled, ...reference } = api;
			return reference;
		}),
	};
}

export const searchSdkApi: Executor = async ({ query, limit }, signal) => {
	const entries = await loadFullManifest();
	signal.throwIfAborted();
	const result = searchApis(entries, query, limit);
	return { success: true, message: result.total ? "已查到 SDK 参考资料，仅供说明和编写代码。" : "未匹配到 SDK 声明。", ...result };
};
