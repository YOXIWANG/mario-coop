/**
 * input.js —— 输入系统
 * 桌面端：P1 = A/D 移动 · W/空格 跳 · S 下蹲 · 左Shift 加速
 *         P2 = ←/→ 移动 · ↑ 跳 · ↓ 下蹲 · 右Shift 加速
 * 移动端：屏幕上画「红白机手柄」——十字方向键 + A(跳) / B(加速)
 *         单人模式放在画面中下，双人模式左右各一套，支持同时多点触控
 */
(function (MG) {
    'use strict';

    var ACTIONS = ['left', 'right', 'up', 'down', 'jump', 'run'];

    function emptyTouch() {
        return { left: false, right: false, up: false, down: false, jump: false, run: false };
    }

    function Input() {
        var self = this;
        this.keys = {};              // code -> true
        this.pressed = [];           // 本帧新按下的 code，供上层消费
        this.touch = [emptyTouch(), emptyTouch()];
        this.taps = [];              // 本帧点击（设计坐标）
        this.touchIds = {};          // touchId -> 按钮下标
        this.mode = 2;               // 1 = 单人，2 = 双人（决定手柄布局）
        this.buttons = [];           // 命中表
        this.pads = [];              // 手柄绘制数据

        // 识别触屏设备：必须有真实触点 + 粗指针（手机/平板），避免桌面浏览器误显示虚拟键
        var coarse = !!(window.matchMedia && window.matchMedia('(any-pointer: coarse)').matches);
        var touchPoints = navigator.maxTouchPoints || navigator.msMaxTouchPoints || 0;
        this.isTouchDevice = coarse && touchPoints > 0;

        this.pauseButton = { x: 1238, y: 104, r: 26 };
        this.setLayout(2);

        // ---------------- 键盘 ----------------
        window.addEventListener('keydown', function (e) {
            if (self._shouldPrevent(e.code)) e.preventDefault();
            // 一旦用实体键盘操作，就认为不是纯触屏场景，隐藏虚拟手柄（带触屏的笔记本常见）
            if (self.isTouchDevice && e.code.indexOf('Shift') < 0 && e.code.indexOf('Control') < 0) {
                self.isTouchDevice = false;
            }
            if (!self.keys[e.code]) self.pressed.push(e.code);
            self.keys[e.code] = true;
        }, false);

        window.addEventListener('keyup', function (e) {
            self.keys[e.code] = false;
        }, false);

        window.addEventListener('blur', function () {
            self.keys = {};
            self.touch = [emptyTouch(), emptyTouch()];
            self.touchIds = {};
        }, false);

        // ---------------- 触屏 ----------------
        window.addEventListener('touchstart', function (e) {
            var list = e.changedTouches;
            for (var i = 0; i < list.length; i++) {
                var t = list[i];
                var pt = self._toDesign(t.clientX, t.clientY);
                var idx = self._hitButton(pt.x, pt.y);
                if (idx >= 0) {
                    self.touchIds[t.identifier] = idx;
                    var b = self.buttons[idx];
                    self.touch[b.p][b.a] = true;
                    e.preventDefault();
                } else if (self._hitPause(pt.x, pt.y)) {
                    self.taps.push({ x: pt.x, y: pt.y, pause: true });
                    e.preventDefault();
                } else {
                    // 空白处点击：用于标题/结算页的“点击开始”，以及暂停面板的继续
                    self.taps.push({ x: pt.x, y: pt.y });
                    e.preventDefault();
                }
            }
        }, { passive: false });

        window.addEventListener('touchmove', function (e) {
            var list = e.changedTouches;
            for (var i = 0; i < list.length; i++) {
                var t = list[i];
                var idx = self.touchIds[t.identifier];
                if (idx === undefined) continue;
                var b = self.buttons[idx];
                var pt = self._toDesign(t.clientX, t.clientY);
                self.touch[b.p][b.a] = self._inside(b, pt.x, pt.y, 1.3);
            }
        }, { passive: false });

        function endTouch(e) {
            var list = e.changedTouches;
            for (var i = 0; i < list.length; i++) {
                var t = list[i];
                var idx = self.touchIds[t.identifier];
                if (idx === undefined) continue;
                var b = self.buttons[idx];
                self.touch[b.p][b.a] = false;
                delete self.touchIds[t.identifier];
            }
        }
        window.addEventListener('touchend', endTouch, false);
        window.addEventListener('touchcancel', endTouch, false);

        // ---------------- 鼠标（桌面端点击开始 / 暂停面板） ----------------
        window.addEventListener('mousedown', function (e) {
            var pt = self._toDesign(e.clientX, e.clientY);
            if (pt) self.taps.push({ x: pt.x, y: pt.y });
        }, false);
    }

    /**
     * 生成手柄布局
     * NES 手柄 = 左侧十字键 + 右侧 A/B 圆键
     * 单人：一套居中；双人：左右各一套（P1 左下，P2 右下）
     */
    Input.prototype.setLayout = function (mode) {
        this.mode = mode === 1 ? 1 : 2;
        var ARM = 44;          // 十字键单臂宽度
        var buttons = [];
        var pads = [];

        function addPad(p, cx, cy, ax, ay, ar, bx, by, br) {
            var half = ARM / 2;
            // 十字键四臂（中心块不绑定动作，允许手指按在中心）
            buttons.push({ p: p, a: 'left', shape: 'rect', x: cx - half - ARM, y: cy - half, w: ARM, h: ARM });
            buttons.push({ p: p, a: 'right', shape: 'rect', x: cx + half, y: cy - half, w: ARM, h: ARM });
            buttons.push({ p: p, a: 'up', shape: 'rect', x: cx - half, y: cy - half - ARM, w: ARM, h: ARM });
            buttons.push({ p: p, a: 'down', shape: 'rect', x: cx - half, y: cy + half, w: ARM, h: ARM });
            buttons.push({ p: p, a: 'jump', shape: 'circle', x: ax, y: ay, r: ar });
            buttons.push({ p: p, a: 'run', shape: 'circle', x: bx, y: by, r: br });
            pads.push({ p: p, cx: cx, cy: cy, arm: ARM, ax: ax, ay: ay, ar: ar, bx: bx, by: by, br: br });
        }

        if (this.mode === 1) {
            // 单人：手柄居中偏下；B 在左、A 在右（和真手柄一致）
            addPad(0, 330, 612, 668, 636, 38, 588, 566, 32);
        } else {
            // 双人：P1 左下 / P2 右下镜像，A 靠内侧、B 靠外侧
            addPad(0, 140, 618, 366, 650, 32, 300, 584, 26);
            addPad(1, 1140, 618, 914, 650, 32, 980, 584, 26);
        }
        this.buttons = buttons;
        this.pads = pads;
    };

    Input.prototype._shouldPrevent = function (code) {
        return code === 'Space' || code === 'ArrowUp' || code === 'ArrowDown' ||
            code === 'ArrowLeft' || code === 'ArrowRight' || code === 'Enter';
    };

    /** 屏幕坐标 → 设计坐标 */
    Input.prototype._toDesign = function (clientX, clientY) {
        var canvas = document.querySelector('canvas');
        if (!canvas) return { x: 0, y: 0 };
        var rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return { x: 0, y: 0 };
        return {
            x: (clientX - rect.left) / rect.width * MG.DESIGN_W,
            y: (clientY - rect.top) / rect.height * MG.DESIGN_H
        };
    };

    Input.prototype._inside = function (b, x, y, k) {
        k = k || 1;
        if (b.shape === 'rect') {
            var pad = (k - 1) * b.w / 2;
            return x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad;
        }
        var dx = x - b.x, dy = y - b.y;
        return Math.sqrt(dx * dx + dy * dy) <= b.r * k;
    };

    Input.prototype._hitButton = function (x, y) {
        for (var i = 0; i < this.buttons.length; i++) {
            if (this._inside(this.buttons[i], x, y, 1.2)) return i;
        }
        return -1;
    };

    Input.prototype._hitPause = function (x, y) {
        var b = this.pauseButton;
        var dx = x - b.x, dy = y - b.y;
        return Math.sqrt(dx * dx + dy * dy) <= b.r * 1.3;
    };

    /** 是否按下（键盘或虚拟键任一） */
    Input.prototype.isDown = function (player, action) {
        var codes = MG.KEYS[player] && MG.KEYS[player][action];
        if (codes) {
            for (var i = 0; i < codes.length; i++) {
                if (this.keys[codes[i]]) return true;
            }
        }
        return !!(this.touch[player] && this.touch[player][action]);
    };

    Input.prototype.isCodeDown = function (codes) {
        for (var i = 0; i < codes.length; i++) {
            if (this.keys[codes[i]]) return true;
        }
        return false;
    };

    /** 取出本帧新按下的键（取出即清空） */
    Input.prototype.takePressed = function () {
        var p = this.pressed;
        this.pressed = [];
        return p;
    };

    /** 取出本帧点击（取出即清空） */
    Input.prototype.takeTaps = function () {
        var t = this.taps;
        this.taps = [];
        return t;
    };

    MG.Input = Input;
    MG.ACTIONS = ACTIONS;

})(window.MG);
