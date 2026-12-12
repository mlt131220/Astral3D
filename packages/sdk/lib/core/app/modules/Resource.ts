import * as THREE from 'three';
import Loader from "@/core/loader/Loader";

/** 为已有纹理和远程贴图提供统一的加载入口。 */
class Resource{
    /** 创建复用 SDK 加载器的资源管理器。 */
    constructor() { }

    /**
     * 按 URL 后缀选择纹理加载器，传入已有纹理时直接复用。
     * @param url - 图片地址或可直接使用的纹理实例。
     * @param onload - 接收纹理的成功回调，已有纹理会同步触发，默认为空函数。
     * @param onerror - 接收加载错误的回调，默认为空函数。
     * @returns 原纹理或加载器立即创建的纹理，后者在成功回调中可用。
     */
    loadURLTexture(url: string | THREE.Texture, onload: (tex: THREE.Texture) => void = ()=>{}, onerror: (err: any) => void = ()=>{}) {
        if(url instanceof THREE.Texture) {
            onload(url);
            return url;
        }

        const extension = url.split(".").pop()?.toLowerCase() as string;
        return Loader.loadUrlTexture(extension, url, onload,onerror);
    }
}

export {Resource};
