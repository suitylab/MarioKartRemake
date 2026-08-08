/**
 * Decorations.ts
 * 
 * 装饰物类 - 负责管理 Phase 11 的所有装饰元素
 * 
 * 本类实现了 Phase 11 的核心功能：
 * 1. 蓬松卡通云朵：8朵云漂浮在天空中，缓慢漂移
 * 2. 可爱树木：12棵树散布在赛道周围（远离赛道）
 * 3. 彩色草丛：250个草丛使用 InstancedMesh 高效渲染
 * 4. 花朵：40朵小花散布在草丛中
 * 
 * 设计考虑：
 * - 所有几何体均为程序化生成，无外部资源
 * - 使用 InstancedMesh 渲染草丛和花朵，大幅提升性能
 * - 云朵使用多个球体重叠，产生蓬松的卡通效果
 * - 树木使用圆柱（树干）+ 球体（树冠）组合，圆润可爱
 * - 所有颜色使用明亮饱和的卡通风格颜色
 * - 使用 MeshToonMaterial 实现卡通渲染效果
 * - 装饰物位置通过地形高度采样器放置在正确高度
 * - 树木通过赛道信息采样器确保远离赛道
 */

import * as THREE from 'three';

/**
 * 装饰物类
 * 
 * 负责：
 * - 创建和管理所有装饰元素（云朵、树木、草丛、花朵）
 * - 提供云朵漂移动画更新方法
 * - 管理资源的创建和清理
 */
export class Decorations {
    /** 装饰物的根节点 - 所有装饰元素都挂载在这个Group上 */
    private group: THREE.Group;
    
    /** 云朵数组 - 存储每朵云的网格、速度、方向和距地面高度 */
    private clouds: { mesh: THREE.Group; speed: number; direction: THREE.Vector3; heightAboveTerrain: number }[] = [];
    
    /** 云朵漂移边界 - 云朵超出边界后回绕 */
    private cloudBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
    
    /** 地形高度采样函数 - 用于将装饰物放置在正确的地形高度 */
    private heightSampler: (x: number, z: number) => number;
    
    /** 赛道信息采样函数 - 用于确保树木远离赛道 */
    private trackInfoSampler: (x: number, z: number) => { isOnTrack: boolean; distanceFromCenter: number };

    // ==================== 云朵配置 ====================
    
    /** 云朵数量 */
    private readonly cloudCount: number = 26;
    
    /** 云朵距地面最小高度（云朵高于树木，同时贴近水平线，保证摄像机可见） */
    private readonly cloudMinHeightAboveTerrain: number = 12;
    
    /** 云朵距地面最大高度 */
    private readonly cloudMaxHeightAboveTerrain: number = 20;
    
    /** 云朵漂移速度范围（单位/秒） */
    private readonly cloudMinSpeed: number = 0.5;
    private readonly cloudMaxSpeed: number = 1.5;
    
    /** 云朵漂移边界范围 */
    private readonly cloudBoundSize: number = 100;

    // ==================== 树木配置 ====================
    
    /** 树木数量 */
    private readonly treeCount: number = 12;
    
    /** 树木与赛道中心的最小距离 - 确保树木远离赛道 */
    private readonly treeMinDistanceFromTrack: number = 15;
    
    /** 树木放置范围 */
    private readonly treePlacementRange: number = 120;

    // ==================== 草丛配置 ====================
    
    /** 草丛数量 */
    private readonly grassCount: number = 250;
    
    /** 草丛放置范围 */
    private readonly grassPlacementRange: number = 140;

    // ==================== 花朵配置 ====================
    
    /** 花朵数量 */
    private readonly flowerCount: number = 40;
    
    /** 花朵放置范围 */
    private readonly flowerPlacementRange: number = 130;

    // ==================== 道路两侧装饰配置 ====================
    
    /** 道路两侧石头数量 */
    private readonly roadsideRockCount: number = 36;
    
    /** 道路两侧灌木丛数量 */
    private readonly roadsideBushCount: number = 50;
    
    /** 道路两侧蘑菇数量 */
    private readonly roadsideMushroomCount: number = 28;
    
    /** 道路两侧花朵数量 */
    private readonly roadsideFlowerCount: number = 60;
    
    /** 道路两侧树木数量 */
    private readonly roadsideTreeCount: number = 16;
    
    /** 道路两侧高草丛数量 */
    private readonly roadsideTallGrassCount: number = 120;
    
    /** 赛道路径点（用于沿道路两侧放置装饰物） */
    private trackPathPoints: { x: number; z: number }[] = [];

    // ==================== 终点线看台配置 ====================
    
    /** 看台沿 X 轴长度 */
    private readonly grandstandLength: number = 46;
    
    /** 看台中心 X（整体后移至终点线西侧，车辆冲刺前经过） */
    private readonly grandstandCenterX: number = -45;
    
    /** 看台前缘 Z（靠近道路一侧，Z 值较大） */
    private readonly grandstandFrontZ: number = -86;
    
    /** 看台后缘 Z（远离道路一侧，Z 值较小） */
    private readonly grandstandBackZ: number = -97;
    
    /** 终点线拱门顶部文字纹理（用于资源清理） */
    private finishArchTextTexture: THREE.CanvasTexture | null = null;
    
    /** 看台区域（XZ 平面包围盒，用于避开道路旁装饰物的重叠） */
    private get grandstandBounds(): { minX: number; maxX: number; minZ: number; maxZ: number } {
        return {
            minX: this.grandstandCenterX - this.grandstandLength / 2 - 1,
            maxX: this.grandstandCenterX + this.grandstandLength / 2 + 1,
            minZ: this.grandstandBackZ - 1,
            maxZ: this.grandstandFrontZ + 1,
        };
    }

    /**
     * 构造函数
     * 
     * 创建所有装饰元素：
     * 1. 创建根节点Group
     * 2. 生成云朵
     * 3. 生成树木
     * 4. 生成草丛
     * 5. 生成花朵
     * 
     * @param heightSampler - 地形高度采样函数，用于获取指定位置的地形高度
     * @param trackInfoSampler - 赛道信息采样函数，用于获取指定位置的赛道信息（是否在赛道上、距赛道中心距离）
     * @param trackPathPoints - 赛道插值路径点（用于沿道路两侧放置装饰物）
     */
    constructor(
        heightSampler: (x: number, z: number) => number,
        trackInfoSampler: (x: number, z: number) => { isOnTrack: boolean; distanceFromCenter: number },
        trackPathPoints: { x: number; z: number }[]
    ) {
        // 保存采样函数
        this.heightSampler = heightSampler;
        this.trackInfoSampler = trackInfoSampler;
        
        // 保存赛道路径点
        this.trackPathPoints = trackPathPoints;
        
        // 创建根节点Group
        this.group = new THREE.Group();
        
        // 初始化云朵漂移边界
        this.cloudBounds = {
            minX: -this.cloudBoundSize,
            maxX: this.cloudBoundSize,
            minZ: -this.cloudBoundSize,
            maxZ: this.cloudBoundSize,
        };
        
        // 生成所有装饰元素
        this.createClouds();
        this.createTrees();
        this.createGrass();
        this.createFlowers();
        
        // 生成道路两侧装饰
        this.createRoadsideDecorations();
        
        // 生成终点线看台建筑
        this.createGrandstand();
        
        // 生成终点线彩虹充气拱门
        this.createFinishArch();
    }

