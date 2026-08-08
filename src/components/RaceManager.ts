/**
 * RaceManager.ts
 * 
 * 比赛状态管理类 - 负责管理圈数计数、比赛计时、排名跟踪、终点线穿越检测和比赛完成
 * 
  * 本类实现了 Phase 8 的核心功能：
 * 1. 终点线穿越检测（带方向检查）
 * 2. 0.5 秒圈数冷却时间，防止重复计数
 * 3. 圈数计数器（3 圈制）
 * 4. 比赛计时器（支持暂停/恢复，用于倒计时和暂停状态）
 * 5. 排名跟踪（1-4 名）
 * 6. 比赛完成检测
 * 
 * 设计考虑：
 * - 使用 Map 存储每个赛车手的独立状态（圈数、冷却时间、上一帧位置）
 * - 终点线位置和前进方向在构造函数中计算一次，避免每帧重复计算
 * - 使用点积判断穿越方向，确保只有正确方向穿越才计圈
 * - 横向距离检查确保赛车手确实在赛道上穿越终点线
 * - 回调函数用于视觉反馈（圈数完成横幅、比赛完成结果）
 * - 所有注释使用中文，符合项目规范
 */

import { Track } from './Track';
import { Kart } from './Kart';
import * as THREE from 'three';

/**
 * 赛车手状态接口
 * 
 * 存储每个赛车手的独立比赛状态：
 * - lapCount：当前圈数（从 1 开始）
 * - previousPosition：上一帧位置（用于检测终点线穿越）
 * - lapCooldownTimer：圈数冷却计时器（防止重复计数）
 * - trackProgress：当前圈内的赛道进度（0-1）
 */
interface RacerState {
    /** 当前圈数（从 1 开始，完成 3 圈后比赛结束） */
    lapCount: number;
    
    /** 是否已越过起跑线（完成比赛开始的第一次正向穿越）
     *  赛车手从起跑线出发，第一次正向穿越终点线是比赛开始，
     *  不计入圈数；该标志置 true 后，后续穿越才开始计圈 */
    hasStarted: boolean;
    
    /** 上一帧位置（用于检测终点线穿越） */
    previousPosition: THREE.Vector3;
    
    /** 圈数冷却计时器（秒）- 防止重复计数 */
    lapCooldownTimer: number;
    
    /** 当前圈内的赛道进度（0-1） */
    trackProgress: number;
}

/**
 * 比赛状态管理类
 * 
 * 负责：
 * - 管理所有赛车手的圈数计数
 * - 检测终点线穿越（带方向检查）
 * - 管理比赛计时器
 * - 计算排名（基于总进度）
 * - 检测比赛完成（玩家完成 3 圈）
 * - 提供回调函数用于视觉反馈
 * 
 * 使用方法：
 * 1. 创建实例：new RaceManager(track, racers)
 * 2. 每帧调用：update(deltaTime)
 * 3. 通过 getter 方法获取比赛状态
 * 4. 设置回调函数：onLapCompleted、onRaceCompleted
 */
export class RaceManager {
    /** 赛道实例 - 用于获取终点线位置和赛道进度 */
    private track: Track;
    
    /** 所有赛车手数组（玩家 + AI） */
    private racers: Kart[];
    
    /** 赛车手状态映射 - 存储每个赛车手的独立比赛状态 */
    private racerStates: Map<Kart, RacerState> = new Map();
    
        /** 比赛计时器（秒）- 从比赛开始累计 */
    private raceTime: number = 0;
    
    /** 计时器运行标志 - 控制比赛计时器是否累计
     *  当为 false 时（倒计时 COUNTDOWN 状态或暂停 PAUSED 状态），
     *  比赛计时器暂停累计，确保比赛时间只在真正比赛时流逝
     *  由 Game.ts 通过 setRunning() 方法控制 */
    private running: boolean = true;
    
    /** 比赛是否完成 - 玩家完成 3 圈后设为 true */
    private raceComplete: boolean = false;
    
    /** 最终时间（秒）- 比赛完成时记录 */
    private finalTime: number = 0;
    
