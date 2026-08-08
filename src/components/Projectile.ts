/**
 * Projectile.ts
 * 
 * 投射物实体类 - 支持三种龟壳类型：绿龟壳、红龟壳、蓝龟壳
 * 
 * 本类实现了 Phase 6 的核心功能：
 * 1. 绿龟壳（GreenShell）：直线飞行并反弹墙壁（Phase 5 已有行为）
 * 2. 红龟壳（RedShell）：追踪最近的前方对手，带有卡通愤怒表情
 * 3. 蓝龟壳（BlueShell）：带翅膀飞向第一名并爆炸
 * 
 * 设计考虑：
 * - 使用程序化几何体（SphereGeometry + TorusGeometry + CanvasTexture），无需外部资源
 * - 龟壳主体使用压扁的球体（沿Y轴缩放），呈现经典的龟壳形状
 * - 绿龟壳：绿色主体 + 深绿色边缘（环面几何体）
 * - 红龟壳：红色主体 + 卡通愤怒表情（CanvasTexture 绘制白色眼睛、黑色瞳孔、红色眉毛）
 * - 蓝龟壳：蓝色主体 + 白色翅膀（两个小翼片）+ 飞行高度更高
 * - 红龟壳追踪：使用有限转向速率（RED_SHELL_TURN_RATE）向目标位置转向
 * - 蓝龟壳飞行：沿正弦波轨迹飞向目标，到达后触发爆炸
 * - 墙壁反弹：仅绿龟壳使用，红龟壳和蓝龟壳不反弹
 * - 生命周期管理：所有龟壳都有超时消失机制
 * - 所有资源（几何体、材质、纹理）都有对应的清理方法
 */

import * as THREE from 'three';
import {
    GREEN_SHELL_SPEED,
    GREEN_SHELL_LIFETIME,
    GREEN_SHELL_RADIUS,
    RED_SHELL_SPEED,
    RED_SHELL_LIFETIME,
    RED_SHELL_RADIUS,
    RED_SHELL_TURN_RATE,
    BLUE_SHELL_SPEED,
    BLUE_SHELL_LIFETIME,
    BLUE_SHELL_RADIUS,
    BLUE_SHELL_EXPLOSION_RADIUS,
} from './ItemTypes';

/**
 * 龟壳类型枚举
 * 
 * 定义三种龟壳投射物类型：
 * - GreenShell（绿龟壳）：直线飞行并反弹墙壁
 * - RedShell（红龟壳）：追踪最近的前方对手
 * - BlueShell（蓝龟壳）：飞向第一名并爆炸
 * 
 * 使用字符串枚举值，便于调试和日志输出
 */
export enum ShellType {
    /** 绿龟壳 - 直线飞行并反弹墙壁 */
    GreenShell = 'green_shell',
    
    /** 红龟壳 - 追踪最近的前方对手 */
    RedShell = 'red_shell',
    
    /** 蓝龟壳 - 飞向第一名并爆炸 */
    BlueShell = 'blue_shell',
}

/**
 * 赛道信息接口
 * 
 * 由 Track 类通过 trackInfoSampler 注入，
 * 提供投射物当前位置的赛道信息：
 * - lateralDistance：距赛道中心线的横向距离（正值为右侧，负值为左侧）
 * - isOnTrack：是否在赛道路面上
 */
export interface ProjectileTrackInfo {
    /** 距赛道中心线的横向距离（正值为右侧，负值为左侧） */
    lateralDistance: number;
    /** 是否在赛道路面上 */
    isOnTrack: boolean;
}

/**
 * 投射物实体类
 * 
 * 负责：
 * - 构建三种龟壳的 3D 模型（绿龟壳、红龟壳、蓝龟壳）
 * - 实现直线移动（绿龟壳）
 * - 实现追踪移动（红龟壳）
 * - 实现飞行移动（蓝龟壳）
 * - 实现墙壁反弹（绿龟壳）
 * - 实现爆炸效果（蓝龟壳）
 * - 管理生命周期（超时后消失）
 * - 提供碰撞检测所需的半径和位置信息
 * - 管理资源的创建和清理
 */
export class Projectile {
    /** 投射物的根节点 - 所有子对象都挂载在这个 Group 上 */
    private group: THREE.Group;
    
    /** 龟壳主体网格 - 压扁的球体 */
    private bodyMesh: THREE.Mesh;
    
    /** 龟壳主体几何体 - 保存引用以便清理 */
    private bodyGeometry: THREE.SphereGeometry;
    
    /** 龟壳主体材质 - 保存引用以便清理 */
    private bodyMaterial: THREE.MeshStandardMaterial;
    
    /** 龟壳边缘网格 - 环面几何体（仅绿龟壳使用） */
    private rimMesh: THREE.Mesh | null = null;
    
