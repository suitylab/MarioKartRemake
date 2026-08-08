/**
 * ScreenEffects.ts
 * 
 * 屏幕特效类 - 管理 Phase 6 的屏幕特效：闪电屏幕变暗和蓝龟壳爆炸屏幕震动
 * 
 * 本类实现了 Phase 6 的核心功能：
 * 1. 屏幕变暗（闪电）：全屏黑色遮罩层，快速淡入后平滑淡出
 * 2. 闪电闪光：黄色/白色闪光层，瞬间出现并快速淡出，营造戏剧性效果
 * 3. 屏幕震动（蓝龟壳爆炸）：相机位置偏移，振幅随时间指数衰减
 * 
 * 设计考虑：
 * - 使用 DOM 元素实现屏幕变暗和闪光效果，与 Three.js 渲染器解耦
 * - 两个遮罩层独立管理：闪光层（黄色/白色）叠加在暗色层（黑色）之上
 * - 所有动画通过 update(deltaTime) 驱动，与游戏主循环同步
 * - 屏幕震动使用指数衰减，产生自然的震动衰减效果
 * - 随机偏移基于当前振幅，振幅衰减后偏移也随之减小
 * - 所有资源（DOM 元素）都有对应的清理方法
 */

import * as THREE from 'three';

/**
 * 屏幕特效类
 * 
 * 负责：
 * - 管理屏幕变暗效果（闪电道具触发）
 * - 管理闪电闪光效果（闪电道具触发时的视觉冲击）
 * - 管理屏幕震动效果（蓝龟壳爆炸触发）
 * - 提供每帧更新方法（update）
 * - 提供相机偏移获取方法（getCameraOffset）
 * - 管理 DOM 元素的创建和清理
 */
export class ScreenEffects {
    /** 暗色遮罩层 - 全屏黑色半透明覆盖层 */
    private darkOverlay: HTMLElement;
    
    /** 闪光遮罩层 - 全屏黄色/白色闪光覆盖层 */
    private flashOverlay: HTMLElement;
    
    /** 当前暗色遮罩层透明度（0-1） */
    private darkOpacity: number = 0;
    
    /** 当前闪光遮罩层透明度（0-1） */
    private flashOpacity: number = 0;
    
    /** 是否正在执行屏幕变暗效果 */
    private isDarkening: boolean = false;
    
    /** 是否已进入淡出阶段
     *  用于区分淡入/淡出阶段（不能依赖 darkOpacity 与 darkMaxOpacity 比较判断，
     *  否则淡出开始后透明度低于最大值会被误判为淡入，导致振荡卡死在变暗状态） */
    private darkFadingOut: boolean = false;
    
    /** 当前屏幕震动振幅 */
    private shakeAmplitude: number = 0;
    
    /** 屏幕震动剩余时间（秒） */
    private shakeDuration: number = 0;
    
    /** 屏幕震动总持续时间（秒） */
    private shakeMaxDuration: number = 0;
    
    /** 屏幕震动最大强度 */
    private shakeIntensity: number = 0;
    
    /** 暗色遮罩层最大透明度 - 控制屏幕变暗的最大程度 */
    private readonly darkMaxOpacity: number = 0.7;
    
    /** 闪光遮罩层最大透明度 - 控制闪电闪光的最大亮度 */
    private readonly flashMaxOpacity: number = 0.9;
    
    /** 暗色遮罩层淡入时间（秒）- 闪电出现后快速变暗 */
    private readonly darkFadeInTime: number = 0.15;
    
    /** 暗色遮罩层淡出时间（秒）- 变暗后平滑恢复 */
    private readonly darkFadeOutTime: number = 0.6;
    
    /** 闪光遮罩层淡出时间（秒）- 闪光瞬间出现后快速消失 */
    private readonly flashFadeTime: number = 0.2;
    
    /** 屏幕震动指数衰减速率 - 控制震动衰减的快慢 */
    private readonly shakeDecayRate: number = 3.0;