    /** 玩家卡丁车引用 - 用于判断比赛完成 */
    private playerKart: Kart;
    
    /** 终点线中心位置 - 从赛道插值点获取 */
    private finishLineCenter: THREE.Vector3;
    
    /** 终点线前进方向 - 从赛道切线计算 */
    private finishLineForward: THREE.Vector3;
    
    /** 终点线横向法线方向 - 横跨道路的方向 */
    private finishLineNormal: THREE.Vector3;
    
    /** 圈数冷却时间（秒）- 防止重复计数 */
    private readonly lapCooldownDuration: number = 0.5;
    
    /** 总圈数 - 3 圈制 */
    private readonly totalLaps: number = 3;
    
    /** 圈数完成回调 - 当赛车手完成一圈时触发 */
    public onLapCompleted: ((kart: Kart, lap: number, totalLaps: number) => void) | null = null;
    
    /** 比赛完成回调 - 当玩家完成所有圈数时触发 */
    public onRaceCompleted: ((finalTime: number, playerRank: number) => void) | null = null;

    /**
     * 构造函数
     * 
     * 初始化比赛状态：
     * 1. 保存赛道和赛车手引用
     * 2. 计算终点线位置和方向
     * 3. 初始化每个赛车手的比赛状态
     * 4. 识别玩家卡丁车（第一个传入的赛车手）
     * 
     * @param track - 赛道实例
     * @param racers - 所有赛车手数组（第一个为玩家）
     */
    constructor(track: Track, racers: Kart[]) {
        // 保存赛道和赛车手引用
        this.track = track;
        this.racers = racers;
        
        // 玩家卡丁车为第一个传入的赛车手
        // 在 Game.ts 中，玩家卡丁车首先注册，AI 随后注册
        this.playerKart = racers[0];
        
        // ===== 计算终点线位置和方向 =====
        // 终点线位于赛道插值点的第一个点（起点位置）
        // 获取插值点数组
        const interpolatedPoints = track.getInterpolatedPoints();
        
        // 终点线中心 = 第一个插值点
        this.finishLineCenter = interpolatedPoints[0].clone();
        
        // 终点线前进方向 = 从第一个插值点到第二个插值点的切线方向
        // 这是赛道在终点线处的行驶方向
        const tangent = new THREE.Vector3(
            interpolatedPoints[1].x - interpolatedPoints[0].x,
            0,
            interpolatedPoints[1].z - interpolatedPoints[0].z
        ).normalize();
        this.finishLineForward = tangent;
        
        // 终点线横向法线方向 = 切线在 XZ 平面的垂直方向
        // 用于计算赛车手到终点线中心的横向距离
        this.finishLineNormal = new THREE.Vector3(
            -tangent.z,
            0,
            tangent.x
        );
        
        // ===== 初始化每个赛车手的比赛状态 =====
        for (const racer of racers) {
            // 创建赛车手状态
            const state: RacerState = {
                // 赛车手从终点线出发，所以圈数从 1 开始
                // 他们需要再穿越终点线 2 次才能完成 3 圈
                lapCount: 1,
                
                // 尚未越过起跑线：比赛开始后的第一次正向穿越终点线不计圈
                hasStarted: false,
                
                // 记录初始位置作为上一帧位置
                previousPosition: racer.position,
                
                // 冷却时间初始为 0（可以立即检测穿越）
                lapCooldownTimer: 0,
                
                // 初始进度为 0
                trackProgress: 0,
            };
            
            // 存储赛车手状态
            this.racerStates.set(racer, state);
        }
    }

        /**
     * 设置计时器运行状态
     * 
     * 控制比赛计时器是否累计时间。
     * 由 Game.ts 在以下场景调用：
     * - 倒计时（COUNTDOWN）状态：传入 false，暂停计时器
     * - 暂停（PAUSED）状态：传入 false，暂停计时器
     * - 恢复比赛（RACING）状态：传入 true，恢复计时器
     * 
     * 这样确保比赛时间只在真正比赛时流逝，
     * 倒计时和暂停期间的时间不会计入比赛成绩。
     * 
     * @param running - true 表示计时器运行（累计时间），false 表示暂停（不累计时间）
     */
        public setRunning(running: boolean): void {
        // 设置计时器运行标志
        this.running = running;
    }

