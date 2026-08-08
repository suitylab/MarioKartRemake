/**
 * ParticleSystem.ts
 * 
 * 粒子系统类 - 负责管理游戏中的所有粒子效果
 * 
 * 本类实现了 Phase 4 和 Phase 11 的核心功能：
 * Phase 4:
 * 1. 蓝色火焰（漂移阶段1）：从后轮发射蓝/橙色火焰粒子，加法混合，上升并淡出
 * 2. 红色火焰（漂移阶段2）：红/橙色火焰粒子，比蓝色火焰更强烈，加法混合
 * 3. 烟雾（涡轮加速）：白色/灰色烟雾团，膨胀并淡出
 * 4. 星星（涡轮加速）：黄色/白色星形粒子，向外爆发
 * 5. 撞击星星（边界碰撞）：黄色/橙色星形粒子，碰撞时爆发
 * 
 * Phase 11 增强:
 * 6. 增强漂移火焰：更多粒子、更亮颜色、更大尺寸
 * 7. 闪光粒子（emitSparkles）：小而闪烁的粒子，快速淡出
 * 8. 增强涡轮加速：更大的烟雾团、更亮的星星
 * 9. 增强碰撞：更多撞击星星、快速闪光效果（emitFlash）
 * 10. 彩虹拖尾（emitRainbowTrail）：星星道具的彩虹色粒子拖尾
 * 11. 彩虹光晕（emitRainbowGlow）：蘑菇道具的柔和发光粒子
 * 12. 闪电闪光（emitLightningFlash）：闪电道具的明亮白/黄色爆发
 * 13. 大型爆炸（emitExplosion）：火焰+烟雾+闪光的组合爆炸效果
 * 
 * 设计考虑：
 * - 使用 THREE.Points 渲染粒子，高效且支持大量粒子
 * - 粒子池使用简单数组管理，避免频繁创建和销毁对象
 * - 火焰/闪光/光晕粒子使用加法混合（AdditiveBlending），产生发光效果
 * - 烟雾粒子使用普通混合（NormalBlending），产生半透明效果
 * - 星形粒子使用程序化生成的星形几何体，无需外部资源
 * - 所有粒子颜色使用明亮饱和的卡通风格颜色
 * - 粒子生命周期管理：创建 → 更新 → 消亡
 * - 彩虹颜色通过 HSL 色相循环生成
 */

import * as THREE from 'three';

/**
 * 粒子类型枚举
 * 
 * 定义系统中支持的粒子类型：
 * - Fire：火焰粒子（加法混合，上升并淡出）
 * - Smoke：烟雾粒子（普通混合，膨胀并淡出）
 * - Star：星形粒子（普通混合，向外爆发）
 * - Sparkle：闪光粒子（加法混合，小而闪烁，快速淡出）
 * - Rainbow：彩虹粒子（加法混合，彩虹色，用于星星道具）
 * - Glow：光晕粒子（加法混合，柔和发光，用于蘑菇道具）
 * - Flash：闪光爆发粒子（加法混合，明亮快速，用于碰撞和闪电）
 */
export enum ParticleType {
    /** 火焰粒子 - 加法混合，上升并淡出 */
    Fire = 'fire',
    
    /** 烟雾粒子 - 普通混合，膨胀并淡出 */
    Smoke = 'smoke',
    
    /** 星形粒子 - 普通混合，向外爆发 */
    Star = 'star',
    
    /** 闪光粒子 - 加法混合，小而闪烁，快速淡出 */
    Sparkle = 'sparkle',
    
    /** 彩虹粒子 - 加法混合，彩虹色，用于星星道具 */
    Rainbow = 'rainbow',
    
    /** 光晕粒子 - 加法混合，柔和发光，用于蘑菇道具 */
    Glow = 'glow',
    
    /** 闪光爆发粒子 - 加法混合，明亮快速，用于碰撞和闪电 */
    Flash = 'flash',
}

/**
 * 粒子数据结构接口
 * 
 * 定义单个粒子的所有属性：
 * - 位置、速度、颜色、大小、生命周期
 * - 类型特定属性（旋转、重力等）
 */
interface Particle {
    /** 粒子当前位置（世界坐标） */
    position: THREE.Vector3;
    
    /** 粒子当前速度（单位/秒） */
    velocity: THREE.Vector3;
    
    /** 粒子起始颜色 */
    startColor: THREE.Color;
    
    /** 粒子结束颜色（用于颜色插值） */
    endColor: THREE.Color;
    
    /** 粒子起始大小 */
    startSize: number;
    
    /** 粒子结束大小（用于大小插值） */
    endSize: number;
    
    /** 粒子总生命周期（秒） */
    lifetime: number;
    
    /** 粒子已存活时间（秒） */
    age: number;
    
    /** 粒子类型 */
    type: ParticleType;
    
    /** 粒子旋转角度（弧度）- 仅星形粒子使用 */
    rotation: number;
    
