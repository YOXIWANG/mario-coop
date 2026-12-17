/**
 * config.js —— 全局配置与调参入口
 * 所有手感相关的数值都集中在这里，方便后续按需微调。
 */
window.MG = window.MG || {};

(function (MG) {
    'use strict';

    // ---------- 设计分辨率与格子 ----------
    MG.DESIGN_W = 1280;        // 设计分辨率宽（横屏）
    MG.DESIGN_H = 720;         // 设计分辨率高
    MG.TILE = 40;              // 单个格子边长（像素），18 行正好铺满 720

    // ---------- 物理手感 ----------
    MG.GRAVITY = 2400;         // 重力加速度 px/s^2
    MG.MAX_FALL = 1500;        // 最大下落速度
    MG.ACCEL = 2400;           // 地面水平加速度
    MG.AIR_ACCEL = 1800;       // 空中水平加速度
    MG.FRICTION = 2800;        // 松手后的地面摩擦
    MG.MAX_SPEED = 330;        // 最大水平速度（走路）
    MG.JUMP_SPEED = -900;      // 站立起跳初速度（约 4 格高）
    MG.JUMP_RUN_BONUS = 180;   // 跑跳加成：起跳瞬间水平速度越快，跳跃初速越高（原版跑跳更高更远）
    MG.JUMP_CUT = -320;        // 松开跳跃键后上升速度被截断到的值（小跳）
    MG.COYOTE_TIME = 0.1;      // 土狼时间：离开平台后仍可起跳的宽限
    MG.JUMP_BUFFER = 0.12;     // 跳跃缓冲：落地前提前按跳也会生效
    MG.STOMP_BOUNCE = -640;    // 踩敌人后的弹跳速度
    MG.INVULN_TIME = 1.6;      // 受伤后的无敌时间
    MG.DEATH_DELAY = 1.2;      // 死亡动画到复活的间隔
    MG.PIT_Y = MG.DESIGN_H + 240;  // 掉到这个高度以下判定坠落死亡
    MG.RUN_SPEED = 440;        // 跑动状态下的最大速度（双击方向键进入跑动）
    MG.DASH_TAP_TIME = 0.34;   // 两次按下方向键的间隔小于这个值算「双击」，进入跑动
    MG.CROUCH_H = 36;           // 大个子蹲下后的高度
    MG.CROUCH_SMALL_H = 26;     // 小个子蹲下后的高度          // 蹲下时的高度

    // ---------- 规则 ----------
    MG.LIVES = 3;              // 每名玩家的初始生命
    MG.COINS_PER_LIFE = 100;   // 集满多少金币加一条命
    MG.SCORE_COIN = 100;       // 金币得分
    MG.SCORE_STOMP = 100;      // 踩敌人得分
    MG.SCORE_BLOCK = 200;      // 顶出道具得分
    MG.SCORE_BREAK = 50;       // 顶碎砖块得分
    MG.SCORE_MUSHROOM = 1000;  // 吃到蘑菇得分
    MG.SCORE_FLOWER = 1000;    // 吃到火焰花得分
    MG.SCORE_STAR = 1000;      // 吃到无敌星得分
    MG.STAR_TIME = 10;         // 无敌星持续时间（秒）
    MG.FIRE_COOLDOWN = 0.26;   // 两发火球的最短间隔
    MG.FIRE_SPEED = 620;       // 火球水平速度
    MG.MAX_FIREBALLS = 2;      // 同屏火球上限（每人）
    MG.SCORE_CLEAR = 5000;     // 通关奖励

    // ---------- 关卡计时（SMB 风格：时间单位 × 每单位秒数）----------
    MG.TIME_LIMIT = 400;       // 每关初始时间单位
    MG.TIME_TICK = 0.4;        // 每个时间单位对应的真实秒数（400 单位 ≈ 160 秒）
    MG.TIME_BONUS = 50;        // 通关时每剩余 1 单位时间折算的分数

    // ---------- 配色 ----------
    MG.C = {
        skyTop: '#4A86F7',
        skyBottom: '#9FD3FF',
        cloud: '#FFFFFF',
        hill: '#37A94A',
        hillDark: '#2A7F38',
        bush: '#49BE5C',

        dirt: '#C86F2E',
        dirtTop: '#E28C43',
        dirtLine: '#8A4518',
        brick: '#B0511E',
        brickLine: '#7A3410',
        brickTop: '#D26C31',
        block: '#E8A020',
        blockDark: '#8A5A00',
        blockLight: '#FFD265',
        used: '#9A6631',
        usedDark: '#6B4218',
        pipe: '#2FA23C',
        pipeLight: '#7EE38A',
        pipeDark: '#1B6B26',

        marioRed: '#E5342A',
        marioRedDark: '#A81F17',
        luigiGreen: '#28B44A',
        luigiGreenDark: '#177A2E',
        overalls: '#2F55C4',
        overallsDark: '#1E3A8C',
        skin: '#F7C396',
        skinDark: '#D19A6A',
        hair: '#4A2A12',
        shoe: '#5A2D0C',
        coin: '#FFC733',
        coinDark: '#C98A0A',
        coinLight: '#FFF0A8',

        // ---- 火焰马里奥 / 火球 ----
        fireWhite: '#F8F8FF',   // 火马里奥的白衣
        fireWhiteDark: '#CFCFE2',
        fireball: '#FF7B2E',
        fireballCore: '#FFE066',
        fireballDark: '#C24C10',

        // ---- 火焰花 ----
        flowerStem: '#2FA23C',
        flowerStemDark: '#1B6B26',
        flowerPetal: '#FF8A3C',
        flowerPetalDark: '#E5342A',
        flowerCore: '#FFF3D6',

        // ---- 无敌星 ----
        starBody: '#FFD84A',
        starDark: '#E8A020',
        starEye: '#2A1A0A',

        goomba: '#8E4B22',
        goombaDark: '#5E2E12',
        koopa: '#35A64B',
        koopaShell: '#1F8B4C',
        koopaShellDark: '#136335',
        koopaSkin: '#F2D14B',

        ui: '#FFFFFF',
        uiDim: '#DCE6FF',
        uiShadow: '#0B1B4A',

        // ---- 1-2 地下砖窟 ----
        rock: '#4A4F6E',        // 洞窟岩块
        rockDark: '#2B2F49',
        rockLight: '#767CA6',
        caveFloor: '#3A3F5C',   // 洞窟地面
        caveFloorTop: '#5A6089',
        caveLine: '#23273C',
        caveBrick: '#6A5B7A',   // 洞窟砖
        caveBrickDark: '#463A55',
        caveBrickTop: '#8A78A0',

        // ---- 1-3 云端栈道 ----
        cloudPlat: '#F3FAFF',   // 云台
        cloudPlatDark: '#BCD3EE',
        cloudPlatLine: '#8FB0D4'
    };

    // ---------- 关卡 ----------
    MG.LEVEL_NAME = '1-1 双子星原野';   // 兼容旧引用，实际关卡表在 level.js 的 MG.LEVELS

    // ---------- 场景主题（背景配色与装饰开关） ----------
    MG.THEMES = {
        grass: {
            skyTop: '#4A86F7', skyBottom: '#9FD3FF',
            clouds: true, hills: true, bushes: true, stars: 0
        },
        cave: {
            skyTop: '#0D1020', skyBottom: '#252B47',
            clouds: false, hills: false, bushes: false, stars: 0
        },
        sky: {
            skyTop: '#1D4FA8', skyBottom: '#9BD0FF',
            clouds: true, hills: false, bushes: false, stars: 0
        }
    };

    // ---------- 键位（桌面端） ----------
    // 使用 KeyboardEvent.code，避免输入法/大小写干扰
    // 每个玩家：left / right / jump / down（下蹲·进水管）/ run（加速）
    MG.KEYS = [
        { left: ['KeyA'], right: ['KeyD'], jump: ['KeyW', 'Space'], down: ['KeyS'], run: ['ShiftLeft'] },
        { left: ['ArrowLeft'], right: ['ArrowRight'], jump: ['ArrowUp'], down: ['ArrowDown'], run: ['ShiftRight'] }
    ];
    MG.KEY_PAUSE = ['KeyP', 'Escape'];
    MG.KEY_RESTART = ['KeyR'];
    MG.KEY_START = ['Enter', 'Space'];

    // ---------- 触屏手柄配色（NES 风格，整体压低不透明度，尽量不遮画面） ----------
    MG.PAD = {
        body: 'rgba(20,24,44,0.16)',
        bodyLine: 'rgba(255,255,255,0.18)',
        cross: 'rgba(10,12,24,0.26)',
        crossLine: 'rgba(255,255,255,0.14)',
        arrow: 'rgba(255,255,255,0.72)',
        btnA: 'rgba(229,52,42,0.52)',
        btnAOn: 'rgba(255,91,78,0.72)',
        btnB: 'rgba(200,117,43,0.52)',
        btnBOn: 'rgba(240,154,74,0.72)',
        btnLine: 'rgba(255,255,255,0.34)'
    };

})(window.MG);

