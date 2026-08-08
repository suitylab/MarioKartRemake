/**
 * HUD.ts
 * 
 * 增强版 HUD 显示类 - 负责显示比赛期间的所有 UI 覆盖层
 * 
 * 本类实现了 Phase 9 的核心功能：
 * 1. 道具槽（底部中央）：可爱的 emoji 道具图标显示，带脉冲动画
 * 2. 圈数显示（左上角）：'LAP 2/3' 格式，圆润卡通字体
 * 3. 比赛时间显示（顶部中央）：'01:23.456' 格式（MM:SS.mmm）
 * 4. 排名显示（右上角）：'1st'、'2nd'、'3rd'、'4th' 带序数后缀
 * 5. 圈数过渡横幅（中央）：'LAP 2/3' 或 'FINAL LAP!'，缩放淡出动画
 * 6. 倒计时覆盖层（中央）：'3'、'2'、'1'、'GO!' 带缩放淡出动画
 * 7. 暂停覆盖层（中央）：'PAUSED' 标题、'Press Esc to Resume'、'Press R to Restart'
 * 
 * 设计考虑：
 * - 使用 DOM 元素和 CSS 类构建所有 UI 元素
 * - 使用 update(deltaTime) 方法驱动所有动画（横幅、倒计时、暂停）
 * - 所有元素 pointer-events: none（暂停覆盖层除外，可交互）
 * - 使用 CSS 过渡实现平滑动画
 * - HUD 容器固定定位，覆盖整个屏幕
 * - 所有注释使用中文，符合项目规范
 */

import { ItemType, ITEM_DEFINITIONS } from './ItemTypes';

/**
 * 横幅动画阶段
 * 
 * 圈数过渡横幅的动画状态机：
 * - INACTIVE：未激活，不显示
 * - SCALING_UP：缩放放大阶段（0.5 → 1.2）
 * - HOLDING：保持阶段（保持最大尺寸）
 * - FADING_OUT：淡出阶段（透明度降低）
 */
enum BannerPhase {
    /** 未激活 - 横幅不可见 */
    INACTIVE = 'inactive',
    /** 缩放放大 - 从 0.5 缩放到 1.2 */
    SCALING_UP = 'scaling_up',
    /** 保持 - 保持最大尺寸 */
    HOLDING = 'holding',
    /** 淡出 - 透明度降低到 0 */
    FADING_OUT = 'fading_out',
}

/**
 * 倒计时动画阶段
 * 
 * 倒计时数字的动画状态机：
 * - INACTIVE：未激活，不显示
 * - SCALING_UP：缩放放大阶段（0.5 → 1.3）
 * - FADING_OUT：淡出阶段（透明度降低）
 */
enum CountdownPhase {
    /** 未激活 - 倒计时数字不可见 */
    INACTIVE = 'inactive',
    /** 缩放放大 - 从 0.5 缩放到 1.3 */
    SCALING_UP = 'scaling_up',
    /** 淡出 - 透明度降低到 0 */
    FADING_OUT = 'fading_out',
}

/**
 * 增强版 HUD 显示类
 * 
 * 负责：
 * - 构建所有 HUD 元素的 DOM 结构
 * - 显示道具图标（底部中央）
 * - 显示圈数、时间、排名（顶部）
 * - 显示圈数过渡横幅（中央）
 * - 显示倒计时覆盖层（中央）
 * - 显示暂停覆盖层（中央）
 * - 管理所有动画状态
 * - 管理资源的创建和清理
 */
export class HUD {
    /** HUD 外层容器 - 固定定位覆盖整个屏幕 */
    private container: HTMLElement;
    
    /** 样式元素 - 包含 HUD 的所有 CSS 样式 */
    private styleElement: HTMLStyleElement;
    
    // ==================== 道具槽（底部中央） ====================
    
    /** 道具图标元素 - 显示 emoji 图标 */
    private itemIconElement: HTMLElement;
    
    /** 道具名称元素 - 显示道具的中文名称 */
    private itemNameElement: HTMLElement;
    
    /** 道具槽容器元素 - 包含图标和名称 */
    private itemSlotElement: HTMLElement;
    
    /** 当前显示的道具类型 - 用于跟踪状态变化 */
    private currentItemType: ItemType | null = null;
    
    // ==================== 顶部信息栏 ====================
    
    /** 圈数显示元素 - 左上角 'LAP 2/3' */
    private lapElement: HTMLElement;
    
    /** 时间显示元素 - 顶部中央 '01:23.456' */
    private timeElement: HTMLElement;
    
    /** 排名显示元素 - 右上角 '1st' */
    private rankElement: HTMLElement;
    
    /** 当前圈数 - 用于更新显示 */
    private currentLap: number = 1;
    
    /** 总圈数 - 用于更新显示 */
    private totalLaps: number = 3;
    
    /** 当前比赛时间（秒）- 用于更新显示 */
    private currentTime: number = 0;
    
    /** 当前排名 - 用于更新显示 */
    private currentRank: number = 1;
    
    // ==================== 圈数过渡横幅 ====================
    
    /** 横幅元素 - 中央显示圈数过渡信息 */
    private bannerElement: HTMLElement;
    
    /** 横幅当前动画阶段 */
    private bannerPhase: BannerPhase = BannerPhase.INACTIVE;
    
    /** 横幅动画计时器（秒） */
    private bannerTimer: number = 0;
    
    /** 横幅动画总时长（秒）- 1.5 秒 */
    private readonly bannerDuration: number = 1.5;
    
    /** 横幅缩放放大阶段时长（秒）- 0.3 秒 */
    private readonly bannerScaleUpDuration: number = 0.3;
    
    /** 横幅保持阶段时长（秒）- 0.5 秒 */
    private readonly bannerHoldDuration: number = 0.5;
    
    // ==================== 倒计时覆盖层 ====================
    
    /** 倒计时元素 - 中央显示倒计时数字 */
    private countdownElement: HTMLElement;
    
    /** 倒计时当前动画阶段 */
    private countdownPhase: CountdownPhase = CountdownPhase.INACTIVE;
    
    /** 倒计时动画计时器（秒） */
    private countdownTimer: number = 0;
    
    /** 倒计时动画总时长（秒）- 0.8 秒 */
    private readonly countdownDuration: number = 0.8;
    
    /** 倒计时缩放放大阶段时长（秒）- 0.4 秒 */
    private readonly countdownScaleUpDuration: number = 0.4;
    
    /** 当前显示的倒计时数字 */
    private currentCountdownNumber: number | 'GO' = 3;
    
    // ==================== 暂停覆盖层 ====================
    
    /** 暂停覆盖层元素 - 中央显示暂停信息 */
    private pauseElement: HTMLElement;
    
        /** 暂停覆盖层是否可见 */
    private pauseVisible: boolean = false;
    
    // ==================== 开始屏幕（Phase 10） ====================
    
    /** 开始屏幕覆盖层元素 - 全屏显示游戏标题和开始提示 */
    private startScreenElement: HTMLElement;
    
    /** 开始屏幕标题元素 - 显示 'Mario Kart Remake' 卡通字体标题 */
    private startTitleElement: HTMLElement;
    
    /** 开始屏幕提示元素 - 显示 'Press Enter to Start' 提示 */
    private startPromptElement: HTMLElement;
    
    /** 开始屏幕是否可见 - 控制动画更新和显示状态 */
    private startScreenVisible: boolean = false;
    
