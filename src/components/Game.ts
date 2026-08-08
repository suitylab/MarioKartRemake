/**
 * Game.ts
 * 
 * 游戏主类 - 负责管理 Three.js 场景、相机、渲染器和游戏主循环
 * 
 * 本类实现了 Phase 1-6 的核心功能：
 * Phase 1:
 * 1. 创建 Three.js 场景（天空蓝背景，符合卡通风格）
 * 2. 创建透视相机（约30度俯视角，平滑跟随卡丁车）
 * 3. 创建 WebGL 渲染器（抗锯齿、像素比适配）
 * 4. 添加环境光和方向光（提供正确的3D着色）
 * 5. 创建赛道和卡丁车实体并添加到场景
 * 6. 实现基于 requestAnimationFrame 的游戏主循环
 * 7. 使用 deltaTime 实现帧率无关的更新
 * 
 * Phase 5:
 * 8. 道具箱系统：在赛道上随机生成道具箱，收集后获得随机道具
 * 9. 道具使用：空格键使用/投掷道具（蘑菇、绿龟壳、香蕉皮）
 * 10. 道具 HUD：显示当前持有的道具图标
 * 11. 投射物系统：绿龟壳直线飞行并反弹墙壁
 * 12. 香蕉皮：放置在卡丁车后方，被击中时旋转
 * 
 * Phase 6:
 * 13. 红龟壳：追踪最近的前方对手，带有卡通愤怒表情
 * 14. 星星：5秒无敌 + 彩虹拖尾 + 速度加成（由 Kart 类处理）
 * 15. 闪电：缩小所有对手 + 屏幕变暗效果
 * 16. 蓝龟壳：带翅膀飞向第一名并爆炸
 * 17. 赛车手注册表：管理所有赛车（当前仅玩家，为 Phase 7 AI 预留）
 * 18. 屏幕特效：闪电屏幕变暗 + 蓝龟壳爆炸屏幕震动
 * 
 * 设计考虑：
 * - 相机跟随使用 lerp 平滑插值，避免生硬的镜头切换
 * - 所有资源（事件监听器、动画帧、渲染器）都有对应的清理方法
 * - 赛车手注册表模式为 Phase 7 AI 集成预留了扩展空间
 * - 屏幕特效通过 ScreenEffects 类管理，与游戏逻辑解耦
 * - 投射物碰撞检测支持所有赛车（当前仅玩家，为 Phase 7 AI 预留）
 */

import * as THREE from 'three';
import { InputManager } from './InputManager';
import { Kart } from './Kart';
import { Track } from './Track';
import { ParticleSystem } from './ParticleSystem';
import { ItemBox } from './ItemBox';
import { Projectile, ShellType } from './Projectile';
import { HUD } from './HUD';
import { ScreenEffects } from './ScreenEffects';
import { 
    ItemType, 
    getRandomItem, 
    getAllItemTypes, 
    GREEN_SHELL_RADIUS, 
    BANANA_RADIUS, 
    RED_SHELL_RADIUS, 
    BLUE_SHELL_RADIUS, 
    BLUE_SHELL_EXPLOSION_RADIUS 
} from './ItemTypes';
import { AIKart, AIPersonality } from './AIKart';
import { RaceManager } from './RaceManager';
import { Decorations } from './Decorations';

/**
 * 游戏主类
 * 
 * 负责：
 * - 管理 Three.js 场景、相机、渲染器
 * - 创建和管理游戏实体（赛道、卡丁车）
 * - 实现游戏主循环（更新、渲染）
 * - 处理窗口大小变化
 * - 管理赛车手注册表（当前仅玩家，为 Phase 7 AI 预留）
 * - 管理屏幕特效（闪电变暗、蓝龟壳爆炸震动）
 * - 提供资源清理方法
 */
/**
 * 游戏状态枚举
 * 
 * 定义游戏的状态机状态：
 * - COUNTDOWN：倒计时状态（比赛开始前，显示 3-2-1-GO!）
 * - RACING：比赛进行中状态（正常游戏循环）
 * - PAUSED：暂停状态（按 Esc 暂停，游戏冻结）
 * - RACE_COMPLETE：比赛完成状态（所有圈数完成）
 */
enum GameState {
    /** 开始屏幕状态 - 显示游戏标题和开始提示，按 Enter 开始比赛 */
    START = 'start',
    /** 倒计时状态 - 比赛开始前，显示 3-2-1-GO! 动画 */
    COUNTDOWN = 'countdown',
    /** 比赛进行中状态 - 正常游戏循环，赛车可移动 */
    RACING = 'racing',
    /** 暂停状态 - 按 Esc 暂停，游戏冻结但画面仍渲染 */
    PAUSED = 'paused',
    /** 结果屏幕状态 - 比赛完成，显示排名和角色动画，按 R 返回开始屏幕 */
    RESULTS = 'results',
}

export class Game {
    /** Three.js 场景 - 所有游戏对象都添加到场景中 */
    private scene: THREE.Scene;
    
    /** 透视相机 - 提供3D视角 */
    private camera: THREE.PerspectiveCamera;
    
    /** WebGL 渲染器 - 负责将场景渲染到画布上 */
    private renderer: THREE.WebGLRenderer;
    
    /** 赛道实体 - 地面网格 */
    private track: Track;
    
    /** 粒子系统 - 管理所有粒子效果（漂移火焰、加速烟雾/星星、碰撞星星、爆炸效果） */
    private particleSystem: ParticleSystem;
    
    /** 玩家卡丁车实体 */
    private kart: Kart;
    
    /** 玩家卡丁车颜色（用于小地图标记，与 Kart 车身颜色一致） */
    private readonly playerKartColor: number = 0xff3333;
    
    /** AI 卡丁车颜色（用于小地图标记，与 setupAIKarts() 中配置一致） */
    private aiKartColors: number[] = [];
    
    /** 键盘输入管理器 */
    private inputManager: InputManager;

    /** 游戏容器 - 渲染器画布挂载的父元素 */
    private container: HTMLElement;
    
    /** 动画帧请求ID - 用于取消动画循环 */
    private animationFrameId: number = 0;
    
    /** 游戏是否正在运行 */
    private isRunning: boolean = false;

    /** Three.js 时钟 - 用于计算 deltaTime */
    private clock: THREE.Clock;

    /** 相机当前平滑位置 - 用于 lerp 插值 */
    private cameraCurrentPosition: THREE.Vector3 = new THREE.Vector3();
    
    /** 相机当前注视点 - 用于 lerp 插值 */
    private cameraCurrentLookAt: THREE.Vector3 = new THREE.Vector3();
    
    /** 相机地形高度偏移 - 用于平滑相机随地形起伏的额外偏移量 */
    private cameraTerrainHeightOffset: number = 0;
    
    /** 相机地形跟随速度 - 控制相机随地形起伏的平滑程度 */
    private readonly cameraTerrainFollowSpeed: number = 8;

    // ==================== 道具系统（Phase 5） ====================
    
    /** 道具箱数组 - 管理所有道具箱实体 */
    private itemBoxes: ItemBox[] = [];
    
    /** 投射物数组 - 管理所有龟壳投射物（绿、红、蓝） */
    private projectiles: Projectile[] = [];
    
    /** 香蕉皮数组 - 管理所有放置的香蕉皮 */
    private bananaPeels: THREE.Mesh[] = [];
    
    /** 香蕉皮碰撞半径数组 - 与香蕉皮网格一一对应 */
    private bananaPeelPositions: THREE.Vector3[] = [];
    
    /** 道具 HUD - 显示当前持有的道具图标 */
    private hud: HUD;
    
    /** 道具箱数量 - 在赛道上生成的道具箱总数 */
    private readonly itemBoxCount: number = 8;
    
    /** 香蕉皮生命周期（秒）- 放置后自动消失的时间 */
    private readonly bananaPeelLifetime: number = 30;
    
    /** 香蕉皮计时器数组 - 与香蕉皮网格一一对应 */
    private bananaPeelTimers: number[] = [];
    
    /** 道具轮盘循环索引 - 当前轮盘显示的道具在 allItemTypes 数组中的索引 */
    private itemRollCycleIndex: number = 0;
    
    /** 道具轮盘循环计时器（秒）- 控制轮盘道具切换的速度 */
    private itemRollCycleTimer: number = 0;
    
    /** 道具轮盘切换间隔（秒）- 轮盘道具切换的速度（0.075秒 = 每秒约13次切换，速度翻倍） */
    private readonly itemRollCycleInterval: number = 0.075;

    // ==================== 赛车手注册表（Phase 6） ====================
    
        /** 赛车手数组 - 管理所有赛车（当前仅玩家，为 Phase 7 AI 预留） */
    private racers: Kart[] = [];
    
    /** AI 卡丁车数组 - 管理所有 AI 对手 */
    private aiKarts: AIKart[] = [];
    
    /** 投射物发射者映射 - 记录每个投射物由哪个赛车发射 */
    private projectileOwners: Map<Projectile, Kart> = new Map();

    // ==================== 屏幕特效（Phase 6） ====================
    
        /** 屏幕特效 - 管理闪电屏幕变暗和蓝龟壳爆炸屏幕震动 */
    private screenEffects: ScreenEffects;
    
            /** 比赛状态管理器 - 管理圈数计数、比赛计时、排名跟踪和比赛完成检测 */
    private raceManager: RaceManager;
    
    /** 装饰物 - 管理云朵、树木、草丛、花朵等装饰元素（Phase 11） */
    private decorations: Decorations;
    
    /** 当前游戏状态 - 状态机：COUNTDOWN → RACING → PAUSED → RACING → RACE_COMPLETE */
    private gameState: GameState = GameState.COUNTDOWN;
    
    /** 倒计时计时器（秒）- 从倒计时开始累计 */
    private countdownTimer: number = 0;
    
    /** 倒计时阶段索引 - 0: '3', 1: '2', 2: '1', 3: 'GO!' */
    private countdownIndex: number = 0;
    
    /** 倒计时阶段时长（秒）- 每个数字显示 0.8 秒 */
    private readonly countdownStepDuration: number = 0.8;
    
        /** 倒计时数字数组 - 依次显示 */
    private readonly countdownSteps: (number | 'GO')[] = [3, 2, 1, 'GO'];

    // ==================== 结果屏幕动画（Phase 10） ====================
    
    /** 结果屏幕动画计时器（秒）- 驱动结果屏幕角色动画 */
    private resultsAnimationTimer: number = 0;
    
    /** 结果屏幕卡丁车动画映射 - 记录每个卡丁车的基准Y位置和排名
     *  key: 卡丁车实例
     *  value: { baseY: 卡丁车在结果屏幕上的基准Y位置, rank: 卡丁车的最终排名 }
     *  用于结果屏幕的角色动画（第一名跳跃庆祝，其他名次低头沮丧） */
    private resultsKartAnimations: Map<Kart, { baseY: number; rank: number }> = new Map();

    // ==================== 相机常量 ====================
    
    /** 相机俯仰角（度）- 30度俯视角，比之前的50度更平缓，让玩家能更清楚地看到前方的道路 */
    private readonly cameraElevationAngle: number = 30;
    
    /** 相机与卡丁车的水平距离 - 拉近相机与卡丁车的距离，让玩家更清晰地看到卡丁车和前方道路 */
    private readonly cameraHorizontalDistance: number = 8;
    
    /** 相机高度偏移 - 根据30度角和8单位水平距离计算，降低相机高度，让视角更接近水平 */
    private readonly cameraHeightOffset: number = Math.tan(THREE.MathUtils.degToRad(30)) * 8;
    
    /** 相机平滑插值速度 - 控制相机跟随的响应速度 */
    private readonly cameraLerpSpeed: number = 5;
    
    /** 相机注视点高度偏移 - 降低注视点高度偏移，让相机更平视前方道路 */
    private readonly lookAtHeightOffset: number = 1.0;

