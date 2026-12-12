/**
 * 浏览器报告的平台名称是否包含 MAC，忽略大小写。
 */

export const IS_MAC = navigator.platform.toUpperCase().indexOf('MAC') >= 0;

/**
 * 检查值是否为空值。
 * @param v - 待检查的值。
 * @returns 仅 null 或 undefined 返回 true。
 */
export const isNil = (v) => v === null || v === undefined;

/**
 * 通过 Object.keys 检查对象是否为空。
 * @param obj - 待检查的对象。
 * @returns 非空引用、非数组且没有自有可枚举字符串属性的对象返回 true。
 */
export const isEmptyObject = (obj:object) => typeof obj === 'object' && obj !== null && !Array.isArray(obj) && Object.keys(obj).length === 0;
