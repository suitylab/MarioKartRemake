/**
 * AIKart.ts
 * 
 * AI 卡丁车实体类 - 负责 AI 对手的路径跟随、道具使用、红龟壳躲避和幽默行为
 * 
 * 本类实现了 Phase 7 的核心功能：
 * 1. 三个 AI 对手：路易吉（绿色）、碧琪公主（粉色）、库巴（橙色）
 * 2. AI 路径跟随：使用赛道插值点，带随机横向偏移（正弦波摆动）
 * 3. AI 道具拾取和使用：根据排名策略性使用道具，带反应延迟（0.5-1.5秒）
 * 4. AI 红龟壳躲避：检测追踪本卡丁车的红龟壳，左右闪避
 * 5. 幽默行为：偶尔的随机蛇形、夸张反应、速度变化
 * 6. AI 难度平衡：基础速度 90-95% 玩家，加速度较慢，转弯减速
 * 
 * 设计考虑：
 * - 继承 Kart 类，复用所有物理、道具、状态逻辑
 * - 通过 updateAI() 方法计算转向/油门输入，然后调用 this.update()
 * - 路径跟随使用赛道插值点，通过进度偏移找到目标点
 * - 横向偏移使用正弦波，每个 AI 有不同的频率和相位
 * - 道具使用策略基于排名：落后时用加速道具，领先时用攻击道具
 * - 红龟壳躲避检测：检查投射物数组中是否有追踪本卡丁车的红龟壳
 * - 幽默行为通过随机计时器触发，不影响核心 AI 逻辑
 * - 所有视觉细节使用程序化几何体，无外部资源
 * - 卡通风格：明亮饱和的颜色，可爱的角色特征
 */

import * as THREE from 'three';
import { Kart, KartInput } from './Kart';
import { Track } from './Track';
import { Projectile, ShellType } from './Projectile';
import { ItemType, MUSHROOM_BOOST_DURATION, STAR_DURATION } from './ItemTypes';

/**
 * AI 个性配置接口
 * 
 * 定义 AI 卡丁车的个性参数，用于调整行为：
 * - speedMultiplier：速度倍率（相对于玩家基础速度）
 * - accelerationMultiplier：加速度倍率
 * - corneringSlowdown：转弯减速系数（0-1，越大转弯越慢）
 * - itemAggressiveness：道具攻击性（0-1，越大越倾向使用攻击道具）
 * - humorFrequency：幽默行为频率（0-1，越大越频繁触发幽默行为）
 */
export interface AIPersonality {
    /** 速度倍率 - 控制 AI 的最大速度（0.9-0.95 表示玩家速度的 90-95%） */
    speedMultiplier: number;
    
    /** 加速度倍率 - 控制 AI 的加速度 */
    accelerationMultiplier: number;
    
    /** 转弯减速系数 - 转弯时速度降低的程度（0-1） */
    corneringSlowdown: number;
    
    /** 道具攻击性 - 使用攻击道具的倾向（0-1） */
    itemAggressiveness: number;
    
    /** 幽默行为频率 - 触发幽默行为的频率（0-1） */
    humorFrequency: number;
}

/**
 * AI 输入接口
 * 
 * 扩展 KartInput，添加 AI 调试信息：
 * - targetPoint：当前目标点（用于调试路径跟随）
 * - isDodging：是否正在躲避红龟壳
 * - isHumorous：是否正在执行幽默行为
 */
export interface AIInput extends KartInput {
    /** 当前目标点（世界坐标）- 用于调试路径跟随 */
    targetPoint: THREE.Vector3;
    
    /** 是否正在躲避红龟壳 */
    isDodging: boolean;
    
    /** 是否正在执行幽默行为 */
    isHumorous: boolean;
}

/**
 * AI 卡丁车实体类
 * 
 * 继承 Kart 类，添加 AI 控制逻辑：
 * - 角色身份：名称、颜色、个性
 * - 路径跟随：使用赛道插值点，带正弦波横向偏移
 * - 道具使用：基于排名的策略性使用，带反应延迟
 * - 红龟壳躲避：检测追踪本卡丁车的红龟壳并闪避
 * - 幽默行为：随机蛇形、速度变化、夸张反应
 * 
 * 使用方法：
 * 1. 创建实例：new AIKart(name, characterColor, accentColor, personality)
 * 2. 注入采样器：setHeightSampler(), setNormalSampler(), setSurfaceSampler(), setTrackInfoSampler()
 * 3. 设置粒子系统：setParticleSystem()
 * 4. 每帧调用：updateAI(deltaTime, track, racers, projectiles)
 */
export class AIKart extends Kart {
    /** AI 角色名称 */
    private aiName: string;
    
    /** 角色主色（十六进制） */
    private characterColor: number;
    
    /** 角色辅色（十六进制） */
    private accentColor: number;
    
        /** AI 个性配置 */
    private personality: AIPersonality;
    
    /** 最近使用的道具类型 - 用于 Game 类检测 AI 道具使用 */
    private lastUsedItem: ItemType | null = null;

    // ==================== 路径跟随状态 ====================
    
    /** 横向偏移相位 - 每个 AI 有不同的相位，产生不同的摆动节奏 */
    private lateralOffsetPhase: number;
    
    /** 横向偏移频率 - 控制摆动的快慢 */
    private lateralOffsetFrequency: number;
    
    /** 横向偏移幅度 - 控制摆动的幅度 */
    private lateralOffsetAmplitude: number;
    
    /** 横向偏移时间累积器 - 用于正弦波计算 */
    private lateralOffsetTime: number = 0;
    
    /** 当前横向偏移值 - 用于调试 */
    private currentLateralOffset: number = 0;
    
