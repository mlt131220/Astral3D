import "./wasm_exec.js";

/**
 * 加载 TinyGo 编译的 WebAssembly 模块并启动 AstralGo 运行时。
 * @param opts - 加载选项，wasmUrl 指向待实例化的模块文件。
 * @returns 调用运行时启动方法后返回的模块实例，无需等待程序退出。
 * @throws wasmUrl 为空或模块实例化失败时，Promise 被拒绝。
 */
export function injectWasm(opts: { wasmUrl: string }): Promise<any> {
	return new Promise((resolve, reject) => {
		if (!opts.wasmUrl) {
			reject("wasmUrl requires valid URL");
			return;
		}

		// @ts-ignore
		const go = new AstralGo();

		const done = obj => {
			const wasm = obj.instance;
			go.run(wasm);

			resolve(wasm);
		};

		if ("instantiateStreaming" in WebAssembly) {
			WebAssembly.instantiateStreaming(fetch(opts.wasmUrl), go.importObject)
				.then(function (obj) {
					done(obj);
				})
				.catch(function (err) {
					reject(err);
				});
		} else {
			fetch(opts.wasmUrl)
				.then(resp => resp.arrayBuffer())
				.then(bytes =>
					WebAssembly.instantiate(bytes, go.importObject)
						.then(function (obj) {
							done(obj);
						})
						.catch(function (err) {
							reject(err);
						})
				);
		}
	});
}
