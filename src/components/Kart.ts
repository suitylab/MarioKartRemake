/**
 * Kart.ts
 * 
 * 玩家卡丁车实体类 - 负责卡丁车的3D模型构建和移动逻辑
 * 
 * 本类实现了 Phase 4/5/6 的核心功能：
 * Phase 4:
 * 1. 创建一个红色的方块作为卡丁车的占位模型
 * 2. 处理玩家的加速、刹车、转向输入
 * 3. 使用 deltaTime 实现帧率无关的平滑移动
 * 4. 提供视觉动效（车身倾斜、弹跳动画）
 * 5. 表面类型系统：沥青（正常速度）、草地（减速30%）、沙地（减速50%）
 * 6. 加速区域检测：进入加速区域时获得额外加速度
 * 7. 圆形碰撞体：collisionRadius 属性定义碰撞半径
 * 8. 边界碰撞：超出赛道边界时减速、反弹，并触发卡通碰撞效果
 * 9. 漂移状态机：None → Blue（蓝色火焰）→ Red（红色火焰）
 * 10. 涡轮加速：释放漂移时根据充能等级提供速度加成
 * 11. 粒子发射：漂移火焰、加速烟雾/星星、碰撞星星
 * 12. 车身倾斜：转向时车身倾斜，漂移时倾斜增强
 * 
 * Phase 5:
 * 13. 道具槽系统：持有一个道具，收集新道具替换旧道具
 * 14. 蘑菇加速：3秒速度加成 + 彩虹光效
 * 15. 旋转状态：被香蕉皮击中后快速旋转，无法控制移动
 * 16. 道具轮盘：收集道具箱后，HUD 轮盘循环显示道具，3秒后确认
 * 
 * Phase 6:
 * 17. 星星无敌：5秒无敌 + 彩虹拖尾 + 速度加成
 * 18. 闪电缩小：缩小到一半大小 + 速度降低
 * 19. 彩虹拖尾：星星激活时发射彩虹色粒子
 * 20. 无敌检测：无敌状态下免疫香蕉皮、龟壳、闪电
 * 
 * 设计考虑：
 * - 使用 THREE.Group 作为根节点，方便后续添加轮子、道具、粒子效果等子对象
 * - 所有物理常量集中定义，便于后续调优
 * - 转向逻辑考虑了倒车时的反向操作，符合直觉
 * - 为后续的漂移、道具等系统预留了扩展空间
 * - 表面速度修正通过注入的表面采样函数实现，与 Track 解耦
 * - 加速效果使用计时器平滑衰减，避免抖动
 * - 漂移状态机通过注入的 trackInfoSampler 检测赛道边界
 * - 粒子系统通过注入的 ParticleSystem 引用实现，与具体实现解耦
 * - 碰撞效果通过回调函数通知外部，保持低耦合
 * - 星星无敌和闪电缩小是独立的状态，可以同时存在
 * - 星星无敌提供速度加成，闪电缩小降低速度，两者可以叠加
 * - 无敌状态下免疫所有负面道具效果
 */

import * as THREE from 'three';
import { SurfaceInfo, SurfaceType, BoostZone } from './SurfaceType';
import { ParticleSystem } from './ParticleSystem';
import { 
    ItemType, 
    MUSHROOM_BOOST_DURATION, 
    MUSHROOM_MAX_SPEED_MULTIPLIER, 
    MUSHROOM_ACCELERATION_BONUS, 
    BANANA_SPIN_DURATION,
    STAR_DURATION,
    STAR_MAX_SPEED_MULTIPLIER,
    STAR_ACCELERATION_BONUS,
    LIGHTNING_SHRINK_DURATION,
    LIGHTNING_SHRINK_SCALE,
    LIGHTNING_SPEED_MULTIPLIER
} from './ItemTypes';

/**
 * 输入状态接口
 * 定义了 update 方法所需的输入数据结构
 * 由 InputManager 提供实际数据
 */
export interface KartInput {
    /** 是否正在加速（上箭头键） */
    isAccelerating: boolean;
    /** 是否正在刹车/倒车（下箭头键） */
    isBraking: boolean;
    /** 是否正在向左转向（左箭头键） */
    isSteeringLeft: boolean;
    /** 是否正在向右转向（右箭头键） */
    isSteeringRight: boolean;
    /** 模拟量转向输入（可选，-1 到 1，正值 = 左转/+X 方向，负值 = 右转/-X 方向）
     *  由 AI 等需要比例转向的调用方提供；
     *  若提供了非零 steeringAmount，则优先使用它代替 isSteeringLeft/Right */
    steeringAmount?: number;
}

/**
 * 漂移状态枚举
 * 
 * 定义漂移状态机的三种状态：
 * - None：未漂移
 * - Blue：漂移阶段1（蓝色火焰）
 * - Red：漂移阶段2（红色火焰，充能更高）
 */
export enum DriftState {
    /** 未漂移 */
    None = 'none',
    /** 漂移阶段1 - 蓝色火焰 */
    Blue = 'blue',
    /** 漂移阶段2 - 红色火焰 */
    Red = 'red',
}

/**
 * 赛道信息接口
 * 
 * 由 Track 类通过 trackInfoSampler 注入，
 * 提供卡丁车当前位置的赛道信息：
 * - lateralDistance：距赛道中心线的横向距离（正值为右侧，负值为左侧）
 * - isOnTrack：是否在赛道路面上
 */
export interface TrackInfo {
    /** 距赛道中心线的横向距离（正值为右侧，负值为左侧） */
    lateralDistance: number;
    /** 是否在赛道路面上 */
    isOnTrack: boolean;
}

/**
 * 卡丁车实体类
 * 
 * 负责：
 * - 构建卡丁车的3D模型（红色方块占位）
 * - 处理移动物理（加速、刹车、转向）
 * - 提供位置、旋转、速度的访问接口
 * - 实现视觉动效（倾斜、弹跳）
 * - 应用表面速度修正（沥青、草地、沙地）
 * - 检测加速区域并应用加速效果
 * - 实现圆形碰撞体
 * - 实现边界碰撞检测和反弹
 * - 实现漂移状态机（蓝色→红色火焰）
 * - 实现涡轮加速（漂移释放时）
 * - 发射粒子效果（火焰、烟雾、星星）
 * - 道具槽系统：持有一个道具，收集新道具替换旧道具
 * - 蘑菇加速：3秒速度加成 + 彩虹光效
 * - 旋转状态：被香蕉皮击中后快速旋转，无法控制移动
 * - 星星无敌：5秒无敌 + 彩虹拖尾 + 速度加成
 * - 闪电缩小：缩小到一半大小 + 速度降低
 * - 彩虹拖尾：星星激活时发射彩虹色粒子
 * - 无敌检测：无敌状态下免疫香蕉皮、龟壳、闪电
 */
export class Kart {
    /** 卡丁车的根节点 - 所有子对象都挂载在这个Group上 */
    private group: THREE.Group;
    
    /** 车身网格 - 主要的红色方块 */
    private bodyMesh: THREE.Mesh;
    
        /** 顶部装饰网格 - 深红色的小方块，增加卡通感 */
    private accentMesh: THREE.Mesh;
    
    /** 前左轮 - 用于轮子旋转动画 */
    private frontLeftWheel: THREE.Mesh;
    
    /** 前右轮 - 用于轮子旋转动画 */
    private frontRightWheel: THREE.Mesh;
    
    /** 后左轮 - 用于轮子旋转动画 */
    private rearLeftWheel: THREE.Mesh;
    
    /** 后右轮 - 用于轮子旋转动画 */
    private rearRightWheel: THREE.Mesh;

    /** 当前位置（x, z 平面） */
    private _position: THREE.Vector3 = new THREE.Vector3(0, 0, 0);
    
    /** 当前朝向角（绕Y轴旋转，单位：弧度） */
    private yaw: number = 0;
    
    /** 当前速度（单位：单位/秒，负值表示倒车） */
    private _speed: number = 0;

    /** 内部计时器 - 用于弹跳动画 */
    private animationTime: number = 0;

    /** 当前车身倾斜角度 - 用于平滑过渡 */
    private currentTilt: number = 0;
    
    /** 当前平滑后的转向输入 - 用于转向平滑过渡 */
    private currentSteeringInput: number = 0;
    
    /** 地形高度采样函数 - 用于获取指定位置的地形高度 */
    private heightSampler: ((x: number, z: number) => number) | null = null;
    
    /** 地形法线采样函数 - 用于获取指定位置的地形法线方向 */
    private normalSampler: ((x: number, z: number) => THREE.Vector3) | null = null;
    
    /** 当前地形高度 - 记录卡丁车当前所在位置的地形高度 */
    private currentTerrainHeight: number = 0;

    /** 表面采样函数 - 用于获取指定位置的表面类型信息 */
    private surfaceSampler: ((x: number, z: number) => SurfaceInfo) | null = null;

    /** 当前表面类型 - 记录卡丁车当前所在位置的表面类型 */
    private currentSurfaceType: SurfaceType = SurfaceType.Asphalt;
    
    /** 当前表面速度倍率 - 记录卡丁车当前所在位置的表面速度倍率 */
    private currentSpeedMultiplier: number = 1.0;

    /** 是否正在加速区域中 - 控制加速效果 */
    private boostActive: boolean = false;
    
    /** 加速效果剩余时间 - 离开加速区域后逐渐衰减 */
    private boostTimer: number = 0;

    // ==================== 赛道信息（Phase 4） ====================
    
    /** 赛道信息采样函数 - 用于获取指定位置的赛道信息（横向距离、是否在赛道上） */
    private trackInfoSampler: ((x: number, z: number) => TrackInfo) | null = null;
    
    /** 当前是否在赛道上 */
    private isOnTrack: boolean = true;
    
    /** 当前距赛道中心线的横向距离 */
    private lateralDistance: number = 0;
    
    /** 碰撞效果冷却计时器 - 防止碰撞效果重复触发 */
    private collisionCooldown: number = 0;
    
    /** 碰撞效果回调函数 - 在边界碰撞时触发 */
    private collisionEffectCallback: ((position: THREE.Vector3) => void) | null = null;

    // ==================== 漂移系统（Phase 4） ====================
    
    /** 当前漂移状态 */
    private driftState: DriftState = DriftState.None;
    
    /** 漂移充能计时器 - 累积漂移时间 */
    private driftChargeTimer: number = 0;
    
        /** 当前是否正在漂移 */
    private isDrifting: boolean = false;
    
    /** 获取当前是否正在漂移 */
    public get isDriftingState(): boolean {
        return this.isDrifting;
    }
    
    /** 当前漂移方向（1 = 左，-1 = 右） */
    private driftDirection: number = 0;
    
    /** 涡轮加速剩余时间 - 漂移释放后的加速持续时间 */
    private turboBoostTimer: number = 0;
    
    /** 涡轮加速强度 - 根据漂移充能等级计算 */
    private turboBoostStrength: number = 0;

    // ==================== 粒子系统（Phase 4） ====================
    
    /** 粒子系统引用 - 用于发射漂移火焰、加速烟雾/星星、碰撞星星 */
    private particleSystem: ParticleSystem | null = null;

    // ==================== 道具系统（Phase 5） ====================
    
    /** 当前持有的道具类型 - 每次只能持有一个道具 */
    private heldItem: ItemType | null = null;
    
    /** 蘑菇加速剩余时间（秒）- 蘑菇道具提供的速度加成持续时间 */
    private mushroomBoostTimer: number = 0;
    
    /** 蘑菇加速是否激活 - 控制彩虹光效和速度加成 */
    private mushroomBoostActive: boolean = false;
    