    /**
     * 构造函数
     * 初始化 Three.js 场景、相机、渲染器，并创建游戏实体
     * 
     * @param container - 游戏容器元素（#game-container div）
     */
    constructor(container: HTMLElement) {
        // 保存容器引用
        this.container = container;

        // ===== 第一步：创建 Three.js 场景 =====
        this.scene = new THREE.Scene();
        // 设置天空蓝背景色（0x87CEEB），符合卡通风格
        this.scene.background = new THREE.Color(0x87CEEB);

        // ===== 第二步：创建透视相机 =====
        // 参数：视野角度（度）、宽高比、近裁剪面、远裁剪面
        this.camera = new THREE.PerspectiveCamera(
            60,                                     // 视野角度60度，提供较宽的视野
            container.clientWidth / container.clientHeight,  // 宽高比
            0.1,                                    // 近裁剪面
            1000                                    // 远裁剪面
        );

        // ===== 第三步：创建 WebGL 渲染器 =====
        this.renderer = new THREE.WebGLRenderer({
            antialias: true,    // 开启抗锯齿，让边缘更平滑
            alpha: false,       // 不透明背景
        });
        
        // 设置渲染器大小与容器一致
        this.renderer.setSize(container.clientWidth, container.clientHeight);
        
        // 设置像素比，适配高DPI屏幕（如Retina显示屏）
        // 限制最大像素比为2，避免性能问题
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        
        // 启用阴影（Phase 1 中未使用，但为后续阶段预留）
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        
        // 将渲染器画布添加到容器中
        container.appendChild(this.renderer.domElement);

        // ===== 第四步：添加灯光 =====
        this.setupLights();

        // ===== 第五步：创建游戏实体 =====
        // 创建赛道并添加到场景
        this.track = new Track();
        this.scene.add(this.track.mesh);

        // 创建卡丁车并添加到场景
        this.kart = new Kart();
        this.scene.add(this.kart.mesh);

        // ===== 连接地形高度采样器 =====
        // 将赛道地形的高度采样函数注入到卡丁车中，
        // 使卡丁车能够根据地形起伏调整自身的Y坐标，
        // 实现自然的上下起伏效果
        this.kart.setHeightSampler((x, z) => this.track.getHeightAt(x, z));

        // ===== 连接地形法线采样器 =====
        // 将赛道地形法线的采样函数注入到卡丁车中，
        // 使卡丁车的朝上方向与当前地面的法线方向保持一致，
        // 在坡道上行驶时能自然地贴合地面倾斜，而不是始终保持水平
        this.kart.setNormalSampler((x, z) => this.track.getNormalAt(x, z));

        // ===== 连接表面类型采样器 =====
        // 将赛道的表面类型采样函数注入到卡丁车中，
        // 使卡丁车能够查询所在位置的表面类型（沥青/草地/沙地）
        // 以及加速区域信息，从而应用相应的速度修正和加速效果
        this.kart.setSurfaceSampler((x, z) => this.track.getSurfaceAt(x, z));

        // ===== 连接粒子系统 =====
        // 创建粒子系统实例，用于管理所有粒子效果（漂移火焰、加速烟雾/星星、碰撞星星、爆炸效果）
        this.particleSystem = new ParticleSystem();
        
        // 将粒子系统的 Points 对象添加到场景中，使其能够被渲染
        this.scene.add(this.particleSystem.mesh);
        
        // 将粒子系统注入到卡丁车中，使卡丁车能够发射漂移火焰、加速烟雾/星星、碰撞星星等粒子效果
        this.kart.setParticleSystem(this.particleSystem);
        
        // ===== 连接赛道信息采样器 =====
        // 将赛道的赛道信息采样函数注入到卡丁车中，
        // 使卡丁车能够检测是否在赛道上以及距赛道中心线的横向距离，
        // 从而实现边界碰撞检测（减速、反弹、碰撞效果）
                this.kart.setTrackInfoSampler((x, z) => this.track.getTrackInfo(x, z));
        
        // ===== 设置玩家卡丁车起始位置（终点线起跑线） =====
        // 将玩家卡丁车放置在终点线起跑线位置：
        // - 位置：(0, -70) 对应赛道第一个路点（起点/终点线位置）
        // - 朝向：Math.PI / 2 弧度（90度），使卡丁车面向 +X 方向，
        //   即沿着赛道底部直道的行驶方向
        // 这样玩家在游戏开始时就在终点线前，准备起跑。
        // AI 卡丁车在 setupAIKarts() 中会相对于玩家位置放置，
        // 因此它们会自动排列在玩家后方的起跑网格上。
        this.kart.setPositionForTest(0, -70);
        this.kart.setYawForTest(Math.PI / 2);
        
        // ===== 设置碰撞效果回调 =====
        // 设置边界碰撞时的效果回调函数，
        // 当卡丁车发生边界碰撞时，会调用此回调函数
        // 目前仅记录日志，后续可在此添加屏幕震动等效果
        this.kart.setCollisionEffectCallback((position) => {
            // 碰撞效果回调 - 可在此添加屏幕震动等效果
            // position 为碰撞发生时的世界坐标位置
            console.log('[Game] 边界碰撞发生，位置：', position);
        });

        // ===== 第六步：创建输入管理器 =====
        this.inputManager = new InputManager();

        // ===== 第七步：初始化时钟 =====
        this.clock = new THREE.Clock();

        // ===== 第八步：绑定窗口大小变化事件 =====
        window.addEventListener('resize', this.handleResize);

        // ===== 第九步：初始化相机位置 =====
        // 将相机初始位置设置为卡丁车后方，避免初始帧出现相机从原点飞来的动画
        this.initializeCameraPosition();

        // ===== 第十步：创建道具 HUD =====
        // 创建道具 HUD，显示当前持有的道具图标
        this.hud = new HUD();
        
        // ===== 设置小地图赛道路径 =====
        // 将赛道的插值路径点传给 HUD，用于在左下角小地图中绘制赛道形状
        this.hud.setMinimapTrack(
            this.track.getInterpolatedPoints().map(p => ({ x: p.x, z: p.z }))
        );
        
                // ===== 第十一步：创建屏幕特效 =====
        // 创建屏幕特效管理器，用于闪电屏幕变暗和蓝龟壳爆炸屏幕震动
        this.screenEffects = new ScreenEffects();
        
        // ===== 创建装饰物（Phase 11） =====
        // 创建装饰物管理器，包含云朵、树木、草丛、花朵等装饰元素
        // 传入地形高度采样函数和赛道信息采样函数，确保装饰物放置在正确位置
                this.decorations = new Decorations(
            (x, z) => this.track.getHeightAt(x, z),
            (x, z) => {
                const info = this.track.getTrackInfo(x, z);
                return {
                    isOnTrack: info.isOnTrack,
                    distanceFromCenter: info.lateralDistance
                };
            },
            this.track.getInterpolatedPoints().map(p => ({ x: p.x, z: p.z }))
        );
        
        // 将装饰物添加到场景
        this.scene.add(this.decorations.mesh);
        
        // ===== 第十二步：生成道具箱 =====
        this.spawnItemBoxes();
        
                // ===== 第十三步：注册玩家赛车 =====
        // 将玩家卡丁车注册到赛车手数组中
        // 当前仅包含玩家，为 Phase 7 AI 集成预留扩展空间
        this.registerRacer(this.kart);
        
                // ===== 第十四步：设置 AI 卡丁车 =====
        // 创建 3 个 AI 对手（路易吉、碧琪公主、库巴）
        this.setupAIKarts();
        
        // ===== 第十五步：创建比赛状态管理器 =====
        // 创建比赛状态管理器，管理圈数计数、比赛计时、排名跟踪和比赛完成检测
        // 传入赛道和所有赛车（玩家 + AI）
        this.raceManager = new RaceManager(this.track, this.racers);
        
        // 设置圈数完成回调：当赛车手完成一圈时触发
        // 在终点线位置发射粒子效果，提供视觉反馈
                this.raceManager.onLapCompleted = (kart, lap, totalLaps) => {
            // 在终点线位置发射星星粒子，庆祝圈数完成
            const finishLinePos = this.track.getInterpolatedPoints()[0];
            this.particleSystem.emitStars(finishLinePos, 15);
            
            // 如果是玩家完成圈数，显示圈数过渡横幅
            if (kart === this.kart) {
                // 如果是最后一圈（圈数超过总圈数），显示 FINAL LAP! 横幅
                if (lap > totalLaps) {
                    this.hud.showFinalLapBanner();
                } else {
                    // 显示 LAP X/Y 横幅
                    this.hud.showLapBanner(lap, totalLaps);
                }
            }
            
            // 输出日志
            console.log(`[Game] 赛车手完成圈数：${lap}/${totalLaps}`);
        };
        
                        // 设置比赛完成回调：当玩家完成所有圈数时触发
        this.raceManager.onRaceCompleted = (finalTime, playerRank) => {
            // 输出日志
            console.log(`[Game] 比赛完成！最终时间：${finalTime.toFixed(2)} 秒，玩家排名：第 ${playerRank} 名`);
            
            // ===== 切换到结果屏幕状态 =====
            // 将游戏状态从 RACING 切换到 RESULTS
            this.gameState = GameState.RESULTS;
            
            // 暂停比赛计时器（结果屏幕期间不计时）
            this.raceManager.setRunning(false);
            
            // 初始化结果屏幕动画计时器
            this.resultsAnimationTimer = 0;
            
            // 存储每个卡丁车的基准Y位置和排名，用于结果屏幕角色动画
            // 遍历所有赛车，记录它们的当前位置Y作为基准Y
            const rankings = this.raceManager.getRankings();
            for (const ranking of rankings) {
                // 获取卡丁车的当前位置Y作为基准Y
                const baseY = ranking.kart.position.y;
                // 存储卡丁车的基准Y和排名
                this.resultsKartAnimations.set(ranking.kart, {
                    baseY: baseY,
                    rank: ranking.rank,
                });
            }
            
            // 显示结果屏幕（排名列表 + 角色动画）
            this.showResultsScreen();
        };
        
                // ===== 第十六步：初始化游戏状态 =====
        // 设置初始游戏状态为开始屏幕（START）
        this.gameState = GameState.START;
        
        // 暂停比赛计时器（开始屏幕期间不计时）
        this.raceManager.setRunning(false);
        
        // 显示开始屏幕（游戏标题 + 开始提示）
        this.hud.showStartScreen();
        
        // 更新 HUD 初始显示（圈数、时间、排名）
        this.hud.updateLap(1, 3);
        this.hud.updateTime(0);
        this.hud.updateRank(1);
    }

    /**
     * 设置场景灯光
     * 
     * 使用环境光 + 方向光的组合：
     * - 环境光：提供均匀的基础照明，确保场景不会太暗
     * - 方向光：提供定向光照，产生阴影和立体感
     * 
     * 卡通风格的光照特点：
     * - 环境光强度适中，避免过暗
     * - 方向光从上方偏侧照射，产生柔和的阴影
     */
    private setupLights(): void {
        // ===== 环境光 =====
        // 提供均匀的基础照明，确保所有面都能被看到
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
        this.scene.add(ambientLight);

        // ===== 方向光 =====
        // 模拟太阳光，从上方偏侧照射
        const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
        
        // 设置光源位置：从上方偏侧照射
        directionalLight.position.set(10, 20, 10);
        
        // 启用阴影投射
        directionalLight.castShadow = true;
        
        // 配置阴影参数
        directionalLight.shadow.mapSize.width = 1024;
        directionalLight.shadow.mapSize.height = 1024;
        
        // 设置阴影相机范围，确保覆盖游戏区域
        const shadowCameraSize = 50;
        directionalLight.shadow.camera.left = -shadowCameraSize;
        directionalLight.shadow.camera.right = shadowCameraSize;
        directionalLight.shadow.camera.top = shadowCameraSize;
        directionalLight.shadow.camera.bottom = -shadowCameraSize;
        directionalLight.shadow.camera.near = 0.1;
        directionalLight.shadow.camera.far = 100;
        
        this.scene.add(directionalLight);
    }

