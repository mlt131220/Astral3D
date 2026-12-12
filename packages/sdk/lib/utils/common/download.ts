/**
 * 下载 Blob 二进制对象，并在触发下载后释放临时 URL。
 * @param blob - 用于创建临时 URL 的 Blob。
 * @param filename - 建议保存的文件名，空值时使用 data.json。
 */
export function downloadBlob(blob, filename) {
    const link = document.createElement('a');

    link.download = filename || 'data.json';
    const blobUrl = URL.createObjectURL(blob);
    try {
        link.href = blobUrl;
        link.dispatchEvent(new MouseEvent('click'));
    } finally {
        // 延迟回收，为浏览器启动下载预留时间；触发异常时同样释放本次 URL。
        setTimeout(() => URL.revokeObjectURL(blobUrl), 100);
    }
}

/**
 * 将缓冲区内容作为通用二进制文件下载。
 * @param buffer - 要写入文件的 ArrayBuffer。
 * @param filename - 建议保存的文件名，空值时使用 data.json。
 */
export function saveArrayBuffer(buffer, filename) {
    downloadBlob(new Blob([buffer], {type: 'application/octet-stream'}), filename);
}

/**
 * 触发浏览器下载纯文本文件。
 * @param text - 写入文件的字符串。
 * @param filename - 建议保存的文件名，空值时使用 data.json。
 */
export function saveString(text, filename) {
    downloadBlob(new Blob([text], {type: 'text/plain'}), filename);
}