    /** 目标点向前看的基准距离（单位）- 控制 AI 的转弯提前量 */
    private readonly lookAheadDistance: number = 8;
    
    /** 向前看距离随速度增长系数 - 速度越快，看越远，提前感知弯道 */
    private readonly lookAheadSpeedFactor: number = 0.35;
    
    /** 向前看距离上限（单位）- 防止高速时看太远导致转向过度 */
    private readonly maxLookAheadDistance: number = 16;
    
    /** 比例转向增益 - 将偏航夹角映射为转向强度的比例系数
     *  夹角 × 增益 = 转向强度（超过 1 时饱和为满舵）
     *  增益越大，对偏航越敏感，方向修正能力越强 */
    private readonly steeringGain: number = 2.5;
    
    /** 转向死区（弧度）- 偏航夹角小于该值时不需要转向，避免微小抖动引起摆动 */
    private readonly steeringDeadZone: number = 0.02;
    
    /** 当前前进方向上的路点索引
     *  只向前推进（单调递增，绕环循环），绝不回退，
     *  避免转弯过急或偏离路线时选用已到达/身后的旧路点而走回头路
     *  -1 表示尚未初始化 */
    private currentWaypointIndex: number = -1;

    // ==================== 道具使用状态 ====================
    
    /** 道具反应延迟计时器（秒）- 收集道具后等待一段时间再使用 */
    private itemReactionTimer: number = 0;
    
    /** 道具反应延迟持续时间（秒）- 随机 0.5-1.5 秒 */
    private itemReactionDelay: number = 0;
    
    /** 道具使用冷却计时器（秒）- 防止连续使用道具 */
    private itemUseCooldown: number = 0;
    
    /** 道具使用冷却持续时间（秒） */
    private readonly itemUseCooldownDuration: number = 1.0;

    // ==================== 红龟壳躲避状态 ====================
    
    /** 是否正在躲避红龟壳 */
    private isDodging: boolean = false;
    
    /** 躲避方向（1 = 左，-1 = 右） */
    private dodgeDirection: number = 0;
    
    /** 躲避剩余时间（秒） */
    private dodgeTimer: number = 0;
    
    /** 躲避持续时间（秒） */
    private readonly dodgeDuration: number = 0.8;
    
    /** 红龟壳检测半径（单位）- 检测范围内是否有红龟壳追踪 */
    private readonly dodgeDetectionRadius: number = 15;

    // ==================== 幽默行为状态 ====================
    
    /** 是否正在执行幽默行为 */
    private isHumorous: boolean = false;
    
    /** 幽默行为剩余时间（秒） */
    private humorTimer: number = 0;
    
    /** 幽默行为持续时间（秒） */
    private readonly humorDuration: number = 1.0;
    
    /** 幽默行为冷却计时器（秒）- 防止频繁触发 */
    private humorCooldown: number = 0;
    
    /** 幽默行为冷却持续时间（秒） */
    private readonly humorCooldownDuration: number = 5.0;
    
    /** 幽默蛇形方向（1 = 左，-1 = 右） */
    private zigzagDirection: number = 1;
    
    /** 幽默蛇形切换计时器（秒） */
    private zigzagSwitchTimer: number = 0;
    
    /** 幽默蛇形切换间隔（秒） */
    private readonly zigzagSwitchInterval: number = 0.2;
    
    /** 幽默速度变化计时器（秒） */
    private speedVariationTimer: number = 0;
    
    /** 幽默速度变化幅度 */
    private speedVariationAmplitude: number = 0;

    // ==================== 调试状态 ====================
    
    /** 当前 AI 输入（用于调试） */
    private debugInput: AIInput = {
        isAccelerating: false,
        isBraking: false,
        isSteeringLeft: false,
        isSteeringRight: false,
        targetPoint: new THREE.Vector3(),
        isDodging: false,
        isHumorous: false,
    };

    /**
     * 构造函数
     * 
     * 创建 AI 卡丁车：
     * 1. 调用父类构造函数初始化基础卡丁车
     * 2. 保存角色身份信息
     * 3. 构建角色专属视觉细节（帽子、蝴蝶结、尖刺）
     * 4. 初始化 AI 状态（横向偏移、道具、躲避、幽默）
     * 
     * @param name - AI 角色名称
     * @param characterColor - 角色主色（十六进制）
     * @param accentColor - 角色辅色（十六进制）
     * @param personality - AI 个性配置
     */
    constructor(name: string, characterColor: number, accentColor: number, personality: AIPersonality) {
        // 调用父类构造函数
        super();
        
        // 保存角色身份信息
        this.aiName = name;
        this.characterColor = characterColor;
        this.accentColor = accentColor;
        this.personality = personality;
        
        // 初始化横向偏移参数（每个 AI 随机相位和频率）
        this.lateralOffsetPhase = Math.random() * Math.PI * 2;
        this.lateralOffsetFrequency = 0.5 + Math.random() * 0.5;
        // 横向偏移幅度从 1.5-2.5 减小到 0.3-0.7，
        // 大幅降低正弦摆动对目标点的横向拉扯，减少无故偏航
        this.lateralOffsetAmplitude = 0.3 + Math.random() * 0.4;
        
                        // 构建角色专属视觉细节
        this.buildCharacterVisuals();
        
        // 重新着色基础卡丁车车身（将默认红色车身改为角色专属颜色）
        this.recolorBaseKart();
        
        // 初始化道具反应延迟
        this.resetItemReactionDelay();
    }