    /**
     * 初始化相机位置
     * 
     * 将相机初始位置设置为卡丁车后上方，避免初始帧出现相机从原点飞来的动画
     * 这样游戏启动时相机就已经在正确的位置
     */
    private initializeCameraPosition(): void {
        // 获取卡丁车的初始位置
        const kartPosition = this.kart.position;
        
        // 获取卡丁车的前进方向
        const forward = this.kart.getForwardDirection();
        
        // 计算相机位置：卡丁车后方 + 上方
        // 后方 = 前进方向的反方向
        const cameraPosition = new THREE.Vector3(
            kartPosition.x - forward.x * this.cameraHorizontalDistance,
            kartPosition.y + this.cameraHeightOffset,
            kartPosition.z - forward.z * this.cameraHorizontalDistance
        );
        
        // 设置相机位置
        this.camera.position.copy(cameraPosition);
        
        // 初始化相机平滑位置
        this.cameraCurrentPosition.copy(cameraPosition);
        
        // 初始化相机注视点
        const lookAtTarget = new THREE.Vector3(
            kartPosition.x,
            kartPosition.y + this.lookAtHeightOffset,
            kartPosition.z
        );
        
        this.cameraCurrentLookAt.copy(lookAtTarget);
        this.camera.lookAt(lookAtTarget);
    }

    /**
     * 在赛道上生成道具箱
     * 
     * 在赛道上随机位置生成指定数量的道具箱，
     * 每个道具箱都有上下浮动动画。
     * 道具箱被收集后会延迟重新生成。
     */
    private spawnItemBoxes(): void {
        // 获取赛道上的固定整排位置（4排 × 每排5个）
        const rows = this.track.getItemBoxRowPositions();
        
        // 遍历每一排
        for (const row of rows) {
            // 遍历每排中的每个位置
            for (const position of row) {
                // 创建道具箱实体
                const itemBox = new ItemBox(position);
                
                // 将道具箱添加到场景
                this.scene.add(itemBox.mesh);
                
                // 将道具箱添加到数组
                this.itemBoxes.push(itemBox);
            }
        }
        
        // 输出日志
        console.log(`[Game] 已在赛道上生成 ${this.itemBoxes.length} 个道具箱（${rows.length} 排 × 每排 ${rows[0]?.length ?? 0} 个）`);
    }

    /**
     * 处理道具使用
     * 
     * 当玩家按下空格键时调用，使用当前持有的道具：
     * - Mushroom：由 Kart 类处理（激活蘑菇加速）
     * - RedShell：创建红龟壳投射物（追踪最近的前方对手）
     * - GreenShell：创建绿龟壳投射物（直线飞行并反弹墙壁）
     * - BananaPeel：在卡丁车后方放置香蕉皮
     * - Star：由 Kart 类处理（激活星星无敌）
     * - Lightning：缩小所有对手 + 屏幕变暗
     * - BlueShell：创建蓝龟壳投射物（飞向第一名并爆炸）
     */
    private handleItemUse(): void {
        // 调用卡丁车的 useItem 方法使用道具
        // 该方法会清空道具槽并返回使用的道具类型
        const usedItem = this.kart.useItem();
        
        // 如果无道具，直接返回
        if (usedItem === null) {
            return;
        }
        
        // 根据道具类型执行不同的效果
        switch (usedItem) {
            case ItemType.RedShell:
                // 创建红龟壳投射物（追踪最近的前方对手）
                this.spawnRedShell();
                break;
                
            case ItemType.GreenShell:
                // 创建绿龟壳投射物（直线飞行并反弹墙壁）
                this.spawnGreenShell();
                break;
                
            case ItemType.BananaPeel:
                // 放置香蕉皮
                this.placeBananaPeel();
                break;
                
            case ItemType.Lightning:
                // 处理闪电效果（缩小所有对手 + 屏幕变暗）
                this.handleLightning();
                break;
                
                        case ItemType.BlueShell:
                // 创建蓝龟壳投射物（飞向第一名并爆炸）
                this.spawnBlueShell();
                break;
                
            case ItemType.Mushroom:
                // 蘑菇加速：发射彩虹光晕粒子（Phase 11 增强）
                this.particleSystem.emitRainbowGlow(this.kart.position, 10);
                break;
                
            case ItemType.Star:
                // 星星无敌：发射彩虹拖尾粒子（Phase 11 增强）
                this.particleSystem.emitRainbowTrail(this.kart.position, 15);
                break;
        }
        
        // 更新 HUD 显示（道具已使用，显示空状态）
        this.hud.setItem(this.kart.getHeldItem());
    }

        /**
     * 生成绿龟壳投射物
     * 
     * 在指定赛车前方生成一个绿龟壳投射物，
     * 沿赛车的前进方向直线飞行。
     * 
     * @param sourceKart - 发射绿龟壳的赛车（默认为玩家）
     */
    private spawnGreenShell(sourceKart: Kart = this.kart): void {
        // 获取赛车的位置和前进方向
        const kartPosition = sourceKart.position;
        const forward = sourceKart.getForwardDirection();
        
        // 计算投射物的生成位置（赛车前方 1.5 单位）
        const spawnPosition = new THREE.Vector3(
            kartPosition.x + forward.x * 1.5,
            kartPosition.y + 0.5,
            kartPosition.z + forward.z * 1.5
        );
        
        // 创建绿龟壳投射物
        const projectile = new Projectile(spawnPosition, forward, ShellType.GreenShell);
        
        // 记录投射物的发射者
        this.projectileOwners.set(projectile, sourceKart);
        
        // 注入赛道信息采样函数（用于墙壁反弹）
        projectile.setTrackInfoSampler((x, z) => this.track.getTrackInfo(x, z));
        
        // 将投射物添加到场景
        this.scene.add(projectile.mesh);
        
        // 将投射物添加到数组
        this.projectiles.push(projectile);
        
        // 输出日志
        console.log(`[Game] ${sourceKart === this.kart ? '玩家' : 'AI'} 发射绿龟壳！`);
    }

        /**
     * 生成红龟壳投射物
     * 
     * 在指定赛车前方生成一个红龟壳投射物，
     * 追踪最近的前方对手。
     * 
     * 追踪逻辑：
     * 1. 查找最近的前方对手（使用赛道进度判断前后）
     * 2. 如果无前方对手，查找最近的对手（无论前后）
     * 3. 如果无对手，直线飞行
     * 
     * @param sourceKart - 发射红龟壳的赛车（默认为玩家）
     */
    private spawnRedShell(sourceKart: Kart = this.kart): void {
        // 获取赛车的位置和前进方向
        const kartPosition = sourceKart.position;
        const forward = sourceKart.getForwardDirection();
        
        // 计算投射物的生成位置（赛车前方 1.5 单位）
        const spawnPosition = new THREE.Vector3(
            kartPosition.x + forward.x * 1.5,
            kartPosition.y + 0.5,
            kartPosition.z + forward.z * 1.5
        );
        
        // 创建红龟壳投射物
        const projectile = new Projectile(spawnPosition, forward, ShellType.RedShell);
        
        // 记录投射物的发射者
        this.projectileOwners.set(projectile, sourceKart);
        
        // 查找最近的前方对手
        const targetPosition = this.findNearestOpponentAhead(sourceKart);
        
        // 设置追踪目标（如果找到对手）
        if (targetPosition) {
            projectile.setTarget(targetPosition);
        }
        
        // 注入赛道信息采样函数（用于墙壁反弹）
        projectile.setTrackInfoSampler((x, z) => this.track.getTrackInfo(x, z));
        
        // 将投射物添加到场景
        this.scene.add(projectile.mesh);
        
        // 将投射物添加到数组
        this.projectiles.push(projectile);
        
        // 输出日志
        console.log(`[Game] ${sourceKart === this.kart ? '玩家' : 'AI'} 发射红龟壳！目标：`, targetPosition ? '已锁定' : '无目标');
    }

        /**
     * 生成蓝龟壳投射物
     * 
     * 在指定赛车前方生成一个蓝龟壳投射物，
     * 飞向第一名并爆炸。
     * 
     * 飞行逻辑：
     * 1. 查找第一名赛车（使用赛道进度判断）
     * 2. 蓝龟壳飞向第一名位置
     * 3. 到达后爆炸：粒子效果 + 屏幕震动 + 第一名旋转减速
     * 
     * @param sourceKart - 发射蓝龟壳的赛车（默认为玩家）
     */
    private spawnBlueShell(sourceKart: Kart = this.kart): void {
        // 获取赛车的位置和前进方向
        const kartPosition = sourceKart.position;
        const forward = sourceKart.getForwardDirection();
        
        // 计算投射物的生成位置（赛车前方 1.5 单位）
        const spawnPosition = new THREE.Vector3(
            kartPosition.x + forward.x * 1.5,
            kartPosition.y + 0.5,
            kartPosition.z + forward.z * 1.5
        );
        
        // 创建蓝龟壳投射物
        const projectile = new Projectile(spawnPosition, forward, ShellType.BlueShell);
        
        // 记录投射物的发射者
        this.projectileOwners.set(projectile, sourceKart);
        
        // 查找第一名赛车（排除发射者自己）
        const firstPlaceRacer = this.findFirstPlaceRacer(sourceKart);
        
        // 如果找到第一名，设置追踪目标
        if (firstPlaceRacer) {
            projectile.setTarget(firstPlaceRacer.position);
        }
        
        // 设置爆炸回调函数
        // 当蓝龟壳到达目标位置时触发：
        // 1. 发射爆炸粒子效果
        // 2. 触发屏幕震动
        // 3. 第一名赛车旋转并减速
                projectile.setExplosionCallback((explosionPosition) => {
            // 触发增强的爆炸效果（Phase 11）
            this.triggerBlueShellExplosion(explosionPosition);
            
            // 如果找到了第一名赛车，使其旋转并减速
            if (firstPlaceRacer) {
                // 检查第一名赛车是否可以被道具击中（无敌状态免疫）
                if (firstPlaceRacer.canBeHitByItems()) {
                    // 第一名赛车旋转
                    firstPlaceRacer.startSpin();
                    
                    // 输出日志
                    console.log('[Game] 蓝龟壳爆炸！第一名被击中！');
                }
            }
        });
        
        // 注入赛道信息采样函数（蓝龟壳不反弹，但保持接口一致性）
        projectile.setTrackInfoSampler((x, z) => this.track.getTrackInfo(x, z));
        
        // 将投射物添加到场景
        this.scene.add(projectile.mesh);
        
        // 将投射物添加到数组
        this.projectiles.push(projectile);
        
        // 输出日志
        console.log(`[Game] ${sourceKart === this.kart ? '玩家' : 'AI'} 发射蓝龟壳！目标：`, firstPlaceRacer ? '第一名' : '无目标');
    }

        /**
     * 查找最近的前方对手
     * 
     * 使用赛道进度（progress 0-1）判断对手是否在指定赛车前方：
     * 1. 遍历所有赛车（排除指定赛车）
     * 2. 计算每个赛车的赛道进度
     * 3. 如果对手进度 > 指定赛车进度，则对手在指定赛车前方
     * 4. 在前进的对手中，选择距离最近的一个
     * 5. 如果无前方对手，选择距离最近的对手（无论前后）
     * 6. 如果无对手，返回 null
     * 
     * @param sourceKart - 发起查询的赛车（默认为玩家）
     * @returns {THREE.Vector3 | null} 最近的前方对手位置，或 null 表示无对手
     */
    private findNearestOpponentAhead(sourceKart: Kart = this.kart): THREE.Vector3 | null {
        // 获取指定赛车位置和赛道进度
        const sourcePos = sourceKart.position;
        const sourceProgress = this.track.getTrackPosition(sourcePos.x, sourcePos.z).progress;
        
        // 初始化结果
        let nearestAhead: Kart | null = null;
        let nearestAheadDistance = Infinity;
        let nearestAny: Kart | null = null;
        let nearestAnyDistance = Infinity;
        
        // 遍历所有赛车（排除指定赛车）
        for (const racer of this.racers) {
            // 跳过指定赛车自己
            if (racer === sourceKart) {
                continue;
            }
            
            // 获取对手位置和赛道进度
            const opponentPos = racer.position;
            const opponentProgress = this.track.getTrackPosition(opponentPos.x, opponentPos.z).progress;
            
            // 计算与指定赛车的距离
            const dx = opponentPos.x - sourcePos.x;
            const dz = opponentPos.z - sourcePos.z;
            const distance = Math.sqrt(dx * dx + dz * dz);
            
            // 记录最近的对手（无论前后）
            if (distance < nearestAnyDistance) {
                nearestAnyDistance = distance;
                nearestAny = racer;
            }
            
            // 判断对手是否在指定赛车前方
            // 使用赛道进度比较：对手进度 > 指定赛车进度 表示在指定赛车前方
            // 注意：需要考虑赛道闭环的情况（进度从 0.9 跳到 0.1）
            // 简单的进度比较在大多数情况下有效，因为赛道是闭环的
            const isAhead = opponentProgress > sourceProgress;
            
            // 如果对手在指定赛车前方且距离更近，更新最近的前方对手
            if (isAhead && distance < nearestAheadDistance) {
                nearestAheadDistance = distance;
                nearestAhead = racer;
            }
        }
        
        // 优先返回最近的前方对手
        if (nearestAhead) {
            return nearestAhead.position;
        }
        
        // 如果无前方对手，返回最近的对手（无论前后）
        if (nearestAny) {
            return nearestAny.position;
        }
        
        // 无对手，返回 null
        return null;
    }

