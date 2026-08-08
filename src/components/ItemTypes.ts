/**
 * ItemTypes.ts
 * 
 * 道具类型定义文件 - 定义 Phase 6 的道具类型、元数据和效果常量
 * 
 * 本文件实现了 Phase 6 的核心数据定义：
 * 1. ItemType 枚举：定义七种道具类型（蘑菇、红龟壳、绿龟壳、香蕉皮、星星、闪电、蓝龟壳）
 * 2. ItemDefinition 接口：定义道具的元数据（名称、图标、颜色、描述）
 * 3. ITEM_DEFINITIONS 记录：存储所有道具的元数据
 * 4. getRandomItem() 函数：随机选择一个道具类型
 * 5. 道具效果常量：蘑菇加速、红龟壳追踪、绿龟壳飞行、香蕉皮旋转、星星无敌、闪电缩小、蓝龟壳飞行等效果参数
 * 
 * 设计考虑：
 * - 使用字符串枚举而非数字枚举，便于调试和日志输出
 * - 图标使用 emoji 字符串，无需外部资源，符合无二进制资源约束
 * - 颜色使用十六进制字符串，便于 HUD 和粒子效果使用
 * - 所有常量使用 readonly 修饰，防止意外修改
 * - 本文件是纯数据定义模块，不依赖其他模块，便于独立测试和复用
 */

/**
 * 道具类型枚举
 * 
 * 定义 Phase 6 的七种道具类型：
 * - Mushroom（蘑菇）：提供 3 秒速度加成
 * - RedShell（红龟壳）：追踪最近的前方对手的投射物
 * - GreenShell（绿龟壳）：直线飞行并反弹墙壁的投射物
 * - BananaPeel（香蕉皮）：放置在卡丁车后方，被击中时旋转
 * - Star（星星）：5 秒无敌 + 彩虹拖尾 + 速度加成
 * - Lightning（闪电）：缩小所有对手 5 秒，屏幕短暂变暗
 * - BlueShell（蓝龟壳）：带翅膀飞向第一名并爆炸
 * 
 * 使用字符串枚举值，便于调试和日志输出
 */
export enum ItemType {
    /** 蘑菇 - 提供 3 秒速度加成 */
    Mushroom = 'mushroom',
    
    /** 红龟壳 - 追踪最近的前方对手的投射物 */
    RedShell = 'red_shell',
    
    /** 绿龟壳 - 直线飞行并反弹墙壁的投射物 */
    GreenShell = 'green_shell',
    
    /** 香蕉皮 - 放置在卡丁车后方，被击中时旋转 */
    BananaPeel = 'banana_peel',
    
    /** 星星 - 5 秒无敌 + 彩虹拖尾 + 速度加成 */
    Star = 'star',
    
    /** 闪电 - 缩小所有对手 5 秒，屏幕短暂变暗 */
    Lightning = 'lightning',
    
    /** 蓝龟壳 - 带翅膀飞向第一名并爆炸 */
    BlueShell = 'blue_shell',
}

/**
 * 道具定义接口
 * 
 * 定义道具的元数据，用于 HUD 显示和道具行为配置：
 * - type：道具类型（与 ItemType 枚举对应）
 * - name：道具的中文名称
 * - icon：道具的 emoji 图标（用于 HUD 显示）
 * - color：道具的主题颜色（十六进制字符串）
 * - description：道具的中文描述
 * 
 * 设计考虑：
 * - 图标使用 emoji 字符串，无需外部图片资源
 * - 颜色使用十六进制字符串，便于 THREE.js 和 CSS 直接使用
 * - 描述用于 HUD 提示和调试输出
 */
export interface ItemDefinition {
    /** 道具类型 */
    type: ItemType;
    
    /** 道具的中文名称 */
    name: string;
    
    /** 道具的 emoji 图标（用于 HUD 显示） */
    icon: string;
    
    /** 道具的主题颜色（十六进制字符串） */
    color: string;
    
    /** 道具的中文描述 */
    description: string;
}

/**
 * 道具定义记录
 * 
 * 存储所有道具的元数据，以 ItemType 为键。
 * 使用 Record 类型确保所有道具类型都有对应的定义。
 * 
 * 设计考虑：
 * - 使用 Record<ItemType, ItemDefinition> 类型，编译时确保完整性
 * - 所有道具定义集中管理，便于维护和扩展
 * - 颜色使用明亮饱和的卡通风格颜色
 */