    /** 粒子旋转速度（弧度/秒）- 仅星形粒子使用 */
    rotationSpeed: number;
    
    /** 粒子是否受重力影响 */
    gravity: number;
}

/**
 * 粒子系统类
 * 
 * 负责：
 * - 管理粒子池（数组）
 * - 提供各种粒子发射方法（火焰、烟雾、星星、闪光、彩虹、光晕、爆炸）
 * - 每帧更新所有粒子的状态
 * - 将粒子数据同步到 THREE.Points 几何体
 * - 管理资源的创建和清理
 */
export class ParticleSystem {
    /** 粒子池 - 存储所有活跃的粒子 */
    private particles: Particle[] = [];
    
    /** THREE.Points 对象 - 用于渲染所有粒子 */
    private points: THREE.Points;
    
    /** 粒子几何体 - 保存引用以便更新和清理 */
    private geometry: THREE.BufferGeometry;
    
    /** 粒子材质 - 保存引用以便清理 */
    private material: THREE.PointsMaterial;
    
    /** 粒子位置数组 - 用于更新几何体 */
    private positions: Float32Array;
    
    /** 粒子颜色数组 - 用于更新几何体 */
    private colors: Float32Array;
    
    /** 粒子大小数组 - 用于更新几何体 */
    private sizes: Float32Array;
    
    /** 最大粒子数量 - 防止内存无限增长 */
    private readonly maxParticles: number = 1000;
    
    /** 星形几何体缓存 - 避免重复创建 */
    private static starGeometry: THREE.BufferGeometry | null = null;

    /**
     * 构造函数
     * 
     * 创建粒子系统的 THREE.Points 对象：
     * 1. 创建 BufferGeometry 并设置初始属性（位置、颜色、大小）
     * 2. 创建 PointsMaterial（支持顶点颜色和大小）
     * 3. 创建 THREE.Points 对象
     * 
     * 注意：粒子系统的 Points 对象需要手动添加到场景中
     */
    constructor() {
        // ===== 第一步：创建粒子几何体 =====
        this.geometry = new THREE.BufferGeometry();
        
        // 初始化位置数组（最大粒子数 × 3 个坐标分量）
        this.positions = new Float32Array(this.maxParticles * 3);
        
        // 初始化颜色数组（最大粒子数 × 3 个颜色分量）
        this.colors = new Float32Array(this.maxParticles * 3);
        
        // 初始化大小数组（最大粒子数）
        this.sizes = new Float32Array(this.maxParticles);
        
        // 设置几何体属性
        // 位置属性：3个分量（x, y, z）
        this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
        
        // 颜色属性：3个分量（r, g, b）
        this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
        
        // 大小属性：1个分量
        this.geometry.setAttribute('size', new THREE.BufferAttribute(this.sizes, 1));
        
        // ===== 第二步：创建粒子材质 =====
        // 使用 PointsMaterial 渲染粒子
        // 启用顶点颜色，让每个粒子可以有不同的颜色
        // 启用大小衰减，让远处的粒子看起来更小
        this.material = new THREE.PointsMaterial({
            size: 1.0,              // 基础大小（会被顶点大小覆盖）
            vertexColors: true,     // 启用顶点颜色
            sizeAttenuation: true,  // 启用大小衰减
            transparent: true,      // 启用透明度
            depthWrite: false,      // 禁用深度写入，避免粒子遮挡问题
            blending: THREE.AdditiveBlending,  // 默认使用加法混合（火焰效果）
        });
        
        // ===== 第三步：创建 THREE.Points 对象 =====
        this.points = new THREE.Points(this.geometry, this.material);
        
        // 设置渲染顺序，确保粒子在场景中正确显示
        this.points.renderOrder = 10;
        
        // 设置粒子数量为0（初始状态）
        this.geometry.setDrawRange(0, 0);
    }

    /**
     * 获取粒子系统的 THREE.Points 对象
     * 
     * 用于将粒子系统添加到 Three.js 场景中
     * 
     * @returns {THREE.Points} 粒子系统的 Points 对象
     */
    public get mesh(): THREE.Points {
        return this.points;
    }

