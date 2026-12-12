/**
 * @author ErSan
 * @email  mlt131220@163.com
 * @date   2025/2/24 下午2:21
 * @description 日志记录器
 */
import {useAddSignal, useDispatchSignal,useRemoveSignal} from '@/hooks';

/** 一条日志记录，包含写入时的列表长度、消息、本地时间和级别。 */
export interface ILog {
    id: number;
    message: string;
    time: string;
    level: string;
}

let _delLogFn,_clearLogFn,_historyChangedFn;
/** 在内存中按时间倒序保存日志，并通过信号接收历史变更、删除和清空请求。 */
class Logger {
    static Enum = Object.freeze({
        TRACE: "trace",
        DEBUG: "debug",
        INFO: "info",
        WARN: "warn",
        ERROR: "error"
    });

    // 是否启用日志
    enabled: boolean = true;

    // 日志信息
    logs: ILog[] = [];

    /** 订阅日志管理和命令历史信号。 */
    constructor() {
        _delLogFn = this.delLog.bind(this);
        useAddSignal("deleteLog",_delLogFn);
        _clearLogFn = this.clearLogs.bind(this);
        useAddSignal("clearLogs",_clearLogFn);
        _historyChangedFn = this.historyChanged.bind(this);
        useAddSignal("historyChanged",_historyChangedFn);
    }

    /**
     * 启用日志时将记录插入列表开头，并派发 addLog 信号。
     * @param methodName - 写入记录的日志级别。
     * @param message - 日志正文。
     */
    log(methodName:string,message:string){
        if(!this.enabled) return;

        const _log = {
            id: this.logs.length,
            message,
            level: methodName,
            time: new Date().toLocaleString()
        }

        this.logs.unshift(_log);

        useDispatchSignal("addLog", _log, this.logs);
    }

    /**
     * 写入跟踪日志。
     * @param message - 执行过程的详细信息。
     */
    trace(message:string) { this.log(Logger.Enum.TRACE, message); }
    /**
     * 写入调试日志。
     * @param message - 排查问题所需的调试信息。
     */
    debug(message:string) { this.log(Logger.Enum.DEBUG, message); }
    /**
     * 写入普通信息日志。
     * @param message - 要记录的运行状态或操作。
     */
    info(message:string) { this.log(Logger.Enum.INFO, message); }
    /**
     * 写入警告日志。
     * @param message - 需要关注的情况。
     */
    warn(message:string) { this.log(Logger.Enum.WARN, message); }
    /**
     * 写入错误日志。
     * @param message - 错误详情。
     */
    error(message:string) { this.log(Logger.Enum.ERROR, message); }

    /**
     * 删除列表中所有同 ID 的日志。
     * @param _log - 提供匹配 ID 的记录。
     */
    delLog(_log: ILog) {
        this.logs = this.logs.filter(log => log.id!== _log.id);
    }

    /**
     * 将当前日志列表替换为空数组。
     */
    clearLogs() {
        this.logs = [];
    }

    /**
     * 将有名称的历史命令记为普通信息，按需附带对象名和变更前后的值。
     * @param cmd - historyChanged 信号传入的命令，没有名称时跳过。
     */
    historyChanged(cmd){
        if(!cmd?.name) return;

        let msg = cmd.name;
        const postposition = ['AddObjectCommand','RemoveObjectCommand','MoveObjectCommand'];
        if(postposition.includes(cmd.type)){
            msg = `${msg}: ${cmd.object.name} `;
        }else if(cmd.object){
            msg = `${cmd.object.name} ${msg.toLowerCase()}`;
        }

        if(cmd.newValue !== undefined && cmd.oldValue !== undefined){
            let newValue = cmd.newValue;
            let oldValue = cmd.oldValue;
            if(typeof newValue === 'object'){
                newValue = JSON.stringify(newValue);
            }
            if(typeof oldValue === 'object'){
                oldValue = JSON.stringify(oldValue);
            }

            msg = `${msg}: ${oldValue} ⇒ ${newValue}`;
        }

        this.info(msg);
    }

    /** 解除信号订阅，保留现有日志和直接写入能力。 */
    dispose() {
        useRemoveSignal("deleteLog",_delLogFn)
        _delLogFn = null;
        useRemoveSignal("clearLogs",_clearLogFn)
        _clearLogFn = null;
        useRemoveSignal("historyChanged",_historyChangedFn)
        _historyChangedFn = null;
    }
}

/** SDK 共用的日志记录器，默认启用。 */
export const logger = new Logger();

export default logger;