    /**
     * 重置比赛状态
     * 
     * 用于比赛重启功能，将整个比赛状态完全重置到初始状态：
     * 1. 重置比赛计时器为 0（比赛时间从零开始）
     * 2. 重置比赛完成标志为 false（比赛未完成）
     * 3. 重置最终时间为 0（尚未记录最终时间）
     * 4. 暂停计时器运行（running = false），确保在倒计时（COUNTDOWN）
     *    或开始界面（START）期间比赛时间不会流逝，
     *    直到 Game.ts 调用 setRunning(true) 才恢复计时
     * 5. 重新初始化每个赛车手的比赛状态：
     *    - lapCount = 1：所有赛车手从第 1 圈开始
     *    - previousPosition = racer.position：将当前位置作为上一帧位置，
     *      避免重置后第一帧因位置突变而误判终点线穿越
     *    - lapCooldownTimer = 0：清除冷却时间，允许立即检测终点线穿越
     *    - trackProgress = 0：当前圈内进度从 0 开始
     * 
     * 调用场景：
     * - 玩家在暂停（PAUSED）状态按 R 键重启比赛
     * - 玩家在结果（RESULTS）状态按 R 键返回开始界面
     * - 玩家在开始（START）界面按 Enter 键开始新比赛
     * 
     * 注意：此方法只重置比赛逻辑状态，不重置赛车位置、
     * 道具状态或视觉状态，这些由 Game.ts 负责处理。
     */
    public reset(): void {
        // ===== 第一步：重置比赛计时器 =====
        // 将比赛时间归零，确保新比赛从 0 秒开始计时
        this.raceTime = 0;
        
        // ===== 第二步：重置比赛完成标志 =====
        // 将比赛完成标志设为 false，表示比赛尚未完成
        this.raceComplete = false;
        
        // ===== 第三步：重置最终时间 =====
        // 将最终时间归零，因为比赛尚未完成，没有最终时间记录
        this.finalTime = 0;
        
        // ===== 第四步：暂停计时器运行 =====
        // 将 running 设为 false，使比赛计时器暂停累计。
        // 这样在倒计时（COUNTDOWN）或开始界面（START）期间，
        // 比赛时间不会流逝，直到 Game.ts 调用 setRunning(true) 才恢复计时。
        // 这确保比赛时间只在真正比赛（RACING）时流逝。
        this.running = false;
        
        // ===== 第五步：重新初始化每个赛车手的比赛状态 =====
        // 遍历所有赛车手（玩家 + AI），重置他们的比赛状态
        for (const racer of this.racers) {
            // 创建新的赛车手状态对象
            const state: RacerState = {
                // 圈数从 1 开始：所有赛车手从起点出发，
                // 需要再穿越终点线 2 次才能完成 3 圈
                lapCount: 1,
                
                // 尚未越过起跑线：比赛开始后的第一次正向穿越终点线不计圈
                hasStarted: false,
                
                // 将赛车手当前位置作为上一帧位置：
                // 这样重置后第一帧的终点线穿越检测会基于当前位置，
                // 避免因位置突变而误判穿越终点线
                previousPosition: racer.position,
                
                // 冷却时间初始为 0：允许立即检测终点线穿越，
                // 因为赛车手在起点线前，不会立即穿越终点线
                lapCooldownTimer: 0,
                
                // 当前圈内进度从 0 开始：表示赛车手刚进入第 1 圈
                trackProgress: 0,
            };
            
            // 使用新的状态替换赛车手原有的状态
            // Map.set() 会覆盖已存在的键值对，确保状态完全重置
            this.racerStates.set(racer, state);
        }
        
        // 输出日志，便于调试
        console.log('[RaceManager] 比赛状态已重置，所有赛车手回到第 1 圈');
    }

