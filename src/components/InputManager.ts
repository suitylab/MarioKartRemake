/**
 * InputManager.ts
 * 
 * 键盘输入管理器 - 负责处理玩家卡丁车的所有键盘输入
 * 
  * 该类使用 Set<string> 来跟踪当前按下的按键状态，
 * 相比简单的布尔标志位，Set 具有以下优势：
 * 1. 天然支持多键同时按下的情况（例如：同时按上键和左键）
 * 2. 避免按键状态不同步的问题（例如：快速按下和释放时状态混乱）
 * 3. 易于扩展 - 后续可以轻松添加更多按键支持
 * 
   * 除了方向键外，还支持空格键（Spacebar）的道具使用输入、Esc 键的暂停切换和 Enter 键的开始/确认输入：
 * - 使用边沿检测（edge detection）模式，每次按下只触发一次
 * - 通过 isItemUsePressed 获取器读取并重置状态
 * - 通过 isPausePressed 获取器读取并重置状态（用于暂停/恢复游戏）
 * - 通过 isEnterPressed 获取器读取并重置状态（用于开始游戏/确认操作）
 */

export class InputManager {
        /** 当前按下的按键集合，存储的是 KeyboardEvent.code 值 */
    private keys: Set<string> = new Set<string>();
    
    /** 道具使用按键按下标志 - 使用边沿检测（edge detection）模式
     *  当空格键被按下时设为 true，通过 isItemUsePressed 获取器读取后重置为 false
     *  这样每次按下空格键只触发一次道具使用 */
        private itemUsePressed: boolean = false;
    
        /** 暂停切换按键按下标志 - 使用边沿检测（edge detection）模式
     *  当 Esc 键被按下时设为 true，通过 isPausePressed 获取器读取后重置为 false
     *  这样每次按下 Esc 键只触发一次暂停/恢复切换 */
    private pausePressed: boolean = false;
    
    /** 开始/确认按键按下标志 - 使用边沿检测（edge detection）模式
     *  当 Enter 键被按下时设为 true，通过 isEnterPressed 获取器读取后重置为 false
     *  这样每次按下 Enter 键只触发一次开始/确认操作 */
    private enterPressed: boolean = false;
    
    /** 道具使用按键消费标志 - 标记道具使用按键是否已被消费
     *  当空格键被按下时设为 false，表示尚未消费
     *  目前主要通过 isItemUsePressed 获取器的重置机制实现消费 */
    private itemUseConsumed: boolean = false;

    /**
     * 构造函数
     * 在创建输入管理器时，立即向 window 对象绑定键盘事件监听器
     * 使用箭头函数绑定 this，确保事件处理器中的 this 指向当前实例
     */
    constructor() {
        // 绑定键盘按下事件监听器
        window.addEventListener('keydown', this.handleKeyDown);
        // 绑定键盘释放事件监听器
        window.addEventListener('keyup', this.handleKeyUp);
    }

    /**
     * 键盘按下事件处理器
     * 当玩家按下任意键时触发
     * 
     * @param event - 键盘事件对象
     */
    private handleKeyDown = (event: KeyboardEvent): void => {
        // 使用 event.code 而不是 event.key 的原因：
        // event.code 返回物理按键的标识符（如 'ArrowUp'），
        // 不受键盘布局（如 QWERTY vs AZERTY）或输入法的影响，
        // 确保游戏控制在不同键盘布局下表现一致
        
        // 检查是否为重复触发的 keydown 事件（长按按键时浏览器会重复触发）
        // 虽然 Set 的 add 操作是幂等的（重复添加相同值不会有副作用），
        // 但提前过滤可以避免不必要的操作
        if (event.repeat) {
            return;
        }

                // 将按下的按键代码添加到集合中
        this.keys.add(event.code);
        
        // ===== 处理空格键（道具使用） =====
        // 使用边沿检测模式：按下时设置标志，读取后重置
        // 这样每次按下空格键只触发一次道具使用
                if (event.code === 'Space') {
            this.itemUsePressed = true;
            this.itemUseConsumed = false;
        }
        
                // ===== 处理 Esc 键（暂停切换） =====
        // 使用边沿检测模式：按下时设置标志，读取后重置
        // 这样每次按下 Esc 键只触发一次暂停/恢复切换
        if (event.code === 'Escape') {
            this.pausePressed = true;
        }
        
        // ===== 处理 Enter 键（开始/确认） =====
        // 使用边沿检测模式：按下时设置标志，读取后重置
        // 这样每次按下 Enter 键只触发一次开始/确认操作
        if (event.code === 'Enter') {
            this.enterPressed = true;
        }
    };

    /**
     * 键盘释放事件处理器
     * 当玩家释放任意键时触发
     * 
     * @param event - 键盘事件对象
     */
    private handleKeyUp = (event: KeyboardEvent): void => {
        // 将释放的按键代码从集合中移除
        // 如果该键不在集合中（理论上不会发生），remove 操作不会有任何副作用
        this.keys.delete(event.code);
    };