    /**
     * 重新着色基础卡丁车车身
     * 
     * 将父类 Kart 创建的默认红色车身和深红色装饰
     * 重新着色为当前 AI 角色的专属颜色：
     * - 车身（bodyMesh）：使用角色主色（characterColor）
     * - 顶部装饰（accentMesh）：使用角色辅色（accentColor）
     * 
     * 由于父类的 bodyMesh 和 accentMesh 是私有属性，
     * 无法直接访问，因此通过 mesh group 的子节点来访问：
     * - 子节点索引 0：车身网格（BoxGeometry）
     * - 子节点索引 1：顶部装饰网格（BoxGeometry）
     * 
     * 同时更新材质的自发光颜色（emissive），
     * 让车身在场景中更加醒目，符合卡通风格。
     */
    private recolorBaseKart(): void {
        // 获取卡丁车根节点
        const mesh = this.mesh;
        
        // 防御性检查：确保子节点数量足够
        if (mesh.children.length < 2) {
            console.warn(`[AIKart] 卡丁车子节点数量不足，无法重新着色：${this.aiName}`);
            return;
        }
        
        // ===== 重新着色车身（索引 0） =====
        // 获取车身网格
        const bodyMesh = mesh.children[0] as THREE.Mesh;
        
        // 获取车身材质（MeshStandardMaterial）
        const bodyMaterial = bodyMesh.material as THREE.MeshStandardMaterial;
        
        // 更新车身颜色为角色主色
        bodyMaterial.color.setHex(this.characterColor);
        
        // 更新车身自发光颜色为角色主色
        bodyMaterial.emissive.setHex(this.characterColor);
        
        // 设置微弱的自发光强度，让车身在场景中更醒目
        bodyMaterial.emissiveIntensity = 0.1;
        
        // ===== 重新着色顶部装饰（索引 1） =====
        // 获取顶部装饰网格
        const accentMesh = mesh.children[1] as THREE.Mesh;
        
        // 获取顶部装饰材质（MeshStandardMaterial）
        const accentMaterial = accentMesh.material as THREE.MeshStandardMaterial;
        
        // 更新顶部装饰颜色为角色辅色
        accentMaterial.color.setHex(this.accentColor);
        
        // 更新顶部装饰自发光颜色为角色辅色
        accentMaterial.emissive.setHex(this.accentColor);
        
        // 设置微弱的自发光强度
        accentMaterial.emissiveIntensity = 0.1;
    }

    /**
     * 使用当前持有的道具（重写父类方法）
     * 
     * 调用父类的 useItem 方法，并记录使用的道具类型，
     * 以便 Game 类检测 AI 道具使用并处理投射物生成等逻辑。
     * 
     * @returns {ItemType | null} 使用的道具类型，如果无道具则返回 null
     */
    public override useItem(): ItemType | null {
        // 调用父类的 useItem 方法
        const usedItem = super.useItem();
        
        // 如果使用了道具，记录道具类型
        if (usedItem !== null) {
            this.lastUsedItem = usedItem;
        }
        
        return usedItem;
    }

    /**
     * 获取最近使用的道具类型
     * 
     * @returns {ItemType | null} 最近使用的道具类型，或 null 表示未使用道具
     */
    public getLastUsedItem(): ItemType | null {
        return this.lastUsedItem;
    }

    /**
     * 清除最近使用的道具记录
     * 
     * 在 Game 类处理完 AI 道具使用后调用。
     */
    public clearLastUsedItem(): void {
        this.lastUsedItem = null;
    }

    /**
     * 构建角色专属视觉细节
     * 
     * 根据角色名称添加不同的视觉特征：
     * - 路易吉：绿色帽子（圆柱体 + 球体）
     * - 碧琪公主：粉色蝴蝶结（两个球体 + 圆柱体）
     * - 库巴：橙色尖刺（多个圆锥体）
     * 
     * 所有几何体都是程序化生成的，无外部资源。
     */
    private buildCharacterVisuals(): void {
        // 获取卡丁车根节点
        const mesh = this.mesh;
        
        // 根据角色名称添加不同的视觉特征
        switch (this.aiName) {
            case '路易吉':
                this.buildLuigiCap(mesh);
                break;
            case '碧琪公主':
                this.buildPeachBow(mesh);
                break;
            case '库巴':
                this.buildBowserSpikes(mesh);
                break;
            default:
                // 未知角色：添加一个简单的装饰球
                this.buildGenericDecoration(mesh);
                break;
        }
    }

    /**
     * 构建路易吉的绿色帽子
     * 
     * 在卡丁车顶部添加一个绿色帽子：
     * - 帽檐：扁圆柱体
     * - 帽顶：半球体
     * 
     * @param mesh - 卡丁车根节点
     */
    private buildLuigiCap(mesh: THREE.Group): void {
        // ===== 帽檐 =====
        // 使用扁圆柱体作为帽檐
        const brimGeometry = new THREE.CylinderGeometry(0.7, 0.7, 0.08, 16);
        const brimMaterial = new THREE.MeshStandardMaterial({
            color: this.characterColor,
            roughness: 0.4,
            metalness: 0.1,
            emissive: this.characterColor,
            emissiveIntensity: 0.1,
        });
        const brim = new THREE.Mesh(brimGeometry, brimMaterial);
        brim.position.set(0, 1.0, 0);
        mesh.add(brim);
        
        // ===== 帽顶 =====
        // 使用半球体作为帽顶（通过球体 + 缩放实现）
        const topGeometry = new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
        const topMaterial = new THREE.MeshStandardMaterial({
            color: this.characterColor,
            roughness: 0.4,
            metalness: 0.1,
            emissive: this.characterColor,
            emissiveIntensity: 0.1,
        });
        const top = new THREE.Mesh(topGeometry, topMaterial);
        top.position.set(0, 1.04, 0);
        mesh.add(top);
        
        // ===== 帽檐装饰带 =====
        // 使用深绿色环带作为装饰
        const bandGeometry = new THREE.TorusGeometry(0.5, 0.05, 8, 16);
        const bandMaterial = new THREE.MeshStandardMaterial({
            color: this.accentColor,
            roughness: 0.5,
            metalness: 0.0,
        });
        const band = new THREE.Mesh(bandGeometry, bandMaterial);
        band.position.set(0, 1.0, 0);
        band.rotation.x = Math.PI / 2;
        mesh.add(band);
    }