        /**
     * 查找第一名赛车
     * 
     * 使用赛道进度（progress 0-1）判断排名：
     * 1. 遍历所有赛车（排除指定赛车）
     * 2. 计算每个赛车的赛道进度
     * 3. 进度最高的赛车为第一名
     * 
     * @param excludeKart - 要排除的赛车（默认为 null，不排除任何赛车）
     * @returns {Kart | null} 第一名赛车，或 null 表示无赛车
     */
    private findFirstPlaceRacer(excludeKart: Kart | null = null): Kart | null {
        // 初始化结果
        let firstPlace: Kart | null = null;
        let highestProgress = -1;
        
        // 遍历所有赛车
        for (const racer of this.racers) {
            // 跳过要排除的赛车
            if (racer === excludeKart) {
                continue;
            }
            
            // 获取赛车位置和赛道进度
            const racerPos = racer.position;
            const progress = this.track.getTrackPosition(racerPos.x, racerPos.z).progress;
            
            // 如果进度更高，更新第一名
            if (progress > highestProgress) {
                highestProgress = progress;
                firstPlace = racer;
            }
        }
        
        // 返回第一名赛车
        return firstPlace;
    }

        /**
     * 处理闪电效果
     * 
     * 闪电道具效果：
     * 1. 缩小所有对手（除发起者外）
     * 2. 屏幕变暗（闪电打击的视觉冲击）
     * 
     * 实现方式：
     * - 遍历所有赛车（排除发起者），调用 applyShrink()
     * - 触发屏幕变暗效果（screenEffects.triggerDarken()）
     * 
     * @param sourceKart - 发起闪电的赛车（默认为玩家）
     */
    private handleLightning(sourceKart: Kart = this.kart): void {
        // 遍历所有赛车（排除发起者）
        for (const racer of this.racers) {
            // 跳过发起者自己
            if (racer === sourceKart) {
                continue;
            }
            
            // 缩小对手
            racer.applyShrink();
        }
        
                // 触发屏幕变暗效果（闪电打击的视觉冲击）
        this.screenEffects.triggerDarken();
        
        // 发射闪电闪光粒子（Phase 11 增强）
        // 在玩家位置发射明亮的白色/黄色爆发粒子，模拟闪电打击的瞬间
        this.particleSystem.emitLightningFlash(sourceKart.position, 30);
        
        // 输出日志
        console.log('[Game] 闪电！所有对手被缩小！');
    }

        /**
     * 放置香蕉皮
     * 
     * 在指定赛车后方放置一个香蕉皮，
     * 香蕉皮会停留在地面上，被其他赛车碰到时触发旋转效果。
     * 
     * @param sourceKart - 放置香蕉皮的赛车（默认为玩家）
     */
    private placeBananaPeel(sourceKart: Kart = this.kart): void {
        // 获取赛车的位置和前进方向
        const kartPosition = sourceKart.position;
        const forward = sourceKart.getForwardDirection();
        
        // 计算香蕉皮的放置位置（赛车后方 1.5 单位）
        const peelPosition = new THREE.Vector3(
            kartPosition.x - forward.x * 1.5,
            kartPosition.y + 0.1,
            kartPosition.z - forward.z * 1.5
        );
        
        // 创建香蕉皮网格（使用黄色扁球体模拟）
        const peelGeometry = new THREE.SphereGeometry(0.4, 12, 8);
        const peelMaterial = new THREE.MeshStandardMaterial({
            color: 0xFFDD00,        // 明亮的黄色
            roughness: 0.6,         // 较高的粗糙度
            metalness: 0.0,         // 无金属感
            emissive: 0xFFDD00,     // 自发光颜色
            emissiveIntensity: 0.2, // 微弱的自发光强度
        });
        
        // 创建香蕉皮网格并压扁
        const peelMesh = new THREE.Mesh(peelGeometry, peelMaterial);
        peelMesh.scale.set(1, 0.4, 1);  // 压扁成扁平的形状
        peelMesh.position.copy(peelPosition);
        
        // 将香蕉皮添加到场景
        this.scene.add(peelMesh);
        
        // 将香蕉皮添加到数组
        this.bananaPeels.push(peelMesh);
        this.bananaPeelPositions.push(peelPosition.clone());
        this.bananaPeelTimers.push(this.bananaPeelLifetime);
    }

    /**
     * 更新所有道具箱
     * 
     * 更新每个道具箱的浮动动画和重新生成计时器，
     * 并检测卡丁车与道具箱的碰撞。
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateItemBoxes(deltaTime: number): void {
        // 遍历所有道具箱
        for (const itemBox of this.itemBoxes) {
            // 更新道具箱状态（浮动动画、重新生成计时器）
            itemBox.update(deltaTime);
            
            // 如果道具箱可被收集，检测碰撞
            if (itemBox.isActive) {
                this.checkItemBoxCollision(itemBox);
            }
        }
    }

        /**
     * 检测赛车与道具箱的碰撞
     * 
     * 使用圆形碰撞检测：
     * 如果赛车的碰撞半径与道具箱的碰撞半径之和大于两者距离，
     * 则发生碰撞，收集道具箱。
     * 
     * 遍历所有赛车（包括玩家和 AI），
     * 为每个赛车处理道具箱收集和道具轮盘。
     * 
     * @param itemBox - 要检测碰撞的道具箱
     */
    private checkItemBoxCollision(itemBox: ItemBox): void {
        // 遍历所有赛车
        for (const racer of this.racers) {
            // 获取赛车位置和道具箱位置
            const racerPos = racer.position;
            const boxPos = itemBox.position;
            
            // 计算两者之间的距离（XZ 平面）
            const dx = racerPos.x - boxPos.x;
            const dz = racerPos.z - boxPos.z;
            const distance = Math.sqrt(dx * dx + dz * dz);
            
            // 获取碰撞半径之和
            const collisionDistance = racer.collisionRadiusValue + itemBox.collisionRadius;
            
            // 如果距离小于碰撞半径之和，发生碰撞
            if (distance < collisionDistance) {
                // 收集道具箱
                itemBox.collect();
                
                // 开始道具轮盘
                racer.startItemRoll();
                
                // 如果是玩家，处理 HUD 轮盘显示
                if (racer === this.kart) {
                    // 重置轮盘循环索引和计时器
                    this.itemRollCycleIndex = 0;
                    this.itemRollCycleTimer = 0;
                    
                    // 立即显示第一个轮盘道具
                    const allItems = getAllItemTypes();
                    if (allItems.length > 0) {
                        this.hud.setRollingItem(allItems[0]);
                    }
                }
                
                // 输出日志
                console.log('[Game] 赛车收集到道具箱，开始道具轮盘...');
                
                // 碰撞已处理，跳出循环
                break;
            }
        }
    }

    /**
     * 更新道具轮盘
     * 
     * 每帧调用，处理道具轮盘逻辑：
     * 1. 轮盘期间 HUD 循环显示所有道具类型
     * 2. 轮盘持续3秒后随机确认一个道具
     * 3. 确认后 HUD 显示最终道具并触发脉冲动画
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateItemRoll(deltaTime: number): void {
        // 如果卡丁车不在轮盘状态，直接返回
        if (!this.kart.isItemRollingActive) {
            return;
        }
        
        // 更新轮盘计时器
        this.itemRollCycleTimer += deltaTime;
        
        // 获取所有道具类型数组
        const allItems = getAllItemTypes();
        
        // 防御性检查：如果没有道具类型，直接结束轮盘
        if (allItems.length === 0) {
            this.kart.updateItemRoll(deltaTime);
            return;
        }
        
        // 如果达到切换间隔，切换到下一个道具显示
        if (this.itemRollCycleTimer >= this.itemRollCycleInterval) {
            // 重置循环计时器
            this.itemRollCycleTimer = 0;
            
            // 切换到下一个道具索引
            this.itemRollCycleIndex = (this.itemRollCycleIndex + 1) % allItems.length;
            
            // 更新 HUD 显示当前轮盘道具（不触发脉冲动画）
            this.hud.setRollingItem(allItems[this.itemRollCycleIndex]);
        }
        
        // 更新轮盘计时器，检查是否结束
        const rollEnded = this.kart.updateItemRoll(deltaTime);
        
        // 如果轮盘结束，随机确认一个道具
        if (rollEnded) {
            // 随机生成一个道具
            const finalItem = getRandomItem();
            
            // 确认道具轮盘结果
            this.kart.confirmItemRoll(finalItem);
            
            // 更新 HUD 显示最终道具（触发脉冲动画）
            this.hud.setItem(finalItem);
            
            // 输出日志
            console.log(`[Game] 道具轮盘结束，确认道具：${finalItem}`);
        }
    }

    /**
     * 更新所有投射物
     * 
     * 更新每个龟壳投射物的位置和生命周期，
     * 检测投射物与所有赛车的碰撞，
     * 移除已停用的投射物。
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateProjectiles(deltaTime: number): void {
        // 从后往前遍历，方便移除
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const projectile = this.projectiles[i];
            
            // 更新投射物状态（移动、追踪、飞行、生命周期）
            projectile.update(deltaTime);
            
                        // 如果投射物已停用，移除
            if (!projectile.isActive) {
                // 从场景中移除
                this.scene.remove(projectile.mesh);
                
                // 清理资源
                projectile.dispose();
                
                // 从发射者映射中移除
                this.projectileOwners.delete(projectile);
                
                // 从数组中移除
                this.projectiles.splice(i, 1);
                continue;
            }
            
            // 检测投射物与所有赛车的碰撞
            this.checkProjectileCollision(projectile);
        }
    }

        /**
     * 检测投射物与赛车的碰撞
     * 
     * 使用圆形碰撞检测：
     * 如果投射物的碰撞半径与赛车的碰撞半径之和大于两者距离，
     * 则发生碰撞。
     * 
     * 遍历所有赛车（包括玩家和 AI），
     * 跳过发射投射物的赛车本身。
     * 
     * 碰撞效果根据投射物类型不同：
     * - 绿龟壳：目标旋转，投射物消失
     * - 红龟壳：目标旋转，投射物消失
     * - 蓝龟壳：目标旋转 + 减速，投射物爆炸（粒子 + 屏幕震动）
     * 
     * @param projectile - 要检测碰撞的投射物
     */
    private checkProjectileCollision(projectile: Projectile): void {
        // 获取投射物位置
        const projectilePos = projectile.position;
        
        // 获取投射物的发射者
        const owner = this.projectileOwners.get(projectile);
        
        // 遍历所有赛车
        for (const racer of this.racers) {
            // 跳过发射者本身
            if (racer === owner) {
                continue;
            }
            
            // 获取赛车位置
            const racerPos = racer.position;
            
            // 计算两者之间的距离（XZ 平面）
            const dx = projectilePos.x - racerPos.x;
            const dz = projectilePos.z - racerPos.z;
            const distance = Math.sqrt(dx * dx + dz * dz);
            
            // 获取碰撞半径之和
            const collisionDistance = projectile.collisionRadius + racer.collisionRadiusValue;
            
            // 如果距离小于碰撞半径之和，发生碰撞
            if (distance < collisionDistance) {
                // 检查赛车是否可以被道具击中（无敌状态免疫）
                if (!racer.canBeHitByItems()) {
                    continue;
                }
                
                // 根据投射物类型处理碰撞效果
                switch (projectile.shellTypeValue) {
                                        case ShellType.GreenShell:
                        // 绿龟壳：目标旋转，投射物消失
                        racer.startSpin();
                        projectile.deactivate();
                        
                        // 发射碰撞闪光粒子（Phase 11 增强）
                        this.particleSystem.emitFlash(projectilePos, 5);
                        
                        console.log('[Game] 绿龟壳击中赛车！');
                        break;
                        
                    case ShellType.RedShell:
                        // 红龟壳：目标旋转，投射物消失
                        racer.startSpin();
                        projectile.deactivate();
                        
                        // 发射碰撞闪光粒子（Phase 11 增强）
                        this.particleSystem.emitFlash(projectilePos, 5);
                        
                        console.log('[Game] 红龟壳击中赛车！');
                        break;
                        
                    case ShellType.BlueShell:
                        // 蓝龟壳：目标旋转 + 减速，投射物爆炸
                        racer.startSpin();
                        
                        // 触发爆炸效果（粒子 + 屏幕震动）
                        this.triggerBlueShellExplosion(projectilePos);
                        
                        // 发射碰撞闪光粒子（Phase 11 增强）
                        this.particleSystem.emitFlash(projectilePos, 5);
                        
                        // 停用投射物
                        projectile.deactivate();
                        console.log('[Game] 蓝龟壳击中赛车并爆炸！');
                        break;
                }
                
                // 碰撞已处理，跳出循环
                break;
            }
        }
    }