export const ITEM_DEFINITIONS: Record<ItemType, ItemDefinition> = {
    // ===== 蘑菇 =====
    // 红色蘑菇，经典的马里奥道具
    // 颜色使用明亮的红色（0xFF4444），与蘑菇的经典形象一致
    [ItemType.Mushroom]: {
        type: ItemType.Mushroom,
        name: '蘑菇',
        icon: '🍄',
        color: '#FF4444',
        description: '获得 3 秒速度加成！',
    },
    
    // ===== 红龟壳 =====
    // 红色龟壳，追踪最近的前方对手
    // 颜色使用明亮的红色（0xFF3333），与红龟壳的经典形象一致
    [ItemType.RedShell]: {
        type: ItemType.RedShell,
        name: '红龟壳',
        icon: '🐢',
        color: '#FF3333',
        description: '追踪最近的前方对手！',
    },
    
    // ===== 绿龟壳 =====
    // 绿色龟壳，直线飞行并反弹墙壁
    // 颜色使用明亮的绿色（0x44CC44），与龟壳的经典形象一致
    [ItemType.GreenShell]: {
        type: ItemType.GreenShell,
        name: '绿龟壳',
        icon: '🐢',
        color: '#44CC44',
        description: '直线飞行的龟壳，反弹墙壁！',
    },
    
    // ===== 香蕉皮 =====
    // 黄色香蕉皮，放置在卡丁车后方
    // 颜色使用明亮的黄色（0xFFDD00），与香蕉的经典形象一致
    [ItemType.BananaPeel]: {
        type: ItemType.BananaPeel,
        name: '香蕉皮',
        icon: '🍌',
        color: '#FFDD00',
        description: '放置在后方，被击中时旋转！',
    },
    
    // ===== 星星 =====
    // 金色星星，提供无敌和速度加成
    // 颜色使用明亮的金色（0xFFD700），与星星的经典形象一致
    [ItemType.Star]: {
        type: ItemType.Star,
        name: '星星',
        icon: '⭐',
        color: '#FFD700',
        description: '5 秒无敌 + 彩虹拖尾！',
    },
    
    // ===== 闪电 =====
    // 黄色闪电，缩小所有对手
    // 颜色使用明亮的黄色（0xFFFF00），与闪电的经典形象一致
    [ItemType.Lightning]: {
        type: ItemType.Lightning,
        name: '闪电',
        icon: '⚡',
        color: '#FFFF00',
        description: '缩小所有对手 5 秒！',
    },
    
    // ===== 蓝龟壳 =====
    // 蓝色龟壳，带翅膀飞向第一名并爆炸
    // 颜色使用明亮的蓝色（0x4488FF），与蓝龟壳的经典形象一致
    [ItemType.BlueShell]: {
        type: ItemType.BlueShell,
        name: '蓝龟壳',
        icon: '🐢',
        color: '#4488FF',
        description: '飞向第一名并爆炸！',
    },
};

    /**
     * 获取所有道具类型数组
     * 
     * 从 ItemType 枚举中提取所有道具类型，用于随机选择。
     * 使用 Object.values() 获取枚举的所有值。
     * 
     * 此函数同时用于道具轮盘（roulette）系统：
     * - 在道具轮盘动画期间，HUD 需要循环显示所有道具类型
     * - Game.ts 使用此函数获取所有道具类型，实现轮盘循环显示
     * 
     * @returns {ItemType[]} 所有道具类型的数组
     */
    export function getAllItemTypes(): ItemType[] {
    // 使用 Object.values 获取枚举的所有值
    // 注意：Object.values 返回的是字符串数组，需要类型断言为 ItemType[]
    return Object.values(ItemType) as ItemType[];
}

/**
 * 随机选择一个道具类型
 * 
 * 使用均匀分布随机选择一个道具类型。
 * 所有道具的出现概率相同。
 * 
 * 实现方式：
 * 1. 获取所有道具类型数组
 * 2. 使用 Math.random() 生成 [0, 1) 的随机数
 * 3. 乘以数组长度并向下取整，得到随机索引
 * 4. 返回对应索引的道具类型
 * 
 * @returns {ItemType} 随机选择的道具类型
 */
export function getRandomItem(): ItemType {
    // 获取所有道具类型数组
    const allTypes = getAllItemTypes();
    
    // 生成随机索引
    // Math.random() 返回 [0, 1) 的随机数
    // 乘以数组长度得到 [0, length) 的随机数
    // Math.floor() 向下取整得到 [0, length-1] 的整数索引
    const randomIndex = Math.floor(Math.random() * allTypes.length);
    
    // 返回随机选择的道具类型
    return allTypes[randomIndex];
}