    /** 开始屏幕动画计时器（秒）- 驱动标题浮动、颜色循环和提示缩放 */
    private startScreenTimer: number = 0;
    
    // ==================== 结果屏幕（Phase 10） ====================
    
    /** 结果屏幕覆盖层元素 - 全屏显示比赛排名结果 */
    private resultsScreenElement: HTMLElement;
    
    /** 结果列表容器元素 - 包含所有排名行 */
    private resultsListElement: HTMLElement;
    
    /** 结果屏幕是否可见 - 控制显示状态 */
    private resultsScreenVisible: boolean = false;

    // ==================== 小地图（左下角） ====================

    /** 小地图容器元素 - 左下角显示赛道俯视图 */
    private minimapContainer: HTMLElement;

    /** 小地图画布元素 - 绘制赛道和车辆位置 */
    private minimapCanvas: HTMLCanvasElement;

    /** 小地图绘图上下文 */
    private minimapContext: CanvasRenderingContext2D | null;

    /** 小地图赛道路径点（XZ 平面） */
    private minimapTrackPoints: { x: number; z: number }[] = [];

    /** 小地图世界坐标边界（用于坐标映射） */
    private minimapBounds: { minX: number; maxX: number; minZ: number; maxZ: number } | null = null;

    /** 小地图画布逻辑宽度（CSS 像素） */
    private minimapCanvasWidth: number = 160;

    /** 小地图画布逻辑高度（CSS 像素） */
    private minimapCanvasHeight: number = 160;

    /**
     * 构造函数
     * 
     * 创建 HUD 的所有 DOM 元素并添加到 document.body。
     * 
     * 创建流程：
     * 1. 创建样式元素并注入到 document.head
     * 2. 创建外层容器（覆盖整个屏幕）
     * 3. 创建道具槽（底部中央）
     * 4. 创建顶部信息栏（圈数、时间、排名）
     * 5. 创建圈数过渡横幅（中央）
     * 6. 创建倒计时覆盖层（中央）
     * 7. 创建暂停覆盖层（中央）
     * 8. 将容器添加到 document.body
     * 9. 初始化显示状态
     */
    constructor() {
        // ===== 第一步：创建样式元素 =====
        // 使用内联样式元素，避免外部 CSS 文件
        this.styleElement = document.createElement('style');
        this.styleElement.textContent = this.getHudStyles();
        document.head.appendChild(this.styleElement);
        
        // ===== 第二步：创建外层容器 =====
        // 容器固定定位，覆盖整个屏幕
        this.container = document.createElement('div');
        this.container.className = 'hud-container';
        
        // ===== 第三步：创建道具槽（底部中央） =====
        this.itemSlotElement = document.createElement('div');
        this.itemSlotElement.className = 'hud-item-slot';
        
        // 创建图标元素
        this.itemIconElement = document.createElement('div');
        this.itemIconElement.className = 'hud-item-icon';
        this.itemSlotElement.appendChild(this.itemIconElement);
        
        // 创建名称元素
        this.itemNameElement = document.createElement('div');
        this.itemNameElement.className = 'hud-item-name';
        this.itemSlotElement.appendChild(this.itemNameElement);
        
        // 将道具槽添加到容器
        this.container.appendChild(this.itemSlotElement);
        
        // ===== 第四步：创建顶部信息栏 =====
        // 创建顶部信息栏容器
        const topBar = document.createElement('div');
        topBar.className = 'hud-top-bar';
        
        // 创建圈数显示元素（左上角）
        this.lapElement = document.createElement('div');
        this.lapElement.className = 'hud-lap';
        this.lapElement.textContent = 'LAP 1/3';
        topBar.appendChild(this.lapElement);
        
        // 创建时间显示元素（顶部中央）
        this.timeElement = document.createElement('div');
        this.timeElement.className = 'hud-time';
        this.timeElement.textContent = '00:00.000';
        topBar.appendChild(this.timeElement);
        
        // 创建排名显示元素（右上角）
        this.rankElement = document.createElement('div');
        this.rankElement.className = 'hud-rank';
        this.rankElement.textContent = '1st';
        topBar.appendChild(this.rankElement);
        
        // 将顶部信息栏添加到容器
        this.container.appendChild(topBar);
        
        // ===== 第五步：创建圈数过渡横幅（中央） =====
        this.bannerElement = document.createElement('div');
        this.bannerElement.className = 'hud-banner';
        this.bannerElement.style.display = 'none';
        this.container.appendChild(this.bannerElement);
        
        // ===== 第六步：创建倒计时覆盖层（中央） =====
        this.countdownElement = document.createElement('div');
        this.countdownElement.className = 'hud-countdown';
        this.countdownElement.style.display = 'none';
        this.container.appendChild(this.countdownElement);
        
        // ===== 第七步：创建暂停覆盖层（中央） =====
        this.pauseElement = document.createElement('div');
        this.pauseElement.className = 'hud-pause';
        this.pauseElement.style.display = 'none';
        
        // 创建暂停标题
        const pauseTitle = document.createElement('div');
        pauseTitle.className = 'hud-pause-title';
        pauseTitle.textContent = 'PAUSED';
        this.pauseElement.appendChild(pauseTitle);
        
        // 创建暂停提示
        const pauseHint = document.createElement('div');
        pauseHint.className = 'hud-pause-hint';
        pauseHint.textContent = 'Press Esc to Resume';
        this.pauseElement.appendChild(pauseHint);
        
        // 创建重启提示
        const restartHint = document.createElement('div');
        restartHint.className = 'hud-pause-hint';
        restartHint.textContent = 'Press R to Restart';
        this.pauseElement.appendChild(restartHint);
        
                // 将暂停覆盖层添加到容器
        this.container.appendChild(this.pauseElement);
        
        // ===== 第七步半：创建开始屏幕覆盖层（Phase 10） =====
        // 创建开始屏幕容器（全屏覆盖层）
        this.startScreenElement = document.createElement('div');
        this.startScreenElement.className = 'hud-start-screen';
        this.startScreenElement.style.display = 'none';
        
        // 创建游戏标题元素
        this.startTitleElement = document.createElement('div');
        this.startTitleElement.className = 'hud-start-title';
        this.startTitleElement.textContent = 'Mario Kart Remake';
        this.startScreenElement.appendChild(this.startTitleElement);
        
        // 创建开始提示元素
        this.startPromptElement = document.createElement('div');
        this.startPromptElement.className = 'hud-start-prompt';
        this.startPromptElement.textContent = 'Press Enter to Start';
        this.startScreenElement.appendChild(this.startPromptElement);
        
        // 将开始屏幕添加到容器
        this.container.appendChild(this.startScreenElement);
        
        // ===== 第七步六：创建结果屏幕覆盖层（Phase 10） =====
        // 创建结果屏幕容器（全屏覆盖层）
        this.resultsScreenElement = document.createElement('div');
        this.resultsScreenElement.className = 'hud-results-screen';
        this.resultsScreenElement.style.display = 'none';
        
        // 创建结果标题元素
        const resultsTitle = document.createElement('div');
        resultsTitle.className = 'hud-results-title';
        resultsTitle.textContent = 'RACE RESULTS';
        this.resultsScreenElement.appendChild(resultsTitle);
        
        // 创建排名列表容器
        this.resultsListElement = document.createElement('div');
        this.resultsListElement.className = 'hud-results-list';
        this.resultsScreenElement.appendChild(this.resultsListElement);
        
        // 创建重启提示元素
        const restartPrompt = document.createElement('div');
        restartPrompt.className = 'hud-results-restart';
        restartPrompt.textContent = 'Press R to Restart';
        this.resultsScreenElement.appendChild(restartPrompt);
        
        // 将结果屏幕添加到容器
        this.container.appendChild(this.resultsScreenElement);
        
        // ===== 第七步七：创建小地图（左下角） =====
        // 创建小地图容器，使用画布绘制赛道和所有车辆的实时位置
        this.minimapContainer = document.createElement('div');
        this.minimapContainer.className = 'hud-minimap';
        
        // 创建小地图画布
        this.minimapCanvas = document.createElement('canvas');
        this.minimapCanvas.width = 320;
        this.minimapCanvas.height = 320;
        this.minimapContainer.appendChild(this.minimapCanvas);
        
        // 获取绘图上下文
        this.minimapContext = this.minimapCanvas.getContext('2d');
        
        // 将小地图添加到容器
        this.container.appendChild(this.minimapContainer);
        
        // ===== 第八步：添加到 document.body =====
        document.body.appendChild(this.container);
        
        // ===== 第九步：初始化显示状态 =====
        // 默认显示空道具状态
        this.setItem(null);
        
        // 默认显示第 1 圈
        this.updateLap(1, 3);
        
        // 默认显示时间 0
        this.updateTime(0);
        
        // 默认显示排名 1
        this.updateRank(1);
    }

