import * as DrawShare from "./drawShare";
import {useAddSignal, useDispatchSignal, useRemoveSignal} from "@/hooks";
import OffScreenCanvasWorker from './offScreenCanvas.worker.ts?worker&url';
import App from "@/core/app/App.ts";

/** ----------------- 离屏渲染中的事件处理--------------------------- **/
const mouseEventHandler = makeSendPropertiesHandler( [
    'ctrlKey',
    'metaKey',
    'shiftKey',
    'button',
    'pointerId',
    'pointerType',
    'clientX',
    'clientY',
    'pageX',
    'pageY',
] );
const wheelEventHandlerImpl = makeSendPropertiesHandler( [
    'deltaX',
    'deltaY',
] );
const keydownEventHandler = makeSendPropertiesHandler( [
    'ctrlKey',
    'metaKey',
    'shiftKey',
    'keyCode',
] );
function wheelEventHandler( event, sendFn ) {
    event.preventDefault();
    wheelEventHandlerImpl( event, sendFn );
}

function preventDefaultHandler( event ) {
    event.preventDefault();
}

function copyProperties(src, properties, dst) {
    for ( const name of properties ) {
        dst[ name ] = src[ name ];
    }
}

function makeSendPropertiesHandler( properties ) {
    return function sendProperties(event, sendFn) {
        const data = { type: event.type };
        copyProperties( event, properties, data );
        sendFn( data );
    };
}

function touchEventHandler(event, sendFn) {
    const touches: { pageX:number,pageY:number }[] = [];
    const data = { type: event.type, touches };
    for ( let i = 0; i < event.touches.length; ++ i ) {
        const touch = event.touches[ i ];
        touches.push({
            pageX: touch.pageX,
            pageY: touch.pageY,
        });
    }

    sendFn( data );
}

// 四个方向键
const orbitKeys = {
    '37': true, // left
    '38': true, // up
    '39': true, // right
    '40': true, // down
};
function filteredKeydownEventHandler(event, sendFn) {
    const { keyCode } = event;
    if (orbitKeys[keyCode]) {
        event.preventDefault();
        keydownEventHandler( event, sendFn );
    }
}
/** ----------------- 离屏渲染中的事件end --------------------------- **/

let nextProxyId = 0;
/**
 * 转发 DOM 事件给Worker中的 ElementProxyReceiver
 */
class ElementProxy {
    readonly id: number;
    private worker: Worker;
    private element: HTMLElement;
    
    constructor(element, worker, eventHandlers) {
        this.id = nextProxyId++;
        this.worker = worker;
        this.element = element;

        // 注册一个响应元素id
        worker.postMessage({
            type: 'makeProxy',
            data:{
                id: this.id,
            }
        });

        this.sendSize();

        // 添加相应事件的监听
        for (const [eventName, handler] of Object.entries(eventHandlers)) {
            element.addEventListener(eventName, (event) => {
                // @ts-ignore
                handler(event, this.sendEvent.bind(this));
            });
        }
    }

    sendEvent(data){
        this.worker.postMessage({
            type: 'event',
            data:{
                id: this.id,
                data,
            }
        });
    };

    sendSize() {
        const rect = this.element.getBoundingClientRect();
        this.sendEvent({
            type: 'size',
            left: rect.left,
            top: rect.top,
            width: this.element.clientWidth,
            height: this.element.clientHeight,
        });
    }
}

let cadDialogMoveFn;
/**
 * 在指定画布上显示解析后的 DXF 图纸并同步标记状态。
 * 支持离屏画布时由 Worker 绘制，否则在主线程绘制。
 */
class DxfViewer {
    private worker:Worker | undefined;
    private resizeObserver: ResizeObserver;
    private proxy: ElementProxy | undefined;
    private middleObject:any = new Proxy({},{
        set(target, p: string | symbol, newValue: any): boolean {
            target[p] = newValue;

            // switch (p) {
            //     case "markList":
            //         break;
            // }

            return true;
        }
    })