    /**
     * 构造函数
     * 
     * 创建两个遮罩层 DOM 元素并添加到 document.body：
     * 1. 暗色遮罩层：全屏黑色，用于屏幕变暗效果
     * 2. 闪光遮罩层：全屏黄色/白色，用于闪电闪光效果
     * 
     * 创建流程：
     * 1. 创建暗色遮罩层 div
     * 2. 设置样式（固定定位、全屏、黑色背景、初始透明、不拦截鼠标事件）
     * 3. 添加到 document.body
     * 4. 创建闪光遮罩层 div（类似流程，但使用黄色/白色背景）
     * 5. 添加到 document.body
     */
    constructor() {
        // ===== 第一步：创建暗色遮罩层 =====
        this.darkOverlay = document.createElement('div');
        
        // 设置暗色遮罩层样式
        this.darkOverlay.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background-color: #000000;
            opacity: 0;
            pointer-events: none;
            z-index: 9998;
            transition: opacity 0.05s linear;
        `;
        
        // 将暗色遮罩层添加到 document.body
        document.body.appendChild(this.darkOverlay);
        
        // ===== 第二步：创建闪光遮罩层 =====
        this.flashOverlay = document.createElement('div');
        
        // 设置闪光遮罩层样式
        // 使用黄色（#FFFF00）作为基础色，配合高透明度产生白色闪光效果
        this.flashOverlay.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background-color: #FFFF00;
            opacity: 0;
            pointer-events: none;
            z-index: 9999;
            transition: opacity 0.05s linear;
        `;
        
        // 将闪光遮罩层添加到 document.body
        document.body.appendChild(this.flashOverlay);
    }

    /**
     * 触发屏幕变暗效果（闪电道具）
     * 
     * 闪电道具使用时的效果：
     * 1. 瞬间出现黄色/白色闪光（闪电打击的视觉冲击）
     * 2. 快速淡入黑色遮罩层（屏幕变暗）
     * 3. 平滑淡出黑色遮罩层（屏幕恢复）
     * 
     * 实现方式：
     * - 设置 isDarkening 为 true，启动变暗流程
     * - 重置暗色遮罩层透明度为 0（从零开始淡入）
     * - 设置闪光遮罩层透明度为最大（瞬间出现）
     * - 后续由 update(deltaTime) 驱动淡入和淡出
     * 
     * @param duration - 总效果持续时间（秒），默认为 0.8 秒
     *                   实际淡入淡出时间由 darkFadeInTime 和 darkFadeOutTime 控制
     */
    public triggerDarken(duration?: number): void {
        // 如果提供了自定义持续时间，可以在此处调整淡入淡出时间
        // 但当前实现使用固定的 darkFadeInTime 和 darkFadeOutTime
        // 参数保留用于未来扩展
        if (duration !== undefined) {
            // 预留：可根据需要调整淡入淡出时间
            // 当前实现使用固定的 darkFadeInTime 和 darkFadeOutTime
        }
        
        // 启动屏幕变暗流程
        this.isDarkening = true;
        
        // 重置阶段为淡入
        this.darkFadingOut = false;
        
        // 重置暗色遮罩层透明度为 0（从零开始淡入）
        this.darkOpacity = 0;
        
        // 设置闪光遮罩层透明度为最大（瞬间出现）
        // 这会产生一个明亮的黄色/白色闪光，模拟闪电打击的瞬间
        this.flashOpacity = this.flashMaxOpacity;
        
        // 立即应用透明度到 DOM 元素
        this.applyOpacity();
    }

    /**
     * 触发屏幕震动效果（蓝龟壳爆炸）
     * 
     * 蓝龟壳爆炸时的效果：
     * 1. 相机位置产生随机偏移
     * 2. 偏移幅度随时间指数衰减
     * 3. 震动持续指定时间后停止
     * 
     * 实现方式：
     * - 设置震动强度（初始振幅）
     * - 设置震动持续时间
     * - 后续由 update(deltaTime) 驱动振幅衰减
     * 
     * @param intensity - 震动强度（初始振幅，单位）
     * @param duration - 震动持续时间（秒）
     */
    public triggerShake(intensity: number, duration: number): void {
        // 设置震动强度（初始振幅）
        this.shakeIntensity = intensity;
        
        // 设置震动持续时间
        this.shakeDuration = duration;
        
        // 设置震动总持续时间（用于计算衰减比例）
        this.shakeMaxDuration = duration;
        
        // 设置当前振幅为初始强度
        this.shakeAmplitude = intensity;
    }