    /** 龟壳边缘几何体 - 保存引用以便清理 */
    private rimGeometry: THREE.TorusGeometry | null = null;
    
    /** 龟壳边缘材质 - 保存引用以便清理 */
    private rimMaterial: THREE.MeshStandardMaterial | null = null;
    
    /** 愤怒表情纹理 - 红龟壳的卡通愤怒表情（CanvasTexture） */
    private angryFaceTexture: THREE.CanvasTexture | null = null;
    
    /** 愤怒表情网格 - 红龟壳的愤怒表情平面 */
    private angryFaceMesh: THREE.Mesh | null = null;
    
    /** 愤怒表情几何体 - 保存引用以便清理 */
    private angryFaceGeometry: THREE.PlaneGeometry | null = null;
    
    /** 愤怒表情材质 - 保存引用以便清理 */
    private angryFaceMaterial: THREE.MeshBasicMaterial | null = null;
    
    /** 翅膀网格数组 - 蓝龟壳的白色翅膀 */
    private wingMeshes: THREE.Mesh[] = [];
    
    /** 翅膀几何体数组 - 保存引用以便清理 */
    private wingGeometries: THREE.BufferGeometry[] = [];
    
    /** 翅膀材质数组 - 保存引用以便清理 */
    private wingMaterials: THREE.MeshStandardMaterial[] = [];
    
    /** 投射物的世界位置 */
    private _position: THREE.Vector3;
    
    /** 投射物的速度向量（单位/秒） */
    private _velocity: THREE.Vector3;
    
    /** 剩余生命周期（秒） */
    private _lifetime: number;
    
    /** 是否活跃（true = 在游戏循环中更新，false = 已停用） */
    private _isActive: boolean = true;
    
    /** 龟壳类型 */
    private shellType: ShellType;
    
    /** 赛道信息采样函数 - 用于检测是否在赛道上（仅绿龟壳使用） */
    private trackInfoSampler: ((x: number, z: number) => ProjectileTrackInfo) | null = null;
    
    /** 反弹阻尼系数 - 反弹后速度的衰减比例（仅绿龟壳使用） */
    private readonly bounceDampening: number = 0.8;
    
    /** 反弹回推距离 - 反弹时将位置向赛道中心回推的距离（仅绿龟壳使用） */
    private readonly bounceNudgeDistance: number = 0.5;
    
    /** 追踪目标位置 - 红龟壳和蓝龟壳的追踪目标 */
    private targetPosition: THREE.Vector3 | null = null;
    
    /** 爆炸回调函数 - 蓝龟壳到达目标时触发 */
    private explosionCallback: ((position: THREE.Vector3) => void) | null = null;
    
    /** 蓝龟壳飞行高度偏移 - 蓝龟壳飞行的基准高度 */
    private blueShellFlightHeight: number = 3.0;
    
    /** 蓝龟壳正弦波频率 - 控制蓝龟壳飞行时的上下波动频率 */
    private readonly blueShellWaveFrequency: number = 4.0;
    
    /** 蓝龟壳正弦波幅度 - 控制蓝龟壳飞行时的上下波动幅度 */
    private readonly blueShellWaveAmplitude: number = 1.0;
    
    /** 蓝龟壳飞行时间累积器 - 用于正弦波计算 */
    private blueShellFlightTime: number = 0;
    
    /** 蓝龟壳到达检测距离 - 蓝龟壳距离目标小于此值时触发爆炸 */
    private readonly blueShellArrivalDistance: number = 1.5;