    /** 旋转状态剩余时间（秒）- 被香蕉皮击中后的旋转持续时间 */
    private spinTimer: number = 0;
    
    /** 是否正在旋转 - 被香蕉皮击中后无法控制移动 */
    private isSpinning: boolean = false;
    
    /** 彩虹光效灯光 - 蘑菇加速时的彩虹色点光源 */
    private rainbowLight: THREE.PointLight | null = null;
    
    /** 彩虹光效计时器 - 用于彩虹颜色循环 */
    private rainbowTime: number = 0;
    
    /** 道具轮盘是否激活 - 收集道具箱后，HUD 轮盘循环显示道具，3秒后确认 */
    private isItemRolling: boolean = false;
    
    /** 道具轮盘剩余时间（秒）- 轮盘循环显示的剩余时间 */
    private itemRollTimer: number = 0;

    // ==================== 星星无敌系统（Phase 6） ====================
    
    /** 星星无敌剩余时间（秒）- 星星道具提供的无敌状态持续时间 */
    private starTimer: number = 0;
    
    /** 星星无敌是否激活 - 控制无敌状态、彩虹光效和速度加成 */
    private starActive: boolean = false;
    
    /** 彩虹拖尾发射计时器 - 控制彩虹拖尾粒子的发射频率 */
    private rainbowTrailTimer: number = 0;
    
    /** 彩虹拖尾发射间隔（秒）- 控制彩虹拖尾粒子的发射频率 */
    private readonly rainbowTrailInterval: number = 0.05;

    // ==================== 闪电缩小系统（Phase 6） ====================
    
    /** 闪电缩小剩余时间（秒）- 被闪电击中后的缩小状态持续时间 */
    private shrinkTimer: number = 0;
    
    /** 闪电缩小是否激活 - 控制缩小状态和速度降低 */
    private shrinkActive: boolean = false;
    
    /** 当前缩放比例 - 用于平滑过渡到缩小状态 */
    private currentShrinkScale: number = 1.0;
    
        /** 缩放过渡速度 - 控制缩放的平滑程度 */
    private readonly shrinkLerpSpeed: number = 8;

    // ==================== 性能倍率（Phase 7 AI 难度平衡） ====================
    
    /** 速度倍率 - 控制卡丁车的最大速度（1.0 = 原始速度，0.9 = 90% 速度）
     *  用于 AI 难度平衡，AI 卡丁车通过 setPerformanceMultipliers() 设置
     *  玩家卡丁车保持默认值 1.0，不受影响 */
    private speedMultiplier: number = 1.0;
    
    /** 加速度倍率 - 控制卡丁车的加速度（1.0 = 原始加速度，0.9 = 90% 加速度）
     *  用于 AI 难度平衡，AI 卡丁车通过 setPerformanceMultipliers() 设置
     *  玩家卡丁车保持默认值 1.0，不受影响 */
    private accelerationMultiplier: number = 1.0;

    // ==================== 物理常量 ====================
    
    /** 基础加速度（单位/秒²）- 控制卡丁车加速的快慢 */
    private readonly baseAcceleration: number = 30;
    
    /** 最大前进速度（单位/秒）- 卡丁车的速度上限 */
    private readonly maxForwardSpeed: number = 20;
    
    /** 最大倒车速度（单位/秒）- 倒车的速度上限（负值） */
    private readonly maxReverseSpeed: number = -8;
    
    /** 刹车减速度（单位/秒²）- 按下刹车时的减速快慢 */
    private readonly brakingDeceleration: number = 40;
    
    /** 自然减速度（单位/秒²）- 松开按键时的自然减速 */
    private readonly naturalDeceleration: number = 15;
    
    /** 转向速度（弧度/秒）- 控制转向的快慢 */
    private readonly steeringSpeed: number = 1.6;
    
    /** 转向平滑系数 - 用于平滑转向输入过渡，防止突然的急转弯 */
    private readonly steeringSmoothing: number = 0.15;
    
    /** AI 模拟量转向响应系数 - AI 输入使用的转向响应速率
     *  原平滑系数 0.15 会让 AI 的转向滞后约 0.1-0.25 秒，
     *  无法及时修正偏航；AI 使用 0.85 让转向几乎即时响应，
     *  大幅提升 AI 的操控频率（玩家输入仍使用 steeringSmoothing） */
    private readonly aiSteeringResponse: number = 0.85;
    
    /** 倒车转向倍率 - 倒车时转向效果减弱 */
    private readonly reverseSteeringMultiplier: number = 0.5;
    
    /** 最高速转向倍率 - 达到最高速时的转向倍率下限
     *  从 0.2 提高到 0.4，提升最高速时的转弯幅度
     *  转向倍率在 1.0（静止）到该值（最高速）之间随速度线性变化 */
    private readonly maxSpeedSteeringMultiplier: number = 0.4;

    // ==================== 表面类型常量 ====================
    
    /** 草地速度倍率 - 草地减速 30% */
    private readonly grassSpeedMultiplier: number = 0.7;
    
    /** 沙地速度倍率 - 沙地减速 65% */
    private readonly sandSpeedMultiplier: number = 0.5;
    
    /** 沙地额外拖拽减速度（单位/秒²）- 沙地持续施加的额外阻力 */
    private readonly sandDragDeceleration: number = 6;

    // ==================== 加速区域常量 ====================
    
    /** 加速加速度（单位/秒²）- 进入加速区域时的额外加速度 */
    private readonly boostAcceleration: number = 90;
    
    /** 加速最大速度倍率 - 加速时的最大速度 = 最大前进速度 × 此倍率 */
    private readonly boostMaxSpeedMultiplier: number = 1.8;
    
    /** 加速效果持续时间（秒）- 离开加速区域后加速效果持续的时间 */
    private readonly boostDuration: number = 1.0;

    // ==================== 道具常量（Phase 5） ====================
    
    /** 蘑菇加速最大速度倍率 - 蘑菇加速时的最大速度 = 基础最大速度 × 此倍率 */
    private readonly mushroomMaxSpeedMultiplier: number = MUSHROOM_MAX_SPEED_MULTIPLIER;
    
    /** 蘑菇加速度加成（单位/秒²）- 蘑菇加速时额外增加的加速度 */
    private readonly mushroomAccelerationBonus: number = MUSHROOM_ACCELERATION_BONUS;
    
    /** 旋转速度（弧度/秒）- 被香蕉皮击中后的旋转速度 */
    private readonly spinRotationSpeed: number = 12;
    
    /** 道具轮盘持续时间（秒）- 收集道具箱后轮盘循环显示的时间 */
    private readonly itemRollDuration: number = 3.0;

    // ==================== 星星无敌常量（Phase 6） ====================
    
    /** 星星无敌持续时间（秒）- 星星道具提供的无敌状态持续时间 */
    private readonly starDuration: number = STAR_DURATION;
    
    /** 星星最大速度倍率 - 星星激活时的最大速度 = 基础最大速度 × 此倍率 */
    private readonly starMaxSpeedMultiplier: number = STAR_MAX_SPEED_MULTIPLIER;
    
    /** 星星加速度加成（单位/秒²）- 星星激活时额外增加的加速度 */
    private readonly starAccelerationBonus: number = STAR_ACCELERATION_BONUS;
    
    /** 星星彩虹灯光强度 - 星星激活时的彩虹灯光强度（比蘑菇更强） */
    private readonly starLightIntensity: number = 3.0;

    // ==================== 闪电缩小常量（Phase 6） ====================
    
    /** 闪电缩小持续时间（秒）- 被闪电击中后的缩小状态持续时间 */
    private readonly shrinkDuration: number = LIGHTNING_SHRINK_DURATION;
    
    /** 闪电缩小比例 - 被闪电击中后的卡丁车缩放比例（0.5 表示缩小到一半） */
    private readonly shrinkScale: number = LIGHTNING_SHRINK_SCALE;
    
    /** 闪电缩小速度倍率 - 被闪电击中后的最大速度 = 基础最大速度 × 此倍率 */
    private readonly shrinkSpeedMultiplier: number = LIGHTNING_SPEED_MULTIPLIER;

    // ==================== 碰撞常量（Phase 4） ====================
    
    /** 碰撞半径 - 圆形碰撞体的半径（单位） */
    private readonly collisionRadius: number = 0.8;
    
    /** 碰撞减速倍率 - 边界碰撞时的速度衰减 */
    private readonly collisionSpeedMultiplier: number = 0.5;
    
    /** 碰撞效果冷却时间（秒）- 防止碰撞效果重复触发 */
    private readonly collisionCooldownDuration: number = 0.5;

    // ==================== 漂移常量（Phase 4） ====================
    
    /** 触发漂移的最低速度 - 速度低于此值时无法漂移 */
    private readonly driftMinSpeed: number = 6;
    
    /** 漂移速度倍率 - 已弃用：漂移不再降低速度 */
    private readonly driftSpeedMultiplier: number = 0.88;
    
    /** 红色漂移充能时间（秒）- 漂移持续此时间后进入红色阶段 */
    private readonly redDriftTime: number = 1.5;
    
    /** 蓝色漂移涡轮加速强度 - 蓝色漂移释放时的基础加速 */
    private readonly blueBoostStrength: number = 8;
    
    /** 红色漂移涡轮加速强度 - 红色漂移释放时的基础加速 */
    private readonly redBoostStrength: number = 15;
    
    /** 涡轮加速持续时间（秒）- 漂移释放后的加速持续时间 */
    private readonly turboBoostDuration: number = 1.0;
    
    /** 涡轮加速速度倍率 - 涡轮加速时的最大速度倍率 */
    private readonly turboBoostMaxSpeedMultiplier: number = 1.3;

    // ==================== 视觉常量 ====================
    
    /** 最大车身倾斜角度（弧度）- 转向时的倾斜上限 */
    private readonly maxTiltAngle: number = 0.15;
    
    /** 漂移倾斜增强倍率 - 漂移时倾斜角度增强 */
    private readonly driftTiltMultiplier: number = 1.5;
    
    /** 倾斜恢复速度 - 控制倾斜角度的过渡速度 */
    private readonly tiltLerpSpeed: number = 8;
    
    /** 弹跳频率（赫兹）- 控制弹跳动画的快慢 */
    private readonly bounceFrequency: number = 10;
    
    /** 弹跳幅度 - 控制弹跳的高度 */
    private readonly bounceAmplitude: number = 0.1;
    
    /** 触发弹跳的最低速度 - 低于此速度不弹跳 */
    private readonly bounceMinSpeed: number = 5;
    
    /** 加速缩放脉冲频率（赫兹）- 控制加速时缩放脉冲的快慢 */
    private readonly boostPulseFrequency: number = 8;
    
    /** 加速缩放脉冲幅度 - 控制加速时缩放脉冲的幅度 */
    private readonly boostPulseAmplitude: number = 0.05;