    /**
     * 启动图纸绘制，并观察画布父元素的尺寸变化以调整视图。
     * @param data - 已由 DxfParser 解析的图纸数据。
     * @param canvas - 已挂到父容器的画布。离屏模式会将画布控制权转给 Worker。
     * @param width - 画布初始宽度，单位为像素。
     * @param height - 画布初始高度，单位为像素。
     * @param onComplete - 绘制模块报告初始化完成时调用的回调。
     */
    constructor(data: any, canvas: HTMLCanvasElement, width: number, height: number, onComplete?:()=>void) {
        //console.log('dxf data:', data);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;

        const cadFontUrl = new URL(import.meta.env.BASE_URL + 'resource/fonts/Alimama_DongFangDaKai_Regular.ttf', import.meta.url).href;

        // 检查是否支持离屏canvas
        if (canvas.transferControlToOffscreen) {
            // console.log('OffscreenCanvas supported');
            // 创建Worker进行离屏渲染
            this.worker = new Worker(OffScreenCanvasWorker, {type: 'module'});
            const offscreen = canvas.transferControlToOffscreen();
            offscreen.width = width;
            offscreen.height = height;

            // 添加鼠标事件的监听
            const eventHandlers = {
                contextmenu: preventDefaultHandler,
                mousedown: mouseEventHandler,
                mousemove: mouseEventHandler,
                mouseup: mouseEventHandler,
                pointerdown: mouseEventHandler,
                pointermove: mouseEventHandler,
                pointerup: mouseEventHandler,
                pointercancel: mouseEventHandler,
                touchstart: touchEventHandler,
                //touchmove: touchEventHandler,
                touchend: touchEventHandler,
                wheel: wheelEventHandler,
                keydown: filteredKeydownEventHandler,
            };
            this.proxy = new ElementProxy(canvas, this.worker, eventHandlers);

            this.worker.postMessage({
                type: 'start', data: {
                    canvas: offscreen,
                    canvasId: this.proxy.id,
                    data:data,
                    options: {
                        bgColor:0x000000,
                        contrastColor:0xffffff,
                        fontUrl:cadFontUrl
                    },
                    middleObject:{
                        markList: JSON.stringify(App.project.getKey("drawing.markList")),
                        selectedRectIndex: App.project.getKey("drawing.selectedRectIndex"),
                    }
                }
            }, [offscreen]);

            this.worker.onmessage = (event) => {
                const data = event.data;
                switch (data.type) {
                    case 'complete':
                        onComplete && onComplete();
                        break;
                    case "signal":
                        this.handleSignal(data.data)
                        break;
                    case "style":
                        canvas.style[data.data.key] = data.data.value;
                        break;
                    case "middle":
                        this.middleObject[data.data.key] = data.data.value;
                        break;
                }
            }

            cadDialogMoveFn = this.proxy.sendSize.bind(this.proxy);
            useAddSignal("cadViewerResize",cadDialogMoveFn)
        }else{
            canvas.width = width;
            canvas.height = height;

            //不支持离屏渲染
            DrawShare.main({
                canvas,
                inputElement:canvas,
                data:data,
                onComplete:onComplete,
                signal:this.handleSignal,
                options: {
                    bgColor:0x000000,
                    contrastColor:0xffffff,
                    fontUrl:cadFontUrl
                },
                middleObject:this.middleObject
            });
        }

        // 监听窗口变化
        this.resizeObserver = new ResizeObserver(entries => {
            canvas.style.width = `${entries[0].contentRect.width}px`;
            canvas.style.height = `${entries[0].contentRect.height}px`;

            const data = {
                width:entries[0].contentRect.width,
                height:entries[0].contentRect.height
            }

            if(this.worker){
                this.worker.postMessage({
                    type:"resize",
                    data
                })

                this.proxy?.sendSize();
            }else{
                DrawShare.resize(data)
            }
        });
        this.resizeObserver.observe(canvas.parentElement as HTMLDivElement);
    }

    /**
     * 将绘制模块发出的 dispatch 消息转发给 SDK 信号系统，忽略其他类型。
     * @param args - 含 type、信号名 name 和按顺序展开的参数数组 data 的消息。
     */
    handleSignal(args){
        const {type,name,data} = args;
        switch (type) {
            case "dispatch":
                useDispatchSignal(name,...data)
                break;
        }
    }

    /**
     * 请求图纸绘制模块执行指定操作。离屏模式通过消息异步转发，两种模式均不返回执行结果。
     * @param methodName - 绘制模块提供的操作名，例如 setLayerVisible 或 resetCamera。
     * @param data - 传给绘制方法的参数对象，默认空对象。离屏模式要求参数可由 Worker 消息传输。
     * @example
     * viewer.callMethod('setLayerVisible', { layerName: '墙体', visible: false });
     */
    callMethod(methodName:string, data:any = {}){
        if(this.worker){
            this.worker.postMessage({
                type:methodName,
                data,
            })
        }else{
            DrawShare[methodName](data);
        }
    }

    /** 终止离屏线程并解除尺寸信号，或销毁主线程绘制模块，最后断开容器尺寸观察。 */
    dispose() {
        if(this.worker){
            this.worker.terminate();
            useRemoveSignal("cadViewerResize",cadDialogMoveFn)
        }else{
            DrawShare.dispose();
        }

        this.resizeObserver.disconnect();
    }

    /* ------------------- 需要共同实现的标记相关方法 ------------------------- */
    /**
     * 读取绘制模块同步到查看器的选中状态。
     * @returns 选中矩形的数组下标，未选中时为 -1，首次同步前可能为 undefined。
     */
    get selectRectIndex(){
        return this.middleObject.selectRectIndex;
    }

    /**
     * 当前标记含 id 时向绘制模块发送删除请求。
     * 请求使用 elementId，绘制模块按 modelUuid 匹配，调用后应核对实际标记列表。
     */
    deleteRect(){
        const id = this.middleObject.selectRect?.id;
        if(!id) return;

        const elementId = this.middleObject.selectRect?.elementId;
        this.callMethod('callModuleMethod',{
            moduleName: "drawRect", methodName: "deleteRect",elementId:elementId
        })
    }

    /**
     * 向绘制模块请求选中模型关联的矩形标记。
     * @param uuid - 作为 elementId 转发的模型标识。当前绘制模块读取 modelUuid，标识未匹配时会清除原选区。
     */
    selectRect(uuid:string){
        this.callMethod('callModuleMethod',{
            moduleName: "drawRect", methodName: "setSelect",elementId:uuid
        })
    }
}

export {DxfViewer}