    /**
     * 更新比赛状态
     * 
     * 每帧调用，处理：
     * 1. 更新比赛计时器（如果计时器运行中且比赛未完成）
     * 2. 检测每个赛车手的终点线穿越
     * 3. 更新每个赛车手的赛道进度
     * 4. 重新计算排名
     * 5. 检查比赛是否完成
     * 
     * @param deltaTime - 帧间隔时间（秒）
     */
    public update(deltaTime: number): void {
        // 防御性检查：如果 deltaTime 为 0 或负数，跳过更新
        if (deltaTime <= 0) {
            return;
        }
        
                // ===== 第一步：更新比赛计时器 =====
        // 仅当计时器运行中且比赛未完成时，计时器才持续累计
        // running 标志由 Game.ts 控制：
        // - 倒计时（COUNTDOWN）状态：running = false，计时器不累计
        // - 暂停（PAUSED）状态：running = false，计时器不累计
        // - 正常比赛（RACING）状态：running = true，计时器正常累计
        if (this.running && !this.raceComplete) {
            this.raceTime += deltaTime;
        }
        
        // ===== 第二步：检测终点线穿越 =====
        // 遍历所有赛车手，检测终点线穿越
        for (const racer of this.racers) {
            // 获取赛车手状态
            const state = this.racerStates.get(racer);
            
            // 防御性检查：如果状态不存在，跳过
            if (!state) {
                continue;
            }
            
            // 检测终点线穿越
            this.checkFinishLineCrossing(racer, state, deltaTime);
            
            // 更新赛道进度
            this.updateTrackProgress(racer, state);
        }
        
        // ===== 第三步：检查比赛是否完成 =====
        // 检查玩家是否完成了所有圈数
        this.checkRaceCompletion();
    }

    /**
     * 检测终点线穿越
     * 
     * 使用平面穿越检测算法：
     * 1. 计算赛车手上一帧位置和当前位置相对于终点线平面的位置
     * 2. 如果上一帧在平面后方且当前帧在平面前方，则穿越了终点线
     * 3. 检查穿越方向是否正确（沿赛道前进方向）
     * 4. 检查赛车手是否在道路宽度范围内
     * 5. 应用冷却时间防止重复计数
     * 
     * 平面定义：
     * - 平面中心：终点线中心位置
     * - 平面法线：终点线前进方向（赛道切线方向）
     * - 点 P 在平面前方：dot(P - center, forward) > 0
     * - 点 P 在平面后方：dot(P - center, forward) < 0
     * 
     * @param racer - 要检测的赛车手
     * @param state - 赛车手状态
     * @param deltaTime - 帧间隔时间（秒）
     */
    private checkFinishLineCrossing(racer: Kart, state: RacerState, deltaTime: number): void {
        // ===== 第一步：更新冷却时间 =====
        // 如果冷却时间大于 0，减少冷却时间
        if (state.lapCooldownTimer > 0) {
            state.lapCooldownTimer -= deltaTime;
            
            // 如果冷却时间减到 0 或以下，重置为 0
            if (state.lapCooldownTimer <= 0) {
                state.lapCooldownTimer = 0;
            }
        }
        
        // 如果冷却时间大于 0，跳过检测
        // 这防止了赛车手在短时间内多次穿越终点线导致重复计圈
        if (state.lapCooldownTimer > 0) {
            // 更新上一帧位置（即使不检测穿越，也要保持位置更新）
            state.previousPosition.copy(racer.position);
            return;
        }
        
        // ===== 第二步：获取赛车手位置 =====
        // 获取赛车手当前位置
        const currentPos = racer.position;
        
        // 获取赛车手上一帧位置
        const prevPos = state.previousPosition;
        
        // ===== 第三步：计算相对于终点线平面的位置 =====
        // 计算上一帧位置相对于终点线平面的位置
        // 使用点积：dot(pos - center, forward)
        // 正值 = 平面前方，负值 = 平面后方
        const prevDot = this.calculatePlaneSide(prevPos);
        
        // 计算当前位置相对于终点线平面的位置
        const currDot = this.calculatePlaneSide(currentPos);
        
        // ===== 第四步：检测穿越 =====
        // 穿越条件：上一帧在平面后方（prevDot <= 0）且当前帧在平面前方（currDot > 0）
        // 这表示赛车手从平面后方穿过了平面前方，即沿赛道前进方向穿越
        const crossedForward = prevDot <= 0 && currDot > 0;
        
        // 反向穿越条件：上一帧在平面前方（prevDot >= 0）且当前帧在平面后方（currDot < 0）
        // 这表示赛车手从平面前方穿过了平面后方，即沿赛道反方向穿越
        const crossedBackward = prevDot >= 0 && currDot < 0;
        
        // ===== 第五步：处理穿越 =====
        if (crossedForward) {
            // 正确方向穿越：检查横向距离
            // 计算赛车手到终点线中心的横向距离
            const lateralDistance = this.calculateLateralDistance(currentPos);
            
            // 获取道路半宽
            const halfWidth = this.track.trackWidth / 2;
            
            // 检查赛车手是否在道路宽度范围内
            // 如果赛车手偏离赛道太远，不计圈
            if (Math.abs(lateralDistance) <= halfWidth) {
                // 在道路宽度范围内
                // 如果是比赛开始后的第一次正向穿越（起跑线），不计圈：
                // 赛车手从起跑线出发，第一次穿越终点线只是比赛的开始，
                // 不算完成一圈，只标记 hasStarted，后续穿越才正常计圈
                if (!state.hasStarted) {
                    state.hasStarted = true;
                } else {
                    // 已经过起跑线，正常计圈
                    this.handleLapCompleted(racer, state);
                }
            }
        } else if (crossedBackward) {
            // 反向穿越：不计圈
            // 赛车手沿赛道反方向穿越终点线，不增加圈数
            // 这防止了赛车手倒车穿越终点线来刷圈数
        }
        
        // ===== 第六步：更新上一帧位置 =====
        // 保存当前位置作为下一帧的上一帧位置
        state.previousPosition.copy(currentPos);
    }

