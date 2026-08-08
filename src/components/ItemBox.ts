/**
 * ItemBox.ts
 * 
 * 道具箱实体类 - 咖啡色木质道具箱
 * 
 * 本类实现了 Phase 5 的核心功能：
 * 1. 创建包含咖啡色木质方块（BoxGeometry）和程序化木纹（CanvasTexture）的 THREE.Group
 * 2. 上下浮动动画（平滑地上下漂浮）
 * 3. 旋转动画（绕Y轴持续旋转）
 * 3. 收集状态：被收集后箱子消失，延迟后重新生成
 * 4. 碰撞半径：用于卡丁车碰撞检测
 * 5. 每帧调用的更新方法
 * 
 * 设计考虑：
 * - 使用 CanvasTexture 程序化绘制咖啡色木纹，无需外部图片资源
 * - 使用材质数组：顶部/底部为纯咖啡色，四个侧面带有木纹纹理
 * - 添加微弱的自发光效果，让箱子在场景中更加醒目
 * - 浮动动画使用正弦函数，产生平滑的上下运动
 * - 收集后箱子隐藏，经过 5 秒延迟后重新出现
 * - 所有资源（几何体、材质、纹理）都有对应的清理方法
 */

import * as THREE from 'three';

/**
 * 道具箱实体类
 * 
 * 负责：
 * - 构建咖啡色木质道具箱 3D 模型
 * - 实现上下浮动动画
 * - 管理收集和重新生成状态
 * - 提供碰撞检测所需的半径和位置信息
 * - 管理资源的创建和清理
 */
export class ItemBox {
    /** 道具箱的根节点 - 所有子对象都挂载在这个 Group 上 */
    private group: THREE.Group;
    
    /** 道具箱网格 - 咖啡色木质方块 */
    private boxMesh: THREE.Mesh;
    
    /** 道具箱几何体 - 保存引用以便清理 */
    private boxGeometry: THREE.BoxGeometry;
    
    /** 道具箱材质数组 - 保存引用以便清理 */
    private materials: THREE.MeshStandardMaterial[] = [];
    
    /** 木纹纹理 - 程序化生成的 CanvasTexture */
    private woodTexture: THREE.CanvasTexture | null = null;
    
    /** 道具箱的世界位置（基础位置，浮动动画在此基础上叠加） */
    private _position: THREE.Vector3;
    
    /** 是否已被收集 */
    private _isCollected: boolean = false;
    
    /** 重新生成计时器（秒）- 收集后开始倒计时 */
    private respawnTimer: number = 0;
    
    /** 动画时间累积器 - 用于浮动动画 */
    private animationTime: number = 0;
    
    /** 基础 Y 坐标 - 浮动动画的基准高度 */
    private baseY: number;

    // ==================== 道具箱常量 ====================
    
    /** 道具箱尺寸 - 1.2 x 1.2 x 1.2 的立方体 */
    private readonly boxSize: number = 1.2;
    
    /** 浮动频率（赫兹）- 控制浮动动画的快慢 */
    private readonly bobFrequency: number = 2;
    
        /** 浮动幅度 - 控制浮动的高度范围 */
    private readonly bobAmplitude: number = 0.3;
    
    /** 旋转速度（弧度/秒）- 控制道具箱绕Y轴的旋转速度 */
    private readonly rotationSpeed: number = 1.5;
    
    /** 重新生成延迟（秒）- 收集后重新出现的时间 */
    private readonly respawnDelay: number = 5;
    
        /** 碰撞半径 - 用于卡丁车碰撞检测 */
    private readonly collisionRadiusValue: number = 0.8;

