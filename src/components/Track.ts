/**
 * Track.ts
 * 
 * 赛道实体类 - 负责创建带起伏地形的闭环赛道，包含表面类型系统和加速区域
 * 
 * 本类实现了 Phase 3 的核心功能：
 * 1. 创建 Terrain 实例（带起伏的绿色地面）
 * 2. 使用路点数组定义闭环赛道
 * 3. 使用 Catmull-Rom 样条插值平滑赛道路径
 * 4. 生成道路网格（带状几何体），跟随地形高度
 * 5. 添加白色边缘线和黑白棋盘格终点线
 * 6. 提供地形高度查询和赛道位置查询接口
 * 7. 表面类型系统：沥青（正常）、草地（减速30%）、沙地（减速50%）
 * 8. 加速区域（Boost Zones）：指定位置提供速度加成
 * 9. 草地表面网格：覆盖赛道周围的离路区域，亮绿色
 * 10. 沙地表面网格：圆形沙地区域，沙黄色
 * 11. 加速区域视觉指示器：雪佛龙箭头形状
 * 
 * 设计考虑：
 * - 赛道由34个控制路点定义，通过 Catmull-Rom 插值生成平滑曲线
 * - 修复了起点/终点连接处的360度旋转问题：
 *   移除了重复的起点路点，避免产生 p1 == p2 的退化段
 * - 赛道采用椭圆形设计，数学上保证不会自相交
 * - 顶部直道包含一个平滑的S弯，增加驾驶乐趣
 * - 赛道覆盖约 -115 到 115（X轴）、-70 到 52（Z轴）的大范围区域
 * - 所有弯道均为宽半径弧线，没有任何锐角转弯
 * - 赛道闭环平滑（修复了闭合处间隙问题），起点和终点无缝连接
 * - 道路宽度为 12 单位，比之前的 8 单位更宽敞
 * - 道路网格是单个 BufferGeometry，包含位置和法线属性
 * - 所有视觉元素（道路、边缘线、终点线）都添加到同一个 Group
 * - 提供 getTrackPosition 方法用于后续阶段的边界检测
 * - 所有表面网格都贴合地形起伏高度，使用多边形细分确保每个顶点都采样地形高度
 * - 草地表面网格覆盖赛道周围的离路区域，亮绿色
 * - 沙地表面网格覆盖指定的圆形区域，沙黄色
 * - 加速区域使用雪佛龙箭头视觉指示器
 */

import * as THREE from 'three';
import { Terrain } from './Terrain';
import { SurfaceType, BoostZone, SurfaceInfo } from './SurfaceType';

/**
 * 赛道位置查询结果接口
 * 包含最近的中心线位置、横向距离、段索引和进度
 */
export interface TrackPositionResult {
    /** 中心线上最近的点位置 */
    position: THREE.Vector3;
    /** 横向距离（正值为右侧，负值为左侧） */
    lateralDistance: number;
    /** 最近的段索引 */
    segmentIndex: number;
    /** 沿赛道的归一化进度（0-1） */
    progress: number;
}

/**
 * 沙地区域接口
 * 定义沙地区域的圆形数据结构
 */
interface SandRegion {
    /** 沙地区域的中心位置（世界坐标） */
    position: { x: number; z: number };
    /** 沙地区域的半径 */
    radius: number;
}

/**
 * 赛道实体类
 * 
 * 负责：
 * - 创建带起伏的地形
 * - 定义闭环赛道路点
 * - 生成平滑的道路网格
 * - 添加视觉元素（边缘线、终点线）
 * - 提供地形高度和赛道位置查询
 * - 管理表面类型系统（沥青、草地、沙地）
 * - 管理加速区域（Boost Zones）
 * - 管理资源的创建和清理
 */
export class Track {
    /** 赛道的根节点 - 所有赛道相关对象都挂载在这个Group上 */
    private group: THREE.Group;
    
    /** 地形实例 - 提供起伏的地面 */
    private terrain: Terrain;
    
    /** 道路网格 - 主要的赛道表面 */
    private roadMesh: THREE.Mesh;
    
    /** 道路几何体 - 保存引用以便清理 */
    private roadGeometry: THREE.BufferGeometry;
    
    /** 道路材质 - 保存引用以便清理 */
    private roadMaterial: THREE.MeshStandardMaterial;
    
    /** 边缘线网格数组 - 白色边缘线 */
    private edgeLineMeshes: THREE.Mesh[] = [];
    
    /** 边缘线几何体数组 - 保存引用以便清理 */
    private edgeLineGeometries: THREE.BufferGeometry[] = [];
    
    /** 边缘线材质数组 - 保存引用以便清理 */
    private edgeLineMaterials: THREE.MeshStandardMaterial[] = [];
    
    /** 终点线组 - 包含黑白棋盘格 */
    private finishLineGroup: THREE.Group;
    
    /** 终点线几何体数组 - 保存引用以便清理 */
    private finishLineGeometries: THREE.BufferGeometry[] = [];
    
    /** 终点线材质数组 - 保存引用以便清理 */
    private finishLineMaterials: THREE.MeshStandardMaterial[] = [];
    
    /** 路点标记网格数组 - 用于显示路点位置的可见标记 */
    private waypointMarkers: THREE.Mesh[] = [];
    
    /** 路点标记几何体数组 - 保存引用以便清理 */
    private waypointMarkerGeometries: THREE.BufferGeometry[] = [];
    
    /** 路点标记材质数组 - 保存引用以便清理 */
    private waypointMarkerMaterials: THREE.MeshStandardMaterial[] = [];
    
    /** 草地表面网格 - 覆盖赛道周围的离路区域 */
    private grassMesh: THREE.Mesh;
    
    /** 草地表面几何体 - 保存引用以便清理 */
    private grassGeometry: THREE.BufferGeometry;
    
    /** 草地表面材质 - 保存引用以便清理 */
    private grassMaterial: THREE.MeshStandardMaterial;
    
    /** 沙地表面网格数组 - 每个沙地区域一个网格 */
    private sandMeshes: THREE.Mesh[] = [];
    
    /** 沙地表面几何体数组 - 保存引用以便清理 */
    private sandGeometries: THREE.BufferGeometry[] = [];
    
    /** 沙地表面材质数组 - 保存引用以便清理 */
    private sandMaterials: THREE.MeshStandardMaterial[] = [];
    
    /** 加速区域视觉指示器网格数组 - 雪佛龙箭头 */
    private boostZoneMeshes: THREE.Mesh[] = [];
    
    /** 加速区域视觉指示器几何体数组 - 保存引用以便清理 */
    private boostZoneGeometries: THREE.BufferGeometry[] = [];
    
    /** 加速区域视觉指示器材质数组 - 保存引用以便清理 */
    private boostZoneMaterials: THREE.MeshStandardMaterial[] = [];

    // ==================== 赛道路点 ====================
    // 控制路点定义赛道的基本形状
    // 赛道设计包含：主直道、发卡弯、大弯道、减速弯（S弯）
    
    /** 控制路点数组 - 定义赛道形状 */
    private waypoints: THREE.Vector3[] = [];
    
    /** 插值后的路径点数组 - 用于生成平滑的道路网格 */
    private interpolatedPoints: THREE.Vector3[] = [];
    
    /** 每个控制路点之间的插值点数
     *  从 8 提高到 32，大幅增加道路纵向的多边形细分密度。
     *  这样道路网格能更精细地采样地形高度，
     *  确保道路在起伏地形上也能紧密贴合，不会沉入地面。
     *  每个路点段约 20 单位长，32 个细分点意味着每段约 0.6 单位，
     *  足以捕捉地形的主要起伏变化。 */
    private readonly pointsPerSegment: number = 32;
    
    /** 道路宽度 - 从 8 加宽到 12，让赛道更宽敞 */
    private readonly roadWidth: number = 12;
    
    /** 道路横向细分段数
     *  将道路横截面细分为多个段，每个段顶点都采样地形高度。
     *  这样道路表面能更好地贴合地形的横向起伏，
     *  避免道路在宽度方向上沉入地形。
     *  5 个细分段意味着每个横截面有 6 个顶点（左右边缘 + 4 个内部点）。 */
    private readonly roadCrossSegments: number = 5;
    
    /** 边缘线宽度 */
    private readonly edgeLineWidth: number = 0.3;
    
    /** 边缘线与道路边缘的间距 */
    private readonly edgeLineGap: number = 0.2;

    // ==================== 表面类型常量 ====================
    
    /** 草地带的宽度 - 从道路边缘向外延伸的草地范围 */
    private readonly grassBandWidth: number = 8;
    
        /** 草地表面网格的Y轴偏移量 - 略高于地形，但低于道路 */
    private readonly grassYOffset: number = 0.03;
    
            /** 沙地表面网格的Y轴偏移量 - 最高层，覆盖草地和道路
     *  沙地表面需要高于道路（0.05）和草地（0.03），
     *  确保沙地渲染在两者之上，形成覆盖效果 */
    private readonly sandYOffset: number = 0.07;
    
    /** 道路网格的Y轴偏移量 - 略高于地形和草地 */
    private readonly roadYOffset: number = 0.05;
    
    /** 加速区域视觉指示器的Y轴偏移量 - 略高于道路 */
    private readonly boostZoneYOffset: number = 0.06;

    // ==================== 沙地区域定义 ====================
    // 沙地区域使用圆形数据结构（位置 + 半径）
    // 沙地区域放置在赛道的特定位置：
    // 1. S弯内部区域 - 玩家切弯时可能驶入
    // 2. 底部直道拐角附近 - 玩家转弯过急时可能驶入
    
    /** 沙地区域数组 - 定义赛道上的沙地区域 */
    private sandRegions: SandRegion[] = [
        // S弯内部沙地区域 - 位于S弯的第一个弯道内侧
        {
            position: { x: 15, z: 35 },
            radius: 6,
        },
        // S弯外部沙地区域 - 位于S弯的第二个弯道外侧
        {
            position: { x: -15, z: 55 },
            radius: 6,
        },
        // 底部直道右侧拐角沙地区域 - 位于底部直道与右侧大弯道的连接处
        {
            position: { x: 105, z: -60 },
            radius: 5,
        },
        // 底部直道左侧拐角沙地区域 - 位于底部直道与左侧大弯道的连接处
        {
            position: { x: -105, z: -60 },
            radius: 5,
        },
    ];

    // ==================== 加速区域定义 ====================
    // 加速区域放置在直道上，提供速度加成
    // 使用圆形区域定义，便于碰撞检测
    
        /** 加速区域数组 - 定义赛道上的加速区域（矩形区域） */
    private boostZones: BoostZone[] = [
                                        // 顶部直道加速区域 - 位于顶部直道中段（S弯出口附近）
        // 赛道沿X轴方向，加速带长度轴应与赛道方向对齐（沿X轴），
        // 用户要求回滚此改动，恢复为 rotationY = 0
        {
            position: { x: -45, z: 45 },
            length: 7.2,
            width: 2.4,
            rotationY: 0,          // 沿赛道方向（与路面平行）
            strength: 1.5,
            isActive: true,
        },
                // 右侧大弯道加速区域 - 位于右侧弯道中段
        // 在弯道顶点（z=5）处，道路沿X轴方向（弯道顶点处切线方向为X轴），
        // 因此 rotationY = 0 使加速带长度轴与赛道方向对齐
        {
            position: { x: 112, z: 5 },
            length: 7.2,
            width: 2.4,
            rotationY: 0,
            strength: 1.5,
            isActive: true,
        },
                        // 左侧大弯道加速区域 - 位于左侧弯道中段
        // 在弯道顶点（z=5）处，道路沿X轴方向，加速带长度轴应与赛道方向对齐（沿X轴），
        // 用户要求回滚此改动，恢复为 rotationY = 0
        {
            position: { x: -112, z: 5 },
            length: 7.2,
            width: 2.4,
            rotationY: 0,          // 沿赛道方向（与路面平行）
            strength: 1.5,
            isActive: true,
        },
    ];