    /**
     * 构建碧琪公主的粉色蝴蝶结
     * 
     * 在卡丁车后部添加一个粉色蝴蝶结：
     * - 左翼：扁球体
     * - 右翼：扁球体
     * - 中心结：小球体
     * 
     * @param mesh - 卡丁车根节点
     */
    private buildPeachBow(mesh: THREE.Group): void {
        // ===== 左翼 =====
        // 使用扁球体作为蝴蝶结左翼
        const leftWingGeometry = new THREE.SphereGeometry(0.35, 12, 8);
        const wingMaterial = new THREE.MeshStandardMaterial({
            color: this.characterColor,
            roughness: 0.4,
            metalness: 0.1,
            emissive: this.characterColor,
            emissiveIntensity: 0.15,
        });
        const leftWing = new THREE.Mesh(leftWingGeometry, wingMaterial);
        leftWing.position.set(-0.4, 0.9, -0.8);
        leftWing.scale.set(1, 0.6, 0.6);
        mesh.add(leftWing);
        
        // ===== 右翼 =====
        const rightWing = new THREE.Mesh(leftWingGeometry, wingMaterial);
        rightWing.position.set(0.4, 0.9, -0.8);
        rightWing.scale.set(1, 0.6, 0.6);
        mesh.add(rightWing);
        
        // ===== 中心结 =====
        // 使用小球体作为蝴蝶结中心结
        const centerGeometry = new THREE.SphereGeometry(0.2, 12, 8);
        const centerMaterial = new THREE.MeshStandardMaterial({
            color: this.accentColor,
            roughness: 0.4,
            metalness: 0.1,
            emissive: this.accentColor,
            emissiveIntensity: 0.15,
        });
        const center = new THREE.Mesh(centerGeometry, centerMaterial);
        center.position.set(0, 0.9, -0.8);
        mesh.add(center);
    }

    /**
     * 构建库巴的橙色尖刺
     * 
     * 在卡丁车顶部添加三个橙色尖刺：
     * - 前尖刺：圆锥体，朝前
     * - 中尖刺：圆锥体，朝上
     * - 后尖刺：圆锥体，朝后
     * 
     * @param mesh - 卡丁车根节点
     */
    private buildBowserSpikes(mesh: THREE.Group): void {
        // 尖刺材质
        const spikeMaterial = new THREE.MeshStandardMaterial({
            color: this.characterColor,
            roughness: 0.3,
            metalness: 0.2,
            emissive: this.characterColor,
            emissiveIntensity: 0.2,
        });
        
        // ===== 前尖刺 =====
        const frontSpikeGeometry = new THREE.ConeGeometry(0.2, 0.5, 8);
        const frontSpike = new THREE.Mesh(frontSpikeGeometry, spikeMaterial);
        frontSpike.position.set(0, 1.0, 0.6);
        frontSpike.rotation.x = -0.5;
        mesh.add(frontSpike);
        
        // ===== 中尖刺 =====
        const midSpikeGeometry = new THREE.ConeGeometry(0.25, 0.6, 8);
        const midSpike = new THREE.Mesh(midSpikeGeometry, spikeMaterial);
        midSpike.position.set(0, 1.05, 0);
        mesh.add(midSpike);
        
        // ===== 后尖刺 =====
        const backSpikeGeometry = new THREE.ConeGeometry(0.2, 0.5, 8);
        const backSpike = new THREE.Mesh(backSpikeGeometry, spikeMaterial);
        backSpike.position.set(0, 1.0, -0.6);
        backSpike.rotation.x = 0.5;
        mesh.add(backSpike);
    }

    /**
     * 构建通用装饰（未知角色）
     * 
     * 为未知角色添加一个简单的装饰球。
     * 
     * @param mesh - 卡丁车根节点
     */
    private buildGenericDecoration(mesh: THREE.Group): void {
        // 使用小球体作为通用装饰
        const decorationGeometry = new THREE.SphereGeometry(0.3, 12, 8);
        const decorationMaterial = new THREE.MeshStandardMaterial({
            color: this.characterColor,
            roughness: 0.4,
            metalness: 0.1,
        });
        const decoration = new THREE.Mesh(decorationGeometry, decorationMaterial);
        decoration.position.set(0, 1.0, 0);
        mesh.add(decoration);
    }

    /**
     * 更新 AI 卡丁车状态
     * 
     * 每帧调用，计算 AI 的转向/油门输入并更新卡丁车：
     * 1. 防御性检查：deltaTime 和旋转状态
     * 2. 查询赛道位置信息
     * 3. 计算目标点（路径跟随）
     * 4. 计算横向偏移（正弦波摆动）
     * 5. 计算转向输入（路径跟随 + 躲避 + 幽默）
     * 6. 计算油门输入（加速 + 速度变化）
     * 7. 处理道具逻辑（拾取、使用）
     * 8. 检测红龟壳并躲避
     * 9. 更新幽默行为
     * 10. 调用 this.update() 更新卡丁车
     * 
     * @param deltaTime - 帧间隔时间（秒）
     * @param track - 赛道实例（用于路径跟随）
     * @param racers - 所有赛车数组（用于排名和道具策略）
     * @param projectiles - 所有投射物数组（用于红龟壳躲避）
     */
    private getDynamicLookAheadDistance(): number {
        // 根据当前速度动态调整向前看距离：
        // 速度越快，看越远（更早感知弯道，提前转向）；
        // 速度越慢，看越近（避免低速时转向过度）。
        const dynamic = this.lookAheadDistance + Math.abs(this.speed) * this.lookAheadSpeedFactor;
        return Math.min(this.maxLookAheadDistance, dynamic);
    }

