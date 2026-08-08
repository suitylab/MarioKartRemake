/**
 * Terrain.ts
 * 
 * 地形实体类 - 负责创建带起伏丘陵的大型地面
 * 
 * 本类实现了 Phase 2 的核心功能：
 * 1. 创建 300x300 的大型地面平面，包含起伏的丘陵和斜坡
 * 2. 使用顶点位移（vertex displacement）生成自然的地形高度变化
 * 3. 提供 getHeightAt(x, z) 方法用于地形高度采样
 * 4. 使用明亮的饱和绿色，符合卡通视觉风格
 * 
 * Phase 11 增强：
 * 5. 渐变顶点着色：丘陵底部使用深绿色，顶部使用浅绿色，增加视觉深度
 * 6. 颜色变化：在地形上添加微妙的颜色变化（不同深浅的绿色），使地形更自然生动
 * 7. 卡通渲染：使用 MeshToonMaterial 实现卡通渲染风格
 * 
 * 设计考虑：
 * - 高度函数使用多个平滑正弦波的组合，产生自然起伏的丘陵效果
 * - getHeightAt 方法与顶点位移使用完全相同的高度函数，确保采样结果与渲染一致
 * - 使用较高的网格分段数（100x100），让丘陵看起来平滑自然
 * - 顶点颜色通过高度归一化计算，产生平滑的渐变效果
 * - 所有资源（几何体、材质）都提供清理方法，防止内存泄漏
 */

import * as THREE from 'three';

/**
 * 地形实体类
 * 
 * 负责：
 * - 创建带起伏的大型地面网格
 * - 提供地形高度查询接口（getHeightAt）
 * - 提供地形法线查询接口（getNormalAt）
 * - 管理资源的创建和清理
 */
export class Terrain {
    /** 地形的根节点 - 所有地形相关对象都挂载在这个Group上 */
    private group: THREE.Group;
    
    /** 地形网格 - 带顶点位移的地面 */
    private terrainMesh: THREE.Mesh;
    
    /** 地形几何体 - 保存引用以便清理 */
    private terrainGeometry: THREE.PlaneGeometry;
    
    /** 地形材质 - 保存引用以便清理 */
    private terrainMaterial: THREE.MeshToonMaterial;

    // ==================== 地形尺寸常量 ====================
    
    /** 地形的宽度（X轴方向）- 300单位，足够容纳赛道 */
    private readonly terrainWidth: number = 300;
    
    /** 地形的深度（Z轴方向）- 300单位，足够容纳赛道 */
    private readonly terrainDepth: number = 300;
    
    /** 地形网格分段数 - 100x100 分段提供平滑的丘陵效果 */
    private readonly segments: number = 100;

    // ==================== 高度函数参数 ====================
    // 使用多个正弦波的组合产生自然起伏的丘陵
    // 每个波有不同的振幅、频率和相位，叠加后形成丰富的地形
    
    /** 第一层波浪振幅 - 控制丘陵的主要高度
     *  数值从 3.0 提高到 6.0，使丘陵更高大，
     *  创造更戏剧性的地形起伏效果 */
    private readonly wave1Amplitude: number = 6.0;
    
    /** 第一层波浪频率 - 控制丘陵的宽窄
     *  数值从 0.05 降低到 0.02，使丘陵更宽大、更平缓，
     *  减少地形起伏的频率，让丘陵更加开阔 */
    private readonly wave1Frequency: number = 0.02;
    
    /** 第一层波浪相位偏移 */
    private readonly wave1PhaseX: number = 0.0;
    
    /** 第一层波浪相位偏移（Z方向） */
    private readonly wave1PhaseZ: number = 1.5;
    
    /** 第二层波浪振幅 - 控制次要起伏
     *  数值从 1.5 提高到 3.0，使次要丘陵更高，
     *  增加地形的层次感和丰富度 */
    private readonly wave2Amplitude: number = 3.0;
    
    /** 第二层波浪频率 - 控制次要起伏的宽窄
     *  数值从 0.12 降低到 0.05，使次要丘陵更宽大，
     *  减少起伏频率，让地形更加开阔 */
    private readonly wave2Frequency: number = 0.05;
    
    /** 第二层波浪相位偏移 */
    private readonly wave2PhaseX: number = 2.0;
    
    /** 第二层波浪相位偏移（Z方向） */
    private readonly wave2PhaseZ: number = 0.5;
    
    /** 第三层波浪振幅 - 添加微小的细节起伏
     *  数值从 0.5 提高到 1.0，使细节起伏更明显，
     *  增加地形的自然感和丰富度 */
    private readonly wave3Amplitude: number = 1.0;
    
