/**
 * level.js —— 关卡数据、地形绘制与格子碰撞
 *
 * 地形使用字符网格描述，方便后续用代码「搭」出新关卡：
 *   '#' 地面   'B' 砖块   '?' 金币问号块   'M' 蘑菇问号块
 *   'X' 硬砖/台阶   '=' 平台板
 *   '[' ']' 水管口（左右）   '{' '}' 水管身（左右）
 *   'c' 城堡砖
 *   'C' 洞窟岩块   'D' 洞窟地面   'S' 洞窟砖   'T' 云台
 *   空格代表空气
 */
(function (MG) {
    'use strict';

    var T = MG.TILE;
    var C = MG.C;

    var SOLID = {
        '#': 1, 'B': 1, '?': 1, 'M': 1, 'F': 1, 'K': 1, 'U': 1, 'X': 1, '=': 1,
        '[': 1, ']': 1, '{': 1, '}': 1, 'c': 1,
        'C': 1, 'D': 1, 'S': 1, 'T': 1, 'V': 1
    };

    // ------------------------------------------------------------------
    // Level
    // ------------------------------------------------------------------
    function Level(w, h) {
        this.w = w;
        this.h = h;
        this.name = '关卡';
        this.theme = 'grass';
        this.pixelW = w * T;
        this.pixelH = h * T;
        this.rows = [];
        for (var y = 0; y < h; y++) {
            var row = [];
            for (var x = 0; x < w; x++) row.push(' ');
            this.rows.push(row);
        }
        this.enemies = [];      // 敌人出生点 {type, tx, ty}
        this.coinSpots = [];    // 空中金币 {tx, ty}
        this.flagTx = w - 20;   // 终点旗杆所在格
        this.castleTx = w - 10; // 城堡所在格
        this.spawnP1 = { tx: 3, ty: 14 };
        this.spawnP2 = { tx: 6, ty: 14 };
        this.checkpointTx = Math.floor(w * 0.5);
        this.warpAt = null;      // { tx, ty }：可按下进入的水管顶部
        this.isBonus = false;    // 隐藏宝库（没有旗杆）
    }

    Level.prototype.get = function (tx, ty) {
        if (tx < 0 || tx >= this.w) return '#';   // 关卡左右边界视为墙
        var row = this.rows[ty];
        if (!row) return ' ';
        return row[tx] || ' ';
    };

    Level.prototype.set = function (tx, ty, ch) {
        if (tx < 0 || tx >= this.w || ty < 0 || ty >= this.h) return;
        this.rows[ty][tx] = ch;
    };

    Level.prototype.isSolid = function (ch) { return !!SOLID[ch]; };

    Level.prototype.isSolidAt = function (tx, ty) { return this.isSolid(this.get(tx, ty)); };

    Level.prototype.fill = function (tx, ty, w, h, ch) {
        for (var y = ty; y < ty + h; y++) {
            for (var x = tx; x < tx + w; x++) this.set(x, y, ch);
        }
    };

    /** 铺一段地面（含底部 3 行） */
    Level.prototype.ground = function (tx, w) {
        this.fill(tx, 15, w, 3, '#');
    };

    /** 挖一个坑（清空整列为空气），供地面断开使用 */
    Level.prototype.pit = function (tx, w) {
        this.fill(tx, 10, w, 8, ' ');
    };

    /** 铺底部地面：材质可换（'#' 草地 / 'D' 洞窟 / 'T' 云台），rows 默认 3 行 */
    Level.prototype.base = function (tx, w, ch, rows) {
        rows = rows || 3;
        this.fill(tx, this.h - rows, w, rows, ch || '#');
    };

    /** 洞窟顶：从第 0 行往下铺 rows 行岩块 */
    Level.prototype.ceiling = function (tx, w, rows, ch) {
        this.fill(tx, 0, w, rows || 3, ch || 'C');
    };

    /** 一行悬浮平台（常用 '=' 木板 或 'T' 云台） */
    Level.prototype.slab = function (tx, ty, w, ch) {
        this.fill(tx, ty, w, 1, ch || '=');
    };

    /** 水管：2 格宽，height 格高，底部贴地 */
    Level.prototype.pipe = function (tx, height) {
        var top = 15 - height;
        this.set(tx, top, '[');
        this.set(tx + 1, top, ']');
        for (var y = top + 1; y < 15; y++) {
            this.set(tx, y, '{');
            this.set(tx + 1, y, '}');
        }
    };

    /** 上升台阶：从 tx 开始逐级升高，共 steps 级，每级 1 格宽 */
    Level.prototype.stairs = function (tx, steps, material) {
        material = material || 'X';
        for (var i = 0; i < steps; i++) {
            for (var y = 15 - (i + 1); y < 15; y++) this.set(tx + i, y, material);
        }
    };

    /** 敌人出生点（ty 为脚下那一行的上一行，即站立行） */
    Level.prototype.enemy = function (type, tx, ty) {
        this.enemies.push({ type: type, tx: tx, ty: ty === undefined ? 14 : ty });
    };

    /** 空中金币 */
    Level.prototype.coin = function (tx, ty) {
        this.coinSpots.push({ tx: tx, ty: ty });
    };

    Level.prototype.coinRow = function (tx, ty, n) {
        for (var i = 0; i < n; i++) this.coin(tx + i, ty);
    };

    /** 标记一根“可钻进去”的水管顶部（SMB 里的进管） */
    Level.prototype.warp = function (tx, ty) {
        this.warpAt = { tx: tx, ty: ty };
    };

    // ------------------------------------------------------------------
    // 轴分离的 AABB 与格子碰撞
    // body: {x,y,w,h,vx,vy,onGround,headHits}
    // ------------------------------------------------------------------
    Level.prototype.moveBody = function (body, dt) {
        var eps = 0.01;
        // 防御：坐标出现非有限值时直接跳过本帧物理，避免污染整条渲染链
        if (!isFinite(body.x) || !isFinite(body.y) || !isFinite(body.vx) || !isFinite(body.vy)) {
            body.vx = 0; body.vy = 0;
            return;
        }
        body.onGround = false;
        body.headHits = null;

        // ---- 水平 ----
        if (body.vx !== 0) {
            body.x += body.vx * dt;
            var dir = body.vx > 0 ? 1 : -1;
            var leadX = dir > 0 ? body.x + body.w - eps : body.x + eps;
            var tx = Math.floor(leadX / T);
            var ty0 = Math.floor((body.y + 2) / T);
            var ty1 = Math.floor((body.y + body.h - 2) / T);
            for (var ty = ty0; ty <= ty1; ty++) {
                if (this.isSolidAt(tx, ty)) {
                    body.x = dir > 0 ? tx * T - body.w : (tx + 1) * T;
                    body.vx = 0;
                    body.hitWallX = dir;
                    break;
                }
            }
        }

        // ---- 垂直 ----
        body.y += body.vy * dt;
        if (body.vy !== 0) {
            var down = body.vy > 0;
            var leadY = down ? body.y + body.h - eps : body.y + eps;
            var tyL = Math.floor(leadY / T);
            var tx0 = Math.floor((body.x + 3) / T);
            var tx1 = Math.floor((body.x + body.w - 3) / T);
            var hits = null, hitAny = false;
            for (var cx = tx0; cx <= tx1; cx++) {
                if (this.isSolidAt(cx, tyL)) {
                    hitAny = true;
                    if (down) break;
                    hits = hits || [];
                    hits.push({ tx: cx, ty: tyL });
                }
            }
            if (hitAny) {
                if (down) {
                    body.y = tyL * T - body.h;
                    body.vy = 0;
                    body.onGround = true;
                } else {
                    body.y = (tyL + 1) * T;
                    body.vy = 0;
                    body.headHits = hits;
                }
            }
        }

        // ---- 站立检测：贴地但垂直速度刚好为 0 时也要能起跳 ----
        if (!body.onGround && body.vy >= 0) {
            var footY = Math.floor((body.y + body.h + 1) / T);
            var fx0 = Math.floor((body.x + 3) / T);
            var fx1 = Math.floor((body.x + body.w - 3) / T);
            for (var fx = fx0; fx <= fx1; fx++) {
                if (this.isSolidAt(fx, footY)) {
                    body.onGround = true;
                    break;
                }
            }
        }
    };

    // ------------------------------------------------------------------
    // 地形绘制（以格子像素坐标绘制，供区块烘焙使用）
    // ------------------------------------------------------------------
    function drawGround(g, px, py) {
        g.drawRect(px, py, T, T, C.dirt);
        g.drawRect(px, py, T, 5, C.dirtTop);
        g.drawRect(px, py + T * 0.38, T, 3, C.dirtLine);
        g.drawRect(px + T * 0.52, py + T * 0.38, 3, T * 0.24, C.dirtLine);
        g.drawRect(px, py + T * 0.72, T, 3, C.dirtLine);
        g.drawRect(px + T * 0.26, py + T * 0.72, 3, T * 0.28, C.dirtLine);
    }

    function drawBrick(g, px, py) {
        g.drawRect(px, py, T, T, C.brick);
        g.drawRect(px, py, T, 4, C.brickTop);
        g.drawRect(px, py + T * 0.33, T, 3, C.brickLine);
        g.drawRect(px + T * 0.5, py + T * 0.33, 3, T * 0.33, C.brickLine);
        g.drawRect(px, py + T * 0.66, T, 3, C.brickLine);
        g.drawRect(px + T * 0.25, py + T * 0.66, 3, T * 0.34, C.brickLine);
        g.drawRect(px, py + T - 3, T, 3, C.brickLine);
    }

    // 5x7 像素字形（用于问号等块面装饰）
    var GLYPHS = {
        '?': ['01110', '10001', '00001', '00010', '00100', '00100', '00000', '00100'],
        'M': ['10001', '11011', '10101', '10001', '10001', '10001', '10001', '00000'],
        '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100', '00000']
    };

    function drawGlyph(g, ch, cx, cy, scale, color) {
        var map = GLYPHS[ch];
        if (!map) return;
        for (var r = 0; r < map.length; r++) {
            for (var c = 0; c < map[r].length; c++) {
                if (map[r][c] === '1') {
                    g.drawRect(cx + (c - 2.5) * scale, cy + (r - 4) * scale, scale, scale, color);
                }
            }
        }
    }
    MG.drawGlyph = drawGlyph;

    function drawBlock(g, px, py, ch) {
        g.drawRect(px, py, T, T, C.block);
        g.drawRect(px + 2, py + 2, T - 4, 4, C.blockLight);
        g.drawRect(px + 2, py + 2, 4, T - 4, C.blockLight);
        g.drawRect(px, py + T - 4, T, 4, C.blockDark);
        g.drawRect(px + T - 4, py, 4, T, C.blockDark);
        g.drawRect(px, py, T, 3, C.blockDark);
        g.drawRect(px, py, 3, T, C.blockDark);
        drawGlyph(g, ch === 'M' ? 'M' : '?', px + T / 2, py + T / 2 + 1, 5, C.blockDark);
    }

    function drawUsed(g, px, py) {
        g.drawRect(px, py, T, T, C.used);
        g.drawRect(px, py, T, 3, C.usedDark);
        g.drawRect(px, py + T - 3, T, 3, C.usedDark);
        g.drawRect(px, py, 3, T, C.usedDark);
        g.drawRect(px + T - 3, py, 3, T, C.usedDark);
        g.drawRect(px + T * 0.28, py + T * 0.28, 6, 6, C.usedDark);
        g.drawRect(px + T * 0.56, py + T * 0.56, 6, 6, C.usedDark);
    }

    function drawPlatform(g, px, py) {
        g.drawRect(px, py, T, 16, C.brickTop);
        g.drawRect(px, py, T, 4, C.brickLine);
        g.drawRect(px, py + 16, T, 5, C.brickLine);
        g.drawRect(px + T * 0.5 - 2, py + 4, 4, 12, C.brickLine);
    }

    function drawPipe(g, px, py, ch) {
        var isRim = (ch === '[' || ch === ']');
        var isLeft = (ch === '[' || ch === '{');
        g.drawRect(px, py, T, T, C.pipe);
        if (isLeft) {
            g.drawRect(px + 4, py, 8, T, C.pipeLight);
            g.drawRect(px, py, 4, T, C.pipeDark);
        } else {
            g.drawRect(px + T - 10, py, 6, T, C.pipeDark);
            g.drawRect(px + T - 4, py, 4, T, C.pipeDark);
        }
        if (isRim) {
            g.drawRect(px, py, T, 4, C.pipeDark);
            g.drawRect(px, py + 14, T, 4, C.pipeDark);
            if (isLeft) g.drawRect(px - 4, py, 4, 18, C.pipeDark);
            else g.drawRect(px + T, py, 4, 18, C.pipeDark);
        }
    }

    function drawCastle(g, px, py) {
        g.drawRect(px, py, T, T, '#8E8E9E');
        g.drawRect(px, py + T * 0.33, T, 3, '#5E5E70');
        g.drawRect(px + T * 0.5, py + T * 0.33, 3, T * 0.33, '#5E5E70');
        g.drawRect(px, py + T * 0.66, T, 3, '#5E5E70');
    }

    // ---- 1-2 洞窟材质 ----
    function drawRock(g, px, py) {
        g.drawRect(px, py, T, T, C.rock);
        g.drawRect(px, py, T, 4, C.rockLight);
        g.drawRect(px, py + T - 4, T, 4, C.rockDark);
        g.drawRect(px + T * 0.45, py + 6, 4, T * 0.36, C.rockDark);
        g.drawRect(px + 6, py + T * 0.62, T * 0.34, 4, C.rockDark);
        g.drawRect(px + T * 0.72, py + T * 0.7, 5, 5, C.rockLight);
    }

    // 倒挂的钟乳石：一个格子宽，锥尖伸到下一格，视觉上更像岩锥
    function drawStalactite(g, px, py) {
        var tipY = py + T * 1.55;
        g.drawPoly(px, py, [0, 0, T, 0, T * 0.5, tipY - py], C.rock);
        g.drawPoly(px + 5, py, [0, 0, T * 0.34, 0, T * 0.26, (tipY - py) * 0.62], C.rockLight);
        g.drawRect(px, py - 4, T, 5, C.rockDark);
    }

    function drawCaveFloor(g, px, py) {
        g.drawRect(px, py, T, T, C.caveFloor);
        g.drawRect(px, py, T, 5, C.caveFloorTop);
        g.drawRect(px, py + T * 0.4, T, 3, C.caveLine);
        g.drawRect(px + T * 0.5, py + T * 0.4, 3, T * 0.28, C.caveLine);
        g.drawRect(px, py + T * 0.74, T, 3, C.caveLine);
        g.drawRect(px + T * 0.22, py + T * 0.74, 3, T * 0.26, C.caveLine);
    }

    function drawCaveBrick(g, px, py) {
        g.drawRect(px, py, T, T, C.caveBrick);
        g.drawRect(px, py, T, 4, C.caveBrickTop);
        g.drawRect(px, py + T * 0.33, T, 3, C.caveBrickDark);
        g.drawRect(px + T * 0.5, py + T * 0.33, 3, T * 0.33, C.caveBrickDark);
        g.drawRect(px, py + T * 0.66, T, 3, C.caveBrickDark);
        g.drawRect(px + T * 0.25, py + T * 0.66, 3, T * 0.34, C.caveBrickDark);
        g.drawRect(px, py + T - 3, T, 3, C.caveBrickDark);
    }

    // ---- 1-3 云台 ----
    function drawCloudPlat(g, px, py, hasBelow) {
        if (hasBelow) {
            // 云台的内层：素色填充 + 一点暗边，避免每行都画出蓬松边导致横向条纹
            g.drawRect(px, py, T, T, C.cloudPlat);
            g.drawRect(px, py, T, 2, C.cloudPlatDark);
            return;
        }
        g.drawRect(px, py, T, T, C.cloudPlat);
        g.drawRect(px, py + T - 10, T, 10, C.cloudPlatDark);
        g.drawRect(px, py, T, 5, '#FFFFFF');
        g.drawCircle(px + T * 0.28, py + T * 0.3, 9, '#FFFFFF');
        g.drawCircle(px + T * 0.74, py + T * 0.26, 8, '#FFFFFF');
        g.drawRect(px + T * 0.5 - 1, py + T * 0.4, 2, T * 0.6, C.cloudPlatLine);
    }

    /**
     * 绘制单个地格到区块里（px,py 为区块内坐标）
     * below 为该格正下方的格子字符，供需要「分层」的材质区分子层
     */
    MG.drawTile = function (g, ch, px, py, below) {
        switch (ch) {
            case '#': drawGround(g, px, py); break;
            case 'B': drawBrick(g, px, py); break;
            case '?': drawBlock(g, px, py, '?'); break;
            case 'M': case 'F': case 'K': case 'U': drawBlock(g, px, py, '?'); break;
            case 'X': drawUsed(g, px, py); break;
            case '=': drawPlatform(g, px, py); break;
            case '[': case ']': case '{': case '}': drawPipe(g, px, py, ch); break;
            case 'c': drawCastle(g, px, py); break;
            case 'C': drawRock(g, px, py); break;
            case 'D': drawCaveFloor(g, px, py); break;
            case 'S': drawCaveBrick(g, px, py); break;
            case 'T': drawCloudPlat(g, px, py, below === 'T'); break;
            case 'V': drawStalactite(g, px, py); break;
            default: break;
        }
    };

    // ------------------------------------------------------------------
    // 关卡内容
    //   MG.LEVELS 是关卡表，按顺序通关；MG.buildLevel(i) 返回第 i 关
    // ------------------------------------------------------------------

    /** 1-1 双子星原野：草地，教学 → 跑跳 → 台阶 → 冲刺（宽 216 格，四处断崖） */
    function buildGrass() {
        var L = new Level(216, 18);
        L.name = '1-1 双子星原野';
        L.theme = 'grass';

        // 地面（四处断崖，后两处更宽，必须助跑起跳）
        L.ground(0, 58);
        L.ground(61, 31);
        L.ground(96, 44);
        L.ground(144, 32);
        L.ground(180, 36);
        L.pit(58, 3);
        L.pit(92, 4);
        L.pit(140, 4);
        L.pit(176, 4);

        // --- 第一段：教学区 ---
        L.set(9, 11, '?');
        L.set(13, 11, 'B');
        L.set(14, 11, '?');
        L.set(15, 11, 'B');
        L.coinRow(17, 10, 4);
        L.enemy('goomba', 22);
        L.enemy('goomba', 27);
        L.pipe(31, 2);
        L.pipe(38, 3);
        L.set(44, 11, 'B');
        L.set(45, 11, 'M');
        L.set(46, 11, 'B');
        L.enemy('koopa', 51);
        L.pipe(55, 4);
        // 隐藏入口：站在 55 号高水管顶上按「下」钻进地下宝库
        L.warp(55, 11);
        L.coinRow(55, 9, 3);
        // 断崖上的金币
        L.coin(58, 12);
        L.coin(59, 11);
        L.coin(60, 12);

        // --- 第二段：跑跳与浮空平台 ---
        L.fill(63, 11, 5, 1, '=');
        L.coinRow(63, 10, 5);
        L.enemy('goomba', 70);
        L.enemy('goomba', 74);
        L.set(78, 11, 'B');
        L.set(79, 11, '?');
        L.set(80, 11, 'B');
        L.set(81, 11, 'U');            // 1-up 绿蘑菇
        L.set(82, 11, 'B');
        L.pipe(86, 2);
        L.set(88, 8, '?');
        L.enemy('koopa', 90);
        L.coinRow(92, 10, 4);

        // --- 第三段：台阶 + 火焰花 + 星星 ---
        L.stairs(98, 4);
        L.enemy('goomba', 104);
        L.enemy('goomba', 107);
        L.set(110, 11, 'F');            // 火焰花
        L.fill(112, 11, 5, 1, '=');
        L.coinRow(112, 10, 5);
        L.pipe(120, 3);
        L.enemy('koopa', 126);
        L.set(130, 11, 'B');
        L.set(131, 11, '?');
        L.set(132, 11, 'K');            // 无敌星
        L.set(133, 11, '?');
        L.set(134, 11, 'B');
        L.enemy('goomba', 137);
        L.coinRow(140, 11, 4);

        // --- 第四段：连续敌人与高低差 ---
        L.stairs(146, 5);
        L.fill(154, 11, 6, 1, '=');
        L.coinRow(154, 10, 6);
        L.enemy('goomba', 162);
        L.enemy('goomba', 165);
        L.set(168, 10, 'M');
        L.enemy('koopa', 171);
        L.coinRow(176, 11, 4);

        // --- 第五段：终局台阶 ---
        L.enemy('goomba', 184);
        L.enemy('goomba', 187);
        L.set(190, 11, '?');
        L.stairs(194, 6);

        // 终点
        L.flagTx = 203;
        L.castleTx = 209;
        L.fill(209, 11, 5, 4, 'c');
        L.fill(208, 10, 7, 1, 'c');
        L.set(211, 13, ' ');
        L.set(211, 14, ' ');
        L.checkpointTx = 110;

        return L;
    }

    /** 1-2 地下砖窟：低矮洞顶、窄路、多坑，敌人更密（宽 196 格） */
    function buildCave() {
        var L = new Level(196, 18);
        L.name = '1-2 地下砖窟';
        L.theme = 'cave';

        // 洞顶与地面
        L.ceiling(0, 196, 3, 'C');
        L.base(0, 196, 'D', 3);

        // 洞顶垂下的岩锥（纯装饰但也会挡头，跳太高会顶到）
        var spikes = [8, 19, 26, 41, 49, 64, 73, 88, 97, 110, 118, 127, 136, 145, 158, 167, 176, 184];
        for (var s = 0; s < spikes.length; s++) {
            L.set(spikes[s], 3, 'V');
        }

        // --- 第一段：窄路教学 ---
        L.set(7, 10, '?');
        L.set(12, 10, 'S');
        L.set(13, 10, '?');
        L.set(14, 10, 'S');
        L.coinRow(16, 9, 3);
        L.enemy('goomba', 21);
        L.enemy('goomba', 25);
        L.pipe(29, 2);
        L.pit(33, 3);
        L.coin(33, 11);
        L.coin(34, 10);
        L.coin(35, 11);
        L.slab(37, 10, 4, 'S');
        L.coinRow(37, 9, 4);
        L.enemy('koopa', 44);
        L.set(46, 10, 'M');
        L.enemy('koopa', 50);
        L.pit(56, 4);
        L.coin(56, 10);
        L.coin(58, 9);
        L.coin(59, 10);

        // --- 第二段：砖窟与台阶 ---
        L.slab(62, 9, 5, 'S');
        L.coinRow(62, 8, 5);
        L.enemy('goomba', 70);
        L.stairs(73, 4, 'S');
        L.set(79, 10, '?');
        L.pipe(82, 3);
        // 隐藏入口：82 号水管顶（12 行）按下进入宝库
        L.warp(82, 12);
        L.enemy('goomba', 88);
        L.pit(92, 3);
        L.coin(92, 11);
        L.coin(93, 10);
        L.coin(94, 11);
        L.slab(96, 10, 5, 'S');
        L.set(98, 8, '?');
        L.set(100, 10, 'F');           // 火焰花
        L.enemy('koopa', 104);

        // --- 第三段：最后冲刺 ---
        L.stairs(108, 4, 'S');
        L.set(115, 10, 'M');
        L.enemy('goomba', 118);
        L.enemy('goomba', 120);
        L.set(122, 10, 'K');           // 无敌星
        L.pit(124, 4);
        L.slab(127, 10, 4, 'S');
        L.coinRow(127, 9, 4);
        L.stairs(132, 5, 'S');
        L.enemy('goomba', 140);
        L.enemy('koopa', 143);
        L.slab(147, 9, 5, 'S');
        L.set(148, 7, '?');
        L.set(150, 10, 'U');           // 1-up 绿蘑菇
        L.enemy('goomba', 154);

        // --- 第四段：窄坑连跳 ---
        L.pit(158, 3);
        L.slab(162, 10, 4, 'S');
        L.coinRow(162, 9, 4);
        L.enemy('koopa', 167);
        L.pit(171, 3);
        L.slab(175, 10, 5, 'S');
        L.set(177, 8, '?');
        L.enemy('goomba', 180);
        L.enemy('goomba', 182);

        // 终点
        L.flagTx = 186;
        L.castleTx = 190;
        L.fill(190, 11, 5, 4, 'c');
        L.fill(189, 10, 7, 1, 'c');
        L.set(192, 13, ' ');
        L.set(192, 14, ' ');
        L.checkpointTx = 108;

        return L;
    }

    /** 1-3 云端栈道：没有连续地面，全靠云台跳跃（宽 184 格） */
    function buildSky() {
        var L = new Level(184, 18);
        L.name = '1-3 云端栈道';
        L.theme = 'sky';

        // 起始云台
        L.base(0, 10, 'T', 3);
        L.set(6, 9, '?');
        L.coinRow(2, 11, 4);

        // 云台链：落差控制在 2 格内，间隔不超过 3 格
        L.slab(12, 14, 4, 'T');
        L.coinRow(12, 13, 4);
        L.slab(18, 13, 6, 'T');
        L.set(21, 11, '?');
        L.slab(27, 14, 4, 'T');
        L.enemy('goomba', 28, 13);
        L.slab(33, 12, 7, 'T');
        L.coinRow(35, 11, 4);
        L.slab(43, 14, 5, 'T');
        L.set(45, 11, 'S');
        L.set(46, 11, '?');
        L.slab(51, 13, 4, 'T');

        // 中段：宽云台（检查点）+ 双人配合区
        L.base(58, 7, 'T', 3);
        L.enemy('goomba', 61);
        L.enemy('koopa', 63);
        L.coinRow(58, 12, 5);
        L.slab(67, 13, 6, 'T');
        L.coinRow(69, 12, 3);
        L.slab(75, 11, 6, 'T');
        L.set(78, 9, 'M');

        // 后段：连续小云台
        L.base(84, 8, 'T', 3);
        L.enemy('goomba', 86);
        L.enemy('goomba', 89);
        L.slab(93, 12, 5, 'T');
        L.coinRow(94, 11, 4);
        L.slab(100, 14, 5, 'T');
        L.slab(108, 13, 4, 'T');
        L.set(109, 10, 'F');           // 火焰花

        // 终段：更高的落差与更密的敌人
        L.base(115, 7, 'T', 3);
        L.enemy('goomba', 118);
        L.set(117, 11, 'U');           // 1-up 绿蘑菇
        L.set(120, 11, 'K');           // 无敌星
        L.slab(125, 12, 5, 'T');
        L.coinRow(126, 11, 4);
        L.slab(133, 14, 4, 'T');
        L.enemy('koopa', 134, 13);
        L.slab(140, 12, 6, 'T');
        L.set(142, 10, '?');
        L.enemy('goomba', 143, 11);
        L.slab(149, 14, 5, 'T');
        L.base(157, 6, 'T', 3);
        L.enemy('goomba', 159);
        L.slab(166, 13, 4, 'T');
        L.coinRow(166, 12, 4);

        // 终点平台
        L.base(172, 12, 'T', 3);
        L.fill(178, 11, 5, 4, 'c');
        L.fill(177, 10, 7, 1, 'c');
        L.set(180, 13, ' ');
        L.set(180, 14, ' ');
        L.coinRow(173, 12, 4);
        L.enemy('goomba', 175);
        L.flagTx = 173;
        L.castleTx = 178;
        L.checkpointTx = 115;

        return L;
    }

    /** 隐藏宝库：从特定水管按「下」进入，右侧出口水管按「下」返回 */
    function buildBonus() {
        var L = new Level(32, 18);
        L.name = '隐藏宝库';
        L.theme = 'cave';
        L.isBonus = true;

        L.base(0, 32, 'D', 3);
        L.ceiling(0, 32, 3, 'C');

        // 金币墙
        L.coinRow(3, 12, 8);
        L.coinRow(3, 10, 8);
        L.coinRow(3, 8, 8);
        L.coinRow(14, 12, 7);
        L.coinRow(14, 10, 7);
        L.slab(11, 13, 10, 'S');
        L.set(15, 7, '?');
        L.set(18, 9, '?');
        L.set(24, 10, '?');

        L.spawnP1 = { tx: 2, ty: 14 };
        L.spawnP2 = { tx: 4, ty: 14 };
        L.checkpointTx = 2;
        L.flagTx = 999;
        L.castleTx = 999;

        // 出口水管：站在顶上按「下」回到主关卡
        L.pipe(28, 2);
        L.warp(28, 13);
        return L;
    }

    MG.LEVELS = [
        { name: '1-1 双子星原野', theme: 'grass', build: buildGrass },
        { name: '1-2 地下砖窟', theme: 'cave', build: buildCave },
        { name: '1-3 云端栈道', theme: 'sky', build: buildSky }
    ];

    /** 构建隐藏宝库 */
    MG.buildBonusRoom = function () {
        return buildBonus();
    };

    /** 构建第 index 关（默认第一关） */
    MG.buildLevel = function (index) {
        var def = MG.LEVELS[index || 0] || MG.LEVELS[0];
        return def.build();
    };

})(window.MG);
