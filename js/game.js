/**
 * game.js —— 主循环、相机、渲染分层、HUD、状态机与音效
 */
(function (MG) {
    'use strict';

    var T = MG.TILE;
    var C = MG.C;
    var DW = MG.DESIGN_W;
    var DH = MG.DESIGN_H;
    var CHUNK = 8;          // 每个地形区块 8x8 格

    // ==================================================================
    // 音效：纯 WebAudio 合成，无需任何音频文件
    // ==================================================================
    function Sfx() {
        this.ctx = null;
        this.muted = false;
    }

    Sfx.prototype.ac = function () {
        if (this.muted) return null;
        if (!this.ctx) {
            var AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;
            try { this.ctx = new AC(); } catch (e) { return null; }
        }
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return this.ctx;
    };

    Sfx.prototype.blip = function (f1, f2, dur, type, vol) {
        var ac = this.ac();
        if (!ac) return;
        var t = ac.currentTime;
        var osc = ac.createOscillator();
        var gain = ac.createGain();
        osc.type = type || 'square';
        osc.frequency.setValueAtTime(f1, t);
        if (f2 && f2 !== f1) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(vol || 0.07, t + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(t);
        osc.stop(t + dur + 0.02);
    };

    Sfx.prototype.seq = function (notes, type, vol, noteDur) {
        var ac = this.ac();
        if (!ac) return;
        var t0 = ac.currentTime;
        for (var i = 0; i < notes.length; i++) {
            var osc = ac.createOscillator();
            var gain = ac.createGain();
            osc.type = type || 'square';
            var start = t0 + i * noteDur;
            osc.frequency.setValueAtTime(notes[i], start);
            gain.gain.setValueAtTime(0.0001, start);
            gain.gain.exponentialRampToValueAtTime(vol || 0.07, start + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + noteDur * 1.4);
            osc.connect(gain);
            gain.connect(ac.destination);
            osc.start(start);
            osc.stop(start + noteDur * 1.5);
        }
    };

    Sfx.prototype.jump = function () { this.blip(420, 780, 0.14, 'square', 0.05); };
    Sfx.prototype.coin = function () { this.seq([988, 1319], 'square', 0.05, 0.08); };
    Sfx.prototype.stomp = function () { this.blip(300, 110, 0.1, 'triangle', 0.08); };
    Sfx.prototype.bump = function () { this.blip(180, 120, 0.07, 'square', 0.05); };
    Sfx.prototype.kick = function () { this.blip(520, 220, 0.1, 'sawtooth', 0.05); };
    Sfx.prototype.powerUp = function () { this.seq([523, 659, 784, 1047], 'square', 0.05, 0.07); };
    Sfx.prototype.shrink = function () { this.seq([600, 380, 240], 'sawtooth', 0.05, 0.08); };
    Sfx.prototype.die = function () { this.seq([660, 520, 400, 260, 160], 'square', 0.06, 0.11); };
    Sfx.prototype.oneUp = function () { this.seq([784, 1047, 1319], 'square', 0.05, 0.09); };
    Sfx.prototype.step = function () { this.blip(140, 90, 0.04, 'square', 0.02); };
    Sfx.prototype.clear = function () { this.seq([523, 659, 784, 1047, 1319, 1568], 'square', 0.06, 0.13); };

    // ==================================================================
    // HUD
    // ==================================================================
    function Hud(game) {
        this.game = game;
        var layer = game.hudLayer;

        function mkText(size, color, bold) {
            var t = new Laya.Text();
            t.fontSize = size;
            t.color = color;
            t.bold = !!bold;
            t.font = 'Arial, "PingFang SC", "Microsoft YaHei", sans-serif';
            layer.addChild(t);
            return t;
        }

        this.title = mkText(24, '#FFFFFF', true);
        this.title.text = MG.LEVEL_NAME;
        this.title.width = 600;
        this.title.align = 'center';
        this.title.pos(DW / 2 - 300, 18);
        this.title.alpha = 0.9;

        this.p1Name = mkText(22, C.marioRed, true);
        this.p1Name.x = 30; this.p1Name.y = 16;
        this.p1Info = mkText(19, '#FFFFFF', true);
        this.p1Info.x = 30; this.p1Info.y = 46;

        this.p2Name = mkText(22, C.luigiGreen, true);
        this.p2Name.width = 320; this.p2Name.align = 'right';
        this.p2Name.x = DW - 350; this.p2Name.y = 16;
        this.p2Info = mkText(19, '#FFFFFF', true);
        this.p2Info.width = 320; this.p2Info.align = 'right';
        this.p2Info.x = DW - 350; this.p2Info.y = 46;

        this.hint = mkText(16, '#FFFFFF', false);
        this.hint.text = 'P1: A/D 移动 · W/空格 跳跃    P2: ←/→ 移动 · ↑ 跳跃    P 暂停 · R 重开';
        this.hint.width = DW;
        this.hint.align = 'center';
        this.hint.pos(0, DH - 38);
        this.hint.alpha = 0.55;

        this.refresh();
    }

    Hud.prototype.refresh = function () {
        var g = this.game;
        if (!g.p1 || !g.p2) return;
        // 触屏（且没用过键盘）时隐藏键盘提示，底部空间让给虚拟按键
        var touchMode = !!(g.input && g.input.isTouchDevice);
        if (this._touchMode !== touchMode) { this.hint.visible = !touchMode; this._touchMode = touchMode; }
        if (this._nameDone !== true) {
            this.p1Name.text = 'P1 红帽';
            this.p2Name.text = '绿帽 P2';
            this._nameDone = true;
        }
        var a = '分数 ' + pad(g.p1.score, 6) + '   金币 x' + g.p1.coins + '   生命 x' + Math.max(0, g.p1.lives);
        if (a !== this._ca) { this.p1Info.text = a; this._ca = a; }
        var b = '分数 ' + pad(g.p2.score, 6) + '   金币 x' + g.p2.coins + '   生命 x' + Math.max(0, g.p2.lives);
        if (b !== this._cb) { this.p2Info.text = b; this._cb = b; }
    };

    function pad(n, len) {
        var s = String(Math.max(0, Math.round(n)));
        while (s.length < len) s = '0' + s;
        return s;
    }

    // ==================================================================
    // Game
    // ==================================================================
    function Game() {
        this.state = 'title';
        this.time = 0;
        this.camX = 0;
        this.entities = [];
        this.chunks = {};
        this.last = 0;
        this.sfx = new Sfx();
    }

    Game.prototype.boot = async function () {
        await Laya.init({
            designWidth: DW,
            designHeight: DH,
            scaleMode: 'showall',     // 保持 16:9 比例缩放，多余区域留黑边（桌面/移动端表现一致）
            screenMode: 'none',
            backgroundColor: '#0B1020'
        });
        Laya.stage.alignH = 'center';
        Laya.stage.alignV = 'middle';

        this.input = new MG.Input();
        this.levelIndex = 0;

        this.bg = new Laya.Sprite();
        Laya.stage.addChild(this.bg);
        this.bgFar = new Laya.Sprite();
        Laya.stage.addChild(this.bgFar);
        this.tileLayer = new Laya.Sprite();
        Laya.stage.addChild(this.tileLayer);
        this.entityLayer = new Laya.Sprite();
        Laya.stage.addChild(this.entityLayer);
        this.hudLayer = new Laya.Sprite();
        Laya.stage.addChild(this.hudLayer);
        this.uiLayer = new Laya.Sprite();
        Laya.stage.addChild(this.uiLayer);

        this.hud = new Hud(this);
        this.buildTouchUi();
        this.buildOverlay();

        this.resetGame('title');

        this.last = this.now();
        Laya.timer.frameLoop(1, this, this.onFrame);
        var boot = document.getElementById('boot');
        if (boot) boot.style.display = 'none';
    };

    Game.prototype.now = function () {
        return (window.performance && performance.now) ? performance.now() : Date.now();
    };

    // ---------------- 关卡初始化 ----------------
    /**
     * 重置/进入某一关
     * @param {string} state 进入后的状态
     * @param {object|null} carry 需要继承的进度 {p1:{score,coins,lives,small}, p2:{...}}
     */
    Game.prototype.resetGame = function (state, carry) {
        var i;

        // 清理旧实体
        for (i = 0; i < this.entities.length; i++) this.entities[i].destroy();
        this.entities = [];
        while (this.entityLayer.numChildren > 0) {
            this.entityLayer.getChildAt(this.entityLayer.numChildren - 1).removeSelf();
        }

        // 重建地形
        this.level = MG.buildLevel(this.levelIndex || 0);
        this.clearChunks();

        // 玩家
        this.p1 = new MG.Player(this, 0, this.level.spawnP1.tx, this.level.spawnP1.ty);
        this.p2 = new MG.Player(this, 1, this.level.spawnP2.tx, this.level.spawnP2.ty);
        this.entities.push(this.p1, this.p2);

        // 继承上一关的分数、金币、生命与体型
        if (carry) {
            var ps = [this.p1, this.p2];
            var srcs = [carry.p1, carry.p2];
            for (i = 0; i < ps.length; i++) {
                var p = ps[i], s = srcs[i];
                if (!s) continue;
                p.score = s.score || 0;
                p.coins = s.coins || 0;
                p.lives = s.lives === undefined ? MG.LIVES : s.lives;
                if (s.big) { p.setBig(true); p.sync(); }
                p.respawnTx = this.level.spawnP1.tx + i * 3;
                p.invuln = 1.2;
            }
        }

        // 敌人
        for (i = 0; i < this.level.enemies.length; i++) {
            var e = this.level.enemies[i];
            if (e.type === 'goomba') this.entities.push(new MG.Goomba(this, e.tx, e.ty));
            else this.entities.push(new MG.Koopa(this, e.tx, e.ty));
        }
        // 空中金币
        for (i = 0; i < this.level.coinSpots.length; i++) {
            var c = this.level.coinSpots[i];
            this.entities.push(new MG.Coin(this, c.tx * T + 8, c.ty * T + 4));
        }
        // 终点旗杆
        this.flag = new MG.FlagPole(this, this.level.flagTx, 14);
        this.entities.push(this.flag);

        this.camX = 0;
        this.time = 0;
        if (this.hud && this.hud.title) this.hud.title.text = this.level.name;
        this.updateCamera(0);
        this.hud.refresh();
        this.setState(state);
    };

    /** 进入第 index 关；carry 为 true 时继承上一关的分数/生命 */
    Game.prototype.startLevel = function (index, carry) {
        var n = MG.LEVELS.length;
        this.levelIndex = Math.max(0, Math.min(n - 1, index || 0));
        var prog = null;
        if (carry && this.p1 && this.p2) {
            prog = {
                p1: { score: this.p1.score, coins: this.p1.coins, lives: this.p1.lives, big: !this.p1.small },
                p2: { score: this.p2.score, coins: this.p2.coins, lives: this.p2.lives, big: !this.p2.small }
            };
        }
        this.resetGame('play', prog);
    };

    /** 有下一关就进下一关，否则从第一关重开 */
    Game.prototype.nextLevel = function () {
        var idx = this.levelIndex || 0;
        if (idx < MG.LEVELS.length - 1) {
            this.sfx.jump();
            this.startLevel(idx + 1, true);
        } else {
            this.levelIndex = 0;
            this.resetGame('play');
        }
    };

    Game.prototype.setState = function (s) {
        this.state = s;
        this.showOverlay(s);
    };

    // ---------------- 地形区块 ----------------
    Game.prototype.clearChunks = function () {
        for (var k in this.chunks) {
            if (this.chunks.hasOwnProperty(k)) this.chunks[k].sprite.removeSelf();
        }
        this.chunks = {};
    };

    Game.prototype.chunkKey = function (cx, cy) { return cx + '_' + cy; };

    Game.prototype.buildChunk = function (cx, cy) {
        var key = this.chunkKey(cx, cy);
        if (this.chunks[key]) return this.chunks[key];
        var s = new Laya.Sprite();
        s.pos(cx * CHUNK * T, cy * CHUNK * T);
        var g = s.graphics;
        for (var ty = 0; ty < CHUNK; ty++) {
            for (var tx = 0; tx < CHUNK; tx++) {
                var wx = cx * CHUNK + tx;
                var wy = cy * CHUNK + ty;
                var ch = this.level.get(wx, wy);
                if (ch !== ' ') MG.drawTile(g, ch, tx * T, ty * T, this.level.get(wx, wy + 1));
            }
        }
        this.tileLayer.addChild(s);
        // 静态地形缓存成位图，避免每帧重新三角化上千个矩形（移动端帧率关键）
        try { s.cacheAs = 'bitmap'; } catch (e) { /* 老版本引擎忽略即可 */ }
        var rec = { sprite: s, cx: cx, cy: cy };
        this.chunks[key] = rec;
        return rec;
    };

    Game.prototype.invalidateTile = function (tx, ty) {
        var cx = Math.floor(tx / CHUNK);
        var cy = Math.floor(ty / CHUNK);
        var key = this.chunkKey(cx, cy);
        var rec = this.chunks[key];
        if (!rec) return;
        rec.sprite.removeSelf();
        delete this.chunks[key];
        this.buildChunk(cx, cy);
    };

    Game.prototype.ensureVisibleChunks = function () {
        var cx0 = Math.max(0, Math.floor(this.camX / (CHUNK * T)) - 1);
        var cx1 = Math.min(Math.ceil(this.level.w / CHUNK) - 1, Math.floor((this.camX + DW) / (CHUNK * T)) + 1);
        var cy1 = Math.ceil(this.level.h / CHUNK) - 1;
        for (var cx = cx0; cx <= cx1; cx++) {
            for (var cy = 0; cy <= cy1; cy++) this.buildChunk(cx, cy);
        }
    };

    // ---------------- 相机 ----------------
    Game.prototype.updateCamera = function (dt) {
        var lv = this.level;
        var ps = [this.p1, this.p2];
        var minX = 1e9, maxX = -1e9;
        for (var i = 0; i < ps.length; i++) {
            var p = ps[i];
            if (!p.alive || p.out) continue;
            minX = Math.min(minX, p.x);
            maxX = Math.max(maxX, p.x + p.w);
        }
        if (minX > maxX) { minX = 0; maxX = DW; }

        var maxCam = Math.max(0, lv.pixelW - DW);
        var target = (minX + maxX) / 2 - DW / 2;
        target = Math.max(0, Math.min(maxCam, target));

        if (dt <= 0) this.camX = target;
        else this.camX += (target - this.camX) * Math.min(1, dt * 8);

        // 硬约束：两名玩家都必须留在画面里（跨屏时相机会立刻跟过去）
        var cam = this.camX;
        if (maxX > cam + DW - 12) cam = maxX - DW + 12;
        if (minX < cam + 12) cam = minX - 12;
        this.camX = Math.max(0, Math.min(maxCam, cam));

        this.tileLayer.x = -Math.round(this.camX);
        this.entityLayer.x = -Math.round(this.camX);

        // 屏幕边缘作为软墙，双人不能跑出画面
        var left = this.camX + 2;
        var right = this.camX + DW - 2;
        for (var j = 0; j < ps.length; j++) {
            var q = ps[j];
            if (!q.alive) continue;
            if (q.x < left) { q.x = left; if (q.vx < 0) q.vx = 0; }
            if (q.x + q.w > right) { q.x = right - q.w; if (q.vx > 0) q.vx = 0; }
        }
        this.ensureVisibleChunks();
    };

    // ---------------- 主循环 ----------------
    Game.prototype.onFrame = function () {
        var now = this.now();
        var dt = (now - this.last) / 1000;
        this.last = now;
        if (!isFinite(dt) || dt <= 0) dt = 1 / 60;
        if (dt > 0.05) dt = 0.05;

        // 简易 FPS 统计（供调试/性能验证）
        this._fc = (this._fc || 0) + 1;
        if (!this._ft) this._ft = now;
        else if (now - this._ft >= 500) {
            this.fps = Math.round(this._fc * 1000 / (now - this._ft));
            this._fc = 0;
            this._ft = now;
        }

        this.handleGlobalInput();

        if (this.state === 'play') {
            this.time += dt;
            this.update(dt);
        } else if (this.state === 'title') {
            this.time += dt;
            this.updateCamera(dt);
        }

        this.drawBackground();
        this.drawTouchUi();
        this.updateOverlay(dt);
    };

    Game.prototype.handleGlobalInput = function () {
        var pressed = this.input.takePressed();
        var taps = this.input.takeTaps();
        var i, isPause = false, isRestart = false, isStart = false;
        for (i = 0; i < pressed.length; i++) {
            var code = pressed[i];
            if (MG.KEY_PAUSE.indexOf(code) >= 0) isPause = true;
            if (MG.KEY_RESTART.indexOf(code) >= 0) isRestart = true;
            if (MG.KEY_START.indexOf(code) >= 0) isStart = true;
        }
        var pauseTap = false;
        for (i = 0; i < taps.length; i++) {
            if (taps[i].pause) pauseTap = true;
        }

        if (this.state === 'title') {
            if (isStart || taps.length) {
                this.sfx.jump();
                if ((this.levelIndex || 0) !== 0) this.resetGame('play');
                else this.setState('play');
            }
            return;
        }
        if (this.state === 'clear') {
            // Enter / 点击：进下一关（最后一关则从头再来）；R：直接从头
            if (isRestart) { this.levelIndex = 0; this.resetGame('play'); return; }
            if (isStart || taps.length) this.nextLevel();
            return;
        }
        if (this.state === 'gameover') {
            if (isRestart || isStart || taps.length) { this.levelIndex = 0; this.resetGame('play'); }
            return;
        }
        if (this.state === 'pause') {
            if (isPause || pauseTap || taps.length) this.setState('play');
            return;
        }
        if (this.state === 'play') {
            if (isPause || pauseTap) this.setState('pause');
            else if (isRestart) this.resetGame('play');
        }
    };

    Game.prototype.update = function (dt) {
        var i, e;

        // 实体更新
        for (i = 0; i < this.entities.length; i++) {
            e = this.entities[i];
            if (!e.remove) e.update(dt, this);
        }

        this.resolveEnemyCollisions();
        this.resolveItemCollisions();
        this.checkGoal();
        this.handleDeaths();

        // 清理
        for (i = this.entities.length - 1; i >= 0; i--) {
            if (this.entities[i].remove) this.entities.splice(i, 1);
        }

        this.updateCamera(dt);
        this.hud.refresh();
    };

    Game.prototype.isFarOffscreen = function (e) {
        return (e.x < this.camX - 700) || (e.x > this.camX + DW + 700);
    };

    // ---------------- 碰撞：玩家 vs 敌人 ----------------
    Game.prototype.resolveEnemyCollisions = function () {
        var players = [this.p1, this.p2];
        for (var i = 0; i < this.entities.length; i++) {
            var e = this.entities[i];
            if (!e.isEnemy || e.remove) continue;

            // 滑行中的龟壳会撞飞其他敌人
            if (e.shell && e.sliding) {
                for (var j = 0; j < this.entities.length; j++) {
                    var o = this.entities[j];
                    if (o === e || !o.isEnemy || o.remove || o.shell) continue;
                    if (e.aabb(o)) {
                        o.destroy();
                        this.sfx.stomp();
                        this.spawnFloatText(o.x, o.y - 10, '龟壳连击!', '#FFD24A');
                    }
                }
            }

            for (var k = 0; k < players.length; k++) {
                var p = players[k];
                if (!p.alive || p.finished || p.remove) continue;
                if (!e.aabb(p)) continue;

                // 龟壳静止状态：踩上去或被碰到都算踢壳
                if (e.shell && !e.sliding) {
                    e.kick(p.x + p.w / 2 < e.x + e.w / 2 ? 1 : -1);
                    p.vy = Math.min(p.vy, -260);
                    p.addScore(MG.SCORE_STOMP);
                    continue;
                }

                var stomping = p.vy > 40 && (p.y + p.h) - e.y < 26;
                if (stomping) {
                    if (e.type === 'goomba') {
                        e.stomp();
                    } else if (e.type === 'koopa') {
                        e.toShell();
                    }
                    p.vy = MG.STOMP_BOUNCE;
                    p.onGround = false;
                    p.addScore(MG.SCORE_STOMP);
                    this.spawnFloatText(e.x + e.w / 2 - 16, e.y - 10, '+' + MG.SCORE_STOMP, '#FFD24A');
                } else {
                    p.hurt();
                }
            }
        }
    };

    // ---------------- 碰撞：玩家 vs 道具 ----------------
    Game.prototype.resolveItemCollisions = function () {
        var players = [this.p1, this.p2];
        for (var i = 0; i < this.entities.length; i++) {
            var it = this.entities[i];
            if (!it.isItem || it.remove) continue;
            for (var k = 0; k < players.length; k++) {
                var p = players[k];
                if (!p.alive || p.finished) continue;
                if (!it.aabb(p)) continue;

                if (it instanceof MG.Mushroom) {
                    if (it.emerge > 0) continue;
                    p.grow();
                    p.addScore(MG.SCORE_MUSHROOM);
                    this.spawnFloatText(it.x + 4, it.y - 10, '+' + MG.SCORE_MUSHROOM, '#7CFF7C');
                    it.destroy();
                } else if (it instanceof MG.Coin) {
                    if (it.popping) continue;   // 从方块弹出来的金币不重复拾取
                    p.addCoin();
                    this.spawnFloatText(it.x, it.y - 10, '+' + MG.SCORE_COIN, '#FFE066');
                    it.destroy();
                }
            }
        }
    };

    // ---------------- 顶方块 ----------------
    Game.prototype.hitBlock = function (tx, ty, player) {
        var ch = this.level.get(tx, ty);
        if (ch === '?') {
            this.level.set(tx, ty, 'X');
            this.invalidateTile(tx, ty);
            player.addScore(MG.SCORE_BLOCK);
            var coin = new MG.Coin(this, tx * T + 8, ty * T - 4);
            coin.pop();
            this.entities.push(coin);
            player.addCoin();
            this.sfx.bump();
            this.spawnDust(tx * T + T / 2, ty * T, 3);
        } else if (ch === 'M') {
            this.level.set(tx, ty, 'X');
            this.invalidateTile(tx, ty);
            player.addScore(MG.SCORE_BLOCK);
            var m = new MG.Mushroom(this, tx * T + 3, ty * T + T - 20);
            m.emerge = 0.45;
            m.vx = player.dir > 0 ? 90 : -90;
            this.entities.push(m);
            this.sfx.powerUp();
        } else if (ch === 'B') {
            if (!player.small) {
                this.level.set(tx, ty, ' ');
                this.invalidateTile(tx, ty);
                player.addScore(MG.SCORE_BREAK);
                this.spawnDebris(tx * T + T / 2, ty * T + T / 2);
                this.sfx.bump();
            } else {
                this.sfx.bump();
                this.spawnDust(tx * T + T / 2, ty * T, 2);
            }
        } else {
            this.sfx.bump();
        }
    };

    // ---------------- 终点与死亡 ----------------
    Game.prototype.checkGoal = function () {
        var flagX = this.level.flagTx * T + 10;
        var ps = [this.p1, this.p2];
        for (var i = 0; i < ps.length; i++) {
            var p = ps[i];
            if (!p.alive || p.finished) continue;
            if (p.x + p.w > flagX) {
                p.finished = true;
                p.flagStopX = this.level.castleTx * T + 20;
                p.addScore(MG.SCORE_CLEAR);
                this.spawnFloatText(p.x, p.y - 30, '通关 +' + MG.SCORE_CLEAR, '#7CFF7C');
                this.sfx.clear();
            }
        }
        // 双方都结束（通关或没命了）即结算
        var done = true;
        for (var j = 0; j < ps.length; j++) {
            var q = ps[j];
            if (!q.finished && q.lives > 0) done = false;
        }
        if (done && this.state === 'play') {
            this.setState('clear');
        }
    };

    Game.prototype.handleDeaths = function () {
        var ps = [this.p1, this.p2];
        for (var i = 0; i < ps.length; i++) {
            var p = ps[i];
            if (p.alive || p.deadTimer > 0) continue;
            if (p.lives > 0) {
                p.respawn();
            } else if (!p.out) {
                p.out = true;
                p.sprite.visible = false;
            }
        }
        if (this.p1.lives <= 0 && this.p2.lives <= 0 && this.state === 'play') {
            this.setState('gameover');
        }
    };

    // ---------------- 特效 ----------------
    Game.prototype.spawnDust = function (x, y, n) {
        for (var i = 0; i < n; i++) {
            this.entities.push(new MG.Dust(this, x, y,
                (Math.random() - 0.5) * 120, -Math.random() * 90, true));
        }
    };

    Game.prototype.spawnDebris = function (x, y) {
        this.entities.push(new MG.Debris(this, x - 12, y - 12, -180, -420));
        this.entities.push(new MG.Debris(this, x + 2, y - 12, 180, -420));
        this.entities.push(new MG.Debris(this, x - 12, y + 2, -120, -260));
        this.entities.push(new MG.Debris(this, x + 2, y + 2, 120, -260));
    };

    Game.prototype.spawnFloatText = function (x, y, text, color) {
        this.entities.push(new MG.FloatText(this, x + (Math.random() - 0.5) * 26, y, text, color));
    };

    // ---------------- 背景 ----------------
    function lerpColor(a, b, t) {
        var ar = parseInt(a.substr(1, 2), 16), ag = parseInt(a.substr(3, 2), 16), ab = parseInt(a.substr(5, 2), 16);
        var br = parseInt(b.substr(1, 2), 16), bg = parseInt(b.substr(3, 2), 16), bb = parseInt(b.substr(5, 2), 16);
        var r = Math.round(ar + (br - ar) * t).toString(16);
        var g = Math.round(ag + (bg - ag) * t).toString(16);
        var bl = Math.round(ab + (bb - ab) * t).toString(16);
        if (r.length < 2) r = '0' + r;
        if (g.length < 2) g = '0' + g;
        if (bl.length < 2) bl = '0' + bl;
        return '#' + r + g + bl;
    }

    Game.prototype.drawBackground = function () {
        var theme = MG.THEMES[(this.level && this.level.theme) || 'grass'] || MG.THEMES.grass;

        // 天空渐变是静态的，主题变化时重画一次
        if (this.bgDrawn !== theme) {
            try { this.bg.cacheAs = 'none'; } catch (e) { /* ignore */ }
            var g = this.bg.graphics;
            g.clear();
            var bands = 30, bh = DH / bands;
            for (var i = 0; i < bands; i++) {
                g.drawRect(0, Math.floor(i * bh), DW, Math.ceil(bh) + 1,
                    lerpColor(theme.skyTop, theme.skyBottom, i / (bands - 1)));
            }
            try { this.bg.cacheAs = 'bitmap'; } catch (e) { /* ignore */ }
            this.bgDrawn = theme;
        }

        var g2 = this.bgFar.graphics;
        g2.clear();

        // 云（视差 0.2）
        if (theme.clouds) {
            var cs = 460, coff = (this.camX * 0.2) % cs;
            for (var ci = -1; ci < 4; ci++) {
                var cx = ci * cs - coff;
                var cy = 70 + ((ci + 8) % 3) * 58;
                drawCloud(g2, cx, cy);
            }
        }
        // 远山（视差 0.38）
        if (theme.hills) {
            var hs = 540, hoff = (this.camX * 0.38) % hs;
            for (var hi = -1; hi < 4; hi++) {
                drawHill(g2, hi * hs - hoff, 640, 260 + ((hi + 8) % 2) * 70);
            }
        }
        // 近景灌木（视差 0.75）
        if (theme.bushes) {
            var bs = 380, boff = (this.camX * 0.75) % bs;
            for (var bi = -1; bi < 5; bi++) {
                drawBush(g2, bi * bs - boff, 640);
            }
        }
    };

    function drawCloud(g, x, y) {
        g.drawRect(x + 20, y + 18, 90, 26, C.cloud);
        g.drawCircle(x + 34, y + 20, 18, C.cloud);
        g.drawCircle(x + 62, y + 12, 24, C.cloud);
        g.drawCircle(x + 92, y + 22, 17, C.cloud);
        g.drawRect(x + 12, y + 30, 104, 12, C.cloud);
        g.drawRect(x + 24, y + 40, 80, 6, '#DDEBFF');
    }

    function drawHill(g, x, baseY, h) {
        // Laya 的 drawPoly 点集必须是扁平数组
        g.drawPoly(x, baseY, [0, 0, 130, -h, 260, 0], C.hill);
        g.drawPoly(x + 90, baseY, [0, 0, 60, -h * 0.62, 120, 0], C.hillDark);
    }

    function drawBush(g, x, baseY) {
        g.drawRect(x, baseY - 34, 120, 34, C.bush);
        g.drawCircle(x + 26, baseY - 34, 26, C.bush);
        g.drawCircle(x + 62, baseY - 42, 32, C.bush);
        g.drawCircle(x + 96, baseY - 32, 24, C.bush);
        g.drawRect(x, baseY - 12, 120, 12, '#3AA34A');
    }

    // ---------------- 触屏按键 ----------------
    Game.prototype.buildTouchUi = function () {
        this.touchSprite = new Laya.Sprite();
        this.uiLayer.addChild(this.touchSprite);
        this.pauseSprite = new Laya.Sprite();
        this.uiLayer.addChild(this.pauseSprite);
        var g = this.pauseSprite.graphics;
        g.drawCircle(0, 0, 24, '#00000055');
        g.drawRect(-8, -10, 6, 20, '#FFFFFF');
        g.drawRect(2, -10, 6, 20, '#FFFFFF');
        this.pauseSprite.pos(this.input.pauseButton.x, this.input.pauseButton.y);
        this.pauseSprite.visible = this.input.isTouchDevice;
    };

    Game.prototype.drawTouchUi = function () {
        var show = this.input.isTouchDevice && (this.state === 'play' || this.state === 'title');
        this.touchSprite.visible = show;
        this.pauseSprite.visible = this.input.isTouchDevice && this.state === 'play';
        if (!show) return;

        var g = this.touchSprite.graphics;
        g.clear();
        var btns = this.input.buttons;
        for (var i = 0; i < btns.length; i++) {
            var b = btns[i];
            var pressed = this.input.touch[b.p][b.a];
            var fill = pressed ? 'rgba(255,255,255,0.42)' : 'rgba(0,0,0,0.22)';
            g.drawCircle(b.x, b.y, b.r, fill, 'rgba(255,255,255,0.55)', 3);
            drawBtnIcon(g, b);
        }
    };

    function drawBtnIcon(g, b) {
        var col = 'rgba(255,255,255,0.92)';
        var x = b.x, y = b.y;
        // 注意：Laya 的 drawPoly 点集必须是扁平数组 [x1,y1,x2,y2,...]
        if (b.icon === 'left') {
            g.drawPoly(x, y, [-14, 0, 10, -16, 10, 16], col);
        } else if (b.icon === 'right') {
            g.drawPoly(x, y, [14, 0, -10, -16, -10, 16], col);
        } else {
            g.drawPoly(x, y + 2, [0, -16, 16, 10, -16, 10], col);
        }
    }

    // ---------------- 覆盖层（标题 / 暂停 / 结算） ----------------
    Game.prototype.buildOverlay = function () {
        this.overlay = new Laya.Sprite();
        this.uiLayer.addChild(this.overlay);

        var dim = new Laya.Sprite();
        dim.graphics.drawRect(0, 0, DW, DH, 'rgba(4,10,30,0.72)');
        this.overlay.addChild(dim);
        this.overlayDim = dim;

        var self = this;

        function mkText(size, color, bold, y, w) {
            var t = new Laya.Text();
            t.fontSize = size;
            t.color = color;
            t.bold = !!bold;
            t.font = 'Arial, "PingFang SC", "Microsoft YaHei", sans-serif';
            t.width = w || DW;
            t.align = 'center';
            t.y = y;
            t.x = (DW - (w || DW)) / 2;
            self.overlay.addChild(t);
            return t;
        }

        this.ovTitle = mkText(64, '#FFD24A', true, 130);
        this.ovSub = mkText(22, '#9FD3FF', false, 214);
        this.ovBody = mkText(24, '#FFFFFF', false, 300);
        this.ovBody.leading = 16;
        this.ovFoot = mkText(24, '#7CFF7C', true, 600);
        this.overlay.visible = false;
    };

    Game.prototype.showOverlay = function (state) {
        var o = this.overlay;
        if (state === 'play') { o.visible = false; return; }
        o.visible = true;

        if (state === 'title') {
            this.ovTitle.text = '超级玛丽 · 双人同屏';
            this.ovSub.text = 'SUPER MARIO BROS · LOCAL CO-OP';
            this.ovBody.text =
                '玩家 1【红帽】  A / D 移动      W 或 空格 跳跃\n' +
                '玩家 2【绿帽】  ← / → 移动      ↑ 跳跃\n' +
                '手机端：左右下角各有一套虚拟按键，可双人同屏操作\n' +
                '踩敌人得分，顶问号砖出金币与蘑菇，吃蘑菇变大可顶碎砖块\n' +
                '两人都抵达终点旗杆即通关';
            this.ovFoot.text = this.input.isTouchDevice ? '点击屏幕开始' : '按 Enter 或点击屏幕开始';
        } else if (state === 'pause') {
            this.ovTitle.text = '暂停';
            this.ovSub.text = 'PAUSED';
            this.ovBody.text = '按 P 或点击屏幕继续\n按 R 重新开始本关';
            this.ovFoot.text = '';
        } else if (state === 'clear') {
            var more = (this.levelIndex || 0) < MG.LEVELS.length - 1;
            var allDone = this.p1.finished && this.p2.finished;
            this.ovTitle.text = more ? '关卡通关！' : (allDone ? '全部通关！' : '关卡结束');
            this.ovSub.text = this.level.name + '    （第 ' + ((this.levelIndex || 0) + 1) + ' / ' + MG.LEVELS.length + ' 关）';
            this.ovBody.text = 'P1 红帽   分数 ' + pad(this.p1.score, 6) + '   金币 x' + this.p1.coins +
                '\nP2 绿帽   分数 ' + pad(this.p2.score, 6) + '   金币 x' + this.p2.coins;
            this.ovFoot.text = more
                ? (this.input.isTouchDevice ? '点击屏幕进入下一关' : '按 Enter 或点击屏幕进入下一关')
                : '按 R 或点击屏幕重新开始';
        } else if (state === 'gameover') {
            this.ovTitle.text = '游戏结束';
            this.ovSub.text = 'GAME OVER';
            this.ovBody.text = 'P1 红帽   分数 ' + pad(this.p1.score, 6) +
                '\nP2 绿帽   分数 ' + pad(this.p2.score, 6);
            this.ovFoot.text = '按 R 或点击屏幕重新挑战';
        }
    };

    Game.prototype.updateOverlay = function (dt) {
        if (!this.overlay.visible) return;
        if (this.state === 'title' || this.state === 'clear' || this.state === 'gameover') {
            this.ovFoot.alpha = 0.55 + 0.45 * Math.abs(Math.sin(this.time * 2.6));
        }
    };

    // ==================================================================
    // 启动
    // ==================================================================
    MG.Game = Game;

    MG.boot = function () {
        var game = new Game();
        MG.game = game;
        game.boot().catch(function (err) {
            console.error(err);
            var boot = document.getElementById('boot');
            if (boot) boot.textContent = '启动失败：' + (err && err.message ? err.message : err);
        });
    };

})(window.MG);

window.addEventListener('load', function () {
    if (window.MG && window.MG.boot) window.MG.boot();
});
