/**
 * 从根对象逐级读取指定路径的属性。
 * @param obj - 查找起点。
 * @param path - 用点分隔的属性名，例如 a.b.c。
 * @returns 末级属性值，路径缺失或中间值为空时返回 undefined。
 */
export function getNestedProperty(obj:object, path:string):any {
    return path.split('.').reduce((o, key) => o?.[key], obj);
}

/**
 * 转义正则表达式中的元字符，供字面量匹配使用。
 * @param str - 要匹配的原文。
 * @returns 可拼入正则表达式的字符串。
 */
export function escapeRegExp(str:string) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 查询浏览器的深色模式偏好。
 * @returns 偏好深色时返回 'dark'，否则返回 'light'。
 */
export function getOsTheme(){
    const isDarkTheme = window.matchMedia("(prefers-color-scheme: dark)"); // 是深色
    if (isDarkTheme.matches) {
        return 'dark';
    } else {
        return "light";
    }
}

/**
 * 按根元素内联 fontSize 的数值换算长度。
 * @param rem - 以 rem 为单位的长度。
 * @returns 内联字号以 px 指定时得到的像素数，未设置字号时返回 NaN。
 */
export function remToPxNumber(rem: number): number {
    const f = parseFloat(document.documentElement.style.fontSize);
    return f * rem;
}
