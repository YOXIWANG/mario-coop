/**
 * input.js —— 输入系统
 * 桌面端：玩家1 = A / D / W(空格)，玩家2 = ← / → / ↑
 * 移动端：左右下角各一套虚拟按键，支持双人同时多点触控
 */
(function (MG) {
    'use strict';

    function Input() {
        var self = this;
        this.keys = {};              // code -> true
        this.pressed = [];           // 本帧新按下的 code，供上层消费
        this.touch = [               // 虚拟按键状态
            { left: false, right: false, jump: false },
            { left: false, right: false, jump: false }
        ];
        this.taps = [];              // 本帧点击（设计坐标）
        this.touchIds = {};          // touchId -> button 索引
        // 识别触屏设备：必须有真实触点 + 粗指针（手机/平板），避免桌面浏览器误显示虚拟键
        var coarse = !!(window.matchMedia && window.matchMedia('(any-pointer: coarse)').matches);
        var touchPoints = navigator.maxTouchPoints || navigator.msMaxTouchPoints || 0;
        this.isTouchDevice = coarse && touchPoints > 0;

        // 虚拟按键布局（设计分辨率坐标）
        this.buttons = [
            { p: 0, a: 'left', x: 96, y: 626, r: 46, icon: 'left' },
            { p: 0, a: 'right', x: 208, y: 626, r: 46, icon: 'right' },
            { p: 0, a: 'jump', x: 322, y: 566, r: 54, icon: 'jump' },
            { p: 1, a: 'left', x: 1072, y: 626, r: 46, icon: 'left' },
            { p: 1, a: 'right', x: 1184, y: 626, r: 46, icon: 'right' },
            { p: 1, a: 'jump', x: 958, y: 566, r: 54, icon: 'jump' }
        ];
        this.pauseButton = { x: 1238, y: 104, r: 26 };

        // ---------------- 键盘 ----------------
        window.addEventListener('keydown', function (e) {
            if (self._shouldPrevent(e.code)) e.preventDefault();
            // 一旦用实体键盘操作，就认为不是纯触屏场景，隐藏虚拟按键（带触屏的笔记本常见）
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
            self.touch[0] = { left: false, right: false, jump: false };
            self.touch[1] = { left: false, right: false, jump: false };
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
                    // 空白处点击：用于标题页/结算页的“点击开始”，以及暂停面板的继续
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
                // 手指滑出按钮范围则视为松开
                var dx = pt.x - b.x, dy = pt.y - b.y;
                var inside = Math.sqrt(dx * dx + dy * dy) <= b.r * 1.35;
                self.touch[b.p][b.a] = inside;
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

    Input.prototype._hitButton = function (x, y) {
        for (var i = 0; i < this.buttons.length; i++) {
            var b = this.buttons[i];
            var dx = x - b.x, dy = y - b.y;
            if (Math.sqrt(dx * dx + dy * dy) <= b.r * 1.25) return i;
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
        var codes = MG.KEYS[player][action];
        for (var i = 0; i < codes.length; i++) {
            if (this.keys[codes[i]]) return true;
        }
        return !!this.touch[player][action];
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

})(window.MG);