    /**
     * 构造函数
     * 创建卡丁车的3D模型并初始化状态
     */
    constructor() {
        // 创建根节点Group
        this.group = new THREE.Group();

                // ===== 构建车身（流线型圆润造型） =====
        // 使用 SphereGeometry 创建圆润的流线型车身
        // 通过缩放将球体压扁拉长，形成胶囊状的流线型外观
        const bodyGeometry = new THREE.SphereGeometry(0.8, 16, 12);
        
        // 使用明亮的饱和红色（0xff3333）建立卡通视觉方向
        const bodyMaterial = new THREE.MeshStandardMaterial({
            color: 0xff3333,        // 明亮的红色
            roughness: 0.3,         // 较低的粗糙度，让表面更光滑
            metalness: 0.2,         // 轻微金属感，增加质感
        });
        
        // 创建车身网格并添加到Group
        this.bodyMesh = new THREE.Mesh(bodyGeometry, bodyMaterial);
        // 缩放球体：X轴保持1.0，Y轴压扁到0.4，Z轴拉长到1.4
        // 形成圆润的流线型胶囊形状
        this.bodyMesh.scale.set(1.0, 0.4, 1.4);
        // 将车身稍微抬高，让底部留出空间给轮子
        this.bodyMesh.position.y = 0.4;
        this.group.add(this.bodyMesh);

        // ===== 构建驾驶舱（圆润的座舱区域） =====
        // 使用较小的球体作为驾驶舱，形成圆润的卡通造型
        const accentGeometry = new THREE.SphereGeometry(0.5, 12, 10);
        
        // 使用深红色（0xcc2222）与主色形成对比
        const accentMaterial = new THREE.MeshStandardMaterial({
            color: 0xcc2222,        // 深红色
            roughness: 0.4,         // 适中的粗糙度
            metalness: 0.0,         // 无金属感
        });
        
        // 创建驾驶舱网格并添加到Group
        this.accentMesh = new THREE.Mesh(accentGeometry, accentMaterial);
        // 缩放：X轴0.8，Y轴0.5，Z轴0.9 - 圆润的座舱形状
        this.accentMesh.scale.set(0.8, 0.5, 0.9);
        // 将驾驶舱放在车身顶部偏后位置
        this.accentMesh.position.set(0, 0.75, -0.1);
        this.group.add(this.accentMesh);

                // ===== 构建四个轮子 =====
        // 使用圆柱体作为轮子
        // 关键设计：每个轮子使用一个父级 Group 处理朝向（rotation.z = PI/2），
        // 轮子网格作为 Group 的子对象，旋转轮子网格的 rotation.y 即可绕轮轴旋转。
        // 这是因为 Three.js 默认欧拉角顺序为 'XYZ'，直接对轮子网格设置 rotation.z = PI/2
        // 后再增加 rotation.y 会绕原始 Y 轴（圆柱高度轴）旋转，而不是绕轮轴旋转。
        // 通过父级 Group 处理朝向，子网格的局部 Y 轴在父级旋转后与轮轴方向对齐。
        const wheelGeometry = new THREE.CylinderGeometry(0.3, 0.3, 0.25, 12);
        
        // 使用深灰色（0x333333）作为轮子颜色
        const wheelMaterial = new THREE.MeshStandardMaterial({
            color: 0x333333,        // 深灰色
            roughness: 0.8,         // 较高的粗糙度，模拟橡胶质感
            metalness: 0.0,         // 无金属感
        });
        
        // 创建轮毂盖几何体和材质（作为轮子子对象，随轮子一起旋转）
        const hubCapGeometry = new THREE.CylinderGeometry(0.15, 0.15, 0.05, 8);
        const hubCapMaterial = new THREE.MeshStandardMaterial({
            color: 0xAAAAAA,        // 浅灰色
            roughness: 0.5,         // 中等粗糙度
            metalness: 0.1,         // 轻微金属感
        });
        
        // 辅助函数：创建单个轮子（包含轮子网格和轮毂盖）
        // 返回 { group: 轮子组（含朝向旋转）, wheelMesh: 轮子网格（用于旋转动画） }
        const createWheel = (x: number, z: number): { group: THREE.Group; wheelMesh: THREE.Mesh } => {
            // 创建轮子组（处理朝向）
            const wheelGroup = new THREE.Group();
            wheelGroup.rotation.z = Math.PI / 2;  // 旋转使轮子滚动方向正确
            wheelGroup.position.set(x, 0.3, z);
            
            // 创建轮子网格（子对象，用于旋转动画）
            const wheelMesh = new THREE.Mesh(wheelGeometry, wheelMaterial);
            wheelGroup.add(wheelMesh);
            
            // 创建轮毂盖（子对象，随轮子一起旋转）
            const hubCap = new THREE.Mesh(hubCapGeometry, hubCapMaterial);
            hubCap.position.z = 0.12;  // 轮毂盖在轮子外侧（Z轴正方向，因为轮子组已旋转）
            wheelGroup.add(hubCap);
            
            // 将轮子组添加到卡丁车
            this.group.add(wheelGroup);
            
            return { group: wheelGroup, wheelMesh: wheelMesh };
        };
        
        // 创建前左轮
        const frontLeft = createWheel(-0.7, 0.7);
        this.frontLeftWheel = frontLeft.wheelMesh;
        
        // 创建前右轮
        const frontRight = createWheel(0.7, 0.7);
        this.frontRightWheel = frontRight.wheelMesh;
        
        // 创建后左轮
        const rearLeft = createWheel(-0.7, -0.7);
        this.rearLeftWheel = rearLeft.wheelMesh;
        
        // 创建后右轮
        const rearRight = createWheel(0.7, -0.7);
        this.rearRightWheel = rearRight.wheelMesh;

        // ===== 构建尾翼（流线型造型） =====
        // 使用扁平的圆角盒子作为尾翼
        const spoilerGeometry = new THREE.BoxGeometry(1.0, 0.1, 0.4);
        const spoilerMaterial = new THREE.MeshStandardMaterial({
            color: 0xcc2222,        // 深红色，与驾驶舱颜色一致
            roughness: 0.4,         // 适中的粗糙度
            metalness: 0.1,         // 轻微金属感
        });
        const spoilerMesh = new THREE.Mesh(spoilerGeometry, spoilerMaterial);
        spoilerMesh.position.set(0, 0.8, -0.9);
        this.group.add(spoilerMesh);
        
        // 尾翼支撑柱（左）
        const pillarGeometry = new THREE.CylinderGeometry(0.05, 0.05, 0.4, 6);
        const pillarMaterial = new THREE.MeshStandardMaterial({
            color: 0x333333,        // 深灰色
            roughness: 0.6,         // 中等粗糙度
            metalness: 0.0,         // 无金属感
        });
        const leftPillar = new THREE.Mesh(pillarGeometry, pillarMaterial);
        leftPillar.position.set(-0.4, 0.6, -0.9);
        this.group.add(leftPillar);
        
        // 尾翼支撑柱（右）
        const rightPillar = new THREE.Mesh(pillarGeometry, pillarMaterial);
        rightPillar.position.set(0.4, 0.6, -0.9);
        this.group.add(rightPillar);

        // ===== 创建彩虹光效灯光（Phase 5） =====
        // 创建点光源用于蘑菇加速和星星无敌时的彩虹光效
        // 初始颜色为红色，更新时循环变化
        this.rainbowLight = new THREE.PointLight(0xFF0000, 0, 5);
        
        // 将灯光放置在卡丁车中心上方
        this.rainbowLight.position.set(0, 1.5, 0);
        
        // 初始时关闭灯光（蘑菇加速或星星无敌时开启）
        this.rainbowLight.intensity = 0;
        
        // 将灯光添加到 Group
        this.group.add(this.rainbowLight);

        // 将Group的位置同步到初始位置
        this.group.position.copy(this._position);
    }

    /**
     * 设置地形高度采样函数
     * 
     * 通过此方法将地形的高度采样函数注入到卡丁车中，
     * 使卡丁车能够根据地形起伏调整自身的Y坐标。
     * 如果不设置此函数，卡丁车将保持在地面高度（Y=0）。
     * 
     * @param sampler - 地形高度采样函数，接收X和Z坐标，返回该位置的地形高度
     */
    public setHeightSampler(sampler: (x: number, z: number) => number): void {
        // 存储地形高度采样函数
        this.heightSampler = sampler;
        
        // ===== 初始化地形高度 =====
        // 在设置采样函数时，立即采样卡丁车当前位置的地形高度，
        // 并将 currentTerrainHeight 和 _position.y 初始化为该高度。
        // 这样做的目的是确保卡丁车在出生时就位于正确的海拔高度，
        // 避免第一帧因 currentTerrainHeight 默认为 0 而出现悬浮或陷入地面的问题。
        this.currentTerrainHeight = sampler(this._position.x, this._position.z);
        
        // 同步卡丁车的Y坐标，使其立即处于正确的地形高度
        this._position.y = this.currentTerrainHeight;
    }

    /**
     * 应用地形表面算法
     * 
     * 在车辆静止阶段（如 321 倒计时期间）手动执行地形跟随，
     * 让车辆立即贴合到地面表面，避免悬在空中。
     * 直接采样当前位置的地形高度并设置Y坐标，与 update() 中的
     * 地形跟随逻辑保持一致（地形高度函数是平滑的正弦波组合，
     * 直接采样即可获得平滑的上下起伏，不需要额外的平滑插值）。
     */
    public applyTerrainHeight(): void {
        if (this.heightSampler) {
            this._position.y = this.heightSampler(this._position.x, this._position.z);
            // 同步Group的位置
            this.group.position.copy(this._position);
        }
    }

    /**
     * 设置地形法线采样函数
     * 
     * 通过此方法将地形的法线采样函数注入到卡丁车中，
     * 使卡丁车能够根据地形表面的倾斜角度调整自身的朝向，
     * 在坡道上行驶时自然地倾斜，而不是始终保持水平。
     * 
     * @param sampler - 地形法线采样函数，接收X和Z坐标，返回该位置的地形法线方向
     */
    public setNormalSampler(sampler: (x: number, z: number) => THREE.Vector3): void {
        // 存储地形法线采样函数
        this.normalSampler = sampler;
    }

    /**
     * 设置表面采样函数
     * 
     * 通过此方法将表面的采样函数注入到卡丁车中，
     * 使卡丁车能够根据所在位置的表面类型调整速度和加速度。
     * 如果不设置此函数，卡丁车将使用默认的沥青表面行为（正常速度）。
     * 
     * @param sampler - 表面采样函数，接收X和Z坐标，返回该位置的表面类型信息
     */
    public setSurfaceSampler(sampler: (x: number, z: number) => SurfaceInfo): void {
        // 存储表面采样函数
        this.surfaceSampler = sampler;
    }

    /**
     * 设置赛道信息采样函数
     * 
     * 通过此方法将赛道的采样函数注入到卡丁车中，
     * 使卡丁车能够检测是否在赛道上以及距赛道中心线的横向距离。
     * 如果不设置此函数，卡丁车将默认始终在赛道上。
     * 
     * @param sampler - 赛道信息采样函数，接收X和Z坐标，返回该位置的赛道信息
     */
    public setTrackInfoSampler(sampler: (x: number, z: number) => TrackInfo): void {
        // 存储赛道信息采样函数
        this.trackInfoSampler = sampler;
    }

    /**
     * 设置粒子系统引用
     * 
     * 通过此方法将粒子系统注入到卡丁车中，
     * 使卡丁车能够发射漂移火焰、加速烟雾/星星、碰撞星星等粒子效果。
     * 如果不设置此引用，卡丁车将跳过所有粒子发射。
     * 
     * @param particleSystem - 粒子系统实例
     */
    public setParticleSystem(particleSystem: ParticleSystem): void {
        // 存储粒子系统引用
        this.particleSystem = particleSystem;
    }

    /**
     * 设置碰撞效果回调函数
     * 
     * 通过此方法将碰撞效果回调函数注入到卡丁车中，
     * 当卡丁车发生边界碰撞时，会调用此回调函数。
     * 回调函数接收碰撞位置作为参数，用于触发外部效果（如屏幕震动）。
     * 
     * @param callback - 碰撞效果回调函数，接收碰撞位置（世界坐标）
     */
    public setCollisionEffectCallback(callback: (position: THREE.Vector3) => void): void {
        // 存储碰撞效果回调函数
        this.collisionEffectCallback = callback;
    }