    /**
     * 构造函数
     * 
     * 创建指定类型的龟壳 3D 模型并初始化状态。
     * 
     * 创建流程：
     * 1. 保存位置、方向和龟壳类型
     * 2. 根据龟壳类型计算速度向量
     * 3. 创建龟壳主体（压扁的球体）
     * 4. 根据龟壳类型添加装饰元素（边缘、愤怒表情、翅膀）
     * 5. 将网格添加到 Group
     * 6. 设置 Group 的世界位置
     * 
     * @param position - 投射物的初始世界位置
     * @param direction - 投射物的前进方向（归一化向量）
     * @param shellType - 龟壳类型（默认为 GreenShell）
     */
    constructor(position: THREE.Vector3, direction: THREE.Vector3, shellType: ShellType = ShellType.GreenShell) {
        // 保存位置
        this._position = position.clone();
        
        // 保存龟壳类型
        this.shellType = shellType;
        
        // 根据龟壳类型计算速度向量
        switch (shellType) {
            case ShellType.GreenShell:
                // 绿龟壳：直线飞行，使用绿龟壳速度
                this._velocity = direction.clone().normalize().multiplyScalar(GREEN_SHELL_SPEED);
                this._lifetime = GREEN_SHELL_LIFETIME;
                break;
            case ShellType.RedShell:
                // 红龟壳：追踪飞行，使用红龟壳速度
                this._velocity = direction.clone().normalize().multiplyScalar(RED_SHELL_SPEED);
                this._lifetime = RED_SHELL_LIFETIME;
                break;
            case ShellType.BlueShell:
                // 蓝龟壳：飞行，使用蓝龟壳速度
                this._velocity = direction.clone().normalize().multiplyScalar(BLUE_SHELL_SPEED);
                this._lifetime = BLUE_SHELL_LIFETIME;
                // 蓝龟壳飞行高度更高
                this._position.y += this.blueShellFlightHeight;
                break;
        }
        
        // 创建根节点 Group
        this.group = new THREE.Group();
        
        // ===== 第一步：创建龟壳主体 =====
        // 使用 SphereGeometry 创建球体，然后沿 Y 轴压扁，形成龟壳形状
        // 参数：半径、宽度分段数、高度分段数
        // 半径 0.4，总直径约 0.8 单位
        this.bodyGeometry = new THREE.SphereGeometry(0.4, 16, 16);
        
        // 根据龟壳类型选择主体颜色
        let bodyColor: number;
        switch (shellType) {
            case ShellType.GreenShell:
                bodyColor = 0x44CC44;  // 明亮的绿色
                break;
            case ShellType.RedShell:
                bodyColor = 0xFF3333;  // 明亮的红色
                break;
            case ShellType.BlueShell:
                bodyColor = 0x4488FF;  // 明亮的蓝色
                break;
        }
        
        // 创建龟壳主体材质
        this.bodyMaterial = new THREE.MeshStandardMaterial({
            color: bodyColor,
            roughness: 0.4,         // 适中的粗糙度，让表面有轻微反光
            metalness: 0.1,         // 轻微金属感，增加质感
            emissive: bodyColor,     // 自发光颜色（与主色相同）
            emissiveIntensity: 0.2, // 微弱的自发光强度
        });
        
        // 创建龟壳主体网格
        this.bodyMesh = new THREE.Mesh(this.bodyGeometry, this.bodyMaterial);
        
        // 沿 Y 轴压扁球体，形成龟壳的扁平形状
        // 缩放比例：X=1, Y=0.6, Z=1
        this.bodyMesh.scale.set(1, 0.6, 1);
        
        // 将龟壳主体添加到 Group
        this.group.add(this.bodyMesh);
        
        // ===== 第二步：根据龟壳类型添加装饰元素 =====
        switch (shellType) {
            case ShellType.GreenShell:
                // 绿龟壳：添加深绿色边缘
                this.buildGreenShellRim();
                break;
            case ShellType.RedShell:
                // 红龟壳：添加卡通愤怒表情
                this.buildRedShellFace();
                break;
            case ShellType.BlueShell:
                // 蓝龟壳：添加白色翅膀
                this.buildBlueShellWings();
                break;
        }
        
        // ===== 第三步：设置 Group 位置 =====
        // 将 Group 放置在指定的世界位置
        this.group.position.copy(this._position);
    }

    /**
     * 构建绿龟壳的边缘装饰
     * 
     * 使用 TorusGeometry 创建环面，作为龟壳的边缘装饰。
     * 深绿色，与主体形成对比，增加层次感。
     */
    private buildGreenShellRim(): void {
        // 使用 TorusGeometry 创建环面
        // 参数：环面半径、管半径、管分段数、环分段数
        // 环面半径 0.4（与球体半径相同），管半径 0.08
        this.rimGeometry = new THREE.TorusGeometry(0.4, 0.08, 8, 16);
        
        // 创建龟壳边缘材质 - 深绿色（0x228B22）
        this.rimMaterial = new THREE.MeshStandardMaterial({
            color: 0x228B22,        // 深绿色
            roughness: 0.5,         // 稍高的粗糙度
            metalness: 0.0,         // 无金属感
            emissive: 0x228B22,     // 自发光颜色
            emissiveIntensity: 0.15, // 微弱的自发光强度
        });
        
        // 创建龟壳边缘网格
        this.rimMesh = new THREE.Mesh(this.rimGeometry, this.rimMaterial);
        
        // 将环面旋转到水平位置（绕 X 轴旋转 90 度）
        // TorusGeometry 默认在 XY 平面，旋转后位于 XZ 平面
        this.rimMesh.rotation.x = Math.PI / 2;
        
        // 将龟壳边缘添加到 Group
        this.group.add(this.rimMesh);
    }

