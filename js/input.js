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
     * 生成手柄布局（手机主流手游布局思路：左手拇指区 = 方向，右手拇指区 = 动作键）
     * 单人：十字键贴左下角，A/B 贴右下角，两组彻底分列左右
     * 双人：P1 占左半边（十字键 + A/B），P2 占右半边（同样十字键在左、A/B 在右，不做镜像）
     * 所有按钮都做得比原来大一圈，命中判定再放 25% 容差
     */
    Input.prototype.setLayout = function (mode) {
        this.mode = mode === 1 ? 1 : 2;
        var buttons = [];
        var pads = [];

        function addPad(p, cx, cy, arm, ax, ay, ar, bx, by, br) {
            var half = arm / 2;
            // 十字键四臂（中心块不绑定动作，允许手指按在中心）
            buttons.push({ p: p, a: 'left', shape: 'rect', x: cx - half - arm, y: cy - half, w: arm, h: arm });
            buttons.push({ p: p, a: 'right', shape: 'rect', x: cx + half, y: cy - half, w: arm, h: arm });
            buttons.push({ p: p, a: 'up', shape: 'rect', x: cx - half, y: cy - half - arm, w: arm, h: arm });
            buttons.push({ p: p, a: 'down', shape: 'rect', x: cx - half, y: cy + half, w: arm, h: arm });
            buttons.push({ p: p, a: 'jump', shape: 'circle', x: ax, y: ay, r: ar });
            buttons.push({ p: p, a: 'run', shape: 'circle', x: bx, y: by, r: br });
            pads.push({ p: p, cx: cx, cy: cy, arm: arm, ax: ax, ay: ay, ar: ar, bx: bx, by: by, br: br });
        }

        if (this.mode === 1) {
            // 单人：左手十字键（左下角） / 右手 A·B（右下角），按钮放大
            addPad(0, 152, 574, 74, 1150, 632, 62, 992, 548, 52);
        } else {
            // 双人：每人一套「十字键在左、A·B 在右」，两套分居左右半边，中间留出游玩区
            addPad(0, 112, 596, 52, 322, 648, 44, 404, 578, 36);
            addPad(1, 1046, 596, 52, 1230, 648, 42, 1146, 578, 36);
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