    /**
     * 设置持有的道具
     * 
     * 当卡丁车收集道具箱时调用，替换当前持有的道具。
     * 每次只能持有一个道具，新道具会替换旧道具。
     * 
     * @param itemType - 要持有的道具类型，或 null 表示清空道具槽
     */
        public setPositionForTest(x: number, z: number): void {
        this._position.set(x, 0, z);
        this.group.position.copy(this._position);
    }

    /**
     * 设置测试用朝向角（偏航角）
     * 
     * 用于测试和调试场景，直接设置卡丁车的朝向角（绕Y轴旋转），
     * 并同步更新 Three.js Group 的旋转，使卡丁车立即面向指定方向。
     * 
     * 注意：此方法仅设置朝向角，不改变卡丁车的位置。
     * 通常与 setPositionForTest 配合使用，用于将卡丁车放置在指定位置并面向指定方向。
     * 
     * @param yaw - 朝向角（弧度），绕Y轴旋转的角度
     *              0 = 面向 +Z 方向
     *              Math.PI / 2 = 面向 +X 方向
     *              Math.PI = 面向 -Z 方向
     *              -Math.PI / 2 = 面向 -X 方向
     */
        public setYawForTest(yaw: number): void {
        // 设置朝向角
        this.yaw = yaw;
        
        // 重置卡丁车的完整朝向：
        // 使用 rotation.set(0, yaw, 0) 将旋转重置为纯绕Y轴的偏航角，
        // 同时清除地形倾斜残留在 X/Z 轴上的旋转分量（UP 方向偏差），
        // 确保卡丁车在重置后正立（UP 方向与世界 Y 轴一致）。
        // 设置 rotation 会同步更新四元数，两者保持一致。
        this.group.rotation.set(0, yaw, 0);
        
        // 取消旋转状态（香蕉皮命中后的旋转效果）
        // 避免重置后卡丁车仍然持续旋转
        this.spinTimer = 0;
        this.isSpinning = false;
    }

    /**
     * 重置比赛相关状态
     * 
     * 在比赛重置/重新开始时调用，清除所有道具效果和状态：
     * 1. 清空持有的道具
     * 2. 取消蘑菇加速、星星无敌、闪电缩小等效果
     * 3. 取消道具轮盘和旋转状态
     * 4. 重置车身颜色（自发光恢复为固有颜色）
     * 5. 重置车身缩放比例（清除缩小效果）
     * 6. 重置速度为 0（重新开始时车辆完全静止）
     */
    public resetRaceState(): void {
        // 重置速度（重新开始时所有车辆完全静止）
        this._speed = 0;
        
        // 清空持有的道具
        this.heldItem = null;
        
        // 取消蘑菇加速
        this.mushroomBoostTimer = 0;
        this.mushroomBoostActive = false;
        
        // 取消星星无敌
        this.starTimer = 0;
        this.starActive = false;
        
        // 取消闪电缩小（计时器、激活状态和缩放比例）
        this.shrinkTimer = 0;
        this.shrinkActive = false;
        this.currentShrinkScale = 1.0;
        
        // 取消道具轮盘
        this.isItemRolling = false;
        this.itemRollTimer = 0;
        
        // 取消旋转状态
        this.spinTimer = 0;
        this.isSpinning = false;
        
        // 重置彩虹光效计时器
        this.rainbowTime = 0;
        this.rainbowTrailTimer = 0;
        
        // 重置车身颜色：调用 resetRainbowGlowVisuals() 将车身材质的
        // 自发光颜色和强度恢复为默认值（黑色/0），并关闭彩虹灯光，
        // 使车身恢复到固有的颜色。此时蘑菇/星星标志已全部清除，
        // 不会触发其内部的"仍有效果在激活"保护。
        this.resetRainbowGlowVisuals();
        
        // 重置车身缩放比例（清除缩小效果）
        this.group.scale.set(1, 1, 1);
    }

    /**
     * 设置性能倍率（速度倍率和加速度倍率）
     * 
     * 用于 AI 难度平衡（Phase 7）：
     * - AI 卡丁车通过此方法设置比玩家略低的性能参数
     * - 速度倍率控制最大速度（例如 0.95 = 玩家速度的 95%）
     * - 加速度倍率控制加速度（例如 0.9 = 玩家加速度的 90%）
     * 
     * 倍率范围限制在 0.5-1.5 之间，防止极端值导致游戏失衡。
     * 玩家卡丁车不调用此方法，保持默认值 1.0（原始性能）。
     * 
     * 注意：加速区域（Boost Zone）、涡轮加速（Turbo Boost）、
     * 蘑菇加速（Mushroom）和星星加速（Star）的最大速度计算
     * 使用基础最大速度（maxForwardSpeed），不受速度倍率影响，
     * 因此这些加速效果仍然可以超过倍率限制后的最大速度。
     * 
     * @param speedMultiplier - 速度倍率（0.5-1.5，默认 1.0）
     * @param accelerationMultiplier - 加速度倍率（0.5-1.5，默认 1.0）
     */
    public setPerformanceMultipliers(speedMultiplier: number, accelerationMultiplier: number): void {
        // 设置速度倍率（限制在 0.5-1.5 范围内）
        this.speedMultiplier = Math.max(0.5, Math.min(1.5, speedMultiplier));
        
        // 设置加速度倍率（限制在 0.5-1.5 范围内）
        this.accelerationMultiplier = Math.max(0.5, Math.min(1.5, accelerationMultiplier));
    }

    /**
     * 车辆碰撞 - 位置分离
     * 
     * 将卡丁车沿世界 X/Z 方向移动指定偏移，并同步 Three.js 网格位置。
     * 用于车辆之间的碰撞重叠解决（将相撞的两辆车推开）。
     * 位置偏移会保留到下一帧，因为 update() 是在当前位置上累加位移。
     * 
     * @param dx - X 方向位移量（单位）
     * @param dz - Z 方向位移量（单位）
     */
    public nudgePosition(dx: number, dz: number): void {
        this._position.x += dx;
        this._position.z += dz;
        this.group.position.copy(this._position);
    }

    /**
     * 车辆碰撞 - 速度调整
     * 
     * 在当前速度基础上增加（或减少）指定速度增量。
     * 用于车辆碰撞后的速度传递：
     * - 被后方撞击的车辆获得正向速度增量（被顶出）
     * - 撞击前方车辆的车辆获得负向速度增量（减速）
     * 
     * @param delta - 速度增量（单位/秒），负值表示减速
     */
    public adjustSpeed(delta: number): void {
        this._speed += delta;
    }


    public setItem(itemType: ItemType | null): void {
        // 设置持有的道具类型
        this.heldItem = itemType;
    }

    /**
     * 获取当前持有的道具类型
     * 
     * @returns {ItemType | null} 当前持有的道具类型，或 null 表示空道具槽
     */
    public getHeldItem(): ItemType | null {
        // 轮盘进行中时，不持有任何道具
        if (this.isItemRolling) {
            return null;
        }
        return this.heldItem;
    }

    /**
     * 使用当前持有的道具
     * 
     * 根据道具类型执行不同的效果：
     * - Mushroom：激活蘑菇加速（3秒速度加成 + 彩虹光效）
     * - Star：激活星星无敌（5秒无敌 + 彩虹拖尾 + 速度加成）
     * - GreenShell：由 Game 类处理（创建投射物）
     * - BananaPeel：由 Game 类处理（放置香蕉皮）
     * - RedShell：由 Game 类处理（创建追踪投射物）
     * - BlueShell：由 Game 类处理（创建飞行投射物）
     * - Lightning：由 Game 类处理（缩小所有对手）
     * 
     * 使用后清空道具槽。
     * 
     * @returns {ItemType | null} 使用的道具类型，如果无道具则返回 null
     */
    public useItem(): ItemType | null {
        // 轮盘进行中时，无法使用道具
        if (this.isItemRolling) {
            return null;
        }
        
        // 如果无道具，返回 null
        if (this.heldItem === null) {
            return null;
        }
        
        // 保存使用的道具类型
        const usedItem = this.heldItem;
        
        // 清空道具槽
        this.heldItem = null;
        
        // 根据道具类型执行效果
        switch (usedItem) {
            case ItemType.Mushroom:
                // 激活蘑菇加速
                this.activateMushroomBoost();
                break;
            case ItemType.Star:
                // 激活星星无敌
                this.activateStar();
                break;
            case ItemType.GreenShell:
            case ItemType.RedShell:
            case ItemType.BlueShell:
            case ItemType.BananaPeel:
            case ItemType.Lightning:
                // 这些道具由 Game 类处理（创建投射物、放置香蕉皮、缩小对手）
                // 这里只清空道具槽
                break;
        }
        
        // 返回使用的道具类型
        return usedItem;
    }

    /**
     * 激活蘑菇加速
     * 
     * 蘑菇道具效果：
     * 1. 3秒速度加成（最大速度和加速度提升）
     * 2. 彩虹光效（点光源颜色循环变化）
     */
    private activateMushroomBoost(): void {
        // 设置蘑菇加速计时器
        this.mushroomBoostTimer = MUSHROOM_BOOST_DURATION;
        
        // 激活蘑菇加速
        this.mushroomBoostActive = true;
        
        // 重置彩虹光效计时器
        this.rainbowTime = 0;
        
        // 开启彩虹灯光（如果星星未激活，使用蘑菇的灯光强度）
        if (this.rainbowLight && !this.starActive) {
            this.rainbowLight.intensity = 2.0;
        }
    }

    /**
     * 激活星星无敌
     * 
     * 星星道具效果：
     * 1. 5秒无敌状态（免疫香蕉皮、龟壳、闪电）
     * 2. 速度加成（最大速度和加速度提升）
     * 3. 彩虹光效（比蘑菇更强）
     * 4. 彩虹拖尾（发射彩虹色粒子）
     */
    public activateStar(): void {
        // 设置星星无敌计时器
        this.starTimer = this.starDuration;
        
        // 激活星星无敌
        this.starActive = true;
        
        // 重置彩虹光效计时器
        this.rainbowTime = 0;
        
        // 重置彩虹拖尾计时器
        this.rainbowTrailTimer = 0;
        
        // 开启彩虹灯光（使用更强的星星灯光强度）
        if (this.rainbowLight) {
            this.rainbowLight.intensity = this.starLightIntensity;
        }
    }