    /**
     * 获取 HUD 的 CSS 样式
     * 
     * 返回包含所有 HUD 样式的 CSS 字符串。
     * 样式特点：
     * - 卡通风格：圆角、亮色、可爱外观
     * - 圆润卡通字体：'Comic Sans MS', 'Chalkboard SE', 'Comic Neue', cursive, sans-serif
     * - 半透明深色背景
     * - 白色边框和阴影
     * - 大号 emoji 图标（48px）
     * - 小号名称文字（14px）
     * - 空状态：灰色虚线边框和 '?' 占位符
     * - 脉冲动画：道具变化时触发
     * - 横幅动画：缩放 + 淡出
     * - 倒计时动画：缩放 + 淡出
     * - 暂停覆盖层：半透明深色背景 + 居中内容
     * 
     * @returns {string} CSS 样式字符串
     */
    private getHudStyles(): string {
        return `
            /* ===== HUD 外层容器 ===== */
            .hud-container {
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                z-index: 1000;
                pointer-events: none;
                user-select: none;
                -webkit-user-select: none;
                -moz-user-select: none;
                -ms-user-select: none;
                font-family: 'Comic Sans MS', 'Chalkboard SE', 'Comic Neue', cursive, sans-serif;
            }
            
            /* ===== 道具槽（底部中央） ===== */
            .hud-item-slot {
                position: absolute;
                bottom: 20px;
                left: 50%;
                transform: translateX(-50%);
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                min-width: 90px;
                min-height: 90px;
                padding: 10px;
                background: rgba(0, 0, 0, 0.6);
                border-radius: 16px;
                border: 3px solid #ffffff;
                box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
                transition: border-color 0.3s ease, box-shadow 0.3s ease;
            }
            
            .hud-item-icon {
                font-size: 48px;
                line-height: 1;
                text-align: center;
                transition: text-shadow 0.3s ease;
            }
            
            .hud-item-name {
                font-size: 14px;
                color: #ffffff;
                margin-top: 4px;
                text-align: center;
                font-family: 'Comic Sans MS', 'Chalkboard SE', 'Comic Neue', cursive, sans-serif;
                text-shadow: 1px 1px 2px rgba(0, 0, 0, 0.5);
            }
            
            /* ===== 空状态样式 ===== */
            .hud-item-slot.empty {
                border-style: dashed;
                border-color: #888888;
                background: rgba(0, 0, 0, 0.4);
                box-shadow: none;
            }
            
            .hud-item-slot.empty .hud-item-icon {
                color: #888888;
                font-size: 36px;
                text-shadow: none;
            }
            
            .hud-item-slot.empty .hud-item-name {
                color: #888888;
                text-shadow: none;
            }
            
            /* ===== 脉冲动画 ===== */
            @keyframes hud-pulse {
                0% {
                    transform: scale(1);
                }
                50% {
                    transform: scale(1.15);
                }
                100% {
                    transform: scale(1);
                }
            }
            
            .hud-pulse {
                animation: hud-pulse 0.4s ease-in-out;
            }
            
            /* ===== 顶部信息栏 ===== */
            .hud-top-bar {
                position: absolute;
                top: 15px;
                left: 0;
                right: 0;
                display: flex;
                justify-content: space-between;
                align-items: center;
                padding: 0 20px;
                pointer-events: none;
            }
            
            /* ===== 圈数显示（左上角） ===== */
            .hud-lap {
                background: rgba(0, 0, 0, 0.6);
                border: 3px solid #FFD700;
                border-radius: 12px;
                padding: 8px 16px;
                font-size: 22px;
                font-weight: bold;
                color: #FFD700;
                text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.5);
                box-shadow: 0 4px 8px rgba(0, 0, 0, 0.3);
                letter-spacing: 1px;
            }
            
            /* ===== 时间显示（顶部中央） ===== */
            .hud-time {
                background: rgba(0, 0, 0, 0.6);
                border: 3px solid #ffffff;
                border-radius: 12px;
                padding: 8px 16px;
                font-size: 22px;
                font-weight: bold;
                color: #ffffff;
                text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.5);
                box-shadow: 0 4px 8px rgba(0, 0, 0, 0.3);
                font-variant-numeric: tabular-nums;
                letter-spacing: 1px;
            }
            
            /* ===== 排名显示（右上角） ===== */
            .hud-rank {
                background: rgba(0, 0, 0, 0.6);
                border: 3px solid #FF6B6B;
                border-radius: 12px;
                padding: 8px 16px;
                font-size: 22px;
                font-weight: bold;
                color: #FF6B6B;
                text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.5);
                box-shadow: 0 4px 8px rgba(0, 0, 0, 0.3);
                letter-spacing: 1px;
            }
            
            /* ===== 小地图（左下角） ===== */
            .hud-minimap {
                position: absolute;
                bottom: 20px;
                left: 20px;
                width: 180px;
                height: 180px;
                border-radius: 14px;
                background: rgba(0, 0, 0, 0.55);
                border: 3px solid #ffffff;
                box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
                overflow: hidden;
                padding: 4px;
                box-sizing: border-box;
            }
            
            .hud-minimap canvas {
                width: 100%;
                height: 100%;
                display: block;
                border-radius: 10px;
            }
            
            /* ===== 圈数过渡横幅（中央） ===== */
            .hud-banner {
                position: absolute;
                top: 50%;
                left: 50%;
                transform: translate(-50%, -50%) scale(0.5);
                background: rgba(0, 0, 0, 0.7);
                border: 4px solid #FFD700;
                border-radius: 20px;
                padding: 20px 40px;
                font-size: 48px;
                font-weight: bold;
                color: #FFD700;
                text-shadow: 3px 3px 6px rgba(0, 0, 0, 0.7);
                box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
                opacity: 0;
                transition: opacity 0.3s ease;
                white-space: nowrap;
                letter-spacing: 2px;
            }
            
            /* ===== 倒计时覆盖层（中央） ===== */
            .hud-countdown {
                position: absolute;
                top: 50%;
                left: 50%;
                transform: translate(-50%, -50%) scale(0.5);
                font-size: 120px;
                font-weight: bold;
                color: #FFD700;
                text-shadow: 4px 4px 8px rgba(0, 0, 0, 0.8), 0 0 30px rgba(255, 215, 0, 0.5);
                opacity: 0;
                transition: opacity 0.2s ease;
                pointer-events: none;
            }
            
            /* ===== 暂停覆盖层（中央） ===== */
            .hud-pause {
                position: absolute;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                background: rgba(0, 0, 0, 0.7);
                pointer-events: auto;
                z-index: 1200;
            }
            
            .hud-pause-title {
                font-size: 72px;
                font-weight: bold;
                color: #FFD700;
                text-shadow: 4px 4px 8px rgba(0, 0, 0, 0.8);
                margin-bottom: 30px;
                letter-spacing: 8px;
            }
            
                        .hud-pause-hint {
                font-size: 24px;
                color: #ffffff;
                text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8);
                margin: 10px 0;
                letter-spacing: 2px;
            }
            
            /* ===== 开始屏幕（Phase 10） ===== */
            .hud-start-screen {
                position: absolute;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                background: rgba(0, 0, 0, 0.75);
                pointer-events: auto;
                z-index: 1100;
            }
            
            .hud-start-title {
                font-size: 72px;
                font-weight: bold;
                color: #FFD700;
                text-shadow: 4px 4px 8px rgba(0, 0, 0, 0.8), 0 0 40px rgba(255, 215, 0, 0.4);
                letter-spacing: 4px;
                margin-bottom: 30px;
                transition: color 0.1s ease;
            }
            
            .hud-start-prompt {
                font-size: 28px;
                color: #ffffff;
                text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8);
                letter-spacing: 2px;
                animation: hud-prompt-pulse 1.5s ease-in-out infinite;
            }
            
            /* ===== 结果屏幕（Phase 10） ===== */
            .hud-results-screen {
                position: absolute;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                background: rgba(0, 0, 0, 0.75);
                pointer-events: auto;
                z-index: 1100;
            }
            
            .hud-results-title {
                font-size: 48px;
                font-weight: bold;
                color: #FFD700;
                text-shadow: 4px 4px 8px rgba(0, 0, 0, 0.8), 0 0 30px rgba(255, 215, 0, 0.4);
                letter-spacing: 4px;
                margin-bottom: 40px;
            }
            
            .hud-results-list {
                display: flex;
                flex-direction: column;
                gap: 15px;
                margin-bottom: 40px;
                min-width: 400px;
            }
            
            .hud-results-row {
                display: flex;
                align-items: center;
                gap: 15px;
                padding: 12px 20px;
                border-radius: 12px;
                border: 3px solid #888888;
                background: rgba(0, 0, 0, 0.5);
                transition: transform 0.3s ease;
            }
            
            .hud-results-row.winner {
                border-color: #FFD700;
                background: rgba(255, 215, 0, 0.15);
                transform: scale(1.05);
                box-shadow: 0 0 20px rgba(255, 215, 0, 0.3);
            }
            
            .hud-results-row.loser {
                border-color: #888888;
                background: rgba(0, 0, 0, 0.5);
            }
            
            .hud-results-rank {
                font-size: 32px;
                font-weight: bold;
                color: #ffffff;
                text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8);
                min-width: 60px;
                text-align: center;
            }
            
            .hud-results-color {
                width: 24px;
                height: 24px;
                border-radius: 50%;
                border: 2px solid #ffffff;
                flex-shrink: 0;
            }
            
            .hud-results-name {
                font-size: 28px;
                color: #ffffff;
                text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8);
                flex-grow: 1;
            }
            
            .hud-results-restart {
                font-size: 24px;
                color: #ffffff;
                text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8);
                letter-spacing: 2px;
                animation: hud-prompt-pulse 1.5s ease-in-out infinite;
            }
            
            /* ===== 开始屏幕动画关键帧 ===== */
            @keyframes hud-prompt-pulse {
                0%, 100% {
                    opacity: 1;
                }
                50% {
                    opacity: 0.6;
                }
            }
            
            @keyframes hud-title-bob {
                0%, 100% {
                    transform: translateY(0px);
                }
                50% {
                    transform: translateY(-10px);
                }
            }
        `;
    }