    public updateAI(
        deltaTime: number,
        track: Track,
        racers: Kart[],
        projectiles: Projectile[]
    ): void {
        // ===== 防御性检查 =====
        // 如果 deltaTime 为 0 或负数，跳过更新
        if (deltaTime <= 0) {
            return;
        }
        
        // 如果正在旋转（被香蕉皮或龟壳击中），跳过 AI 逻辑
        // 让 Kart 类的 update 处理旋转效果
        if (this.isSpinActive) {
            // 仍然调用 update 让旋转效果生效
            this.update(deltaTime, {
                isAccelerating: false,
                isBraking: false,
                isSteeringLeft: false,
                isSteeringRight: false,
            });
            return;
        }

        // ===== 第一步：获取位置 =====
        const position = this.position;
        
        // ===== 第二步：计算目标点（路径跟随） =====
        // 使用赛道路点系统获取向前看的目标点
        // getLookAheadPoint() 方法会：
        // 1. 从当前前进路点出发（只向前搜索，绝不选用已到达/身后的旧路点）
        // 2. 沿赛道插值点累积距离
        // 3. 返回指定距离处的目标点（世界坐标）
        // 这确保 AI 始终沿着赛道路径行驶，并在弯道前提前转向

        // 首次运行时，初始化为距 AI 最近的全局路点
        if (this.currentWaypointIndex < 0) {
            this.currentWaypointIndex = track.getClosestWaypointIndex(position.x, position.z);
        }
        
        // 更新当前路点索引：只在前进方向搜索最近路点
        // 即使转弯过急导致物理位置更靠近身后的旧路点，也不会回头
        this.currentWaypointIndex = track.getClosestWaypointIndexForward(
            position.x,
            position.z,
            this.currentWaypointIndex
        );
        
        const targetPoint = track.getLookAheadPoint(
            position.x,
            position.z,
            this.getDynamicLookAheadDistance(),
            this.currentWaypointIndex
        );
        
        // ===== 第三步：计算横向偏移（正弦波摆动） =====
        // 累加横向偏移时间
        this.lateralOffsetTime += deltaTime;
        
        // 计算正弦波横向偏移
        // 公式：amplitude * sin(time * frequency + phase)
        this.currentLateralOffset = this.lateralOffsetAmplitude * 
            Math.sin(this.lateralOffsetTime * this.lateralOffsetFrequency + this.lateralOffsetPhase);
        
                // 将横向偏移应用到目标点
        // 计算目标点的切线方向：使用目标点与 AI 当前位置的方向
        // 这提供了赛道在该位置的近似切线方向
        // 注意：由于目标点通常距离 AI 较远（lookAheadDistance），
        // 此近似切线方向在大多数情况下足够准确，
        // 且避免了额外获取下一个插值点的开销
        const tangent = new THREE.Vector3(
            targetPoint.x - position.x,
            0,
            targetPoint.z - position.z
        ).normalize();
        
        // 法线方向（切线在 XZ 平面的垂直方向）
        const normal = new THREE.Vector3(-tangent.z, 0, tangent.x);
        
        // 应用横向偏移到目标点
        const adjustedTarget = new THREE.Vector3(
            targetPoint.x + normal.x * this.currentLateralOffset,
            targetPoint.y,
            targetPoint.z + normal.z * this.currentLateralOffset
        );

        // ===== 第四步：计算转向输入（模拟量比例转向） =====
        // 计算从当前位置到调整后目标点的方向
        const toTarget = new THREE.Vector3(
            adjustedTarget.x - position.x,
            0,
            adjustedTarget.z - position.z
        ).normalize();
        
        // 获取卡丁车当前朝向
        const forward = this.getForwardDirection();
        
        // 计算朝向与目标方向的夹角
        // 使用叉积的 Y 分量判断转向方向
        const crossY = forward.x * toTarget.z - forward.z * toTarget.x;
        
        // 计算夹角（使用点积）
        const dotProduct = Math.max(-1, Math.min(1, forward.x * toTarget.x + forward.z * toTarget.z));
        const angleToTarget = Math.acos(dotProduct);
        
        // 比例转向控制：
        // - 夹角越大 → 转向强度越大（比例增益后饱和为满舵 ±1）
        // - 夹角越小 → 转向越温和（平滑修正，避免小幅偏航时过度转向造成摆动）
        // 相比二元转向（只判断左/右），模拟量转向让 AI 能精确控制方向盘的幅度，
        // 大幅提升偏航时的方向修正能力
        let steeringInput = 0;
        
        // 如果偏航夹角超过死区，需要转向
        if (angleToTarget > this.steeringDeadZone) {
            // 叉积 Y 分量为负 → 目标在左侧（+X 侧）→ 左转（steeringInput = +1）
            // 叉积 Y 分量为正 → 目标在右侧（-X 侧）→ 右转（steeringInput = -1）
            // 注意：crossY = forward.x * toTarget.z - forward.z * toTarget.x，
            // 经推导 target 在左侧（+X）时 crossY < 0，因此符号与直觉相反
            const direction = crossY > 0 ? -1 : 1;
            
            // 比例转向：夹角 × 增益，饱和到满舵
            const proportionalStrength = Math.min(1, angleToTarget * this.steeringGain);
            steeringInput = direction * proportionalStrength;
        }

        // ===== 第五步：处理红龟壳躲避 =====
        // 检测是否有红龟壳追踪本卡丁车
        const dodgeSteering = this.updateDodgeLogic(deltaTime, projectiles);
        
        // 如果正在躲避，覆盖转向输入
        if (this.isDodging) {
            steeringInput = this.dodgeDirection;
        } else if (dodgeSteering !== 0) {
            // 检测到红龟壳，开始躲避
            steeringInput = dodgeSteering;
        }

        // ===== 第六步：处理幽默行为 =====
        // 更新幽默行为状态
        // 注意：幽默行为不再叠加转向输入，仅保留速度变化，
        // 避免随机蛇形/夸张转向导致 AI 无故偏航（偏离 waypoint 方向）
        this.updateHumorLogic(deltaTime);

        // ===== 第七步：计算油门输入 =====
        // 默认加速
        let isAccelerating = true;
        let isBraking = false;
        
        // 转弯减速：根据转向角度和个性配置
        // 转弯角度越大，减速越多
        const corneringSlowdown = this.personality.corneringSlowdown;
        if (Math.abs(steeringInput) > 0.5 && corneringSlowdown > 0) {
            // 转弯时降低速度
            // 使用转向强度计算减速量
            const slowdownFactor = Math.abs(steeringInput) * corneringSlowdown;
            
            // 如果减速量很大，松开油门
            if (slowdownFactor > 0.7) {
                isAccelerating = false;
            }
        }
        
        // 幽默速度变化：随机加减速
        if (this.isHumorous && this.speedVariationAmplitude > 0) {
            // 根据速度变化幅度决定是否松开油门
            if (this.speedVariationAmplitude < -0.3) {
                isAccelerating = false;
            }
        }

        // ===== 第八步：处理道具逻辑 =====
        this.updateItemLogic(deltaTime, track, racers);

        // ===== 第九步：构建输入并更新卡丁车 =====
        const input: AIInput = {
            isAccelerating: isAccelerating,
            isBraking: isBraking,
            // 禁用 AI 漂移触发：AI 使用模拟量转向（steeringAmount），
            // 不设置二元转向标志，避免 AI 意外触发漂移导致方向锁定、
            // 无法及时修正偏航
            isSteeringLeft: false,
            isSteeringRight: false,
            // 模拟量转向输入：携带转向幅度，让 Kart 按比例转向
            steeringAmount: steeringInput,
            targetPoint: adjustedTarget.clone(),
            isDodging: this.isDodging,
            isHumorous: this.isHumorous,
        };
        
        // 保存调试输入
        this.debugInput = input;
        
        // 调用父类 update 方法
        this.update(deltaTime, input);
    }