    /**
     * 更新星星无敌状态
     * 
     * 每帧调用，处理：
     * 1. 减少星星无敌计时器
     * 2. 应用速度加成（加速度加成 × 效果因子）
     * 3. 更新彩虹光效颜色循环
     * 4. 发射彩虹拖尾粒子
     * 5. 计时器归零时结束无敌状态
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateStar(deltaTime: number): void {
        // 如果星星无敌未激活，直接返回
        if (!this.starActive) {
            return;
        }
        
        // 如果星星无敌计时器大于0，应用效果
        if (this.starTimer > 0) {
            // 减少星星无敌计时器
            this.starTimer -= deltaTime;
            
            // 计算加速效果因子（随计时器衰减而减弱）
            const boostFactor = this.starTimer / this.starDuration;
            
            // 应用星星加速（加速度加成 × 效果因子）
            this._speed += this.starAccelerationBonus * boostFactor * deltaTime;
            
            // 更新彩虹光效颜色循环
            this.updateRainbowGlow(deltaTime);
            
            // 发射彩虹拖尾粒子
            this.emitRainbowTrail(deltaTime);
            
            // 如果计时器减到0，无敌状态结束
            if (this.starTimer <= 0) {
                this.starTimer = 0;
                this.starActive = false;
                
                // 重置彩虹光效（关闭灯光并恢复车身固有颜色）
                this.resetRainbowGlowVisuals();
            }
        }
    }

    /**
     * 发射彩虹拖尾粒子
     * 
     * 星星无敌激活期间，每帧从卡丁车后方发射彩虹色粒子。
     * 使用粒子系统的 emitStars 方法，配合彩虹光效产生多彩效果。
     * 
     * 实现方式：
     * 1. 控制发射频率（每 0.05 秒发射一次）
     * 2. 从卡丁车后方位置发射粒子
     * 3. 使用 emitStars 发射星形粒子
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private emitRainbowTrail(deltaTime: number): void {
        // 如果未设置粒子系统，跳过发射
        if (!this.particleSystem) {
            return;
        }
        
        // 累加彩虹拖尾计时器
        this.rainbowTrailTimer += deltaTime;
        
        // 如果未达到发射间隔，跳过本次发射
        if (this.rainbowTrailTimer < this.rainbowTrailInterval) {
            return;
        }
        
        // 重置彩虹拖尾计时器
        this.rainbowTrailTimer = 0;
        
        // 获取卡丁车的前进方向
        const forward = this.getForwardDirection();
        
        // 计算发射位置（卡丁车后方）
        const emitPos = new THREE.Vector3(
            this._position.x - forward.x * 1.2,
            this._position.y + 0.3,
            this._position.z - forward.z * 1.2
        );
        
        // 发射星形粒子（每帧2个，形成连续的拖尾效果）
        this.particleSystem.emitStars(emitPos, 2);
    }

    /**
     * 应用闪电缩小
     * 
     * 当被闪电击中时调用：
     * 1. 设置缩小计时器
     * 2. 激活缩小状态
     * 3. 卡丁车缩小到一半大小
     * 4. 速度降低
     */
    public applyShrink(): void {
        // 如果处于无敌状态，免疫闪电效果
        if (this.isInvincible) {
            return;
        }
        
        // 设置缩小计时器
        this.shrinkTimer = this.shrinkDuration;
        
        // 激活缩小状态
        this.shrinkActive = true;
    }

    /**
     * 更新闪电缩小状态
     * 
     * 每帧调用，处理：
     * 1. 减少缩小计时器
     * 2. 平滑过渡缩放比例
     * 3. 计时器归零时恢复原始大小
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateShrink(deltaTime: number): void {
        // 如果缩小未激活且缩放比例已恢复为 1.0，直接返回
        if (!this.shrinkActive && Math.abs(this.currentShrinkScale - 1.0) < 0.01) {
            return;
        }
        
        // 如果缩小计时器大于0，应用缩小效果
        if (this.shrinkTimer > 0) {
            // 减少缩小计时器
            this.shrinkTimer -= deltaTime;
            
            // 如果计时器减到0，缩小状态结束
            // 注意：这里只关闭状态标记，恢复缩放比例的过渡在下方继续执行，
            // 确保缩放比例能平滑过渡回 1.0（原实现中提前 return 导致恢复分支永远无法执行）
            if (this.shrinkTimer <= 0) {
                this.shrinkTimer = 0;
                this.shrinkActive = false;
            }
        }
        
        // 计算目标缩放比例（缩小状态为 shrinkScale，正常状态为 1.0）
        const targetScale = this.shrinkActive ? this.shrinkScale : 1.0;
        
        // 使用指数平滑插值过渡缩放比例
        // 公式：current + (target - current) * (1 - exp(-speed * deltaTime))
        const alpha = 1 - Math.exp(-this.shrinkLerpSpeed * deltaTime);
        this.currentShrinkScale += (targetScale - this.currentShrinkScale) * alpha;
        
        // 如果缩放比例接近1.0，直接设置为1.0
        if (Math.abs(this.currentShrinkScale - 1.0) < 0.01) {
            this.currentShrinkScale = 1.0;
        }
    }

    /**
     * 开始旋转（被香蕉皮击中）
     * 
     * 香蕉皮效果：
     * 1. 卡丁车快速旋转（无法控制移动）
     * 2. 持续约1.5秒
     * 3. 星星粒子效果由 ParticleSystem 处理
     * 
     * 如果处于无敌状态，免疫香蕉皮效果。
     */
    public startSpin(): void {
        // 如果处于无敌状态，免疫香蕉皮效果
        if (this.isInvincible) {
            return;
        }
        
        // 设置旋转计时器
        this.spinTimer = BANANA_SPIN_DURATION;
        
        // 标记为正在旋转
        this.isSpinning = true;
    }

    /**
     * 开始道具轮盘
     * 
     * 当卡丁车收集道具箱时调用，启动道具轮盘动画：
     * 1. HUD 循环显示所有道具类型
     * 2. 持续3秒后随机确认一个道具
     * 3. 轮盘期间无法使用道具
     */
    public startItemRoll(): void {
        // 设置轮盘激活状态
        this.isItemRolling = true;
        
        // 设置轮盘计时器
        this.itemRollTimer = this.itemRollDuration;
        
        // 清空当前持有的道具（轮盘期间不持有任何道具）
        this.heldItem = null;
    }

    /**
     * 更新道具轮盘
     * 
     * 每帧调用，减少轮盘计时器。
     * 当计时器归零时，随机确认一个道具并结束轮盘。
     * 
     * @param deltaTime - 帧间隔时间（秒）
     * @returns {boolean} 轮盘是否结束（true 表示轮盘结束，道具已确认）
     */
    public updateItemRoll(deltaTime: number): boolean {
        // 如果轮盘未激活，直接返回 false
        if (!this.isItemRolling) {
            return false;
        }
        
        // 减少轮盘计时器
        this.itemRollTimer -= deltaTime;
        
        // 如果计时器归零，确认道具
        if (this.itemRollTimer <= 0) {
            this.itemRollTimer = 0;
            this.isItemRolling = false;
            return true;  // 轮盘结束
        }
        
        // 轮盘仍在进行中
        return false;
    }

    /**
     * 确认道具轮盘结果
     * 
     * 当轮盘结束时调用，将随机生成的道具设置为持有的道具。
     * 
     * @param itemType - 轮盘确认的道具类型
     */
    public confirmItemRoll(itemType: ItemType): void {
        // 设置持有的道具
        this.heldItem = itemType;
        
        // 轮盘已结束
        this.isItemRolling = false;
        this.itemRollTimer = 0;
    }

    /**
     * 获取是否正在道具轮盘
     * 
     * @returns {boolean} 是否正在道具轮盘（HUD 循环显示道具）
     */
    public get isItemRollingActive(): boolean {
        return this.isItemRolling;
    }

    /**
     * 获取是否正在旋转
     * 
     * @returns {boolean} 是否正在旋转（被香蕉皮击中）
     */
    public get isSpinActive(): boolean {
        return this.isSpinning;
    }

    /**
     * 获取蘑菇加速是否激活
     * 
     * @returns {boolean} 蘑菇加速是否激活
     */
    public get isMushroomBoostActive(): boolean {
        return this.mushroomBoostActive;
    }

    /**
     * 获取是否处于无敌状态
     * 
     * 当星星无敌激活且计时器大于0时返回 true。
     * 无敌状态下免疫香蕉皮、龟壳、闪电等负面效果。
     * 
     * @returns {boolean} 是否处于无敌状态
     */
    public get isInvincible(): boolean {
        return this.starActive && this.starTimer > 0;
    }

    /**
     * 获取是否处于缩小状态
     * 
     * 当闪电缩小激活且计时器大于0时返回 true。
     * 缩小状态下卡丁车缩小到一半大小，速度降低。
     * 
     * @returns {boolean} 是否处于缩小状态
     */
    public get isShrunk(): boolean {
        return this.shrinkActive && this.shrinkTimer > 0;
    }

    /**
     * 获取星星无敌剩余时间
     * 
     * 用于 HUD 显示星星无敌的剩余持续时间。
     * 
     * @returns {number} 星星无敌剩余时间（秒），未激活时返回 0
     */
    public get starRemainingTime(): number {
        return this.starActive ? this.starTimer : 0;
    }

    /**
     * 获取闪电缩小剩余时间
     * 
     * 用于 HUD 显示闪电缩小的剩余持续时间。
     * 
     * @returns {number} 闪电缩小剩余时间（秒），未激活时返回 0
     */
    public get shrinkRemainingTime(): number {
        return this.shrinkActive ? this.shrinkTimer : 0;
    }

    /**
     * 检查卡丁车是否可以被道具击中
     * 
     * 当处于无敌状态时返回 false，表示免疫所有负面道具效果。
     * 用于 Game 类判断是否对卡丁车应用香蕉皮、龟壳、闪电等效果。
     * 
     * @returns {boolean} 是否可以被道具击中（true = 可以，false = 无敌免疫）
     */
    public canBeHitByItems(): boolean {
        // 无敌状态下免疫所有负面道具效果
        return !this.isInvincible;
    }