    /**
     * 构造函数
     * 创建地形、定义路点、生成道路网格和视觉元素
     */
    constructor() {
        // 创建根节点Group
        this.group = new THREE.Group();
        
        // 创建终点线组
        this.finishLineGroup = new THREE.Group();

        // ===== 第一步：创建地形 =====
        this.terrain = new Terrain();
        this.group.add(this.terrain.mesh);

        // ===== 第二步：定义赛道路点 =====
        this.defineWaypoints();

        // ===== 第三步：生成插值路径点 =====
        this.generateInterpolatedPoints();

        // ===== 第四步：生成道路网格 =====
        this.buildRoadMesh();

        // ===== 第五步：生成边缘线 =====
        this.buildEdgeLines();

        // ===== 第六步：生成终点线 =====
        this.buildFinishLine();

        // ===== 第七步：生成路点标记 =====
        // 已禁用：不再创建可见的路点标记（黄色小球+柱子），隐藏路点显示
        // this.buildWaypointMarkers();

        // ===== 第八步：生成草地表面网格 =====
        // 覆盖赛道周围的离路区域，亮绿色
        this.buildGrassMesh();

        // ===== 第九步：生成沙地表面网格 =====
        // 覆盖指定的圆形沙地区域，沙黄色
        this.buildSandMeshes();

                // ===== 第十步：生成加速区域全覆盖发光垫 =====
        // 在加速区域位置创建半透明发光圆形垫，
        // 覆盖整个加速区域范围，让玩家清晰看到加速区域的范围
        this.buildBoostZonePads();

        // ===== 第十一步：生成加速区域视觉指示器 =====
        // 在加速区域位置创建雪佛龙箭头指示器，
        // 箭头指示加速方向，叠加在发光垫之上
        this.buildBoostZoneIndicators();

        // ===== 第十一步：将所有元素添加到Group =====
        this.group.add(this.finishLineGroup);
    }

    /**
     * 定义赛道路点
     * 
     * 赛道设计（逆时针方向）：
     * 采用椭圆形赛道设计，确保赛道不会自相交：
     * - 底部直道：从左到右的长直道
     * - 右侧大弯道：宽半径的半圆形弯道
     * - 顶部直道：从右到左的长直道，中间包含一个平滑的S弯
     * - 左侧大弯道：宽半径的半圆形弯道
     * 
     * 设计要点：
     * - 椭圆形赛道在数学上保证不会自相交
     * - 所有弯道均为宽半径弧线，没有任何锐角转弯
     * - 顶部S弯使用平滑的偏移过渡，增加驾驶乐趣
     * - 赛道闭环平滑，起点和终点无缝连接
     * - 起点/终点位于底部直道中段（z=-70），确保连接为直线
     * - 赛道整体形状不变（仍然是椭圆形），只是旋转了路点数组的起始位置
     * - 赛道覆盖约 -115 到 115（X轴）、-70 到 52（Z轴）的大范围区域
     * - 修复了起点/终点连接处的360度旋转问题：
     *   移除了重复的起点路点，避免产生 p1 == p2 的退化段
     */
    private defineWaypoints(): void {
        // 赛道控制点（XZ平面，Y=0）
        // 共 34 个路点，构成一个平滑的椭圆形赛道
        // 注意：最后一个路点不重复第一个路点，
        // 闭环由 Catmull-Rom 插值的模运算自动处理
        this.waypoints = [
            // ===== 起点：底部直道中段 =====
            // 起点位于底部直道的中间位置，确保起点/终点连接为直线
            new THREE.Vector3(0, 0, -70),        // 0: 起点（底部直道中间）
            
            // ===== 底部直道（向右延伸）=====
            new THREE.Vector3(20, 0, -70),       // 1: 直道中段
            new THREE.Vector3(40, 0, -70),       // 2: 直道中段
            new THREE.Vector3(60, 0, -70),       // 3: 直道中段
            new THREE.Vector3(80, 0, -70),       // 4: 直道中段
            new THREE.Vector3(100, 0, -70),      // 5: 直道结束（最右侧）
            
            // ===== 右侧大弯道（半圆形，向上转弯）=====
            new THREE.Vector3(110, 0, -55),      // 6: 弯道开始
            new THREE.Vector3(115, 0, -35),      // 7: 弯道中段
            new THREE.Vector3(115, 0, -15),      // 8: 弯道中段
            new THREE.Vector3(112, 0, 5),        // 9: 弯道中段
            new THREE.Vector3(105, 0, 22),       // 10: 弯道中段
            new THREE.Vector3(95, 0, 35),        // 11: 弯道中段
            new THREE.Vector3(82, 0, 42),        // 12: 弯道结束
            
            // ===== 顶部直道（从右到左，包含S弯）=====
            new THREE.Vector3(60, 0, 45),        // 13: 直道开始
            new THREE.Vector3(40, 0, 45),        // 14: 直道中段
            new THREE.Vector3(30, 0, 45),        // 15: S弯入口
            new THREE.Vector3(15, 0, 30),        // 16: S弯第一个弯（大幅向右偏移15单位）
            new THREE.Vector3(0, 0, 45),         // 17: S弯中间点
            new THREE.Vector3(-15, 0, 60),       // 18: S弯第二个弯（大幅向左偏移15单位）
            new THREE.Vector3(-30, 0, 45),       // 19: S弯出口
            new THREE.Vector3(-45, 0, 45),       // 20: 直道中段
            new THREE.Vector3(-60, 0, 45),       // 21: 直道结束
            
            // ===== 左侧大弯道（半圆形，向下转弯）=====
            new THREE.Vector3(-82, 0, 42),       // 22: 弯道开始
            new THREE.Vector3(-95, 0, 35),       // 23: 弯道中段
            new THREE.Vector3(-105, 0, 22),      // 24: 弯道中段
            new THREE.Vector3(-112, 0, 5),       // 25: 弯道中段
            new THREE.Vector3(-115, 0, -15),     // 26: 弯道中段
            new THREE.Vector3(-115, 0, -35),     // 27: 弯道中段
            new THREE.Vector3(-110, 0, -70),     // 28: 弯道结束（与底部直道对齐）
            
            // ===== 底部直道（向左延伸，回到起点）=====
            // 最后一段从 (-100, -70) 到 (0, -70) 是直线，
            // 确保起点/终点连接处是平滑的直线，没有直角转弯
            new THREE.Vector3(-100, 0, -70),     // 29: 直道中段
            new THREE.Vector3(-80, 0, -70),      // 30: 直道中段
            new THREE.Vector3(-60, 0, -70),      // 31: 直道中段
            new THREE.Vector3(-40, 0, -70),      // 32: 直道中段
            new THREE.Vector3(-20, 0, -70),      // 33: 直道中段（最后一个路点）
            // 注意：最后一个路点 (-20, -70) 到第一个路点 (0, -70) 的连接是直线，
            // 因为两者都在 z=-70 的直线上，确保起点/终点无缝连接。
            // 不需要添加重复的起点路点，闭环由 Catmull-Rom 插值的模运算自动处理。
        ];
    }

