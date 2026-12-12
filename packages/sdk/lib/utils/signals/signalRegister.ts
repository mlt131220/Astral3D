import Signal from 'signals';

/** 注册表中单个信号的监听和派发接口。 */
interface SignalObj<T = any> {
  /**
   * 持续接收信号。
   * @param listener - 接收派发参数的回调。
   * @param listenerContext - 监听器执行时的 this。
   * @param priority - 默认为 0，数值越大越先执行。
   */
  add(listener: (...params: T[]) => void, listenerContext?: any, priority?: Number): void;
  /**
   * 在回调首次执行后自动移除绑定。
   * @param listener - 一次性回调。
   * @param listenerContext - 回调执行时的 this。
   * @param priority - 默认为 0，数值越大越先执行。
   */
  addOnce(listener: (...params: T[]) => void, listenerContext?: any, priority?: Number): void;
  /**
   * 信号启用时按优先级同步通知监听器。
   * @param params - 按顺序传给回调的参数。
   */
  dispatch(...params: T[]): void;
  /**
   * 解除指定监听器绑定。
   * @param listener - 注册时传入的函数引用。
   * @param context - 注册时传入的上下文。
   */
  remove(listener: (...params: T[]) => void, context?: any): void;
  /** 解除该信号上的全部绑定。 */
  removeAll(): void;
  /**
   * 接口声明的派发开关。内置信号实例未实现此方法，请设置 active 或调用 Hooks.useSetSignalActive。
   * @param active - 是否允许后续派发。
   */
  setActive(active: boolean): void;
  /** 中止当前派发，跳过尚未执行的监听器。 */
  halt(): void;
  /** 清除绑定并销毁信号内部状态，销毁后不能继续使用该实例。 */
  dispose(): void;
  /**
   * 检查是否已绑定监听器。
   * @param listener - 待查找的函数引用。
   * @param context - 注册回调时的上下文。
   * @returns 存在匹配的回调与上下文时为 true。
   */
  has(listener: (...params: T[]) => void, context?: any): boolean;
  active: boolean;
}

interface SignalRegister {
  [s: string]: SignalObj;
}

/**
 * App
 * @path lib/core/App
 */
const appSignals: SignalRegister = {
  // xr
  enterXR: new Signal(),
  offerXR: new Signal(),
  leaveXR: new Signal(),
  
  sceneCleared: new Signal(),

  transformModeChanged: new Signal(),
  snapChanged: new Signal(),
  spaceChanged: new Signal(),
  rendererCreated: new Signal(),
  rendererUpdated: new Signal(),
  rendererConfigUpdate: new Signal(),
  rendererDetectKTX2Support: new Signal(),

  sceneBackgroundChanged: new Signal(),
  sceneEnvironmentChanged: new Signal(),
  sceneFogSettingsChanged: new Signal(),
  // 雨效果配置参数变更
  sceneRainSettingsChanged: new Signal(),
  // 雪效果配置参数变更
  sceneSnowSettingsChanged: new Signal(),
  sceneGraphChanged: new Signal(),
  sceneRendered: new Signal(),
  sceneResize: new Signal(),

  cameraAdded: new Signal(),
  cameraRemoved: new Signal(),
  cameraChanged: new Signal(),
  cameraReset: new Signal(),

  geometryChanged: new Signal(),

  objectSelected: new Signal(),
  objectFocused: new Signal(),
  objectFocusByUuid: new Signal(),

  // 锁定模型
  objectLocked: new Signal(),
  // 解锁模型
  objectUnlocked: new Signal(),

  objectAdded: new Signal(),
  objectChanged: new Signal(),
  objectRemoved: new Signal(),

  materialAdded: new Signal(),
  materialChanged: new Signal(),
  materialRemoved: new Signal(),
  materialCurrentSlotChange: new Signal(),

  scriptAdded: new Signal(),
  scriptChanged: new Signal(),
  scriptRemoved: new Signal(),

  showGridChanged: new Signal(),
  historyChanged: new Signal(),

  // 场景主相机变更
  viewportCameraChanged: new Signal(),
  viewportShadingChanged: new Signal(),

  intersectionsDetected: new Signal(),

  pathTracerUpdated: new Signal(),

  // 实例化ShaderMaterial类型内置材质
  instantiateShaderMaterial: new Signal(),

  // 场景加载完成
  sceneLoadComplete: new Signal(),

  // 添加日志
  addLog: new Signal(),
  // 删除日志
  deleteLog: new Signal(),
  // 清空日志
  clearLogs: new Signal(),

  // 动画更新渲染
  animationMixerUpdate: new Signal(),
  // 动画轨道时间变化(游标拖动)
  timelineTimeChanged: new Signal(),
  // 动画轨道行变化（添加/删除）
  timelineRowChanged: new Signal(),
};

/**
 * Viewer
 * @path lib/core/Viewer
 */
const ViewerSignals: SignalRegister = {
  // viewer 初始化完毕，即构造函数执行完毕
  viewerInitCompleted: new Signal(),
  // 插件注册
  pluginInstall: new Signal(),
  // 插件卸载
  pluginUninstall: new Signal(),
  IFCPropertiesVisible: new Signal(),
  // 启用/禁用后处理
  effectEnabledChange: new Signal(),
  // 后处理通道配置变更
  effectPassConfigChange: new Signal(),
  // 粒子body使用的Object3D变更
  particleBodyChanged: new Signal(),
  // 粒子系统添加emitter后触发
  particleSystemAddEmitter: new Signal(),
  // 将emitter添加到粒子系统：fromJSON时触发
  emitterAdd2ParticleSystem: new Signal(),
}

/**
 * 图纸 相关
 */
const drawingSignals: SignalRegister = {
  drawingMarkDone: new Signal(),  // 新增/编辑 图纸标记完成回调
  cadViewerResize: new Signal(), // 图纸面板移动
}


/** Hooks 共用的信号注册表，以名称索引应用、视图、图纸和自定义信号。 */
export const SignalsRegister: SignalRegister = {
  ...appSignals,
  ...ViewerSignals,
  ...drawingSignals,
};

/**
 * 为每个名称创建新信号。重名会替换原实例，新信号不继承已有监听器。
 * @param newSignals - 要注册的信号名称列表。
 */
export const SignalsRegisterFn = (newSignals:Array<string>) => {
  newSignals.forEach(key => {
    SignalsRegister[key] = new Signal();
  })
}