    /**
     * 计算点相对于终点线平面的位置
     * 
     * 使用点积计算点相对于终点线平面的位置：
     * - 正值：点在平面前方（沿赛道前进方向）
     * - 负值：点在平面后方
     * - 零：点在平面上
     * 
     * 公式：dot(pos - center, forward)
     * 
     * @param position - 要计算的点位置
     * @returns {number} 点积结果（正值 = 前方，负值 = 后方）
     */
    private calculatePlaneSide(position: THREE.Vector3): number {
        // 计算位置向量减去终点线中心向量
        const relativePos = new THREE.Vector3(
            position.x - this.finishLineCenter.x,
            0,
            position.z - this.finishLineCenter.z
        );
        
        // 计算点积：relativePos · finishLineForward
        // 使用 XZ 平面计算，忽略 Y 轴（高度不影响穿越检测）
        return relativePos.x * this.finishLineForward.x + 
               relativePos.z * this.finishLineForward.z;
    }

    /**
     * 计算点到终点线中心的横向距离
     * 
     * 使用终点线横向法线方向计算横向距离：
     * - 正值：在终点线中心右侧
     * - 负值：在终点线中心左侧
     * 
     * 公式：dot(pos - center, normal)
     * 
     * @param position - 要计算的点位置
     * @returns {number} 横向距离（带符号）
     */
    private calculateLateralDistance(position: THREE.Vector3): number {
        // 计算位置向量减去终点线中心向量
        const relativePos = new THREE.Vector3(
            position.x - this.finishLineCenter.x,
            0,
            position.z - this.finishLineCenter.z
        );
        
        // 计算点积：relativePos · finishLineNormal
        return relativePos.x * this.finishLineNormal.x + 
               relativePos.z * this.finishLineNormal.z;
    }