    /**
     * 生成插值路径点
     * 
     * 使用 Catmull-Rom 样条插值在控制路点之间生成平滑的路径点
     * Catmull-Rom 样条通过所有控制点，产生平滑的曲线
     * 
     * 公式：p(t) = 0.5 * ((2*p1) + (-p0+p2)*t + (2*p0-5*p1+4*p2-p3)*t² + (-p0+3*p1-3*p2+p3)*t³)
     * 其中 p0, p1, p2, p3 是四个连续的控制点，t 在 [0, 1] 范围内
     */
    private generateInterpolatedPoints(): void {
        // 清空插值点数组
        this.interpolatedPoints = [];
        
        // 路点数量
        const waypointCount = this.waypoints.length;
        
        // 遍历每个控制路点段
        for (let i = 0; i < waypointCount; i++) {
            // 获取四个连续的控制点（使用模运算处理闭环）
            // p0: 前一个点，p1: 当前点，p2: 下一个点，p3: 下下个点
            const p0 = this.waypoints[(i - 1 + waypointCount) % waypointCount];
            const p1 = this.waypoints[i];
            const p2 = this.waypoints[(i + 1) % waypointCount];
            const p3 = this.waypoints[(i + 2) % waypointCount];
            
            // 在当前段内生成插值点
            // 注意：对于最后一个段（i === waypointCount - 1），需要额外生成 t=1.0 的端点，
            // 确保赛道闭环处没有间隙。对于其他段，只生成 t=0 到 t=(pointsPerSegment-1)/pointsPerSegment 的点，
            // 因为下一个段的起点就是当前段的终点。
            const isLastSegment = (i === waypointCount - 1);
            const pointCountInSegment = isLastSegment ? this.pointsPerSegment + 1 : this.pointsPerSegment;

            for (let j = 0; j < pointCountInSegment; j++) {
                // 计算插值参数 t（0 到 1 之间）
                const t = j / this.pointsPerSegment;
                
                // Catmull-Rom 样条插值公式
                // 计算各项系数
                const t2 = t * t;
                const t3 = t2 * t;
                
                // 计算插值点坐标
                const x = 0.5 * (
                    (2 * p1.x) +
                    (-p0.x + p2.x) * t +
                    (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
                    (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3
                );
                
                const z = 0.5 * (
                    (2 * p1.z) +
                    (-p0.z + p2.z) * t +
                    (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
                    (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3
                );
                
                // 创建插值点（Y=0，后续在生成道路网格时设置地形高度）
                this.interpolatedPoints.push(new THREE.Vector3(x, 0, z));
            }
        }
        
        // 添加最后一个点（回到起点，确保闭环）
        // 注意：最后一个段的最后一个点就是第一个点，所以不需要额外添加
    }

    /**
     * 生成道路网格
     * 
     * 使用带状几何体（ribbon geometry）生成道路：
     * 1. 遍历每个插值点，计算切线方向
     * 2. 计算法线方向（切线在XZ平面的垂直方向）
     * 3. 创建左右边缘顶点（偏移 roadWidth/2）
     * 4. 设置顶点Y坐标为地形高度
     * 5. 在相邻段之间创建三角形
     */
    private buildRoadMesh(): void {
        // 插值点数量
        const pointCount = this.interpolatedPoints.length;
        
        // 每个横截面的顶点数 = 横向细分段数 + 1
        const verticesPerCrossSection = this.roadCrossSegments + 1;
        
        // 总顶点数 = 插值点数 × 每个横截面的顶点数
        const vertexCount = pointCount * verticesPerCrossSection;
        
        // 创建位置数组和法线数组
        const positions = new Float32Array(vertexCount * 3);
        const normals = new Float32Array(vertexCount * 3);
        
        // 创建索引数组
        const indices: number[] = [];
        
        // 遍历每个插值点，创建横截面顶点
        for (let i = 0; i < pointCount; i++) {
            // 获取当前点
            const current = this.interpolatedPoints[i];
            
            // 获取下一个点（使用模运算处理闭环）
            const next = this.interpolatedPoints[(i + 1) % pointCount];
            
            // 计算切线方向（当前点到下一个点的方向）
            const tangent = new THREE.Vector3(
                next.x - current.x,
                0,
                next.z - current.z
            ).normalize();
            
            // 计算法线方向（切线在XZ平面的垂直方向）
            const normal = new THREE.Vector3(
                -tangent.z,
                0,
                tangent.x
            );
            
            // 道路半宽
            const halfWidth = this.roadWidth / 2;
            
            // 遍历横截面上的每个顶点
            for (let j = 0; j < verticesPerCrossSection; j++) {
                // 计算横向偏移比例（-1 到 1）
                // j=0 时 offsetRatio=-1（左边缘），j=last 时 offsetRatio=1（右边缘）
                const offsetRatio = -1 + (2 * j) / this.roadCrossSegments;
                
                // 计算顶点在世界空间的位置
                const vertexX = current.x + normal.x * halfWidth * offsetRatio;
                const vertexZ = current.z + normal.z * halfWidth * offsetRatio;
                
                // 采样该位置的地形高度
                const terrainHeight = this.terrain.getHeightAt(vertexX, vertexZ);
                
                // 计算顶点在数组中的索引
                // 顶点索引 = 插值点索引 × 每横截面顶点数 + 横截面内索引
                const vertexIndex = i * verticesPerCrossSection + j;
                
                // 设置顶点位置
                // 注意：+0.05 的偏移量用于避免与地形网格产生 z-fighting（深度冲突）
                // 道路网格与地形网格在相同高度时，渲染器无法确定哪个面在前，
                // 导致道路闪烁或不可见。通过将道路略微抬高，确保道路始终显示在地形之上
                positions[vertexIndex * 3] = vertexX;
                positions[vertexIndex * 3 + 1] = terrainHeight + this.roadYOffset;
                positions[vertexIndex * 3 + 2] = vertexZ;
            }
        }
        
        // 创建三角形索引
        // 每个相邻横截面之间形成 (roadCrossSegments) 个四边形，每个四边形由2个三角形组成
        for (let i = 0; i < pointCount; i++) {
            // 当前横截面的起始顶点索引
            const currentStart = i * verticesPerCrossSection;
            
            // 下一个横截面的起始顶点索引（使用模运算处理闭环）
            const nextStart = ((i + 1) % pointCount) * verticesPerCrossSection;
            
            // 遍历每个横向细分段，创建四边形
            for (let j = 0; j < this.roadCrossSegments; j++) {
                // 当前横截面的两个顶点
                const a = currentStart + j;        // 当前横截面左侧顶点
                const b = currentStart + j + 1;    // 当前横截面右侧顶点
                
                // 下一个横截面的两个顶点
                const c = nextStart + j;           // 下一个横截面左侧顶点
                const d = nextStart + j + 1;       // 下一个横截面右侧顶点
                
                // 第一个三角形：当前左侧、当前右侧、下一个左侧
                // 注意：此顺序确保三角形面朝上（逆时针方向），
                // 避免背面剔除导致道路从上方不可见。
                // 交叉积分析：(b-a) × (c-a) = (0, +dx*width, 0) → 法线朝上（+Y）
                indices.push(a, b, c);
                
                // 第二个三角形：当前右侧、下一个右侧、下一个左侧
                // 同样确保面朝上（逆时针方向）
                indices.push(b, d, c);
            }
        }
        
        // 创建道路几何体
        this.roadGeometry = new THREE.BufferGeometry();
        
        // 设置位置属性
        this.roadGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        
        // 设置索引
        this.roadGeometry.setIndex(indices);
        
        // 计算法线（用于光照）
        this.roadGeometry.computeVertexNormals();
        
        // 创建道路材质 - 深灰色沥青
        this.roadMaterial = new THREE.MeshStandardMaterial({
            color: 0x555555,        // 深灰色沥青
            roughness: 0.8,         // 较高的粗糙度，减少反光
            metalness: 0.0,         // 无金属感
        });
        
        // 创建道路网格
        this.roadMesh = new THREE.Mesh(this.roadGeometry, this.roadMaterial);
        
        // 将道路添加到Group
        this.group.add(this.roadMesh);
    }

    /**
     * 生成边缘线
     * 
     * 在道路两侧创建白色细条作为边缘线
     * 使用与道路相同的插值点，但偏移到道路边缘外侧
     */
    private buildEdgeLines(): void {
        // 插值点数量
        const pointCount = this.interpolatedPoints.length;
        
        // 边缘线偏移量（道路半宽 + 边缘线间距 + 边缘线半宽）
        const edgeOffset = this.roadWidth / 2 + this.edgeLineGap + this.edgeLineWidth / 2;
        
        // 创建左右两条边缘线
        for (let side = 0; side < 2; side++) {
            // 侧方向：0 = 左侧，1 = 右侧
            const sideMultiplier = side === 0 ? 1 : -1;
            
            // 创建边缘线顶点数组
            const positions = new Float32Array(pointCount * 2 * 3);
            
            // 遍历每个插值点
            for (let i = 0; i < pointCount; i++) {
                // 获取当前点
                const current = this.interpolatedPoints[i];
                
                // 获取下一个点（使用模运算处理闭环）
                const next = this.interpolatedPoints[(i + 1) % pointCount];
                
                // 计算切线方向
                const tangent = new THREE.Vector3(
                    next.x - current.x,
                    0,
                    next.z - current.z
                ).normalize();
                
                // 计算法线方向
                const normal = new THREE.Vector3(
                    -tangent.z,
                    0,
                    tangent.x
                );
                
                // 计算边缘线中心位置
                const centerX = current.x + normal.x * edgeOffset * sideMultiplier;
                const centerZ = current.z + normal.z * edgeOffset * sideMultiplier;
                
                // 计算边缘线左右位置（沿法线方向）
                const lineHalfWidth = this.edgeLineWidth / 2;
                const lineLeftX = centerX + normal.x * lineHalfWidth;
                const lineLeftZ = centerZ + normal.z * lineHalfWidth;
                const lineRightX = centerX - normal.x * lineHalfWidth;
                const lineRightZ = centerZ - normal.z * lineHalfWidth;
                
                // 获取地形高度
                const lineLeftHeight = this.terrain.getHeightAt(lineLeftX, lineLeftZ);
                const lineRightHeight = this.terrain.getHeightAt(lineRightX, lineRightZ);
                
                // 设置左顶点位置
                positions[i * 2 * 3] = lineLeftX;
                positions[i * 2 * 3 + 1] = lineLeftHeight + this.roadYOffset; // 稍微抬高避免z-fighting
                positions[i * 2 * 3 + 2] = lineLeftZ;
                
                // 设置右顶点位置
                positions[(i * 2 + 1) * 3] = lineRightX;
                positions[(i * 2 + 1) * 3 + 1] = lineRightHeight + this.roadYOffset; // 稍微抬高避免z-fighting
                positions[(i * 2 + 1) * 3 + 2] = lineRightZ;
            }
            
            // 创建索引数组
            // 注意：不跳过任何段，包括最后一个段（它连接回第一个点形成闭环）
            // 由于插值点数组是闭环的（最后一个点与第一个点相邻），
            // 所有段都需要生成三角形
            const indices: number[] = [];
            for (let i = 0; i < pointCount; i++) {
                // 第一个三角形（面朝上）
                // 注意：此顺序确保三角形面朝上（逆时针方向），
                // 避免背面剔除导致边缘线从上方不可见
                indices.push(i * 2, (i + 1) * 2, i * 2 + 1);
                // 第二个三角形（面朝上）
                indices.push(i * 2 + 1, (i + 1) * 2, (i + 1) * 2 + 1);
            }
            
            // 创建边缘线几何体
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
            geometry.setIndex(indices);
            geometry.computeVertexNormals();
            
            // 创建边缘线材质 - 白色
            const material = new THREE.MeshStandardMaterial({
                color: 0xffffff,        // 白色
                roughness: 0.5,         // 中等粗糙度
                metalness: 0.0,         // 无金属感
            });
            
            // 创建边缘线网格
            const mesh = new THREE.Mesh(geometry, material);
            
            // 保存引用以便清理
            this.edgeLineGeometries.push(geometry);
            this.edgeLineMaterials.push(material);
            this.edgeLineMeshes.push(mesh);
            
            // 添加到Group
            this.group.add(mesh);
        }
    }

    /**
     * 生成终点线
     * 
     * 在起点位置创建黑白棋盘格终点线
     * 使用小方块交替排列，横跨整个道路宽度
     */
    private buildFinishLine(): void {
        // 获取起点位置（第一个插值点）
        const startPoint = this.interpolatedPoints[0];
        
        // 获取下一个点，计算切线方向
        const nextPoint = this.interpolatedPoints[1];
        const tangent = new THREE.Vector3(
            nextPoint.x - startPoint.x,
            0,
            nextPoint.z - startPoint.z
        ).normalize();
        
        // 计算法线方向（横跨道路的方向）
        const normal = new THREE.Vector3(
            -tangent.z,
            0,
            tangent.x
        );
        
        // 棋盘格参数
        const squareSize = 1.0;        // 每个方格的大小
        const squareCount = Math.floor(this.roadWidth / squareSize);  // 方格数量
        
        // 获取起点处的地形高度
        const startHeight = this.terrain.getHeightAt(startPoint.x, startPoint.z);
        
        // 创建黑白交替的方格
        for (let i = 0; i < squareCount; i++) {
            // 计算方格在道路横向上的位置
            const offset = -this.roadWidth / 2 + (i + 0.5) * squareSize;
            
            // 计算方格中心位置
            const centerX = startPoint.x + normal.x * offset;
            const centerZ = startPoint.z + normal.z * offset;
            
            // 获取方格中心的地形高度
            const height = this.terrain.getHeightAt(centerX, centerZ);
            
            // 创建方格几何体
            const geometry = new THREE.PlaneGeometry(squareSize * 0.95, squareSize * 0.95);
            
            // 旋转几何体使其水平放置
            geometry.rotateX(-Math.PI / 2);
            
            // 创建方格材质 - 黑白交替
            const isBlack = (i % 2 === 0);
            const material = new THREE.MeshStandardMaterial({
                color: isBlack ? 0x000000 : 0xffffff,
                roughness: 0.5,
                metalness: 0.0,
            });
            
            // 创建方格网格
            const mesh = new THREE.Mesh(geometry, material);
            
            // 设置方格位置（稍微抬高避免z-fighting）
            mesh.position.set(centerX, height + 0.1, centerZ);
            
            // 旋转方格使其对齐赛道方向
            // 计算旋转角度：使方格的法线方向与赛道切线方向一致
            const angle = Math.atan2(tangent.x, tangent.z);
            mesh.rotation.y = angle;
            
            // 保存引用以便清理
            this.finishLineGeometries.push(geometry);
            this.finishLineMaterials.push(material);
            
            // 添加到终点线组
            this.finishLineGroup.add(mesh);
        }
    }

    /**
     * 生成路点标记
     * 
     * 在每个控制路点位置创建可见的标记：
     * - 一个黄色小球（SphereGeometry）悬浮在路点上方，便于观察赛道走向
     * - 一根细长的白色柱子（CylinderGeometry）从地面连接到小球，增强可见性
     * 
     * 标记的Y坐标基于地形高度，确保标记贴合地形起伏
     */
    private buildWaypointMarkers(): void {
        // 遍历所有控制路点
        for (const waypoint of this.waypoints) {
            // 获取路点位置的地形高度
            const terrainHeight = this.terrain.getHeightAt(waypoint.x, waypoint.z);
            
            // ===== 创建黄色小球标记 =====
            // 使用 SphereGeometry 创建半径为 0.8 的小球
            const sphereGeometry = new THREE.SphereGeometry(0.8, 16, 16);
            
            // 使用明亮的黄色（0xFFD700）并添加自发光属性，确保在任何光照下都清晰可见
            const sphereMaterial = new THREE.MeshStandardMaterial({
                color: 0xFFD700,        // 明亮的金黄色
                emissive: 0xFFA500,     // 橙色自发光，增强可见性
                emissiveIntensity: 0.3, // 适中的自发光强度
                roughness: 0.4,         // 适中的粗糙度
                metalness: 0.1,         // 轻微金属感
            });
            
            // 创建小球网格
            const sphereMesh = new THREE.Mesh(sphereGeometry, sphereMaterial);
            
            // 将小球放置在路点上方 1.5 单位处（基于地形高度）
            // 这样小球悬浮在空中，从远处也能清晰看到
            sphereMesh.position.set(
                waypoint.x,
                terrainHeight + 1.5,
                waypoint.z
            );
            
            // 保存小球几何体和材质引用以便清理
            this.waypointMarkerGeometries.push(sphereGeometry);
            this.waypointMarkerMaterials.push(sphereMaterial);
            
            // 将小球添加到Group
            this.group.add(sphereMesh);
            
            // 保存小球网格引用以便清理
            this.waypointMarkers.push(sphereMesh);
            
            // ===== 创建连接柱子 =====
            // 使用 CylinderGeometry 创建细长的柱子
            // 参数：顶部半径、底部半径、高度、分段数
            // 柱子高度 = 小球高度 - 地形高度 = 1.5 单位
            const poleHeight = 1.5;
            const poleGeometry = new THREE.CylinderGeometry(0.1, 0.1, poleHeight, 8);
            
            // 使用白色材质，与黄色小球形成对比
            const poleMaterial = new THREE.MeshStandardMaterial({
                color: 0xffffff,        // 白色
                roughness: 0.5,         // 中等粗糙度
                metalness: 0.0,         // 无金属感
            });
            
            // 创建柱子网格
            const poleMesh = new THREE.Mesh(poleGeometry, poleMaterial);
            
            // 将柱子放置在路点位置，从地面延伸到小球底部
            // 柱子的中心点位于地形高度 + 柱子高度的一半
            poleMesh.position.set(
                waypoint.x,
                terrainHeight + poleHeight / 2,
                waypoint.z
            );
            
            // 保存柱子几何体和材质引用以便清理
            this.waypointMarkerGeometries.push(poleGeometry);
            this.waypointMarkerMaterials.push(poleMaterial);
            
            // 将柱子添加到Group
            this.group.add(poleMesh);
            
            // 保存柱子网格引用以便清理
            this.waypointMarkers.push(poleMesh);
        }
    }

    /**
     * 生成草地表面网格
     * 
     * 覆盖赛道周围的离路区域（从道路边缘向外延伸 grassBandWidth 单位）
     * 使用亮绿色，与地形的基础绿色形成对比
     * 
     * 实现方式：
     * 1. 遍历每个插值点，计算道路边缘位置
     * 2. 从道路边缘向外延伸 grassBandWidth 单位，创建草地带的顶点
     * 3. 每个顶点采样地形高度，确保贴合地形起伏
     * 4. 使用带状几何体生成草地表面
     * 
     * 草地表面网格的Y轴偏移量为 0.02，略高于地形但低于道路（0.05），
     * 避免 z-fighting 问题
     */
        private buildGrassMesh(): void {
        // 插值点数量
        const pointCount = this.interpolatedPoints.length;
        
        // 每个横截面的顶点数 = 8
        // 草地带宽度为 8 单位，8 个顶点意味着每个顶点间距约 1 单位，
        // 确保草地带在起伏地形上也能紧密贴合，不会沉入地面
        const verticesPerCrossSection = 8;
        
        // 总顶点数 = 插值点数 × 每个横截面的顶点数 × 2（左右两侧）
        const vertexCount = pointCount * verticesPerCrossSection * 2;
        
        // 创建位置数组
        const positions = new Float32Array(vertexCount * 3);
        
        // 创建索引数组
        const indices: number[] = [];
        
        // 道路半宽
        const halfWidth = this.roadWidth / 2;
        
        // 遍历每个插值点，创建横截面顶点
        for (let i = 0; i < pointCount; i++) {
            // 获取当前点
            const current = this.interpolatedPoints[i];
            
            // 获取下一个点（使用模运算处理闭环）
            const next = this.interpolatedPoints[(i + 1) % pointCount];
            
            // 计算切线方向（当前点到下一个点的方向）
            const tangent = new THREE.Vector3(
                next.x - current.x,
                0,
                next.z - current.z
            ).normalize();
            
            // 计算法线方向（切线在XZ平面的垂直方向）
            const normal = new THREE.Vector3(
                -tangent.z,
                0,
                tangent.x
            );
            
            // 遍历横截面上的每个顶点（8个：从内侧到外侧均匀分布）
            for (let j = 0; j < verticesPerCrossSection; j++) {
                // 计算偏移量：从道路边缘（halfWidth）到草地带外缘（halfWidth + grassBandWidth）
                // j=0 时 offset = halfWidth（内侧边缘）
                // j=7 时 offset = halfWidth + grassBandWidth（外侧边缘）
                const offset = halfWidth + (j / (verticesPerCrossSection - 1)) * this.grassBandWidth;
                
                // 计算顶点在世界空间的位置（左侧）
                const vertexXLeft = current.x + normal.x * offset;
                const vertexZLeft = current.z + normal.z * offset;
                
                // 计算顶点在世界空间的位置（右侧）
                const vertexXRight = current.x - normal.x * offset;
                const vertexZRight = current.z - normal.z * offset;
                
                // 采样地形高度
                const terrainHeightLeft = this.terrain.getHeightAt(vertexXLeft, vertexZLeft);
                const terrainHeightRight = this.terrain.getHeightAt(vertexXRight, vertexZRight);
                
                // 计算顶点在数组中的索引
                // 左侧顶点索引（数组前半部分）
                const vertexIndexLeft = i * verticesPerCrossSection + j;
                // 右侧顶点索引（数组后半部分）
                const vertexIndexRight = pointCount * verticesPerCrossSection + i * verticesPerCrossSection + j;
                
                // 设置左侧顶点位置
                positions[vertexIndexLeft * 3] = vertexXLeft;
                positions[vertexIndexLeft * 3 + 1] = terrainHeightLeft + this.grassYOffset;
                positions[vertexIndexLeft * 3 + 2] = vertexZLeft;
                
                // 设置右侧顶点位置
                positions[vertexIndexRight * 3] = vertexXRight;
                positions[vertexIndexRight * 3 + 1] = terrainHeightRight + this.grassYOffset;
                positions[vertexIndexRight * 3 + 2] = vertexZRight;
            }
        }
        
        // 创建三角形索引
        // 左侧草地带：相邻横截面之间形成四边形
        for (let i = 0; i < pointCount; i++) {
            // 当前横截面的起始顶点索引（左侧）
            const currentStart = i * verticesPerCrossSection;
            
            // 下一个横截面的起始顶点索引（左侧，使用模运算处理闭环）
            const nextStart = ((i + 1) % pointCount) * verticesPerCrossSection;
            
            // 遍历每个横向细分段，创建四边形
            for (let j = 0; j < verticesPerCrossSection - 1; j++) {
                // 当前横截面的两个顶点
                const a = currentStart + j;        // 当前内侧
                const b = currentStart + j + 1;    // 当前外侧
                
                // 下一个横截面的两个顶点
                const c = nextStart + j;           // 下一个内侧
                const d = nextStart + j + 1;       // 下一个外侧
                
                // 第一个三角形（面朝上）
                indices.push(a, b, c);
                // 第二个三角形（面朝上）
                indices.push(b, d, c);
            }
            
            // 右侧草地带的顶点索引（在数组的后半部分）
            const currentStartRight = pointCount * verticesPerCrossSection + i * verticesPerCrossSection;
            const nextStartRight = pointCount * verticesPerCrossSection + ((i + 1) % pointCount) * verticesPerCrossSection;
            
            // 遍历每个横向细分段，创建四边形
            for (let j = 0; j < verticesPerCrossSection - 1; j++) {
                // 当前横截面的两个顶点
                const aR = currentStartRight + j;        // 当前内侧（靠近道路）
                const bR = currentStartRight + j + 1;    // 当前外侧（远离道路）
                
                // 下一个横截面的两个顶点
                const cR = nextStartRight + j;           // 下一个内侧
                const dR = nextStartRight + j + 1;       // 下一个外侧
                
                // 第一个三角形（面朝上）- 注意顶点顺序反转
                indices.push(aR, cR, bR);
                // 第二个三角形（面朝上）- 注意顶点顺序反转
                indices.push(bR, cR, dR);
            }
        }
        
        // 创建草地表面几何体
        this.grassGeometry = new THREE.BufferGeometry();
        
        // 设置位置属性
        this.grassGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        
        // 设置索引
        this.grassGeometry.setIndex(indices);
        
        // 计算法线（用于光照）
        this.grassGeometry.computeVertexNormals();
        
        // 创建草地表面材质 - 亮绿色
        this.grassMaterial = new THREE.MeshStandardMaterial({
            color: 0x66BB33,        // 亮绿色，与地形的基础绿色形成对比
            roughness: 0.9,         // 较高的粗糙度，减少反光
            metalness: 0.0,         // 无金属感
        });
        
        // 创建草地表面网格
        this.grassMesh = new THREE.Mesh(this.grassGeometry, this.grassMaterial);
        
        // 将草地表面添加到Group
        this.group.add(this.grassMesh);
    }

    /**
     * 生成沙地表面网格
     * 
     * 为每个沙地区域创建圆形网格，使用沙黄色
     * 每个顶点采样地形高度，确保贴合地形起伏
     * 
     * 实现方式：
     * 1. 遍历每个沙地区域
     * 2. 使用 CircleGeometry 创建圆形网格
     * 3. 将圆形网格的顶点位置采样地形高度
     * 4. 设置沙黄色材质
     */
        private buildSandMeshes(): void {
        // 遍历每个沙地区域
        for (const region of this.sandRegions) {
            // 自定义高分辨率圆形网格参数
            const radialRings = 6;        // 径向环数
            const angularSegments = 24;   // 角度分段数
            
            // 总顶点数 = 中心顶点 + 环数 × 每环顶点数
            const vertexCount = 1 + radialRings * angularSegments;
            
            // 创建位置数组
            const positions = new Float32Array(vertexCount * 3);
            
            // 创建索引数组
            const indices: number[] = [];
            
            // ===== 中心顶点 =====
            // 采样中心位置的地形高度
            const centerHeight = this.terrain.getHeightAt(region.position.x, region.position.z);
            positions[0] = 0;
            positions[1] = centerHeight + this.sandYOffset;
            positions[2] = 0;
            
            // ===== 环形顶点 =====
            // 从内到外创建多个径向环，每个环上有 angularSegments 个顶点
            for (let ring = 1; ring <= radialRings; ring++) {
                // 当前环的半径（从内到外均匀分布）
                const ringRadius = (ring / radialRings) * region.radius;
                
                // 遍历当前环上的每个角度分段
                for (let seg = 0; seg < angularSegments; seg++) {
                    // 计算当前顶点的角度
                    const angle = (seg / angularSegments) * Math.PI * 2;
                    
                    // 计算顶点在局部坐标系中的位置
                    const x = Math.cos(angle) * ringRadius;
                    const z = Math.sin(angle) * ringRadius;
                    
                    // 计算世界坐标（加上沙地区域的中心位置偏移）
                    const worldX = region.position.x + x;
                    const worldZ = region.position.z + z;
                    
                    // 采样地形高度
                    const terrainHeight = this.terrain.getHeightAt(worldX, worldZ);
                    
                    // 计算顶点在数组中的索引
                    const vertexIndex = 1 + (ring - 1) * angularSegments + seg;
                    
                    // 设置顶点位置
                    positions[vertexIndex * 3] = x;
                    positions[vertexIndex * 3 + 1] = terrainHeight + this.sandYOffset;
                    positions[vertexIndex * 3 + 2] = z;
                }
            }
            
                        // ===== 创建三角形索引 =====
            // 中心三角形：连接中心顶点与第一环的相邻顶点
            // 注意：顶点顺序必须为逆时针（从上方 +Y 方向观察），
            // 确保三角形面朝上，法线指向 +Y 方向，
            // 否则背面剔除会导致沙地表面从上方不可见
            for (let seg = 0; seg < angularSegments; seg++) {
                const nextSeg = (seg + 1) % angularSegments;
                indices.push(0, 1 + nextSeg, 1 + seg);
            }
            
            // 环形三角形：连接相邻环之间的顶点
            for (let ring = 1; ring < radialRings; ring++) {
                for (let seg = 0; seg < angularSegments; seg++) {
                    const nextSeg = (seg + 1) % angularSegments;
                    
                    // 内环的两个顶点
                    const innerA = 1 + (ring - 1) * angularSegments + seg;
                    const innerB = 1 + (ring - 1) * angularSegments + nextSeg;
                    
                    // 外环的两个顶点
                    const outerA = 1 + ring * angularSegments + seg;
                    const outerB = 1 + ring * angularSegments + nextSeg;
                    
                                        // 第一个三角形（面朝上）
                    // 注意：顶点顺序必须为逆时针（从上方 +Y 方向观察），
                    // 确保三角形面朝上，法线指向 +Y 方向，
                    // 否则背面剔除会导致沙地表面从上方不可见
                    indices.push(innerA, innerB, outerA);
                    // 第二个三角形（面朝上）
                    // 同样使用逆时针顶点顺序，确保面朝上
                    indices.push(innerB, outerB, outerA);
                }
            }
            
            // 创建沙地表面几何体
            const geometry = new THREE.BufferGeometry();
            
            // 设置位置属性
            geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
            
            // 设置索引
            geometry.setIndex(indices);
            
            // 计算法线（用于光照）
            geometry.computeVertexNormals();
            
            // 创建沙地表面材质 - 沙黄色
            const material = new THREE.MeshStandardMaterial({
                color: 0xE8C56A,        // 沙黄色
                roughness: 0.9,         // 较高的粗糙度，模拟沙子的质感
                metalness: 0.0,         // 无金属感
            });
            
            // 创建沙地表面网格
            const mesh = new THREE.Mesh(geometry, material);
            
            // 设置网格位置（中心位置）
            mesh.position.set(region.position.x, 0, region.position.z);
            
            // 保存引用以便清理
            this.sandGeometries.push(geometry);
            this.sandMaterials.push(material);
            this.sandMeshes.push(mesh);
            
            // 将沙地表面添加到Group
            this.group.add(mesh);
        }
    }

            /**
     * 生成加速区域全覆盖发光垫（矩形）
     * 
     * 在加速区域位置创建半透明发光矩形垫，
     * 覆盖整个加速区域范围，让玩家清晰看到加速区域的范围。
     * 
     * 实现方式：
     * 1. 遍历每个加速区域
     * 2. 使用矩形网格细分（长度12段 × 宽度4段）
     * 3. 每个顶点采样地形高度，确保贴合起伏的路面
     * 4. 应用 rotationY 旋转对齐赛道方向
     * 5. 使用半透明发光材质（金黄色 + 橙色自发光）
     * 6. 使用逆时针顶点顺序，确保面朝上
     * 
     * 注意：发光垫覆盖整个加速区域，
     * 而雪佛龙箭头指示器（buildBoostZoneIndicators）
     * 叠加在发光垫之上，用于指示加速方向。
     */
    private buildBoostZonePads(): void {
        // 遍历每个加速区域
        for (const zone of this.boostZones) {
            // ===== 矩形网格细分参数 =====
            // 沿长度方向细分 12 段，沿宽度方向细分 4 段
            // 足够的细分密度确保发光垫在起伏路面上紧密贴合，不会沉入地面
            const lengthSegments = 12;   // 沿长度方向的细分段数
            const widthSegments = 4;     // 沿宽度方向的细分段数
            
            // 总顶点数 = (长度细分段数+1) × (宽度细分段数+1)
            const vertexCount = (lengthSegments + 1) * (widthSegments + 1);
            
            // 创建位置数组
            const positions = new Float32Array(vertexCount * 3);
            
            // 创建索引数组
            const indices: number[] = [];
            
            // ===== 旋转矩阵的三角函数值 =====
            // 用于将局部坐标旋转到世界坐标方向
            const cosR = Math.cos(zone.rotationY);
            const sinR = Math.sin(zone.rotationY);
            
            // ===== 生成顶点 =====
            // 遍历沿长度方向的细分点
            for (let i = 0; i <= lengthSegments; i++) {
                // 沿长度方向的插值参数（-0.5 到 0.5）
                const t = i / lengthSegments - 0.5;
                
                // 遍历沿宽度方向的细分点
                for (let j = 0; j <= widthSegments; j++) {
                    // 沿宽度方向的插值参数（-0.5 到 0.5）
                    const w = j / widthSegments - 0.5;
                    
                    // 计算局部坐标（相对于加速区域中心）
                    const localX = t * zone.length;
                    const localZ = w * zone.width;
                    
                    // 应用旋转（绕Y轴旋转 rotationY 弧度）
                    const rotatedX = localX * cosR + localZ * sinR;
                    const rotatedZ = -localX * sinR + localZ * cosR;
                    
                    // 计算世界坐标（加上加速区域中心位置偏移）
                    const worldX = zone.position.x + rotatedX;
                    const worldZ = zone.position.z + rotatedZ;
                    
                    // 采样地形高度
                    const terrainHeight = this.terrain.getHeightAt(worldX, worldZ);
                    
                    // 计算顶点在数组中的索引
                    const vertexIndex = i * (widthSegments + 1) + j;
                    
                    // 设置顶点位置（局部坐标，Y = 地形高度 + 偏移量）
                    positions[vertexIndex * 3] = localX;
                    positions[vertexIndex * 3 + 1] = terrainHeight + this.boostZoneYOffset;
                    positions[vertexIndex * 3 + 2] = localZ;
                }
            }
            
            // ===== 创建三角形索引 =====
            // 遍历每个网格单元，创建两个三角形
            for (let i = 0; i < lengthSegments; i++) {
                for (let j = 0; j < widthSegments; j++) {
                    // 当前网格单元的四个顶点
                    const a = i * (widthSegments + 1) + j;            // 左上
                    const b = (i + 1) * (widthSegments + 1) + j;      // 左下
                    const c = (i + 1) * (widthSegments + 1) + j + 1;  // 右下
                    const d = i * (widthSegments + 1) + j + 1;        // 右上
                    
                    // 第一个三角形（面朝上）
                    // 顶点顺序：a → d → b（逆时针方向，从上方 +Y 方向观察），
                    // 确保三角形面朝上，法线指向 +Y 方向
                    indices.push(a, d, b);
                    
                    // 第二个三角形（面朝上）
                    // 顶点顺序：b → d → c（逆时针方向，从上方 +Y 方向观察）
                    indices.push(b, d, c);
                }
            }
            
            // ===== 创建发光垫几何体 =====
            const geometry = new THREE.BufferGeometry();
            
            // 设置位置属性
            geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
            
            // 设置索引
            geometry.setIndex(indices);
            
            // 计算法线（用于光照）
            geometry.computeVertexNormals();
            
            // ===== 创建发光垫材质 =====
            // 半透明发光材质：金黄色 + 橙色自发光
            // 透明度 0.35，让玩家能看到发光垫下方的路面
            const material = new THREE.MeshStandardMaterial({
                color: 0xFFD700,        // 金黄色
                emissive: 0xFF6600,     // 橙色自发光
                emissiveIntensity: 0.4, // 较高的自发光强度，产生发光效果
                transparent: true,      // 启用透明度
                opacity: 0.35,          // 半透明效果
                roughness: 0.3,         // 较低的粗糙度，增加光泽感
                metalness: 0.1,         // 轻微金属感
            });
            
            // ===== 创建发光垫网格 =====
            const mesh = new THREE.Mesh(geometry, material);
            
            // 设置网格位置为加速区域中心
            // 注意：几何体使用局部坐标（顶点相对于加速区域中心），
            // 因此需要通过网格位置将局部坐标偏移到正确的世界坐标位置。
            // 这与沙地表面网格（buildSandMeshes）的处理方式相同：
            // 几何体顶点使用局部坐标，网格位置负责世界坐标偏移。
            // Y 轴保持 0，因为几何体顶点已经包含了地形高度（terrainHeight + boostZoneYOffset）。
            mesh.position.set(zone.position.x, 0, zone.position.z);
            
            // 保存引用以便清理
            this.boostZoneGeometries.push(geometry);
            this.boostZoneMaterials.push(material);
            this.boostZoneMeshes.push(mesh);
            
            // 将发光垫添加到Group
            this.group.add(mesh);
        }
    }

        /**
     * 生成加速区域全覆盖条纹指示器
     * 
     * 在加速区域位置创建多个雪佛龙条纹，
     * 覆盖整个矩形加速区域，让玩家清晰看到加速区域的范围和方向。
     * 
     * 实现方式：
     * 1. 遍历每个加速区域
     * 2. 沿长度方向均匀分布多个雪佛龙条纹
     * 3. 每个条纹横跨整个宽度方向
     * 4. 每个条纹使用细分网格，每个顶点采样地形高度
     * 5. 条纹指向赛道行驶方向（使用赛道切线方向计算旋转角度）
     * 6. 使用亮黄色/橙色发光材质
     */
    private buildBoostZoneIndicators(): void {
        // 遍历每个加速区域
        for (const zone of this.boostZones) {
            // ===== 条纹参数 =====
            // 沿长度方向创建多个雪佛龙条纹，覆盖整个加速区域
            const stripeCount = 4;          // 条纹数量
            const stripeLength = 1.5;       // 每个条纹的长度（沿赛道方向）
            
            // ===== 计算加速区域位置的赛道切线方向 =====
            // 找到距离加速区域中心最近的插值点，
            // 然后计算该点的切线方向（指向行驶方向），
            // 使箭头能够对齐赛道方向，而不是固定指向 +Z 方向
            const nearestPointIndex = this.findNearestInterpolatedPointIndex(
                zone.position.x, zone.position.z
            );
            
            // 获取最近的插值点和下一个插值点（使用模运算处理闭环）
            const currentPoint = this.interpolatedPoints[nearestPointIndex];
            const nextPoint = this.interpolatedPoints[(nearestPointIndex + 1) % this.interpolatedPoints.length];
            
            // 计算切线方向（当前点到下一个点的方向，归一化）
            const tangent = new THREE.Vector3(
                nextPoint.x - currentPoint.x,
                0,
                nextPoint.z - currentPoint.z
            ).normalize();
            
            // 计算箭头网格的旋转角度
            // 雪佛龙箭头默认指向 +Z 方向，
            // 使用 atan2 计算从 +Z 方向到切线方向的旋转角度
            const arrowRotationY = Math.atan2(tangent.x, tangent.z);
            
            // ===== 计算条纹间距 =====
            // 沿长度方向均匀分布条纹
            const stripeSpacing = zone.length / stripeCount;
            
            // ===== 创建多个条纹 =====
            for (let s = 0; s < stripeCount; s++) {
                // 计算条纹沿长度方向的位置偏移
                // 从 -length/2 + stripeSpacing/2 到 length/2 - stripeSpacing/2
                const offset = -zone.length / 2 + stripeSpacing / 2 + s * stripeSpacing;
                
                // 计算条纹中心沿长度方向的世界坐标偏移
                // 长度方向向量 = (cos(rotationY), 0, -sin(rotationY))
                const offsetX = Math.cos(zone.rotationY) * offset;
                const offsetZ = -Math.sin(zone.rotationY) * offset;
                
                // 计算条纹中心的世界坐标位置
                const stripeWorldX = zone.position.x + offsetX;
                const stripeWorldZ = zone.position.z + offsetZ;
                
                // 创建雪佛龙条纹几何体
                // 传入宽度（横跨赛道方向）和长度（沿赛道方向），
                // 几何体内部会为每个顶点采样地形高度，
                // 确保条纹紧密贴合起伏的路面，不会沉入地面
                const stripeGeometry = this.createChevronGeometry(
                    zone.width,       // 条纹宽度 = 加速区域宽度
                    stripeLength,     // 条纹长度
                    stripeWorldX,
                    stripeWorldZ,
                    arrowRotationY    // 使用赛道切线方向计算旋转角度
                );
                
                // 创建条纹材质 - 亮黄色/橙色，带自发光效果
                const material = new THREE.MeshStandardMaterial({
                    color: 0xFFD700,        // 金黄色
                    emissive: 0xFF6600,     // 橙色自发光
                    emissiveIntensity: 0.5, // 较高的自发光强度，产生发光效果
                    roughness: 0.3,         // 较低的粗糙度，增加光泽感
                    metalness: 0.1,         // 轻微金属感
                });
                
                // 创建条纹网格
                const mesh = new THREE.Mesh(stripeGeometry, material);
                
                // 设置网格位置为原点
                // 几何体已经包含了绝对世界坐标（含地形高度），
                // 因此网格本身不需要再设置位置，
                // 否则会导致双重偏移
                mesh.position.set(0, 0, 0);
                
                // 保存引用以便清理
                this.boostZoneGeometries.push(stripeGeometry);
                this.boostZoneMaterials.push(material);
                this.boostZoneMeshes.push(mesh);
                
                // 将条纹添加到Group
                this.group.add(mesh);
            }
        }
    }

        /**
     * 查找距离指定位置最近的插值点索引
     * 
     * 遍历所有插值点，找到距离给定位置最近的插值点的索引。
     * 用于计算加速区域位置的赛道切线方向。
     * 
     * @param x - 世界坐标X轴位置
     * @param z - 世界坐标Z轴位置
     * @returns {number} 最近的插值点索引
     */
    private findNearestInterpolatedPointIndex(x: number, z: number): number {
        // 初始化最小距离和最近索引
        let minDistance = Infinity;
        let nearestIndex = 0;
        
        // 遍历所有插值点
        for (let i = 0; i < this.interpolatedPoints.length; i++) {
            // 获取当前插值点
            const point = this.interpolatedPoints[i];
            
            // 计算到指定位置的距离
            const dx = x - point.x;
            const dz = z - point.z;
            const distance = Math.sqrt(dx * dx + dz * dz);
            
            // 如果距离更小，更新最近索引
            if (distance < minDistance) {
                minDistance = distance;
                nearestIndex = i;
            }
        }
        
        // 返回最近的插值点索引
        return nearestIndex;
    }

            /**
     * 创建雪佛龙箭头几何体（多段式、贴合地形）
     * 
     * 使用细分的网格构建雪佛龙（V形）箭头形状，
     * 每个顶点都采样地形高度，确保箭头紧密贴合起伏的路面。
     * 
     * 实现方式：
     * 1. 将箭头分为左右两个臂，每个臂使用网格细分
     * 2. 沿臂长方向细分 8 段，横跨宽度方向细分 3 段
     * 3. 每个顶点计算局部坐标 → 应用旋转 → 加上中心偏移 → 采样地形高度
     * 4. 使用逆时针顶点顺序构建三角形，确保面朝上
     * 
     * @param width - 箭头的宽度（横跨赛道方向）
     * @param length - 箭头的长度（沿赛道方向）
     * @param centerX - 箭头中心的世界坐标X轴位置
     * @param centerZ - 箭头中心的世界坐标Z轴位置
     * @param rotationY - 箭头绕Y轴的旋转角度（弧度），用于对齐赛道方向
     * @returns {THREE.BufferGeometry} 雪佛龙箭头几何体
     */
    private createChevronGeometry(
        width: number,
        length: number,
        centerX: number,
        centerZ: number,
        rotationY: number
    ): THREE.BufferGeometry {
        // ===== 细分参数 =====
        // 沿箭头臂长的细分段数：8 段
        // 横跨箭头宽度的细分段数：3 段
        // 足够的细分密度确保箭头在起伏路面上紧密贴合，不会沉入地面
        const armSegments = 8;        // 沿臂长方向的细分段数
        const widthSegments = 3;      // 横跨宽度方向的细分段数
        const armWidth = width * 0.3; // 箭头臂的宽度
        
        // 每个臂的顶点数 = (细分段数+1) × (宽度细分段数+1)
        const verticesPerArm = (armSegments + 1) * (widthSegments + 1);
        
        // 总顶点数 = 两个臂的顶点数之和
        const totalVertices = verticesPerArm * 2;
        
        // 创建位置数组
        const positions = new Float32Array(totalVertices * 3);
        
        // ===== 箭头臂的方向向量 =====
        // 左臂：从中心指向左后方（-X, -Z 方向）
        const dirL = new THREE.Vector3(-1, 0, -1).normalize();
        // 右臂：从中心指向右后方（+X, -Z 方向）
        const dirR = new THREE.Vector3(1, 0, -1).normalize();
        
        // 箭头臂的垂直方向（横跨宽度方向）
        // 左臂的垂直方向：指向右后方（远离V形中心）
        const perpL = new THREE.Vector3(1, 0, -1).normalize();
        // 右臂的垂直方向：指向左后方（远离V形中心）
        const perpR = new THREE.Vector3(-1, 0, -1).normalize();
        
        // ===== 旋转矩阵的三角函数值 =====
        // 用于将局部坐标旋转到世界坐标方向
        const cosR = Math.cos(rotationY);
        const sinR = Math.sin(rotationY);
        
        // ===== 遍历两个臂，生成顶点 =====
        for (let arm = 0; arm < 2; arm++) {
            // 当前臂的起始顶点索引
            const armStart = arm * verticesPerArm;
            
            // 当前臂的方向向量和垂直向量
            const dir = arm === 0 ? dirL : dirR;
            const perp = arm === 0 ? perpL : perpR;
            
            // 遍历沿臂长的细分点
            for (let i = 0; i <= armSegments; i++) {
                // 沿臂长的插值参数（0 到 1）
                const t = i / armSegments;
                
                // 遍历横跨宽度的细分点
                for (let j = 0; j <= widthSegments; j++) {
                    // 横跨宽度的插值参数（-0.5 到 0.5）
                    const w = j / widthSegments - 0.5;
                    
                                        // 计算局部坐标（在箭头自身的坐标系中）
                    // 使用 length 参数控制沿臂长方向的长度
                    const localX = t * length * dir.x + w * armWidth * perp.x;
                    const localZ = t * length * dir.z + w * armWidth * perp.z;
                    
                    // 应用旋转（绕Y轴旋转 rotationY 弧度）
                    const rotatedX = localX * cosR + localZ * sinR;
                    const rotatedZ = -localX * sinR + localZ * cosR;
                    
                    // 计算世界坐标（加上中心偏移）
                    const worldX = centerX + rotatedX;
                    const worldZ = centerZ + rotatedZ;
                    
                    // 采样地形高度，确保箭头贴合起伏的路面
                    const terrainHeight = this.terrain.getHeightAt(worldX, worldZ);
                    
                    // 计算顶点在数组中的索引
                    const vertexIndex = armStart + i * (widthSegments + 1) + j;
                    
                    // 设置顶点位置（世界坐标，Y = 地形高度 + 偏移量）
                    positions[vertexIndex * 3] = worldX;
                    positions[vertexIndex * 3 + 1] = terrainHeight + this.boostZoneYOffset;
                    positions[vertexIndex * 3 + 2] = worldZ;
                }
            }
        }
        
        // ===== 创建三角形索引 =====
        const indices: number[] = [];
        
        // 遍历两个臂，生成三角形
        for (let arm = 0; arm < 2; arm++) {
            // 当前臂的起始顶点索引
            const armStart = arm * verticesPerArm;
            
            // 遍历沿臂长的细分段
            for (let i = 0; i < armSegments; i++) {
                // 遍历横跨宽度的细分段
                for (let j = 0; j < widthSegments; j++) {
                    // 当前网格单元的四个顶点
                    const a = armStart + i * (widthSegments + 1) + j;        // 左上（靠近中心）
                    const b = armStart + (i + 1) * (widthSegments + 1) + j;  // 左下（远离中心）
                    const c = armStart + (i + 1) * (widthSegments + 1) + j + 1; // 右下（远离中心）
                    const d = armStart + i * (widthSegments + 1) + j + 1;    // 右上（靠近中心）
                    
                    // 第一个三角形（面朝上）
                    // 顶点顺序：a → d → b（逆时针方向，从上方 +Y 方向观察），
                    // 确保三角形面朝上，法线指向 +Y 方向，
                    // 否则背面剔除会导致箭头从上方不可见
                    indices.push(a, d, b);
                    
                    // 第二个三角形（面朝上）
                    // 顶点顺序：b → d → c（逆时针方向，从上方 +Y 方向观察）
                    indices.push(b, d, c);
                }
            }
        }
        
        // ===== 创建几何体 =====
        const geometry = new THREE.BufferGeometry();
        
        // 设置位置属性
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        
        // 设置索引
        geometry.setIndex(indices);
        
        // 计算法线（用于光照）
        geometry.computeVertexNormals();
        
        return geometry;
    }

    /**
     * 获取指定位置的地形高度
     * 
     * 委托给 Terrain 实例
     * 
     * @param x - 世界坐标X轴位置
     * @param z - 世界坐标Z轴位置
     * @returns {number} 该位置的地形高度（Y轴值）
     */
    public getHeightAt(x: number, z: number): number {
        return this.terrain.getHeightAt(x, z);
    }

    /**
     * 获取指定位置的地形法线方向
     * 
     * 将地形实例的 getNormalAt 方法暴露给外部（如卡丁车），
     * 使卡丁车能根据地形法线调整自身倾斜角度，贴合地面坡度。
     * 
     * @param x - 世界坐标X轴位置
     * @param z - 世界坐标Z轴位置
     * @returns {THREE.Vector3} 归一化的地形法线方向（Y轴朝上）
     */
    public getNormalAt(x: number, z: number): THREE.Vector3 {
        return this.terrain.getNormalAt(x, z);
    }

    /**
     * 获取指定位置的表面类型信息
     * 
     * 表面类型判断逻辑（优先级从高到低）：
     * 1. 沙地区域：如果位置在任意沙地区域内，返回沙地
     * 2. 加速区域：如果位置在加速区域内且在道路上，返回沥青并附带加速区域信息
     * 3. 沥青：如果位置在道路宽度范围内（距中心线距离 <= roadWidth/2），返回沥青
     * 4. 草地：如果位置在草地带范围内（距道路边缘距离 <= grassBandWidth），返回草地
     * 5. 默认：返回草地（远离赛道的区域）
     * 
     * @param x - 世界坐标X轴位置
     * @param z - 世界坐标Z轴位置
     * @returns {SurfaceInfo} 表面类型信息
     */
    public getSurfaceAt(x: number, z: number): SurfaceInfo {
        // ===== 第一步：检查沙地区域 =====
        // 沙地区域优先级最高，覆盖其他所有表面类型
        for (const region of this.sandRegions) {
            // 计算位置到沙地区域中心的距离
            const dx = x - region.position.x;
            const dz = z - region.position.z;
            const distance = Math.sqrt(dx * dx + dz * dz);
            
            // 如果位置在沙地区域内，返回沙地
            if (distance <= region.radius) {
                return {
                    type: SurfaceType.Sand,
                    speedMultiplier: 0.5,  // 沙地减速 50%
                };
            }
        }
        
        // ===== 第二步：获取赛道位置信息 =====
        // 获取位置到赛道中心线的最近距离和横向距离
        const trackPosition = this.getTrackPosition(x, z);
        
        // 道路半宽
        const halfWidth = this.roadWidth / 2;
        
        // ===== 第三步：检查是否在道路上 =====
        // 如果横向距离在道路宽度范围内，说明在道路上
        if (Math.abs(trackPosition.lateralDistance) <= halfWidth) {
            // ===== 第四步：检查是否在加速区域内 =====
            // 遍历所有加速区域
            for (const zone of this.boostZones) {
                // 检查加速区域是否启用
                if (!zone.isActive) {
                    continue;
                }
                
                                // ===== 矩形区域检测 =====
                // 计算位置到加速区域中心的向量
                const dx = x - zone.position.x;
                const dz = z - zone.position.z;
                
                // 将向量旋转 -rotationY 角度，得到局部坐标
                // 局部坐标中：X轴沿长度方向，Z轴沿宽度方向
                const cosNegR = Math.cos(-zone.rotationY);
                const sinNegR = Math.sin(-zone.rotationY);
                const localX = dx * cosNegR + dz * sinNegR;
                const localZ = -dx * sinNegR + dz * cosNegR;
                
                // 检查是否在矩形区域内
                // 条件：|局部X| <= 长度/2 且 |局部Z| <= 宽度/2
                if (Math.abs(localX) <= zone.length / 2 && Math.abs(localZ) <= zone.width / 2) {
                    return {
                        type: SurfaceType.Asphalt,
                        speedMultiplier: 1.0,  // 沥青正常速度
                        boostZone: zone,        // 附带加速区域信息
                    };
                }
            }
            
            // 在道路上但不在加速区域内，返回沥青
            return {
                type: SurfaceType.Asphalt,
                speedMultiplier: 1.0,  // 沥青正常速度
            };
        }
        
        // ===== 第五步：检查是否在草地带上 =====
        // 如果横向距离在草地带范围内（道路边缘 + 草地带宽度），返回草地
        if (Math.abs(trackPosition.lateralDistance) <= halfWidth + this.grassBandWidth) {
            return {
                type: SurfaceType.Grass,
                speedMultiplier: 0.7,  // 草地减速 30%
            };
        }
        
        // ===== 第六步：默认返回草地 =====
        // 远离赛道的区域也视为草地
        return {
            type: SurfaceType.Grass,
            speedMultiplier: 0.7,  // 草地减速 30%
        };
    }

    /**
     * 获取赛道位置信息
     * 
     * 找到给定位置在赛道中心线上的最近点，并计算横向距离和进度
     * 
     * 算法：
     * 1. 遍历所有插值点段
     * 2. 对每个段，计算给定位置到线段的最短距离
     * 3. 找到距离最小的段
     * 4. 计算横向距离（带符号）
     * 5. 计算沿赛道的进度（0-1）
     * 
     * @param x - 世界坐标X轴位置
     * @param z - 世界坐标Z轴位置
     * @returns {TrackPositionResult} 赛道位置信息
     */
    public getTrackPosition(x: number, z: number): TrackPositionResult {
        // 插值点数量
        const pointCount = this.interpolatedPoints.length;
        
        // 初始化结果
        let closestDistance = Infinity;
        let closestSegmentIndex = 0;
        let closestPoint = new THREE.Vector3();
        let closestLateralDistance = 0;
        
        // 遍历所有段
        for (let i = 0; i < pointCount; i++) {
            // 获取段的起点和终点
            const start = this.interpolatedPoints[i];
            const end = this.interpolatedPoints[(i + 1) % pointCount];
            
            // 计算点到线段的最短距离
            const result = this.closestPointOnSegment(
                new THREE.Vector3(x, 0, z),
                start,
                end
            );
            
            // 如果距离更近，更新结果
            if (result.distance < closestDistance) {
                closestDistance = result.distance;
                closestSegmentIndex = i;
                closestPoint = result.point;
                closestLateralDistance = result.lateralDistance;
            }
        }
        
        // 计算进度（沿赛道的归一化距离）
        // 计算从起点到最近点的累计距离
        let cumulativeDistance = 0;
        let totalDistance = 0;
        
        // 先计算总距离
        for (let i = 0; i < pointCount; i++) {
            const start = this.interpolatedPoints[i];
            const end = this.interpolatedPoints[(i + 1) % pointCount];
            totalDistance += start.distanceTo(end);
        }
        
        // 计算到最近点的累计距离
        for (let i = 0; i < closestSegmentIndex; i++) {
            const start = this.interpolatedPoints[i];
            const end = this.interpolatedPoints[(i + 1) % pointCount];
            cumulativeDistance += start.distanceTo(end);
        }
        
        // 加上最近段内的部分距离
        const segmentStart = this.interpolatedPoints[closestSegmentIndex];
        cumulativeDistance += segmentStart.distanceTo(closestPoint);
        
        // 计算归一化进度
        const progress = totalDistance > 0 ? cumulativeDistance / totalDistance : 0;
        
                        // 返回结果
        return {
            position: closestPoint,
            lateralDistance: closestLateralDistance,
            segmentIndex: closestSegmentIndex,
            progress: progress,
        };
    }

    /**
     * 获取赛道进度
     * 
     * 返回指定位置沿赛道的归一化进度（0-1）。
     * 此方法用于 Phase 8 的排名跟踪和圈数计数：
     * - 排名跟踪：比较所有赛车手的赛道进度，确定当前排名
     * - 圈数计数：结合圈数信息，计算赛车手的总进度（圈数 + 当前圈内进度）
     * 
     * 实现方式：
     * 委托给已有的 getTrackPosition() 方法，返回其 progress 字段。
     * progress 表示从赛道起点到最近点的累计距离占总赛道长度的比例。
     * 
     * @param x - 世界坐标X轴位置
     * @param z - 世界坐标Z轴位置
     * @returns {number} 归一化进度（0-1），0 表示赛道起点，1 表示赛道终点（即起点，因为赛道是闭环的）
     */
    public getTrackProgress(x: number, z: number): number {
        // 调用 getTrackPosition 方法获取赛道位置信息
        // 该方法返回 TrackPositionResult，其中包含 progress 字段
        const trackPosition = this.getTrackPosition(x, z);
        
        // 返回归一化进度（0-1）
        return trackPosition.progress;
    }

    /**
     * 获取赛道信息
     * 
     * 查询指定位置是否在赛道上，以及距赛道中心线的横向距离。
     * 此方法用于 Phase 4 的边界碰撞检测：
     * - 卡丁车通过 trackInfoSampler 注入此方法
     * - 当 isOnTrack 为 false 时，卡丁车触发边界碰撞效果（减速、反弹、撞击星星）
     * 
     * 实现逻辑：
     * 1. 调用 getTrackPosition(x, z) 获取该位置到赛道中心线的最近距离信息
     * 2. 判断是否在赛道上：横向距离的绝对值 <= 道路宽度的一半
     * 3. 返回横向距离和是否在赛道上的布尔值
     * 
     * @param x - 世界坐标X轴位置
     * @param z - 世界坐标Z轴位置
     * @returns { lateralDistance: number; isOnTrack: boolean } 赛道信息
     * - lateralDistance：距赛道中心线的横向距离（正值为右侧，负值为左侧）
     * - isOnTrack：是否在赛道路面上（横向距离绝对值 <= 道路半宽）
     */
    public getTrackInfo(x: number, z: number): { lateralDistance: number; isOnTrack: boolean } {
        // ===== 第一步：获取赛道位置信息 =====
        // 调用已有的 getTrackPosition 方法，获取指定位置到赛道中心线的最近距离信息
        // 该方法返回 TrackPositionResult，其中包含 lateralDistance（横向距离）
        const trackPosition = this.getTrackPosition(x, z);
        
        // ===== 第二步：判断是否在赛道上 =====
        // 道路半宽 = 道路总宽度 / 2
        // 如果横向距离的绝对值 <= 道路半宽，说明该位置在道路宽度范围内，即在赛道上
        // 使用 Math.abs 是因为横向距离带符号（正值为右侧，负值为左侧），
        // 无论在哪一侧，只要距离不超过半宽，都算在赛道上
        const halfWidth = this.roadWidth / 2;
        const isOnTrack = Math.abs(trackPosition.lateralDistance) <= halfWidth;
        
        // ===== 第三步：返回赛道信息 =====
        // 返回横向距离（带符号）和是否在赛道上的布尔值
        // 横向距离保留符号，供调用方判断卡丁车在赛道的哪一侧（正=右侧，负=左侧），
        // 以便在边界碰撞时向正确的方向反弹
                return {
            lateralDistance: trackPosition.lateralDistance,
            isOnTrack: isOnTrack,
        };
    }

    /**
     * 获取赛道上的随机位置
     * 
     * 用于 Phase 5 的道具箱生成。
     * 在赛道上随机选择一个位置，确保位置在道路宽度范围内。
     * 
     * 实现方式：
     * 1. 随机选择一个插值点作为基准位置
     * 2. 计算该点的切线方向和法线方向
     * 3. 在道路宽度范围内随机生成横向偏移
     * 4. 采样地形高度，确保位置贴合地面
     * 5. 返回带有正确 Y 坐标的世界位置
     * 
     * @returns {THREE.Vector3} 赛道上的随机位置（Y 坐标已包含地形高度和道具箱悬浮高度）
     */
    public getRandomOnTrackPosition(): THREE.Vector3 {
        // ===== 第一步：随机选择一个插值点 =====
        // 从插值点数组中随机选择一个索引
        const pointCount = this.interpolatedPoints.length;
        const randomIndex = Math.floor(Math.random() * pointCount);
        
        // 获取当前点和下一个点（使用模运算处理闭环）
        const current = this.interpolatedPoints[randomIndex];
        const next = this.interpolatedPoints[(randomIndex + 1) % pointCount];
        
        // ===== 第二步：计算切线方向和法线方向 =====
        // 切线方向：当前点到下一个点的方向（归一化）
        const tangent = new THREE.Vector3(
            next.x - current.x,
            0,
            next.z - current.z
        ).normalize();
        
        // 法线方向：切线在 XZ 平面的垂直方向
        const normal = new THREE.Vector3(
            -tangent.z,
            0,
            tangent.x
        );
        
        // ===== 第三步：在道路宽度范围内随机生成横向偏移 =====
        // 道路半宽
        const halfWidth = this.roadWidth / 2;
        
        // 随机横向偏移（在道路宽度范围内，但留出 1 单位的边缘距离）
        // 这样道具箱不会出现在道路边缘，避免玩家难以收集
        const maxOffset = halfWidth - 1.0;
        const lateralOffset = (Math.random() * 2 - 1) * maxOffset;
        
        // ===== 第四步：计算世界位置 =====
        // 在插值点基础上加上法线方向的横向偏移
        const worldX = current.x + normal.x * lateralOffset;
        const worldZ = current.z + normal.z * lateralOffset;
        
        // ===== 第五步：采样地形高度 =====
        // 获取该位置的地形高度
        const terrainHeight = this.terrain.getHeightAt(worldX, worldZ);
        
                // ===== 第六步：返回位置 =====
        // Y 坐标 = 地形高度 + 0.6（道具箱悬浮在地面上方）
        // 道具箱的浮动动画会在基础 Y 坐标上叠加浮动偏移
        return new THREE.Vector3(worldX, terrainHeight + 0.6, worldZ);
    }

    /**
     * 获取道具箱整排位置
     * 
     * 用于 Phase 5 的道具箱生成。
     * 在赛道上固定位置生成整排道具箱（每排5个）。
     * 
     * 实现方式：
     * 1. 将赛道等分为4个区段
     * 2. 在每个区段的中点选择固定位置
     * 3. 在道路宽度范围内均匀分布5个位置
     * 4. 采样地形高度，确保位置贴合地面
     * 
     * @returns {THREE.Vector3[][]} 每排5个位置的数组（4排 × 每排5个）
     */
    public getItemBoxRowPositions(): THREE.Vector3[][] {
        // 存储所有排的位置
        const rows: THREE.Vector3[][] = [];
        
        // 获取插值点数量
        const pointCount = this.interpolatedPoints.length;
        
        // 道具箱排数 - 在赛道上固定生成4排道具箱
        const rowCount = 4;
        
        // 每排道具箱数量 - 每排5个
        const boxesPerRow: number = 5;
        
        // 遍历每一排
        for (let row = 0; row < rowCount; row++) {
            // ===== 第一步：计算每排的基准点索引 =====
            // 将赛道等分为 rowCount 个区段，取每个区段的中点作为固定位置
            // 使用 (row + 0.5) 确保取到区段的中点而非起点
            const baseIndex = Math.floor((row + 0.5) * pointCount / rowCount);
            
            // 获取当前点和下一个点（使用模运算处理闭环）
            const current = this.interpolatedPoints[baseIndex];
            const next = this.interpolatedPoints[(baseIndex + 1) % pointCount];
            
            // ===== 第二步：计算切线方向和法线方向 =====
            // 切线方向：当前点到下一个点的方向（归一化）
            const tangent = new THREE.Vector3(
                next.x - current.x,
                0,
                next.z - current.z
            ).normalize();
            
            // 法线方向：切线在 XZ 平面的垂直方向
            const normal = new THREE.Vector3(
                -tangent.z,
                0,
                tangent.x
            );
            
            // ===== 第三步：计算道路半宽 =====
            const halfWidth = this.roadWidth / 2;
            
            // ===== 第四步：生成一排5个位置 =====
            // 存储当前排的位置
            const rowPositions: THREE.Vector3[] = [];
            
            // 遍历每排中的每个位置
            for (let i = 0; i < boxesPerRow; i++) {
                // 计算横向偏移比例（0到1）
                // 使用 (boxesPerRow - 1) 作为分母，确保首尾位置在道路边缘内侧
                const t = boxesPerRow === 1 ? 0 : i / (boxesPerRow - 1);
                
                // 计算横向偏移量（从 -halfWidth+1 到 halfWidth-1）
                // 留出 1 单位的边缘距离，避免道具箱出现在道路边缘
                const lateralOffset = -halfWidth + 1 + t * (2 * halfWidth - 2);
                
                // 计算世界位置（在插值点基础上加上法线方向的横向偏移）
                const worldX = current.x + normal.x * lateralOffset;
                const worldZ = current.z + normal.z * lateralOffset;
                
                // 采样地形高度
                const terrainHeight = this.terrain.getHeightAt(worldX, worldZ);
                
                // 创建位置向量（Y 坐标 = 地形高度 + 悬浮高度）
                // 悬浮高度从 0.6 提高到 1.0，确保道具箱在最低浮动点时
                // 箱体底部也不会沉入路面（路面 = 地形高度 + 0.05）
                const position = new THREE.Vector3(worldX, terrainHeight + 1.0, worldZ);
                
                // 将位置添加到当前排
                rowPositions.push(position);
            }
            
            // 将当前排添加到所有排
            rows.push(rowPositions);
        }
        
        // 返回所有排的位置
        return rows;
    }

    /**
     * 计算点到线段的最短距离
     * 
     * @param point - 查询点
     * @param segmentStart - 线段起点
     * @param segmentEnd - 线段终点
     * @returns 包含最近点、距离和横向距离的结果
     */
    private closestPointOnSegment(
        point: THREE.Vector3,
        segmentStart: THREE.Vector3,
        segmentEnd: THREE.Vector3
    ): { point: THREE.Vector3; distance: number; lateralDistance: number } {
        // 计算线段方向向量
        const segmentDirection = new THREE.Vector3().subVectors(segmentEnd, segmentStart);
        const segmentLength = segmentDirection.length();
        
        // 如果线段长度为0（起点和终点相同），直接返回起点
        if (segmentLength < 0.0001) {
            return {
                point: segmentStart.clone(),
                distance: point.distanceTo(segmentStart),
                lateralDistance: 0,
            };
        }
        
        // 归一化线段方向
        const segmentDirNormalized = segmentDirection.clone().normalize();
        
        // 计算从线段起点到查询点的向量
        const startToPoint = new THREE.Vector3().subVectors(point, segmentStart);
        
        // 计算投影参数 t（0 到 1 之间）
        const t = Math.max(0, Math.min(1, startToPoint.dot(segmentDirNormalized) / segmentLength));
        
        // 计算最近点
        const closestPoint = new THREE.Vector3().copy(segmentStart).add(
            segmentDirNormalized.clone().multiplyScalar(t * segmentLength)
        );
        
        // 计算距离
        const distance = point.distanceTo(closestPoint);
        
        // 计算横向距离（带符号）
        // 法线方向 = (-segmentDir.z, 0, segmentDir.x)
        // 横向距离 = 从最近点到查询点的向量 与 法线方向的点积
        const normal = new THREE.Vector3(
            -segmentDirNormalized.z,
            0,
            segmentDirNormalized.x
        );
        
        const pointToClosest = new THREE.Vector3().subVectors(point, closestPoint);
        const lateralDistance = pointToClosest.dot(normal);
        
        return {
            point: closestPoint,
            distance: distance,
            lateralDistance: lateralDistance,
        };
    }

    /**
     * 获取控制路点数组
     * 
     * 用于 AI 路径跟随（Phase 7）
     * 
     * @returns {THREE.Vector3[]} 控制路点数组的副本
     */
    public getWaypoints(): THREE.Vector3[] {
        // 返回路点数组的副本，防止外部修改
        return this.waypoints.map(wp => wp.clone());
    }

    /**
     * 获取插值后的路径点数组
     * 
     * 用于需要更精细路径信息的场景
     * 
     * @returns {THREE.Vector3[]} 插值路径点数组的副本
     */
        public getInterpolatedPoints(): THREE.Vector3[] {
        // 返回插值点数组的副本，防止外部修改
        return this.interpolatedPoints.map(wp => wp.clone());
    }

    /**
     * 获取距离指定位置最近的控制路点索引
     * 
     * 遍历所有控制路点，找到距离给定位置最近的路点索引。
     * 用于 AI 路径跟随（Phase 7），帮助 AI 确定自己在赛道上的位置。
     * 
     * 实现方式：
     * 1. 遍历所有控制路点
     * 2. 计算每个路点到给定位置的距离（XZ 平面）
     * 3. 找到距离最小的路点索引
     * 
     * @param x - 世界坐标X轴位置
     * @param z - 世界坐标Z轴位置
     * @returns {number} 最近的控制路点索引
     */
    public getClosestWaypointIndex(x: number, z: number): number {
        // 防御性检查：如果路点数组为空，返回 0
        if (this.waypoints.length === 0) {
            return 0;
        }
        
        // 初始化最小距离和最近索引
        let minDistance = Infinity;
        let nearestIndex = 0;
        
        // 遍历所有控制路点
        for (let i = 0; i < this.waypoints.length; i++) {
            // 获取当前路点
            const waypoint = this.waypoints[i];
            
            // 计算到指定位置的距离（XZ 平面）
            const dx = x - waypoint.x;
            const dz = z - waypoint.z;
            const distance = Math.sqrt(dx * dx + dz * dz);
            
            // 如果距离更小，更新最近索引
            if (distance < minDistance) {
                minDistance = distance;
                nearestIndex = i;
            }
        }
        
        // 返回最近的控制路点索引
        return nearestIndex;
    }

    /**
     * 获取指定位置在前进方向上的最近控制路点索引
     * 
     * 与 getClosestWaypointIndex 不同，此方法只在前进方向上搜索，
     * 从 fromIndex 开始向前查找（覆盖半个赛道），绝不选用已到达/身后的旧路点。
     * 
     * 用于 AI 路径跟随（Phase 7）：AI 维护一个单调向前推进的路点索引，
     * 转弯过急或偏离路线时，即使物理位置更靠近身后的旧路点，
     * 也会忽略它而继续向前搜索，避免 AI 走回头路。
     * 
     * @param x - 世界坐标X轴位置
     * @param z - 世界坐标Z轴位置
     * @param fromIndex - 开始搜索的路点索引（AI 当前所在的路点）
     * @returns {number} 前进方向上最近的控制路点索引
     */
    public getClosestWaypointIndexForward(x: number, z: number, fromIndex: number): number {
        const count = this.waypoints.length;
        if (count === 0) {
            return 0;
        }
        
        // 将 fromIndex 规范到有效范围（支持负数和超范围索引）
        const start = ((fromIndex % count) + count) % count;
        
        // 搜索窗口 = 路点数量的一半 + 1，覆盖整个前进半圈
        // 这样无论 AI 在前方半圈的哪个位置，都能找到正确的最近路点，
        // 同时身后的旧路点完全排除在搜索范围之外
        const windowSize = Math.floor(count / 2) + 1;
        
        let minDistance = Infinity;
        let nearestIndex = start;
        
        // 只在前进方向上搜索
        for (let k = 0; k < windowSize; k++) {
            const idx = (start + k) % count;
            const waypoint = this.waypoints[idx];
            const dx = x - waypoint.x;
            const dz = z - waypoint.z;
            const distance = Math.sqrt(dx * dx + dz * dz);
            
            // 如果距离更小，更新最近索引
            if (distance < minDistance) {
                minDistance = distance;
                nearestIndex = idx;
            }
        }
        
        return nearestIndex;
    }

    /**
     * 获取指定索引的控制路点位置
     * 
     * 返回指定索引的控制路点位置（世界坐标）。
     * 使用模运算处理闭环赛道：
     * - 如果索引超出范围，自动取模回到有效范围
     * - 例如：索引 -1 返回最后一个路点，索引 waypoints.length 返回第一个路点
     * 
     * 返回路点位置的副本，防止外部修改内部数据。
     * 
     * @param index - 控制路点索引（支持负数和超出范围的索引，自动取模）
     * @returns {THREE.Vector3} 指定索引的控制路点位置（副本）
     */
    public getWaypointPosition(index: number): THREE.Vector3 {
        // 防御性检查：如果路点数组为空，返回原点
        if (this.waypoints.length === 0) {
            return new THREE.Vector3(0, 0, 0);
        }
        
        // 使用模运算处理闭环赛道
        // 确保索引在 [0, waypoints.length) 范围内
        const wrappedIndex = ((index % this.waypoints.length) + this.waypoints.length) % this.waypoints.length;
        
        // 返回路点位置的副本
        return this.waypoints[wrappedIndex].clone();
    }

    /**
     * 获取控制路点数量
     * 
     * 返回赛道控制路点的总数。
     * 用于 AI 路径跟随（Phase 7），帮助 AI 了解赛道的复杂度。
     * 
     * @returns {number} 控制路点数量
     */
    public getWaypointCount(): number {
        // 返回控制路点数组的长度
        return this.waypoints.length;
    }

    /**
     * 获取向前看的目标点
     * 
     * 从给定位置出发，沿赛道向前查找指定距离处的目标点。
     * 用于 AI 路径跟随（Phase 7），帮助 AI 提前转向，
     * 在弯道前就做好转弯准备。
     * 
     * 实现方式：
     * 1. 找到距离给定位置最近的控制路点
     * 2. 找到该路点在插值点数组中的对应位置（作为起点）
     * 3. 从起点开始，沿插值点数组累积距离
     * 4. 当累积距离达到 lookAheadDistance 时，返回该插值点
     * 5. 如果到达赛道末端仍未达到目标距离，使用模运算回到起点继续查找
     * 
     * @param x - 世界坐标X轴位置
     * @param z - 世界坐标Z轴位置
     * @param lookAheadDistance - 向前看的距离（单位）
     * @param fromWaypointIndex - 可选：起始路点索引（AI 维护的当前前进路点）。
     *        若提供，则直接以该路点为基准向前累积距离，
     *        避免使用全局最近路点导致选用已到达/身后的旧路点
     * @returns {THREE.Vector3} 向前看的目标点（世界坐标）
     */
    public getLookAheadPoint(x: number, z: number, lookAheadDistance: number, fromWaypointIndex?: number): THREE.Vector3 {
        // 防御性检查：如果插值点数组为空，返回原点
        if (this.interpolatedPoints.length === 0) {
            return new THREE.Vector3(x, 0, z);
        }
        
        // ===== 第一步：确定起始控制路点 =====
        let closestWaypointIndex: number;
        if (fromWaypointIndex !== undefined) {
            // 使用调用方提供的路点索引（AI 维护的向前推进索引），
            // 支持模运算处理闭环
            closestWaypointIndex = ((fromWaypointIndex % this.waypoints.length) + this.waypoints.length) % this.waypoints.length;
        } else {
            // 回退：找到距离给定位置最近的控制路点
            closestWaypointIndex = this.getClosestWaypointIndex(x, z);
        }
        
        // ===== 第二步：找到该路点在插值点数组中的对应位置 =====
        // 控制路点索引与插值点索引的关系：
        // 每个控制路点段有 pointsPerSegment 个插值点
        // 因此路点 i 对应的插值点起始索引为 i * pointsPerSegment
        // 但由于 Catmull-Rom 插值，路点本身也是插值点的一部分
        // 我们使用路点位置在插值点数组中找到最近的插值点作为起点
        const waypointPos = this.waypoints[closestWaypointIndex];
        
        // 找到距离该路点最近的插值点索引（作为起点）
        let startIndex = 0;
        let minDistance = Infinity;
        
        for (let i = 0; i < this.interpolatedPoints.length; i++) {
            const point = this.interpolatedPoints[i];
            const dx = waypointPos.x - point.x;
            const dz = waypointPos.z - point.z;
            const distance = Math.sqrt(dx * dx + dz * dz);
            
            if (distance < minDistance) {
                minDistance = distance;
                startIndex = i;
            }
        }
        
        // ===== 第三步：从起点开始，沿插值点数组累积距离 =====
        let accumulatedDistance = 0;
        let currentIndex = startIndex;
        
        // 遍历插值点数组，累积距离直到达到目标距离
        // 使用循环保护，最多遍历整个赛道两次
        const maxIterations = this.interpolatedPoints.length * 2;
        
        for (let iteration = 0; iteration < maxIterations; iteration++) {
            // 获取当前点和下一个点（使用模运算处理闭环）
            const currentPoint = this.interpolatedPoints[currentIndex];
            const nextIndex = (currentIndex + 1) % this.interpolatedPoints.length;
            const nextPoint = this.interpolatedPoints[nextIndex];
            
            // 计算当前段长度
            const segmentLength = currentPoint.distanceTo(nextPoint);
            
            // 如果累积距离加上当前段长度超过目标距离，
            // 在段内插值找到精确的目标点
            if (accumulatedDistance + segmentLength >= lookAheadDistance) {
                // 计算在段内的插值比例
                const remainingDistance = lookAheadDistance - accumulatedDistance;
                const t = segmentLength > 0 ? remainingDistance / segmentLength : 0;
                
                // 在段内线性插值
                const targetX = currentPoint.x + (nextPoint.x - currentPoint.x) * t;
                const targetZ = currentPoint.z + (nextPoint.z - currentPoint.z) * t;
                
                // 采样地形高度
                const targetY = this.getHeightAt(targetX, targetZ);
                
                // 返回目标点
                return new THREE.Vector3(targetX, targetY, targetZ);
            }
            
            // 累积距离加上当前段长度
            accumulatedDistance += segmentLength;
            
            // 移动到下一个插值点
            currentIndex = nextIndex;
        }
        
        // ===== 第四步：如果未找到目标点（理论上不会发生），返回起点 =====
        // 返回起点位置作为回退
        const startPoint = this.interpolatedPoints[startIndex];
        return startPoint.clone();
    }

    /**
     * 获取加速区域数组
     * 
     * 用于 Kart 类检测加速区域
     * 
     * @returns {BoostZone[]} 加速区域数组的副本
     */
    public getBoostZones(): BoostZone[] {
        // 返回加速区域数组的副本，防止外部修改
                return this.boostZones.map(zone => ({
            position: { ...zone.position },
            length: zone.length,
            width: zone.width,
            rotationY: zone.rotationY,
            strength: zone.strength,
            isActive: zone.isActive,
        }));
    }

    /**
     * 获取赛道的根节点（THREE.Group）
     * 用于添加到Three.js场景中
     * 
     * @returns {THREE.Group} 赛道的Group对象
     */
    public get mesh(): THREE.Group {
        return this.group;
    }

    /**
     * 获取道路宽度
     * 
     * @returns {number} 道路宽度
     */
    public get trackWidth(): number {
        return this.roadWidth;
    }

    /**
     * 清理方法
     * 在游戏销毁或需要移除赛道时调用
     * 
     * 清理内容包括：
     * 1. 清理地形资源
     * 2. 清理道路几何体和材质
     * 3. 清理边缘线几何体和材质
     * 4. 清理终点线几何体和材质
     * 5. 清理路点标记几何体和材质
     * 6. 清理草地表面几何体和材质
     * 7. 清理沙地表面几何体和材质
     * 8. 清理加速区域视觉指示器几何体和材质
     * 9. 清空Group
     */
    public dispose(): void {
        // 清理地形资源
        this.terrain.dispose();
        
        // 清理道路几何体
        this.roadGeometry.dispose();
        
        // 清理道路材质
        this.roadMaterial.dispose();
        
        // 清理边缘线几何体和材质
        for (const geometry of this.edgeLineGeometries) {
            geometry.dispose();
        }
        for (const material of this.edgeLineMaterials) {
            material.dispose();
        }
        
        // 清理终点线几何体和材质
        for (const geometry of this.finishLineGeometries) {
            geometry.dispose();
        }
        for (const material of this.finishLineMaterials) {
            material.dispose();
        }
        
        // 清理路点标记几何体和材质
        for (const geometry of this.waypointMarkerGeometries) {
            geometry.dispose();
        }
        for (const material of this.waypointMarkerMaterials) {
            material.dispose();
        }
        
        // 清理草地表面几何体和材质
        this.grassGeometry.dispose();
        this.grassMaterial.dispose();
        
        // 清理沙地表面几何体和材质
        for (const geometry of this.sandGeometries) {
            geometry.dispose();
        }
        for (const material of this.sandMaterials) {
            material.dispose();
        }
        
        // 清理加速区域视觉指示器几何体和材质
        for (const geometry of this.boostZoneGeometries) {
            geometry.dispose();
        }
        for (const material of this.boostZoneMaterials) {
            material.dispose();
        }
        
        // 清空数组
        this.edgeLineGeometries = [];
        this.edgeLineMaterials = [];
        this.edgeLineMeshes = [];
        this.finishLineGeometries = [];
        this.finishLineMaterials = [];
        this.waypointMarkerGeometries = [];
        this.waypointMarkerMaterials = [];
        this.waypointMarkers = [];
        this.sandGeometries = [];
        this.sandMaterials = [];
        this.sandMeshes = [];
        this.boostZoneGeometries = [];
        this.boostZoneMaterials = [];
        this.boostZoneMeshes = [];
        
        // 清空Group
        this.group.clear();
    }
}