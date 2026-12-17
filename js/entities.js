/**
 * entities.js —— 所有游戏实体（玩家、敌人、道具、特效）
 * 渲染方式：全部用 Laya.Graphics 的矩形/圆形绘制，无需任何图片资源，
 * 因此单文件即可离线运行，也方便后续替换成美术贴图。
 */
(function (MG) {
    'use strict';

    var C = MG.C;
    var T = MG.TILE;

    // ------------------------------------------------------------------
    // 实体基类
    // ------------------------------------------------------------------
    function Entity(game, x, y, w, h) {
        this.game = game;
        this.x = x; this.y = y; this.w = w; this.h = h;
        this.vx = 0; this.vy = 0;
        this.remove = false;
        this.sprite = new Laya.Sprite();
        this.sprite.mouseEnabled = false;
        game.entityLayer.addChild(this.sprite);
    }

    Entity.prototype.destroy = function () {
        if (this.remove) return;
        this.remove = true;
        this.sprite.removeSelf();
    };

    Entity.prototype.sync = function () {
        this.sprite.pos(Math.round(this.x), Math.round(this.y));
    };

    Entity.prototype.aabb = function (o) {
        return this.x < o.x + o.w && this.x + this.w > o.x &&
            this.y < o.y + o.h && this.y + this.h > o.y;
    };

    // ------------------------------------------------------------------
    // 玩家
    // ------------------------------------------------------------------
    var SMALL_W = 26, SMALL_H = 36, BIG_W = 26, BIG_H = 60;

    function Player(game, index, tx, ty) {
        var size = { w: SMALL_W, h: SMALL_H };
        Entity.call(this, game, tx * T + 6, ty * T + (T - SMALL_H), size.w, size.h);
        this.isPlayer = true;
        this.index = index;                // 0 = 玩家1，1 = 玩家2
        this.name = index === 0 ? 'P1' : 'P2';
        this.cap = index === 0 ? C.marioRed : C.luigiGreen;
        this.capDark = index === 0 ? C.marioRedDark : C.luigiGreenDark;
        this.dir = 1;
        this.small = true;
        this.onGround = false;
        this.coyote = 0;
        this.jumpBuffer = 0;
        this.jumpHeld = false;
        this.invuln = 0;
        this.alive = true;
        this.deadTimer = 0;
        this.finished = false;
        this.animT = 0;
        this.stepT = 0;
        this.lives = MG.LIVES;
        this.score = 0;
        this.coins = 0;
        this.respawnTx = tx;
        this.respawnTy = ty;
        this.spawnTx = tx;
        this.spawnTy = ty;
        this.crouching = false;
        this.fire = false;        // 吃过火焰花：可以按 B 发射火球
        this.starT = 0;           // 无敌星剩余时间（秒）
        this.runHeld = false;      // 上一帧的加速键状态（用于检测按下瞬间）
        this.fireCd = 0;           // 火球冷却
        this.shots = 0;            // 场上属于自己的火球数量
        // 跑动状态：双击方向键进入，松开方向 / 按下蹲键 / 落地后取消
        this.dash = false;         // 是否处于跑动状态
        this.dashDir = 0;          // 跑动方向（1 右 / -1 左）
        this.tapT = 99;            // 距离上一次按下方向键过了多久（秒）
        this.tapDir = 0;           // 上一次按下的是哪个方向
        this.prevLeft = false;     // 上一帧方向键状态，用于检测「按下瞬间」
        this.prevRight = false;
    }
    Player.prototype = Object.create(Entity.prototype);
    Player.prototype.constructor = Player;

    Player.prototype.reset = function (tx, ty) {
        this.setBig(false);
        this.x = tx * T + 6;
        this.y = ty * T + (T - this.h);
        this.vx = 0; this.vy = 0;
        this.alive = true;
        this.finished = false;
        this.out = false;
        this.invuln = 1.2;      // 复活后短暂无敌，避免刚出生就被撞死
        this.deadTimer = 0;
        this.dir = 1;
        this.sprite.rotation = 0;
        this.sprite.alpha = 1;
        this.sprite.visible = true;
        this.fire = false;
        this.starT = 0;
        this.runHeld = false;
        this.fireCd = 0;
        this.shots = 0;
        this.dash = false;
        this.dashDir = 0;
        this.tapT = 99;
        this.tapDir = 0;
        this.prevLeft = false;
        this.prevRight = false;
    };

    Player.prototype.setBig = function (big) {
        var wasFeet = this.y + this.h;
        this.small = !big;
        this.w = big ? BIG_W : SMALL_W;
        this.h = big ? BIG_H : SMALL_H;
        this.y = wasFeet - this.h;   // 保持脚底位置不变
        this.crouching = false;
        if (!big) this.fire = false; // 掉回小个子时失去火焰能力
    };

    /** 蹲下 / 站起：脚底不变，只有高度变化；站起前检查头顶空间（大个子 60→36，小个子 36→26） */
    Player.prototype.setCrouch = function (on) {
        var standH = this.small ? SMALL_H : BIG_H;
        var crouchH = this.small ? MG.CROUCH_SMALL_H : MG.CROUCH_H;
        if (!on && this.crouching) {
            // 试图站起：头顶两格内有实心块就继续蹲着
            var lv = this.game.level;
            var feet = this.y + this.h;
            var topY = feet - standH;
            var tx0 = Math.floor((this.x + 2) / T);
            var tx1 = Math.floor((this.x + this.w - 2) / T);
            var ty0 = Math.floor(topY / T);
            var ty1 = Math.floor((this.y + this.h - 2) / T);
            for (var tx = tx0; tx <= tx1; tx++) {
                for (var ty = ty0; ty <= ty1; ty++) {
                    if (lv.isSolidAt(tx, ty)) return;
                }
            }
        }
        var feet2 = this.y + this.h;
        var changed = (this.crouching !== !!on);
        this.crouching = !!on;
        this.h = on ? crouchH : standH;
        this.y = feet2 - this.h;
        // 蹲下 / 起身时踢一点尘，给按键一个即时反馈
        if (changed && this.game && this.onGround) {
            this.game.spawnDust(this.x + this.w / 2, feet2, 2);
        }
    };

    Player.prototype.addScore = function (n) {
        this.score += n;
        this.game.hud.refresh();
    };

    Player.prototype.addCoin = function () {
        this.coins++;
        this.addScore(MG.SCORE_COIN);
        if (this.coins > 0 && this.coins % MG.COINS_PER_LIFE === 0) {
            this.lives++;
            this.game.sfx.oneUp();
        }
        this.game.sfx.coin();
        this.game.hud.refresh();
    };

    Player.prototype.update = function (dt) {
        var g = this.game, inp = g.input;

        if (!isFinite(this.x) || !isFinite(this.y) || !isFinite(this.vx) || !isFinite(this.vy)) {
            this.vx = 0; this.vy = 0;
            if (!isFinite(this.x)) this.x = 200;
            if (!isFinite(this.y)) this.y = 400;
        }

        // 死亡：旋转坠落，等待复活
        if (!this.alive) {
            this.deadTimer -= dt;
            this.vy += MG.GRAVITY * 0.8 * dt;
            this.y += this.vy * dt;
            this.sprite.rotation += 360 * dt;
            this.sync();
            return;
        }

        this.animT += dt;
        if (this.invuln > 0) this.invuln -= dt;
        if (this.starT > 0) this.starT = Math.max(0, this.starT - dt);
        if (this.fireCd > 0) this.fireCd -= dt;

        // 已到达终点：自动向右走一小段后站定
        if (this.finished) {
            this.vx *= 0.9;
            if (this.x < this.flagStopX) {
                this.vx = Math.min(160, this.vx + 900 * dt);
                this.dir = 1;
            }
            this.vy += MG.GRAVITY * dt;
            g.level.moveBody(this, dt);
            this.sync();
            this.draw();
            return;
        }

        var left = inp.isDown(this.index, 'left');
        var right = inp.isDown(this.index, 'right');
        var jump = inp.isDown(this.index, 'jump');
        var wantDown = inp.isDown(this.index, 'down');
        var run = inp.isDown(this.index, 'run');

        // 跑动状态机：必须「双击方向键」才进入跑动，一直按住方向键只是普通行走
        this.tapT += dt;
        var pressLeft = left && !this.prevLeft;
        var pressRight = right && !this.prevRight;
        this.prevLeft = left;
        this.prevRight = right;
        if (pressLeft || pressRight) {
            var tapDirNow = pressLeft ? -1 : 1;
            if (this.tapDir === tapDirNow && this.tapT <= MG.DASH_TAP_TIME) {
                this.dash = true;
                this.dashDir = tapDirNow;
                this.tapDir = 0;      // 连按三下不会反复触发
                this.tapT = 99;
            } else {
                this.tapDir = tapDirNow;
                this.tapT = 0;
            }
        }

        // 火焰马里奥：按住 B（加速键）的瞬间发射一颗火球，同屏最多 MG.MAX_FIREBALLS 颗
        var runEdge = run && !this.runHeld;
        this.runHeld = run;
        if (this.fire && runEdge && this.fireCd <= 0 && this.shots < MG.MAX_FIREBALLS) {
            this.fireCd = MG.FIRE_COOLDOWN;
            this.shots++;
            var fbx = this.dir > 0 ? this.x + this.w - 2 : this.x - 12;
            var fby = this.y + (this.crouching ? 8 : Math.min(16, this.h * 0.4));
            g.entities.push(new Fireball(g, fbx, fby, this.dir, this));
            g.sfx.fire();
        }

        // B 键（加速键）按下的瞬间，如果正在移动，也可以直接进入跑动（方便手机只用一个键）
        if (runEdge && Math.abs(this.vx) > 40) {
            this.dash = true;
            this.dashDir = this.dir;
        }

        // 下蹲：按“下”缩成蹲姿（脚底不动），小个子/大个子都能蹲，只在落地状态生效
        var wantCrouch = wantDown && (this.onGround || this.crouching);
        if (wantCrouch !== this.crouching) this.setCrouch(wantCrouch);

        var accel = this.onGround ? MG.ACCEL : MG.AIR_ACCEL;

        // 水平移动（蹲着时不能走）
        if (this.crouching) {
            if (this.onGround) this.vx = 0;
        } else if (left && !right) {
            this.vx -= accel * dt;
            this.dir = -1;
        } else if (right && !left) {
            this.vx += accel * dt;
            this.dir = 1;
        } else if (this.onGround) {
            var f = MG.FRICTION * dt;
            if (Math.abs(this.vx) <= f) this.vx = 0;
            else this.vx -= Math.sign(this.vx) * f;
        }
        var maxSp = this.dash ? MG.RUN_SPEED : MG.MAX_SPEED;
        this.vx = Math.max(-maxSp, Math.min(maxSp, this.vx));

        // 跑动取消条件：按下「下」/ 松开方向 / 反向跑
        if (this.dash) {
            if (wantDown || this.crouching) this.dash = false;
            else if (!left && !right) this.dash = false;
            else if ((left && this.dashDir > 0) || (right && this.dashDir < 0)) this.dash = false;
        }

        // 跳跃：土狼时间 + 输入缓冲 + 松手截断形成小跳（蹲着不能跳）
        if (jump && !this.jumpHeld && !this.crouching) this.jumpBuffer = MG.JUMP_BUFFER;
        this.jumpHeld = jump;
        this.jumpBuffer -= dt;
        this.coyote = this.onGround ? MG.COYOTE_TIME : this.coyote - dt;

        if (this.jumpBuffer > 0 && this.coyote > 0) {
            // 跑跳：只有处于「跑动状态」起跳才有加成，普通行走（按住方向键）没有加成
            var runRatio = this.dash ? Math.min(Math.abs(this.vx) / MG.RUN_SPEED, 1) : 0;
            this.vy = MG.JUMP_SPEED - MG.JUMP_RUN_BONUS * runRatio;
            this.jumpBuffer = 0;
            this.coyote = 0;
            this.onGround = false;
            g.sfx.jump();
            g.spawnDust(this.x + this.w / 2, this.y + this.h, 3);
        }
        if (!jump && this.vy < MG.JUMP_CUT) this.vy = MG.JUMP_CUT;

        // 重力
        this.vy += MG.GRAVITY * dt;
        if (this.vy > MG.MAX_FALL) this.vy = MG.MAX_FALL;

        var wasGround = this.onGround;
        g.level.moveBody(this, dt);

        // 跳跃完成后取消跑动状态（起跳时还在空中就保持跑动）
        if (!wasGround && this.onGround && this.dash) this.dash = false;

        // 顶头：触发方块效果
        if (this.headHits) {
            var best = null, bestD = 1e9;
            for (var i = 0; i < this.headHits.length; i++) {
                var d = Math.abs((this.headHits[i].tx + 0.5) * T - (this.x + this.w / 2));
                if (d < bestD) { bestD = d; best = this.headHits[i]; }
            }
            if (best) g.hitBlock(best.tx, best.ty, this);
        }

        // 落地扬尘
        if (!wasGround && this.onGround && Math.abs(this.vy) < 10) {
            g.spawnDust(this.x + this.w / 2, this.y + this.h, 2);
        }

        // 掉出关卡
        if (this.y > MG.PIT_Y) this.die(true);

        // 音效节奏：跑动脚步声
        if (this.onGround && Math.abs(this.vx) > 60) {
            this.stepT += dt;
            if (this.stepT > 0.18) {
                this.stepT = 0;
                g.sfx.step();
            }
        }

        // 复活点推进
        if (this.x > g.level.checkpointTx * T) {
            this.respawnTx = Math.max(this.respawnTx, g.level.checkpointTx);
        }

        this.sync();
        this.draw();
    };

    Player.prototype.grow = function () {
        if (!this.small) return;
        this.setBig(true);
        this.game.sfx.powerUp();
        this.invuln = Math.max(this.invuln, 0.6);
    };

    /** 吃火焰花：小个子先变大，然后获得发射火球的能力 */
    Player.prototype.eatFlower = function () {
        if (this.small) this.setBig(true);
        this.fire = true;
        this.fireCd = 0;
        this.invuln = Math.max(this.invuln, 0.6);
        this.game.sfx.powerUp();
    };

    /** 吃无敌星：一段时间内无敌，撞到敌人直接把敌人消灭 */
    Player.prototype.eatStar = function () {
        this.starT = MG.STAR_TIME;
        this.game.sfx.star();
    };

    Player.prototype.isStar = function () { return this.starT > 0; };

    /** 受伤：火马里奥→大个子→小个子→死亡；无敌星期间完全免疫 */
    Player.prototype.hurt = function () {
        if (this.invuln > 0 || !this.alive || this.starT > 0) return;
        if (this.fire) {
            this.fire = false;
            this.setBig(true);
            this.invuln = MG.INVULN_TIME;
            this.game.sfx.shrink();
            this.game.spawnDust(this.x + this.w / 2, this.y + this.h / 2, 5);
        } else if (!this.small) {
            this.setBig(false);
            this.invuln = MG.INVULN_TIME;
            this.game.sfx.shrink();
            this.game.spawnDust(this.x + this.w / 2, this.y + this.h / 2, 5);
        } else {
            this.die(false);
        }
    };

    Player.prototype.die = function (fell) {
        if (!this.alive) return;
        this.alive = false;
        // 无限生命模式：不掉命（HUD 固定显示 999）
        if (!this.game.infiniteLives) this.lives = Math.max(0, this.lives - 1);
        this.deadTimer = MG.DEATH_DELAY;
        this.vy = fell ? 0 : -520;
        this.vx = 0;
        this.crouching = false;
        this.game.sfx.die();
        this.game.hud.refresh();
    };

    Player.prototype.respawn = function () {
        this.reset(this.respawnTx, this.respawnTy);
        this.sync();
        this.game.hud.refresh();
    };

    // ------------------------------------------------------------------
    // 玩家绘制（像素块拼贴）
    // ------------------------------------------------------------------
    Player.prototype.draw = function () {
        var sp = this.sprite;
        var g = sp.graphics;
        var big = !this.small;
        var W = this.w;

        // 无敌闪烁
        sp.alpha = (this.invuln > 0 && this.alive)
            ? (Math.sin(this.animT * 30) > 0 ? 0.35 : 1)
            : 1;
        if (!this.alive) sp.alpha = 1;
        // 蹲姿是独立像素姿势，不再整体压扁
        sp.scaleY = 1;

        g.clear();

        var flip = this.dir < 0;
        var dy = 0;   // 跑动时的整体上下起伏（做出跑步的「颠」感）
        function R(x, y, w, h, color) {
            g.drawRect(flip ? W - x - w : x, y + dy, w, h, color);
        }

        var cap = this.cap, capDark = this.capDark;
        var overalls = C.overalls, overallsDark = C.overallsDark;
        var skin = C.skin, hair = C.hair, shoe = C.shoe;

        // 火焰马里奥：白衣红帽
        if (this.fire) { overalls = C.fireWhite; overallsDark = C.fireWhiteDark; }
        // 无敌星：整套配色快速循环（原版星星的彩虹闪烁）
        if (this.starT > 0) {
            var PAL = [
                ['#FF4D4D', '#B32424', '#FFE066', '#FFF6C8'],
                ['#4DFF7A', '#1FA34A', '#FFF066', '#FFFBD0'],
                ['#4D9BFF', '#1F4FA3', '#FFFFFF', '#DCEBFF'],
                ['#FFD24A', '#C98A0A', '#FFF3D6', '#FFFFFF']
            ];
            var pk = PAL[Math.floor(this.animT * 14) % PAL.length];
            cap = pk[0]; capDark = pk[1]; overalls = pk[2]; overallsDark = pk[3];
        }

        var walking = this.onGround && Math.abs(this.vx) > 40;
        var phase = Math.floor(this.animT * 12) % 2;   // 两帧走路动画
        var jumping = !this.onGround;
        var dashing = this.dash && Math.abs(this.vx) > 60;
        var runPhase = Math.floor(this.animT * 26) % 4;   // 四帧跑步动画（节奏约走路的 2 倍）
        if (dashing && this.onGround) dy = (runPhase % 2 === 1) ? -2 : 0;   // 蹬地那两帧整体抬起 2px

        if (!big) {
            if (this.crouching) {
                // -------- 小个子蹲下：26x26 蹲姿（帽压低、腿收拢） --------
                R(4, 0, 17, 4, cap);
                R(2, 4, 22, 3, cap);
                R(2, 6, 5, 5, hair);
                R(6, 6, 15, 8, skin);
                R(15, 8, 3, 3, hair);
                R(12, 11, 9, 3, hair);
                R(4, 10, 3, 3, C.skinDark);
                R(3, 14, 20, 5, cap);
                R(13, 14, 9, 3, capDark);
                R(5, 18, 16, 4, overalls);
                R(1, 15, 4, 4, cap);
                R(21, 15, 4, 4, skin);
                R(5, 22, 7, 4, overalls);
                R(14, 22, 7, 4, overalls);
                R(3, 25, 9, 3, shoe);
                R(14, 25, 9, 3, shoe);
            } else {
            // -------- 小个子 26x36 --------
            R(4, 0, 17, 4, cap);
            R(2, 4, 22, 3, cap);
            R(2, 7, 5, 6, hair);
            R(6, 7, 15, 10, skin);
            R(15, 9, 3, 4, hair);
            R(12, 14, 9, 3, hair);
            R(4, 12, 3, 4, C.skinDark);
            R(4, 17, 18, 6, cap);
            R(13, 17, 9, 3, capDark);
            R(6, 21, 14, 9, overalls);
            R(8, 17, 3, 6, overalls);
            R(15, 17, 3, 6, overalls);
            R(9, 23, 2, 2, C.coin);
            R(15, 23, 2, 2, C.coin);
            R(2, 18, 4, 6, cap);
            R(1, 23, 4, 4, skin);
            if (jumping) {
                R(5, 30, 7, 4, overalls);
                R(14, 30, 7, 4, overalls);
                R(3, 33, 9, 3, shoe);
                R(15, 33, 9, 3, shoe);
                if (dashing) { R(20, 18, 4, 5, cap); R(21, 23, 4, 4, skin); }
            } else if (dashing && this.onGround) {
                // -------- 小个子跑动：四帧大跨步 + 前臂摆动 --------
                if (runPhase === 0) {
                    R(1, 29, 9, 5, overalls); R(16, 30, 7, 4, overalls);
                    R(0, 33, 12, 3, shoe);    R(16, 33, 9, 3, shoe);
                } else if (runPhase === 1) {
                    R(5, 29, 7, 4, overalls); R(15, 29, 8, 4, overalls);
                    R(3, 32, 10, 3, shoe);    R(16, 32, 10, 3, shoe);
                } else if (runPhase === 2) {
                    R(2, 30, 8, 4, overalls); R(16, 29, 9, 5, overalls);
                    R(1, 33, 10, 3, shoe);    R(17, 33, 8, 3, shoe);
                } else {
                    R(6, 30, 7, 4, overalls); R(14, 29, 8, 4, overalls);
                    R(4, 33, 10, 3, shoe);    R(15, 31, 10, 3, shoe);
                }
                if (runPhase % 2 === 0) { R(20, 17, 4, 6, cap); R(21, 22, 4, 4, skin); }
                else { R(2, 18, 4, 5, cap); R(1, 23, 4, 4, skin); }
            } else if (walking) {
                if (phase === 0) {
                    R(3, 30, 7, 4, overalls);
                    R(15, 30, 6, 4, overalls);
                    R(0, 33, 10, 3, shoe);
                    R(14, 33, 11, 3, shoe);
                } else {
                    R(6, 30, 6, 4, overalls);
                    R(14, 30, 8, 4, overalls);
                    R(4, 33, 10, 3, shoe);
                    R(16, 33, 10, 3, shoe);
                }
            } else {
                R(6, 30, 6, 4, overalls);
                R(14, 30, 6, 4, overalls);
                R(4, 33, 9, 3, shoe);
                R(14, 33, 9, 3, shoe);
            }
            }
        } else if (this.crouching) {
            // -------- 大个子蹲下：独立的 26x36 蹲姿（帽子压低、腿蜷起、手臂前伸） --------
            R(3, 0, 19, 4, cap);
            R(1, 4, 24, 3, cap);
            R(2, 7, 4, 7, hair);
            R(6, 7, 16, 10, skin);
            R(16, 11, 3, 4, hair);
            R(11, 16, 11, 3, hair);
            R(4, 12, 3, 4, C.skinDark);
            // 压短的上身
            R(3, 18, 20, 6, cap);
            R(14, 18, 9, 3, capDark);
            R(5, 21, 16, 5, overalls);
            R(8, 18, 3, 5, overalls);
            R(15, 18, 3, 5, overalls);
            // 手臂：一只在前撑地，一只收在身侧
            R(0, 20, 5, 6, cap);
            R(21, 20, 5, 5, skin);
            // 蜷起的腿 + 鞋
            R(4, 26, 8, 5, overalls);
            R(14, 26, 8, 5, overalls);
            R(2, 31, 11, 5, shoe);
            R(14, 31, 11, 5, shoe);
        } else {
            // -------- 大个子 26x60 --------
            R(4, 0, 18, 5, cap);
            R(1, 5, 24, 4, cap);
            R(1, 9, 6, 8, hair);
            R(6, 9, 16, 14, skin);
            R(16, 12, 3, 5, hair);
            R(11, 20, 11, 4, hair);
            R(3, 16, 4, 6, C.skinDark);
            R(3, 23, 20, 9, cap);
            R(14, 23, 9, 4, capDark);
            R(5, 30, 16, 16, overalls);
            R(8, 23, 4, 8, overalls);
            R(15, 23, 4, 8, overalls);
            R(9, 33, 2, 2, C.coin);
            R(16, 33, 2, 2, C.coin);
            R(1, 25, 4, 9, cap);
            R(0, 33, 4, 5, skin);
            if (jumping) {
                R(4, 46, 8, 9, overalls);
                R(14, 46, 8, 9, overalls);
                R(2, 54, 11, 6, shoe);
                R(14, 54, 11, 6, shoe);
                if (dashing) { R(19, 27, 5, 8, cap); R(20, 35, 4, 4, skin); }
            } else if (dashing && this.onGround) {
                // -------- 大个子跑动：四帧大跨步，步幅比走路更大、节奏更快 --------
                if (runPhase === 0) {
                    R(1, 44, 9, 11, overalls); R(16, 46, 7, 9, overalls);
                    R(0, 54, 13, 6, shoe);     R(17, 54, 8, 6, shoe);
                } else if (runPhase === 1) {
                    R(4, 46, 8, 8, overalls);  R(15, 46, 8, 8, overalls);
                    R(2, 53, 11, 7, shoe);     R(15, 53, 11, 7, shoe);
                } else if (runPhase === 2) {
                    R(2, 46, 7, 9, overalls);  R(16, 44, 9, 11, overalls);
                    R(1, 54, 8, 6, shoe);      R(14, 54, 13, 6, shoe);
                } else {
                    R(5, 46, 8, 8, overalls);  R(14, 46, 8, 8, overalls);
                    R(4, 53, 11, 7, shoe);     R(14, 53, 11, 7, shoe);
                }
                if (runPhase % 2 === 0) { R(19, 26, 5, 8, cap); R(20, 34, 4, 4, skin); }
                else { R(2, 27, 4, 7, cap); R(1, 34, 4, 4, skin); }
            } else if (walking) {
                if (phase === 0) {
                    R(2, 46, 8, 9, overalls);
                    R(14, 46, 7, 9, overalls);
                    R(0, 54, 11, 6, shoe);
                    R(13, 54, 12, 6, shoe);
                } else {
                    R(6, 46, 8, 9, overalls);
                    R(16, 46, 8, 9, overalls);
                    R(4, 54, 11, 6, shoe);
                    R(16, 54, 12, 6, shoe);
                }
            } else {
                R(5, 46, 7, 9, overalls);
                R(15, 46, 7, 9, overalls);
                R(3, 54, 10, 6, shoe);
                R(14, 54, 10, 6, shoe);
            }
        }
    };

    // ------------------------------------------------------------------
    // 栗宝宝（Goomba）
    // ------------------------------------------------------------------
    function Goomba(game, tx, ty) {
        Entity.call(this, game, tx * T + 2, (ty + 1) * T - 36, 36, 36);
        this.isEnemy = true;
        this.type = 'goomba';
        this.vx = -70;
        this.alive = true;
        this.squashTimer = 0;
        this.stompable = true;
    }
    Goomba.prototype = Object.create(Entity.prototype);
    Goomba.prototype.constructor = Goomba;

    Goomba.prototype.update = function (dt) {
        if (!this.alive) {
            this.squashTimer -= dt;
            if (this.squashTimer <= 0) this.destroy();
            this.sync();
            this.draw();
            return;
        }
        if (this.game.isFarOffscreen(this)) {
            this.destroy();
            return;
        }
        this.vy += MG.GRAVITY * dt;
        if (this.vy > MG.MAX_FALL) this.vy = MG.MAX_FALL;
        this.vx = Math.sign(this.vx || -1) * 70;
        this.hitWallX = 0;
        this.game.level.moveBody(this, dt);
        // 不越过出生安全区，避免敌人堵在家门口
        if (this.x < 260) { this.x = 260; this.vx = Math.abs(this.vx); }
        if (this.hitWallX) this.vx = -this.vx;
        if (this.y > MG.PIT_Y) { this.destroy(); return; }
        this.x += 0;   // 位置已由 moveBody 处理
        this.sync();
        this.draw();
    };

    Goomba.prototype.stomp = function () {
        this.alive = false;
        this.squashTimer = 0.35;
        this.h = 14;
        this.y += 22;
        this.vx = 0;
        this.game.sfx.stomp();
    };

    Goomba.prototype.draw = function () {
        var g = this.sprite.graphics;
        g.clear();
        if (!this.alive) {
            g.drawRect(2, 4, 32, 10, C.goombaDark);
            g.drawRect(8, 2, 20, 4, C.goomba);
            return;
        }
        var wob = Math.sin(this.game.time * 8) * 2;
        g.drawRect(4, 4, 28, 18, C.goomba);
        g.drawRect(2, 9, 32, 9, C.goomba);
        g.drawRect(6, 2, 24, 4, C.goomba);
        g.drawRect(9, 5, 9, 3, '#B06B33');
        g.drawRect(9, 12, 8, 9, '#FFFFFF');
        g.drawRect(20, 12, 8, 9, '#FFFFFF');
        g.drawRect(11, 15, 4, 6, '#2A1A0A');
        g.drawRect(22, 15, 4, 6, '#2A1A0A');
        g.drawRect(8, 9, 10, 3, C.goombaDark);
        g.drawRect(19, 9, 10, 3, C.goombaDark);
        g.drawRect(2 + wob, 25, 12, 10, C.goombaDark);
        g.drawRect(22 - wob, 25, 12, 10, C.goombaDark);
    };

    // ------------------------------------------------------------------
    // 乌龟（Koopa）：踩一下变龟壳，龟壳可被踢飞
    // ------------------------------------------------------------------
    function Koopa(game, tx, ty) {
        Entity.call(this, game, tx * T + 3, (ty + 1) * T - 54, 34, 54);
        this.isEnemy = true;
        this.type = 'koopa';
        this.vx = -60;
        this.alive = true;
        this.stompable = true;
        this.shell = false;      // 是否处于龟壳形态
        this.sliding = false;    // 龟壳是否被踢动
    }
    Koopa.prototype = Object.create(Entity.prototype);
    Koopa.prototype.constructor = Koopa;

    Koopa.prototype.toShell = function () {
        if (this.shell) return;
        this.shell = true;
        this.sliding = false;
        this.vx = 0;
        var feet = this.y + this.h;
        this.h = 32;
        this.w = 36;
        this.y = feet - this.h;
        this.game.sfx.stomp();
    };

    Koopa.prototype.kick = function (dir) {
        this.shell = true;
        this.sliding = true;
        this.vx = 460 * dir;
        this.game.sfx.kick();
    };

    Koopa.prototype.update = function (dt) {
        if (this.game.isFarOffscreen(this)) {
            this.destroy();
            return;
        }
        this.vy += MG.GRAVITY * dt;
        if (this.vy > MG.MAX_FALL) this.vy = MG.MAX_FALL;
        if (this.sliding) {
            this.vx = Math.sign(this.vx) * 460;
        } else if (!this.shell) {
            this.vx = Math.sign(this.vx || -1) * 60;
        } else {
            this.vx = 0;
        }
        this.hitWallX = 0;
        this.game.level.moveBody(this, dt);
        if (this.x < 260) { this.x = 260; this.vx = Math.abs(this.vx); }
        if (this.hitWallX && this.sliding) {
            this.vx = -this.vx;
            this.game.sfx.bump();
        }
        if (this.y > MG.PIT_Y) { this.destroy(); return; }
        this.sync();
        this.draw();
    };

    Koopa.prototype.draw = function () {
        var g = this.sprite.graphics;
        g.clear();
        var flip = this.vx > 0;
        var W = this.w;
        function R(x, y, w, h, c) {
            g.drawRect(flip ? W - x - w : x, y, w, h, c);
        }
        if (this.shell) {
            // 龟壳
            R(2, 4, 32, 20, C.koopaShell);
            R(6, 8, 24, 12, C.koopaShellDark);
            R(10, 11, 16, 6, '#2FA85E');
            R(2, 22, 32, 8, C.koopaSkin);
            if (this.sliding) {
                var sp = Math.sin(this.game.time * 30) * 2;
                R(6, 26, 6, 6, C.koopaShellDark);
                R(24 + sp, 26, 6, 6, C.koopaShellDark);
            }
        } else {
            // 乌龟本体
            R(4, 20, 26, 26, C.koopaShell);
            R(8, 24, 18, 18, C.koopaShellDark);
            R(12, 28, 10, 10, '#35A64B');
            R(6, 2, 20, 16, C.koopaSkin);
            R(20, 7, 4, 5, '#2A1A0A');
            R(22, 14, 9, 4, '#2A1A0A');
            R(4, 46, 10, 8, C.koopaSkin);
            R(20, 46, 10, 8, C.koopaSkin);
        }
    };

    // ------------------------------------------------------------------
    // 蘑菇道具
    // ------------------------------------------------------------------
    function Mushroom(game, x, y) {
        Entity.call(this, game, x, y, 34, 34);
        this.isItem = true;
        this.vx = 90;
        this.emerge = 0.6;       // 从方块里冒出来的动画时间
        this.baseY = y;
    }
    Mushroom.prototype = Object.create(Entity.prototype);
    Mushroom.prototype.constructor = Mushroom;

    Mushroom.prototype.update = function (dt) {
        if (this.emerge > 0) {
            this.emerge -= dt;
            this.y -= 40 * dt;
            this.sync();
            this.draw();
            return;
        }
        this.vy += MG.GRAVITY * dt;
        if (this.vy > MG.MAX_FALL) this.vy = MG.MAX_FALL;
        this.hitWallX = 0;
        this.game.level.moveBody(this, dt);
        if (this.hitWallX) this.vx = -this.vx;
        if (this.y > MG.PIT_Y) { this.destroy(); return; }
        this.sync();
        this.draw();
    };

    Mushroom.prototype.draw = function () {
        var g = this.sprite.graphics;
        g.clear();
        g.drawRect(6, 2, 22, 8, C.marioRed);
        g.drawRect(2, 8, 30, 10, C.marioRed);
        g.drawRect(9, 5, 6, 6, '#FFFFFF');
        g.drawRect(21, 6, 5, 5, '#FFFFFF');
        g.drawRect(15, 11, 5, 5, '#FFFFFF');
        g.drawRect(7, 18, 20, 15, '#FFF3D6');
        g.drawRect(11, 22, 3, 4, '#2A1A0A');
        g.drawRect(19, 22, 3, 4, '#2A1A0A');
    };

    // ------------------------------------------------------------------
    // 1-up 绿蘑菇：吃到直接加一条命
    // ------------------------------------------------------------------
    function OneUp(game, x, y) {
        Mushroom.call(this, game, x, y);
        this.isOneUp = true;
    }
    OneUp.prototype = Object.create(Mushroom.prototype);
    OneUp.prototype.constructor = OneUp;

    OneUp.prototype.draw = function () {
        var g = this.sprite.graphics;
        g.clear();
        g.drawRect(6, 2, 22, 8, '#28B44A');
        g.drawRect(2, 8, 30, 10, '#28B44A');
        g.drawRect(9, 5, 6, 6, '#FFFFFF');
        g.drawRect(21, 6, 5, 5, '#FFFFFF');
        g.drawRect(15, 11, 5, 5, '#FFFFFF');
        g.drawRect(7, 18, 20, 15, '#FFF3D6');
        g.drawRect(11, 22, 3, 4, '#2A1A0A');
        g.drawRect(19, 22, 3, 4, '#2A1A0A');
    };

    // ------------------------------------------------------------------
    // 火焰花道具：从方块里冒出来后固定在砖块顶上，只能吃到不能踩
    // ------------------------------------------------------------------
    function Flower(game, x, y) {
        Entity.call(this, game, x, y, 34, 34);
        this.isItem = true;
        this.emerge = 0.5;
        this.t = 0;
    }
    Flower.prototype = Object.create(Entity.prototype);
    Flower.prototype.constructor = Flower;

    Flower.prototype.update = function (dt) {
        this.t += dt;
        if (this.emerge > 0) {
            this.emerge -= dt;
            this.y -= 36 * dt;
        }
        this.sync();
        this.draw();
    };

    Flower.prototype.draw = function () {
        var g = this.sprite.graphics;
        g.clear();
        var bob = Math.sin(this.t * 6) * 1.5;
        // 茎和叶
        g.drawRect(15, 18, 4, 16, C.flowerStem);
        g.drawRect(9, 22, 6, 4, C.flowerStemDark);
        g.drawRect(19, 26, 6, 4, C.flowerStem);
        // 花冠（四片花瓣 + 花心）
        g.drawCircle(17, 12 + bob, 11, C.flowerPetalDark);
        g.drawCircle(17, 12 + bob, 9, C.flowerPetal);
        g.drawRect(9, 4 + bob, 6, 8, C.flowerPetal);
        g.drawRect(19, 4 + bob, 6, 8, C.flowerPetal);
        g.drawRect(13, 9 + bob, 8, 6, C.flowerCore);
        // 眼睛
        g.drawRect(14, 10 + bob, 2, 3, C.starEye);
        g.drawRect(19, 10 + bob, 2, 3, C.starEye);
    };

    // ------------------------------------------------------------------
    // 无敌星道具：会弹跳着往前蹦，吃到后短暂无敌
    // ------------------------------------------------------------------
    function Star(game, x, y) {
        Entity.call(this, game, x, y, 30, 30);
        this.isItem = true;
        this.vx = 120;
        this.emerge = 0.4;
        this.t = 0;
    }
    Star.prototype = Object.create(Entity.prototype);
    Star.prototype.constructor = Star;

    Star.prototype.update = function (dt) {
        this.t += dt;
        if (this.emerge > 0) {
            this.emerge -= dt;
            this.y -= 42 * dt;
            this.sync();
            this.draw();
            return;
        }
        this.vy += MG.GRAVITY * dt;
        if (this.vy > MG.MAX_FALL) this.vy = MG.MAX_FALL;
        this.hitWallX = 0;
        this.game.level.moveBody(this, dt);
        if (this.hitWallX) this.vx = -this.vx;
        if (this.onGround) { this.vy = -520; }   // 落地就再弹起来（原版星星一直在蹦）
        if (this.y > MG.PIT_Y) { this.destroy(); return; }
        this.sync();
        this.draw();
    };

    Star.prototype.draw = function () {
        var g = this.sprite.graphics;
        g.clear();
        var COLORS = ['#FFD84A', '#FF9A3C', '#FF6A6A', '#8CE0FF'];
        var col = COLORS[Math.floor(this.t * 10) % COLORS.length];
        var spin = Math.sin(this.t * 8) * 0.25 + 1;
        var pts = [];
        for (var i = 0; i < 10; i++) {
            var a = -Math.PI / 2 + i * Math.PI / 5;
            var rr = (i % 2 === 0 ? 13 : 6) * spin;
            pts.push(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        g.drawPoly(15, 15, pts, col);
        g.drawCircle(15, 15, 4, '#FFFFFF');
        g.drawRect(11, 13, 2, 4, C.starEye);
        g.drawRect(17, 13, 2, 4, C.starEye);
    };

    // ------------------------------------------------------------------
    // 火球：火焰马里奥按 B 发射，贴地弹跳，撞墙消失，碰到敌人直接消灭
    // ------------------------------------------------------------------
    function Fireball(game, x, y, dir, owner) {
        Entity.call(this, game, x, y, 16, 16);
        this.isFireball = true;
        this.owner = owner;
        this.dir = dir > 0 ? 1 : -1;
        this.vx = this.dir * MG.FIRE_SPEED;
        this.vy = -140;
        this.life = 3.0;
        this.t = 0;
    }
    Fireball.prototype = Object.create(Entity.prototype);
    Fireball.prototype.constructor = Fireball;

    Fireball.prototype.destroy = function () {
        if (this.remove) return;
        this.remove = true;
        if (this.owner && this.owner.shots > 0) this.owner.shots--;
        this.sprite.removeSelf();
    };

    Fireball.prototype.update = function (dt) {
        this.t += dt;
        this.life -= dt;
        if (this.life <= 0) { this.destroy(); return; }
        if (this.game.isFarOffscreen(this)) { this.destroy(); return; }

        this.vy += MG.GRAVITY * 1.15 * dt;
        if (this.vy > MG.MAX_FALL) this.vy = MG.MAX_FALL;
        this.hitWallX = 0;
        this.game.level.moveBody(this, dt);
        if (this.hitWallX) { this.destroy(); return; }      // 撞墙炸掉
        if (this.onGround && this.vy === 0) this.vy = -430; // 触地弹起
        if (this.y > MG.PIT_Y) { this.destroy(); return; }
        this.sync();
        this.draw();
    };

    Fireball.prototype.draw = function () {
        var g = this.sprite.graphics;
        g.clear();
        var r = 8 + Math.sin(this.t * 26) * 1.2;
        g.drawCircle(8, 8, r, C.fireballDark);
        g.drawCircle(8, 8, r - 2, C.fireball);
        g.drawCircle(8 + this.dir * 1.5, 8, r - 4.5, C.fireballCore);
    };

    // ------------------------------------------------------------------
    // 金币
    // ------------------------------------------------------------------
    function Coin(game, x, y) {
        Entity.call(this, game, x, y, 24, 32);
        this.isItem = true;
        this.t = Math.random() * 6;
        this.popVy = 0;
        this.popping = false;
        this.life = 0;
        this.sprite.pivot(12, 16);   // 以中心缩放，做出旋转金币效果
    }
    Coin.prototype = Object.create(Entity.prototype);
    Coin.prototype.constructor = Coin;

    Coin.prototype.pop = function () {
        this.popping = true;
        this.popVy = -520;
        this.life = 0.55;
    };

    Coin.prototype.update = function (dt) {
        this.t += dt;
        if (this.popping) {
            this.life -= dt;
            this.y += this.popVy * dt;
            this.popVy += 1600 * dt;
            if (this.life <= 0) { this.destroy(); return; }
        }
        this.sync();
        this.draw();
    };

    Coin.prototype.draw = function () {
        var g = this.sprite.graphics;
        g.clear();
        g.drawCircle(12, 16, 11, C.coinDark);
        g.drawCircle(12, 16, 9, C.coin);
        g.drawRect(10, 10, 4, 12, C.coinLight);
        var sx = Math.abs(Math.cos(this.t * 3.2));
        this.sprite.scale(0.16 + sx * 0.9, 1);
        this.sprite.pos(Math.round(this.x + 12), Math.round(this.y + 16));
    };

    // ------------------------------------------------------------------
    // 砖块碎片特效
    // ------------------------------------------------------------------
    function Debris(game, x, y, vx, vy) {
        Entity.call(this, game, x, y, 10, 10);
        this.isEffect = true;
        this.vx = vx; this.vy = vy;
        this.life = 1.4;
        this.rot = 0;
    }
    Debris.prototype = Object.create(Entity.prototype);
    Debris.prototype.constructor = Debris;

    Debris.prototype.update = function (dt) {
        this.life -= dt;
        if (this.life <= 0) { this.destroy(); return; }
        this.vy += MG.GRAVITY * 1.1 * dt;
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.sprite.rotation += 420 * dt;
        this.sync();
        var g = this.sprite.graphics;
        g.clear();
        g.drawRect(0, 0, 10, 10, C.brick);
        g.drawRect(0, 0, 10, 3, C.brickTop);
    };

    // ------------------------------------------------------------------
    // 小尘土特效
    // ------------------------------------------------------------------
    function Dust(game, x, y, vx, vy, lift) {
        Entity.call(this, game, x - 5, y - 5, 10, 10);
        this.isEffect = true;
        this.vx = vx; this.vy = vy;
        this.life = 0.35;
        this.gravity = lift ? -260 : 0;
    }
    Dust.prototype = Object.create(Entity.prototype);
    Dust.prototype.constructor = Dust;

    Dust.prototype.update = function (dt) {
        this.life -= dt;
        if (this.life <= 0) { this.destroy(); return; }
        this.vy += this.gravity * dt;
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.sync();
        this.sprite.alpha = Math.max(0, this.life / 0.35);
        var g = this.sprite.graphics;
        g.clear();
        g.drawCircle(5, 5, 5, '#FFFFFF');
    };

    // ------------------------------------------------------------------
    // 飘字（+100 等）
    // ------------------------------------------------------------------
    function FloatText(game, x, y, text, color) {
        this.isEffect = true;
        this.remove = false;
        this.life = 0.9;
        this.sprite = new Laya.Text();
        this.sprite.text = text;
        this.sprite.fontSize = 22;
        this.sprite.bold = true;
        this.sprite.color = color || '#FFFFFF';
        this.sprite.font = 'Arial';
        this.sprite.stroke = 4;
        this.sprite.strokeColor = '#00000088';
        this.sprite.pos(x, y);
        game.entityLayer.addChild(this.sprite);
    }
    FloatText.prototype.update = function (dt) {
        this.life -= dt;
        if (this.life <= 0) { this.destroy(); return; }
        this.sprite.y -= 60 * dt;
        this.sprite.alpha = Math.min(1, this.life * 2);
    };
    FloatText.prototype.destroy = function () {
        if (this.remove) return;
        this.remove = true;
        this.sprite.removeSelf();
    };

    // ------------------------------------------------------------------
    // 终点旗杆
    // ------------------------------------------------------------------
    function FlagPole(game, tx, ty) {
        Entity.call(this, game, tx * T + 16, 0, 10, (ty + 1) * T);
        this.isDecor = true;
        this.tx = tx;
        this.bottomY = (ty + 1) * T;
    }
    FlagPole.prototype = Object.create(Entity.prototype);
    FlagPole.prototype.constructor = FlagPole;

    FlagPole.prototype.update = function () {
        var g = this.sprite.graphics;
        g.clear();
        var H = this.bottomY;
        // 底座
        g.drawRect(-16, H - 32, 38, 32, '#8E8E9E');
        g.drawRect(-16, H - 32, 38, 7, '#5E5E70');
        // 旗杆
        g.drawRect(0, 26, 6, H - 58, '#E8E8F2');
        g.drawRect(0, 26, 2, H - 58, '#B9B9CC');
        // 顶部圆球
        g.drawCircle(3, 22, 8, '#FFD24A');
        // 旗面（随时间轻微飘动）
        var wav = Math.sin(this.game.time * 3) * 4;
        g.drawPoly(6, 34, [
            { x: 0, y: 0 }, { x: 44, y: 18 + wav }, { x: 0, y: 36 }
        ], '#37C24A');
        this.sync();
    };

    // ------------------------------------------------------------------
    MG.Entity = Entity;
    MG.Player = Player;
    MG.Goomba = Goomba;
    MG.Koopa = Koopa;
    MG.Mushroom = Mushroom;
    MG.OneUp = OneUp;
    MG.Flower = Flower;
    MG.Star = Star;
    MG.Fireball = Fireball;
    MG.Coin = Coin;
    MG.Debris = Debris;
    MG.Dust = Dust;
    MG.FloatText = FloatText;
    MG.FlagPole = FlagPole;

})(window.MG);