    /**
     * 触发蓝龟壳爆炸效果
     * 
     * 蓝龟壳爆炸时的视觉效果：
     * 1. 发射爆炸粒子（星星 + 烟雾）
     * 2. 触发屏幕震动
     * 
     * @param position - 爆炸位置（世界坐标）
     */
        private triggerBlueShellExplosion(position: THREE.Vector3): void {
        // 发射大型爆炸粒子（Phase 11 增强）
        // 组合火焰、烟雾和闪光粒子，产生更戏剧性的爆炸效果
        this.particleSystem.emitExplosion(position, 30);
        
        // 发射额外的星星粒子，增加爆炸的视觉冲击力
        this.particleSystem.emitStars(position, 20);
        
        // 触发屏幕震动（强度 2.0，持续 0.6 秒）- Phase 11 增强：更强的震动
        this.screenEffects.triggerShake(2.0, 0.6);
    }

    /**
     * 更新所有香蕉皮
     * 
     * 更新每个香蕉皮的生命周期，
     * 检测卡丁车与香蕉皮的碰撞，
     * 移除生命周期结束的香蕉皮。
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateBananaPeels(deltaTime: number): void {
        // 从后往前遍历，方便移除
        for (let i = this.bananaPeels.length - 1; i >= 0; i--) {
            // 减少香蕉皮生命周期
            this.bananaPeelTimers[i] -= deltaTime;
            
            // 如果生命周期结束，移除香蕉皮
            if (this.bananaPeelTimers[i] <= 0) {
                // 从场景中移除
                this.scene.remove(this.bananaPeels[i]);
                
                // 清理几何体和材质
                this.bananaPeels[i].geometry.dispose();
                (this.bananaPeels[i].material as THREE.Material).dispose();
                
                // 从数组中移除
                this.bananaPeels.splice(i, 1);
                this.bananaPeelPositions.splice(i, 1);
                this.bananaPeelTimers.splice(i, 1);
                continue;
            }
            
            // 检测卡丁车与香蕉皮的碰撞
            this.checkBananaPeelCollision(i);
        }
    }

        /**
     * 检测赛车与香蕉皮的碰撞
     * 
     * 使用圆形碰撞检测：
     * 如果赛车的碰撞半径与香蕉皮的碰撞半径之和大于两者距离，
     * 则发生碰撞，赛车开始旋转。
     * 
     * 遍历所有赛车（包括玩家和 AI），
     * 为每个赛车处理香蕉皮碰撞。
     * 
     * @param index - 香蕉皮在数组中的索引
     */
    private checkBananaPeelCollision(index: number): void {
        // 获取香蕉皮位置
        const peelPos = this.bananaPeelPositions[index];
        
        // 遍历所有赛车
        for (const racer of this.racers) {
            // 获取赛车位置
            const racerPos = racer.position;
            
            // 计算两者之间的距离（XZ 平面）
            const dx = racerPos.x - peelPos.x;
            const dz = racerPos.z - peelPos.z;
            const distance = Math.sqrt(dx * dx + dz * dz);
            
            // 获取碰撞半径之和
            const collisionDistance = racer.collisionRadiusValue + BANANA_RADIUS;
            
            // 如果距离小于碰撞半径之和，发生碰撞
            if (distance < collisionDistance) {
                // 检查赛车是否可以被道具击中（无敌状态免疫）
                if (!racer.canBeHitByItems()) {
                    continue;
                }
                
                                // 赛车开始旋转
                racer.startSpin();
                
                // 发射碰撞闪光粒子（Phase 11 增强）
                this.particleSystem.emitFlash(peelPos, 5);
                
                // 移除香蕉皮
                this.scene.remove(this.bananaPeels[index]);
                this.bananaPeels[index].geometry.dispose();
                (this.bananaPeels[index].material as THREE.Material).dispose();
                
                // 从数组中移除
                this.bananaPeels.splice(index, 1);
                this.bananaPeelPositions.splice(index, 1);
                this.bananaPeelTimers.splice(index, 1);
                
                // 输出日志
                console.log('[Game] 赛车踩到香蕉皮，开始旋转！');
                
                // 碰撞已处理，跳出循环
                break;
            }
        }
    }

    /**
     * 注册赛车
     * 
     * 将赛车添加到赛车手数组中。
     * 当前仅包含玩家，为 Phase 7 AI 集成预留扩展空间。
     * 
     * @param kart - 要注册的赛车
     */
    public registerRacer(kart: Kart): void {
        // 将赛车添加到数组
        this.racers.push(kart);
    }

        /**
     * 获取所有赛车
     * 
     * 返回赛车手数组。
     * 用于投射物碰撞检测、红龟壳追踪、蓝龟壳目标选择等。
     * 
     * @returns {Kart[]} 所有赛车的数组
     */
    public getRacers(): Kart[] {
        return this.racers;
    }

    /**
     * 获取所有 AI 卡丁车
     * 
     * @returns {AIKart[]} AI 卡丁车数组
     */
    public getAIKarts(): AIKart[] {
        return this.aiKarts;
    }

    /**
     * 设置 AI 卡丁车
     * 
     * 创建 3 个 AI 对手并配置：
     * - 路易吉：绿色卡丁车，谨慎但稳定
     * - 碧琪公主：粉色卡丁车，平衡型
     * - 库巴：橙色卡丁车，攻击性强
     * 
     * 每个 AI 卡丁车都：
     * 1. 添加到场景
     * 2. 注入地形、表面、赛道信息采样器
     * 3. 设置粒子系统
     * 4. 注册到赛车手数组
     * 5. 放置在玩家后方的起始网格
     */
    private setupAIKarts(): void {
        // 定义 AI 角色配置
        const aiConfigs: { name: string; color: number; accent: number; personality: AIPersonality }[] = [
            {
                name: '路易吉',
                color: 0x44CC44,
                accent: 0x228B22,
                personality: {
                    speedMultiplier: 1.3,
                    accelerationMultiplier: 0.9,
                    corneringSlowdown: 0.8,
                    itemAggressiveness: 0.5,
                    humorFrequency: 0.3,
                },
            },
            {
                name: '碧琪公主',
                color: 0xFF88CC,
                accent: 0xFF66AA,
                personality: {
                    speedMultiplier: 1.3,
                    accelerationMultiplier: 0.95,
                    corneringSlowdown: 0.9,
                    itemAggressiveness: 0.6,
                    humorFrequency: 0.4,
                },
            },
            {
                name: '库巴',
                color: 0xFF8800,
                accent: 0xCC6600,
                personality: {
                    speedMultiplier: 1.3,
                    accelerationMultiplier: 0.85,
                    corneringSlowdown: 0.7,
                    itemAggressiveness: 0.9,
                    humorFrequency: 0.5,
                },
            },
        ];
        
        // 获取玩家位置和前进方向
        const playerPos = this.kart.position;
        const playerForward = this.kart.getForwardDirection();
        
        // 起始网格偏移配置（相对于玩家）
        const gridOffsets = [
            { x: -1.5, z: -3 },  // 路易吉：3 单位后，1.5 单位左
            { x: 1.5, z: -3 },   // 碧琪公主：3 单位后，1.5 单位右
            { x: 0, z: -5 },     // 库巴：5 单位后，0 单位偏移
        ];
        
        // 遍历配置创建 AI 卡丁车
        for (let i = 0; i < aiConfigs.length; i++) {
            const config = aiConfigs[i];
            const offset = gridOffsets[i];
            
            // 创建 AI 卡丁车
            const aiKart = new AIKart(
                config.name,
                config.color,
                config.accent,
                config.personality
            );
            
            // 添加到场景
            this.scene.add(aiKart.mesh);
            
            // 记录 AI 卡丁车颜色（用于小地图标记）
            this.aiKartColors.push(config.color);
            
            // 注入地形高度采样器
            aiKart.setHeightSampler((x, z) => this.track.getHeightAt(x, z));
            
            // 注入地形法线采样器
            aiKart.setNormalSampler((x, z) => this.track.getNormalAt(x, z));
            
            // 注入表面类型采样器
            aiKart.setSurfaceSampler((x, z) => this.track.getSurfaceAt(x, z));
            
            // 注入赛道信息采样器
            aiKart.setTrackInfoSampler((x, z) => this.track.getTrackInfo(x, z));
            
                        // 设置粒子系统
            aiKart.setParticleSystem(this.particleSystem);
            
            // 应用 AI 难度平衡性能倍率
            // 将个性配置中的速度倍率和加速度倍率应用到卡丁车物理
            // AI 卡丁车的最高速为玩家最高速的 1.3 倍（速度倍率 1.3），
            // 使其对玩家构成更明显的挑战
            aiKart.setPerformanceMultipliers(
                config.personality.speedMultiplier,
                config.personality.accelerationMultiplier
            );
            
            // 注册赛车
            this.registerRacer(aiKart);
            
            // 添加到 AI 数组
            this.aiKarts.push(aiKart);
            
            // 计算起始位置（玩家位置 + 偏移）
            // 使用玩家前进方向计算偏移方向
            const spawnX = playerPos.x + playerForward.x * offset.z - playerForward.z * offset.x;
            const spawnZ = playerPos.z + playerForward.z * offset.z + playerForward.x * offset.x;
            
                        // 设置位置
            aiKart.setPositionForTest(spawnX, spawnZ);
            
            // 设置朝向：与玩家卡丁车保持一致（面向 +X 方向，沿赛道底部直道行驶）
            // 确保 AI 卡丁车在起跑线上面向正确的行驶方向
            aiKart.setYawForTest(Math.PI / 2);
            
            // 输出日志
            console.log(`[Game] AI 卡丁车「${config.name}」已创建并放置在起始网格`);
        }
    }