    /**
     * 更新屏幕特效状态
     * 
     * 在每一帧调用，处理：
     * 1. 暗色遮罩层透明度变化（淡入 → 淡出）
     * 2. 闪光遮罩层透明度变化（瞬间出现 → 快速淡出）
     * 3. 屏幕震动振幅衰减（指数衰减）
     * 
     * @param deltaTime - 上一帧到当前帧的时间间隔（秒）
     * @returns {THREE.Vector3} 相机偏移量（用于 Game.ts 应用相机震动）
     */
    public update(deltaTime: number): THREE.Vector3 {
        // 防御性检查：如果 deltaTime 为 0 或负数，跳过更新
        // 这可以防止在暂停或异常情况下出现除零或反向移动
        if (deltaTime <= 0) {
            return new THREE.Vector3(0, 0, 0);
        }
        
        // ===== 第一步：更新屏幕变暗效果 =====
        this.updateDarkening(deltaTime);
        
        // ===== 第二步：更新闪光效果 =====
        this.updateFlash(deltaTime);
        
        // ===== 第三步：更新屏幕震动效果 =====
        this.updateShake(deltaTime);
        
        // ===== 第四步：应用透明度到 DOM 元素 =====
        this.applyOpacity();
        
        // ===== 第五步：返回相机偏移量 =====
        return this.getCameraOffset();
    }

    /**
     * 更新屏幕变暗效果
     * 
     * 处理暗色遮罩层的淡入和淡出：
     * 1. 淡入阶段：透明度从 0 增加到 darkMaxOpacity（持续 darkFadeInTime 秒）
     * 2. 淡出阶段：透明度从 darkMaxOpacity 减少到 0（持续 darkFadeOutTime 秒）
     * 
     * 实现方式：
     * - 使用线性插值计算透明度变化
     * - 淡入和淡出使用不同的速率
     * - 淡入快（0.15秒），淡出慢（0.6秒），产生戏剧性效果
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateDarkening(deltaTime: number): void {
        // 如果未在变暗状态，直接返回
        if (!this.isDarkening) {
            return;
        }
        
        // ===== 淡入阶段 =====
        // 尚未进入淡出阶段时执行淡入
        if (!this.darkFadingOut) {
            // 计算淡入速率（最大透明度 / 淡入时间）
            const fadeInRate = this.darkMaxOpacity / this.darkFadeInTime;
            
            // 增加透明度
            this.darkOpacity += fadeInRate * deltaTime;
            
            // 限制透明度不超过最大值，并切换到淡出阶段
            if (this.darkOpacity >= this.darkMaxOpacity) {
                this.darkOpacity = this.darkMaxOpacity;
                this.darkFadingOut = true;
            }
        } else {
            // ===== 淡出阶段 =====
            // 计算淡出速率（最大透明度 / 淡出时间）
            const fadeOutRate = this.darkMaxOpacity / this.darkFadeOutTime;
            
            // 减少透明度
            this.darkOpacity -= fadeOutRate * deltaTime;
            
            // 如果透明度减到 0，变暗效果结束
            if (this.darkOpacity <= 0) {
                this.darkOpacity = 0;
                this.darkFadingOut = false;
                this.isDarkening = false;
            }
        }
    }

    /**
     * 更新闪光效果
     * 
     * 处理闪光遮罩层的淡出：
     * 闪光瞬间出现（透明度 = flashMaxOpacity），然后快速淡出
     * 
     * 实现方式：
     * - 闪光透明度从 flashMaxOpacity 线性减少到 0
     * - 淡出速率为 flashMaxOpacity / flashFadeTime
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateFlash(deltaTime: number): void {
        // 如果闪光透明度为 0，无需处理
        if (this.flashOpacity <= 0) {
            return;
        }
        
        // 计算闪光淡出速率（最大透明度 / 淡出时间）
        const fadeOutRate = this.flashMaxOpacity / this.flashFadeTime;
        
        // 减少闪光透明度
        this.flashOpacity -= fadeOutRate * deltaTime;
        
        // 如果透明度减到 0，闪光效果结束
        if (this.flashOpacity <= 0) {
            this.flashOpacity = 0;
        }
    }

    /**
     * 更新屏幕震动效果
     * 
     * 处理屏幕震动的振幅衰减：
     * 1. 减少震动剩余时间
     * 2. 使用指数衰减减少振幅
     * 3. 震动时间结束后，振幅归零
     * 
     * 指数衰减公式：
     * amplitude(t) = intensity * exp(-decayRate * t)
     * 其中 t 为已过去的时间
     * 
     * 实现方式：
     * - 使用指数衰减公式：newAmplitude = currentAmplitude * exp(-decayRate * deltaTime)
     * - 这比线性衰减更自然，震动会先快后慢地减弱
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateShake(deltaTime: number): void {
        // 如果震动剩余时间为 0，无需处理
        if (this.shakeDuration <= 0) {
            return;
        }
        
        // 减少震动剩余时间
        this.shakeDuration -= deltaTime;
        
        // 如果震动时间结束，振幅归零
        if (this.shakeDuration <= 0) {
            this.shakeDuration = 0;
            this.shakeAmplitude = 0;
            return;
        }
        
        // 使用指数衰减减少振幅
        // 公式：newAmplitude = currentAmplitude * exp(-decayRate * deltaTime)
        // 这产生自然的衰减效果：震动先强后弱
        this.shakeAmplitude *= Math.exp(-this.shakeDecayRate * deltaTime);
        
        // 限制振幅不小于 0
        if (this.shakeAmplitude < 0) {
            this.shakeAmplitude = 0;
        }
    }

    /**
     * 获取当前相机偏移量
     * 
     * 根据当前震动振幅生成随机偏移量：
     * - X 轴偏移：随机值在 [-amplitude, amplitude] 范围内
     * - Y 轴偏移：随机值在 [-amplitude * 0.5, amplitude * 0.5] 范围内（垂直方向震动较弱）
     * - Z 轴偏移：随机值在 [-amplitude, amplitude] 范围内
     * 
     * 实现方式：
     * - 使用 Math.random() 生成 [-1, 1] 范围内的随机值
     * - 乘以当前振幅得到偏移量
     * - 振幅衰减后，偏移量也随之减小
     * 
     * @returns {THREE.Vector3} 相机偏移量（世界坐标）
     */
    public getCameraOffset(): THREE.Vector3 {
        // 如果振幅为 0，返回零偏移
        if (this.shakeAmplitude <= 0) {
            return new THREE.Vector3(0, 0, 0);
        }
        
        // 生成随机偏移量
        // X 轴：[-amplitude, amplitude]
        const offsetX = (Math.random() * 2 - 1) * this.shakeAmplitude;
        
        // Y 轴：[-amplitude * 0.5, amplitude * 0.5]（垂直方向震动较弱）
        const offsetY = (Math.random() * 2 - 1) * this.shakeAmplitude * 0.5;
        
        // Z 轴：[-amplitude, amplitude]
        const offsetZ = (Math.random() * 2 - 1) * this.shakeAmplitude;
        
        // 返回偏移量
        return new THREE.Vector3(offsetX, offsetY, offsetZ);
    }

