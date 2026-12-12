import {saveArrayBuffer, saveString, getAnimations, getAnimationClips} from '@/utils';
import App from "@/core/app/App";

/**
 * 将当前选中对象或场景导出为浏览器下载文件。
 * 对象导出要求 App.selected 有值，未选中时直接返回。
 * 场景导出通过 App.getSceneWithoutIgnore 复制场景，跳过标记为 ignore 的顶层对象。
 */
class Export {
    /** 创建导出工具。每次调用导出方法时才读取 App 中的场景或选区。 */
    constructor() {
    }

    /*********************************导出物体*******************************************/
    /** 序列化选中对象及其子树，下载 Three.js 对象文件 Astral3DModel.json。 */
    exportObjectToJSON() {
        if(!App.selected) return;

        const json = App.selected.toJSON();
        let output:string;
        try {
            output = JSON.stringify(json, null, '\t');
            output = output.replace(/[\n\t]+([\d\.e\-\[\]]+)/g, '$1');
        } catch (e) {
            output = JSON.stringify(json);
        }

        saveString(output, 'Astral3DModel.json');
    }

    /**
     * 收集选中对象子树的动画剪辑，导出二进制 Astral3DModel.glb。
     * @returns 提交导出任务后完成的 Promise。下载在解析回调中触发，解析失败时写入 App 日志。
     */
    async exportObjectToGlb() {
        if(!App.selected) return;

        const animations = getAnimationClips(App.selected);

        const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');

        const exporter = new GLTFExporter();

        exporter.parse(
            App.selected,
            function (result) {
                saveArrayBuffer(result, 'Astral3DModel.glb');
            },
            (err) => {
                App.log.info(`导出物体为glb错误：${err.message}`)
            },
            { binary: true, animations: animations }
        );
    }

    /**
     * 导出选中对象为 Astral3DModel.gltf，传给导出器的动画列表从整个场景收集。
     * @returns 调用解析器后完成的 Promise，文件下载由成功回调触发。
     */
    async exportObjectToGltf() {
        if(!App.selected) return;

        const animations = getAnimations();

        const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
        const exporter = new GLTFExporter();

        exporter.parse(
            App.selected,
            function (result) {
                saveString(JSON.stringify(result, null, 2), 'Astral3DModel.gltf');
            },
            () => { },
            { animations: animations }
        );
    }

    /**
     * 将选中对象的可导出几何写入 Astral3DModel.obj，未另外生成 MTL 文件。
     * @returns 加载 OBJ 导出器并发起文本下载后完成的 Promise。
     */
    async exportObjectToObj() {
        if(!App.selected) return;

        const { OBJExporter } = await import('three/examples/jsm/exporters/OBJExporter.js');

        const exporter = new OBJExporter();

        saveString(exporter.parse(App.selected), 'Astral3DModel.obj');
    }

    /**
     * 以默认文本编码导出选中对象的 PLY 数据，文件名为 Astral3DModel.ply。
     * @returns 提交解析任务后完成的 Promise，下载由 PLY 导出器回调触发。
     */
    async exportObjectToPly() {
        if(!App.selected) return;

        const { PLYExporter } = await import('three/examples/jsm/exporters/PLYExporter.js');

        const exporter = new PLYExporter();

        exporter.parse(
            App.selected,
            function (result) {
                saveArrayBuffer(result, 'Astral3DModel.ply');
            },
            {}
        );
    }

    /**
     * 将选中对象写入二进制文件 Astral3DModel-binary.ply。
     * @returns 请求二进制解析后完成的 Promise，不等待下载回调执行。
     */
    async exportObjectToPlyBinary() {
        if(!App.selected) return;

        const { PLYExporter } = await import('three/examples/jsm/exporters/PLYExporter.js');

        const exporter = new PLYExporter();

        exporter.parse(
            App.selected,
            function (result) {
                saveArrayBuffer(result, 'Astral3DModel-binary.ply');
            },
            { binary: true }
        );
    }

    /**
     * 将选中对象的三角面导出为文本文件 Astral3DModel.stl。
     * @returns 加载 STL 导出器并发起文本下载后完成的 Promise。
     */
    async exportObjectToStl() {
        if(!App.selected) return;

        const { STLExporter } = await import('three/examples/jsm/exporters/STLExporter.js');

        const exporter = new STLExporter();

        saveString(exporter.parse(App.selected), 'Astral3DModel.stl');
    }

    /**
     * 将选中对象的三角面导出为二进制文件 Astral3DModel-binary.stl。
     * @returns 完成二进制编码并请求浏览器下载后的 Promise。
     */
    async exportObjectToStlBinary() {
        if(!App.selected) return;

        const { STLExporter } = await import('three/examples/jsm/exporters/STLExporter.js');

        const exporter = new STLExporter();

        saveArrayBuffer(exporter.parse(App.selected, { binary: true }), 'Astral3DModel-binary.stl');
    }

