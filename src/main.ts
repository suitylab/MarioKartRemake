/**
 * main.ts
 * 
 * 游戏入口文件 - 负责启动整个马里奥赛车重制版游戏
 * 
 * 本文件的功能：
 * 1. 导入 Game 主类和全局样式
 * 2. 等待 DOM 加载完成（或检查是否已加载）
 * 3. 获取游戏容器元素
 * 4. 创建 Game 实例并启动游戏循环
 * 5. 处理初始化过程中的错误
 * 
 * 设计考虑：
 * - 使用 DOMContentLoaded 事件确保 DOM 完全加载后再初始化
 * - 检查 document.readyState 处理 DOM 已加载的情况
 * - 添加容器元素空值检查，避免运行时错误
 * - 使用 try/catch 捕获初始化错误，避免页面崩溃
 * - 使用模块级标志防止重复初始化
 */

import { Game } from './components/Game';
import './style.css';

/** 模块级初始化标志 - 防止重复初始化游戏 */
let isInitialized = false;

/**
 * 初始化游戏
 * 
 * 负责：
 * 1. 获取游戏容器元素
 * 2. 创建 Game 实例
 * 3. 启动游戏循环
 * 
 * 如果容器元素不存在或初始化失败，会记录错误信息
 */
function initializeGame(): void {
    // 防止重复初始化
    if (isInitialized) {
        console.warn('[main] 游戏已经初始化，跳过重复初始化');
        return;
    }

    // 获取游戏容器元素
    // 这个 div 在 index.html 中定义，id 为 'game-container'
    const container = document.getElementById('game-container');

    // 安全检查：如果容器元素不存在，记录错误并退出
    if (!container) {
        console.error('[main] 错误：找不到 #game-container 元素，请检查 index.html 是否正确配置');
        return;
    }

    try {
        // 创建游戏实例
        // Game 构造函数会初始化 Three.js 场景、相机、渲染器，并创建游戏实体
        const game = new Game(container);

        // 启动游戏主循环
        // start() 方法会开始 requestAnimationFrame 循环
        game.start();

        // 标记为已初始化
        isInitialized = true;

        // 输出启动成功日志
        console.log('[main] 马里奥赛车重制版启动成功！');
    } catch (error) {
        // 捕获并记录初始化错误
        // 这样即使初始化失败，页面也不会崩溃，方便调试
        console.error('[main] 游戏初始化失败：', error);
    }
}

/**
 * 启动函数
 * 
 * 处理 DOM 加载状态：
 * - 如果 DOM 已经加载完成（readyState 为 'loading' 之外的任何状态），立即初始化
 * - 如果 DOM 还在加载中，等待 DOMContentLoaded 事件
 * 
 * 这样做的原因是：
 * - 脚本可能在 DOM 加载前或加载后执行
 * - 确保在访问 DOM 元素时，DOM 已经准备好
 */
function start(): void {
    // 检查 DOM 是否已经加载完成
    // document.readyState 的可能值：
    // - 'loading'：文档仍在加载中
    // - 'interactive'：文档已加载完成，但子资源仍在加载
    // - 'complete'：文档和所有子资源都已加载完成
    if (document.readyState === 'loading') {
        // DOM 还在加载中，等待 DOMContentLoaded 事件
        // 使用 addEventListener 而不是直接赋值，避免覆盖其他监听器
        document.addEventListener('DOMContentLoaded', initializeGame);
    } else {
        // DOM 已经加载完成，立即初始化
        // 使用 setTimeout 确保在当前执行栈完成后执行，避免阻塞
        setTimeout(initializeGame, 0);
    }
}

// 调用启动函数，开始游戏初始化流程
start();