    /**
     * 更新卡丁车状态
     * 在每一帧调用，处理输入并更新位置和旋转
     * 
     * @param deltaTime - 上一帧到当前帧的时间间隔（秒），用于帧率无关的移动
     * @param input - 当前帧的输入状态
     */
    public update(deltaTime: number, input: KartInput): void {
        // 防御性检查：如果deltaTime为0或负数，跳过更新
        // 这可以防止在暂停或异常情况下出现除零或反向移动
        if (deltaTime <= 0) {
            return;
        }

        // 累加动画时间（用于弹跳效果）
        this.animationTime += deltaTime;

        // ===== 第一步：查询表面类型信息 =====
        // 在更新位置之前，先查询卡丁车当前位置的表面类型信息
        // 这样速度修正可以在本帧的移动计算中生效
        this.querySurface();

        // ===== 第二步：查询赛道信息 =====
        // 在更新位置之前，先查询卡丁车当前位置的赛道信息
        // 这样边界碰撞检测可以在本帧的移动计算中生效
        this.queryTrackInfo();

        // ===== 第三步：处理边界碰撞 =====
        // 如果卡丁车不在赛道上，应用碰撞效果（减速、反弹、粒子效果）
        this.handleBoundaryCollision(deltaTime);

        // ===== 第四步：处理加速和刹车 =====
        // 根据表面类型计算有效的加速度和最大速度
        // 草地和沙地会降低加速度和最大速度，使卡丁车明显减速
                let effectiveAcceleration = this.baseAcceleration * this.currentSpeedMultiplier * this.accelerationMultiplier;
        let effectiveMaxSpeed = this.maxForwardSpeed * this.currentSpeedMultiplier * this.speedMultiplier;
        
        // 如果处于缩小状态，进一步降低加速度和最大速度
        if (this.isShrunk) {
            effectiveAcceleration *= this.shrinkSpeedMultiplier;
            effectiveMaxSpeed *= this.shrinkSpeedMultiplier;
        }

        if (!this.isSpinning && input.isAccelerating) {
            // 加速：速度增加，但不超过有效最大速度
            this._speed += effectiveAcceleration * deltaTime;
        } else if (!this.isSpinning && input.isBraking) {
            if (this.speed > 0) {
                // 前进时刹车：快速减速
                this._speed -= this.brakingDeceleration * deltaTime;
                // 防止减速过头变成倒车（除非继续按住刹车）
                if (this._speed < 0) {
                    this._speed = 0;
                }
            } else {
                // 静止或倒车时：继续倒车加速
                this._speed -= this.baseAcceleration * 0.5 * deltaTime;
            }
        } else {
            // 没有输入时：自然减速
            if (this.speed > 0) {
                // 前进时自然减速
                this._speed -= this.naturalDeceleration * deltaTime;
                if (this._speed < 0) {
                    this._speed = 0;
                }
            } else if (this.speed < 0) {
                // 倒车时自然减速（向零靠近）
                this._speed += this.naturalDeceleration * deltaTime;
                if (this._speed > 0) {
                    this._speed = 0;
                }
            }
        }

        // ===== 第四步加强：应用沙地额外拖拽 =====
        // 在沙地上，卡丁车持续受到额外的拖拽阻力
        // 即使按住加速键也会被明显拖慢，强化沙地减速手感
        if (this.currentSurfaceType === SurfaceType.Sand) {
            if (this._speed > 0) {
                this._speed -= this.sandDragDeceleration * deltaTime;
                if (this._speed < 0) {
                    this._speed = 0;
                }
            } else if (this._speed < 0) {
                this._speed += this.sandDragDeceleration * deltaTime;
                if (this._speed > 0) {
                    this._speed = 0;
                }
            }
        }

        // ===== 第五步：处理加速区域效果 =====
        // 如果卡丁车在加速区域内，应用额外的加速度
        // 加速效果在离开加速区域后逐渐衰减
        this.updateBoost(deltaTime);

        // ===== 第六步：处理漂移状态机 =====
        // 根据输入和速度状态更新漂移状态
        // 漂移会降低速度，但释放时提供涡轮加速
        this.updateDrift(deltaTime, input);

        // ===== 第七步：处理涡轮加速衰减 =====
        // 漂移释放后的涡轮加速效果随时间衰减
        this.updateTurboBoost(deltaTime);

        // ===== 处理蘑菇加速衰减 =====
        // 蘑菇道具提供的速度加成随时间衰减
        this.updateMushroomBoost(deltaTime);
        
        // ===== 处理星星无敌状态 =====
        // 星星道具提供的无敌状态、速度加成和彩虹拖尾
        this.updateStar(deltaTime);
        
        // ===== 处理闪电缩小状态 =====
        // 闪电道具提供的缩小状态和速度降低
        this.updateShrink(deltaTime);
        
        // ===== 处理旋转状态 =====
        // 被香蕉皮击中后的旋转效果
        this.updateSpin(deltaTime);

        // ===== 第八步：限制速度范围 =====
        // 使用Math.min和Math.max确保速度在合法范围内
        // 如果正在加速，最大速度可以超过正常最大速度
        // 如果正在涡轮加速，最大速度可以进一步超过
        let maxSpeed = effectiveMaxSpeed;
        
        if (this.boostActive) {
            maxSpeed = this.maxForwardSpeed * this.boostMaxSpeedMultiplier;
        }
        
        if (this.turboBoostTimer > 0) {
            maxSpeed = Math.max(maxSpeed, this.maxForwardSpeed * this.turboBoostMaxSpeedMultiplier);
        }
        
        if (this.mushroomBoostActive) {
            maxSpeed = Math.max(maxSpeed, this.maxForwardSpeed * this.mushroomMaxSpeedMultiplier);
        }
        
        if (this.starActive) {
            maxSpeed = Math.max(maxSpeed, this.maxForwardSpeed * this.starMaxSpeedMultiplier);
        }
        
        // 沙地最高速度硬上限：无论是否处于加速带/涡轮/蘑菇/星星加速状态，
        // 沙地都会严格限制最高速度，确保高速进入沙地时立即明显减速
        if (this.currentSurfaceType === SurfaceType.Sand) {
            maxSpeed = Math.min(maxSpeed, effectiveMaxSpeed);
        }
        
        // 缩小状态下，最大速度不能超过缩小后的有效最大速度
        if (this.isShrunk) {
            maxSpeed = Math.min(maxSpeed, this.maxForwardSpeed * this.shrinkSpeedMultiplier);
        }
        
        this._speed = Math.max(this.maxReverseSpeed, Math.min(maxSpeed, this._speed));

        // ===== 第九步：处理转向 =====
        // 计算转向输入（左为+1，右为-1，无输入为0）
        // 注意：由于相机位于卡丁车后方朝前看，从相机视角观察：
        // 世界坐标的 -X 方向是相机的右侧，+X 方向是相机的左侧
        // 因此按下左键应让卡丁车转向 +X（steeringInput = +1），
        // 按下右键应让卡丁车转向 -X（steeringInput = -1）
        let steeringInput = 0;
        // 旋转状态下忽略转向输入
        if (!this.isSpinning) {
            // 优先使用模拟量转向输入（AI 等调用方提供），支持比例转向
            if (input.steeringAmount !== undefined && input.steeringAmount !== 0) {
                steeringInput = Math.max(-1, Math.min(1, input.steeringAmount));
            } else if (input.isSteeringLeft) {
                steeringInput = 1;
            } else if (input.isSteeringRight) {
                steeringInput = -1;
            }
        }

        // ===== 漂移方向控制约束 =====
        // 漂移时，转向输入被锁定为漂移方向，
        // 即使玩家短暂松开转向键，卡丁车仍会继续沿漂移方向转弯，
        // 直到漂移完全释放。这创造了经典的漂移操控感：
        // 漂移一旦开始，卡丁车会保持固定的转弯弧线。
        if (this.isDrifting) {
            steeringInput = this.driftDirection;
        }

        // ===== 转向平滑 =====
        // 使用指数平滑过渡转向输入，避免突然的急转弯
        // 平滑系数越大，转向响应越慢
        // 通过 Math.min(1, ...) 确保帧率无关（60fps 基准）
        // AI 模拟量输入（steeringAmount）使用更高的响应速率，
        // 大幅提升 AI 的操控频率，让转向及时跟上 waypoint 方向、修正偏航
        const isAnalogSteering = input.steeringAmount !== undefined;
        const effectiveSmoothing = isAnalogSteering ? this.aiSteeringResponse : this.steeringSmoothing;
        this.currentSteeringInput += (steeringInput - this.currentSteeringInput) * Math.min(1, effectiveSmoothing * 60 * deltaTime);
        steeringInput = this.currentSteeringInput;

        // 转向有效性计算（反向于速度）：
        // 1. 速度越慢，转弯幅度越大；速度越快，转弯幅度越小
        //    转向倍率与速度呈线性关系：静止时为 1.0，
        //    最高速时下降到 maxSpeedSteeringMultiplier（0.4），
        //    超出最高速（加速带/涡轮等）时保持该下限
        // 2. 倒车时转向效果减弱（乘以reverseSteeringMultiplier）
        // 3. 倒车时转向方向反转（乘以-1）
        const speedRatio = Math.abs(this._speed) / this.maxForwardSpeed;
        let steeringMultiplier = Math.max(
            this.maxSpeedSteeringMultiplier,
            1 - (1 - this.maxSpeedSteeringMultiplier) * speedRatio
        );
        
        if (this._speed < 0) {
            // 倒车时：转向效果减弱且方向反转
            steeringMultiplier *= this.reverseSteeringMultiplier;
            steeringInput *= -1;
        }

        // 应用转向：更新朝向角
        this.yaw += steeringInput * this.steeringSpeed * steeringMultiplier * deltaTime;

        // ===== 第十步：更新位置 =====
        // 获取前进方向向量
        const forward = this.getForwardDirection();
        
        // 根据速度和时间更新位置
        // 注意：速度乘以deltaTime得到位移量
        this._position.x += forward.x * this._speed * deltaTime;
        this._position.z += forward.z * this._speed * deltaTime;

        // ===== 地形跟随 =====
        // 如果设置了地形高度采样函数，则根据卡丁车当前位置获取地形高度
        if (this.heightSampler) {
            // 直接采样卡丁车当前位置的地形高度并设置Y坐标
            // 地形高度函数是平滑的正弦波组合（C∞连续），
            // 直接采样即可获得平滑的上下起伏，不需要额外的平滑插值。
            this._position.y = this.heightSampler(this._position.x, this._position.z);
        }

        // 同步Group的位置
        this.group.position.copy(this._position);

        // ===== 同步Group的旋转 =====
        // 如果设置了地形法线采样函数，则根据地形法线调整卡丁车的倾斜角度
        if (this.normalSampler) {
            // 采样卡丁车当前位置的地形法线
            const terrainNormal = this.normalSampler(this._position.x, this._position.z);
            
            // 创建从世界Y轴到地形法线的旋转四元数
            const upVector = new THREE.Vector3(0, 1, 0);
            const tiltQuaternion = new THREE.Quaternion().setFromUnitVectors(upVector, terrainNormal);
            
            // 创建偏航旋转四元数（绕世界Y轴旋转）
            const yawQuaternion = new THREE.Quaternion().setFromAxisAngle(
                new THREE.Vector3(0, 1, 0),
                this.yaw
            );
            
            // 组合旋转：先偏航（朝向），再倾斜（贴合地形）
            // 注意乘法顺序：tilt * yaw（先应用 yaw，后应用 tilt）
            // - 先绕世界Y轴偏航：朝上方向(0,1,0)保持不变
            // - 再将朝上方向旋转到地面法线：车辆朝上方向与地面法线完全一致
            // 若顺序颠倒为 yaw * tilt，偏航会绕世界Y轴旋转已经倾斜的车身，
            // 导致车辆朝上方向被偏航角"拧开"，偏离地面法线
            const targetQuaternion = tiltQuaternion.multiply(yawQuaternion);
            
            // 使用球面线性插值（slerp）平滑过渡到目标旋转
            const rotationLerpSpeed = 10;
            const rotationAlpha = 1 - Math.exp(-rotationLerpSpeed * deltaTime);
            this.group.quaternion.slerp(targetQuaternion, rotationAlpha);
        } else {
            // 没有法线采样函数时，仅应用偏航旋转
            this.group.rotation.y = this.yaw;
        }

                        // ===== 第十一步：轮子旋转动画 =====
        // 根据当前速度旋转轮子，速度越快轮子转得越快
        // 轮子网格是轮子组（rotation.z = PI/2）的子对象，
        // 因此轮子网格的局部Y轴与轮轴方向对齐（世界X轴方向），
        // 旋转 rotation.y 即可正确模拟轮子滚动。
        // 旋转量 = 速度 × 时间 / 轮子半径（0.3）
        const wheelSpin = this._speed * deltaTime / 0.3;
        this.frontLeftWheel.rotation.y += wheelSpin;
        this.frontRightWheel.rotation.y += wheelSpin;
        this.rearLeftWheel.rotation.y += wheelSpin;
        this.rearRightWheel.rotation.y += wheelSpin;

        // ===== 第十二步：应用视觉动效 =====
        this.updateVisualEffects(deltaTime, steeringInput);
    }

    /**
     * 查询表面类型信息
     * 
     * 使用表面采样函数查询卡丁车当前位置的表面类型信息，
     * 并更新当前表面类型和速度倍率。
     * 如果未设置表面采样函数，使用默认的沥青表面行为。
     */
    private querySurface(): void {
        // 如果未设置表面采样函数，使用默认的沥青表面行为
        if (!this.surfaceSampler) {
            this.currentSurfaceType = SurfaceType.Asphalt;
            this.currentSpeedMultiplier = 1.0;
            return;
        }
        
        // 查询卡丁车当前位置的表面类型信息
        const surfaceInfo = this.surfaceSampler(this._position.x, this._position.z);
        
        // 更新当前表面类型
        this.currentSurfaceType = surfaceInfo.type;
        
        // 更新当前速度倍率
        this.currentSpeedMultiplier = surfaceInfo.speedMultiplier;
    }

