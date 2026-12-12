/** 等待 AstralZip 注入的超时时长，单位为毫秒。 */
export const ASTRAL_ZIP_READY_TIMEOUT = 10000;
/** 检查 AstralZip 是否可用的轮询间隔，单位为毫秒。 */
export const ASTRAL_ZIP_READY_INTERVAL = 16;
/** 并发压缩可使用的最大工作线程数。 */
export const ASTRAL_ZIP_MAX_WORKERS = 4;

/**
 * 同步查询全局 AstralZip 构造器。
 * @returns 已注入的构造器，尚未注入时返回 undefined。
 */
export function getAstralZipConstructor(): IAstralZip.Constructor | undefined {
	const globalScope = globalThis as typeof globalThis & { AstralZip?: IAstralZip.Constructor };
	return globalScope.AstralZip;
}

/**
 * 每隔 16 毫秒检查一次全局 AstralZip，不主动加载 WebAssembly。
 * @returns 构造器可用时以该构造器兑现的 Promise。
 * @throws 等待超过 10 秒仍未注入时，Promise 被拒绝。
 */
export function waitAstralZipConstructor(): Promise<IAstralZip.Constructor> {
	const constructor = getAstralZipConstructor();
	if (constructor) {
		return Promise.resolve(constructor);
	}

	const startTime = performance.now();
	return new Promise((resolve, reject) => {
		const check = () => {
			const constructor = getAstralZipConstructor();
			if (constructor) {
				resolve(constructor);
				return;
			}

			if (performance.now() - startTime > ASTRAL_ZIP_READY_TIMEOUT) {
				reject(new Error("AstralZip wasm 未完成注入"));
				return;
			}

			setTimeout(check, ASTRAL_ZIP_READY_INTERVAL);
		};

		check();
	});
}

/**
 * 按浏览器报告的逻辑处理器数量估算压缩并发度。
 * @returns 1 到 4 之间的工作线程数，无法获取处理器数量时返回 4。
 */
export function getAstralZipWorkers(): number {
	const hardwareConcurrency = navigator.hardwareConcurrency || ASTRAL_ZIP_MAX_WORKERS;
	return Math.max(1, Math.min(ASTRAL_ZIP_MAX_WORKERS, hardwareConcurrency));
}

/**
 * 在已打开的 ZIP 中查找文件。
 * @param archive - 文件所属的归档。
 * @param fileName - 文件在归档内的路径。
 * @returns 用于异步读取内容的文件代理。
 * @throws 指定文件不存在时抛出错误。
 */
export function getAstralZipFile(archive: IAstralZip.Zip, fileName: string): IAstralZip.File {
	const file = archive.file(fileName);
	if (!file) {
		throw new Error(`zip 文件不存在: ${fileName}`);
	}

	return file;
}

/**
 * 将 ZIP 中的文件解码为文本。
 * @param archive - 已打开的归档。
 * @param fileName - 文本文件在归档内的路径。
 * @returns 异步读取的 UTF-8 文本。
 * @throws 找不到文件时同步抛出错误。
 */
export function readAstralZipText(archive: IAstralZip.Zip, fileName: string): Promise<string> {
	return getAstralZipFile(archive, fileName).async("string");
}

/**
 * 将 ZIP 中的文件读取为二进制缓冲区。
 * @param archive - 已打开的归档。
 * @param fileName - 二进制文件在归档内的路径。
 * @returns 异步读取的文件内容，格式为 ArrayBuffer。
 * @throws 找不到文件时同步抛出错误。
 */
export function readAstralZipArrayBuffer(archive: IAstralZip.Zip, fileName: string): Promise<ArrayBuffer> {
	return getAstralZipFile(archive, fileName).async("arraybuffer");
}

/**
 * 将 ZIP 中的文件解压为 Blob。
 * @param archive - 已打开的归档。
 * @param fileName - 文件在归档内的路径。
 * @returns 异步读取的 Blob，可用于创建临时 URL。
 * @throws 找不到文件时同步抛出错误。
 */
export function readAstralZipBlob(archive: IAstralZip.Zip, fileName: string): Promise<Blob> {
	return getAstralZipFile(archive, fileName).async("blob");
}