    /**
     * 应用透明度到 DOM 元素
     * 
     * 将当前透明度值同步到 DOM 元素的样式：
     * 1. 设置暗色遮罩层的 opacity 样式
     * 2. 设置闪光遮罩层的 opacity 样式
     * 
     * 使用 style.opacity 属性（0-1 之间的浮点数）
     */
    private applyOpacity(): void {
        // 应用暗色遮罩层透明度
        this.darkOverlay.style.opacity = this.darkOpacity.toString();
        
        // 应用闪光遮罩层透明度
        this.flashOverlay.style.opacity = this.flashOpacity.toString();
    }

    /**
     * 清理方法
     * 
     * 在游戏销毁或需要移除屏幕特效时调用。
     * 移除两个遮罩层 DOM 元素，释放资源。
     */
    public dispose(): void {
        // 移除暗色遮罩层
        if (this.darkOverlay.parentElement === document.body) {
            document.body.removeChild(this.darkOverlay);
        }
        
        // 移除闪光遮罩层
        if (this.flashOverlay.parentElement === document.body) {
            document.body.removeChild(this.flashOverlay);
        }
        
        // 清空引用
        this.darkOverlay = null;
        this.flashOverlay = null;
        
        // 重置状态
        this.darkOpacity = 0;
        this.flashOpacity = 0;
        this.isDarkening = false;
        this.darkFadingOut = false;
        this.shakeAmplitude = 0;
        this.shakeDuration = 0;
        this.shakeMaxDuration = 0;
        this.shakeIntensity = 0;
    }
}