    /**
     * 处理圈数完成
     * 
     * 当赛车手正确穿越终点线时调用：
     * 1. 增加圈数
     * 2. 设置冷却时间
     * 3. 触发圈数完成回调
     * 
     * @param racer - 完成圈数的赛车手
     * @param state - 赛车手状态
     */
    private handleLapCompleted(racer: Kart, state: RacerState): void {
        // 增加圈数
        state.lapCount++;
        
        // 设置冷却时间，防止重复计数
        state.lapCooldownTimer = this.lapCooldownDuration;
        
        // 重置当前圈内的赛道进度
        // 穿越终点线后，赛车手进入新的一圈，进度从 0 开始
        state.trackProgress = 0;
        
        // 触发圈数完成回调
        if (this.onLapCompleted) {
            this.onLapCompleted(racer, state.lapCount, this.totalLaps);
        }
        
        // 输出日志
        console.log(`[RaceManager] 赛车手完成圈数：${state.lapCount}/${this.totalLaps}`);
    }

    /**
     * 更新赛车手的赛道进度
     * 
     * 使用 Track 类的 getTrackPosition 方法获取赛车手在赛道上的进度。
     * 进度值范围 0-1，表示赛车手在当前圈内完成了多少路程。
     * 
     * @param racer - 要更新进度的赛车手
     * @param state - 赛车手状态
     */
    private updateTrackProgress(racer: Kart, state: RacerState): void {
        // 获取赛车手位置
        const position = racer.position;
        
        // 获取赛道位置信息
        const trackPosition = this.track.getTrackPosition(position.x, position.z);
        
        // 更新赛道进度
        state.trackProgress = trackPosition.progress;
    }

    /**
     * 检查比赛是否完成
     * 
     * 当玩家完成所有圈数（圈数超过总圈数）时：
     * 1. 停止计时器（记录最终时间）
     * 2. 设置比赛完成标志
     * 3. 触发比赛完成回调
     * 
     * 注意：AI 赛车手可以继续比赛，但玩家的比赛已经结束。
     */
    private checkRaceCompletion(): void {
        // 如果比赛已经完成，直接返回
        if (this.raceComplete) {
            return;
        }
        
        // 获取玩家状态
        const playerState = this.racerStates.get(this.playerKart);
        
        // 防御性检查：如果玩家状态不存在，直接返回
        if (!playerState) {
            return;
        }
        
        // 检查玩家是否完成了所有圈数
        // 玩家从第 1 圈开始，完成 3 圈后圈数变为 4
        // 当圈数超过总圈数时，表示玩家已经完成了所有圈数
        if (playerState.lapCount > this.totalLaps) {
            // 记录最终时间
            this.finalTime = this.raceTime;
            
            // 设置比赛完成标志
            this.raceComplete = true;
            
            // 获取玩家排名
            const playerRank = this.getPlayerRank();
            
            // 触发比赛完成回调
            if (this.onRaceCompleted) {
                this.onRaceCompleted(this.finalTime, playerRank);
            }
            
            // 输出日志
            console.log(`[RaceManager] 比赛完成！最终时间：${this.finalTime.toFixed(2)} 秒，玩家排名：第 ${playerRank} 名`);
        }
    }

    /**
     * 获取赛车手的圈数
     * 
     * @param kart - 要查询的赛车手
     * @returns {number} 赛车手的当前圈数（从 1 开始）
     */
    public getLapCount(kart: Kart): number {
        // 获取赛车手状态
        const state = this.racerStates.get(kart);
        
        // 如果状态不存在，返回 1（默认圈数）
        if (!state) {
            return 1;
        }
        
        // 返回圈数
        return state.lapCount;
    }

    /**
     * 获取赛车手的排名
     * 
     * 基于总进度（圈数 + 当前圈内进度）计算排名：
     * 1. 计算每个赛车手的总进度
     * 2. 按总进度从高到低排序
     * 3. 返回指定赛车手的排名（1 = 第一名）
     * 
     * @param kart - 要查询的赛车手
     * @returns {number} 排名（1-4）
     */
    public getRank(kart: Kart): number {
        // 计算所有赛车手的总进度
        const progressList: { racer: Kart; totalProgress: number }[] = [];
        
        for (const racer of this.racers) {
            // 计算每个赛车手的总进度
            const totalProgress = this.getRacerProgress(racer);
            
            // 添加到列表
            progressList.push({ racer, totalProgress });
        }
        
        // 按总进度从高到低排序
        progressList.sort((a, b) => b.totalProgress - a.totalProgress);
        
        // 找到指定赛车手的排名
        for (let i = 0; i < progressList.length; i++) {
            if (progressList[i].racer === kart) {
                return i + 1;
            }
        }
        
        // 未找到（理论上不会发生），返回最后一名
        return progressList.length;
    }

