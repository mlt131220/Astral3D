/**
 * 创建一个 div 并追加到当前文档的 body 末尾。
 * @returns 已挂载的容器元素。
 */
export function createDivContainer(): HTMLDivElement {
    const div = document.createElement("div");
    document.body.appendChild(div);
    return div;
}