    /**
     * 设置显示的道具
     * 
     * 更新显示的图标和名称：
     * - 当 itemType 为 null 时，显示空状态（灰色虚线边框和 '?' 占位符）
     * - 当 itemType 有值时，显示 emoji 图标，并带有匹配道具颜色的发光效果
     * 
     * 实现细节：
     * 1. 更新当前道具类型
     * 2. 根据道具类型切换空状态和填充状态
     * 3. 设置图标和名称内容
     * 4. 应用道具颜色的发光效果
     * 5. 触发脉冲动画
     * 
     * @param itemType - 要显示的道具类型，或 null 表示空状态
     */
    public setItem(itemType: ItemType | null): void {
        // 更新当前道具类型
        this.currentItemType = itemType;
        
        // ===== 处理空状态 =====
        if (itemType === null) {
            // 添加空状态样式类
            this.itemSlotElement.classList.add('empty');
            
            // 设置占位符图标
            this.itemIconElement.textContent = '?';
            
            // 设置占位符名称
            this.itemNameElement.textContent = '空';
            
            // 清除图标颜色和发光效果
            this.itemIconElement.style.color = '';
            this.itemIconElement.style.textShadow = '';
            
            // 清除边框颜色
            this.itemSlotElement.style.borderColor = '';
            
            return;
        }
        
        // ===== 处理填充状态 =====
        // 防御性检查：确保道具类型在定义中存在
        const definition = ITEM_DEFINITIONS[itemType];
        if (!definition) {
            console.warn(`[HUD] 未知的道具类型：${itemType}`);
            return;
        }
        
        // 移除空状态样式类
        this.itemSlotElement.classList.remove('empty');
        
        // 设置 emoji 图标
        this.itemIconElement.textContent = definition.icon;
        
        // 设置道具名称
        this.itemNameElement.textContent = definition.name;
        
        // 应用道具颜色的发光效果
        // 使用 text-shadow 创建彩色发光效果
        this.itemIconElement.style.color = definition.color;
        this.itemIconElement.style.textShadow = `0 0 10px ${definition.color}, 0 0 20px ${definition.color}66`;
        
        // 设置边框颜色为道具颜色
        this.itemSlotElement.style.borderColor = definition.color;
        
        // ===== 触发脉冲动画 =====
        this.triggerPulseAnimation(this.itemSlotElement);
    }