    /**
     * 查询赛道信息
     * 
     * 使用赛道信息采样函数查询卡丁车当前位置的赛道信息，
     * 并更新当前是否在赛道上以及横向距离。
     * 如果未设置赛道信息采样函数，默认始终在赛道上。
     */
    private queryTrackInfo(): void {
        // 如果未设置赛道信息采样函数，默认始终在赛道上
        if (!this.trackInfoSampler) {
            this.isOnTrack = true;
            this.lateralDistance = 0;
            return;
        }
        
        // 查询卡丁车当前位置的赛道信息
        const trackInfo = this.trackInfoSampler(this._position.x, this._position.z);
        
        // 更新是否在赛道上
        this.isOnTrack = trackInfo.isOnTrack;
        
        // 更新横向距离
        this.lateralDistance = trackInfo.lateralDistance;
    }

    /**
     * 处理边界碰撞
     * 
     * 当卡丁车不在赛道上时：
     * 1. 显著减速（乘以碰撞减速倍率）
     * 2. 向赛道中心反弹（根据横向距离的方向）
     * 3. 触发碰撞效果回调（如屏幕震动）
     * 4. 发射撞击星星粒子
     * 5. 设置碰撞冷却时间，防止重复触发
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private handleBoundaryCollision(deltaTime: number): void {
        // 减少碰撞冷却时间
        if (this.collisionCooldown > 0) {
            this.collisionCooldown -= deltaTime;
            if (this.collisionCooldown < 0) {
                this.collisionCooldown = 0;
            }
        }
        
        // 如果卡丁车在赛道上，不处理碰撞
        if (this.isOnTrack) {
            return;
        }
        
        // ===== 第二步：触发碰撞效果 =====
        // 如果碰撞冷却时间已结束，触发碰撞效果
        if (this.collisionCooldown <= 0) {
            // 设置碰撞冷却时间
            this.collisionCooldown = this.collisionCooldownDuration;
            
            // ===== 显著减速 =====
            // 仅在碰撞事件触发时（冷却时间结束时）应用一次速度衰减，
            // 避免在草地上每帧都减速导致卡丁车完全无法前进。
            // 反弹效果仍然每帧应用，但速度衰减只在碰撞事件发生时生效一次。
            this._speed *= this.collisionSpeedMultiplier;
            
            // 触发碰撞效果回调（如屏幕震动）
            if (this.collisionEffectCallback) {
                this.collisionEffectCallback(this._position.clone());
            }
            
            // 发射撞击星星粒子
            if (this.particleSystem) {
                // 在卡丁车位置发射撞击星星
                this.particleSystem.emitImpactStars(this._position, 12);
            }
        }
    }

    /**
     * 更新加速区域效果
     * 
     * 处理加速区域的检测和加速效果的衰减：
     * 1. 如果卡丁车在加速区域内，设置 boostActive 为 true，并重置加速计时器
     * 2. 如果卡丁车不在加速区域内，但加速计时器大于0，加速效果逐渐衰减
     * 3. 如果加速计时器小于等于0，加速效果完全结束
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateBoost(deltaTime: number): void {
        // 检查卡丁车是否在加速区域内
        let inBoostZone = false;
        
        // 如果设置了表面采样函数，查询当前位置的表面信息
        if (this.surfaceSampler) {
            const surfaceInfo = this.surfaceSampler(this._position.x, this._position.z);
            
            // 检查表面信息中是否包含加速区域
            if (surfaceInfo.boostZone && surfaceInfo.boostZone.isActive) {
                inBoostZone = true;
            }
        }
        
        if (inBoostZone) {
            // 在加速区域内：激活加速效果，重置加速计时器
            this.boostActive = true;
            this.boostTimer = this.boostDuration;
            
            // 应用加速加速度
            // 加速加速度是固定的，不受表面速度倍率影响
            // 这样即使在草地上进入加速区域，也能获得明显的加速效果
            this._speed += this.boostAcceleration * deltaTime;
        } else if (this.boostTimer > 0) {
            // 不在加速区域内，但加速效果还在衰减中
            // 减少加速计时器
            this.boostTimer -= deltaTime;
            
            // 在衰减期间，仍然应用部分加速效果
            // 加速效果随计时器衰减而减弱，实现平滑过渡
            const boostFactor = this.boostTimer / this.boostDuration;
            this._speed += this.boostAcceleration * boostFactor * deltaTime;
            
            // 如果计时器减到0，加速效果完全结束
            if (this.boostTimer <= 0) {
                this.boostTimer = 0;
                this.boostActive = false;
            }
        } else {
            // 不在加速区域内，且加速效果已结束
            this.boostActive = false;
            this.boostTimer = 0;
        }
    }

    /**
     * 更新漂移状态机
     * 
     * 漂移状态机逻辑：
     * 1. 触发条件：按住左/右转向键且速度绝对值 > driftMinSpeed
     *    - 支持前进时漂移（正速度）
     *    - 支持刹车减速时漂移（速度从正变负的过程中）
     *    - 支持倒车时漂移（负速度）
     * 2. 阶段1（蓝色）：漂移开始时立即进入，发射蓝色火焰粒子
     * 3. 阶段2（红色）：持续漂移超过 redDriftTime 后进入，发射红色火焰粒子
     * 4. 漂移方向控制约束：漂移时转向输入被锁定为漂移方向
     * 5. 释放：松开转向键时漂移结束，根据充能等级提供涡轮加速
     * 
     * @param deltaTime - 帧间隔时间（秒）
     * @param input - 当前帧的输入状态
     */
    private updateDrift(deltaTime: number, input: KartInput): void {
        // 计算转向输入（左为+1，右为-1）
        let steeringInput = 0;
        if (input.isSteeringLeft) {
            steeringInput = 1;
        } else if (input.isSteeringRight) {
            steeringInput = -1;
        }
        
        // 判断是否满足漂移触发条件
        // 条件：有转向输入 + 速度绝对值超过最低漂移速度
        // 支持前进、刹车减速、倒车时触发漂移
        // 使用 Math.abs 确保前进（正速度）和倒车（负速度）都能触发漂移
        const canDrift = steeringInput !== 0 && Math.abs(this._speed) > this.driftMinSpeed;
        
        if (canDrift && !this.isDrifting) {
            // ===== 开始漂移 =====
            this.isDrifting = true;
            this.driftState = DriftState.Blue;  // 阶段1：蓝色火焰
            this.driftChargeTimer = 0;
            this.driftDirection = steeringInput;
        } else if (canDrift && this.isDrifting) {
            // ===== 持续漂移 =====
            // 累加漂移充能时间
            this.driftChargeTimer += deltaTime;
            
            // 检查是否进入红色阶段
            if (this.driftState === DriftState.Blue && this.driftChargeTimer >= this.redDriftTime) {
                this.driftState = DriftState.Red;  // 阶段2：红色火焰
            }
            
            // 发射漂移火焰粒子
            // 注意：漂移不再降低速度，而是通过方向控制约束（锁定转向方向）
            // 来体现漂移的操控特性，让玩家在漂移时保持固定的转弯弧线
            this.emitDriftParticles();
        } else if (!canDrift && this.isDrifting) {
            // ===== 释放漂移 =====
            this.isDrifting = false;
            
            // 根据充能等级计算涡轮加速强度
            // 充能等级 = 漂移充能时间 / 红色漂移时间（0-1）
            const chargeLevel = Math.min(1, this.driftChargeTimer / this.redDriftTime);
            
            // 计算涡轮加速强度（蓝色基础 + 红色额外）
            // 蓝色漂移：基础强度
            // 红色漂移：基础强度 + 额外强度 × 充能等级
            const boostStrength = this.blueBoostStrength + 
                (this.redBoostStrength - this.blueBoostStrength) * chargeLevel;
            
            // 设置涡轮加速
            this.turboBoostTimer = this.turboBoostDuration;
            this.turboBoostStrength = boostStrength;
            
            // 发射涡轮加速效果（烟雾 + 星星）
            this.emitTurboBoostEffects();
            
            // 重置漂移状态
            this.driftState = DriftState.None;
            this.driftChargeTimer = 0;
            this.driftDirection = 0;
        }
    }

    /**
     * 发射漂移火焰粒子
     * 
     * 根据当前漂移状态从后轮位置发射火焰粒子：
     * - 蓝色阶段：发射蓝色火焰
     * - 红色阶段：发射红色火焰
     * 
     * 火焰从两个后轮位置发射，位置在卡丁车后方两侧
     */
    private emitDriftParticles(): void {
        // 如果未设置粒子系统，跳过发射
        if (!this.particleSystem) {
            return;
        }
        
        // 获取卡丁车的前进方向
        const forward = this.getForwardDirection();
        
        // 计算后轮位置（卡丁车后方）
        // 后轮位置 = 卡丁车位置 - 前进方向 × 0.8（车身后方）
        const rearOffset = 0.8;
        const rearX = this._position.x - forward.x * rearOffset;
        const rearZ = this._position.z - forward.z * rearOffset;
        
        // 计算后轮的左右偏移方向（垂直于前进方向）
        // 右方向 = (-forward.z, 0, forward.x)
        const rightX = -forward.z;
        const rightZ = forward.x;
        
        // 后轮左右偏移量
        const wheelOffset = 0.5;
        
        // 左后轮位置
        const leftWheelPos = new THREE.Vector3(
            rearX - rightX * wheelOffset,
            this._position.y + 0.2,
            rearZ - rightZ * wheelOffset
        );
        
        // 右后轮位置
        const rightWheelPos = new THREE.Vector3(
            rearX + rightX * wheelOffset,
            this._position.y + 0.2,
            rearZ + rightZ * wheelOffset
        );
        
        // 根据漂移状态发射不同颜色的火焰
        if (this.driftState === DriftState.Blue) {
            // 蓝色阶段：发射蓝色火焰（每帧每轮2个粒子）
            this.particleSystem.emitBlueFire(leftWheelPos, 2);
            this.particleSystem.emitBlueFire(rightWheelPos, 2);
        } else if (this.driftState === DriftState.Red) {
            // 红色阶段：发射红色火焰（每帧每轮3个粒子，更强烈）
            this.particleSystem.emitRedFire(leftWheelPos, 3);
            this.particleSystem.emitRedFire(rightWheelPos, 3);
        }
    }

    /**
     * 发射涡轮加速效果
     * 
     * 漂移释放时，在卡丁车后方发射烟雾和星星粒子：
     * - 烟雾：白色/灰色烟雾团，膨胀并淡出
     * - 星星：黄色/白色星形粒子，向外爆发
     */
    private emitTurboBoostEffects(): void {
        // 如果未设置粒子系统，跳过发射
        if (!this.particleSystem) {
            return;
        }
        
        // 获取卡丁车的前进方向
        const forward = this.getForwardDirection();
        
        // 计算发射位置（卡丁车后方）
        const emitPos = new THREE.Vector3(
            this._position.x - forward.x * 1.0,
            this._position.y + 0.3,
            this._position.z - forward.z * 1.0
        );
        
        // 发射烟雾粒子（8个）
        this.particleSystem.emitSmoke(emitPos, 8);
        
        // 发射星星粒子（10个）
        this.particleSystem.emitStars(emitPos, 10);
    }