    /**
     * 获取加速状态
     * 当玩家按下上箭头键（ArrowUp）时返回 true
     * 
     * @returns {boolean} 是否正在加速
     */
    public get isAccelerating(): boolean {
        return this.keys.has('ArrowUp');
    }

    /**
     * 获取刹车/倒车状态
     * 当玩家按下下箭头键（ArrowDown）时返回 true
     * 
     * @returns {boolean} 是否正在刹车或倒车
     */
    public get isBraking(): boolean {
        return this.keys.has('ArrowDown');
    }

    /**
     * 获取左转向状态
     * 当玩家按下左箭头键（ArrowLeft）时返回 true
     * 
     * @returns {boolean} 是否正在向左转向
     */
    public get isSteeringLeft(): boolean {
        return this.keys.has('ArrowLeft');
    }

        /**
     * 获取右转向状态
     * 当玩家按下右箭头键（ArrowRight）时返回 true
     * 
     * @returns {boolean} 是否正在向右转向
     */
    public get isSteeringRight(): boolean {
        return this.keys.has('ArrowRight');
    }

    /**
     * 获取道具使用按键状态（边沿检测）
     * 
     * 当玩家按下空格键（Space）时返回 true，并立即重置为 false。
     * 这样每次按下空格键只触发一次道具使用，不会重复触发。
     * 
     * 边沿检测模式说明：
     * - handleKeyDown 中设置 itemUsePressed = true
     * - 此获取器读取后立即重置为 false
     * - 确保每次按键只被消费一次
     * 
     * @returns {boolean} 是否按下了道具使用键（每次按下只返回一次 true）
     */
    public get isItemUsePressed(): boolean {
        // 读取当前按下状态
        const pressed = this.itemUsePressed;
        
        // 立即重置为 false，确保每次按下只被消费一次
        this.itemUsePressed = false;
        
        // 返回按下状态
        return pressed;
    }

        /**
     * 获取暂停切换按键状态（边沿检测）
     * 
     * 当玩家按下 Esc 键（Escape）时返回 true，并立即重置为 false。
     * 这样每次按下 Esc 键只触发一次暂停/恢复切换，不会重复触发。
     * 
     * 边沿检测模式说明：
     * - handleKeyDown 中设置 pausePressed = true
     * - 此获取器读取后立即重置为 false
     * - 确保每次按键只被消费一次
     * 
     * @returns {boolean} 是否按下了暂停切换键（每次按下只返回一次 true）
     */
    public get isPausePressed(): boolean {
        // 读取当前按下状态
        const pressed = this.pausePressed;
        
        // 立即重置为 false，确保每次按下只被消费一次
        this.pausePressed = false;
        
        // 返回按下状态
        return pressed;
    }

            /**
     * 获取开始/确认按键状态（边沿检测）
     * 
     * 当玩家按下 Enter 键（Enter）时返回 true，并立即重置为 false。
     * 这样每次按下 Enter 键只触发一次开始/确认操作，不会重复触发。
     * 
     * 边沿检测模式说明：
     * - handleKeyDown 中设置 enterPressed = true
     * - 此获取器读取后立即重置为 false
     * - 确保每次按键只被消费一次
     * 
     * @returns {boolean} 是否按下了开始/确认键（每次按下只返回一次 true）
     */
    public get isEnterPressed(): boolean {
        // 读取当前按下状态
        const pressed = this.enterPressed;
        
        // 立即重置为 false，确保每次按下只被消费一次
        this.enterPressed = false;
        
        // 返回按下状态
        return pressed;
    }

    /**
     * 检查指定按键是否被按下
     * 
     * 用于检查任意按键的当前状态（非边沿检测）。
     * 例如：检查 'KeyR' 是否被按下，用于重启游戏。
     * 
     * @param code - 按键代码（KeyboardEvent.code 值，如 'KeyR'、'ArrowUp'）
     * @returns {boolean} 指定按键是否被按下
     */
    public isKeyDown(code: string): boolean {
        return this.keys.has(code);
    }

    /**
     * 清理方法
     * 在游戏销毁或需要移除输入管理器时调用
     * 
     * 重要：必须调用此方法来移除事件监听器，
     * 否则会导致内存泄漏（事件监听器会阻止垃圾回收器回收此对象）
     * 以及幽灵输入问题（即使游戏已销毁，按键仍会被记录）
     */
    public dispose(): void {
        // 移除键盘按下事件监听器
        window.removeEventListener('keydown', this.handleKeyDown);
        // 移除键盘释放事件监听器
        window.removeEventListener('keyup', this.handleKeyUp);
                        // 重置暂停切换按键标志，确保释放所有状态
        this.pausePressed = false;
        
        // 重置开始/确认按键标志，确保释放所有状态
        this.enterPressed = false;
        
        // 清空按键集合，确保释放所有引用
        this.keys.clear();
    }
}