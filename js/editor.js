/* CRUSH 행거 스튜디오 — 누끼 합성 편집기 */
(function () {
  'use strict';

  var TONES = {
    white: { label: '퓨어 화이트', hex: '#FFFFFF' },
    gray: { label: '스튜디오 그레이', hex: '#F4F4F2' },
    cream: { label: '웜 크림', hex: '#FAF7F2' }
  };
  var RATIOS = { '4:5': 4 / 5, '1:1': 1 };

  function Editor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ratio = '4:5';
    this.tone = 'cream';
    this.style = 'natural';
    this.layer = 'hook';
    this.shadow = true;
    this.adjust = { scale: 100, rot: 0, bright: 100, contrast: 100 };
    this.tf = { x: 0.5, y: 0.6 };
    this.cutout = null;       // HTMLCanvasElement (알파 포함)
    this.bounds = null;
    this.silhouette = null;
    this.hangerImgs = null;
    this.onChange = null;
    this.tool = 'move';
    this.movedByUser = false;
    this.brush = 46;          // 화면 기준 지우개 지름(px)
    this.undoStack = [];
    this.fitW = null;         // 자동 맞춤 때의 옷 폭 (지우개질해도 크기가 안 튀게)
    this.dpr = Math.min(2.5, window.devicePixelRatio || 1);
    this._raf = 0;
    this._bind();
  }

  Editor.prototype = {
    _geom: function (W, H) {
      var narrow = this.ratio === '1:1';
      var hangerW = W * (narrow ? 0.52 : 0.60);
      var s = hangerW / 1000;
      var hangerTop = H * (narrow ? 0.06 : 0.055);
      return {
        hangerW: hangerW,
        s: s,
        hangerTop: hangerTop,
        hangerImgY: hangerTop - 52 * s,
        armY: hangerTop + 153 * s
      };
    },

    setRatio: function (r) {
      this.ratio = RATIOS[r] ? r : '4:5';
      this.resize();
      if (this.cutout) this.autoFit(false);
      this.render();
    },
    setTone: function (t) { this.tone = TONES[t] ? t : 'cream'; this.render(); },
    setStyle: function (s) {
      var self = this;
      this.style = s;
      if (s === 'none') {
        this.hangerImgs = null;
        this.render();
        return;
      }
      Hanger.images(s).then(function (imgs) { self.hangerImgs = imgs; self.render(); });
    },
    setLayer: function (l) { this.layer = l; this.render(); },
    setShadow: function (v) { this.shadow = !!v; this.render(); },
    setAdjust: function (patch) {
      Object.keys(patch).forEach(function (k) { this.adjust[k] = patch[k]; }, this);
      this.render();
    },

    setCutout: function (canvas, bounds, sourceCanvas) {
      var self = this;
      this.cutout = canvas;
      this.source = sourceCanvas || canvas;
      this.undoStack = [];
      this.bounds = bounds || Cutout.alphaBounds(canvas);
      this.silhouette = this._makeSilhouette(canvas);
      var ready = this.style === 'none'
        ? Promise.resolve(null)
        : Hanger.images(this.style);
      return ready.then(function (imgs) {
        self.hangerImgs = imgs;
        self.autoFit(false);
        self.render();
        return true;
      });
    },

    _makeSilhouette: function (src) {
      var c = document.createElement('canvas');
      c.width = src.width; c.height = src.height;
      var ctx = c.getContext('2d');
      ctx.drawImage(src, 0, 0);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = '#2a2118';
      ctx.fillRect(0, 0, c.width, c.height);
      return c;
    },

    resize: function () {
      var rect = this.canvas.getBoundingClientRect();
      var cssW = rect.width || 320;
      var cssH = cssW / (RATIOS[this.ratio] || 0.8);
      var dpr = this.dpr;
      var bw = Math.round(cssW * dpr);
      var bh = Math.round(cssH * dpr);
      if (this.canvas.width !== bw || this.canvas.height !== bh) {
        this.canvas.width = bw;
        this.canvas.height = bh;
      }
    },

    autoFit: function (render) {
      if (!this.cutout) return;
      var rect = this.canvas.getBoundingClientRect();
      var W = rect.width || 320;
      var H = W / (RATIOS[this.ratio] || 0.8);
      var b = this.bounds || { x: 0, y: 0, w: this.cutout.width, h: this.cutout.height };
      var g = this._geom(W, H);
      if (this.style === 'none') g.armY = H * 0.085;
      var targetW = W * (this.ratio === '1:1' ? 0.60 : 0.68);
      var s = targetW / b.w;
      var cxImg = b.x + b.w / 2;
      var cyImg = b.y + b.h / 2;
      var offX = (cxImg - this.cutout.width / 2) * s;
      var offY = (cyImg - this.cutout.height / 2) * s;
      var y = (g.armY + (b.h * s) / 2 - offY) / H;
      var x = (W / 2 - offX) / W;
      this.tf.x = Math.min(0.9, Math.max(0.1, x));
      this.tf.y = Math.min(0.98, Math.max(0.15, y));
      this.fitW = b.w;
      this.movedByUser = false;
      this.adjust = { scale: 100, rot: 0, bright: this.adjust.bright, contrast: this.adjust.contrast };
      if (render !== false) this.render();
      if (this.onChange) this.onChange();
    },

    resetAdjust: function () {
      this.adjust = { scale: 100, rot: 0, bright: 100, contrast: 100 };
      this.autoFit(true);
    },

    _drawBackdrop: function (ctx, W, H) {
      ctx.fillStyle = (TONES[this.tone] || TONES.cream).hex;
      ctx.fillRect(0, 0, W, H);
      // 아주 옅은 스튜디오 빛 (위쪽이 살짝 밝게)
      var grd = ctx.createLinearGradient(0, 0, 0, H);
      grd.addColorStop(0, 'rgba(255,255,255,0.30)');
      grd.addColorStop(0.55, 'rgba(255,255,255,0.06)');
      grd.addColorStop(1, 'rgba(80,60,40,0.035)');
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, W, H);
    },

    _baseScale: function (W) {
      var w = this.fitW || (this.bounds ? this.bounds.w : 1);
      return (W * (this.ratio === '1:1' ? 0.60 : 0.68)) / Math.max(1, w);
    },

    _drawGarment: function (ctx, W, H, withFilter) {
      if (!this.cutout) return;
      var s0 = this._baseScale(W);
      var s = s0 * (this.adjust.scale / 100);
      var rad = (this.adjust.rot * Math.PI) / 180;
      ctx.save();
      ctx.translate(this.tf.x * W, this.tf.y * H);
      ctx.rotate(rad);
      ctx.scale(s, s);
      if (withFilter) {
        var br = this.adjust.bright / 100;
        var ct = this.adjust.contrast / 100;
        var f = [];
        if (Math.abs(br - 1) > 0.005) f.push('brightness(' + br.toFixed(3) + ')');
        if (Math.abs(ct - 1) > 0.005) f.push('contrast(' + ct.toFixed(3) + ')');
        if (f.length) ctx.filter = f.join(' ');
      }
      ctx.drawImage(this.cutout, -this.cutout.width / 2, -this.cutout.height / 2);
      ctx.restore();
      ctx.filter = 'none';
    },

    _drawShadow: function (ctx, W, H) {
      if (!this.shadow || !this.cutout || this._interacting) return;
      var s0 = this._baseScale(W);
      var s = s0 * (this.adjust.scale / 100);
      var rad = (this.adjust.rot * Math.PI) / 180;
      if (!this._shadowCv || this._shadowCv.width !== Math.round(W) || this._shadowCv.height !== Math.round(H)) {
        this._shadowCv = document.createElement('canvas');
        this._shadowCv.width = Math.round(W);
        this._shadowCv.height = Math.round(H);
      }
      var layer = this._shadowCv;
      var lc = layer.getContext('2d');
      lc.setTransform(1, 0, 0, 1, 0, 0);
      lc.clearRect(0, 0, layer.width, layer.height);
      lc.save();
      lc.translate(this.tf.x * W, this.tf.y * H + H * 0.018);
      lc.rotate(rad);
      lc.scale(s, s);
      lc.drawImage(this.silhouette, -this.cutout.width / 2, -this.cutout.height / 2);
      lc.restore();

      ctx.save();
      var blurPx = Math.max(2, W * 0.012);
      if ('filter' in ctx) ctx.filter = 'blur(' + blurPx.toFixed(1) + 'px)';
      ctx.globalAlpha = 0.16;
      ctx.drawImage(layer, 0, 0);
      ctx.restore();
      ctx.filter = 'none';
      ctx.globalAlpha = 1;
    },

    _drawHanger: function (ctx, W, H, part) {
      if (!this.hangerImgs) return;
      var g = this._geom(W, H);
      var img = part === 'hook' ? this.hangerImgs.hook : this.hangerImgs.body;
      var dw = 1000 * g.s;
      var dh = 320 * g.s;
      var dx = (W - dw) / 2;
      ctx.drawImage(img, dx, g.hangerImgY, dw, dh);
    },

    draw: function (ctx, W, H) {
      this._drawBackdrop(ctx, W, H);
      if (!this.cutout) return;
      if (this.shadow) this._drawShadow(ctx, W, H);

      if (this.layer === 'front') {
        this._drawGarment(ctx, W, H, true);
        this._drawHanger(ctx, W, H, 'body');
        this._drawHanger(ctx, W, H, 'hook');
      } else if (this.layer === 'behind') {
        this._drawHanger(ctx, W, H, 'body');
        this._drawHanger(ctx, W, H, 'hook');
        this._drawGarment(ctx, W, H, true);
      } else {
        this._drawHanger(ctx, W, H, 'body');
        this._drawGarment(ctx, W, H, true);
        this._drawHanger(ctx, W, H, 'hook');
      }
    },

    render: function () {
      var self = this;
      if (this._raf) cancelAnimationFrame(this._raf);
      this._raf = requestAnimationFrame(function () {
        self._raf = 0;
        var c = self.canvas;
        var ctx = self.ctx;
        var W = c.width;
        var H = c.height;
        if (!W || !H) return;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, W, H);
        self.draw(ctx, W, H);
      });
    },

    /* 내보내기용 고해상도 캔버스 */
    exportCanvas: function (type) {
      var longSide = 2000;
      var W, H;
      if (this.ratio === '1:1') { W = 1600; H = 1600; }
      else { W = 1600; H = 2000; }
      void longSide;
      var c = document.createElement('canvas');
      c.width = W; c.height = H;
      var ctx = c.getContext('2d');
      if (type === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, W, H);
      }
      this.draw(ctx, W, H);
      return c;
    },

    toBlob: function (type) {
      var self = this;
      return new Promise(function (resolve, reject) {
        var c = self.exportCanvas(type);
        c.toBlob(function (b) {
          b ? resolve({ blob: b, canvas: c }) : reject(new Error('저장할 이미지를 만들지 못했어요.'));
        }, type || 'image/png', 0.94);
      });
    },

    /* ── 지우개 ── */
    setTool: function (t) {
      this.tool = (t === 'erase' || t === 'restore') ? t : 'move';
    },
    setBrush: function (px) {
      this.brush = Math.max(6, Math.min(200, Number(px) || 46));
    },
    canUndo: function () { return this.undoStack.length > 0; },

    snapshot: function () {
      if (!this.cutout) return;
      var c = document.createElement('canvas');
      c.width = this.cutout.width;
      c.height = this.cutout.height;
      c.getContext('2d').drawImage(this.cutout, 0, 0);
      this.undoStack.push(c);
      if (this.undoStack.length > 3) this.undoStack.shift();
      if (this.onChange) this.onChange('undo');
    },

    undo: function () {
      var prev = this.undoStack.pop();
      if (!prev) return false;
      var ctx = this.cutout.getContext('2d');
      ctx.clearRect(0, 0, this.cutout.width, this.cutout.height);
      ctx.drawImage(prev, 0, 0);
      this.silhouette = this._makeSilhouette(this.cutout);
      this.bounds = Cutout.alphaBounds(this.cutout);
      this.render();
      if (this.onChange) this.onChange('undo');
      return true;
    },

    /* 화면 좌표 → 누끼 이미지 좌표 */
    screenToCutout: function (clientX, clientY) {
      var rect = this.canvas.getBoundingClientRect();
      var W = this.canvas.width, H = this.canvas.height;
      var x = ((clientX - rect.left) / rect.width) * W;
      var y = ((clientY - rect.top) / rect.height) * H;
      var s = this._baseScale(W) * (this.adjust.scale / 100);
      var rad = (this.adjust.rot * Math.PI) / 180;
      var dx = x - this.tf.x * W;
      var dy = y - this.tf.y * H;
      var rx = dx * Math.cos(-rad) - dy * Math.sin(-rad);
      var ry = dx * Math.sin(-rad) + dy * Math.cos(-rad);
      var cssToBacking = rect.width ? W / rect.width : 1;
      return {
        x: rx / s + this.cutout.width / 2,
        y: ry / s + this.cutout.height / 2,
        scale: s / cssToBacking
      };
    },

    eraseAt: function (clientX, clientY, radiusCss) {
      if (!this.cutout) return;
      var p = this.screenToCutout(clientX, clientY);
      var r = Math.max(2, (radiusCss / 2) / p.scale);
      var ctx = this.cutout.getContext('2d');
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      var g = ctx.createRadialGradient(p.x, p.y, r * 0.55, p.x, p.y, r);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      this._erasedSomething = true;
    },

    restoreAt: function (clientX, clientY, radiusCss) {
      if (!this.cutout) return;
      var p = this.screenToCutout(clientX, clientY);
      var r = Math.max(2, (radiusCss / 2) / p.scale);
      var R = Math.ceil(r);
      var tmp = document.createElement('canvas');
      tmp.width = tmp.height = R * 2;
      var tc = tmp.getContext('2d');
      var kx = this.source.width / this.cutout.width;
      var ky = this.source.height / this.cutout.height;
      tc.save();
      tc.beginPath();
      tc.arc(R, R, r, 0, Math.PI * 2);
      tc.clip();
      tc.drawImage(this.source, (p.x - r) * kx, (p.y - r) * ky, r * 2 * kx, r * 2 * ky, 0, 0, R * 2, R * 2);
      tc.restore();
      tc.globalCompositeOperation = 'destination-in';
      var g = tc.createRadialGradient(R, R, r * 0.6, R, R, r);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      tc.fillStyle = g;
      tc.fillRect(0, 0, R * 2, R * 2);
      var ctx = this.cutout.getContext('2d');
      ctx.drawImage(tmp, p.x - r, p.y - r);
      this._erasedSomething = true;
    },

    finishErase: function () {
      if (!this._erasedSomething) return;
      this._erasedSomething = false;
      this.silhouette = this._makeSilhouette(this.cutout);
      this.bounds = Cutout.alphaBounds(this.cutout);
      // 아직 손으로 옮긴 적이 없으면 위쪽이 잘려 나간 만큼 옷걸이에 다시 걸어 준다
      if (!this.movedByUser) {
        this.autoFit(false);
      }
      this.render();
    },

    /* ── 손가락/마우스 조작 ── */
    _bind: function () {
      var self = this;
      var el = this.canvas;
      var pointers = {};
      var start = null;
      var pinch = null;
      var eraseMode = false;
      var lastErase = null;

      function pos(e) {
        var r = el.getBoundingClientRect();
        return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
      }
      function ids() { return Object.keys(pointers); }

      el.addEventListener('pointerdown', function (e) {
        if (!self.cutout) return;
        el.setPointerCapture(e.pointerId);
        pointers[e.pointerId] = pos(e);
        var n = ids().length;
        if ((self.tool === 'erase' || self.tool === 'restore') && n === 1) {
          eraseMode = self.tool;
          self._interacting = true;
          self.snapshot();
          lastErase = { x: e.clientX, y: e.clientY };
          if (self.tool === 'erase') self.eraseAt(e.clientX, e.clientY, self.brush);
          else self.restoreAt(e.clientX, e.clientY, self.brush);
          self.render();
          if (self.onChange) self.onChange('erase');
          e.preventDefault();
          return;
        }
        if (n === 1) {
          start = { tfx: self.tf.x, tfy: self.tf.y, p: pointers[e.pointerId], scale: self.adjust.scale };
        } else if (n === 2) {
          var a = pointers[ids()[0]], b = pointers[ids()[1]];
          pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), scale: self.adjust.scale };
          start = null;
        }
        e.preventDefault();
      });

      el.addEventListener('pointermove', function (e) {
        if (!self.cutout || !pointers[e.pointerId]) return;
        pointers[e.pointerId] = pos(e);
        if (eraseMode) {
          // 이전 점과 사이를 촘촘히 이어 칠한다
          var lx = lastErase ? lastErase.x : e.clientX;
          var ly = lastErase ? lastErase.y : e.clientY;
          var dist = Math.hypot(e.clientX - lx, e.clientY - ly);
          var step = Math.max(2, self.brush / 4);
          var n2 = Math.max(1, Math.ceil(dist / step));
          var fn = eraseMode === 'restore' ? self.restoreAt : self.eraseAt;
          for (var s2 = 1; s2 <= n2; s2++) {
            fn.call(self, lx + (e.clientX - lx) * s2 / n2, ly + (e.clientY - ly) * s2 / n2, self.brush);
          }
          lastErase = { x: e.clientX, y: e.clientY };
          self.render();
          e.preventDefault();
          return;
        }
        var n = ids().length;
        if (n === 2 && pinch) {
          self._interacting = true;
          var a = pointers[ids()[0]], b = pointers[ids()[1]];
          var d = Math.hypot(a.x - b.x, a.y - b.y);
          if (pinch.dist > 0) {
            var next = Math.max(30, Math.min(200, pinch.scale * (d / pinch.dist)));
            self.adjust.scale = Math.round(next);
          }
          self.render();
          if (self.onChange) self.onChange('scale');
        } else if (start) {
          self._interacting = true;
          var p = pointers[e.pointerId];
          self.tf.x = Math.max(-0.2, Math.min(1.2, start.tfx + (p.x - start.p.x)));
          self.tf.y = Math.max(-0.2, Math.min(1.3, start.tfy + (p.y - start.p.y)));
          self.movedByUser = true;
          self.render();
        }
        e.preventDefault();
      });

      function up(e) {
        delete pointers[e.pointerId];
        if (ids().length < 2) pinch = null;
        if (ids().length === 0) {
          start = null;
          if (self._interacting) {
            self._interacting = false;
            self.render();
          }
          if (eraseMode) {
            eraseMode = false;
            lastErase = null;
            self._interacting = false;
            self.finishErase();
            if (self.onChange) self.onChange('undo');
          }
        }
      }
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('pointerleave', function (e) {
        if (e.pointerType === 'mouse' && e.buttons === 0) return;
        if (pointers[e.pointerId]) up(e);
      });

      el.addEventListener('wheel', function (e) {
        if (!self.cutout) return;
        e.preventDefault();
        var next = self.adjust.scale * (e.deltaY < 0 ? 1.06 : 0.94);
        self.adjust.scale = Math.round(Math.max(30, Math.min(200, next)));
        self.render();
        if (self.onChange) self.onChange('scale');
      }, { passive: false });
    },

    /* 슬라이더 값이 바뀌었을 때 캔버스만 갱신 */
    syncUI: function () {
      if (this.onChange) this.onChange();
    }
  };

  window.Editor = Editor;
  window.EDITOR_TONES = TONES;
})();