    /**
     * 更新所有 AI 卡丁车
     * 
     * 每帧调用，更新每个 AI 卡丁车的状态：
     * 1. 调用 AI 卡丁车的 updateAI 方法（路径跟随、道具使用、躲避等）
     * 2. 检查 AI 是否使用了道具，如果使用了则处理道具效果
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateAIKarts(deltaTime: number): void {
        // 遍历所有 AI 卡丁车
        for (const aiKart of this.aiKarts) {
            // 调用 AI 卡丁车的更新方法
            aiKart.updateAI(deltaTime, this.track, this.racers, this.projectiles);
            
            // 检查 AI 是否使用了道具
            this.handleAIItemUse(aiKart);
        }
    }

    /**
     * 处理 AI 卡丁车的道具使用
     * 
     * 当 AI 卡丁车使用道具时，根据道具类型执行相应的效果：
     * - RedShell：创建红龟壳投射物
     * - GreenShell：创建绿龟壳投射物
     * - BlueShell：创建蓝龟壳投射物
     * - BananaPeel：放置香蕉皮
     * - Lightning：缩小所有对手
     * - Mushroom/Star：由 Kart 类处理，无需额外操作
     * 
     * @param aiKart - 使用道具的 AI 卡丁车
     */
    private handleAIItemUse(aiKart: AIKart): void {
        // 获取 AI 最近使用的道具
        const usedItem = aiKart.getLastUsedItem();
        
        // 如果未使用道具，直接返回
        if (usedItem === null) {
            return;
        }
        
        // 清除最近使用的道具记录
        aiKart.clearLastUsedItem();
        
        // 根据道具类型执行不同的效果
        switch (usedItem) {
            case ItemType.RedShell:
                // 创建红龟壳投射物（追踪最近的前方对手）
                this.spawnRedShell(aiKart);
                break;
                
            case ItemType.GreenShell:
                // 创建绿龟壳投射物（直线飞行并反弹墙壁）
                this.spawnGreenShell(aiKart);
                break;
                
            case ItemType.BananaPeel:
                // 放置香蕉皮
                this.placeBananaPeel(aiKart);
                break;
                
            case ItemType.Lightning:
                // 处理闪电效果（缩小所有对手 + 屏幕变暗）
                this.handleLightning(aiKart);
                break;
                
            case ItemType.BlueShell:
                // 创建蓝龟壳投射物（飞向第一名并爆炸）
                this.spawnBlueShell(aiKart);
                break;
                
            case ItemType.Mushroom:
            case ItemType.Star:
                // 蘑菇加速和星星无敌由 Kart 类处理
                // 这里不需要额外处理
                break;
        }
        
        // 输出日志
        console.log(`[Game] AI「${aiKart.getAIName()}」使用了道具：${usedItem}`);
    }

    /**
     * 处理车辆之间的碰撞
     * 
     * 对玩家和所有 AI 卡丁车进行两两碰撞检测与响应：
     * 1. 检测：使用圆形碰撞体（collisionRadiusValue）判断是否重叠
     * 2. 位置分离：将相撞的两辆车沿法线方向各推开一半重叠量，
     *    防止车辆互相穿模
     * 3. 速度传递：计算两车沿碰撞法线的相对靠近速度，
     *    将被撞击车辆的动量沿其前进方向传递（后方车辆减速、
     *    前方车辆被顶出），并轻微减速整体冲击
     * 
     * 碰撞响应公式（A 到 B 的法线 n，restitution 为恢复系数）：
     * - 靠近速度：approachSpeed = (vA - vB) · n，>0 表示正在靠近
     * - 冲击量：impulse = approachSpeed × restitution
     * - A 速度变化：-(n · forwardA) × impulse
     * - B 速度变化：+(n · forwardB) × impulse
     */
    private handleKartCollisions(): void {
        // 收集所有卡丁车（玩家 + AI）
        const karts: Kart[] = [this.kart, ...this.aiKarts];
        
        // 两两检测碰撞
        for (let i = 0; i < karts.length; i++) {
            for (let j = i + 1; j < karts.length; j++) {
                const kartA = karts[i];
                const kartB = karts[j];
                
                // 获取两车位置
                const posA = kartA.position;
                const posB = kartB.position;
                
                // 计算两车之间的方向向量和距离
                const dx = posB.x - posA.x;
                const dz = posB.z - posA.z;
                const distSq = dx * dx + dz * dz;
                
                // 碰撞最小距离（两车碰撞半径之和）
                const minDist = kartA.collisionRadiusValue + kartB.collisionRadiusValue;
                
                // 如果未重叠，跳过该对
                if (distSq >= minDist * minDist) {
                    continue;
                }
                
                const dist = Math.sqrt(distSq);
                
                // 碰撞法线（从 A 指向 B），归一化
                // 当两车完全重叠（dist≈0）时，默认指向 +X 方向
                const nx = dist > 0.001 ? dx / dist : 1;
                const nz = dist > 0.001 ? dz / dist : 0;
                
                // 重叠量
                const overlap = minDist - dist;
                
                // ===== 位置分离 =====
                // 各推开一半重叠量，并加少量余量防止下一帧重新重叠
                const push = overlap / 2 + 0.02;
                kartA.nudgePosition(-nx * push, -nz * push);
                kartB.nudgePosition(nx * push, nz * push);
                
                // ===== 速度传递 =====
                // 计算两车的速度向量（沿各自前进方向）
                const forwardA = kartA.getForwardDirection();
                const forwardB = kartB.getForwardDirection();
                const vxA = forwardA.x * kartA.speed;
                const vzA = forwardA.z * kartA.speed;
                const vxB = forwardB.x * kartB.speed;
                const vzB = forwardB.z * kartB.speed;
                
                // 相对速度沿法线方向的分量（>0 表示正在靠近）
                const approachSpeed = (vxA - vxB) * nx + (vzA - vzB) * nz;
                
                // 只有正在靠近时才施加冲击，避免已经分离的车辆被反复推开
                if (approachSpeed > 0) {
                    // 恢复系数：0.5 表示保留 50% 的冲击（部分弹性碰撞）
                    const restitution = 0.5;
                    const impulse = approachSpeed * restitution;
                    
                    // A 沿其前进方向减速（若 A 正面撞向 B，则被减速）
                    kartA.adjustSpeed(-(forwardA.x * nx + forwardA.z * nz) * impulse);
                    // B 沿其前进方向加速（若 B 在 A 前方，则被顶出）
                    kartB.adjustSpeed((forwardB.x * nx + forwardB.z * nz) * impulse);
                    
                    // 在碰撞点发射闪光粒子，提供碰撞视觉反馈
                    const impactX = (posA.x + posB.x) / 2;
                    const impactZ = (posA.z + posB.z) / 2;
                    const impactY = (posA.y + posB.y) / 2;
                    this.particleSystem.emitImpactStars(
                        new THREE.Vector3(impactX, impactY, impactZ),
                        Math.min(6, 2 + Math.round(Math.abs(approachSpeed) * 0.5))
                    );
                }
            }
        }
    }

    /**
     * 更新小地图显示
     * 
     * 在每一帧收集所有卡丁车的位置、朝向和颜色数据，
     * 传递给 HUD 在左下角小地图上实时绘制。
     */
    private updateMinimapDisplay(): void {
        // 玩家卡丁车数据
        const kartData: { x: number; z: number; yaw: number; color: number; isPlayer: boolean }[] = [
            {
                x: this.kart.position.x,
                z: this.kart.position.z,
                yaw: this.kart.rotationY,
                color: this.playerKartColor,
                isPlayer: true,
            },
        ];
        
        // AI 卡丁车数据
        for (let i = 0; i < this.aiKarts.length; i++) {
            const aiKart = this.aiKarts[i];
            kartData.push({
                x: aiKart.position.x,
                z: aiKart.position.z,
                yaw: aiKart.rotationY,
                color: this.aiKartColors[i] ?? 0xffffff,
                isPlayer: false,
            });
        }
        
        // 传递给 HUD 绘制
        this.hud.updateMinimap(kartData);
    }

    /**
     * 开始游戏主循环
     * 
     * 启动 requestAnimationFrame 循环，开始渲染游戏
     * 使用 isRunning 标志防止重复启动
     */
    public start(): void {
        // 如果已经在运行，直接返回
        if (this.isRunning) {
            return;
        }
        
        // 设置运行标志
        this.isRunning = true;
        
        // 重置时钟，确保第一个 deltaTime 是合理的
        this.clock.start();
        
        // 启动游戏循环
        this.animate();
    }

    /**
     * 游戏主循环
     * 
     * 每一帧执行：
     * 1. 计算 deltaTime（帧间隔时间）
     * 2. 更新卡丁车状态（处理输入、移动）
     * 3. 更新相机位置（平滑跟随卡丁车）
     * 4. 渲染场景
     * 
     * 使用 requestAnimationFrame 实现流畅的动画循环
     */
    private animate = (): void => {
        // 如果游戏不在运行状态，停止循环
        if (!this.isRunning) {
            return;
        }

        // 请求下一帧动画
        this.animationFrameId = requestAnimationFrame(this.animate);

        // ===== 第一步：计算 deltaTime =====
        // 使用 Three.js 的 Clock 获取帧间隔时间
        // 限制最大 deltaTime 为 0.1 秒，防止标签页切换后出现"时间跳跃"
        const deltaTime = Math.min(this.clock.getDelta(), 0.1);

                // ===== 第二步：根据游戏状态执行不同的更新逻辑 =====
        // 状态机：COUNTDOWN → RACING → PAUSED → RACING → RACE_COMPLETE
                switch (this.gameState) {
            case GameState.START:
                // 开始屏幕状态：等待玩家按 Enter 开始比赛
                this.updateStart(deltaTime);
                break;
                
            case GameState.COUNTDOWN:
                // 倒计时状态：更新倒计时逻辑，不更新赛车和比赛
                this.updateCountdown(deltaTime);
                break;
                
            case GameState.RACING:
                // 比赛进行中状态：正常游戏循环
                this.updateRacing(deltaTime);
                
                // 检查暂停切换（Esc 键）
                if (this.inputManager.isPausePressed) {
                    this.handlePauseToggle();
                }
                break;
                
            case GameState.PAUSED:
                // 暂停状态：检查恢复或重启
                if (this.inputManager.isPausePressed) {
                    this.handlePauseToggle();
                }
                
                // 检查重启按键（R 键）
                if (this.inputManager.isKeyDown('KeyR')) {
                    this.restartRace();
                }
                break;
                
            case GameState.RESULTS:
                // 结果屏幕状态：更新角色动画，检查 R 键返回开始屏幕
                this.updateResults(deltaTime);
                break;
        }

        // ===== 第三步：更新 HUD 动画 =====
        // HUD 动画（横幅、倒计时）在所有状态下都需要更新
        this.hud.update(deltaTime);

        // ===== 更新小地图显示 =====
        // 实时绘制赛道和所有卡丁车的位置与朝向
        this.updateMinimapDisplay();

        // ===== 第四步：更新粒子系统 =====
        // 更新所有粒子的位置、颜色、大小和生命周期
        // 粒子系统需要每帧更新，以产生流畅的粒子动画效果
        this.particleSystem.update(deltaTime);

                // ===== 第五步：更新屏幕特效 =====
        // 更新屏幕变暗、闪光和震动效果
        // 返回相机偏移量（用于相机震动）
        this.screenEffects.update(deltaTime);
        
        // ===== 更新装饰物（云朵漂移） =====
        // 更新云朵的漂移动画，让云朵在天空中缓慢移动
        this.decorations.update(deltaTime);

        // ===== 第六步：更新相机 =====
        // 让相机平滑跟随卡丁车
        this.updateCamera(deltaTime);

        // ===== 第七步：渲染场景 =====
        this.renderer.render(this.scene, this.camera);
    };