    /**
     * 生成云朵
     * 
     * 创建 26 朵蓬松卡通云朵：
     * - 每朵云由 3-5 个白色球体重叠组成
     * - 云朵贴近地形（距地面 12-20 单位），高于树木且位于水平线附近，
     *   因为摄像机向下俯视，只能看到水平线稍上方的天空
     * - 每朵云有随机的漂移方向和速度
     * - 使用 MeshToonMaterial 实现卡通渲染效果
     */
    private createClouds(): void {
        // 遍历创建每朵云
        for (let i = 0; i < this.cloudCount; i++) {
            // 创建云朵的Group
            const cloudGroup = new THREE.Group();
            
            // 随机确定云朵的球体数量（3-5个）
            const sphereCount = 3 + Math.floor(Math.random() * 3);
            
            // 创建云朵材质（白色卡通材质）
                        const cloudMaterial = new THREE.MeshToonMaterial({
                color: 0xFFFFFF,        // 纯白色
            });
            
            // 遍历创建每个球体
            for (let j = 0; j < sphereCount; j++) {
                // 随机球体半径（2.5-4.5单位）
                const radius = 2.5 + Math.random() * 2;
                
                // 创建球体几何体
                const sphereGeometry = new THREE.SphereGeometry(radius, 12, 10);
                
                // 创建球体网格
                const sphere = new THREE.Mesh(sphereGeometry, cloudMaterial);
                
                // 随机偏移位置（重叠形成蓬松效果）
                // X方向：-3 到 3 的随机偏移
                // Y方向：-1 到 1 的随机偏移（轻微上下错落）
                // Z方向：-2 到 2 的随机偏移
                sphere.position.set(
                    (Math.random() - 0.5) * 7,
                    (Math.random() - 0.5) * 2,
                    (Math.random() - 0.5) * 4
                );
                
                // 轻微随机缩放，让云朵更自然
                const scale = 0.8 + Math.random() * 0.4;
                sphere.scale.set(scale, scale * (0.8 + Math.random() * 0.4), scale);
                
                // 将球体添加到云朵Group
                cloudGroup.add(sphere);
            }
            
            // 随机确定云朵位置（水平方向）
            const x = (Math.random() - 0.5) * this.cloudBoundSize * 1.5;
            const z = (Math.random() - 0.5) * this.cloudBoundSize * 1.5;
            
            // 云朵距地面高度（12-20单位，高于树木且贴近水平线，保证摄像机可见）
            const heightAboveTerrain = this.cloudMinHeightAboveTerrain +
                Math.random() * (this.cloudMaxHeightAboveTerrain - this.cloudMinHeightAboveTerrain);
            
            // 云朵位置贴地：Y = 地形高度 + 距地面高度
            const terrainHeight = this.heightSampler(x, z);
            
            // 设置云朵位置
            cloudGroup.position.set(x, terrainHeight + heightAboveTerrain, z);
            
            // 随机确定漂移方向（水平方向）
            const angle = Math.random() * Math.PI * 2;
            const direction = new THREE.Vector3(
                Math.cos(angle),
                0,
                Math.sin(angle)
            ).normalize();
            
            // 随机确定漂移速度（0.5-1.5单位/秒）
            const speed = this.cloudMinSpeed + Math.random() * (this.cloudMaxSpeed - this.cloudMinSpeed);
            
            // 将云朵添加到场景
            this.group.add(cloudGroup);
            
            // 存储云朵数据
            this.clouds.push({
                mesh: cloudGroup,
                speed: speed,
                direction: direction,
                heightAboveTerrain: heightAboveTerrain,
            });
        }
    }

    /**
     * 生成树木
     * 
     * 创建 12 棵可爱树木：
     * - 树干：棕色圆柱（半径0.5，高度2-3）
     * - 树冠：绿色球体（半径1.5-2.5，轻微压扁）
     * - 树木放置在距赛道中心 > 15 单位的位置
     * - 使用 MeshToonMaterial 实现卡通渲染效果
     */
    private createTrees(): void {
        // 创建树干材质（棕色卡通材质）
                const trunkMaterial = new THREE.MeshToonMaterial({
            color: 0x8B4513,        // 棕色
        });
        
        // 创建树冠材质（绿色卡通材质）
                const canopyMaterial = new THREE.MeshToonMaterial({
            color: 0x2E8B57,        // 海绿色
        });
        
        // 已放置的树木数量
        let placedCount = 0;
        
        // 尝试放置树木（最多尝试 100 次）
        let attempts = 0;
        const maxAttempts = 100;
        
        while (placedCount < this.treeCount && attempts < maxAttempts) {
            attempts++;
            
            // 随机生成树木位置
            const x = (Math.random() - 0.5) * this.treePlacementRange * 2;
            const z = (Math.random() - 0.5) * this.treePlacementRange * 2;
            
            // 检查是否远离赛道（距赛道中心 > 15 单位）且不在道路上
            // 使用绝对值判断，让树木可分布在道路左右两侧；
            // 同时检查 isOnTrack，确保任何情况下树木都不会生成到道路上
            const trackInfo = this.trackInfoSampler(x, z);
            if (Math.abs(trackInfo.distanceFromCenter) < this.treeMinDistanceFromTrack || trackInfo.isOnTrack) {
                continue;  // 太靠近赛道或在道路上，跳过
            }
            
            // 获取地形高度
            const y = this.heightSampler(x, z);
            
            // 创建树木Group
            const treeGroup = new THREE.Group();
            
            // ===== 创建树干 =====
            // 随机树干高度（2-3单位）
            const trunkHeight = 2 + Math.random();
            
            // 创建圆柱几何体（树干）
            const trunkGeometry = new THREE.CylinderGeometry(0.5, 0.6, trunkHeight, 8);
            
            // 创建树干网格
            const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
            
            // 树干底部在地面上，所以Y偏移为高度的一半
            trunk.position.y = trunkHeight / 2;
            
            // 将树干添加到树木Group
            treeGroup.add(trunk);
            
            // ===== 创建树冠 =====
            // 随机树冠半径（1.5-2.5单位）
            const canopyRadius = 1.5 + Math.random();
            
            // 创建球体几何体（树冠）
            const canopyGeometry = new THREE.SphereGeometry(canopyRadius, 12, 10);
            
            // 创建树冠网格
            const canopy = new THREE.Mesh(canopyGeometry, canopyMaterial);
            
            // 树冠位于树干顶部，轻微压扁
            canopy.position.y = trunkHeight + canopyRadius * 0.6;
            canopy.scale.set(1, 0.8, 1);  // 压扁，更圆润可爱
            
            // 将树冠添加到树木Group
            treeGroup.add(canopy);
            
            // 设置树木位置
            treeGroup.position.set(x, y, z);
            
            // 随机旋转树木（让每棵树看起来不同）
            treeGroup.rotation.y = Math.random() * Math.PI * 2;
            
            // 将树木添加到场景
            this.group.add(treeGroup);
            
            // 增加已放置数量
            placedCount++;
        }
    }

    /**
     * 生成远离赛道的随机位置
     * 
     * 在指定范围内随机生成位置，如果生成的位置在赛道上（道路上），
     * 则重新尝试，直到找到赛道外的位置或达到最大尝试次数。
     * 
     * @param range - 放置范围（半边长）
     * @returns 赛道外的随机位置
     */
    private getOffTrackPosition(range: number): { x: number; z: number } {
        // 最大尝试次数（赛道占整体区域比例很小，通常 1-2 次即可成功）
        const maxAttempts = 50;
        
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
            const x = (Math.random() - 0.5) * range * 2;
            const z = (Math.random() - 0.5) * range * 2;
            
            // 检查是否在赛道上，如果不在赛道上则使用该位置
            if (!this.trackInfoSampler(x, z).isOnTrack) {
                return { x, z };
            }
        }
        
