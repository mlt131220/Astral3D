import {SignalsRegister} from "@/utils/signals/signalRegister";

/** 通过已注册的信号名管理监听器和派发状态。 */
interface SignalMethods<T = any> {
	/**
	 * 持续监听信号，重复注册相同回调和上下文不会重复执行。
	 * @param signalName - 已注册的信号名。
	 * @param listener - 接收派发参数的回调。
	 * @param listenerContext - 调用回调时绑定的 this。
	 * @param priority - 优先级，默认为 0，数值越大越先执行。
	 * @throws 相同回调和上下文已注册为一次性监听器时抛出错误。
	 */
	add(
		signalName: string,
		listener: (...params: T[]) => void,
		listenerContext?: any,
		priority?: Number
	): void;
	/**
	 * 添加首次执行后自动移除的监听器。
	 * @param signalName - 已注册的信号名。
	 * @param listener - 接收首次派发参数的回调。
	 * @param listenerContext - 调用回调时绑定的 this。
	 * @param priority - 优先级，默认为 0，数值越大越先执行。
	 * @throws 相同回调和上下文已注册为持续监听器时抛出错误。
	 */
	addOnce(
		signalName: string,
		listener: (...params: T[]) => void,
		listenerContext?: any,
		priority?: Number
	): void;
	/**
	 * 按优先级同步派发启用的信号。
	 * @param signalName - 要派发的信号名。
	 * @param params - 依次传给监听器的参数。
	 */
	dispatch(signalName: string, ...params: T[]): void;
	/**
	 * 移除指定回调和上下文对应的绑定。
	 * @param signalName - 监听器所属的信号名。
	 * @param listener - 注册时传入的函数引用。
	 * @param context - 注册时使用的上下文。
	 */
	remove(signalName: string, listener: (...params: T[]) => void, context?: any): void;
	/**
	 * 清除指定信号上的全部监听器，保留信号本身。
	 * @param signalName - 要清空监听器的信号名。
	 */
	removeAll(signalName: string): void;
	/**
	 * 控制后续派发是否生效。
	 * @param signalName - 要切换状态的信号名。
	 * @param active - false 暂停派发，true 恢复派发。
	 */
	setActive(signalName: string, active: boolean): void;
	/**
	 * 在监听器中阻止本次派发继续调用后续监听器。
	 * @param signalName - 正在派发的信号名。
	 */
	halt(signalName: string): void;
	/**
	 * 销毁信号的监听器和内部数据，注册表仍保留该键。再次使用前需重新注册。
	 * @param signalName - 要销毁的信号名。
	 */
	dispose(signalName: string): void;
	/**
	 * 查询监听器绑定。
	 * @param signalName - 要查询的信号名。
	 * @param listener - 注册时传入的函数引用。
	 * @param context - 注册时使用的上下文。
	 * @returns 回调和上下文均匹配时为 true。
	 */
	has(signalName: string, listener: (...params: T[]) => void, context?: any): boolean;
}

/**
 * 获取操作共享信号注册表的方法。各方法直接访问指定信号，使用前需先注册信号名。
 * @returns 可解构使用的监听、派发和生命周期管理方法。
 */
export function useSignal(): SignalMethods {
	const add = (
		signalName: string,
		listener: (...params: any) => void,
		listenerContext?: any,
		priority?: Number
	): void => {
		SignalsRegister[signalName].add(listener, listenerContext, priority);
	};

	const addOnce = (
		signalName: string,
		listener: (...params: any) => void,
		listenerContext?: any,
		priority?: number
	): void => {
		SignalsRegister[signalName].addOnce(listener, listenerContext, priority);
	};

	const dispatch = (signalName: string, ...params: any): void => {
		SignalsRegister[signalName].dispatch(...params);
	};

	const remove = (
		signalName: string,
		listener: (...params: any) => void,
		context?: any
	): void => {
		SignalsRegister[signalName].remove(listener, context);
	};

	const removeAll = (signalName: string): void => {
		SignalsRegister[signalName].removeAll();
	};

	const setActive = (signalName: string, active: boolean): void => {
		SignalsRegister[signalName].active = active;
	};

	const halt = (signalName: string): void => {
		SignalsRegister[signalName].halt();
	};

	const dispose = (signalName: string): void => {
		SignalsRegister[signalName].dispose();
	};

	const has = (
		signalName: string,
		listener: (...params: any) => void,
		context?: any
	): boolean => {
		return SignalsRegister[signalName].has(listener, context);
	};

	return { add, addOnce, dispatch, remove, removeAll, setActive, halt, dispose, has };
}

/**
 * 向共享信号添加持续监听器。
 * @param signalName - 已注册的信号名。
 * @param listener - 每次派发时接收参数的回调。
 * @param listenerContext - 回调的 this，也用于区分同一函数的不同绑定。
 * @param priority - 优先级，默认为 0，值越大越先执行，同级按注册顺序执行。
 * @throws 相同回调和上下文已注册为一次性监听器时抛出错误。
 */
export function useAddSignal(
	signalName: string,
	listener: (...params: any) => void,
	listenerContext?: any,
	priority?: Number
): void {
	SignalsRegister[signalName].add(listener, listenerContext, priority);
}

/**
 * 添加首次执行后自动解除的监听器。
 * @param signalName - 已注册的信号名。
 * @param listener - 接收派发参数的一次性回调。
 * @param listenerContext - 调用回调时绑定的 this。
 * @param priority - 优先级，默认为 0，值越大越先执行。
 * @throws 相同回调和上下文已注册为持续监听器时抛出错误。
 */
export function useAddOnceSignal(
	signalName: string,
	listener: (...params: any) => void,
	listenerContext?: any,
	priority?: number
){
	SignalsRegister[signalName].addOnce(listener, listenerContext, priority);
}

/**
 * 同步派发共享信号，停用的信号会跳过本次派发。
 * @param signalName - 已注册的信号名。
 * @param arg - 按原顺序传给监听器的参数。
 */
export function useDispatchSignal(signalName: string, ...arg): void {
	SignalsRegister[signalName].dispatch(...arg);
}

/**
 * 移除注册时未指定上下文的监听器。带上下文的绑定需使用 useSignal().remove。
 * @param signalName - 监听器所属的信号名。
 * @param listener - 注册时传入的函数引用。
 */
export function useRemoveSignal(signalName: string, listener: (...params: any) => void): void {
	SignalsRegister[signalName].remove(listener);
}

/**
 * 切换共享信号的派发开关，保留现有监听器。
 * @param signalName - 已注册的信号名。
 * @param active - false 暂停派发，true 恢复派发。
 */
export function useSetSignalActive(signalName: string, active: boolean): void{
	SignalsRegister[signalName].active = active;
};