        /**
     * 更新倒计时状态
     * 
     * 在 COUNTDOWN 状态下每帧调用，处理：
     * 1. 累计倒计时时间
     * 2. 每 0.8 秒显示下一个倒计时数字（3 → 2 → 1 → GO!）
     * 3. GO! 显示完成后，切换到 RACING 状态
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateCountdown(deltaTime: number): void {
        // ===== 前置步骤：在倒计时期间执行地形表面算法 =====
        // 车辆静止时不会调用 update()，因此不会执行其中的地形跟随逻辑，
        // 导致车辆悬在空中。这里手动对玩家和所有 AI 卡丁车执行表面算法，
        // 让车辆在 321 倒计时阶段就贴合到地面，比赛开始后不会突然掉落。
        this.kart.applyTerrainHeight();
        for (const aiKart of this.aiKarts) {
            aiKart.applyTerrainHeight();
        }
        
        // 累计倒计时时间
        this.countdownTimer += deltaTime;
        
        // 检查是否到达下一个倒计时阶段的切换时间
        if (this.countdownTimer >= this.countdownStepDuration) {
            // 重置计时器
            this.countdownTimer = 0;
            
            // 切换到下一个倒计时阶段
            this.countdownIndex++;
            
            // 检查是否所有倒计时阶段都已显示完成
            if (this.countdownIndex >= this.countdownSteps.length) {
                // 倒计时完成，切换到比赛进行中状态
                this.gameState = GameState.RACING;
                
                // 恢复比赛计时器
                this.raceManager.setRunning(true);
                
                // 隐藏倒计时覆盖层
                this.hud.hideCountdown();
                
                // 输出日志
                console.log('[Game] 倒计时完成，比赛开始！');
                        } else {
                // 显示下一个倒计时数字
                this.hud.showCountdown(this.countdownSteps[this.countdownIndex]);
            }
        }
    }

    /**
     * 更新开始屏幕状态
     * 
     * 在 START 状态下每帧调用，处理：
     * 1. 检查玩家是否按下 Enter 键
     * 2. 如果按下 Enter，切换到 COUNTDOWN 状态并开始倒计时
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateStart(deltaTime: number): void {
        // 检查玩家是否按下 Enter 键（边沿检测，每次按下只触发一次）
        if (this.inputManager.isEnterPressed) {
            // ===== 前置步骤：将赛车排列到起跑网格 =====
            // 确保在 321 倒计时开始时，所有车辆已经摆放就绪
            this.arrangeKartsOnStartGrid();
            
            // ===== 切换到倒计时状态 =====
            this.gameState = GameState.COUNTDOWN;
            
            // 隐藏开始屏幕
            this.hud.hideStartScreen();
            
            // 重置倒计时相关变量
            this.countdownTimer = 0;
            this.countdownIndex = 0;
            
            // 暂停比赛计时器（倒计时期间不计时）
            this.raceManager.setRunning(false);
            
            // 显示第一个倒计时数字 '3'
            this.hud.showCountdown(3);
            
            // 输出日志
            console.log('[Game] 开始比赛！倒计时开始...');
        }
    }

    /**
     * 更新结果屏幕状态
     * 
     * 在 RESULTS 状态下每帧调用，处理：
     * 1. 更新结果屏幕角色动画（第一名跳跃庆祝，其他名次低头沮丧）
     * 2. 检查玩家是否按下 R 键返回开始屏幕
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateResults(deltaTime: number): void {
        // 更新结果屏幕角色动画
        this.updateResultsAnimations(deltaTime);
        
        // 检查玩家是否按下 R 键（重启比赛）
        if (this.inputManager.isKeyDown('KeyR')) {
            // 调用重启方法，完全重置比赛并返回开始屏幕
            this.restartRace();
        }
    }

    /**
     * 更新结果屏幕角色动画
     * 
     * 根据每个卡丁车的排名应用不同的动画效果：
     * - 第一名（冠军）：上下跳跃庆祝（正弦波，幅度 0.5，频率 3）
     * - 其他名次（2-4名）：低头沮丧（向下偏移，轻微倾斜）
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateResultsAnimations(deltaTime: number): void {
        // 累加结果屏幕动画计时器
        this.resultsAnimationTimer += deltaTime;
        
        // 遍历所有卡丁车的动画数据
        for (const [kart, animation] of this.resultsKartAnimations) {
            // 获取卡丁车的网格
            const kartMesh = kart.mesh;
            
            if (animation.rank === 1) {
                // ===== 第一名：跳跃庆祝 =====
                // 使用正弦波产生上下跳跃效果
                // 幅度：0.5 单位
                // 频率：3 赫兹
                const bounceOffset = Math.sin(this.resultsAnimationTimer * 2 * Math.PI * 3) * 0.5;
                kartMesh.position.y = animation.baseY + bounceOffset;
            } else {
                // ===== 其他名次：低头沮丧 =====
                // 向下偏移（幅度 0.3，频率 1.5）
                const droopOffset = -0.3 * Math.sin(this.resultsAnimationTimer * 2 * Math.PI * 1.5);
                kartMesh.position.y = animation.baseY + droopOffset;
                
                // 轻微倾斜（左右摇摆，表示沮丧）
                const tiltAngle = Math.sin(this.resultsAnimationTimer * 2 * Math.PI * 1.5) * 0.1;
                kartMesh.rotation.z = tiltAngle;
            }
        }
    }

    /**
     * 显示结果屏幕
     * 
     * 从 RaceManager 获取最终排名，构建排名数据并传递给 HUD 显示。
     * 排名数据包含：角色名称、卡丁车颜色、排名。
     */
    private showResultsScreen(): void {
        // 获取最终排名（按名次从高到低排列）
        const rankings = this.raceManager.getRankings();
        
        // 构建 HUD 排名数据数组
        const hudRankings: { name: string; color: string; rank: number }[] = [];
        
        // 遍历排名数据，构建 HUD 显示数据
        for (const ranking of rankings) {
            hudRankings.push({
                name: this.getKartDisplayName(ranking.kart),
                color: this.getKartDisplayColor(ranking.kart),
                rank: ranking.rank,
            });
        }
        
        // 调用 HUD 显示结果屏幕
        this.hud.showResultsScreen(hudRankings);
        
        // 输出日志
        console.log('[Game] 显示结果屏幕');
    }

    /**
     * 获取卡丁车的显示名称
     * 
     * 根据卡丁车类型返回对应的显示名称：
     * - 玩家卡丁车：'Mario'
     * - AI 卡丁车：AI 角色名称（路易吉、碧琪公主、库巴）
     * - 其他：'Unknown'
     * 
     * @param kart - 卡丁车实例
     * @returns {string} 卡丁车的显示名称
     */
    private getKartDisplayName(kart: Kart): string {
        // 如果是玩家卡丁车，返回 'Mario'
        if (kart === this.kart) {
            return 'Mario';
        }
        
        // 如果是 AI 卡丁车，返回 AI 角色名称
        if (kart instanceof AIKart) {
            return kart.getAIName();
        }
        
        // 其他情况返回 'Unknown'
        return 'Unknown';
    }

    /**
     * 获取卡丁车的显示颜色
     * 
     * 根据卡丁车类型返回对应的显示颜色（十六进制字符串）：
     * - 玩家卡丁车：'#ff3333'（红色）
     * - AI 卡丁车：根据角色名称返回对应的颜色
     * - 其他：'#ffffff'（白色）
     * 
     * @param kart - 卡丁车实例
     * @returns {string} 卡丁车的显示颜色（十六进制字符串）
     */
    private getKartDisplayColor(kart: Kart): string {
        // 如果是玩家卡丁车，返回红色
        if (kart === this.kart) {
            return '#ff3333';
        }
        
        // 如果是 AI 卡丁车，根据角色名称返回对应的颜色
        if (kart instanceof AIKart) {
            // 根据 AI 角色名称映射颜色
            const name = kart.getAIName();
            switch (name) {
                case '路易吉':
                    return '#44CC44';  // 绿色
                case '碧琪公主':
                    return '#FF88CC';  // 粉色
                case '库巴':
                    return '#FF8800';  // 橙色
                default:
                    return '#ffffff';  // 白色（未知角色）
            }
        }
        
        // 其他情况返回白色
        return '#ffffff';
    }

    /**
     * 将赛车排列到起跑网格
     * 
     * 将玩家卡丁车和所有 AI 卡丁车重新排列到起跑线前的起始网格位置，
     * 确保比赛开始（321 倒计时）时车辆已经摆放就绪：
     * 1. 重置比赛状态管理器（圈数、计时、上一帧位置等）
     * 2. 重置玩家卡丁车到起点（终点线起跑线）
     * 3. 重置 AI 卡丁车到起始网格位置
     * 
     * 注意：先排列车辆再重置比赛状态，这样 RaceManager 记录的是
     * 起跑网格上的位置，避免计圈检测使用过期的位置导致误判。
     */
    private arrangeKartsOnStartGrid(): void {
        // ===== 第一步：重置玩家卡丁车 =====
        // 将玩家卡丁车重置到起点（终点线起跑线）位置 (0, -70)，朝向 +X 方向
        this.resetKartToStart(this.kart, 0, -70, Math.PI / 2);
        
        // ===== 第二步：重置 AI 卡丁车到起始网格 =====
        // 起始网格偏移与 setupAIKarts() 中保持一致：
        // - 路易吉：3 单位后，1.5 单位左
        // - 碧琪公主：3 单位后，1.5 单位右
        // - 库巴：5 单位后，0 单位偏移
        // 玩家起始位置为 (0, -70)，朝向 +X 方向
        // 使用与 setupAIKarts() 相同的坐标变换公式计算 AI 起始位置
        const playerForward = this.kart.getForwardDirection();
        const gridOffsets = [
            { x: -1.5, z: -3 },  // 路易吉
            { x: 1.5, z: -3 },   // 碧琪公主
            { x: 0, z: -5 },     // 库巴
        ];
        
        for (let i = 0; i < this.aiKarts.length && i < gridOffsets.length; i++) {
            const aiKart = this.aiKarts[i];
            const offset = gridOffsets[i];
            
            // 计算 AI 起始位置（使用与 setupAIKarts() 相同的公式）
            const spawnX = 0 + playerForward.x * offset.z - playerForward.z * offset.x;
            const spawnZ = -70 + playerForward.z * offset.z + playerForward.x * offset.x;
            
            // 重置 AI 卡丁车到起始位置
            this.resetKartToStart(aiKart, spawnX, spawnZ, Math.PI / 2);
        }
        
        // ===== 第三步：重置比赛状态管理器 =====
        // 调用 RaceManager 的 reset() 方法，完全重置比赛状态：
        // - 比赛计时器归零
        // - 比赛完成标志清除
        // - 所有赛车手的圈数、进度、冷却时间、上一帧位置重置
        // 在车辆排列到网格后再重置，确保上一帧位置记录的是网格位置
        this.raceManager.reset();
    }

    /**
     * 重置卡丁车到起始位置
     * 
     * 将卡丁车重置到指定的起始位置和朝向：
     * 1. 设置位置（setPositionForTest）
     * 2. 设置朝向（setYawForTest）
     * 3. 清空道具槽（setItem(null)）
     * 4. 重置缩放比例（闪电缩小效果）
     * 5. 重置速度为 0（通过 resetRaceState）
     * 
     * @param kart - 要重置的卡丁车
     * @param x - 起始位置的 X 坐标
     * @param z - 起始位置的 Z 坐标
     * @param yaw - 起始朝向角（弧度）
     */
    private resetKartToStart(kart: Kart, x: number, z: number, yaw: number): void {
        // 设置卡丁车位置
        kart.setPositionForTest(x, z);
        
        // 设置卡丁车朝向（同时重置旋转方向和 UP 方向）
        kart.setYawForTest(yaw);
        
        // 重置比赛状态：
        // - 清空道具槽
        // - 取消蘑菇加速、星星无敌、闪电缩小等效果
        // - 重置车身颜色（恢复固有颜色）和缩放比例（清除缩小效果）
        kart.resetRaceState();
    }

    /**
     * 处理暂停切换
     * 
     * 在 RACING 和 PAUSED 状态之间切换：
     * - RACING → PAUSED：暂停游戏，冻结所有更新，显示暂停覆盖层
     * - PAUSED → RACING：恢复游戏，继续所有更新，隐藏暂停覆盖层
     * 
     * 暂停期间：
     * - 比赛计时器暂停（RaceManager.setRunning(false)）
     * - 所有赛车和道具冻结（不更新）
     * - 画面仍渲染（显示暂停覆盖层）
     */
    private handlePauseToggle(): void {
        // 根据当前状态切换
        if (this.gameState === GameState.RACING) {
            // 切换到暂停状态
            this.gameState = GameState.PAUSED;
            
            // 暂停比赛计时器
            this.raceManager.setRunning(false);
            
            // 显示暂停覆盖层
            this.hud.showPause();
            
            // 输出日志
            console.log('[Game] 游戏暂停');
        } else if (this.gameState === GameState.PAUSED) {
            // 切换到比赛进行中状态
            this.gameState = GameState.RACING;
            
            // 恢复比赛计时器
            this.raceManager.setRunning(true);
            
            // 隐藏暂停覆盖层
            this.hud.hidePause();
            
            // 输出日志
            console.log('[Game] 游戏恢复');
        }
    }