    /**
     * 构造函数
     * 
     * 创建道具箱的 3D 模型并初始化状态。
     * 
     * 创建流程：
     * 1. 保存位置并记录基础 Y 坐标
     * 2. 创建木纹纹理（CanvasTexture）
     * 3. 创建材质数组（4 个侧面带木纹，顶部/底部纯咖啡色）
     * 4. 创建几何体和网格
     * 5. 将网格添加到 Group
     * 6. 设置 Group 的世界位置
     * 
     * @param position - 道具箱的世界位置（THREE.Vector3）
     */
    constructor(position: THREE.Vector3) {
        // 保存位置
        this._position = position.clone();
        
        // 记录基础 Y 坐标（浮动动画的基准高度）
        this.baseY = position.y;
        
        // 创建根节点 Group
        this.group = new THREE.Group();
        
        // ===== 第一步：创建木纹纹理 =====
        // 使用 CanvasTexture 程序化绘制咖啡色木纹，无需外部图片资源
        this.woodTexture = this.createWoodTexture();
        
        // ===== 第二步：创建材质数组 =====
        // BoxGeometry 的材质数组顺序：右、左、上、下、前、后
        // 索引 0（右）、1（左）、4（前）、5（后）使用木纹纹理
        // 索引 2（上）、3（下）使用纯咖啡色
        this.materials = [
            // 右侧面 - 带木纹纹理
            this.createSideMaterial(),
            // 左侧面 - 带木纹纹理
            this.createSideMaterial(),
            // 顶面 - 纯咖啡色
            this.createPlainMaterial(),
            // 底面 - 纯咖啡色
            this.createPlainMaterial(),
            // 前面 - 带木纹纹理
            this.createSideMaterial(),
            // 后面 - 带木纹纹理
            this.createSideMaterial(),
        ];
        
        // ===== 第三步：创建几何体 =====
        this.boxGeometry = new THREE.BoxGeometry(this.boxSize, this.boxSize, this.boxSize);
        
        // ===== 第四步：创建网格 =====
        this.boxMesh = new THREE.Mesh(this.boxGeometry, this.materials);
        
        // 将网格添加到 Group
        this.group.add(this.boxMesh);
        
        // ===== 第五步：设置 Group 位置 =====
        // 将 Group 放置在指定的世界位置
        this.group.position.copy(this._position);
    }