    /** 第三层波浪频率 - 控制细节起伏的宽窄
     *  数值从 0.25 降低到 0.1，使细节起伏更宽大，
     *  减少高频抖动，让地形更加平滑自然 */
    private readonly wave3Frequency: number = 0.1;
    
    /** 第三层波浪相位偏移 */
    private readonly wave3PhaseX: number = 4.0;
    
    /** 第三层波浪相位偏移（Z方向） */
    private readonly wave3PhaseZ: number = 3.0;

    // ==================== 渐变颜色配置（Phase 11） ====================
    
    /** 丘陵底部颜色 - 深绿色 */
    private readonly baseColor: THREE.Color = new THREE.Color(0x3E8E41);
    
    /** 丘陵顶部颜色 - 浅绿色 */
    private readonly topColor: THREE.Color = new THREE.Color(0x66BB6A);
    
    /** 颜色随机变化幅度（±5%亮度变化） */
    private readonly colorVariation: number = 0.05;

    /**
     * 构造函数
     * 创建带起伏的地形网格
     */
    constructor() {
        // 创建根节点Group
        this.group = new THREE.Group();

        // ===== 第一步：创建地形几何体 =====
        // 使用 PlaneGeometry 创建大型平面
        // 参数：宽度、高度、分段数（宽）、分段数（高）
        // 100x100 分段让丘陵看起来平滑自然
        this.terrainGeometry = new THREE.PlaneGeometry(
            this.terrainWidth,
            this.terrainDepth,
            this.segments,
            this.segments
        );

        // ===== 第二步：旋转几何体使其水平放置 =====
        // PlaneGeometry 默认面向 +Z 方向，需要旋转 -90 度（-PI/2 弧度）使其面向 +Y 方向
        // 这样地面就平铺在 XZ 平面上，符合游戏世界的坐标系约定
        this.terrainGeometry.rotateX(-Math.PI / 2);

        // ===== 第三步：应用顶点位移和顶点颜色 =====
        // 遍历所有顶点，根据高度函数计算每个顶点的高度
        // 同时根据高度计算顶点颜色（渐变效果）
        this.displaceVertices();

        // ===== 第四步：重新计算法线 =====
        // 顶点位移后，法线不再正确，需要重新计算
        // 这样光照才能正确显示丘陵的明暗变化
        this.terrainGeometry.computeVertexNormals();

        // ===== 第五步：创建地形材质 =====
        // 使用 MeshToonMaterial 实现卡通渲染风格
        // 启用顶点颜色（vertexColors），让每个顶点可以有不同的颜色
        // flatShading: false 使用平滑着色，让丘陵看起来更圆润
                this.terrainMaterial = new THREE.MeshToonMaterial({
            color: 0xFFFFFF,        // 白色基础色，实际颜色由顶点颜色覆盖
            vertexColors: true,     // 启用顶点颜色
        });

        // ===== 第六步：创建地形网格 =====
        this.terrainMesh = new THREE.Mesh(this.terrainGeometry, this.terrainMaterial);
        
        // 将地形添加到Group
        this.group.add(this.terrainMesh);
    }

    /**
     * 计算指定位置的地形高度
     * 
     * 使用多个平滑正弦波的组合产生自然起伏的丘陵效果：
     * - 第一层：大振幅、低频率 - 主要丘陵（更高大、更宽阔）
     * - 第二层：中等振幅、中等频率 - 次要起伏（更高、更宽）
     * - 第三层：小振幅、高频率 - 细节变化（更明显、更平滑）
     * 
     * 地形参数经过优化：
     * - 降低频率：丘陵更宽大、更平缓，减少起伏频率，让地形更加开阔
     * - 提高振幅：丘陵更高大，创造更戏剧性的地形起伏效果
     * 
     * 这样的地形设计能更好地展示卡丁车的地形跟随效果和相机的动态高度调整，
     * 让玩家在驾驶过程中感受到更明显的高低起伏变化。
     * 
     * 每个波使用 sin(x) * cos(z) 的形式，产生平滑的二维起伏
     * 
     * @param x - 世界坐标X轴位置
     * @param z - 世界坐标Z轴位置
     * @returns {number} 该位置的地形高度（Y轴值）
     */
    private getHeight(x: number, z: number): number {
        // 第一层波浪：主要丘陵
        // sin(f * x + phaseX) * cos(f * z + phaseZ) 产生平滑的二维起伏
        const wave1 = this.wave1Amplitude * 
            Math.sin(this.wave1Frequency * x + this.wave1PhaseX) * 
            Math.cos(this.wave1Frequency * z + this.wave1PhaseZ);
        
        // 第二层波浪：次要起伏
        const wave2 = this.wave2Amplitude * 
            Math.sin(this.wave2Frequency * x + this.wave2PhaseX) * 
            Math.cos(this.wave2Frequency * z + this.wave2PhaseZ);
        
        // 第三层波浪：细节变化
        const wave3 = this.wave3Amplitude * 
            Math.sin(this.wave3Frequency * x + this.wave3PhaseX) * 
            Math.cos(this.wave3Frequency * z + this.wave3PhaseZ);
        
        // 叠加所有波浪，产生丰富的地形
        return wave1 + wave2 + wave3;
    }