    /**
     * 设置轮盘显示的道具（不触发脉冲动画）
     * 
     * 在道具轮盘（roulette）动画期间调用，
     * 循环显示所有道具类型。
     * 
     * 与 setItem 的区别：
     * - setItem：触发脉冲动画（用于道具确认时）
     * - setRollingItem：不触发脉冲动画（用于轮盘循环显示时，避免动画刷屏）
     * 
     * @param itemType - 要显示的道具类型
     */
    public setRollingItem(itemType: ItemType): void {
        // 防御性检查：确保道具类型在定义中存在
        const definition = ITEM_DEFINITIONS[itemType];
        if (!definition) {
            console.warn(`[HUD] 未知的道具类型：${itemType}`);
            return;
        }
        
        // 移除空状态样式类
        this.itemSlotElement.classList.remove('empty');
        
        // 设置 emoji 图标
        this.itemIconElement.textContent = definition.icon;
        
        // 设置道具名称
        this.itemNameElement.textContent = definition.name;
        
        // 应用道具颜色的发光效果
        this.itemIconElement.style.color = definition.color;
        this.itemIconElement.style.textShadow = `0 0 10px ${definition.color}, 0 0 20px ${definition.color}66`;
        
        // 设置边框颜色为道具颜色
        this.itemSlotElement.style.borderColor = definition.color;
        
        // 注意：不触发脉冲动画，避免轮盘循环时动画刷屏
    }

    /**
     * 更新圈数显示
     * 
     * 更新左上角的圈数显示为 'LAP X/Y' 格式。
     * 
     * @param lap - 当前圈数（从 1 开始）
     * @param totalLaps - 总圈数
     */
    public updateLap(lap: number, totalLaps: number): void {
        // 保存当前值
        this.currentLap = lap;
        this.totalLaps = totalLaps;
        
        // 更新显示文本
        this.lapElement.textContent = `LAP ${lap}/${totalLaps}`;
    }

    /**
     * 更新比赛时间显示
     * 
     * 更新顶部中央的时间显示为 'MM:SS.mmm' 格式。
     * 
     * 时间格式化算法：
     * - 分钟 = floor(时间 / 60)
     * - 秒 = floor(时间 % 60)
     * - 毫秒 = floor((时间 % 1) * 1000)
     * - 每个部分补零到指定宽度
     * 
     * @param time - 当前比赛时间（秒）
     */
    public updateTime(time: number): void {
        // 保存当前值
        this.currentTime = time;
        
        // 防御性检查：如果时间为负数，钳制到 0
        if (time < 0) {
            time = 0;
        }
        
        // 计算分钟、秒、毫秒
        const minutes = Math.floor(time / 60);
        const seconds = Math.floor(time % 60);
        const milliseconds = Math.floor((time % 1) * 1000);
        
        // 格式化：MM:SS.mmm
        // 使用 padStart 补零到指定宽度
        const formattedTime = 
            String(minutes).padStart(2, '0') + ':' +
            String(seconds).padStart(2, '0') + '.' +
            String(milliseconds).padStart(3, '0');
        
        // 更新显示文本
        this.timeElement.textContent = formattedTime;
    }

    /**
     * 更新排名显示
     * 
     * 更新右上角的排名显示为 '1st'、'2nd'、'3rd'、'4th' 格式。
     * 
     * 序数后缀规则：
     * - 1 → 1st
     * - 2 → 2nd
     * - 3 → 3rd
     * - 4 → 4th
     * 
     * @param rank - 当前排名（1-4）
     */
    public updateRank(rank: number): void {
        // 保存当前值
        this.currentRank = rank;
        
        // 防御性检查：如果排名超出范围，钳制到 1-4
        if (rank < 1) {
            rank = 1;
        } else if (rank > 4) {
            rank = 4;
        }
        
        // 根据排名确定序数后缀
        let suffix: string;
        switch (rank) {
            case 1:
                suffix = 'st';
                break;
            case 2:
                suffix = 'nd';
                break;
            case 3:
                suffix = 'rd';
                break;
            default:
                suffix = 'th';
                break;
        }
        
        // 更新显示文本
        this.rankElement.textContent = `${rank}${suffix}`;
    }

    /**
     * 设置小地图的赛道路径
     * 
     * 在游戏初始化时调用一次，传入赛道的插值路径点，
     * 用于绘制小地图中的赛道形状。
     * 同时根据画布的实际显示尺寸设置绘图缓冲区（适配高分屏）。
     * 
     * @param points - 赛道路径点数组（XZ 平面坐标）
     */
    public setMinimapTrack(points: { x: number; z: number }[]): void {
        // 存储赛道路径点（路径点较多，每 4 个采样 1 个即可满足小地图精度）
        this.minimapTrackPoints = [];
        for (let i = 0; i < points.length; i += 4) {
            this.minimapTrackPoints.push({ x: points[i].x, z: points[i].z });
        }
        
        // 计算世界坐标边界（用于坐标映射）
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        for (const p of this.minimapTrackPoints) {
            minX = Math.min(minX, p.x);
            maxX = Math.max(maxX, p.x);
            minZ = Math.min(minZ, p.z);
            maxZ = Math.max(maxZ, p.z);
        }
        this.minimapBounds = { minX, maxX, minZ, maxZ };
        
        // 根据画布实际显示尺寸设置绘图缓冲区
        this.minimapCanvasWidth = this.minimapCanvas.clientWidth || 160;
        this.minimapCanvasHeight = this.minimapCanvas.clientHeight || 160;
        const dpr = window.devicePixelRatio || 1;
        this.minimapCanvas.width = Math.round(this.minimapCanvasWidth * dpr);
        this.minimapCanvas.height = Math.round(this.minimapCanvasHeight * dpr);
    }

    /**
     * 更新小地图显示
     * 
     * 在每一帧调用，绘制赛道和所有车辆的位置：
     * 1. 绘制赛道（灰色道路 + 虚线中心线）
     * 2. 绘制每辆卡丁车（彩色圆点 + 白色方向指示线）
     * 3. 玩家卡丁车使用更大圆点和白色描边突出显示
     * 
     * @param karts - 所有卡丁车的显示数据（位置、朝向、颜色、是否玩家）
     */
    public updateMinimap(karts: { x: number; z: number; yaw: number; color: number; isPlayer: boolean }[]): void {
        // 防御性检查：没有绘图上下文或尚未设置赛道路径则跳过
        const ctx = this.minimapContext;
        if (!ctx || !this.minimapBounds) {
            return;
        }
        
        const dpr = window.devicePixelRatio || 1;
        const width = this.minimapCanvasWidth;
        const height = this.minimapCanvasHeight;
        
        // 保存当前状态，重置变换并清空画布
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
        
        // 内边距，避免赛道和车辆贴边
        const padding = 14;
        const bounds = this.minimapBounds;
        
        // 坐标映射：世界坐标 → 画布坐标
        // 世界 +X → 画布左，世界 +Z（北/赛道顶部）→ 画布上方（y 取反）
        const scaleX = (width - padding * 2) / (bounds.maxX - bounds.minX);
        const scaleZ = (height - padding * 2) / (bounds.maxZ - bounds.minZ);
        const mapX = (x: number) => width - padding - (x - bounds.minX) * scaleX;
        const mapZ = (z: number) => height - padding - (z - bounds.minZ) * scaleZ;
        
        // ===== 绘制赛道 =====
        if (this.minimapTrackPoints.length > 1) {
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            
            // 创建赛道路径（首尾相连的闭环）
            ctx.beginPath();
            this.minimapTrackPoints.forEach((p, index) => {
                const px = mapX(p.x);
                const py = mapZ(p.z);
                if (index === 0) {
                    ctx.moveTo(px, py);
                } else {
                    ctx.lineTo(px, py);
                }
            });
            const firstPoint = this.minimapTrackPoints[0];
            ctx.lineTo(mapX(firstPoint.x), mapZ(firstPoint.z));
            
            // 绘制道路底色（浅灰色）
            ctx.strokeStyle = 'rgba(200, 200, 205, 0.9)';
            ctx.lineWidth = 9;
            ctx.stroke();
            
            // 绘制赛道中心线（白色虚线）
            ctx.strokeStyle = 'rgba(120, 120, 130, 0.9)';
            ctx.lineWidth = 2;
            ctx.setLineDash([5, 5]);
            ctx.stroke();
            ctx.setLineDash([]);
        }
        
        // ===== 绘制车辆 =====
        for (const kart of karts) {
            const px = mapX(kart.x);
            const py = mapZ(kart.z);
            
            // 玩家使用更大的标记
            const radius = kart.isPlayer ? 5 : 4;
            
            // 计算朝向方向（世界 forward = (sin(yaw), cos(yaw))）
            // 画布 X 轴方向已镜像（世界 +X 对应画布左），Y 轴向下（世界 +Z 对应画布上）
            const dirX = -Math.sin(kart.yaw);
            const dirY = -Math.cos(kart.yaw);
            
            // 先绘制方向指示线
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(px + dirX * (radius + 6), py + dirY * (radius + 6));
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2;
            ctx.stroke();
            
            // 绘制车辆圆点
            ctx.beginPath();
            ctx.arc(px, py, radius, 0, Math.PI * 2);
            ctx.fillStyle = '#' + kart.color.toString(16).padStart(6, '0');
            ctx.fill();
            
            // 玩家使用白色描边突出，AI 使用深色描边
            ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(0, 0, 0, 0.6)';
            ctx.lineWidth = kart.isPlayer ? 2 : 1;
            ctx.stroke();
        }
        
        ctx.restore();
    }