    /**
     * 创建木纹纹理
     * 
     * 使用 Canvas 程序化绘制咖啡色木纹：
     * 1. 创建 256x256 的画布
     * 2. 绘制咖啡色底色
     * 3. 绘制随机深浅的横向木纹条纹
     * 4. 绘制木板拼缝和深色边框
     * 5. 绘制黄色问号标记
     * 
     * @returns {THREE.CanvasTexture} 木纹纹理
     */
    private createWoodTexture(): THREE.CanvasTexture {
        // 创建画布
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        
        // 获取 2D 绘图上下文
        const ctx = canvas.getContext('2d');
        
        // 如果上下文为空（理论上不会发生），返回一个简单的纹理
        if (!ctx) {
            // 创建一个纯咖啡色纹理作为回退
            const fallbackCanvas = document.createElement('canvas');
            fallbackCanvas.width = 256;
            fallbackCanvas.height = 256;
            const fallbackCtx = fallbackCanvas.getContext('2d');
            if (fallbackCtx) {
                fallbackCtx.fillStyle = '#6B4226';
                fallbackCtx.fillRect(0, 0, 256, 256);
            }
            return new THREE.CanvasTexture(fallbackCanvas);
        }
        
        // ===== 绘制咖啡色底色 =====
        // 使用深咖啡木色（#6B4226）作为木箱的基础色
        ctx.fillStyle = '#6B4226';
        ctx.fillRect(0, 0, 256, 256);
        
        // ===== 绘制木纹条纹 =====
        // 使用随机浅色/深色横向条纹模拟木纹
        // 浅色条纹模拟木纹的高光，深色条纹模拟木纹的阴影
        for (let i = 0; i < 70; i++) {
            const y = Math.random() * 256;
            const height = 1 + Math.random() * 6;
            const isLight = Math.random() > 0.5;
            
            // 浅色条纹：暖色木纹高光；深色条纹：棕色木纹阴影
            ctx.fillStyle = isLight
                ? `rgba(255, 214, 170, ${0.06 + Math.random() * 0.1})`
                : `rgba(40, 18, 4, ${0.08 + Math.random() * 0.12})`;
            ctx.fillRect(0, y, 256, height);
        }
        
        // ===== 绘制木板拼缝 =====
        // 绘制垂直拼缝线，模拟由多块木板拼成的箱子表面
        ctx.strokeStyle = '#3B2311';
        ctx.lineWidth = 3;
        for (let x = 64; x < 256; x += 64) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, 256);
            ctx.stroke();
        }
        
        // ===== 绘制深色边框 =====
        // 使用更深的棕色绘制边框，增加木质层次感
        ctx.strokeStyle = '#3B2311';
        ctx.lineWidth = 8;
        ctx.strokeRect(4, 4, 248, 248);
        
        // ===== 绘制黄色问号标记 =====
        // 在咖啡色木箱表面绘制黄色问号，保留道具箱的标志性视觉
        // 使用白色粗描边 + 亮黄色填充，确保在远处也能看清问号
        ctx.font = 'bold 180px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        
        // 先绘制白色粗描边（在深色木纹上提供高对比度的轮廓，远处清晰可见）
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 18;
        ctx.lineJoin = 'round';
        ctx.strokeText('?', 128, 140);
        
        // 再绘制亮黄色填充
        ctx.fillStyle = '#FFE600';
        ctx.fillText('?', 128, 140);
        
        // 创建 CanvasTexture
        const texture = new THREE.CanvasTexture(canvas);
        
        // 设置纹理参数
        // 使用线性过滤，让木纹边缘更平滑
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        
        return texture;
    }

    /**
     * 创建带木纹纹理的侧面材质
     * 
     * 创建用于箱子侧面的材质，带有咖啡色木纹和微弱的自发光效果。
     * 
     * @returns {THREE.MeshStandardMaterial} 侧面材质
     */
    private createSideMaterial(): THREE.MeshStandardMaterial {
        // 创建材质
        const material = new THREE.MeshStandardMaterial({
            color: 0x6B4226,        // 咖啡色木色
            map: this.woodTexture,  // 木纹纹理
            roughness: 0.6,         // 较高的粗糙度，符合木质表面
            metalness: 0.05,        // 几乎无金属感
            emissive: 0x6B4226,     // 棕色自发光（与木色一致）
            emissiveIntensity: 0.35, // 适中的自发光强度，让箱子更明亮醒目
        });
        
        return material;
    }

    /**
     * 创建纯咖啡色材质（顶部/底部）
     * 
     * 创建用于箱子顶部和底部的材质，纯咖啡色带微弱的自发光效果。
     * 
     * @returns {THREE.MeshStandardMaterial} 纯咖啡色材质
     */
    private createPlainMaterial(): THREE.MeshStandardMaterial {
        // 创建材质
        const material = new THREE.MeshStandardMaterial({
            color: 0x6B4226,        // 咖啡色木色
            roughness: 0.6,         // 较高的粗糙度
            metalness: 0.05,        // 几乎无金属感
            emissive: 0x6B4226,     // 棕色自发光（与木色一致）
            emissiveIntensity: 0.35, // 适中的自发光强度
        });
        
        return material;
    }

    /**
     * 收集道具箱
     * 
     * 当卡丁车与道具箱碰撞时调用：
     * 1. 标记为已收集
     * 2. 隐藏道具箱网格
     * 3. 启动重新生成计时器
     */
    public collect(): void {
        // 如果已经收集，直接返回（防止重复收集）
        if (this._isCollected) {
            return;
        }
        
        // 标记为已收集
        this._isCollected = true;
        
        // 隐藏道具箱网格
        this.group.visible = false;
        
        // 启动重新生成计时器
        this.respawnTimer = this.respawnDelay;
    }

    /**
     * 更新道具箱状态
     * 
          * 在每一帧调用，处理：
     * 1. 浮动动画：y = baseY + sin(time * frequency) * amplitude
     * 2. 旋转动画：绕Y轴持续旋转
     * 3. 重新生成计时器：收集后倒计时，归零时重新出现
     * 
     * @param deltaTime - 上一帧到当前帧的时间间隔（秒）
     */
    public update(deltaTime: number): void {
        // 防御性检查：如果 deltaTime 为 0 或负数，跳过更新
        // 这可以防止在暂停或异常情况下出现除零或反向移动
        if (deltaTime <= 0) {
            return;
        }
        
        // 累加动画时间（用于浮动动画）
        this.animationTime += deltaTime;
        
        // ===== 处理重新生成计时器 =====
        // 如果道具箱已被收集，处理重新生成逻辑
        if (this._isCollected) {
            // 减少重新生成计时器
            this.respawnTimer -= deltaTime;
            
            // 如果计时器归零，重新生成道具箱
            if (this.respawnTimer <= 0) {
                // 重置计时器
                this.respawnTimer = 0;
                
                // 标记为未收集
                this._isCollected = false;
                
                // 显示道具箱网格
                this.group.visible = true;
            }
            
            // 已收集时不执行浮动动画（箱子不可见）
            return;
        }
        
        // ===== 浮动动画 =====
        // 使用正弦函数产生平滑的上下浮动效果
        // 公式：y = baseY + sin(time * frequency) * amplitude
        const bobOffset = Math.sin(this.animationTime * this.bobFrequency) * this.bobAmplitude;
        
                // 应用浮动偏移到 Group 的 Y 坐标
        // 注意：X 和 Z 坐标保持不变，只有 Y 坐标浮动
        this.group.position.y = this.baseY + bobOffset;
        
        // ===== 旋转动画 =====
        // 道具箱绕Y轴持续旋转，增加视觉吸引力
        // 旋转速度固定，与浮动动画互不影响
        this.group.rotation.y += this.rotationSpeed * deltaTime;
    }

    /**
     * 获取道具箱的碰撞半径
     * 
     * 用于卡丁车碰撞检测。
     * 
     * @returns {number} 碰撞半径（单位）
     */
        public get collisionRadius(): number {
        return this.collisionRadiusValue;
    }

    /**
     * 获取道具箱的世界位置
     * 
     * 返回当前位置的副本，包含浮动动画的偏移。
     * 
     * @returns {THREE.Vector3} 当前位置的副本
     */
    public get position(): THREE.Vector3 {
        // 返回 Group 的世界位置副本
        // 注意：Group 的 position 已经包含了浮动动画的 Y 偏移
        return this.group.position.clone();
    }

    /**
     * 获取道具箱的根节点（THREE.Group）
     * 
     * 用于添加到 Three.js 场景中。
     * 
     * @returns {THREE.Group} 道具箱的 Group 对象
     */
    public get mesh(): THREE.Group {
        return this.group;
    }

    /**
     * 获取道具箱是否可被收集
     * 
     * 当道具箱未被收集时返回 true（可被收集）。
     * 
     * @returns {boolean} 是否可被收集
     */
    public get isActive(): boolean {
        // 未被收集时返回 true
        return !this._isCollected;
    }

    /**
     * 清理方法
     * 
     * 在游戏销毁或需要移除道具箱时调用。
     * 释放所有 GPU 资源。
     */
    public dispose(): void {
        // 清理几何体
        this.boxGeometry.dispose();
        
        // 清理所有材质
        for (const material of this.materials) {
            material.dispose();
        }
        
        // 清空材质数组
        this.materials = [];
        
        // 清理木纹纹理
        if (this.woodTexture) {
            this.woodTexture.dispose();
            this.woodTexture = null;
        }
        
        // 清空 Group
        this.group.clear();
    }
}