        // 注意：calculateTrackTotalDistance() 方法已移除
    // 原方法用于将向前看的距离转换为进度偏移，
    // 现在由 Track.getLookAheadPoint() 方法内部处理，不再需要。

    /**
     * 更新红龟壳躲避逻辑
     * 
     * 检测是否有红龟壳追踪本卡丁车：
     * 1. 遍历所有投射物
     * 2. 检查是否为红龟壳类型
     * 3. 检查是否在检测半径内
     * 4. 检查是否朝向本卡丁车移动
     * 5. 如果检测到，开始躲避
     * 
     * @param deltaTime - 帧间隔时间（秒）
     * @param projectiles - 所有投射物数组
     * @returns {number} 躲避转向输入（1 = 左，-1 = 右，0 = 不躲避）
     */
    private updateDodgeLogic(deltaTime: number, projectiles: Projectile[]): number {
        // 如果正在躲避，更新躲避计时器
        if (this.isDodging) {
            // 减少躲避剩余时间
            this.dodgeTimer -= deltaTime;
            
            // 如果躲避时间结束，停止躲避
            if (this.dodgeTimer <= 0) {
                this.isDodging = false;
                this.dodgeDirection = 0;
            }
            
            // 返回当前躲避方向
            return this.dodgeDirection;
        }
        
        // 获取本卡丁车位置
        const position = this.position;
        
        // 遍历所有投射物，检测红龟壳
        for (const projectile of projectiles) {
            // 检查是否为红龟壳类型
            if (projectile.shellTypeValue !== ShellType.RedShell) {
                continue;
            }
            
            // 检查投射物是否活跃
            if (!projectile.isActive) {
                continue;
            }
            
            // 获取投射物位置
            const projectilePos = projectile.position;
            
            // 计算投射物到本卡丁车的距离
            const dx = projectilePos.x - position.x;
            const dz = projectilePos.z - position.z;
            const distance = Math.sqrt(dx * dx + dz * dz);
            
            // 检查是否在检测半径内
            if (distance > this.dodgeDetectionRadius) {
                continue;
            }
            
            // 检查投射物是否朝向本卡丁车移动
            // 计算投射物速度方向（从投射物位置到本卡丁车位置的方向）
            // 由于 Projectile 类没有暴露速度，我们使用位置差来估计
            // 如果投射物在接近本卡丁车，距离会减小
            // 这里简化处理：如果投射物在检测半径内且是红龟壳，就躲避
            
            // 开始躲避
            this.isDodging = true;
            this.dodgeTimer = this.dodgeDuration;
            
            // 随机选择躲避方向（左或右）
            this.dodgeDirection = Math.random() > 0.5 ? 1 : -1;
            
            // 返回躲避方向
            return this.dodgeDirection;
        }
        
        // 未检测到红龟壳，不躲避
        return 0;
    }

