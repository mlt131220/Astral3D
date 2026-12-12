/**
 * @author ErSan
 * @email  mlt131220@163.com
 * @date   2025/4/26 13:59
 * @description 应用的全局配置，会存储在本地缓存
 */
import {Storage} from "./Storage";
import {deepAssign, getNestedProperty} from "@/utils";
import {ROAMING_CHARACTERS} from "@/constant";

/** 管理应用级主题、快捷键、历史序列化和漫游角色等偏好，按顶层键持久化。 */
class Config {
    protected storage: Storage;
    public config: IAppConfig.Config;

    /**
     * 初始化默认配置，随后异步读取本地偏好。
     * @param storage - 保存和恢复应用配置的本地存储。
     */
    constructor(storage: Storage) {
        this.storage = storage;

        this.config = {
            // UI相关配置
            theme: 'os',
            mainColor: '#7FE7C4',
            // 历史记录功能是否启用
            history: false,
            // 快捷键相关配置
            shortcuts: {
                translate: 'w',
                rotate: 'e',
                scale: 'r',
                undo: 'z',
                focus: 'f',
            },
            //漫游角色
            roamingCharacter: ROAMING_CHARACTERS.JACKIE
        };

        this.syncStorage();
    }

    /**
     * 将初始值递归合并到当前配置，然后按本地优先的规则异步同步。
     * @param _config - 要补充或替换的配置项，数组整体替换。
     */
    setConfig(_config:Record<string, any>){
        deepAssign(this.config,_config);

        this.syncStorage();
    }

    /**
     * 逐项发起异步同步，立即返回。本地缺项或读取失败时写入内存值。
     * 已存值覆盖内存值，对象配置以顶层键为单位浅合并并回写。
     */
    syncStorage(){
        for (let key of Object.keys(this.config)) {
            this.storage.getConfigItem(key).then(_value => {
                if(_value === null){
                    this.storage.setConfigItem(key, this.config[key])
                }else{
                    let newVal = _value;
                    // 有可能会在代码开发过程中增加新的配置项
                    if(this.config[key] && typeof this.config[key] === "object"){
                        newVal = Object.assign({},this.config[key],_value);
                    }
                    this.config[key] = newVal;

                    if(newVal !== _value){
                        this.storage.setConfigItem(key, newVal)
                    }
                }
            }).catch(() => {
                this.storage.setConfigItem(key, this.config[key])
            })
        }
    }

    /**
     * 读取当前内存中的应用配置。
     * @param key - 点分属性路径，例如 shortcuts.translate。
     * @returns 对应的配置值，路径缺失时返回 undefined。
     */
    getKey(key:string): any {
        return getNestedProperty(this.config,key);
    }

    /**
     * 立即修改内存值，并异步保存该路径所属的整个顶层配置项。
     * @param key - 点分属性路径，所有中间对象须已存在。
     * @param value - 要写入末级属性的新值。
     * @throws 路径中的中间对象缺失时抛出 TypeError。
     */
    setKey(key:string,value:unknown) {
        const keys = key.split(".");

        if(keys.length === 1){
            this.config[key] = value;
            this.storage.setConfigItem(key,value);

            return;
        }

        let obj = this.config;
        for (let i = 0; i < keys.length; i++){
            if(keys.length - i === 1){
                obj[keys[i]] = value;
                break;
            }

            obj = obj[keys[i]];
        }
        this.storage.setConfigItem(keys[0],this.config[keys[0]]);
    }

    /**
     * 查询操作对应的快捷键。
     * @param key - 操作名称，例如 translate 或 undo。
     * @returns 当前按键配置，未配置时返回 undefined。
     */
    getShortcutItem(key: string) {
        return this.config.shortcuts[key];
    }

    /**
     * 修改一个操作的快捷键并保存整组快捷键配置。
     * @param key - 操作名称，例如 rotate。
     * @param value - 分配给该操作的按键。
     * @returns 保存成功后以整组快捷键配置兑现的 Promise。
     */
    setShortcutItem(key: string,value:any) {
        this.config.shortcuts[key] = value;
        return this.storage.setConfigItem("shortcuts", this.config.shortcuts)
    }

    /** 异步删除当前所有顶层键对应的本地记录，保留内存配置。 */
    clear() {
        for (let key of Object.keys(this.config)) {
            this.storage.removeConfigItem(key);
        }
    }
}

export {Config};
