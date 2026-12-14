import {Utils} from '@astral3d/engine';

/**
 * 其他不便分类的
 */
const otherSignal = [
    // 编辑脚本
    "editScript",
    // 场景树变化
    "sceneTreeChange",
    // 展开右侧栏并切换标签
    "openSidebar",
    // 更新顶部助手按钮的选中状态和错误提示
    "assistantStateChanged",
]

Utils.SignalsRegisterFn([
    ...otherSignal
])
