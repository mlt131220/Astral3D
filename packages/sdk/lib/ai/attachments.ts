import { App } from "@astral3d/engine";
import type { Attachment, Capabilities, PendingFile } from "../../types/AI";

const formats = {
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	png: "image/png",
	txt: "text/plain",
	md: "text/markdown",
	markdown: "text/markdown",
	json: "application/json",
	pdf: "application/pdf",
};

/** 返回当前模型支持的附件扩展名，供文件选择器筛选。 */
export function accepts(cap?: Capabilities) {
	return Object.entries(formats)
		.filter(([, mime]) => {
			const visual = mime.startsWith("image/");
			const limit = visual ? cap?.visualInput : cap?.fileInput;
			return (
				(visual ? cap?.visualInputSupported : cap?.fileInputSupported) &&
				limit &&
				limit.mode !== "disabled" &&
				limit.mimeTypes.includes(mime) &&
				!(limit.mode === "text_inline" && mime === "application/pdf")
			);
		})
		.map(([ext]) => "." + ext);
}

/** 校验扩展名、MIME 和原始文件大小，返回上传时使用的 MIME。 */
export function checkFile(file: File, cap?: Capabilities): string {
	const ext = file.name.split(".").pop()!.toLowerCase();
	const mime = formats[ext as keyof typeof formats];
	if (!accepts(cap).includes("." + ext) || (file.type && file.type !== mime && !(mime === "text/markdown" && file.type === "text/plain"))) {
		throw Error("不支持此附件类型或文件扩展名与类型不符");
	}
	const limit = mime.startsWith("image/") ? cap!.visualInput : cap!.fileInput;
	if (!file.size || file.size > limit.maxBytes) throw Error("附件为空或超出大小限制 " + limit.maxBytes + " B");
	return mime;
}

/** 按本轮图片和文件配额校验，截图占用一个图片名额。 */
export function checkCount(files: PendingFile[], screen: boolean, cap?: Capabilities) {
	const images = files.filter(item => item.mimeType.startsWith("image/")).length;
	if (images + Number(screen) > (cap?.visualInputSupported ? cap.visualInput.maxCount : 0)) {
		throw Error("图片数量超限，视口截图也占用一个名额");
	}
	if (files.length - images > (cap?.fileInputSupported ? cap.fileInput.maxCount : 0)) throw Error("文件数量超限");
}

export async function withScreenshot<T>(signal: AbortSignal, consume: (image: HTMLImageElement) => Promise<T>) {
	signal.throwIfAborted();
	const image = await App.viewer!.getViewportImage();
	try {
		await image.decode();
		signal.throwIfAborted();
		return await consume(image);
	} finally {
		URL.revokeObjectURL(image.src);
	}
}

function screenshot(signal: AbortSignal, mime: string) {
	return withScreenshot(signal, async image => {
		const canvas = document.createElement("canvas");
		const ratio = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
		canvas.width = Math.round(image.naturalWidth * ratio);
		canvas.height = Math.round(image.naturalHeight * ratio);
		canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
		const blob = await new Promise<Blob>((resolve, reject) =>
			canvas.toBlob(data => (data ? resolve(data) : reject(Error("视口截图压缩失败"))), mime, 0.82)
		);
		return new File([blob], mime === "image/jpeg" ? "viewport.jpg" : "viewport.png", { type: mime });
	});
}

function encode(file: File, mimeType: string, signal: AbortSignal): Promise<Attachment> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		const stop = () => reader.abort();
		reader.onloadend = () => signal.removeEventListener("abort", stop);
		reader.onerror = () => reject(Error("无法读取附件，请重新选择"));
		reader.onabort = () => reject(signal.reason);
		reader.onload = () => resolve({ name: file.name, mimeType, size: file.size, dataUrl: String(reader.result) });
		signal.throwIfAborted();
		signal.addEventListener("abort", stop);
		reader.readAsDataURL(file.slice(0, file.size, mimeType));
	});
}

export async function encodeAttachments(files: PendingFile[], screen: boolean, cap: Capabilities | undefined, signal: AbortSignal) {
	checkCount(files, screen, cap);
	const pending = [...files];
	if (screen) {
		const file = await screenshot(signal, cap!.visualInput.mimeTypes.includes("image/jpeg") ? "image/jpeg" : "image/png");
		pending.push({ file, mimeType: checkFile(file, cap) });
	}
	const visualAttachments: Attachment[] = [];
	const fileAttachments: Attachment[] = [];
	for (const { file, mimeType: type } of pending) {
		const target = type.startsWith("image/") ? visualAttachments : fileAttachments;
		target.push(await encode(file, type, signal));
	}
	return {
		...(visualAttachments.length && { visualAttachments }),
		...(fileAttachments.length && { fileAttachments }),
	};
}
