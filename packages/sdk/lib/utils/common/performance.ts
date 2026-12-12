/**
 * 连续调用时重置计时器，停止调用一段时间后执行回调。
 * @param func - 接收最后一次调用参数的回调。
 * @param wait - 从最后一次调用起等待的毫秒数。
 * @returns 每次调用都会推迟执行的防抖函数。
 */
export function debounce(func, wait): (...args: any[]) => void {
    let timer: NodeJS.Timeout | null = null;
    return function(){
        if (timer) {
            clearTimeout(timer);
        }
        timer = setTimeout(() => {
            func(...arguments)
        }, wait);
    };
}

/**
 * 首次调用时立即执行回调，此后仅在距上次执行至少 wait 毫秒时再次执行。
 * @param func - 接收本次调用参数的回调。
 * @param wait - 两次执行之间的最短间隔，单位为毫秒。
 * @returns 丢弃间隔内调用的节流函数。
 */
export function throttle(func, wait:number):(...args: any[]) => void {
    // 上一次执行函数的时间戳，初始值为 0
    let lastTime = 0;

    // 返回一个闭包函数，作为节流后的函数
    return function () {
        // 获取当前时间戳
        const now = Date.now();

        // 如果当前时间与上一次执行时间的差值大于等于 wait，则执行函数
        if (now - lastTime >= wait) {
            // 更新上一次执行函数的时间戳
            lastTime = now;
            // 调用原始函数，并传入参数
            func(...arguments);
        }
    };
}