    /**
     * 更新幽默行为逻辑
     * 
     * 处理幽默行为的触发和更新：
     * 1. 如果正在执行幽默行为，更新计时器
     * 2. 如果幽默行为结束，进入冷却
     * 3. 如果冷却结束，随机触发新的幽默行为
     * 
     * 幽默行为类型：
     * - 随机蛇形：左右快速切换转向
     * - 速度变化：随机加减速
     * 
     * @param deltaTime - 帧间隔时间（秒）
     * @returns {number} 幽默转向输入（当前始终返回 0，幽默不再干扰转向，避免无故偏航）
     */
    private updateHumorLogic(deltaTime: number): number {
        // 如果正在执行幽默行为
        if (this.isHumorous) {
            // 减少幽默行为剩余时间
            this.humorTimer -= deltaTime;
            
            // 更新蛇形切换计时器
            this.zigzagSwitchTimer -= deltaTime;
            
            // 如果蛇形切换计时器结束，切换方向
            if (this.zigzagSwitchTimer <= 0) {
                this.zigzagDirection *= -1;
                this.zigzagSwitchTimer = this.zigzagSwitchInterval;
            }
            
            // 更新速度变化
            // 使用正弦波产生平滑的速度变化
            this.speedVariationTimer += deltaTime;
            this.speedVariationAmplitude = Math.sin(this.speedVariationTimer * 5) * 0.3;
            
            // 如果幽默行为结束
            if (this.humorTimer <= 0) {
                this.isHumorous = false;
                this.humorCooldown = this.humorCooldownDuration;
                this.speedVariationAmplitude = 0;
            }
            
            // 幽默行为仅影响速度变化，不返回转向输入
            return 0;
        }
        
        // 如果正在冷却
        if (this.humorCooldown > 0) {
            // 减少冷却时间
            this.humorCooldown -= deltaTime;
            
            // 如果冷却结束，随机触发幽默行为
            if (this.humorCooldown <= 0) {
                // 根据幽默频率随机触发
                if (Math.random() < this.personality.humorFrequency * 0.1) {
                    this.triggerHumorBehavior();
                }
            }
        } else {
            // 冷却已结束，随机触发幽默行为
            // 使用幽默频率控制触发概率
            if (Math.random() < this.personality.humorFrequency * 0.05) {
                this.triggerHumorBehavior();
            }
        }
        
        // 未执行幽默行为，返回 0
        return 0;
    }

    /**
     * 触发幽默行为
     * 
     * 随机选择一种幽默行为并激活：
     * - 随机蛇形：左右快速切换转向
     * - 速度变化：随机加减速
     * - 夸张反应：短暂快速转向
     */
    private triggerHumorBehavior(): void {
        // 激活幽默行为
        this.isHumorous = true;
        this.humorTimer = this.humorDuration;
        
        // 随机选择幽默行为类型
        const behaviorType = Math.floor(Math.random() * 3);
        
        switch (behaviorType) {
            case 0:
                // 随机蛇形
                this.zigzagDirection = Math.random() > 0.5 ? 1 : -1;
                this.zigzagSwitchTimer = this.zigzagSwitchInterval;
                this.speedVariationAmplitude = 0;
                break;
            case 1:
                // 速度变化
                this.zigzagDirection = 0;
                this.speedVariationTimer = 0;
                this.speedVariationAmplitude = 0.3;
                break;
            case 2:
                // 夸张反应：快速转向
                this.zigzagDirection = Math.random() > 0.5 ? 1 : -1;
                this.zigzagSwitchTimer = 0.1;
                this.speedVariationAmplitude = 0;
                break;
        }
    }

    /**
     * 更新道具逻辑
     * 
     * 处理 AI 的道具拾取和使用：
     * 1. 如果正在道具轮盘，更新轮盘
     * 2. 如果持有道具，检查反应延迟
     * 3. 如果反应延迟结束，根据排名策略性使用道具
     * 
     * @param deltaTime - 帧间隔时间（秒）
     * @param track - 赛道实例
     * @param racers - 所有赛车数组
     */
    private updateItemLogic(deltaTime: number, track: Track, racers: Kart[]): void {
        // 更新道具使用冷却
        if (this.itemUseCooldown > 0) {
            this.itemUseCooldown -= deltaTime;
        }
        
        // ===== 处理道具轮盘 =====
        // 如果正在道具轮盘，更新轮盘
        if (this.isItemRollingActive) {
            // 更新轮盘计时器
            const rollEnded = this.updateItemRoll(deltaTime);
            
            // 如果轮盘结束，随机确认一个道具
            if (rollEnded) {
                // 随机选择一个道具
                const itemTypes = [
                    ItemType.Mushroom,
                    ItemType.RedShell,
                    ItemType.GreenShell,
                    ItemType.BananaPeel,
                    ItemType.Star,
                    ItemType.Lightning,
                    ItemType.BlueShell,
                ];
                const randomItem = itemTypes[Math.floor(Math.random() * itemTypes.length)];
                this.confirmItemRoll(randomItem);
                
                // 重置反应延迟
                this.resetItemReactionDelay();
            }
            return;
        }
        
        // ===== 检查是否持有道具 =====
        const heldItem = this.getHeldItem();
        if (heldItem === null) {
            return;
        }
        
        // ===== 检查反应延迟 =====
        // 如果反应延迟计时器大于 0，减少计时器
        if (this.itemReactionTimer > 0) {
            this.itemReactionTimer -= deltaTime;
            return;
        }
        
        // ===== 检查道具使用冷却 =====
        if (this.itemUseCooldown > 0) {
            return;
        }
        
        // ===== 根据排名策略性使用道具 =====
        // 计算本卡丁车的排名
        const rank = this.calculateRank(track, racers);
        
        // 根据道具类型和排名决定是否使用
        let shouldUse = false;
        
        switch (heldItem) {
            case ItemType.Mushroom:
            case ItemType.Star:
                // 加速道具：排名靠后时使用
                if (rank > 1) {
                    shouldUse = true;
                }
                break;
                
            case ItemType.RedShell:
            case ItemType.GreenShell:
            case ItemType.BlueShell:
                // 攻击道具：排名靠前时使用
                if (rank <= 2) {
                    shouldUse = true;
                }
                break;
                
            case ItemType.BananaPeel:
                // 香蕉皮：排名靠前时放置
                if (rank <= 2) {
                    shouldUse = true;
                }
                break;
                
            case ItemType.Lightning:
                // 闪电：任何时候都可以使用
                shouldUse = true;
                break;
        }
        
        // 根据道具攻击性调整使用概率
        if (shouldUse) {
            // 攻击道具根据攻击性调整概率
            if (heldItem === ItemType.RedShell || 
                heldItem === ItemType.GreenShell || 
                heldItem === ItemType.BlueShell) {
                // 攻击性越高，使用概率越大
                if (Math.random() > this.personality.itemAggressiveness) {
                    shouldUse = false;
                }
            }
        }
        
        // 如果决定使用道具
        if (shouldUse) {
            // 使用道具
            this.useItem();
            
            // 设置道具使用冷却
            this.itemUseCooldown = this.itemUseCooldownDuration;
            
            // 重置反应延迟
            this.resetItemReactionDelay();
        }
    }