    /**
     * 显示圈数过渡横幅
     * 
     * 在中央显示 'LAP X/Y' 横幅，带缩放淡出动画。
     * 
     * 动画流程：
     * 1. 重置动画状态
     * 2. 设置横幅文本
     * 3. 显示横幅
     * 4. 开始缩放放大动画
     * 
     * @param lap - 当前圈数
     * @param totalLaps - 总圈数
     */
    public showLapBanner(lap: number, totalLaps: number): void {
        // 设置横幅文本
        this.bannerElement.textContent = `LAP ${lap}/${totalLaps}`;
        
        // 重置动画状态
        this.bannerPhase = BannerPhase.SCALING_UP;
        this.bannerTimer = 0;
        
        // 显示横幅
        this.bannerElement.style.display = 'block';
        this.bannerElement.style.opacity = '1';
        this.bannerElement.style.transform = 'translate(-50%, -50%) scale(0.5)';
    }

    /**
     * 显示最终圈横幅
     * 
     * 在中央显示 'FINAL LAP!' 横幅，带缩放淡出动画。
     * 使用红色调，更加醒目。
     */
    public showFinalLapBanner(): void {
        // 设置横幅文本
        this.bannerElement.textContent = 'FINAL LAP!';
        
        // 设置红色调样式
        this.bannerElement.style.borderColor = '#FF6B6B';
        this.bannerElement.style.color = '#FF6B6B';
        
        // 重置动画状态
        this.bannerPhase = BannerPhase.SCALING_UP;
        this.bannerTimer = 0;
        
        // 显示横幅
        this.bannerElement.style.display = 'block';
        this.bannerElement.style.opacity = '1';
        this.bannerElement.style.transform = 'translate(-50%, -50%) scale(0.5)';
    }

    /**
     * 显示倒计时数字
     * 
     * 在中央显示倒计时数字（'3'、'2'、'1'、'GO!'），
     * 带缩放淡出动画。
     * 
     * 动画流程：
     * 1. 重置动画状态
     * 2. 设置倒计时文本
     * 3. 显示倒计时元素
     * 4. 开始缩放放大动画
     * 
     * @param number - 要显示的倒计时数字（数字或 'GO'）
     */
    public showCountdown(number: number | 'GO'): void {
        // 保存当前倒计时数字
        this.currentCountdownNumber = number;
        
        // 设置倒计时文本
        this.countdownElement.textContent = String(number);
        
        // 如果是 'GO'，使用更大的字号和更亮的颜色
        if (number === 'GO') {
            this.countdownElement.style.fontSize = '160px';
            this.countdownElement.style.color = '#00FF00';
            this.countdownElement.style.textShadow = '4px 4px 8px rgba(0, 0, 0, 0.8), 0 0 40px rgba(0, 255, 0, 0.6)';
        } else {
            this.countdownElement.style.fontSize = '120px';
            this.countdownElement.style.color = '#FFD700';
            this.countdownElement.style.textShadow = '4px 4px 8px rgba(0, 0, 0, 0.8), 0 0 30px rgba(255, 215, 0, 0.5)';
        }
        
        // 重置动画状态
        this.countdownPhase = CountdownPhase.SCALING_UP;
        this.countdownTimer = 0;
        
        // 显示倒计时元素
        this.countdownElement.style.display = 'block';
        this.countdownElement.style.opacity = '1';
        
        // 如果是 'GO'，使用爆发效果（从 0.3 开始）
        if (number === 'GO') {
            this.countdownElement.style.transform = 'translate(-50%, -50%) scale(0.3)';
        } else {
            this.countdownElement.style.transform = 'translate(-50%, -50%) scale(0.5)';
        }
    }

    /**
     * 隐藏倒计时覆盖层
     * 
     * 隐藏倒计时元素并重置动画状态。
     */
    public hideCountdown(): void {
        // 隐藏倒计时元素
        this.countdownElement.style.display = 'none';
        
        // 重置动画状态
        this.countdownPhase = CountdownPhase.INACTIVE;
        this.countdownTimer = 0;
    }

    /**
     * 显示暂停覆盖层
     * 
     * 显示暂停覆盖层，包含 'PAUSED' 标题和操作提示。
     */
    public showPause(): void {
        // 设置可见标志
        this.pauseVisible = true;
        
        // 显示暂停覆盖层
        this.pauseElement.style.display = 'flex';
    }

        /**
     * 隐藏暂停覆盖层
     * 
     * 隐藏暂停覆盖层。
     */
    public hidePause(): void {
        // 设置可见标志
        this.pauseVisible = false;
        
        // 隐藏暂停覆盖层
        this.pauseElement.style.display = 'none';
    }

    /**
     * 显示开始屏幕
     * 
     * 显示开始屏幕覆盖层，包含游戏标题和开始提示。
     * 同时重置动画计时器，确保标题浮动和颜色循环从初始状态开始。
     */
    public showStartScreen(): void {
        // 设置可见标志
        this.startScreenVisible = true;
        
        // 重置动画计时器
        this.startScreenTimer = 0;
        
        // 显示开始屏幕覆盖层
        this.startScreenElement.style.display = 'flex';
        
        // 重置标题的初始样式（避免残留上一次的动画状态）
        this.startTitleElement.style.transform = 'translateY(0px)';
        this.startTitleElement.style.color = '#FFD700';
        this.startPromptElement.style.transform = 'scale(1)';
    }

    /**
     * 隐藏开始屏幕
     * 
     * 隐藏开始屏幕覆盖层。
     */
    public hideStartScreen(): void {
        // 设置可见标志
        this.startScreenVisible = false;
        
        // 隐藏开始屏幕覆盖层
        this.startScreenElement.style.display = 'none';
    }