    /**
     * 获取比赛时间
     * 
     * @returns {number} 当前比赛时间（秒）
     */
    public getRaceTime(): number {
        return this.raceTime;
    }

    /**
     * 检查比赛是否完成
     * 
     * @returns {boolean} 比赛是否完成（玩家完成所有圈数）
     */
    public isRaceComplete(): boolean {
        return this.raceComplete;
    }

    /**
     * 获取最终时间
     * 
     * 比赛完成时记录的时间。如果比赛未完成，返回当前比赛时间。
     * 
     * @returns {number} 最终时间（秒）
     */
    public getFinalTime(): number {
        // 如果比赛已完成，返回最终时间
        if (this.raceComplete) {
            return this.finalTime;
        }
        
        // 如果比赛未完成，返回当前比赛时间
        return this.raceTime;
    }

    /**
     * 获取玩家排名
     * 
     * @returns {number} 玩家排名（1-4）
     */
    public getPlayerRank(): number {
        return this.getRank(this.playerKart);
    }

    /**
     * 获取玩家圈数
     * 
     * @returns {number} 玩家当前圈数（从 1 开始）
     */
    public getPlayerLap(): number {
        return this.getLapCount(this.playerKart);
    }

    /**
     * 获取玩家当前圈内的进度
     * 
     * @returns {number} 玩家当前圈内的进度（0-1）
     */
    public getPlayerProgress(): number {
        // 获取玩家状态
        const state = this.racerStates.get(this.playerKart);
        
        // 如果状态不存在，返回 0
        if (!state) {
            return 0;
        }
        
        // 返回当前圈内的进度
        return state.trackProgress;
    }

        /**
     * 获取赛车手的总进度
     * 
     * 总进度 = (圈数 - 1) + 当前圈内进度
     * 
     * 例如：
     * - 第 1 圈，进度 0.5：总进度 = 0.5
     * - 第 2 圈，进度 0.3：总进度 = 1.3
     * - 第 3 圈，进度 0.8：总进度 = 2.8
     * 
     * 总进度用于排名计算，值越大表示赛车手越领先。
     * 
     * @param kart - 要查询的赛车手
     * @returns {number} 总进度（包含圈数和当前圈内进度）
     */
    public getRacerProgress(kart: Kart): number {
        // 获取赛车手状态
        const state = this.racerStates.get(kart);
        
        // 如果状态不存在，返回 0
        if (!state) {
            return 0;
        }
        
        // 计算总进度 = (圈数 - 1) + 当前圈内进度
        // 圈数从 1 开始，所以第 1 圈的总进度 = 0 + 进度
        return (state.lapCount - 1) + state.trackProgress;
    }

    /**
     * 获取所有赛车手的排名列表
     * 
     * 返回按名次从高到低排列的排名数组，每个元素包含赛车手和其排名。
     * 排名基于总进度（圈数 + 当前圈内进度）计算：
     * 1. 计算每个赛车手的总进度
     * 2. 按总进度从高到低排序
     * 3. 为每个赛车手分配排名（1 = 第一名）
     * 
     * @returns {{ kart: Kart; rank: number }[]} 排名列表（1 = 第一名）
     */
    public getRankings(): { kart: Kart; rank: number }[] {
        // 计算所有赛车手的总进度
        const progressList: { racer: Kart; totalProgress: number }[] = [];
        
        for (const racer of this.racers) {
            progressList.push({
                racer,
                totalProgress: this.getRacerProgress(racer),
            });
        }
        
        // 按总进度从高到低排序
        progressList.sort((a, b) => b.totalProgress - a.totalProgress);
        
        // 构建排名数组
        return progressList.map((item, index) => ({
            kart: item.racer,
            rank: index + 1,
        }));
    }
}