    /**
     * 构建红龟壳的卡通愤怒表情
     * 
     * 使用 CanvasTexture 程序化绘制卡通愤怒表情：
     * 1. 创建 256x256 的画布
     * 2. 绘制白色眼睛（两个白色圆形）
     * 3. 绘制黑色瞳孔（两个黑色小圆）
     * 4. 绘制红色愤怒眉毛（两条倾斜的红色粗线）
     * 
     * 表情平面放置在龟壳正面（Z 轴正方向），
     * 与龟壳主体保持一定距离，避免 z-fighting。
     */
    private buildRedShellFace(): void {
        // ===== 第一步：创建愤怒表情纹理 =====
        this.angryFaceTexture = this.createAngryFaceTexture();
        
        // ===== 第二步：创建表情平面 =====
        // 使用 PlaneGeometry 创建平面，尺寸略小于龟壳主体
        this.angryFaceGeometry = new THREE.PlaneGeometry(0.6, 0.4);
        
        // 创建材质 - 使用 MeshBasicMaterial 确保纹理不受光照影响
        this.angryFaceMaterial = new THREE.MeshBasicMaterial({
            map: this.angryFaceTexture,
            transparent: true,      // 启用透明度，让表情背景透明
            depthWrite: false,      // 禁用深度写入，避免遮挡问题
        });
        
        // 创建表情网格
        this.angryFaceMesh = new THREE.Mesh(this.angryFaceGeometry, this.angryFaceMaterial);
        
        // 将表情放置在龟壳正面（Z 轴正方向）
        // 稍微偏移，避免与龟壳主体产生 z-fighting
        this.angryFaceMesh.position.set(0, 0, 0.31);
        
        // 将表情添加到 Group
        this.group.add(this.angryFaceMesh);
    }