    /**
     * 显示结果屏幕
     * 
     * 显示比赛结果覆盖层，包含所有赛车手的排名列表。
     * 每个排名行显示：排名序号（1st/2nd/3rd/4th）、
     * 代表卡丁车颜色的彩色圆点、角色名称。
     * 
     * 排名样式：
     * - 第一名（冠军）：金色边框、更大字体、🏆 奖杯表情
     * - 其他名次（2-4名）：灰色边框、💧 沮丧表情
     * 
     * @param rankings - 排名数组，按名次从高到低排列
     *                   每个元素包含：name（角色名称）、color（卡丁车颜色）、rank（名次）
     */
    public showResultsScreen(rankings: { name: string; color: string; rank: number }[]): void {
        // 设置可见标志
        this.resultsScreenVisible = true;
        
        // 清空排名列表容器（避免残留上一次的排名行）
        this.resultsListElement.innerHTML = '';
        
        // 遍历排名数组，为每个排名创建一行
        for (const ranking of rankings) {
            // 创建排名行容器
            const row = document.createElement('div');
            row.className = 'hud-results-row';
            
            // 根据排名添加特殊样式类
            // 第一名：冠军样式（金色边框、更大字体）
            // 其他名次：失败样式（灰色边框）
            if (ranking.rank === 1) {
                row.classList.add('winner');
            } else {
                row.classList.add('loser');
            }
            
            // 创建排名序号元素（1st/2nd/3rd/4th）
            const rankElement = document.createElement('div');
            rankElement.className = 'hud-results-rank';
            
            // 根据排名确定序数后缀
            let suffix: string;
            switch (ranking.rank) {
                case 1:
                    suffix = 'st';
                    break;
                case 2:
                    suffix = 'nd';
                    break;
                case 3:
                    suffix = 'rd';
                    break;
                default:
                    suffix = 'th';
                    break;
            }
            
            // 设置排名序号文本
            rankElement.textContent = `${ranking.rank}${suffix}`;
            row.appendChild(rankElement);
            
            // 创建彩色圆点元素（代表卡丁车颜色）
            const colorElement = document.createElement('div');
            colorElement.className = 'hud-results-color';
            
            // 设置圆点背景色为卡丁车颜色
            colorElement.style.backgroundColor = ranking.color;
            row.appendChild(colorElement);
            
            // 创建角色名称元素
            const nameElement = document.createElement('div');
            nameElement.className = 'hud-results-name';
            
            // 根据排名添加表情符号：
            // 第一名：🏆 奖杯（庆祝）
            // 其他名次：💧 水滴（沮丧）
            if (ranking.rank === 1) {
                nameElement.textContent = `🏆 ${ranking.name}`;
            } else {
                nameElement.textContent = `💧 ${ranking.name}`;
            }
            row.appendChild(nameElement);
            
            // 将排名行添加到排名列表容器
            this.resultsListElement.appendChild(row);
        }
        
        // 显示结果屏幕覆盖层
        this.resultsScreenElement.style.display = 'flex';
    }

    /**
     * 隐藏结果屏幕
     * 
     * 隐藏结果屏幕覆盖层。
     */
    public hideResultsScreen(): void {
        // 设置可见标志
        this.resultsScreenVisible = false;
        
        // 隐藏结果屏幕覆盖层
        this.resultsScreenElement.style.display = 'none';
        
        // 清空排名列表容器（释放 DOM 引用）
        this.resultsListElement.innerHTML = '';
    }