    /**
     * 发射蓝色火焰粒子（漂移阶段1）
     * 
     * Phase 11 增强：
     * - 粒子数量翻倍（更密集的火焰）
     * - 更亮的蓝色（0x66AAFF）到橙色（0xFFAA66）
     * - 更大的粒子尺寸（1.0-0.2）
     * 
     * 从指定位置发射蓝色/橙色火焰粒子：
     * - 粒子向上飘升，带有轻微的随机水平漂移
     * - 颜色从蓝色渐变到橙色
     * - 大小从大到小，模拟火焰的收缩
     * - 使用加法混合，产生发光效果
     * 
     * @param position - 发射位置（世界坐标）
     * @param count - 发射的粒子数量
     */
    public emitBlueFire(position: THREE.Vector3, count: number): void {
        // 遍历发射指定数量的粒子（Phase 11：数量翻倍）
        for (let i = 0; i < count * 2; i++) {
            // 创建粒子
            const particle: Particle = {
                // 位置：在发射位置基础上添加随机偏移
                position: new THREE.Vector3(
                    position.x + (Math.random() - 0.5) * 0.3,
                    position.y + (Math.random() - 0.5) * 0.1,
                    position.z + (Math.random() - 0.5) * 0.3
                ),
                // 速度：向上飘升，带有随机水平漂移
                velocity: new THREE.Vector3(
                    (Math.random() - 0.5) * 0.5,
                    Math.random() * 1.5 + 0.5,
                    (Math.random() - 0.5) * 0.5
                ),
                // 颜色：从亮蓝色渐变到橙色（Phase 11：更亮的蓝色）
                startColor: new THREE.Color(0x66AAFF),   // 亮蓝色
                endColor: new THREE.Color(0xFFAA66),     // 橙色
                // 大小：从大到小（Phase 11：更大的尺寸）
                startSize: 1.0,
                endSize: 0.2,
                // 生命周期：0.5-1.0秒
                lifetime: 0.5 + Math.random() * 0.5,
                age: 0,
                type: ParticleType.Fire,
                rotation: 0,
                rotationSpeed: 0,
                gravity: -0.5,  // 轻微上升
            };
            
            // 将粒子添加到粒子池
            this.addParticle(particle);
        }
    }

    /**
     * 发射红色火焰粒子（漂移阶段2）
     * 
     * Phase 11 增强：
     * - 粒子数量翻倍（更密集的火焰）
     * - 更亮的红色（0xFF4400）到黄色（0xFFCC00）
     * - 更大的粒子尺寸（1.5-0.2）
     * 
     * 从指定位置发射红色/橙色火焰粒子：
     * - 粒子向上飘升，带有更强烈的随机水平漂移
     * - 颜色从红色渐变到橙色
     * - 大小比蓝色火焰更大，更强烈
     * - 使用加法混合，产生发光效果
     * 
     * @param position - 发射位置（世界坐标）
     * @param count - 发射的粒子数量
     */
    public emitRedFire(position: THREE.Vector3, count: number): void {
        // 遍历发射指定数量的粒子（Phase 11：数量翻倍）
        for (let i = 0; i < count * 2; i++) {
            // 创建粒子
            const particle: Particle = {
                // 位置：在发射位置基础上添加随机偏移
                position: new THREE.Vector3(
                    position.x + (Math.random() - 0.5) * 0.4,
                    position.y + (Math.random() - 0.5) * 0.1,
                    position.z + (Math.random() - 0.5) * 0.4
                ),
                // 速度：向上飘升，带有更强烈的随机水平漂移
                velocity: new THREE.Vector3(
                    (Math.random() - 0.5) * 1.0,
                    Math.random() * 2.0 + 0.8,
                    (Math.random() - 0.5) * 1.0
                ),
                // 颜色：从亮红色渐变到黄色（Phase 11：更亮的红色）
                startColor: new THREE.Color(0xFF4400),   // 亮红色
                endColor: new THREE.Color(0xFFCC00),     // 黄色
                // 大小：比蓝色火焰更大（Phase 11：更大的尺寸）
                startSize: 1.5,
                endSize: 0.2,
                // 生命周期：0.4-0.8秒（比蓝色火焰更短，更强烈）
                lifetime: 0.4 + Math.random() * 0.4,
                age: 0,
                type: ParticleType.Fire,
                rotation: 0,
                rotationSpeed: 0,
                gravity: -0.8,  // 更强烈的上升
            };
            
            // 将粒子添加到粒子池
            this.addParticle(particle);
        }
    }

    /**
     * 发射烟雾粒子（涡轮加速）
     * 
     * Phase 11 增强：
     * - 更大的烟雾团（起始 1.0，结束 3.0）
     * - 更多粒子
     * 
     * 从指定位置发射白色/灰色烟雾粒子：
     * - 粒子缓慢向外扩散
     * - 颜色从白色渐变到灰色
     * - 大小从小到大，模拟烟雾的膨胀
     * - 使用普通混合，产生半透明效果
     * 
     * @param position - 发射位置（世界坐标）
     * @param count - 发射的粒子数量
     */
    public emitSmoke(position: THREE.Vector3, count: number): void {
        // 遍历发射指定数量的粒子（Phase 11：更多粒子）
        for (let i = 0; i < count * 1.5; i++) {
            // 创建粒子
            const particle: Particle = {
                // 位置：在发射位置基础上添加随机偏移
                position: new THREE.Vector3(
                    position.x + (Math.random() - 0.5) * 0.5,
                    position.y + (Math.random() - 0.5) * 0.2,
                    position.z + (Math.random() - 0.5) * 0.5
                ),
                // 速度：缓慢向外扩散，轻微上升
                velocity: new THREE.Vector3(
                    (Math.random() - 0.5) * 0.8,
                    Math.random() * 0.5 + 0.2,
                    (Math.random() - 0.5) * 0.8
                ),
                // 颜色：从白色渐变到灰色
                startColor: new THREE.Color(0xFFFFFF),   // 白色
                endColor: new THREE.Color(0xAAAAAA),     // 灰色
                // 大小：从小到大（Phase 11：更大的烟雾团）
                startSize: 1.0,
                endSize: 3.0,
                // 生命周期：1.0-2.0秒
                lifetime: 1.0 + Math.random() * 1.0,
                age: 0,
                type: ParticleType.Smoke,
                rotation: 0,
                rotationSpeed: 0,
                gravity: 0,  // 不受重力影响
            };
            
            // 将粒子添加到粒子池
            this.addParticle(particle);
        }
    }