    /**
     * 更新涡轮加速衰减
     * 
     * 漂移释放后的涡轮加速效果随时间衰减：
     * 1. 如果涡轮加速计时器大于0，应用加速效果
     * 2. 加速效果随计时器衰减而减弱
     * 3. 计时器减到0时，加速效果完全结束
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateTurboBoost(deltaTime: number): void {
        // 如果涡轮加速计时器大于0，应用加速效果
        if (this.turboBoostTimer > 0) {
            // 减少涡轮加速计时器
            this.turboBoostTimer -= deltaTime;
            
            // 计算加速效果因子（随计时器衰减而减弱）
            const boostFactor = this.turboBoostTimer / this.turboBoostDuration;
            
            // 应用涡轮加速
            this._speed += this.turboBoostStrength * boostFactor * deltaTime;
            
            // 如果计时器减到0，加速效果完全结束
            if (this.turboBoostTimer <= 0) {
                this.turboBoostTimer = 0;
                this.turboBoostStrength = 0;
            }
        }
    }

    /**
     * 更新蘑菇加速衰减
     * 
     * 蘑菇道具提供的速度加成随时间衰减：
     * 1. 如果蘑菇加速计时器大于0，应用加速效果
     * 2. 加速效果随计时器衰减而减弱
     * 3. 计时器减到0时，加速效果完全结束
     * 4. 更新彩虹光效颜色循环
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateMushroomBoost(deltaTime: number): void {
        // 如果蘑菇加速计时器大于0，应用加速效果
        if (this.mushroomBoostTimer > 0) {
            // 减少蘑菇加速计时器
            this.mushroomBoostTimer -= deltaTime;
            
            // 计算加速效果因子（随计时器衰减而减弱）
            const boostFactor = this.mushroomBoostTimer / MUSHROOM_BOOST_DURATION;
            
            // 应用蘑菇加速（加速度加成 × 效果因子）
            this._speed += this.mushroomAccelerationBonus * boostFactor * deltaTime;
            
            // 更新彩虹光效颜色循环（如果星星未激活）
            if (!this.starActive) {
                this.updateRainbowGlow(deltaTime);
            }
            
            // 如果计时器减到0，加速效果完全结束
            if (this.mushroomBoostTimer <= 0) {
                this.mushroomBoostTimer = 0;
                this.mushroomBoostActive = false;
                
                // 重置彩虹光效（关闭灯光并恢复车身固有颜色）
                this.resetRainbowGlowVisuals();
            }
        }
    }

    /**
     * 重置彩虹光效
     * 
     * 将彩虹灯光强度和车身材质的自发光颜色/强度恢复为默认值（关闭），
     * 使车身恢复到固有的颜色。
     * 
     * 在蘑菇加速或星星无敌结束时调用。
     * 注意：只有当蘑菇和星星两个效果都未激活时才执行重置，
     * 避免中断另一个仍在进行中的彩虹光效。
     */
    private resetRainbowGlowVisuals(): void {
        // 如果任一效果仍在激活，不重置（另一个效果的 updateRainbowGlow 会持续更新颜色）
        if (this.mushroomBoostActive || this.starActive) {
            return;
        }
        
        // 关闭彩虹灯光
        if (this.rainbowLight) {
            this.rainbowLight.intensity = 0;
        }
        
        // 恢复车身材质的自发光
        const bodyMaterial = this.bodyMesh.material as THREE.MeshStandardMaterial;
        if (bodyMaterial) {
            bodyMaterial.emissive.setHex(0x000000);
            bodyMaterial.emissiveIntensity = 0;
        }
        
        // 恢复顶部装饰材质的自发光
        const accentMaterial = this.accentMesh.material as THREE.MeshStandardMaterial;
        if (accentMaterial) {
            accentMaterial.emissive.setHex(0x000000);
            accentMaterial.emissiveIntensity = 0;
        }
    }

    /**
     * 更新彩虹光效
     * 
     * 蘑菇加速或星星无敌期间，点光源颜色在彩虹色之间循环变化：
     * 红 → 橙 → 黄 → 绿 → 蓝 → 靛 → 紫
     * 
     * 使用 HSL 颜色模型，色相从 0 到 360 度循环。
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateRainbowGlow(deltaTime: number): void {
        // 累加彩虹光效计时器
        this.rainbowTime += deltaTime;
        
        // 计算色相值（0-360度循环）
        // 使用 2 秒完成一个完整的彩虹循环
        const hue = (this.rainbowTime * 180) % 360;
        
        // 将 HSL 颜色转换为 RGB 颜色
        const color = new THREE.Color().setHSL(hue / 360, 1.0, 0.5);
        
        // 更新彩虹灯光颜色
        if (this.rainbowLight) {
            this.rainbowLight.color.copy(color);
        }
        
        // 同时更新车身材质的自发光颜色，产生彩虹光效
        // 获取车身材质并更新自发光颜色
        const bodyMaterial = this.bodyMesh.material as THREE.MeshStandardMaterial;
        if (bodyMaterial) {
            bodyMaterial.emissive.copy(color);
            // 星星无敌时自发光更强
            bodyMaterial.emissiveIntensity = this.starActive ? 0.8 : 0.5;
        }
        
        // 更新顶部装饰材质的自发光颜色
        const accentMaterial = this.accentMesh.material as THREE.MeshStandardMaterial;
        if (accentMaterial) {
            accentMaterial.emissive.copy(color);
            // 星星无敌时自发光更强
            accentMaterial.emissiveIntensity = this.starActive ? 0.5 : 0.3;
        }
    }

    /**
     * 更新旋转状态
     * 
     * 被香蕉皮击中后的旋转效果：
     * 1. 卡丁车快速旋转（绕Y轴）
     * 2. 无法控制移动（输入被忽略）
     * 3. 持续约1.5秒后自动恢复
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateSpin(deltaTime: number): void {
        // 如果正在旋转
        if (this.isSpinning) {
            // 减少旋转计时器
            this.spinTimer -= deltaTime;
            
            // 快速旋转卡丁车（绕Y轴）
            this.yaw += this.spinRotationSpeed * deltaTime;
            
            // 发射星星粒子（旋转时周围出现星星）
            if (this.particleSystem) {
                // 每帧发射少量星星粒子
                this.particleSystem.emitStars(this._position, 1);
            }
            
            // 如果旋转计时器归零，恢复控制
            if (this.spinTimer <= 0) {
                this.spinTimer = 0;
                this.isSpinning = false;
            }
        }
    }

    /**
     * 更新视觉动效
     * 包括车身倾斜、弹跳动画和加速缩放脉冲
     * 
     * @param deltaTime - 时间间隔（秒）
     * @param steeringInput - 当前转向输入（-1到1）
     */
    private updateVisualEffects(deltaTime: number, steeringInput: number): void {
        // ===== 车身倾斜 =====
        // 计算速度比例（0-1）
        const speedRatio = Math.min(1, Math.abs(this._speed) / this.maxForwardSpeed);
        
        // 计算目标倾斜角度：转向输入 × 最大倾斜角度 × 速度比例
        let targetTilt = -steeringInput * this.maxTiltAngle * speedRatio;
        
        // 漂移时倾斜增强
        if (this.isDrifting) {
            targetTilt *= this.driftTiltMultiplier;
        }
        
        // 使用线性插值平滑过渡倾斜角度
        this.currentTilt += (targetTilt - this.currentTilt) * Math.min(1, this.tiltLerpSpeed * deltaTime);
        
        // 应用倾斜到车身网格（绕Z轴旋转）
        this.bodyMesh.rotation.z = this.currentTilt;
        this.accentMesh.rotation.z = this.currentTilt;

        // ===== 弹跳动画 =====
        // 只有速度超过阈值时才弹跳，静止时不弹跳
        if (Math.abs(this._speed) > this.bounceMinSpeed) {
            // 使用正弦函数产生上下弹跳效果
            const bounceSpeed = this.bounceFrequency * (0.5 + Math.abs(this._speed) / this.maxForwardSpeed * 0.5);
            
            // 弹跳幅度随速度比例二次方缩放
            const scaledAmplitude = this.bounceAmplitude * speedRatio * speedRatio;
            const bounceOffset = Math.sin(this.animationTime * bounceSpeed) * scaledAmplitude;
            
                        // 将弹跳应用到车身和装饰上
            this.bodyMesh.position.y = 0.4 + bounceOffset;
            this.accentMesh.position.y = 0.75 + bounceOffset;
        } else {
            // 静止时恢复到基础高度
            this.bodyMesh.position.y = 0.4;
            this.accentMesh.position.y = 0.75;
        }

        // ===== 加速缩放脉冲 =====
        // 当加速效果激活或涡轮加速激活时，车身产生缩放脉冲动画
        const isBoostActive = this.boostActive || this.turboBoostTimer > 0;
        
        // 计算基础缩放比例（闪电缩小效果）
        // 缩小状态下，整个卡丁车缩小到 shrinkScale 比例
        let baseScale = this.currentShrinkScale;
        
        if (isBoostActive) {
            // 使用正弦函数产生缩放脉冲
            // 脉冲幅度随加速计时器衰减而减小，实现平滑过渡
            let boostFactor = 0;
            
            if (this.boostActive) {
                boostFactor = this.boostTimer / this.boostDuration;
            } else if (this.turboBoostTimer > 0) {
                boostFactor = this.turboBoostTimer / this.turboBoostDuration;
            }
            
            const pulseScale = 1.0 + Math.sin(this.animationTime * this.boostPulseFrequency) * 
                this.boostPulseAmplitude * boostFactor;
            
            // 应用缩放脉冲到整个Group（乘以基础缩放比例）
            this.group.scale.set(
                baseScale * pulseScale,
                baseScale * pulseScale,
                baseScale * pulseScale
            );
        } else {
            // 加速效果结束时，仅应用基础缩放比例
            this.group.scale.set(baseScale, baseScale, baseScale);
        }
    }

    /**
     * 获取卡丁车的前进方向向量
     * 
     * 根据当前的朝向角（yaw）计算前进方向
     * 使用三角函数：x = sin(yaw), z = cos(yaw)
     * 
     * @returns {THREE.Vector3} 归一化的前进方向向量
     */
    public getForwardDirection(): THREE.Vector3 {
        return new THREE.Vector3(
            Math.sin(this.yaw),
            0,
            Math.cos(this.yaw)
        );
    }

    /**
     * 获取卡丁车的世界位置
     * 
     * @returns {THREE.Vector3} 当前位置的副本
     */
    public get position(): THREE.Vector3 {
        return this._position.clone();
    }

    /**
     * 获取卡丁车的朝向角（弧度）
     * 
     * @returns {number} 绕Y轴的旋转角度
     */
    public get rotationY(): number {
        return this.yaw;
    }

    /**
     * 获取卡丁车的当前速度
     * 
     * @returns {number} 当前速度（单位/秒），负值表示倒车
     */
    public get speed(): number {
        return this._speed;
    }

    /**
     * 获取卡丁车的碰撞半径
     * 
     * @returns {number} 圆形碰撞体的半径（单位）
     */
    public get collisionRadiusValue(): number {
        return this.collisionRadius;
    }

    /**
     * 获取当前漂移状态
     * 
     * @returns {DriftState} 当前漂移状态（None、Blue、Red）
     */
    public get currentDriftState(): DriftState {
        return this.driftState;
    }

    /**
     * 获取卡丁车的根节点（THREE.Group）
     * 用于添加到Three.js场景中
     * 
     * @returns {THREE.Group} 卡丁车的Group对象
     */
    public get mesh(): THREE.Group {
        return this.group;
    }

    /**
     * 清理方法
     * 
     * 在游戏销毁或需要移除卡丁车时调用。
     * 释放所有 GPU 资源。
     */
    public dispose(): void {
        // 清理彩虹灯光
        if (this.rainbowLight) {
            this.group.remove(this.rainbowLight);
            this.rainbowLight = null;
        }
        
        // 清空 Group
        this.group.clear();
    }
}