    /**
     * 异步打包选中对象及其支持的资源，下载 Astral3DModel.usdz。
     * @returns USDZ 打包完毕并发起下载后完成的 Promise，解析异常会使其拒绝。
     */
    async exportObjectToUSDZ() {
        if(!App.selected) return;

        const { USDZExporter } = await import('three/examples/jsm/exporters/USDZExporter.js');

        const exporter = new USDZExporter();
        saveArrayBuffer(await exporter.parseAsync(App.selected, {}), 'Astral3DModel.usdz');
    }

    /*********************************导出场景*******************************************/
    /** 下载场景副本的 Three.js JSON 数据，文件名为 Astral3DScene.json，不包含编辑器项目配置和脚本表。 */
    exportSceneToJSON() {
        const json = App.getSceneWithoutIgnore().toJSON();
        let output:string;
        try {
            output = JSON.stringify(json, null, '\t');
            output = output.replace(/[\n\t]+([\d\.e\-\[\]]+)/g, '$1');
        } catch (e) {
            output = JSON.stringify(json);
        }

        saveString(output, 'Astral3DScene.json');
    }

    /**
     * 汇集场景中的动画剪辑，与场景副本一起导出为 Astral3DScene.glb。
     * @returns 调用 GLTFExporter.parse 后完成的 Promise，实际下载在成功回调中执行。
     */
    async exportSceneToGlb(){
        const animations = getAnimationClips();

        const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');

        const exporter = new GLTFExporter();

        exporter.parse(
            App.getSceneWithoutIgnore(),
            function (result) {
                saveArrayBuffer(result, 'Astral3DScene.glb');
            },
            () => {
            },
            { binary: true, animations: animations }
        );
    }

    /**
     * 从原场景收集动画列表，导出场景副本为 JSON 格式的 Astral3DScene.gltf。
     * @returns 提交解析任务后完成的 Promise，不等待 glTF 文件下载。
     */
    async exportSceneToGltf() {
        const animations = getAnimations();

        const {GLTFExporter} = await import('three/examples/jsm/exporters/GLTFExporter.js');
        const exporter = new GLTFExporter();

        exporter.parse(
            App.getSceneWithoutIgnore(),
            function (result) {
                saveString(JSON.stringify(result, null, 2), 'Astral3DScene.gltf');
            },
            () => {},
            {animations: animations}
        );
    }

    /**
     * 将场景副本导出为单个文本文件 Astral3DScene.obj。
     * @returns 加载 OBJ 导出器并发起下载后完成的 Promise。
     */
    async exportSceneToObj() {
        const { OBJExporter } = await import('three/examples/jsm/exporters/OBJExporter.js');

        const exporter = new OBJExporter();

        saveString(exporter.parse(App.getSceneWithoutIgnore()), 'Astral3DScene.obj');
    }

    /**
     * 导出场景副本的文本 PLY 数据，文件名为 Astral3DScene.ply。
     * @returns 调用 PLY 解析器后完成的 Promise，下载在回调中执行。
     */
    async exportSceneToPly() {
        const {PLYExporter} = await import('three/examples/jsm/exporters/PLYExporter.js');

        const exporter = new PLYExporter();

        exporter.parse(
            App.getSceneWithoutIgnore(),
            function (result) {
                saveArrayBuffer(result, 'Astral3DScene.ply');
            },
            {}
        );
    }

    /**
     * 将场景副本写入二进制文件 Astral3DScene-binary.ply。
     * @returns 提交二进制导出任务后完成的 Promise，下载由解析回调触发。
     */
    async exportSceneToPlyBinary() {
        const {PLYExporter} = await import('three/examples/jsm/exporters/PLYExporter.js');

        const exporter = new PLYExporter();

        exporter.parse(
            App.getSceneWithoutIgnore(),
            function (result) {
                saveArrayBuffer(result, 'Astral3DScene-binary.ply');
            },
            {binary: true}
        );
    }

    /**
     * 将场景副本中的三角面合并导出为文本文件 Astral3DScene.stl。
     * @returns STL 文本生成并发起下载后完成的 Promise。
     */
    async exportSceneToStl() {
        const {STLExporter} = await import('three/examples/jsm/exporters/STLExporter.js');

        const exporter = new STLExporter();

        saveString(exporter.parse(App.getSceneWithoutIgnore()), 'Astral3DScene.stl');
    }

    /**
     * 将场景副本中的三角面导出为二进制文件 Astral3DScene-binary.stl。
     * @returns 调用浏览器下载二进制数据后完成的 Promise。
     */
    async exportSceneToStlBinary() {
        const {STLExporter} = await import('three/examples/jsm/exporters/STLExporter.js');

        const exporter = new STLExporter();

        saveArrayBuffer(exporter.parse(App.getSceneWithoutIgnore(), { binary: true }), 'Astral3DScene-binary.stl');
    }

    /**
     * 打包场景副本及其支持的资源，下载 Astral3DScene.usdz。
     * @returns 等待 USDZ 解析成功并发起下载的 Promise，打包失败时拒绝。
     */
    async exportSceneToUSDZ() {
        const {USDZExporter} = await import('three/examples/jsm/exporters/USDZExporter.js');

        const exporter = new USDZExporter();
        saveArrayBuffer(await exporter.parseAsync(App.getSceneWithoutIgnore(), {}), 'Astral3DScene.usdz');
    }
}

export {Export};