// ==================== 道具效果常量 ====================
// 所有道具效果参数集中定义，便于调优和维护
// 使用 readonly 修饰，防止意外修改

// ===== 蘑菇效果常量 =====

/** 蘑菇加速持续时间（秒）- 蘑菇提供速度加成的持续时间 */
export const MUSHROOM_BOOST_DURATION: number = 3.0;

/** 蘑菇最大速度倍率 - 蘑菇加速时的最大速度 = 基础最大速度 × 此倍率 */
export const MUSHROOM_MAX_SPEED_MULTIPLIER: number = 1.6;

/** 蘑菇加速度加成（单位/秒²）- 蘑菇加速时额外增加的加速度 */
export const MUSHROOM_ACCELERATION_BONUS: number = 40;

// ===== 红龟壳效果常量 =====

/** 红龟壳飞行速度（单位/秒）- 红龟壳追踪飞行时的速度 */
export const RED_SHELL_SPEED: number = 25;

/** 红龟壳生命周期（秒）- 红龟壳存在的最长时间，超时自动消失 */
export const RED_SHELL_LIFETIME: number = 6.0;

/** 红龟壳碰撞半径（单位）- 红龟壳的圆形碰撞体半径 */
export const RED_SHELL_RADIUS: number = 0.5;

/** 红龟壳追踪转向速率（弧度/秒）- 红龟壳追踪目标时的最大转向速度 */
export const RED_SHELL_TURN_RATE: number = 3.0;

/** 红龟壳追踪检测半径（单位）- 红龟壳检测前方对手的最大距离 */
export const RED_SHELL_HOMING_RADIUS: number = 30;

// ===== 绿龟壳效果常量 =====

/** 绿龟壳飞行速度（单位/秒）- 绿龟壳直线飞行的速度 */
export const GREEN_SHELL_SPEED: number = 30;

/** 绿龟壳生命周期（秒）- 绿龟壳存在的最长时间，超时自动消失 */
export const GREEN_SHELL_LIFETIME: number = 5.0;

/** 绿龟壳碰撞半径（单位）- 绿龟壳的圆形碰撞体半径 */
export const GREEN_SHELL_RADIUS: number = 0.5;

// ===== 香蕉皮效果常量 =====

/** 香蕉皮旋转持续时间（秒）- 被香蕉皮击中后的旋转持续时间 */
export const BANANA_SPIN_DURATION: number = 1.5;

/** 香蕉皮碰撞半径（单位）- 香蕉皮的圆形碰撞体半径 */
export const BANANA_RADIUS: number = 0.6;

// ===== 星星效果常量 =====

/** 星星无敌持续时间（秒）- 星星提供的无敌状态持续时间 */
export const STAR_DURATION: number = 5.0;

/** 星星最大速度倍率 - 星星激活时的最大速度 = 基础最大速度 × 此倍率 */
export const STAR_MAX_SPEED_MULTIPLIER: number = 1.5;

/** 星星加速度加成（单位/秒²）- 星星激活时额外增加的加速度 */
export const STAR_ACCELERATION_BONUS: number = 30;

// ===== 闪电效果常量 =====

/** 闪电缩小持续时间（秒）- 被闪电击中后的缩小状态持续时间 */
export const LIGHTNING_SHRINK_DURATION: number = 5.0;

/** 闪电缩小比例 - 被闪电击中后的卡丁车缩放比例（0.5 表示缩小到一半） */
export const LIGHTNING_SHRINK_SCALE: number = 0.5;

/** 闪电缩小速度倍率 - 被闪电击中后的最大速度 = 基础最大速度 × 此倍率 */
export const LIGHTNING_SPEED_MULTIPLIER: number = 0.6;

// ===== 蓝龟壳效果常量 =====

/** 蓝龟壳飞行速度（单位/秒）- 蓝龟壳飞向第一名时的速度 */
export const BLUE_SHELL_SPEED: number = 35;

/** 蓝龟壳生命周期（秒）- 蓝龟壳存在的最长时间，超时自动消失 */
export const BLUE_SHELL_LIFETIME: number = 8.0;

/** 蓝龟壳碰撞半径（单位）- 蓝龟壳的圆形碰撞体半径 */
export const BLUE_SHELL_RADIUS: number = 0.6;

/** 蓝龟壳爆炸半径（单位）- 蓝龟壳爆炸时的伤害范围 */
export const BLUE_SHELL_EXPLOSION_RADIUS: number = 3.0;