    /**
     * 更新所有动画
     * 
     * 每帧调用，更新所有动画状态：
     * 1. 更新圈数过渡横幅动画
     * 2. 更新倒计时动画
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    public update(deltaTime: number): void {
        // 防御性检查：如果 deltaTime 为 0 或负数，跳过更新
        if (deltaTime <= 0) {
            return;
        }
        
                // 更新开始屏幕动画（标题浮动、颜色循环、提示缩放）
        this.updateStartScreenAnimation(deltaTime);
        
        // 更新圈数过渡横幅动画
        this.updateBannerAnimation(deltaTime);
        
        // 更新倒计时动画
        this.updateCountdownAnimation(deltaTime);
    }

    /**
     * 更新圈数过渡横幅动画
     * 
     * 根据当前动画阶段更新横幅的缩放和透明度：
     * - SCALING_UP：从 0.5 缩放到 1.2（0.3 秒）
     * - HOLDING：保持最大尺寸（0.5 秒）
     * - FADING_OUT：透明度降低到 0（0.7 秒）
     * - INACTIVE：隐藏横幅
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateBannerAnimation(deltaTime: number): void {
        // 如果横幅未激活，直接返回
        if (this.bannerPhase === BannerPhase.INACTIVE) {
            return;
        }
        
        // 增加动画计时器
        this.bannerTimer += deltaTime;
        
        // 根据当前阶段更新动画
        switch (this.bannerPhase) {
            case BannerPhase.SCALING_UP:
                // 缩放放大阶段：从 0.5 到 1.2
                // 使用缓动函数让动画更平滑
                if (this.bannerTimer >= this.bannerScaleUpDuration) {
                    // 达到最大尺寸
                    this.bannerElement.style.transform = 'translate(-50%, -50%) scale(1.2)';
                    
                    // 切换到保持阶段
                    this.bannerPhase = BannerPhase.HOLDING;
                    this.bannerTimer = 0;
                } else {
                    // 计算缩放比例（线性插值）
                    const progress = this.bannerTimer / this.bannerScaleUpDuration;
                    const scale = 0.5 + (1.2 - 0.5) * progress;
                    this.bannerElement.style.transform = `translate(-50%, -50%) scale(${scale})`;
                }
                break;
                
            case BannerPhase.HOLDING:
                // 保持阶段：保持最大尺寸
                if (this.bannerTimer >= this.bannerHoldDuration) {
                    // 切换到淡出阶段
                    this.bannerPhase = BannerPhase.FADING_OUT;
                    this.bannerTimer = 0;
                }
                break;
                
            case BannerPhase.FADING_OUT:
                // 淡出阶段：透明度从 1 到 0
                // 计算淡出进度
                const fadeOutDuration = this.bannerDuration - this.bannerScaleUpDuration - this.bannerHoldDuration;
                const fadeProgress = Math.min(this.bannerTimer / fadeOutDuration, 1);
                
                // 设置透明度
                this.bannerElement.style.opacity = String(1 - fadeProgress);
                
                // 如果淡出完成，隐藏横幅
                if (fadeProgress >= 1) {
                    this.bannerElement.style.display = 'none';
                    this.bannerPhase = BannerPhase.INACTIVE;
                    this.bannerTimer = 0;
                }
                break;
        }
    }

        /**
     * 更新开始屏幕动画
     * 
     * 每帧调用，驱动开始屏幕的动画效果：
     * 1. 标题上下浮动（正弦波 translateY）
     * 2. 标题颜色循环（HSL 色相循环）
     * 3. 提示文字缩放脉冲（正弦波 scale 0.95-1.05）
     * 
     * 动画参数：
     * - 浮动幅度：10 像素
     * - 浮动频率：2 赫兹（每秒 2 个完整周期）
     * - 颜色循环速度：60 度/秒（6 秒完成一个完整彩虹循环）
     * - 提示缩放范围：0.95-1.05
     * - 提示缩放频率：1.5 赫兹
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateStartScreenAnimation(deltaTime: number): void {
        // 如果开始屏幕不可见，直接返回
        if (!this.startScreenVisible) {
            return;
        }
        
        // 累加动画计时器
        this.startScreenTimer += deltaTime;
        
        // ===== 标题上下浮动 =====
        // 使用正弦波产生平滑的上下浮动效果
        // 浮动幅度：10 像素
        // 浮动频率：2 赫兹（每秒 2 个完整周期）
        const bobOffset = Math.sin(this.startScreenTimer * 2 * Math.PI * 2) * 10;
        this.startTitleElement.style.transform = `translateY(${bobOffset}px)`;
        
        // ===== 标题颜色循环 =====
        // 使用 HSL 颜色模型，色相从 0 到 360 度循环
        // 循环速度：60 度/秒（6 秒完成一个完整彩虹循环）
        const hue = (this.startScreenTimer * 60) % 360;
        this.startTitleElement.style.color = `hsl(${hue}, 100%, 60%)`;
        
        // ===== 提示文字缩放脉冲 =====
        // 使用正弦波产生平滑的缩放脉冲效果
        // 缩放范围：0.95-1.05
        // 缩放频率：1.5 赫兹
        const pulseScale = 1.0 + Math.sin(this.startScreenTimer * 2 * Math.PI * 1.5) * 0.05;
        this.startPromptElement.style.transform = `scale(${pulseScale})`;
    }

    /**
     * 更新倒计时动画
     * 
     * 根据当前动画阶段更新倒计时数字的缩放和透明度：
     * - SCALING_UP：从 0.5 缩放到 1.3（0.4 秒）
     * - FADING_OUT：透明度降低到 0（0.4 秒）
     * - INACTIVE：隐藏倒计时元素
     * 
     * 'GO!' 使用爆发效果：
     * - SCALING_UP：从 0.3 缩放到 1.5（0.3 秒）
     * - FADING_OUT：透明度降低到 0（0.5 秒）
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateCountdownAnimation(deltaTime: number): void {
        // 如果倒计时未激活，直接返回
        if (this.countdownPhase === CountdownPhase.INACTIVE) {
            return;
        }
        
        // 增加动画计时器
        this.countdownTimer += deltaTime;
        
        // 根据当前阶段更新动画
        switch (this.countdownPhase) {
            case CountdownPhase.SCALING_UP:
                // 缩放放大阶段
                if (this.currentCountdownNumber === 'GO') {
                    // 'GO!' 使用爆发效果：从 0.3 到 1.5，0.3 秒
                    const goScaleUpDuration = 0.3;
                    
                    if (this.countdownTimer >= goScaleUpDuration) {
                        // 达到最大尺寸
                        this.countdownElement.style.transform = 'translate(-50%, -50%) scale(1.5)';
                        
                        // 切换到淡出阶段
                        this.countdownPhase = CountdownPhase.FADING_OUT;
                        this.countdownTimer = 0;
                    } else {
                        // 计算缩放比例（使用缓动函数让动画更有爆发感）
                        const progress = this.countdownTimer / goScaleUpDuration;
                        const easedProgress = 1 - Math.pow(1 - progress, 3); // easeOutCubic
                        const scale = 0.3 + (1.5 - 0.3) * easedProgress;
                        this.countdownElement.style.transform = `translate(-50%, -50%) scale(${scale})`;
                    }
                } else {
                    // 普通数字：从 0.5 到 1.3，0.4 秒
                    if (this.countdownTimer >= this.countdownScaleUpDuration) {
                        // 达到最大尺寸
                        this.countdownElement.style.transform = 'translate(-50%, -50%) scale(1.3)';
                        
                        // 切换到淡出阶段
                        this.countdownPhase = CountdownPhase.FADING_OUT;
                        this.countdownTimer = 0;
                    } else {
                        // 计算缩放比例（线性插值）
                        const progress = this.countdownTimer / this.countdownScaleUpDuration;
                        const scale = 0.5 + (1.3 - 0.5) * progress;
                        this.countdownElement.style.transform = `translate(-50%, -50%) scale(${scale})`;
                    }
                }
                break;
                
            case CountdownPhase.FADING_OUT:
                // 淡出阶段
                let fadeOutDuration: number;
                
                if (this.currentCountdownNumber === 'GO') {
                    // 'GO!' 淡出 0.5 秒
                    fadeOutDuration = 0.5;
                } else {
                    // 普通数字淡出 0.4 秒
                    fadeOutDuration = this.countdownDuration - this.countdownScaleUpDuration;
                }
                
                // 计算淡出进度
                const fadeProgress = Math.min(this.countdownTimer / fadeOutDuration, 1);
                
                // 设置透明度
                this.countdownElement.style.opacity = String(1 - fadeProgress);
                
                // 如果淡出完成，隐藏倒计时元素
                if (fadeProgress >= 1) {
                    this.countdownElement.style.display = 'none';
                    this.countdownPhase = CountdownPhase.INACTIVE;
                    this.countdownTimer = 0;
                }
                break;
        }
    }

    /**
     * 触发脉冲动画
     * 
     * 通过重新添加 CSS 动画类来触发脉冲动画。
     * 使用 animationend 事件监听器在动画结束后移除类，
     * 以便下次调用时可以重新触发动画。
     * 
     * @param element - 要应用动画的元素
     */
    private triggerPulseAnimation(element: HTMLElement): void {
        // 移除已有的动画类（如果存在）
        element.classList.remove('hud-pulse');
        
        // 强制浏览器重新计算样式，确保动画可以重新触发
        // 使用 void 操作符忽略返回值
        void element.offsetWidth;
        
        // 添加动画类
        element.classList.add('hud-pulse');
        
        // 监听动画结束事件，移除动画类
        // 使用一次性监听器，避免累积
        const handleAnimationEnd = () => {
            element.classList.remove('hud-pulse');
            element.removeEventListener('animationend', handleAnimationEnd);
        };
        
        element.addEventListener('animationend', handleAnimationEnd);
    }

    /**
     * 获取当前显示的道具类型
     * 
     * @returns {ItemType | null} 当前显示的道具类型，或 null 表示空状态
     */
    public get currentItem(): ItemType | null {
        return this.currentItemType;
    }

    /**
     * 获取暂停覆盖层是否可见
     * 
     * @returns {boolean} 暂停覆盖层是否可见
     */
    public get isPauseVisible(): boolean {
        return this.pauseVisible;
    }

    /**
     * 清理方法
     * 
     * 在游戏销毁或需要移除 HUD 时调用。
     * 移除 HUD 元素和样式元素，释放资源。
     */
    public dispose(): void {
        // 移除 HUD 容器
        if (this.container.parentElement === document.body) {
            document.body.removeChild(this.container);
        }
        
        // 移除样式元素
        if (this.styleElement.parentElement === document.head) {
            document.head.removeChild(this.styleElement);
        }
        
                // 清空引用
        this.container = null;
        this.styleElement = null;
        this.itemIconElement = null;
        this.itemNameElement = null;
        this.itemSlotElement = null;
        this.lapElement = null;
        this.timeElement = null;
        this.rankElement = null;
        this.bannerElement = null;
        this.countdownElement = null;
        this.pauseElement = null;
        this.startScreenElement = null;
        this.startTitleElement = null;
        this.startPromptElement = null;
        this.resultsScreenElement = null;
        this.resultsListElement = null;
        this.minimapContainer = null;
        this.minimapCanvas = null;
        this.minimapContext = null;
        this.currentItemType = null;
    }
}