    /**
     * 创建卡通愤怒表情纹理
     * 
     * 使用 Canvas 程序化绘制卡通愤怒表情：
     * 1. 创建 256x256 的画布
     * 2. 绘制白色眼睛（两个白色圆形，带黑色描边）
     * 3. 绘制黑色瞳孔（两个黑色小圆）
     * 4. 绘制红色愤怒眉毛（两条倾斜的红色粗线）
     * 
     * @returns {THREE.CanvasTexture} 愤怒表情纹理
     */
    private createAngryFaceTexture(): THREE.CanvasTexture {
        // 创建画布
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        
        // 获取 2D 绘图上下文
        const ctx = canvas.getContext('2d');
        
        // 如果上下文为空（理论上不会发生），返回一个简单的纹理
        if (!ctx) {
            // 创建一个纯白色纹理作为回退
            const fallbackCanvas = document.createElement('canvas');
            fallbackCanvas.width = 256;
            fallbackCanvas.height = 256;
            const fallbackCtx = fallbackCanvas.getContext('2d');
            if (fallbackCtx) {
                fallbackCtx.fillStyle = '#FFFFFF';
                fallbackCtx.fillRect(0, 0, 256, 256);
            }
            return new THREE.CanvasTexture(fallbackCanvas);
        }
        
        // ===== 清空画布（透明背景） =====
        ctx.clearRect(0, 0, 256, 256);
        
        // ===== 绘制白色眼睛 =====
        // 左眼位置：中心偏左（x=80, y=140），半径 40
        // 右眼位置：中心偏右（x=176, y=140），半径 40
        const eyeY = 140;
        const eyeRadius = 40;
        
        // 绘制左眼
        ctx.beginPath();
        ctx.arc(80, eyeY, eyeRadius, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 4;
        ctx.stroke();
        
        // 绘制右眼
        ctx.beginPath();
        ctx.arc(176, eyeY, eyeRadius, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 4;
        ctx.stroke();
        
        // ===== 绘制黑色瞳孔 =====
        // 瞳孔位置：眼睛中心偏内上方（愤怒的眼神）
        // 左眼瞳孔：x=90, y=135
        // 右眼瞳孔：x=166, y=135
        const pupilRadius = 16;
        
        // 绘制左眼瞳孔
        ctx.beginPath();
        ctx.arc(90, 135, pupilRadius, 0, Math.PI * 2);
        ctx.fillStyle = '#000000';
        ctx.fill();
        
        // 绘制右眼瞳孔
        ctx.beginPath();
        ctx.arc(166, 135, pupilRadius, 0, Math.PI * 2);
        ctx.fillStyle = '#000000';
        ctx.fill();
        
        // ===== 绘制红色愤怒眉毛 =====
        // 眉毛位置：眼睛上方，向内倾斜（愤怒的表情）
        // 左眉：从 (40, 80) 到 (120, 60) - 向右下倾斜
        // 右眉：从 (216, 80) 到 (136, 60) - 向左下倾斜
        ctx.strokeStyle = '#FF0000';
        ctx.lineWidth = 14;
        ctx.lineCap = 'round';
        
        // 绘制左眉
        ctx.beginPath();
        ctx.moveTo(40, 80);
        ctx.lineTo(120, 60);
        ctx.stroke();
        
        // 绘制右眉
        ctx.beginPath();
        ctx.moveTo(216, 80);
        ctx.lineTo(136, 60);
        ctx.stroke();
        
        // 创建 CanvasTexture
        const texture = new THREE.CanvasTexture(canvas);
        
        // 设置纹理参数
        // 使用线性过滤，让表情边缘更平滑
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        
        return texture;
    }

    /**
     * 构建蓝龟壳的白色翅膀
     * 
     * 使用两个小翼片（BoxGeometry）作为翅膀，
     * 放置在龟壳两侧，呈现飞行姿态。
     * 
     * 翅膀设计：
     * - 左翼：放置在龟壳左侧，稍微向上倾斜
     * - 右翼：放置在龟壳右侧，稍微向上倾斜
     * - 翅膀使用白色材质，与蓝色主体形成对比
     */
    private buildBlueShellWings(): void {
        // ===== 创建翅膀几何体 =====
        // 使用 BoxGeometry 创建扁平的翼片
        // 尺寸：宽 0.6、高 0.05、长 0.3
        const wingGeometry = new THREE.BoxGeometry(0.6, 0.05, 0.3);
        
        // 创建翅膀材质 - 白色
        const wingMaterial = new THREE.MeshStandardMaterial({
            color: 0xFFFFFF,        // 白色
            roughness: 0.5,         // 中等粗糙度
            metalness: 0.0,         // 无金属感
            emissive: 0xFFFFFF,     // 自发光颜色
            emissiveIntensity: 0.1, // 微弱的自发光强度
        });
        
        // ===== 创建左翼 =====
        const leftWing = new THREE.Mesh(wingGeometry, wingMaterial);
        
        // 左翼位置：龟壳左侧（X 轴负方向）
        // 稍微向上偏移，呈现飞行姿态
        leftWing.position.set(-0.45, 0.1, 0);
        
        // 左翼旋转：稍微向上倾斜（绕 Z 轴旋转）
        leftWing.rotation.z = 0.3;
        
        // 将左翼添加到 Group
        this.group.add(leftWing);
        
        // 保存引用以便清理
        this.wingMeshes.push(leftWing);
        this.wingGeometries.push(wingGeometry);
        this.wingMaterials.push(wingMaterial);
        
        // ===== 创建右翼 =====
        // 右翼使用相同的几何体和材质
        const rightWing = new THREE.Mesh(wingGeometry, wingMaterial);
        
        // 右翼位置：龟壳右侧（X 轴正方向）
        // 稍微向上偏移，呈现飞行姿态
        rightWing.position.set(0.45, 0.1, 0);
        
        // 右翼旋转：稍微向上倾斜（绕 Z 轴旋转，方向相反）
        rightWing.rotation.z = -0.3;
        
        // 将右翼添加到 Group
        this.group.add(rightWing);
        
        // 保存引用以便清理
        this.wingMeshes.push(rightWing);
        this.wingGeometries.push(wingGeometry);
        this.wingMaterials.push(wingMaterial);
    }

    /**
     * 设置赛道信息采样函数
     * 
     * 通过此方法将赛道的采样函数注入到投射物中，
     * 使投射物能够检测是否在赛道上以及距赛道中心线的横向距离。
     * 如果不设置此函数，投射物将不会进行墙壁反弹。
     * 
     * 注意：仅绿龟壳使用墙壁反弹，红龟壳和蓝龟壳不反弹。
     * 
     * @param sampler - 赛道信息采样函数，接收 X 和 Z 坐标，返回该位置的赛道信息
     */
    public setTrackInfoSampler(sampler: (x: number, z: number) => ProjectileTrackInfo): void {
        // 存储赛道信息采样函数
        this.trackInfoSampler = sampler;
    }

    /**
     * 设置追踪目标位置
     * 
     * 为红龟壳和蓝龟壳设置追踪目标。
     * - 红龟壳：追踪最近的前方对手
     * - 蓝龟壳：飞向第一名
     * 
     * @param position - 目标位置，或 null 表示无目标
     */
    public setTarget(position: THREE.Vector3 | null): void {
        // 存储目标位置
        this.targetPosition = position ? position.clone() : null;
    }

    /**
     * 设置爆炸回调函数
     * 
     * 为蓝龟壳设置爆炸回调函数。
     * 当蓝龟壳到达目标位置时，会调用此回调函数。
     * 回调函数接收爆炸位置作为参数，用于触发外部效果（如粒子效果、屏幕震动）。
     * 
     * @param callback - 爆炸回调函数，接收爆炸位置（世界坐标）
     */
    public setExplosionCallback(callback: (position: THREE.Vector3) => void): void {
        // 存储爆炸回调函数
        this.explosionCallback = callback;
    }

    /**
     * 更新投射物状态
     * 
     * 在每一帧调用，根据龟壳类型处理不同的移动逻辑：
     * 1. 绿龟壳：直线移动 + 墙壁反弹
     * 2. 红龟壳：追踪移动（有限转向速率）+ 墙壁反弹
     * 3. 蓝龟壳：飞行移动（正弦波轨迹）+ 到达检测
     * 
     * 所有龟壳都处理生命周期管理。
     * 
     * @param deltaTime - 上一帧到当前帧的时间间隔（秒）
     */
    public update(deltaTime: number): void {
        // 防御性检查：如果投射物已停用，跳过更新
        if (!this._isActive) {
            return;
        }
        
        // 防御性检查：如果 deltaTime 为 0 或负数，跳过更新
        // 这可以防止在暂停或异常情况下出现除零或反向移动
        if (deltaTime <= 0) {
            return;
        }
        
        // 根据龟壳类型处理不同的移动逻辑
        switch (this.shellType) {
            case ShellType.GreenShell:
                // 绿龟壳：直线移动 + 墙壁反弹
                this.updateGreenShell(deltaTime);
                break;
            case ShellType.RedShell:
                // 红龟壳：追踪移动 + 墙壁反弹
                this.updateRedShell(deltaTime);
                break;
            case ShellType.BlueShell:
                // 蓝龟壳：飞行移动 + 到达检测
                this.updateBlueShell(deltaTime);
                break;
        }
        
        // ===== 更新 Group 位置 =====
        // 将 Group 的位置同步到投射物的世界位置
        this.group.position.copy(this._position);
        
        // ===== 生命周期管理 =====
        // 减少剩余生命周期
        this._lifetime -= deltaTime;
        
        // 如果生命周期耗尽，停用投射物
        if (this._lifetime <= 0) {
            this._lifetime = 0;
            this.deactivate();
        }
    }

    /**
     * 更新绿龟壳状态
     * 
     * 绿龟壳的移动逻辑：
     * 1. 直线移动：position += velocity * deltaTime
     * 2. 墙壁反弹：检测是否在赛道上，如果不在则反射速度
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateGreenShell(deltaTime: number): void {
        // ===== 第一步：直线移动 =====
        // 根据速度和时间更新位置
        // 公式：position += velocity * deltaTime
        this._position.x += this._velocity.x * deltaTime;
        this._position.z += this._velocity.z * deltaTime;
        
        // ===== 第二步：墙壁反弹 =====
        // 如果设置了赛道信息采样函数，检测是否在赛道上
        if (this.trackInfoSampler) {
            this.handleWallBounce();
        }
    }

    /**
     * 更新红龟壳状态
     * 
     * 红龟壳的移动逻辑：
     * 1. 追踪移动：如果有目标，向目标方向转向（有限转向速率）
     * 2. 直线移动：如果没有目标，直线飞行
     * 3. 墙壁反弹：检测是否在赛道上，如果不在则反射速度
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateRedShell(deltaTime: number): void {
        // ===== 第一步：追踪逻辑 =====
        // 如果有目标位置，执行追踪转向
        if (this.targetPosition) {
            // 计算从当前位置到目标位置的方向向量
            const toTarget = new THREE.Vector3(
                this.targetPosition.x - this._position.x,
                0,  // 忽略 Y 轴差异（龟壳在地面上移动）
                this.targetPosition.z - this._position.z
            );
            
            // 计算目标方向（归一化）
            const targetDirection = toTarget.normalize();
            
            // 获取当前速度方向（归一化）
            const currentDirection = this._velocity.clone().normalize();
            
            // 计算当前方向到目标方向的夹角
            // 使用点积计算夹角余弦值
            const dotProduct = currentDirection.dot(targetDirection);
            
            // 限制点积范围在 [-1, 1]，避免浮点误差
            const clampedDot = Math.max(-1, Math.min(1, dotProduct));
            
            // 计算夹角（弧度）
            const angleToTarget = Math.acos(clampedDot);
            
            // 计算最大转向角度（基于转向速率和帧间隔时间）
            const maxTurnAngle = RED_SHELL_TURN_RATE * deltaTime;
            
            // 如果夹角大于最大转向角度，需要限制转向
            if (angleToTarget > maxTurnAngle) {
                // 计算转向方向（使用叉积判断转向方向）
                // 叉积的 Y 分量决定转向方向（正 = 左转，负 = 右转）
                const crossProduct = currentDirection.cross(targetDirection);
                const turnDirection = crossProduct.y >= 0 ? 1 : -1;
                
                // 计算转向后的方向
                // 使用旋转矩阵绕 Y 轴旋转
                const cosAngle = Math.cos(maxTurnAngle * turnDirection);
                const sinAngle = Math.sin(maxTurnAngle * turnDirection);
                
                // 旋转当前方向向量
                const rotatedX = currentDirection.x * cosAngle + currentDirection.z * sinAngle;
                const rotatedZ = -currentDirection.x * sinAngle + currentDirection.z * cosAngle;
                
                // 更新速度方向（保持速度大小不变）
                const speed = this._velocity.length();
                this._velocity.set(rotatedX * speed, 0, rotatedZ * speed);
            } else {
                // 夹角小于最大转向角度，直接转向目标方向
                // 更新速度方向（保持速度大小不变）
                const speed = this._velocity.length();
                this._velocity.copy(targetDirection).multiplyScalar(speed);
            }
        }
        
        // ===== 第二步：移动 =====
        // 根据速度和时间更新位置
        this._position.x += this._velocity.x * deltaTime;
        this._position.z += this._velocity.z * deltaTime;
        
        // ===== 第三步：墙壁反弹 =====
        // 如果设置了赛道信息采样函数，检测是否在赛道上
        if (this.trackInfoSampler) {
            this.handleWallBounce();
        }
    }

    /**
     * 更新蓝龟壳状态
     * 
     * 蓝龟壳的移动逻辑：
     * 1. 飞行移动：向目标位置飞行，带有正弦波垂直运动
     * 2. 到达检测：距离目标小于阈值时触发爆炸
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    private updateBlueShell(deltaTime: number): void {
        // 累加飞行时间（用于正弦波计算）
        this.blueShellFlightTime += deltaTime;
        
        // ===== 第一步：飞行移动 =====
        // 如果有目标位置，向目标方向飞行
        if (this.targetPosition) {
            // 计算从当前位置到目标位置的方向向量（忽略 Y 轴差异）
            const toTarget = new THREE.Vector3(
                this.targetPosition.x - this._position.x,
                0,
                this.targetPosition.z - this._position.z
            );
            
            // 计算到目标的水平距离
            const horizontalDistance = toTarget.length();
            
            // 如果距离小于到达检测距离，触发爆炸
            if (horizontalDistance < this.blueShellArrivalDistance) {
                this.triggerExplosion();
                return;
            }
            
            // 计算目标方向（归一化）
            const targetDirection = toTarget.normalize();
            
            // 更新速度方向（保持速度大小不变）
            const speed = this._velocity.length();
            this._velocity.copy(targetDirection).multiplyScalar(speed);
        }
        
        // ===== 第二步：移动 =====
        // 根据速度和时间更新位置（水平移动）
        this._position.x += this._velocity.x * deltaTime;
        this._position.z += this._velocity.z * deltaTime;
        
        // ===== 第三步：正弦波垂直运动 =====
        // 蓝龟壳在飞行时上下波动，呈现弧线飞行轨迹
        // 公式：y = baseHeight + sin(time * frequency) * amplitude
        // baseHeight = 蓝龟壳飞行高度（3.0）
        // frequency = 正弦波频率（4.0）
        // amplitude = 正弦波幅度（1.0）
        const waveOffset = Math.sin(this.blueShellFlightTime * this.blueShellWaveFrequency) * this.blueShellWaveAmplitude;
        
        // 设置 Y 坐标 = 飞行高度 + 正弦波偏移
        this._position.y = this.blueShellFlightHeight + waveOffset;
    }

    /**
     * 触发蓝龟壳爆炸
     * 
     * 当蓝龟壳到达目标位置时触发：
     * 1. 调用爆炸回调函数（触发粒子效果、屏幕震动等外部效果）
     * 2. 停用蓝龟壳
     */
    private triggerExplosion(): void {
        // 调用爆炸回调函数
        if (this.explosionCallback) {
            // 传递爆炸位置（世界坐标）
            this.explosionCallback(this._position.clone());
        }
        
        // 停用蓝龟壳
        this.deactivate();
    }

    /**
     * 处理墙壁反弹
     * 
     * 当投射物不在赛道上时：
     * 1. 计算赛道切线方向（使用横向距离的符号确定在哪一侧）
     * 2. 反射速度向量：v_reflected = v - 2 * (v · n) * n，其中 n 是法线（垂直于切线）
     * 3. 应用反弹阻尼（0.8）
     * 4. 将位置向赛道中心回推
     * 
     * 实现细节：
     * - 使用横向距离的符号确定投射物在赛道的哪一侧
     * - 切线方向垂直于从赛道中心到投射物的方向
     * - 法线方向垂直于切线方向，指向赛道中心
     * - 反射公式确保投射物以正确的角度反弹
     */
    private handleWallBounce(): void {
        // 如果未设置赛道信息采样函数，跳过反弹
        if (!this.trackInfoSampler) {
            return;
        }
        
        // 采样投射物当前位置的赛道信息
        const trackInfo = this.trackInfoSampler(this._position.x, this._position.z);
        
        // 如果投射物在赛道上，不需要反弹
        if (trackInfo.isOnTrack) {
            return;
        }
        
        // ===== 第一步：计算法线方向 =====
        // 使用横向距离的符号确定法线方向
        // 横向距离为正（右侧），法线指向 -X 方向（向左）
        // 横向距离为负（左侧），法线指向 +X 方向（向右）
        const normalX = trackInfo.lateralDistance > 0 ? -1 : 1;
        const normalZ = 0;
        
        // 创建法线向量
        const normalVector = new THREE.Vector3(normalX, 0, normalZ).normalize();
        
        // ===== 第二步：反射速度向量 =====
        // 反射公式：v_reflected = v - 2 * (v · n) * n
        // 其中 v 是速度向量，n 是法线向量
        // 计算速度向量与法线向量的点积
        const dotProduct = this._velocity.dot(normalVector);
        
        // 计算反射后的速度向量
        // v_reflected = v - 2 * (v · n) * n
        const reflectedVelocity = this._velocity.clone().sub(
            normalVector.clone().multiplyScalar(2 * dotProduct)
        );
        
        // ===== 第三步：应用反弹阻尼 =====
        // 反弹后速度衰减，模拟能量损失
        reflectedVelocity.multiplyScalar(this.bounceDampening);
        
        // 更新速度向量
        this._velocity.copy(reflectedVelocity);
        
        // ===== 第四步：将位置向赛道中心回推 =====
        // 将投射物位置向赛道中心方向回推，避免卡在墙壁中
        this._position.x += normalVector.x * this.bounceNudgeDistance;
        this._position.z += normalVector.z * this.bounceNudgeDistance;
    }

    /**
     * 停用投射物
     * 
     * 标记投射物为已停用，从游戏循环中移除。
     * 当生命周期耗尽、被卡丁车击中或蓝龟壳爆炸时调用。
     */
    public deactivate(): void {
        // 标记为已停用
        this._isActive = false;
        
        // 隐藏投射物网格
        this.group.visible = false;
    }

    /**
     * 获取投射物的碰撞半径
     * 
     * 根据龟壳类型返回对应的碰撞半径。
     * 
     * @returns {number} 碰撞半径（单位）
     */
    public get collisionRadius(): number {
        // 根据龟壳类型返回对应的碰撞半径
        switch (this.shellType) {
            case ShellType.GreenShell:
                return GREEN_SHELL_RADIUS;
            case ShellType.RedShell:
                return RED_SHELL_RADIUS;
            case ShellType.BlueShell:
                return BLUE_SHELL_RADIUS;
            default:
                return GREEN_SHELL_RADIUS;
        }
    }

    /**
     * 获取蓝龟壳的爆炸半径
     * 
     * 用于蓝龟壳爆炸时的伤害范围检测。
     * 
     * @returns {number} 爆炸半径（单位）
     */
    public get explosionRadius(): number {
        return BLUE_SHELL_EXPLOSION_RADIUS;
    }

    /**
     * 获取投射物的世界位置
     * 
     * 返回当前位置的副本。
     * 
     * @returns {THREE.Vector3} 当前位置的副本
     */
    public get position(): THREE.Vector3 {
        return this._position.clone();
    }

    /**
     * 获取投射物的根节点（THREE.Group）
     * 
     * 用于添加到 Three.js 场景中。
     * 
     * @returns {THREE.Group} 投射物的 Group 对象
     */
    public get mesh(): THREE.Group {
        return this.group;
    }

    /**
     * 获取投射物是否活跃
     * 
     * 当投射物活跃时返回 true（在游戏循环中更新）。
     * 
     * @returns {boolean} 是否活跃
     */
    public get isActive(): boolean {
        return this._isActive;
    }

    /**
     * 获取龟壳类型
     * 
     * @returns {ShellType} 龟壳类型
     */
    public get shellTypeValue(): ShellType {
        return this.shellType;
    }

    /**
     * 清理方法
     * 
     * 在游戏销毁或需要移除投射物时调用。
     * 释放所有 GPU 资源。
     */
    public dispose(): void {
        // 清理龟壳主体几何体
        this.bodyGeometry.dispose();
        
        // 清理龟壳主体材质
        this.bodyMaterial.dispose();
        
        // 清理龟壳边缘资源（仅绿龟壳）
        if (this.rimGeometry) {
            this.rimGeometry.dispose();
            this.rimGeometry = null;
        }
        if (this.rimMaterial) {
            this.rimMaterial.dispose();
            this.rimMaterial = null;
        }
        
        // 清理愤怒表情资源（仅红龟壳）
        if (this.angryFaceGeometry) {
            this.angryFaceGeometry.dispose();
            this.angryFaceGeometry = null;
        }
        if (this.angryFaceMaterial) {
            this.angryFaceMaterial.dispose();
            this.angryFaceMaterial = null;
        }
        if (this.angryFaceTexture) {
            this.angryFaceTexture.dispose();
            this.angryFaceTexture = null;
        }
        
        // 清理翅膀资源（仅蓝龟壳）
        for (const geometry of this.wingGeometries) {
            geometry.dispose();
        }
        for (const material of this.wingMaterials) {
            material.dispose();
        }
        this.wingGeometries = [];
        this.wingMaterials = [];
        this.wingMeshes = [];
        
        // 清空 Group
        this.group.clear();
    }
}