    /**
     * 计算本卡丁车的排名
     * 
     * 使用赛道进度比较所有赛车的排名：
     * 1. 获取所有赛车的赛道进度
     * 2. 按进度从高到低排序
     * 3. 找到本卡丁车的排名（1-4）
     * 
     * @param track - 赛道实例
     * @param racers - 所有赛车数组
     * @returns {number} 排名（1 = 第一名，2 = 第二名，以此类推）
     */
    private calculateRank(track: Track, racers: Kart[]): number {
        // 防御性检查：如果赛车数组为空，返回 4（最后一名）
        if (racers.length === 0) {
            return 4;
        }
        
        // 获取本卡丁车的赛道进度
        const position = this.position;
        const myProgress = track.getTrackPosition(position.x, position.z).progress;
        
        // 计算所有赛车的进度
        const progressList: { racer: Kart; progress: number }[] = [];
        
        for (const racer of racers) {
            const racerPos = racer.position;
            const progress = track.getTrackPosition(racerPos.x, racerPos.z).progress;
            progressList.push({ racer, progress });
        }
        
        // 按进度从高到低排序
        progressList.sort((a, b) => b.progress - a.progress);
        
        // 找到本卡丁车的排名
        for (let i = 0; i < progressList.length; i++) {
            if (progressList[i].racer === this) {
                return i + 1;
            }
        }
        
        // 未找到（理论上不会发生），返回最后一名
        return progressList.length;
    }

    /**
     * 重置道具反应延迟
     * 
     * 生成一个随机的反应延迟时间（0.5-1.5 秒）。
     */
    private resetItemReactionDelay(): void {
        // 随机生成 0.5-1.5 秒的反应延迟
        this.itemReactionDelay = 0.5 + Math.random() * 1.0;
        this.itemReactionTimer = this.itemReactionDelay;
    }

    /**
     * 检查是否有红龟壳正在追踪本卡丁车
     * 
     * 遍历所有投射物，检查是否有红龟壳在检测半径内。
     * 用于外部系统（如 Game.ts）判断是否需要触发躲避效果。
     * 
     * @param projectiles - 所有投射物数组
     * @returns {boolean} 是否有红龟壳正在追踪本卡丁车
     */
    public isRedShellTargeting(projectiles: Projectile[]): boolean {
        // 获取本卡丁车位置
        const position = this.position;
        
        // 遍历所有投射物
        for (const projectile of projectiles) {
            // 检查是否为红龟壳类型
            if (projectile.shellTypeValue !== ShellType.RedShell) {
                continue;
            }
            
            // 检查投射物是否活跃
            if (!projectile.isActive) {
                continue;
            }
            
            // 获取投射物位置
            const projectilePos = projectile.position;
            
            // 计算投射物到本卡丁车的距离
            const dx = projectilePos.x - position.x;
            const dz = projectilePos.z - position.z;
            const distance = Math.sqrt(dx * dx + dz * dz);
            
            // 检查是否在检测半径内
            if (distance <= this.dodgeDetectionRadius) {
                return true;
            }
        }
        
        return false;
    }

    /**
     * 获取 AI 角色名称
     * 
     * @returns {string} AI 角色名称
     */
    public getAIName(): string {
        return this.aiName;
    }

    /**
     * 获取 AI 输入（用于调试）
     * 
     * 返回当前帧的 AI 输入状态，包括：
     * - 加速、刹车、转向状态
     * - 目标点位置
     * - 是否正在躲避红龟壳
     * - 是否正在执行幽默行为
     * 
     * @returns {AIInput} 当前 AI 输入状态
     */
    public getAIInput(): AIInput {
        // 返回调试输入的副本
        return {
            isAccelerating: this.debugInput.isAccelerating,
            isBraking: this.debugInput.isBraking,
            isSteeringLeft: this.debugInput.isSteeringLeft,
            isSteeringRight: this.debugInput.isSteeringRight,
            targetPoint: this.debugInput.targetPoint.clone(),
            isDodging: this.debugInput.isDodging,
            isHumorous: this.debugInput.isHumorous,
        };
    }

    /**
     * 获取 AI 个性配置
     * 
     * @returns {AIPersonality} AI 个性配置
     */
    public getPersonality(): AIPersonality {
        return { ...this.personality };
    }

    /**
     * 获取当前横向偏移值
     * 
     * @returns {number} 当前横向偏移值
     */
    public getLateralOffset(): number {
        return this.currentLateralOffset;
    }
}