    /**
     * 重启比赛
     * 
     * 将游戏重置到倒计时状态：
     * 1. 重置游戏状态为 COUNTDOWN
     * 2. 重置倒计时相关变量
     * 3. 暂停比赛计时器
     * 4. 隐藏暂停覆盖层
     * 5. 显示第一个倒计时数字
     * 6. 重置 HUD 显示
     * 
     * 注意：当前实现仅重置游戏状态和 HUD，
     * 赛车位置、圈数等需要在后续阶段完善。
     */
        private restartRace(): void {
        // ===== 第一步：重置游戏状态为开始屏幕 =====
        this.gameState = GameState.START;
        
        // ===== 第二步：重置倒计时相关变量 =====
        this.countdownTimer = 0;
        this.countdownIndex = 0;
        
        // ===== 第三步：重置比赛状态并排列赛车到起跑网格 =====
        // 调用 arrangeKartsOnStartGrid() 完成：
        // - RaceManager.reset()：比赛计时器归零、比赛完成标志清除、
        //   所有赛车手的圈数、进度、冷却时间重置
        // - 玩家卡丁车重置到起点（终点线起跑线）
        // - AI 卡丁车重置到起始网格位置
        this.arrangeKartsOnStartGrid();
        
        // ===== 第四步：清理所有投射物 =====
        // 从后往前遍历，移除所有投射物
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const projectile = this.projectiles[i];
            // 从场景中移除
            this.scene.remove(projectile.mesh);
            // 清理资源
            projectile.dispose();
            // 从发射者映射中移除
            this.projectileOwners.delete(projectile);
        }
        // 清空投射物数组
        this.projectiles = [];
        
        // ===== 第五步：清理所有香蕉皮 =====
        for (let i = this.bananaPeels.length - 1; i >= 0; i--) {
            // 从场景中移除
            this.scene.remove(this.bananaPeels[i]);
            // 清理几何体和材质
            this.bananaPeels[i].geometry.dispose();
            (this.bananaPeels[i].material as THREE.Material).dispose();
        }
        // 清空香蕉皮数组
        this.bananaPeels = [];
        this.bananaPeelPositions = [];
        this.bananaPeelTimers = [];
        
        // ===== 第六步：重置道具箱 =====
        // 移除所有现有道具箱并重新生成
        for (const itemBox of this.itemBoxes) {
            this.scene.remove(itemBox.mesh);
            itemBox.dispose();
        }
        this.itemBoxes = [];
        // 重新生成道具箱
        this.spawnItemBoxes();
        
        // ===== 第七步：隐藏所有覆盖层 =====
        // 隐藏暂停覆盖层
        this.hud.hidePause();
        // 隐藏结果屏幕
        this.hud.hideResultsScreen();
        // 隐藏倒计时覆盖层
        this.hud.hideCountdown();
        
        // ===== 第八步：显示开始屏幕 =====
        this.hud.showStartScreen();
        
        // ===== 第九步：重置 HUD 显示 =====
        this.hud.updateLap(1, 3);
        this.hud.updateTime(0);
        this.hud.updateRank(1);
        
        // ===== 第十步：清空结果屏幕动画映射 =====
        this.resultsKartAnimations.clear();
        this.resultsAnimationTimer = 0;
        
        // 输出日志
        console.log('[Game] 比赛已完全重置，返回开始屏幕');
    }

    /**
     * 更新比赛进行中的游戏逻辑
     * 
     * 在 RACING 和 RACE_COMPLETE 状态下调用，处理：
     * 1. 获取输入状态并更新玩家卡丁车
     * 2. 更新 AI 卡丁车
     * 3. 更新比赛状态（圈数、计时、排名）
     * 4. 处理道具使用输入
     * 5. 更新道具箱、投射物、香蕉皮
     * 6. 更新道具轮盘
     * 7. 更新 HUD 显示（圈数、时间、排名）
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateRacing(deltaTime: number): void {
        // 获取输入状态
        const input = {
            isAccelerating: this.inputManager.isAccelerating,
            isBraking: this.inputManager.isBraking,
            isSteeringLeft: this.inputManager.isSteeringLeft,
            isSteeringRight: this.inputManager.isSteeringRight,
        };

                // 更新玩家卡丁车
        this.kart.update(deltaTime, input);
        
        // 发射漂移闪光粒子（Phase 11 增强）
        // 当卡丁车处于漂移状态时，在卡丁车位置发射闪光粒子
                if (this.kart.isDriftingState) {
            this.particleSystem.emitSparkles(this.kart.position, 2);
        }
        
        // 更新 AI 卡丁车
        this.updateAIKarts(deltaTime);
        
        // 处理车辆之间的碰撞
        this.handleKartCollisions();
        
        // 更新比赛状态
        this.raceManager.update(deltaTime);

        // 处理道具使用输入
        if (this.inputManager.isItemUsePressed) {
            this.handleItemUse();
        }

        // 更新道具箱
        this.updateItemBoxes(deltaTime);
        
        // 更新投射物
        this.updateProjectiles(deltaTime);
        
        // 更新香蕉皮
        this.updateBananaPeels(deltaTime);

        // 更新道具轮盘
        this.updateItemRoll(deltaTime);

        // 更新 HUD 显示（圈数、时间、排名）
        this.hud.updateLap(this.raceManager.getPlayerLap(), 3);
        this.hud.updateTime(this.raceManager.getRaceTime());
        this.hud.updateRank(this.raceManager.getPlayerRank());
    }

    /**
     * 更新相机位置
     * 
     * 相机跟随逻辑：
     * 1. 计算目标位置：卡丁车后方 + 上方（约30度俯视角）
     * 2. 使用 lerp 平滑插值，让相机平滑移动而非生硬跳转
     * 3. 相机注视点也使用 lerp 平滑过渡
     * 4. 应用屏幕特效的相机偏移（蓝龟壳爆炸震动）
     * 
     * 相机位置计算：
     * - 水平距离：8 单位（在卡丁车后方）
     * - 垂直高度：tan(30°) × 8 ≈ 4.6 单位（约30度俯视角）
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateCamera(deltaTime: number): void {
        // 获取卡丁车当前位置
        const kartPosition = this.kart.position;
        
        // 获取卡丁车的前进方向
        const forward = this.kart.getForwardDirection();

        // ===== 计算目标相机位置 =====
        // 相机在卡丁车后方（前进方向的反方向）且上方
        // 注意：kartPosition.y 已经包含了地形高度（因为卡丁车跟随地形起伏），
        // 所以相机高度会自动随地形升降，实现动态高度调整
        
        // 采样卡丁车当前位置的真实地形高度
        // 由于卡丁车的Y位置是平滑插值的，可能会有轻微滞后，
        // 通过将地形高度差平滑地融入到相机位置中，可以让相机更加稳定
        const terrainHeight = this.track.getHeightAt(kartPosition.x, kartPosition.z);
        
        // 计算地形高度差（真实地形高度与卡丁车当前高度的差值）
        const terrainDelta = terrainHeight - kartPosition.y;
        
        // 使用指数平滑插值，让相机的地形高度偏移平滑过渡
        // 公式：current + (target - current) * (1 - exp(-speed * deltaTime))
        const terrainAlpha = 1 - Math.exp(-this.cameraTerrainFollowSpeed * deltaTime);
        this.cameraTerrainHeightOffset += (terrainDelta - this.cameraTerrainHeightOffset) * terrainAlpha;
        
        // 目标相机Y位置 = 卡丁车Y位置（已包含地形高度）+ 相机高度偏移 + 地形平滑偏移
        // 这样相机既能跟随卡丁车的高度变化，又能通过地形平滑偏移补偿卡丁车Y的轻微滞后
        const targetPosition = new THREE.Vector3(
            kartPosition.x - forward.x * this.cameraHorizontalDistance,
            kartPosition.y + this.cameraHeightOffset + this.cameraTerrainHeightOffset,
            kartPosition.z - forward.z * this.cameraHorizontalDistance
        );

        // ===== 计算目标注视点 =====
        // 注视点稍微高于卡丁车位置，让卡丁车出现在画面下方
        const targetLookAt = new THREE.Vector3(
            kartPosition.x,
            kartPosition.y + this.lookAtHeightOffset,
            kartPosition.z
        );

        // ===== 平滑插值 =====
        // 使用 lerp 让相机平滑移动，避免生硬的镜头切换
        // lerp 公式：current + (target - current) × alpha
        // alpha = 1 - exp(-speed × deltaTime) 确保帧率无关
        const alpha = 1 - Math.exp(-this.cameraLerpSpeed * deltaTime);
        
        // 插值相机位置
        this.cameraCurrentPosition.lerp(targetPosition, alpha);
        
        // 插值相机注视点
        this.cameraCurrentLookAt.lerp(targetLookAt, alpha);

        // ===== 应用相机变换 =====
        // 设置相机位置（加上屏幕特效的相机偏移，用于蓝龟壳爆炸震动）
        const cameraOffset = this.screenEffects.getCameraOffset();
        this.camera.position.copy(this.cameraCurrentPosition).add(cameraOffset);
        
        // 设置相机朝向
        this.camera.lookAt(this.cameraCurrentLookAt);
    }

    /**
     * 处理窗口大小变化
     * 
     * 当浏览器窗口大小改变时：
     * 1. 更新相机宽高比，防止画面变形
     * 2. 更新渲染器大小，适配新窗口尺寸
     * 
     * 使用箭头函数绑定 this，确保事件处理器中的 this 指向当前实例
     */
    private handleResize = (): void => {
        // 获取容器的新尺寸
        const width = this.container.clientWidth;
        const height = this.container.clientHeight;

        // 更新相机宽高比
        this.camera.aspect = width / height;
        
        // 更新相机投影矩阵
        this.camera.updateProjectionMatrix();

        // 更新渲染器大小
        this.renderer.setSize(width, height);
    };

    /**
     * 清理方法
     * 
     * 在游戏销毁或需要释放资源时调用
     * 
     * 清理内容包括：
     * 1. 停止游戏循环（取消动画帧请求）
     * 2. 移除窗口大小变化事件监听器
     * 3. 清理输入管理器（移除键盘事件监听器）
     * 4. 清理赛道资源（几何体、材质）
     * 5. 清理粒子系统（释放GPU资源）
     * 6. 清理道具箱
     * 7. 清理投射物
     * 8. 清理香蕉皮
     * 9. 清理道具 HUD
     * 10. 清理屏幕特效
     * 11. 清理渲染器（释放GPU资源）
     * 12. 移除渲染器画布
     * 
     * 重要：必须调用此方法，否则会导致内存泄漏
     */
    public dispose(): void {
        // 停止游戏循环
        this.isRunning = false;
        
        // 取消动画帧请求
        if (this.animationFrameId !== 0) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = 0;
        }

        // 移除窗口大小变化事件监听器
        window.removeEventListener('resize', this.handleResize);

        // 清理输入管理器（移除键盘事件监听器）
        this.inputManager.dispose();

        // 清理赛道资源（几何体、材质）
        this.track.dispose();

        // 清理粒子系统（释放GPU资源）
        // 粒子系统包含几何体和材质，需要显式清理以避免内存泄漏
        this.particleSystem.dispose();

        // 清理道具箱
        for (const itemBox of this.itemBoxes) {
            this.scene.remove(itemBox.mesh);
            itemBox.dispose();
        }
        this.itemBoxes = [];
        
                // 清理投射物
        for (const projectile of this.projectiles) {
            this.scene.remove(projectile.mesh);
            projectile.dispose();
        }
        this.projectiles = [];
        
        // 清空投射物发射者映射
        this.projectileOwners.clear();
        
        // 清理 AI 卡丁车
        for (const aiKart of this.aiKarts) {
            this.scene.remove(aiKart.mesh);
            aiKart.dispose();
        }
        this.aiKarts = [];
        
        // 清理香蕉皮
        for (const peel of this.bananaPeels) {
            this.scene.remove(peel);
            peel.geometry.dispose();
            (peel.material as THREE.Material).dispose();
        }
        this.bananaPeels = [];
        this.bananaPeelPositions = [];
        this.bananaPeelTimers = [];
        
        // 清理道具 HUD
        this.hud.dispose();
        
                        // 清理屏幕特效
        this.screenEffects.dispose();
        
        // 清理装饰物（释放GPU资源）
        this.decorations.dispose();
        
        // 清理比赛状态管理器
        // RaceManager 不持有 GPU 资源，无需显式清理
        // 但清空回调引用，防止内存泄漏
        this.raceManager.onLapCompleted = null;
        this.raceManager.onRaceCompleted = null;

        // 清理渲染器（释放GPU资源）
        this.renderer.dispose();

        // 移除渲染器画布
        if (this.renderer.domElement.parentElement === this.container) {
            this.container.removeChild(this.renderer.domElement);
        }
    }
}