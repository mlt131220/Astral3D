import {loadPluginAsync} from "./pluginLoader";
import Builtin from "./builtin/builtin";
import {useDispatchSignal} from "@/hooks";

/** SDK 插件的生命周期约定。插件管理器以 name 作为注册、查找和卸载的唯一标识。 */
export interface Plugin {
    name: string; // 插件名称，插件的唯一标识
    version:number; // 插件版本号
    icon:string; // 插件图标
    /**
     * 安装插件所需的资源和监听。管理器在登记新插件前调用，遇到已注册的同名插件时跳过。
     * @param config - 注册方传入的插件专用配置，未指定时为 undefined。
     */
    install(config?: any): void;
    /** 在管理器移除插件记录前解除监听并释放插件持有的资源。 */
    uninstall(): void;
    /** 执行已安装插件的入口操作，例如响应用户在插件面板中的点击。 */
    run(): void;
}

/** 通过 viewer.modules.plugin 管理当前视口的插件，按插件名称维护安装顺序。 */
export class PluginManager {
    public plugins: Map<string, Plugin> = new Map(); // 已加载插件

    /** 创建空的插件表并调用内置插件注册入口。 */
    constructor() {
        // 载入内置插件
        new Builtin(this);
    }

    /**
     * 读取可供插件面板展示的条目。
     * @returns 按注册顺序排列的新数组，每项仅包含 name 和 icon。
     */
    get list(){
        const list:IPlugin.Item[] = [];
        for (const plugin of this.plugins.values()) {
            list.push({
                name:plugin.name,
                icon:plugin.icon
            })
        }
        return list;
    }

    /**
     * 依次动态导入插件模块，加载过程会执行模块代码，仅接受可信来源。
     * @param pluginPaths - 模块地址或地址数组，每个模块应默认导出一个插件实例。
     * @param autoUse - 是否在每个模块加载后立即安装，默认只加载。
     * @returns 成功时得到按输入顺序排列的实例数组。某项导入失败或无默认导出时提前返回 undefined，已安装的插件会保留。
     */
    async loadAsync(pluginPaths: string | string[],autoUse = false){
        let plugins:Plugin[] = [];

        for (const src of pluginPaths) {
            const plugin = await loadPluginAsync(src);

            if(!plugin) {
                console.error(`插件加载失败: ${src},该插件不存在！`);
                return;
            }

            if(autoUse){
                this.use(plugin);
            }

            plugins.push(plugin);
        }

        return plugins;
    }

    /**
     * 安装插件并派发 pluginInstall。已存在同名插件时跳过安装。
     * @param plugin - 提供名称和安装方法的插件实例。
     * @param config - 原样传给插件 install 方法的配置。
     * @returns 当前管理器，可继续链式调用。
     */
    use(plugin: Plugin, config?: any): this {
        // 防止重复注册
        if (this.plugins.has(plugin.name)) return this;

        // 注册插件
        plugin.install(config);
        this.plugins.set(plugin.name, plugin);
        useDispatchSignal("pluginInstall",plugin);

        return this;
    }

    /**
     * 按注册名称读取插件。
     * @template T - 调用方预期的插件类型，运行时仅按名称查找。
     * @param pluginName - 插件的 name，区分大小写。
     * @returns 已安装的实例，未注册时为 undefined。
     */
    getPlugin<T extends Plugin>(pluginName: string): T | undefined {
        return this.plugins.get(pluginName) as T;
    }

    /**
     * 按传入的顺序批量查找插件，保留重复名称。
     * @template T - 与各名称对应的插件类型列表。
     * @param pluginNames - 要查找的插件名称列表。
     * @returns 与输入等长的数组。即使类型参数没有声明空项，未注册的名称仍会对应 undefined。
     */
    getPlugins<T extends Plugin[]>(pluginNames: string[]): T | undefined {
        return pluginNames.map((pluginName) => this.getPlugin(pluginName)) as T;
    }

    /**
     * 将单个插件名称统一为列表形式。
     * @param names - 插件名称或名称数组。
     * @returns 单个名称组成的新数组，传入数组时返回原引用。
     */
    getStrings(names: string | string[]): string[] {
        if (!Array.isArray(names)) {
            names = [names];
        }

        return names;
    }

    /**
     * 顺序访问已安装插件，跳过未注册的名称。
     * @param pluginNames - 单个名称或名称数组，重复的名称会触发多次访问。
     * @param callback - 同步接收插件名称 name 和实例 plugin 的回调。
     */
    traverse(pluginNames: string | string[], callback: (data: { name: string, plugin: Plugin }) => void) {
        this.getStrings(pluginNames).forEach(name => {
            if (!this.plugins.has(name)) return;

            callback({
                name,
                plugin: <Plugin>this.getPlugin(name)
            })
        })
    }

    /**
     * 顺序调用已安装插件的 run 方法，不等待异步任务完成。
     * @param pluginNames - 单个名称或名称数组。
     * @returns 当前管理器。
     */
    run(pluginNames: string | string[]) {
        this.traverse(pluginNames, ({plugin}) => {
            if (typeof plugin.run === 'function') {
                plugin.run();
            }
        })

        return this;
    }

    /**
     * 调用插件的卸载方法后移除注册记录，并为每个已卸载的插件派发 pluginUninstall。
     * @param pluginNames - 单个名称或名称数组，未安装的插件会被跳过。
     * @returns 当前管理器。
     */
    uninstall(pluginNames: string | string[]): this {
        this.traverse(pluginNames, ({name, plugin}) => {
            // 获取插件的卸载函数并执行
            if (typeof plugin.uninstall === 'function') {
                plugin.uninstall();
            }

            this.plugins.delete(name);
            useDispatchSignal("pluginUninstall",name);

        })

        return this;
    }
}
