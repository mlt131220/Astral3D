/**
 * 创建共用并发队列的请求函数，达到上限后按提交顺序等待。
 * @param limit - 同时执行的请求数上限，应为正整数，0 按 1 处理。
 * @param timeout - 默认超时毫秒数，false 或 0 禁用，true 按 1 毫秒处理。
 * @returns 接收 URL 和选项对象的函数。请传入选项对象，通过 onSuccess 和 onError 接收结果。
 * 非零的 options.timeout 覆盖默认值。超时会尝试中止请求，并将“请求超时”传给 onSuccess。
 */
export function fetchController(limit: number, timeout: number | boolean) {
    limit = limit || 1;
    timeout = timeout || false;
    let count = 0, pool: any = [];

    return function (url: string, options?: any) {
        // 通过AbortController 控制 取消fetch 请求
        let controller = new AbortController();
        let signal = controller.signal;
        // 判断是否需要超时
        let isTimeout = options && options.timeout || timeout;

        // 控制请求超时
        let timeoutPromise = () => {
            return new Promise((reject) => {
                setTimeout(() => {
                    // resolve('请求超时');
                    reject('请求超时');
                    controller.abort();
                }, options?.timeout || timeout)
            })
        }

        // 返回fetch 本身
        let taskPromise = () => new Promise((resolve, reject) => {
            fetch(url, { signal, ...options }).then(res => {
                resolve(res);
            }).catch(err => {
                reject(err)
            })
        });

        // 通过Promise.race可以控制超时，并在访问结果中 去继续调用等待池中的请求
        let task = () => (isTimeout ? Promise.race([timeoutPromise(), taskPromise()]) : taskPromise())
            .then((res) => {
                options.onSuccess && options.onSuccess(res)
                next();
            })
            .catch((err) => {
                options.onError && options.onError(err)
                next();
            });

        // 定一个next 控制等待队列中的请求继续并发调用
        let next = () => {
            // 每执行一次next count - 1，然后比较当前的count 与 limit
            // 如果小于limit 循环执行limit-count 次
            count--;
            if (count < limit && pool.length) {
                let n = limit - count;
                for (let i = 0; i < n; i++) {
                    let curTask: any = pool.shift();
                    curTask();
                    ++count;
                }
            }
        };

        // 比较count与limit 大于等于limit的推入等待队列 小于limit的 count + 1，并执行fetch请求
        if (count >= limit) {
            pool.push(task);
        } else {
            ++count;
            task();
        }
    }
}