    /**
     * 应用顶点位移和顶点颜色
     * 
     * 遍历几何体的所有顶点：
     * 1. 根据高度函数计算每个顶点的高度并设置Y值
     * 2. 根据高度计算顶点颜色（渐变效果）：
     *    - 丘陵底部使用深绿色（0x3E8E41）
     *    - 丘陵顶部使用浅绿色（0x66BB6A）
     *    - 高度在两者之间平滑插值
     *    - 添加微妙的随机颜色变化（±5%亮度）
     * 
     * 实现步骤：
     * 1. 第一次遍历：计算所有顶点高度，同时记录最小和最大高度
     * 2. 第二次遍历：根据归一化高度计算每个顶点的颜色
     */
    private displaceVertices(): void {
        // 获取几何体的位置属性
        // PlaneGeometry 的位置属性是一个 Float32Array，每3个元素表示一个顶点的 (x, y, z)
        const positionAttribute = this.terrainGeometry.getAttribute('position');
        
        // ===== 第一步：计算所有顶点高度并记录最小/最大值 =====
        // 初始化最小和最大高度
        let minHeight = Infinity;
        let maxHeight = -Infinity;
        
        // 创建临时高度数组，存储每个顶点的高度
        const heights = new Float32Array(positionAttribute.count);
        
        // 第一次遍历：计算所有顶点高度
        for (let i = 0; i < positionAttribute.count; i++) {
            // 获取顶点的 X 坐标
            const x = positionAttribute.getX(i);
            
            // 获取顶点的 Z 坐标
            // 注意：PlaneGeometry 旋转 -90 度后，顶点坐标变换为：
            // 原始 (x, y, 0) → 旋转后 (x, 0, y)
            // 所以旋转后顶点的 Z 坐标就是原始 Y 坐标，
            // 直接通过 getZ(i) 获取即可
            const z = positionAttribute.getZ(i);
            
            // 计算该位置的地形高度
            const height = this.getHeight(x, z);
            
            // 存储高度值
            heights[i] = height;
            
            // 设置顶点的 Y 坐标（高度）
            positionAttribute.setY(i, height);
            
            // 更新最小和最大高度
            if (height < minHeight) minHeight = height;
            if (height > maxHeight) maxHeight = height;
        }
        
        // 标记位置属性已更新，需要重新上传到GPU
        positionAttribute.needsUpdate = true;
        
        // ===== 第二步：计算顶点颜色 =====
        // 创建颜色数组（每3个元素表示一个顶点的 r, g, b）
        const colors = new Float32Array(positionAttribute.count * 3);
        
        // 计算高度范围（防止除零）
        const heightRange = maxHeight - minHeight;
        
        // 创建临时颜色对象
        const color = new THREE.Color();
        
        // 第二次遍历：计算每个顶点的颜色
        for (let i = 0; i < positionAttribute.count; i++) {
            // 获取该顶点的高度
            const height = heights[i];
            
            // 计算归一化高度（0-1范围）
            // 公式：(height - minHeight) / (maxHeight - minHeight)
            // 如果高度范围为零（所有顶点高度相同），归一化高度为 0.5
            let normalizedHeight = 0.5;
            if (heightRange > 0) {
                normalizedHeight = (height - minHeight) / heightRange;
            }
            
            // 使用线性插值计算颜色
            // 在底部颜色（深绿）和顶部颜色（浅绿）之间插值
            color.copy(this.baseColor).lerp(this.topColor, normalizedHeight);
            
            // 添加微妙的随机颜色变化（±5%亮度）
            // 使用 HSL 调整亮度，保持色相和饱和度不变
            const brightnessVariation = (Math.random() - 0.5) * 2 * this.colorVariation;
            color.offsetHSL(0, 0, brightnessVariation);
            
            // 存储颜色值
            colors[i * 3] = color.r;
            colors[i * 3 + 1] = color.g;
            colors[i * 3 + 2] = color.b;
        }
        
        // 设置颜色属性
        this.terrainGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }

    /**
     * 获取指定位置的地形高度
     * 
     * 使用与顶点位移完全相同的高度函数，确保采样结果与渲染一致
     * 这是一个纯数学计算，不涉及几何体查询，因此非常高效
     * 
     * @param x - 世界坐标X轴位置
     * @param z - 世界坐标Z轴位置
     * @returns {number} 该位置的地形高度（Y轴值）
     */
    public getHeightAt(x: number, z: number): number {
        // 直接调用高度函数，与顶点位移使用相同的计算
        return this.getHeight(x, z);
    }

    /**
     * 获取指定位置的地形法线方向
     * 
     * 通过对高度函数求解析偏导数，计算地形表面的法线方向。
     * 高度函数 h(x,z) 的梯度为 (dh/dx, dh/dz)，
     * 法线方向为 normalize(-dh/dx, 1, -dh/dz)。
     * 
     * 此方法用于让卡丁车等物体贴合地形表面的倾斜角度，
     * 使物体在坡道上行驶时能自然地倾斜，而不是始终保持水平。
     * 
     * @param x - 世界坐标X轴位置
     * @param z - 世界坐标Z轴位置
     * @returns {THREE.Vector3} 归一化的地形法线方向（Y轴朝上）
     */
    public getNormalAt(x: number, z: number): THREE.Vector3 {
        // ===== 计算高度函数对X的偏导数 dh/dx =====
        // 对每个波浪求导：d/dx [A * sin(f*x + px) * cos(f*z + pz)]
        // = A * f * cos(f*x + px) * cos(f*z + pz)
        const dhdx =
            this.wave1Amplitude * this.wave1Frequency *
                Math.cos(this.wave1Frequency * x + this.wave1PhaseX) *
                Math.cos(this.wave1Frequency * z + this.wave1PhaseZ) +
            this.wave2Amplitude * this.wave2Frequency *
                Math.cos(this.wave2Frequency * x + this.wave2PhaseX) *
                Math.cos(this.wave2Frequency * z + this.wave2PhaseZ) +
            this.wave3Amplitude * this.wave3Frequency *
                Math.cos(this.wave3Frequency * x + this.wave3PhaseX) *
                Math.cos(this.wave3Frequency * z + this.wave3PhaseZ);
        
        // ===== 计算高度函数对Z的偏导数 dh/dz =====
        // 对每个波浪求导：d/dz [A * sin(f*x + px) * cos(f*z + pz)]
        // = -A * f * sin(f*x + px) * sin(f*z + pz)
        const dhdz =
            -this.wave1Amplitude * this.wave1Frequency *
                Math.sin(this.wave1Frequency * x + this.wave1PhaseX) *
                Math.sin(this.wave1Frequency * z + this.wave1PhaseZ) -
            this.wave2Amplitude * this.wave2Frequency *
                Math.sin(this.wave2Frequency * x + this.wave2PhaseX) *
                Math.sin(this.wave2Frequency * z + this.wave2PhaseZ) -
            this.wave3Amplitude * this.wave3Frequency *
                Math.sin(this.wave3Frequency * x + this.wave3PhaseX) *
                Math.sin(this.wave3Frequency * z + this.wave3PhaseZ);
        
        // ===== 计算法线方向 =====
        // 地形表面可以表示为 F(x, y, z) = y - h(x, z) = 0
        // 法线方向为梯度：(-dh/dx, 1, -dh/dz)
        // 然后归一化得到单位法线
        const normal = new THREE.Vector3(-dhdx, 1, -dhdz).normalize();
        
        return normal;
    }

    /**
     * 获取地形的根节点（THREE.Group）
     * 用于添加到Three.js场景中
     * 
     * @returns {THREE.Group} 地形的Group对象
     */
    public get mesh(): THREE.Group {
        return this.group;
    }

    /**
     * 获取地形的尺寸
     * 
     * @returns {{ width: number, depth: number }} 地形的宽度和深度
     */
    public get size(): { width: number; depth: number } {
        return {
            width: this.terrainWidth,
            depth: this.terrainDepth,
        };
    }

    /**
     * 清理方法
     * 在游戏销毁或需要移除地形时调用
     * 
     * 重要：必须调用此方法来释放GPU资源，
     * 否则会导致内存泄漏（几何体和材质会一直占用显存）
     */
    public dispose(): void {
        // 清理地形几何体
        // 注意：几何体的颜色属性（BufferAttribute）会随几何体一起被清理
        this.terrainGeometry.dispose();
        
        // 清理地形材质
        this.terrainMaterial.dispose();
        
        // 从Group中移除所有子对象
        this.group.clear();
    }
}