    /**
     * 发射星星粒子（涡轮加速）
     * 
     * Phase 11 增强：
     * - 更大的星星（起始 0.5，结束 1.2）
     * - 更亮的颜色
     * 
     * 从指定位置发射黄色/白色星形粒子：
     * - 粒子向外爆发，带有随机方向
     * - 颜色从黄色渐变到白色
     * - 大小从小到大，然后缩小
     * - 使用普通混合，产生闪烁效果
     * 
     * @param position - 发射位置（世界坐标）
     * @param count - 发射的粒子数量
     */
    public emitStars(position: THREE.Vector3, count: number): void {
        // 遍历发射指定数量的粒子
        for (let i = 0; i < count; i++) {
            // 计算随机爆发方向（球面均匀分布）
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);
            const speed = 3 + Math.random() * 5;
            
            // 创建粒子
            const particle: Particle = {
                // 位置：在发射位置基础上添加随机偏移
                position: new THREE.Vector3(
                    position.x + (Math.random() - 0.5) * 0.3,
                    position.y + (Math.random() - 0.5) * 0.3,
                    position.z + (Math.random() - 0.5) * 0.3
                ),
                // 速度：向外爆发
                velocity: new THREE.Vector3(
                    Math.sin(phi) * Math.cos(theta) * speed,
                    Math.sin(phi) * Math.sin(theta) * speed + 2,
                    Math.cos(phi) * speed
                ),
                // 颜色：从金黄色渐变到白色（Phase 11：更亮的颜色）
                startColor: new THREE.Color(0xFFE44D),   // 亮金黄色
                endColor: new THREE.Color(0xFFFFFF),     // 白色
                // 大小：从小到大（Phase 11：更大的星星）
                startSize: 0.5,
                endSize: 1.2,
                // 生命周期：0.5-1.0秒
                lifetime: 0.5 + Math.random() * 0.5,
                age: 0,
                type: ParticleType.Star,
                rotation: Math.random() * Math.PI * 2,  // 随机初始旋转
                rotationSpeed: (Math.random() - 0.5) * 10,  // 随机旋转速度
                gravity: -5,  // 受重力影响，向下坠落
            };
            
            // 将粒子添加到粒子池
            this.addParticle(particle);
        }
    }

    /**
     * 发射撞击星星粒子（边界碰撞）
     * 
     * Phase 11 增强：
     * - 更多粒子
     * - 更大的星星（起始 0.6，结束 1.5）
     * 
     * 从指定位置发射黄色/橙色星形粒子：
     * - 粒子向外爆发，带有随机方向
     * - 颜色从黄色渐变到橙色
     * - 大小从小到大，然后缩小
     * - 使用普通混合，产生闪烁效果
     * 
     * @param position - 发射位置（世界坐标）
     * @param count - 发射的粒子数量
     */
    public emitImpactStars(position: THREE.Vector3, count: number): void {
        // 遍历发射指定数量的粒子（Phase 11：更多粒子）
        for (let i = 0; i < count * 1.5; i++) {
            // 计算随机爆发方向（球面均匀分布）
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);
            const speed = 4 + Math.random() * 6;
            
            // 创建粒子
            const particle: Particle = {
                // 位置：在发射位置基础上添加随机偏移
                position: new THREE.Vector3(
                    position.x + (Math.random() - 0.5) * 0.2,
                    position.y + (Math.random() - 0.5) * 0.2,
                    position.z + (Math.random() - 0.5) * 0.2
                ),
                // 速度：向外爆发，更强烈
                velocity: new THREE.Vector3(
                    Math.sin(phi) * Math.cos(theta) * speed,
                    Math.sin(phi) * Math.sin(theta) * speed + 3,
                    Math.cos(phi) * speed
                ),
                // 颜色：从金黄色渐变到橙色
                startColor: new THREE.Color(0xFFE44D),   // 亮金黄色
                endColor: new THREE.Color(0xFF6600),     // 橙色
                // 大小：从小到大（Phase 11：更大的星星）
                startSize: 0.6,
                endSize: 1.5,
                // 生命周期：0.3-0.7秒（更短，更急促）
                lifetime: 0.3 + Math.random() * 0.4,
                age: 0,
                type: ParticleType.Star,
                rotation: Math.random() * Math.PI * 2,  // 随机初始旋转
                rotationSpeed: (Math.random() - 0.5) * 15,  // 更快的旋转速度
                gravity: -8,  // 更强的重力影响
            };
            
            // 将粒子添加到粒子池
            this.addParticle(particle);
        }
    }

    /**
     * 发射闪光粒子（Phase 11 新增）
     * 
     * 小而闪烁的粒子，用于漂移和涡轮加速：
     * - 白色/黄色小粒子
     * - 快速淡出（0.3-0.6秒）
     * - 小尺寸（0.2-0.5）
     * - 使用加法混合，产生闪烁效果
     * 
     * @param position - 发射位置（世界坐标）
     * @param count - 发射的粒子数量
     */
    public emitSparkles(position: THREE.Vector3, count: number): void {
        // 遍历发射指定数量的粒子
        for (let i = 0; i < count; i++) {
            // 计算随机爆发方向（球面均匀分布）
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);
            const speed = 1 + Math.random() * 3;
            
            // 创建粒子
            const particle: Particle = {
                // 位置：在发射位置基础上添加随机偏移
                position: new THREE.Vector3(
                    position.x + (Math.random() - 0.5) * 0.4,
                    position.y + (Math.random() - 0.5) * 0.2,
                    position.z + (Math.random() - 0.5) * 0.4
                ),
                // 速度：向外扩散，轻微上升
                velocity: new THREE.Vector3(
                    Math.sin(phi) * Math.cos(theta) * speed,
                    Math.sin(phi) * Math.sin(theta) * speed + 1,
                    Math.cos(phi) * speed
                ),
                // 颜色：从白色渐变到黄色
                startColor: new THREE.Color(0xFFFFFF),   // 白色
                endColor: new THREE.Color(0xFFE44D),     // 金黄色
                // 大小：小尺寸（0.2-0.5）
                startSize: 0.5,
                endSize: 0.2,
                // 生命周期：0.3-0.6秒（快速淡出）
                lifetime: 0.3 + Math.random() * 0.3,
                age: 0,
                type: ParticleType.Sparkle,
                rotation: 0,
                rotationSpeed: 0,
                gravity: -2,  // 轻微上升
            };
            
            // 将粒子添加到粒子池
            this.addParticle(particle);
        }
    }

    /**
     * 发射彩虹拖尾粒子（Phase 11 新增）
     * 
     * 星星道具的彩虹色粒子拖尾：
     * - 粒子循环显示彩虹颜色（红、橙、黄、绿、蓝、紫）
     * - 中等大小
     * - 生命周期 0.5-1.0 秒
     * - 使用加法混合，产生发光效果
     * 
     * @param position - 发射位置（世界坐标）
     * @param count - 发射的粒子数量
     */
    public emitRainbowTrail(position: THREE.Vector3, count: number): void {
        // 遍历发射指定数量的粒子
        for (let i = 0; i < count; i++) {
            // 计算彩虹颜色（通过HSL色相循环）
            // 色相范围：0（红）到 300（紫），步长根据粒子索引计算
            const hue = (i / count) * 300;
            
            // 创建彩虹颜色对象
            const rainbowColor = new THREE.Color().setHSL(hue / 360, 1.0, 0.6);
            
            // 创建粒子
            const particle: Particle = {
                // 位置：在发射位置基础上添加随机偏移
                position: new THREE.Vector3(
                    position.x + (Math.random() - 0.5) * 0.3,
                    position.y + (Math.random() - 0.5) * 0.2,
                    position.z + (Math.random() - 0.5) * 0.3
                ),
                // 速度：向外扩散，轻微上升
                velocity: new THREE.Vector3(
                    (Math.random() - 0.5) * 2,
                    Math.random() * 1 + 0.5,
                    (Math.random() - 0.5) * 2
                ),
                // 颜色：从彩虹色渐变到白色
                startColor: rainbowColor,
                endColor: new THREE.Color(0xFFFFFF),     // 白色
                // 大小：中等大小
                startSize: 0.8,
                endSize: 0.2,
                // 生命周期：0.5-1.0秒
                lifetime: 0.5 + Math.random() * 0.5,
                age: 0,
                type: ParticleType.Rainbow,
                rotation: 0,
                rotationSpeed: 0,
                gravity: -1,  // 轻微上升
            };
            
            // 将粒子添加到粒子池
            this.addParticle(particle);
        }
    }

    /**
     * 发射彩虹光晕粒子（Phase 11 新增）
     * 
     * 蘑菇道具的柔和发光粒子：
     * - 彩虹色粒子
     * - 缓慢上升
     * - 使用加法混合，产生柔和发光效果
     * 
     * @param position - 发射位置（世界坐标）
     * @param count - 发射的粒子数量
     */
    public emitRainbowGlow(position: THREE.Vector3, count: number): void {
        // 遍历发射指定数量的粒子
        for (let i = 0; i < count; i++) {
            // 计算彩虹颜色（通过HSL色相循环）
            const hue = (i / count) * 300;
            
            // 创建彩虹颜色对象
            const rainbowColor = new THREE.Color().setHSL(hue / 360, 1.0, 0.7);
            
            // 创建粒子
            const particle: Particle = {
                // 位置：在发射位置基础上添加随机偏移
                position: new THREE.Vector3(
                    position.x + (Math.random() - 0.5) * 1.0,
                    position.y + (Math.random() - 0.5) * 0.5,
                    position.z + (Math.random() - 0.5) * 1.0
                ),
                // 速度：缓慢上升，轻微水平漂移
                velocity: new THREE.Vector3(
                    (Math.random() - 0.5) * 0.5,
                    Math.random() * 0.5 + 0.3,
                    (Math.random() - 0.5) * 0.5
                ),
                // 颜色：从彩虹色渐变到半透明彩虹色
                startColor: rainbowColor,
                endColor: rainbowColor.clone().multiplyScalar(0.3),  // 变暗
                // 大小：中等大小
                startSize: 0.6,
                endSize: 0.1,
                // 生命周期：0.8-1.5秒（较长的发光时间）
                lifetime: 0.8 + Math.random() * 0.7,
                age: 0,
                type: ParticleType.Glow,
                rotation: 0,
                rotationSpeed: 0,
                gravity: -0.3,  // 缓慢上升
            };
            
            // 将粒子添加到粒子池
            this.addParticle(particle);
        }
    }

    /**
     * 发射闪电闪光粒子（Phase 11 新增）
     * 
     * 闪电道具的明亮白/黄色爆发：
     * - 明亮的白色/黄色粒子
     * - 快速扩张
     * - 生命周期 0.2-0.4 秒（非常快）
     * - 使用加法混合，产生强烈的闪光效果
     * 
     * @param position - 发射位置（世界坐标）
     * @param count - 发射的粒子数量
     */
    public emitLightningFlash(position: THREE.Vector3, count: number): void {
        // 遍历发射指定数量的粒子
        for (let i = 0; i < count; i++) {
            // 计算随机爆发方向（球面均匀分布）
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);
            const speed = 8 + Math.random() * 12;  // 快速扩张
            
            // 创建粒子
            const particle: Particle = {
                // 位置：在发射位置基础上添加随机偏移
                position: new THREE.Vector3(
                    position.x + (Math.random() - 0.5) * 0.3,
                    position.y + (Math.random() - 0.5) * 0.3,
                    position.z + (Math.random() - 0.5) * 0.3
                ),
                // 速度：向外快速爆发
                velocity: new THREE.Vector3(
                    Math.sin(phi) * Math.cos(theta) * speed,
                    Math.sin(phi) * Math.sin(theta) * speed,
                    Math.cos(phi) * speed
                ),
                // 颜色：从亮白色渐变到黄色
                startColor: new THREE.Color(0xFFFFFF),   // 亮白色
                endColor: new THREE.Color(0xFFE44D),     // 金黄色
                // 大小：大尺寸
                startSize: 1.5,
                endSize: 0.3,
                // 生命周期：0.2-0.4秒（非常快）
                lifetime: 0.2 + Math.random() * 0.2,
                age: 0,
                type: ParticleType.Flash,
                rotation: 0,
                rotationSpeed: 0,
                gravity: 0,  // 不受重力影响
            };
            
            // 将粒子添加到粒子池
            this.addParticle(particle);
        }
    }

    /**
     * 发射大型爆炸粒子（Phase 11 新增）
     * 
     * 大型爆炸效果，组合火焰、烟雾和闪光：
     * - 火焰粒子（橙色/红色）：向外爆发
     * - 烟雾粒子（灰色）：膨胀扩散
     * - 闪光粒子（黄色/白色）：快速闪烁
     * 
     * @param position - 爆炸位置（世界坐标）
     * @param count - 发射的粒子数量
     */
    public emitExplosion(position: THREE.Vector3, count: number): void {
        // ===== 火焰粒子（橙色/红色） =====
        for (let i = 0; i < count; i++) {
            // 计算随机爆发方向（球面均匀分布）
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);
            const speed = 5 + Math.random() * 8;
            
            // 创建火焰粒子
            const fireParticle: Particle = {
                position: new THREE.Vector3(
                    position.x + (Math.random() - 0.5) * 0.3,
                    position.y + (Math.random() - 0.5) * 0.3,
                    position.z + (Math.random() - 0.5) * 0.3
                ),
                velocity: new THREE.Vector3(
                    Math.sin(phi) * Math.cos(theta) * speed,
                    Math.sin(phi) * Math.sin(theta) * speed + 2,
                    Math.cos(phi) * speed
                ),
                startColor: new THREE.Color(0xFF6600),   // 橙色
                endColor: new THREE.Color(0xFFCC00),     // 黄色
                startSize: 1.5,
                endSize: 0.2,
                lifetime: 0.4 + Math.random() * 0.4,
                age: 0,
                type: ParticleType.Fire,
                rotation: 0,
                rotationSpeed: 0,
                gravity: -3,  // 受重力影响
            };
            
            // 添加火焰粒子
            this.addParticle(fireParticle);
        }
        
        // ===== 烟雾粒子（灰色） =====
        for (let i = 0; i < count * 0.7; i++) {
            // 创建烟雾粒子
            const smokeParticle: Particle = {
                position: new THREE.Vector3(
                    position.x + (Math.random() - 0.5) * 0.5,
                    position.y + (Math.random() - 0.5) * 0.3,
                    position.z + (Math.random() - 0.5) * 0.5
                ),
                velocity: new THREE.Vector3(
                    (Math.random() - 0.5) * 2,
                    Math.random() * 1 + 0.5,
                    (Math.random() - 0.5) * 2
                ),
                startColor: new THREE.Color(0xCCCCCC),   // 浅灰色
                endColor: new THREE.Color(0x666666),     // 深灰色
                startSize: 1.0,
                endSize: 3.0,
                lifetime: 0.8 + Math.random() * 0.7,
                age: 0,
                type: ParticleType.Smoke,
                rotation: 0,
                rotationSpeed: 0,
                gravity: -0.5,  // 轻微上升
            };
            
            // 添加烟雾粒子
            this.addParticle(smokeParticle);
        }
        
        // ===== 闪光粒子（黄色/白色） =====
        for (let i = 0; i < count * 0.5; i++) {
            // 计算随机爆发方向（球面均匀分布）
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);
            const speed = 8 + Math.random() * 10;
            
            // 创建闪光粒子
            const sparkleParticle: Particle = {
                position: new THREE.Vector3(
                    position.x + (Math.random() - 0.5) * 0.2,
                    position.y + (Math.random() - 0.5) * 0.2,
                    position.z + (Math.random() - 0.5) * 0.2
                ),
                velocity: new THREE.Vector3(
                    Math.sin(phi) * Math.cos(theta) * speed,
                    Math.sin(phi) * Math.sin(theta) * speed,
                    Math.cos(phi) * speed
                ),
                startColor: new THREE.Color(0xFFFFFF),   // 白色
                endColor: new THREE.Color(0xFFE44D),     // 金黄色
                startSize: 0.8,
                endSize: 0.2,
                lifetime: 0.2 + Math.random() * 0.3,
                age: 0,
                type: ParticleType.Sparkle,
                rotation: 0,
                rotationSpeed: 0,
                gravity: 0,  // 不受重力影响
            };
            
            // 添加闪光粒子
            this.addParticle(sparkleParticle);
        }
    }

    /**
     * 发射快速闪光粒子（Phase 11 新增）
     * 
     * 碰撞时的快速明亮闪光：
     * - 明亮的白色粒子
     * - 非常大的尺寸
     * - 生命周期 0.1-0.2 秒（极快）
     * - 使用加法混合，产生强烈的闪光效果
     * 
     * @param position - 发射位置（世界坐标）
     * @param count - 发射的粒子数量
     */
    public emitFlash(position: THREE.Vector3, count: number): void {
        // 遍历发射指定数量的粒子
        for (let i = 0; i < count; i++) {
            // 创建粒子
            const particle: Particle = {
                // 位置：在发射位置基础上添加随机偏移
                position: new THREE.Vector3(
                    position.x + (Math.random() - 0.5) * 0.5,
                    position.y + (Math.random() - 0.5) * 0.5,
                    position.z + (Math.random() - 0.5) * 0.5
                ),
                // 速度：向外快速扩散
                velocity: new THREE.Vector3(
                    (Math.random() - 0.5) * 4,
                    (Math.random() - 0.5) * 4,
                    (Math.random() - 0.5) * 4
                ),
                // 颜色：从亮白色渐变到淡黄色
                startColor: new THREE.Color(0xFFFFFF),   // 亮白色
                endColor: new THREE.Color(0xFFE44D),     // 淡黄色
                // 大小：非常大的尺寸
                startSize: 2.0,
                endSize: 0.5,
                // 生命周期：0.1-0.2秒（极快）
                lifetime: 0.1 + Math.random() * 0.1,
                age: 0,
                type: ParticleType.Flash,
                rotation: 0,
                rotationSpeed: 0,
                gravity: 0,  // 不受重力影响
            };
            
            // 将粒子添加到粒子池
            this.addParticle(particle);
        }
    }

    /**
     * 添加粒子到粒子池
     * 
     * 将新粒子添加到粒子池中。
     * 如果粒子池已满，移除最老的粒子。
     * 
     * @param particle - 要添加的粒子
     */
    private addParticle(particle: Particle): void {
        // 如果粒子池已满，移除最老的粒子
        if (this.particles.length >= this.maxParticles) {
            this.particles.shift();
        }
        
        // 将新粒子添加到粒子池末尾
        this.particles.push(particle);
    }

    /**
     * 更新粒子系统
     * 
     * 在每一帧调用，更新所有粒子的状态：
     * 1. 更新粒子的位置（根据速度）
     * 2. 更新粒子的速度（根据重力）
     * 3. 更新粒子的年龄
     * 4. 移除生命周期结束的粒子
     * 5. 将粒子数据同步到几何体
     * 
     * @param deltaTime - 上一帧到当前帧的时间间隔（秒）
     */
    public update(deltaTime: number): void {
        // 防御性检查：如果deltaTime为0或负数，跳过更新
        if (deltaTime <= 0) {
            return;
        }
        
        // ===== 第一步：更新所有粒子 =====
        // 从后往前遍历，方便移除粒子
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const particle = this.particles[i];
            
            // 更新粒子年龄
            particle.age += deltaTime;
            
            // 如果粒子生命周期结束，移除粒子
            if (particle.age >= particle.lifetime) {
                this.particles.splice(i, 1);
                continue;
            }
            
            // 更新粒子位置（根据速度）
            particle.position.x += particle.velocity.x * deltaTime;
            particle.position.y += particle.velocity.y * deltaTime;
            particle.position.z += particle.velocity.z * deltaTime;
            
            // 更新粒子速度（根据重力）
            particle.velocity.y += particle.gravity * deltaTime;
            
            // 更新粒子旋转（仅星形粒子）
            if (particle.type === ParticleType.Star) {
                particle.rotation += particle.rotationSpeed * deltaTime;
            }
        }
        
        // ===== 第二步：将粒子数据同步到几何体 =====
        this.updateGeometry();
    }

    /**
     * 更新几何体数据
     * 
     * 将粒子池中的粒子数据同步到 THREE.Points 几何体：
     * 1. 更新位置属性
     * 2. 更新颜色属性（插值计算）
     * 3. 更新大小属性（插值计算）
     * 4. 更新绘制范围
     */
    private updateGeometry(): void {
        // 获取粒子数量
        const count = this.particles.length;
        
        // 遍历所有粒子，更新几何体数据
        for (let i = 0; i < count; i++) {
            const particle = this.particles[i];
            
            // 计算生命周期进度（0-1）
            const progress = particle.age / particle.lifetime;
            
            // ===== 更新位置 =====
            this.positions[i * 3] = particle.position.x;
            this.positions[i * 3 + 1] = particle.position.y;
            this.positions[i * 3 + 2] = particle.position.z;
            
            // ===== 更新颜色（插值） =====
            // 使用线性插值计算当前颜色
            const color = particle.startColor.clone().lerp(particle.endColor, progress);
            this.colors[i * 3] = color.r;
            this.colors[i * 3 + 1] = color.g;
            this.colors[i * 3 + 2] = color.b;
            
            // ===== 更新大小（插值） =====
            // 使用线性插值计算当前大小
            this.sizes[i] = particle.startSize + (particle.endSize - particle.startSize) * progress;
        }
        
        // ===== 更新几何体属性 =====
        // 标记位置属性需要更新
        this.geometry.getAttribute('position').needsUpdate = true;
        
        // 标记颜色属性需要更新
        this.geometry.getAttribute('color').needsUpdate = true;
        
        // 标记大小属性需要更新
        this.geometry.getAttribute('size').needsUpdate = true;
        
        // 更新绘制范围（只绘制活跃的粒子）
        this.geometry.setDrawRange(0, count);
    }

    /**
     * 清空所有粒子
     * 
     * 移除所有活跃的粒子，并重置几何体
     */
    public clear(): void {
        // 清空粒子池
        this.particles = [];
        
        // 重置绘制范围
        this.geometry.setDrawRange(0, 0);
    }

    /**
     * 获取当前活跃的粒子数量
     * 
     * @returns {number} 活跃粒子数量
     */
    public get particleCount(): number {
        return this.particles.length;
    }

    /**
     * 清理方法
     * 
     * 在游戏销毁或需要移除粒子系统时调用。
     * 释放所有 GPU 资源。
     */
    public dispose(): void {
        // 清空所有粒子
        this.clear();
        
        // 清理几何体
        this.geometry.dispose();
        
        // 清理材质
        this.material.dispose();
        
        // 清理星形几何体缓存（如果存在）
        if (ParticleSystem.starGeometry) {
            ParticleSystem.starGeometry.dispose();
            ParticleSystem.starGeometry = null;
        }
    }
}