        // 达到最大尝试次数仍未找到赛道外位置，返回范围角落的确定性位置
        // 赛道包围盒约为 x∈[-115,115]、z∈[-70,52]，角落位置（range, range）必然远离赛道
        return { x: range, z: range };
    }

    /**
     * 生成道路两侧装饰
     * 
     * 在赛道左右两侧创建丰富的装饰物，让赛道边缘更加生动：
     * 1. 石头（棱角分明的灰色岩石）
     * 2. 灌木丛（深绿色球形灌木）
     * 3. 蘑菇（红色菌盖 + 白色菌柄的卡通蘑菇）
     * 4. 花朵（彩色小花）
     * 5. 树木（更多树木点缀在稍远处）
     * 6. 高草丛（更高更密的草丛）
     */
    private createRoadsideDecorations(): void {
        // 如果赛道路径为空，跳过生成
        if (this.trackPathPoints.length < 2) {
            return;
        }
        
        // 生成各种道路两侧装饰
        this.createRoadsideRocks();
        this.createRoadsideBushes();
        this.createRoadsideMushrooms();
        this.createRoadsideFlowers();
        this.createRoadsideTrees();
        this.createRoadsideTallGrass();
    }

    /**
     * 获取道路一侧的随机位置
     * 
     * 从赛道路径中随机选择一个锚点，沿垂直于道路切线方向的
     * 左侧或右侧偏移指定距离，得到道路旁的一个装饰物位置。
     * 
     * @param minLateral - 距赛道中心线的最小侧向距离（单位）
     * @param maxLateral - 距赛道中心线的最大侧向距离（单位）
     * @returns 道路一侧的位置（x, z）
     */
    private getRoadsidePosition(minLateral: number, maxLateral: number): { x: number; z: number } {
        // 生成位置（最多尝试若干次，避开看台/拱门区域，并确保不落在道路上）
        const maxAttempts = 30;
        // 道路半宽为 6，要求实际侧向距离至少达到该值并留出余量，确保完全离开沥青路面
        const minClearLateral = 6.8;
        
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
            // 随机选择一个路径点作为锚点
            const index = Math.floor(Math.random() * this.trackPathPoints.length);
            const p = this.trackPathPoints[index];
            
            // 计算锚点处的切线方向（使用前后相邻点，使切线更平滑）
            const prev = this.trackPathPoints[(index - 1 + this.trackPathPoints.length) % this.trackPathPoints.length];
            const next = this.trackPathPoints[(index + 1) % this.trackPathPoints.length];
            const tangentX = next.x - prev.x;
            const tangentZ = next.z - prev.z;
            const tangentLen = Math.sqrt(tangentX * tangentX + tangentZ * tangentZ) || 1;
            const tX = tangentX / tangentLen;
            const tZ = tangentZ / tangentLen;
            
            // 道路法线方向（垂直于切线）
            const nX = -tZ;
            const nZ = tX;
            
            // 随机选择道路左侧或右侧
            const side = Math.random() < 0.5 ? 1 : -1;
            
            // 随机侧向偏移距离（在指定范围内）
            const lateral = minLateral + Math.random() * (maxLateral - minLateral);
            
            // 计算最终位置
            const result = {
                x: p.x + nX * side * lateral,
                z: p.z + nZ * side * lateral,
            };
            
            // 如果落在看台建筑区域内，重新尝试
            if (this.isInsideGrandstand(result.x, result.z)) {
                continue;
            }
            
            // 如果落在终点线彩虹拱门附近，重新尝试
            if (this.isNearFinishArch(result.x, result.z)) {
                continue;
            }
            
            // 如果落在道路上或距离道路过近（弯道处垂直偏移可能有偏差），重新尝试
            const trackInfo = this.trackInfoSampler(result.x, result.z);
            if (trackInfo.isOnTrack || Math.abs(trackInfo.distanceFromCenter) < minClearLateral) {
                continue;
            }
            
            return result;
        }
        
        // 达到最大尝试次数仍未找到合适位置，返回第一个路径点外侧的确定性离路位置
        // （沿第一个路径点的法线向外偏移 maxLateral，保证完全离开道路）
        const p0 = this.trackPathPoints[0];
        const prev0 = this.trackPathPoints[this.trackPathPoints.length - 1];
        const next0 = this.trackPathPoints[1];
        const tangentX0 = next0.x - prev0.x;
        const tangentZ0 = next0.z - prev0.z;
        const tangentLen0 = Math.sqrt(tangentX0 * tangentX0 + tangentZ0 * tangentZ0) || 1;
        const nX0 = -tangentZ0 / tangentLen0;
        const nZ0 = tangentX0 / tangentLen0;
        return {
            x: p0.x + nX0 * maxLateral,
            z: p0.z + nZ0 * maxLateral,
        };
    }

    /**
     * 检查位置是否位于看台建筑区域内
     * 
     * 用于避免道路两侧装饰物与看台建筑重叠。
     * 
     * @param x - 世界坐标 X
     * @param z - 世界坐标 Z
     * @returns 是否在看台区域内
     */
    private isInsideGrandstand(x: number, z: number): boolean {
        const bounds = this.grandstandBounds;
        return x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ;
    }

    /**
     * 检查位置是否位于终点线彩虹拱门附近
     * 
     * 用于避免道路两侧装饰物与拱门两脚（立在地面）重叠。
     * 拱门位于 x=0、z=-70 附近，两脚分别落在 z=-79.5 和 z=-60.5 的草地。
     * 
     * @param x - 世界坐标 X
     * @param z - 世界坐标 Z
     * @returns 是否在拱门附近区域
     */
    private isNearFinishArch(x: number, z: number): boolean {
        // 拱门两脚横跨 z 从 -80 到 -60，x 方向厚度很小
        return Math.abs(x) < 2 && z >= -80 && z <= -60;
    }

    /**
     * 生成道路两侧石头
     * 
     * 使用 InstancedMesh 高效渲染灰色岩石：
     * - 使用二十面体几何体，呈现棱角分明的岩石外观
     * - 随机旋转和缩放，大小不一
     * - 颜色在深浅灰色之间变化
     */
    private createRoadsideRocks(): void {
        // 创建岩石几何体（二十面体，棱角分明）
        const rockGeometry = new THREE.IcosahedronGeometry(0.5, 0);
        
        // 创建岩石材质（基础白色，实际颜色由实例颜色覆盖）
        const rockMaterial = new THREE.MeshToonMaterial({
            color: 0xFFFFFF,        // 白色基础色，由实例颜色覆盖
        });
        
        // 创建 InstancedMesh
        const rockMesh = new THREE.InstancedMesh(
            rockGeometry,
            rockMaterial,
            this.roadsideRockCount
        );
        
        // 岩石颜色选项（深浅灰色）
        const rockColors = [
            new THREE.Color(0x9A9A9A),
            new THREE.Color(0x7D7D7D),
            new THREE.Color(0xAAAAAA),
            new THREE.Color(0x8A8A8A),
        ];
        
        // 实例颜色数组
        const instanceColors = new Float32Array(this.roadsideRockCount * 3);
        
        // 临时矩阵和向量
        const matrix = new THREE.Matrix4();
        const position = new THREE.Vector3();
        const quaternion = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        
        for (let i = 0; i < this.roadsideRockCount; i++) {
            // 获取道路一侧的随机位置
            const pos = this.getRoadsidePosition(7, 14);
            
            // 获取地形高度，岩石底部略微埋入地面
            const y = this.heightSampler(pos.x, pos.z);
            
            // 设置位置
            position.set(pos.x, y + 0.15, pos.z);
            
            // 随机旋转（三个轴方向轻微旋转，让岩石更自然）
            quaternion.setFromEuler(new THREE.Euler(
                Math.random() * 0.5 - 0.25,
                Math.random() * Math.PI * 2,
                Math.random() * 0.5 - 0.25
            ));
            
            // 随机缩放（0.4-1.2倍，形状略有差异）
            const s = 0.4 + Math.random() * 0.8;
            scale.set(s, s * (0.7 + Math.random() * 0.4), s);
            
            // 组合变换矩阵
            matrix.compose(position, quaternion, scale);
            rockMesh.setMatrixAt(i, matrix);
            
            // 随机选择岩石颜色
            const color = rockColors[Math.floor(Math.random() * rockColors.length)];
            instanceColors[i * 3] = color.r;
            instanceColors[i * 3 + 1] = color.g;
            instanceColors[i * 3 + 2] = color.b;
        }
        
        // 设置实例颜色属性
        rockMesh.instanceColor = new THREE.InstancedBufferAttribute(instanceColors, 3);
        
        // 添加到场景
        this.group.add(rockMesh);
    }

    /**
     * 生成道路两侧灌木丛
     * 
     * 使用 InstancedMesh 高效渲染深绿色球形灌木：
     * - 使用球体几何体，横向压扁形成灌木外观
     * - 随机缩放，大小不一
     * - 颜色在深绿色之间变化
     */
    private createRoadsideBushes(): void {
        // 创建灌木几何体（球体）
        const bushGeometry = new THREE.SphereGeometry(0.45, 10, 8);
        
        // 创建灌木材质（基础白色，实际颜色由实例颜色覆盖）
        const bushMaterial = new THREE.MeshToonMaterial({
            color: 0xFFFFFF,        // 白色基础色，由实例颜色覆盖
        });
        
        // 创建 InstancedMesh
        const bushMesh = new THREE.InstancedMesh(
            bushGeometry,
            bushMaterial,
            this.roadsideBushCount
        );
        
        // 灌木颜色选项（深绿色）
        const bushColors = [
            new THREE.Color(0x2E8B57),
            new THREE.Color(0x3D8B3D),
            new THREE.Color(0x4CAF50),
            new THREE.Color(0x388E3C),
        ];
        
        // 实例颜色数组
        const instanceColors = new Float32Array(this.roadsideBushCount * 3);
        
        // 临时矩阵和向量
        const matrix = new THREE.Matrix4();
        const position = new THREE.Vector3();
        const quaternion = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        
        for (let i = 0; i < this.roadsideBushCount; i++) {
            // 获取道路一侧的随机位置（紧贴道路边缘的草地带）
            const pos = this.getRoadsidePosition(6.8, 12);
            
            // 获取地形高度，灌木底部略微埋入地面
            const y = this.heightSampler(pos.x, pos.z);
            
            // 设置位置
            position.set(pos.x, y + 0.25, pos.z);
            
            // 随机旋转（绕Y轴）
            quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI * 2);
            
            // 随机缩放（0.8-1.6倍，横向略微压扁）
            const s = 0.8 + Math.random() * 0.8;
            scale.set(s, s * 0.75, s);
            
            // 组合变换矩阵
            matrix.compose(position, quaternion, scale);
            bushMesh.setMatrixAt(i, matrix);
            
            // 随机选择灌木颜色
            const color = bushColors[Math.floor(Math.random() * bushColors.length)];
            instanceColors[i * 3] = color.r;
            instanceColors[i * 3 + 1] = color.g;
            instanceColors[i * 3 + 2] = color.b;
        }
        
        // 设置实例颜色属性
        bushMesh.instanceColor = new THREE.InstancedBufferAttribute(instanceColors, 3);
        
        // 添加到场景
        this.group.add(bushMesh);
    }

    /**
     * 生成道路两侧蘑菇
     * 
     * 使用两个 InstancedMesh（菌柄 + 菌盖）高效渲染卡通蘑菇：
     * - 菌柄：白色圆柱
     * - 菌盖：红色圆锥
     * 两个网格共享相同的位置矩阵，形成完整的蘑菇造型。
     */
    private createRoadsideMushrooms(): void {
        // 生成蘑菇位置
        const mushroomPositions: { x: number; z: number; scale: number }[] = [];
        for (let i = 0; i < this.roadsideMushroomCount; i++) {
            const pos = this.getRoadsidePosition(7, 13);
            mushroomPositions.push({
                x: pos.x,
                z: pos.z,
                scale: 0.7 + Math.random() * 0.8,
            });
        }
        
        // 创建菌柄（白色圆柱）
        const stemGeometry = new THREE.CylinderGeometry(0.14, 0.18, 0.35, 8);
        const stemMaterial = new THREE.MeshToonMaterial({
            color: 0xFFF5E6,        // 米白色菌柄
        });
        const stemMesh = new THREE.InstancedMesh(
            stemGeometry,
            stemMaterial,
            this.roadsideMushroomCount
        );
        
        // 创建菌盖（红色圆锥）
        const capGeometry = new THREE.ConeGeometry(0.32, 0.28, 10);
        const capMaterial = new THREE.MeshToonMaterial({
            color: 0xFF4444,        // 鲜红色菌盖
        });
        const capMesh = new THREE.InstancedMesh(
            capGeometry,
            capMaterial,
            this.roadsideMushroomCount
        );
        
        // 菌盖顶部可点缀白色斑点
        // （这里使用简单纯色菌盖，保持简洁）
        
        const matrix = new THREE.Matrix4();
        const quaternion = new THREE.Quaternion();
        const scaleVec = new THREE.Vector3();
        
        mushroomPositions.forEach((p, i) => {
            // 获取地形高度
            const y = this.heightSampler(p.x, p.z);
            
            // 随机绕Y轴旋转
            quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI * 2);
            scaleVec.set(p.scale, p.scale, p.scale);
            
            // 菌柄矩阵（底部在地面上）
            matrix.compose(
                new THREE.Vector3(p.x, y + 0.175 * p.scale, p.z),
                quaternion,
                scaleVec
            );
            stemMesh.setMatrixAt(i, matrix);
            
            // 菌盖矩阵（位于菌柄顶部）
            matrix.compose(
                new THREE.Vector3(p.x, y + 0.32 * p.scale, p.z),
                quaternion,
                scaleVec
            );
            capMesh.setMatrixAt(i, matrix);
        });
        
        // 添加到场景
        this.group.add(stemMesh);
        this.group.add(capMesh);
    }

    /**
     * 生成道路两侧花朵
     * 
     * 使用 InstancedMesh 高效渲染彩色小花，密集分布在道路两侧。
     */
    private createRoadsideFlowers(): void {
        // 创建花朵几何体（小球体）
        const flowerGeometry = new THREE.SphereGeometry(0.15, 8, 6);
        
        // 创建花朵材质（基础白色，实际颜色由实例颜色覆盖）
        const flowerMaterial = new THREE.MeshToonMaterial({
            color: 0xFFFFFF,        // 白色基础色，由实例颜色覆盖
        });
        
        // 创建 InstancedMesh
        const flowerMesh = new THREE.InstancedMesh(
            flowerGeometry,
            flowerMaterial,
            this.roadsideFlowerCount
        );
        
        // 花朵颜色选项（鲜艳的颜色）
        const flowerColorOptions = [
            new THREE.Color(0xFF4444),  // 红色
            new THREE.Color(0xFFDD44),  // 黄色
            new THREE.Color(0xFF88CC),  // 粉色
            new THREE.Color(0xFFFFFF),  // 白色
            new THREE.Color(0xFF9944),  // 橙色
            new THREE.Color(0xAA66FF),  // 紫色
        ];
        
        // 实例颜色数组
        const instanceColors = new Float32Array(this.roadsideFlowerCount * 3);
        
        // 临时矩阵和向量
        const matrix = new THREE.Matrix4();
        const position = new THREE.Vector3();
        const quaternion = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        
        for (let i = 0; i < this.roadsideFlowerCount; i++) {
            // 获取道路一侧的随机位置（紧贴道路边缘）
            const pos = this.getRoadsidePosition(7, 12);
            
            // 获取地形高度，花朵略微高出地面
            const y = this.heightSampler(pos.x, pos.z);
            
            // 设置位置
            position.set(pos.x, y + 0.15, pos.z);
            
            // 随机旋转（绕Y轴）
            quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI * 2);
            
            // 随机缩放（0.8-1.3倍）
            const scaleFactor = 0.8 + Math.random() * 0.5;
            scale.set(scaleFactor, scaleFactor, scaleFactor);
            
            // 组合变换矩阵
            matrix.compose(position, quaternion, scale);
            flowerMesh.setMatrixAt(i, matrix);
            
            // 随机选择颜色
            const color = flowerColorOptions[Math.floor(Math.random() * flowerColorOptions.length)];
            instanceColors[i * 3] = color.r;
            instanceColors[i * 3 + 1] = color.g;
            instanceColors[i * 3 + 2] = color.b;
        }
        
        // 设置实例颜色属性
        flowerMesh.instanceColor = new THREE.InstancedBufferAttribute(instanceColors, 3);
        
        // 添加到场景
        this.group.add(flowerMesh);
    }

    /**
     * 生成道路两侧树木
     * 
     * 在道路两侧稍远处点缀更多树木，让赛道环境更丰富。
     * 使用与 createTrees() 相同的树木造型。
     */
    private createRoadsideTrees(): void {
        // 创建共用材质
        const trunkMaterial = new THREE.MeshToonMaterial({
            color: 0x8B4513,        // 棕色树干
        });
        
        const canopyMaterial = new THREE.MeshToonMaterial({
            color: 0x2E8B57,        // 海绿色树冠
        });
        
        // 遍历创建每棵道路旁树木
        for (let i = 0; i < this.roadsideTreeCount; i++) {
            // 获取道路一侧的随机位置（稍远处，不遮挡赛道视线）
            const pos = this.getRoadsidePosition(13, 25);
            
            // 获取地形高度
            const y = this.heightSampler(pos.x, pos.z);
            
            // 创建树木Group
            const treeGroup = new THREE.Group();
            
            // 创建树干（随机高度 2-3 单位）
            const trunkHeight = 2 + Math.random();
            const trunkGeometry = new THREE.CylinderGeometry(0.5, 0.6, trunkHeight, 8);
            const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
            trunk.position.y = trunkHeight / 2;
            treeGroup.add(trunk);
            
            // 创建树冠（随机半径 1.5-2.5 单位）
            const canopyRadius = 1.5 + Math.random();
            const canopyGeometry = new THREE.SphereGeometry(canopyRadius, 12, 10);
            const canopy = new THREE.Mesh(canopyGeometry, canopyMaterial);
            canopy.position.y = trunkHeight + canopyRadius * 0.6;
            canopy.scale.set(1, 0.8, 1);
            treeGroup.add(canopy);
            
            // 设置树木位置
            treeGroup.position.set(pos.x, y, pos.z);
            
            // 随机旋转树木
            treeGroup.rotation.y = Math.random() * Math.PI * 2;
            
            // 添加到场景
            this.group.add(treeGroup);
        }
    }

    /**
     * 生成道路两侧高草丛
     * 
     * 使用 InstancedMesh 高效渲染更高的草丛，密集分布在道路两侧，
     * 营造郁郁葱葱的路边环境。
     */
    private createRoadsideTallGrass(): void {
        // 创建高草丛几何体（更高更细的圆锥）
        const tallGrassGeometry = new THREE.ConeGeometry(0.12, 0.9, 6);
        
        // 创建高草丛材质（基础白色，实际颜色由实例颜色覆盖）
        const tallGrassMaterial = new THREE.MeshToonMaterial({
            color: 0xFFFFFF,        // 白色基础色，由实例颜色覆盖
        });
        
        // 创建 InstancedMesh
        const tallGrassMesh = new THREE.InstancedMesh(
            tallGrassGeometry,
            tallGrassMaterial,
            this.roadsideTallGrassCount
        );
        
        // 高草丛颜色选项（亮绿色和黄色）
        const tallGrassColors = [
            new THREE.Color(0x66CC44),
            new THREE.Color(0x88CC33),
            new THREE.Color(0x55AA33),
            new THREE.Color(0x99CC44),
        ];
        
        // 实例颜色数组
        const instanceColors = new Float32Array(this.roadsideTallGrassCount * 3);
        
        // 临时矩阵和向量
        const matrix = new THREE.Matrix4();
        const position = new THREE.Vector3();
        const quaternion = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        
        for (let i = 0; i < this.roadsideTallGrassCount; i++) {
            // 获取道路一侧的随机位置（紧贴道路边缘的草地带）
            const pos = this.getRoadsidePosition(6.8, 12);
            
            // 获取地形高度，高草丛底部在地面上
            const y = this.heightSampler(pos.x, pos.z);
            
            // 设置位置（偏移半个高度，让草丛底部在地面上）
            position.set(pos.x, y + 0.45, pos.z);
            
            // 随机旋转（绕Y轴）
            quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI * 2);
            
            // 随机缩放（0.8-1.5倍，轻微拉伸）
            const scaleFactor = 0.8 + Math.random() * 0.7;
            scale.set(scaleFactor, scaleFactor * (0.9 + Math.random() * 0.3), scaleFactor);
            
            // 组合变换矩阵
            matrix.compose(position, quaternion, scale);
            tallGrassMesh.setMatrixAt(i, matrix);
            
            // 随机选择颜色
            const color = tallGrassColors[Math.floor(Math.random() * tallGrassColors.length)];
            instanceColors[i * 3] = color.r;
            instanceColors[i * 3 + 1] = color.g;
            instanceColors[i * 3 + 2] = color.b;
        }
        
        // 设置实例颜色属性
        tallGrassMesh.instanceColor = new THREE.InstancedBufferAttribute(instanceColors, 3);
        
        // 添加到场景
        this.group.add(tallGrassMesh);
    }

    /**
     * 生成终点线看台建筑
     * 
     * 在终点直道（底部直道）南侧（赛道外侧）、终点线西侧（车辆冲刺终点前经过）创建看台建筑，
     * 面朝 +Z 方向（朝向赛道），用于观看终点线冲刺：
     * 1. 厚地基平台（加厚并沉入地面，适应坡地地形）
     * 2. 阶梯式观众席（5 层，颜色交替）
     * 3. 屋顶遮阳棚（彩色顶棚 + 支撑柱 + 白色边缘）
     * 4. 观众（InstancedMesh 彩色小人球体）
     * 5. 前缘栏杆和屋顶旗帜装饰
     */
    private createGrandstand(): void {
        // ===== 位置参数 =====
        // 看台位于终点直道（z=-70）南侧（赛道外侧）、终点线（x=0）西侧：
        // 道路边缘在 z=-76，草地带延伸至 z=-84，
        // 看台占据 z 从 -86（前缘）到 -97（后缘）的区域，
        // 中心 X 位于 -45，整体位于终点线前（车辆沿直道冲刺时先经过看台再冲线）。
        const centerX = this.grandstandCenterX;
        const length = this.grandstandLength;
        const halfLength = length / 2;
        const frontZ = this.grandstandFrontZ;
        const backZ = this.grandstandBackZ;
        const depth = frontZ - backZ;
        
        // 采样看台四角地形高度，取最高值 + 小余量作为基准高度，
        // 确保看台整体高于起伏地形，配合加厚地基沉入地面。
        const cornerHeights = [
            this.heightSampler(centerX - halfLength, frontZ),
            this.heightSampler(centerX + halfLength, frontZ),
            this.heightSampler(centerX - halfLength, backZ),
            this.heightSampler(centerX + halfLength, backZ)
        ];
        const groundY = Math.max(...cornerHeights) + 0.2;
        
        // ===== 厚地基平台（沉入地面） =====
        const foundationMat = new THREE.MeshToonMaterial({
            color: 0x999999,        // 灰色地基
        });
        const foundation = new THREE.Mesh(
            new THREE.BoxGeometry(length, 4.0, depth + 2),
            foundationMat
        );
        // 顶部与观众席底层平齐（groundY + 1.0），主体向下延伸 3 个单位沉入地面
        foundation.position.set(centerX, groundY - 1.0, (frontZ + backZ) / 2);
        this.group.add(foundation);
        
        // ===== 阶梯式观众席 =====
        const tierColors = [
            0xFF5555,   // 红色
            0xFFAA33,   // 橙色
            0x66CCFF,   // 蓝色
            0x66CC66,   // 绿色
            0xFFDD44,   // 黄色
        ];
        const rowCount = 5;
        const rowDepth = depth / rowCount;      // 每层深度
        const rowHeight = 1.4;                  // 每层高度差
        
        for (let i = 0; i < rowCount; i++) {
            // 第 0 层在最前（最低，靠近道路），最后一层在最后（最高）
            const rowZ = frontZ - (i + 0.5) * rowDepth;
            const rowY = groundY + 1.0 + i * rowHeight;
            
            const tierMat = new THREE.MeshToonMaterial({
                color: tierColors[i % tierColors.length],
            });
            const tier = new THREE.Mesh(
                new THREE.BoxGeometry(length, rowHeight, rowDepth),
                tierMat
            );
            tier.position.set(centerX, rowY + rowHeight / 2, rowZ);
            this.group.add(tier);
        }
        
        // ===== 屋顶遮阳棚（覆盖后缘最高处） =====
        // 屋顶高度在最高排观众之上留出 1.5 单位净空
        const roofY = groundY + 1.0 + rowCount * rowHeight + 1.5;
        const roofDepth = depth * 0.45;
        
        // 屋顶主体
        const roofMat = new THREE.MeshToonMaterial({
            color: 0x3388FF,        // 亮蓝色顶棚
        });
        const roof = new THREE.Mesh(
            new THREE.BoxGeometry(length + 4, 0.4, roofDepth),
            roofMat
        );
        roof.position.set(centerX, roofY, backZ + roofDepth / 2);
        this.group.add(roof);
        
        // 屋顶前缘白色装饰条
        const roofEdgeMat = new THREE.MeshToonMaterial({
            color: 0xFFFFFF,        // 白色边缘
        });
        const roofEdge = new THREE.Mesh(
            new THREE.BoxGeometry(length + 4, 0.3, 0.6),
            roofEdgeMat
        );
        roofEdge.position.set(centerX, roofY - 0.35, backZ + roofDepth - 0.35);
        this.group.add(roofEdge);
        
        // 屋顶支撑柱（沿屋顶前缘和后缘分布）
        const pillarMat = new THREE.MeshToonMaterial({
            color: 0xDDDDDD,        // 浅灰色柱子
        });
        const pillarSpacing = 6;
        const pillarCount = Math.max(2, Math.floor(length / pillarSpacing));
        const pillarHeight = roofY - (groundY + 1.0);
        
        for (let i = 0; i < pillarCount; i++) {
            const px = centerX - halfLength + 2 + (i / (pillarCount - 1)) * (length - 4);
            
            // 后缘支撑柱
            const backPillar = new THREE.Mesh(
                new THREE.BoxGeometry(0.5, pillarHeight, 0.5),
                pillarMat
            );
            backPillar.position.set(px, groundY + 1.0 + pillarHeight / 2, backZ + 0.4);
            this.group.add(backPillar);
            
            // 前缘支撑柱
            const frontPillar = new THREE.Mesh(
                new THREE.BoxGeometry(0.5, pillarHeight, 0.5),
                pillarMat
            );
            frontPillar.position.set(px, groundY + 1.0 + pillarHeight / 2, backZ + roofDepth - 0.4);
            this.group.add(frontPillar);
        }
        
        // ===== 前缘栏杆（面向道路一侧） =====
        const railMat = new THREE.MeshToonMaterial({
            color: 0xFFD700,        // 金色栏杆
        });
        const rail = new THREE.Mesh(
            new THREE.BoxGeometry(length, 0.15, 0.15),
            railMat
        );
        rail.position.set(centerX, groundY + 1.0 + 0.9, frontZ + 0.8);
        this.group.add(rail);
        
        // ===== 观众（彩色小人球体） =====
        const spectatorCount = 100;
        const spectatorGeometry = new THREE.SphereGeometry(0.25, 8, 6);
        const spectatorMaterial = new THREE.MeshToonMaterial({
            color: 0xFFFFFF,        // 白色基础色，由实例颜色覆盖
        });
        const spectatorMesh = new THREE.InstancedMesh(
            spectatorGeometry,
            spectatorMaterial,
            spectatorCount
        );
        
        const spectatorColors = [
            new THREE.Color(0xFF6666),  // 红色
            new THREE.Color(0xFFDD44),  // 黄色
            new THREE.Color(0x66CCFF),  // 蓝色
            new THREE.Color(0x66CC66),  // 绿色
            new THREE.Color(0xFF88CC),  // 粉色
            new THREE.Color(0xAA66FF),  // 紫色
            new THREE.Color(0xFFFFFF),  // 白色
            new THREE.Color(0xFFAA44),  // 橙色
        ];
        
        const instanceColors = new Float32Array(spectatorCount * 3);
        const matrix = new THREE.Matrix4();
        const position = new THREE.Vector3();
        const quaternion = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        const color = new THREE.Color();
        
        for (let i = 0; i < spectatorCount; i++) {
            // 随机选择一层观众席
            const rowIndex = Math.floor(Math.random() * rowCount);
            // 观众坐在本层台阶靠前位置（远离下一级台阶的立板）
            const rowZ = frontZ - (rowIndex + 0.4) * rowDepth;
            const seatX = centerX - halfLength + 1 + Math.random() * (length - 2);
            // 观众坐在本层台阶顶面上方
            const seatY = groundY + 1.0 + (rowIndex + 1) * rowHeight + 0.25;
            
            position.set(seatX, seatY, rowZ);
            quaternion.identity();
            const s = 0.7 + Math.random() * 0.6;
            scale.set(s, s, s);
            matrix.compose(position, quaternion, scale);
            spectatorMesh.setMatrixAt(i, matrix);
            
            color.copy(spectatorColors[Math.floor(Math.random() * spectatorColors.length)]);
            instanceColors[i * 3] = color.r;
            instanceColors[i * 3 + 1] = color.g;
            instanceColors[i * 3 + 2] = color.b;
        }
        
        spectatorMesh.instanceColor = new THREE.InstancedBufferAttribute(instanceColors, 3);
        this.group.add(spectatorMesh);
        
        // ===== 屋顶旗帜装饰 =====
        const flagPoleMat = new THREE.MeshToonMaterial({
            color: 0xFFFFFF,        // 白色旗杆
        });
        const flagMat = new THREE.MeshToonMaterial({
            color: 0xFFDD44,        // 黄色三角旗
        });
        const flagCount = 7;
        
        for (let i = 0; i < flagCount; i++) {
            const fx = centerX - halfLength + 3 + (i / (flagCount - 1)) * (length - 6);
            
            // 旗杆
            const pole = new THREE.Mesh(
                new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6),
                flagPoleMat
            );
            pole.position.set(fx, roofY + 1.1, backZ + 0.5);
            this.group.add(pole);
            
            // 三角旗（圆锥，尖端朝下）
            const flag = new THREE.Mesh(
                new THREE.ConeGeometry(0.5, 0.35, 4),
                flagMat
            );
            flag.position.set(fx, roofY + 1.9, backZ + 0.5);
            flag.rotation.x = Math.PI;
            this.group.add(flag);
        }
    }

    /**
     * 生成终点线彩虹充气拱门
     * 
     * 在终点线位置创建色彩缤纷的半环充气拱门：
     * - 由 5 条嵌套的半环（半圆环）组成，颜色为彩虹色（红橙黄绿蓝）
     * - 拱门整体放大，横跨道路且两脚落在道路外侧草地，不遮挡道路
     * - 最内层半环半径仍大于道路半宽 + 管径，保证任何充气环都不占用路面
     * - 使用半圆 TorusGeometry 制作充气环的圆润管状造型
     * - 底部两脚落在地面，拱顶最高处约 9.5 单位，空间宽敞
     */
    private createFinishArch(): void {
        // ===== 位置参数 =====
        // 终点线位于赛道插值点第一个点（x=0, z=-70），横跨道路宽度
        const archCenterX = 0;
        const archCenterZ = -70;
        
        // 彩虹颜色（外到内：红橙黄绿蓝）
        const archColors = [
            0xFF4444,   // 红色（最外层）
            0xFF8800,   // 橙色
            0xFFDD00,   // 黄色
            0x44CC44,   // 绿色
            0x4499FF,   // 蓝色（最内层）
        ];
        
        // 拱门参数（道路半宽 6，两脚必须落在道路外侧）
        const outerRadius = 9.5;        // 最外层半环半径（两脚在道路外约 3.5 单位）
        const minRadius = 6.8;          // 最内层半环半径下限（管径内缘仍超出道路边缘）
        const ringTube = 0.45;          // 充气环管状半径
        const ringCount = archColors.length;
        const ringSpacing = (outerRadius - minRadius) / (ringCount - 1);
        
        // 采样拱门两脚的地形高度，取最低值作为拱门基准高度，
        // 让两脚都埋入地面（坡地上也不会悬空），充气环看起来扎根地面
        const groundY = Math.min(
            this.heightSampler(archCenterX, archCenterZ - outerRadius),
            this.heightSampler(archCenterX, archCenterZ + outerRadius)
        );
        
        // 创建 5 条彩虹半环
        for (let i = 0; i < ringCount; i++) {
            // 半环半径从外到内递减
            const radius = outerRadius - i * ringSpacing;
            
            // 半环几何体：半圆 TorusGeometry（弧长 Math.PI）
            const geometry = new THREE.TorusGeometry(radius, ringTube, 8, 48, Math.PI);
            
            // 充气塑料质感（光滑略反光）
            const material = new THREE.MeshStandardMaterial({
                color: archColors[i],
                roughness: 0.3,
                metalness: 0.1,
                emissive: archColors[i],
                emissiveIntensity: 0.15,    // 轻微自发光，色彩更鲜艳
            });
            
            const mesh = new THREE.Mesh(geometry, material);
            
            // 默认 Torus 位于 XY 平面，绕 Y 轴旋转 90° 后
            // 半环落在 ZY 平面：两脚横跨 Z 方向（道路宽度），拱顶朝上
            mesh.rotation.y = Math.PI / 2;
            mesh.position.set(archCenterX, groundY, archCenterZ);
            this.group.add(mesh);
        }
        
        // ===== 拱门顶部文字横幅（"SUITY Agentic"） =====
        // 创建画布绘制文字，生成纹理应用到透明平面，
        // 横幅位于拱顶上方，面向 ±X（车辆冲刺方向），双面可见
        const bannerCanvas = document.createElement('canvas');
        bannerCanvas.width = 1024;
        bannerCanvas.height = 192;
        const ctx = bannerCanvas.getContext('2d');
        if (ctx) {
            // 清空画布（透明背景）
            ctx.clearRect(0, 0, bannerCanvas.width, bannerCanvas.height);
            
            // 文字居中绘制
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = '900 110px Arial, Helvetica, sans-serif';
            ctx.lineJoin = 'round';
            
            // 黑色粗描边 + 白色填充，在任何背景上都清晰可读
            ctx.lineWidth = 22;
            ctx.strokeStyle = '#202020';
            ctx.strokeText('SUITY Agentic', bannerCanvas.width / 2, bannerCanvas.height / 2);
            ctx.fillStyle = '#FFFFFF';
            ctx.fillText('SUITY Agentic', bannerCanvas.width / 2, bannerCanvas.height / 2);
        }
        
        // 创建文字纹理
        const textTexture = new THREE.CanvasTexture(bannerCanvas);
        this.finishArchTextTexture = textTexture;
        textTexture.anisotropy = 4;
        
        // 横幅尺寸（沿 Z 方向横跨拱顶，比例与画布一致）
        const bannerWidth = 11.0;
        const bannerHeight = bannerWidth * bannerCanvas.height / bannerCanvas.width;
        
        const bannerMat = new THREE.MeshBasicMaterial({
            map: textTexture,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false,
        });
        const banner = new THREE.Mesh(
            new THREE.PlaneGeometry(bannerWidth, bannerHeight),
            bannerMat
        );
        
        // 旋转使横幅平面朝 ±X（垂直拱门平面）。
        // 在 π/2 基础上再旋转 180°（变为 3π/2），修正文字镜像翻转，
        // 使横幅正面朝向车辆冲刺而来的方向（-X 侧）
        banner.rotation.y = Math.PI * 1.5;
        
        // 横幅上边缘贴住彩虹底部，并向前（-X 方向，朝向冲刺而来车辆）偏移，
        // 让文字位于彩虹前方，避免与充气环在同一平面而互相遮挡
        banner.position.set(
            archCenterX - 1.2,
            groundY + 5.8,
            archCenterZ
        );
        this.group.add(banner);
    }

    /**
     * 生成草丛
     * 
     * 创建 250 个草丛，使用 InstancedMesh 高效渲染：
     * - 每个草丛是一个小圆锥（半径0.15，高度0.5）
     * - 随机旋转，让草丛看起来自然
     * - 颜色在明亮的绿色和黄色之间变化
     * - 使用实例颜色（instanceColor）实现每个实例不同颜色
     * - 草丛位置远离赛道，避免生成在道路上
     */
    private createGrass(): void {
        // 创建草丛几何体（小圆锥）
        const grassGeometry = new THREE.ConeGeometry(0.15, 0.5, 6);
        
        // 创建草丛材质（基础绿色，实际颜色由实例颜色覆盖）
                const grassMaterial = new THREE.MeshToonMaterial({
            color: 0xFFFFFF,        // 白色基础色，由实例颜色覆盖
        });
        
        // 创建 InstancedMesh
        const grassMesh = new THREE.InstancedMesh(
            grassGeometry,
            grassMaterial,
            this.grassCount
        );
        
        // 创建实例颜色数组
        const grassColors = new Float32Array(this.grassCount * 3);
        
        // 临时矩阵和颜色对象
        const matrix = new THREE.Matrix4();
        const position = new THREE.Vector3();
        const quaternion = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        const color = new THREE.Color();
        
        // 定义草丛颜色范围（明亮的绿色和黄色）
        const grassColorOptions = [
            new THREE.Color(0x66CC44),  // 亮绿色
            new THREE.Color(0x88CC33),  // 黄绿色
            new THREE.Color(0x55AA33),  // 深绿色
            new THREE.Color(0x99CC44),  // 浅绿色
            new THREE.Color(0x77CC55),  // 鲜绿色
            new THREE.Color(0xCCDD44),  // 黄绿色
        ];
        
        // 遍历创建每个草丛实例
        for (let i = 0; i < this.grassCount; i++) {
            // 随机生成草丛位置（远离赛道，避免生成在道路上）
            const grassPosition = this.getOffTrackPosition(this.grassPlacementRange);
            const x = grassPosition.x;
            const z = grassPosition.z;
            
            // 获取地形高度
            const y = this.heightSampler(x, z);
            
            // 设置位置
            position.set(x, y + 0.25, z);  // 偏移半个高度，让草丛底部在地面上
            
            // 随机旋转（绕Y轴）
            quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI * 2);
            
            // 随机缩放（0.8-1.5倍）
            const scaleFactor = 0.8 + Math.random() * 0.7;
            scale.set(scaleFactor, scaleFactor * (0.8 + Math.random() * 0.4), scaleFactor);
            
            // 组合变换矩阵
            matrix.compose(position, quaternion, scale);
            
            // 设置实例矩阵
            grassMesh.setMatrixAt(i, matrix);
            
            // 随机选择颜色
            const randomColor = grassColorOptions[Math.floor(Math.random() * grassColorOptions.length)];
            
            // 轻微随机颜色变化
            color.copy(randomColor);
            color.offsetHSL(0, (Math.random() - 0.5) * 0.1, (Math.random() - 0.5) * 0.1);
            
            // 存储实例颜色
            grassColors[i * 3] = color.r;
            grassColors[i * 3 + 1] = color.g;
            grassColors[i * 3 + 2] = color.b;
        }
        
        // 设置实例颜色属性
        grassMesh.instanceColor = new THREE.InstancedBufferAttribute(grassColors, 3);
        
        // 将草丛添加到场景
        this.group.add(grassMesh);
    }

    /**
     * 生成花朵
     * 
     * 创建 40 朵小花，使用 InstancedMesh 高效渲染：
     * - 每朵花是一个小球体（半径0.15）
     * - 颜色：红色、黄色、粉色、白色
     * - 花朵略微高出地面
     * - 花朵位置远离赛道，避免生成在道路上
     */
    private createFlowers(): void {
        // 创建花朵几何体（小球体）
        const flowerGeometry = new THREE.SphereGeometry(0.15, 8, 6);
        
        // 创建花朵材质（基础白色，实际颜色由实例颜色覆盖）
                const flowerMaterial = new THREE.MeshToonMaterial({
            color: 0xFFFFFF,        // 白色基础色，由实例颜色覆盖
        });
        
        // 创建 InstancedMesh
        const flowerMesh = new THREE.InstancedMesh(
            flowerGeometry,
            flowerMaterial,
            this.flowerCount
        );
        
        // 创建实例颜色数组
        const flowerColors = new Float32Array(this.flowerCount * 3);
        
        // 临时矩阵和颜色对象
        const matrix = new THREE.Matrix4();
        const position = new THREE.Vector3();
        const quaternion = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        const color = new THREE.Color();
        
        // 定义花朵颜色选项（红色、黄色、粉色、白色）
        const flowerColorOptions = [
            new THREE.Color(0xFF4444),  // 红色
            new THREE.Color(0xFFDD44),  // 黄色
            new THREE.Color(0xFF88CC),  // 粉色
            new THREE.Color(0xFFFFFF),  // 白色
        ];
        
        // 遍历创建每朵花
        for (let i = 0; i < this.flowerCount; i++) {
            // 随机生成花朵位置（远离赛道，避免生成在道路上）
            const flowerPosition = this.getOffTrackPosition(this.flowerPlacementRange);
            const x = flowerPosition.x;
            const z = flowerPosition.z;
            
            // 获取地形高度
            const y = this.heightSampler(x, z);
            
            // 设置位置（花朵略微高出地面）
            position.set(x, y + 0.15, z);
            
            // 随机旋转（绕Y轴）
            quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI * 2);
            
            // 随机缩放（0.8-1.3倍）
            const scaleFactor = 0.8 + Math.random() * 0.5;
            scale.set(scaleFactor, scaleFactor, scaleFactor);
            
            // 组合变换矩阵
            matrix.compose(position, quaternion, scale);
            
            // 设置实例矩阵
            flowerMesh.setMatrixAt(i, matrix);
            
            // 随机选择颜色
            const randomColor = flowerColorOptions[Math.floor(Math.random() * flowerColorOptions.length)];
            
            // 存储实例颜色
            flowerColors[i * 3] = randomColor.r;
            flowerColors[i * 3 + 1] = randomColor.g;
            flowerColors[i * 3 + 2] = randomColor.b;
        }
        
        // 设置实例颜色属性
        flowerMesh.instanceColor = new THREE.InstancedBufferAttribute(flowerColors, 3);
        
        // 将花朵添加到场景
        this.group.add(flowerMesh);
    }

    /**
     * 更新云朵漂移
     * 
     * 在每一帧调用，更新所有云朵的位置：
     * 1. 根据漂移方向和速度移动云朵（水平方向）
     * 2. 重新采样地形高度，让云朵始终贴近地形/水平线（摄像机可见）
     * 3. 如果云朵超出边界，回绕到另一侧
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    public update(deltaTime: number): void {
        // 防御性检查：如果 deltaTime 为 0 或负数，跳过更新
        if (deltaTime <= 0) {
            return;
        }
        
        // 遍历所有云朵
        for (const cloud of this.clouds) {
            // 获取云朵当前位置
            const position = cloud.mesh.position;
            
            // 根据漂移方向和速度移动云朵（水平方向）
            position.x += cloud.direction.x * cloud.speed * deltaTime;
            position.z += cloud.direction.z * cloud.speed * deltaTime;
            
            // 云朵始终贴近地形：Y = 当前地形高度 + 距地面高度，
            // 保证云朵随地形起伏保持在水平线附近，摄像机始终可见
            position.y = this.heightSampler(position.x, position.z) + cloud.heightAboveTerrain;
            
            // ===== 边界回绕 =====
            // 如果云朵超出X轴边界，回绕到另一侧
            if (position.x < this.cloudBounds.minX) {
                position.x = this.cloudBounds.maxX;
            } else if (position.x > this.cloudBounds.maxX) {
                position.x = this.cloudBounds.minX;
            }
            
            // 如果云朵超出Z轴边界，回绕到另一侧
            if (position.z < this.cloudBounds.minZ) {
                position.z = this.cloudBounds.maxZ;
            } else if (position.z > this.cloudBounds.maxZ) {
                position.z = this.cloudBounds.minZ;
            }
        }
    }

    /**
     * 获取装饰物的根节点（THREE.Group）
     * 
     * 用于添加到 Three.js 场景中
     * 
     * @returns {THREE.Group} 装饰物的 Group 对象
     */
    public get mesh(): THREE.Group {
        return this.group;
    }

    /**
     * 清理方法
     * 
     * 在游戏销毁或需要移除装饰物时调用。
     * 释放所有 GPU 资源。
     */
    public dispose(): void {
        // 遍历Group的所有子对象
        this.group.traverse((child) => {
            // 如果是网格（Mesh）
            if (child instanceof THREE.Mesh) {
                // 清理几何体
                child.geometry.dispose();
                
                // 清理材质（可能是数组或单个材质）
                if (Array.isArray(child.material)) {
                    // 如果是材质数组，遍历清理
                    for (const material of child.material) {
                        material.dispose();
                    }
                } else {
                    // 如果是单个材质，直接清理
                    child.material.dispose();
                }
            }
            
                        // 如果是 InstancedMesh，需要额外清理实例颜色属性
            if (child instanceof THREE.InstancedMesh) {
                // InstancedMesh.dispose() 会清理 instanceColor 和 instanceMatrix 等所有 GPU 资源
                child.dispose();
            }
        });
        
        // 清理拱门文字纹理
        if (this.finishArchTextTexture) {
            this.finishArchTextTexture.dispose();
            this.finishArchTextTexture = null;
        }
        
        // 清空云朵数组
        this.clouds = [];
        
        // 清空Group
        this.group.clear();
    }
}