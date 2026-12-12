import localforage from 'localforage';

/** 用三个独立的 localForage 实例分别保存模型、通用数据和应用配置。 */
class Storage {
    public dbs: { modelsDB: LocalForage,otherDB:LocalForage,configDB:LocalForage };

    /** 创建并保存本地存储实例。 */
    constructor() {
        this.dbs = this.initDB();
    }

    /**
     * 按固定库名创建一组存储实例，不清空已有数据。
     * @returns 分别访问 modelsDB、otherDB 和 configDB 的实例集合。
     */
    initDB(){
        return {
            modelsDB: localforage.createInstance({
                name: 'modelsDB',
            }),
            otherDB: localforage.createInstance({
                name: 'otherDB'
            }),
            configDB: localforage.createInstance({
                name: 'configDB'
            })
        }
    }

    /**
     * 发起模型写入后立即返回，覆盖同名记录。
     * @param key - 模型缓存键。
     * @param value - 要缓存的模型数据。
     */
    setModel(key: string, value: any){
        this.dbs.modelsDB.setItem(key, value);
    }

    /**
     * 读取本地模型缓存。
     * @param key - 写入模型时使用的键。
     * @returns 异步取得的模型数据，未命中时为 null。
     */
    async getModel(key: string){
        return await this.dbs.modelsDB.getItem(key);
    }

    /**
     * 删除指定的模型缓存。
     * @param key - 要移除的模型缓存键。
     * @returns 删除完成时兑现的 Promise。
     */
    removeModel(key: string){
        return this.dbs.modelsDB.removeItem(key);
    }

    /**
     * 发起通用数据写入后立即返回，覆盖同名记录。
     * @param key - 通用数据的存储键。
     * @param value - 要保存的数据。
     */
    setOtherItem(key: string, value: any){
        this.dbs.otherDB.setItem(key, value);
    }

    /**
     * 从通用数据库读取一条记录。
     * @param key - 写入数据时使用的键。
     * @returns 异步取得的记录值，未命中时为 null。
     */
    async getOtherItem(key:string){
        return await this.dbs.otherDB.getItem(key);
    }
    
    /**
     * 删除一条通用数据记录。
     * @param key - 待删除记录的存储键。
     * @returns 删除完成时兑现的 Promise。
     */
    removeOtherItem(key: string){
        return this.dbs.otherDB.removeItem(key);
    }

    /**
     * 写入或替换一条本地配置。
     * @param key - 配置项的存储键。
     * @param value - 要保存的完整配置值。
     * @returns 写入成功后以保存值兑现的 Promise。
     */
    setConfigItem(key: string, value: any){
        return this.dbs.configDB.setItem(key, value);
    }

    /**
     * 读取一条本地配置。
     * @param key - 配置项的存储键。
     * @returns 异步取得的配置值，未设置时为 null。
     */
    async getConfigItem(key:string){
        return await this.dbs.configDB.getItem(key);
    }

    /**
     * 删除一条本地配置。
     * @param key - 要删除的配置项存储键。
     * @returns 删除完成时兑现的 Promise。
     */
    removeConfigItem(key: string){
        return this.dbs.configDB.removeItem(key);
    }
}

export {Storage};
