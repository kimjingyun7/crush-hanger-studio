/* CRUSH 행거 스튜디오 — 사진 자르기 · 색감 보정 · 압축 저장
   - 전부 이 기기 브라우저 안에서 Canvas로 처리한다. 사진은 어디로도 전송되지 않는다.
   - 자르기/보정 값은 데이터로만 들고 있다가 저장할 때 원본 해상도에 적용한다.
   - '누끼로 보내기' / 'AI 착샷으로 보내기'로 다른 탭에 바로 넘길 수 있다. */
(function () {
  'use strict';

  var MAX_ITEMS = 8;
  var $ = function (id) { return document.getElementById(id); };
  var clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };

  var RATIOS = [
    { k: 'free', label: '자유', r: null },
    { k: '1:1', label: '1:1 정사각', r: 1 },
    { k: '3:4', label: '3:4 세로', r: 3 / 4 },
    { k: '4:5', label: '4:5 피드', r: 4 / 5 }
  ];
  var PRESETS = [
    { k: 'none', label: '원본', v: { b: 0, c: 0, s: 0, t: 0 } },
    { k: 'clean', label: '화이트톤', v: { b: 8, c: 6, s: -6, t: -6 } },
    { k: 'cafe', label: '카페톤', v: { b: 4, c: 2, s: 8, t: 22 } },
    { k: 'sharp', label: '선명하게', v: { b: 2, c: 18, s: 14, t: 0 } }
  ];
  var QUALITY = [
    { k: 'jpeg-85', label: 'JPG 85%', type: 'image/jpeg', q: 0.85, ext: 'jpg' },
    { k: 'jpeg-70', label: 'JPG 70%', type: 'image/jpeg', q: 0.70, ext: 'jpg' },
    { k: 'webp-85', label: 'WebP 85%', type: 'image/webp', q: 0.85, ext: 'webp' },
    { k: 'webp-70', label: 'WebP 70%', type: 'image/webp', q: 0.70, ext: 'webp' }
  ];

  var st = {
    items: [],
    active: 0,
    ratio: 'free',
    adj: { b: 0, c: 0, s: 0, t: 0 },
    quality: 'jpeg-85',
    box: { x: 0, y: 0, w: 1, h: 1 },
    drag: null,
    busy: false,
    ready: false
  };

  function item() { return st.items[st.active] || null; }
  function full() { return { x: 0, y: 0, w: 1, h: 1 }; }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var im = new Image();
      im.onload = function () { resolve(im); };
      im.onerror = function () { reject(new Error('사진을 열지 못했어요. 다른 사진으로 시도해 주세요.')); };
      im.src = src;
    });
  }

  function toast(msg, type, ms) {
    var t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.className = 'toast show' + (type ? ' ' + type : '');
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () {
      t.classList.remove('show');
      setTimeout(function () { if (!t.classList.contains('show')) t.hidden = true; }, 260);
    }, ms || 2800);
  }

  /* ───────── 색감 계산 ───────── */
  function toneLut(b, c) {
    var arr = new Uint8ClampedArray(256);
    var cb = 1 + c / 100;
    for (var i = 0; i < 256; i++) {
      var v = i + b * 1.9;
      v = (v - 128) * cb + 128;
      arr[i] = v;
    }
    return arr;
  }

  function adjustPixels(ctx, W, H, adj) {
    var a = adj || st.adj;
    if (!a.b && !a.c && !a.s && !a.t) return;
    var img;
    try { img = ctx.getImageData(0, 0, W, H); } catch (e) { return; }
    var d = img.data;
    var map = toneLut(a.b, a.c);
    var sat = 1 + a.s / 100;
    var tr = a.t * 0.85;
    var tb = -a.t * 0.85;
    var useSat = !!a.s;
    var useTemp = !!a.t;
    for (var i = 0; i < d.length; i += 4) {
      var r = map[d[i]], g = map[d[i + 1]], b = map[d[i + 2]];
      if (useSat) {
        var gray = 0.299 * r + 0.587 * g + 0.114 * b;
        r = gray + (r - gray) * sat;
        g = gray + (g - gray) * sat;
        b = gray + (b - gray) * sat;
      }
      if (useTemp) { r += tr; b += tb; }
      d[i] = r; d[i + 1] = g; d[i + 2] = b;
    }
    ctx.putImageData(img, 0, 0);
  }

  /* ───────── 그리기 ───────── */
  function baseSize() {
    var it = item();
    if (!it) return null;
    var cw = it.img.naturalWidth * it.crop.w;
    var ch = it.img.naturalHeight * it.crop.h;
    return { cw: cw, ch: ch, ar: cw / ch };
  }

  function dispSize() {
    var stage = $('ptStage');
    var it = item();
    if (!stage || !it) return { w: 1, h: 1 };
    var bs = baseSize();
    var pad = 20; // .pt-stage 좌우 padding
    var W = Math.floor((stage.clientWidth || 0) - pad);
    if (W < 80) W = 320;
    var H = W / bs.ar;
    var maxH = Math.min(window.innerHeight * 0.54, 560);
    if (H > maxH) { H = maxH; W = H * bs.ar; }
    return { w: Math.round(W), h: Math.round(H), ar: bs.ar };
  }

  function draw() {
    var it = item();
    var cv = $('ptCanvas');
    if (!it || !cv) return;
    var d = dispSize();
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.style.width = d.w + 'px';
    cv.style.height = d.h + 'px';
    cv.width = Math.max(1, Math.round(d.w * dpr));
    cv.height = Math.max(1, Math.round(d.h * dpr));
    var ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.imageSmoothingQuality = 'high';
    var sx = it.img.naturalWidth * it.crop.x;
    var sy = it.img.naturalHeight * it.crop.y;
    var sw = it.img.naturalWidth * it.crop.w;
    var sh = it.img.naturalHeight * it.crop.h;
    ctx.drawImage(it.img, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
    if (st.adj.b || st.adj.c || st.adj.s || st.adj.t) adjustPixels(ctx, cv.width, cv.height);
    placeBox(d);
  }

  var raf = 0;
  function redraw() {
    if (raf) return;
    raf = requestAnimationFrame(function () { raf = 0; draw(); });
  }

  function placeBox(d) {
    var box = $('ptCrop');
    if (!box) return;
    d = d || dispSize();
    box.style.left = Math.round(st.box.x * d.w) + 'px';
    box.style.top = Math.round(st.box.y * d.h) + 'px';
    box.style.width = Math.round(st.box.w * d.w) + 'px';
    box.style.height = Math.round(st.box.h * d.h) + 'px';
  }

  /* ───────── 자르기 박스 조작 ───────── */
  function currentRatio() {
    var r = RATIOS.filter(function (x) { return x.k === st.ratio; })[0];
    return r ? r.r : null;
  }

  function fitBoxToRatio() {
    var r = currentRatio();
    if (!r) { st.box = full(); placeBox(); return; }
    var bs = baseSize();
    var k = r / bs.ar; // 박스 가로/세로 (정규화 기준)
    var w, h;
    if (k >= 1) { w = 1; h = 1 / k; } else { h = 1; w = k; }
    st.box = { x: (1 - w) / 2, y: (1 - h) / 2, w: w, h: h };
    placeBox();
  }

  function onDown(e) {
    if (!item()) return;
    var mode = (e.target && e.target.dataset && e.target.dataset.h) || 'move';
    var d = dispSize();
    st.drag = { mode: mode, x: e.clientX, y: e.clientY, box: { x: st.box.x, y: st.box.y, w: st.box.w, h: st.box.h }, d: d, ar: baseSize().ar };
    try { e.target.setPointerCapture && e.target.setPointerCapture(e.pointerId); } catch (err) {}
    e.preventDefault();
  }

  function onMove(e) {
    var g = st.drag;
    if (!g) return;
    var dx = (e.clientX - g.x) / g.d.w;
    var dy = (e.clientY - g.y) / g.d.h;
    var b = { x: g.box.x, y: g.box.y, w: g.box.w, h: g.box.h };
    var min = 0.06;
    var r = currentRatio();
    var k = r ? r / g.ar : 0; // w/h

    if (g.mode === 'move') {
      b.x = clamp(g.box.x + dx, 0, 1 - g.box.w);
      b.y = clamp(g.box.y + dy, 0, 1 - g.box.h);
    } else {
      var west = g.mode.indexOf('w') >= 0;
      var north = g.mode.indexOf('n') >= 0;
      var right = b.x + b.w;
      var bottom = b.y + b.h;
      if (west) {
        b.x = clamp(g.box.x + dx, 0, right - min);
        b.w = right - b.x;
      } else {
        b.w = clamp(g.box.w + dx, min, 1 - b.x);
      }
      if (r) {
        b.h = b.w / k;
        if (b.h > 1) { b.h = 1; b.w = b.h * k; }
        if (north) b.y = bottom - b.h; else b.y = g.box.y;
        if (b.y < 0) { b.y = 0; }
        if (b.y + b.h > 1) { b.y = 1 - b.h; }
        if (b.x + b.w > 1) { b.w = 1 - b.x; b.h = b.w / k; }
      } else {
        if (north) {
          b.y = clamp(g.box.y + dy, 0, bottom - min);
          b.h = bottom - b.y;
        } else {
          b.h = clamp(g.box.h + dy, min, 1 - b.y);
        }
      }
    }
    st.box = b;
    placeBox();
  }

  function onUp() {
    st.drag = null;
  }

  /* ───────── 아이템 ───────── */
  function renderList() {
    var list = $('ptList');
    if (!list) return;
    if (!st.items.length) { list.innerHTML = ''; list.hidden = true; return; }
    list.hidden = false;
    list.innerHTML = '';
    st.items.forEach(function (it, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pt-thumb' + (i === st.active ? ' is-active' : '');
      b.setAttribute('aria-label', it.name || ('사진 ' + (i + 1)));
      b.innerHTML = '<img src="' + it.thumb + '" alt="">';
      b.addEventListener('click', function () { select(i); });
      list.appendChild(b);
    });
  }

  function select(i) {
    if (!st.items[i]) return;
    st.active = i;
    st.box = full();
    renderList();
    syncThumbInfo();
    fitBoxToRatio();
    draw();
  }

  function syncThumbInfo() {
    var it = item();
    var info = $('ptFileInfo');
    var name = $('ptFileName');
    if (!it) {
      if (info) info.textContent = '';
      if (name) name.textContent = '사진';
      return;
    }
    if (name) name.textContent = it.name || '사진';
    if (info) {
      var w = Math.round(it.img.naturalWidth * it.crop.w);
      var h = Math.round(it.img.naturalHeight * it.crop.h);
      info.textContent = w + '×' + h + (st.items.length > 1 ? (' · ' + (st.active + 1) + '/' + st.items.length) : '');
    }
  }

  async function addUrl(url, name, thumb) {
    if (!url) return;
    if (st.items.length >= MAX_ITEMS) st.items.shift();
    var im = await loadImage(url);
    var maxSide = 320;
    var sc = Math.min(1, maxSide / Math.max(im.naturalWidth, im.naturalHeight));
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(im.naturalWidth * sc));
    c.height = Math.max(1, Math.round(im.naturalHeight * sc));
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    st.items.push({
      id: 'pt' + Date.now() + Math.random().toString(36).slice(2, 6),
      name: name || '사진',
      img: im,
      url: url,
      thumb: thumb || c.toDataURL('image/jpeg', 0.75),
      crop: full(),
      box: 0
    });
    st.active = st.items.length - 1;
    st.box = full();
    showWork();
    renderList();
    syncThumbInfo();
    fitBoxToRatio();
    draw();
  }

  async function addFiles(files) {
    var list = Array.prototype.slice.call(files || []);
    list = list.filter(function (f) { return f && f.type && f.type.indexOf('image/') === 0; });
    if (!list.length) { toast('사진 파일만 올릴 수 있어요.', 'error'); return; }
    for (var i = 0; i < list.length; i++) {
      var f = list[i];
      if (st.items.length >= MAX_ITEMS) { toast('사진은 ' + MAX_ITEMS + '장까지 올릴 수 있어요.', '', 3400); break; }
      var url = URL.createObjectURL(f);
      try { await addUrl(url, f.name); } catch (e) { toast(e.message, 'error'); }
    }
  }

  function showWork() {
    var has = st.items.length > 0;
    $('ptDrop').hidden = has;
    $('ptWork').hidden = !has;
    $('ptIntro').hidden = has;
  }

  /* ───────── 적용 · 저장 ───────── */
  function applyCrop() {
    var it = item();
    if (!it) return;
    var b = st.box;
    if (b.x < 0.001 && b.y < 0.001 && b.w > 0.999 && b.h > 0.999) {
      toast('자를 영역을 먼저 잡아 주세요.', '', 2600);
      return;
    }
    it.crop = {
      x: it.crop.x + b.x * it.crop.w,
      y: it.crop.y + b.y * it.crop.h,
      w: it.crop.w * b.w,
      h: it.crop.h * b.h
    };
    st.box = full();
    syncThumbInfo();
    fitBoxToRatio();
    draw();
    // 목록 썸네일도 자른 결과로 바꾼다
    try {
      var tc = renderCanvas(it, 160, { b: 0, c: 0, s: 0, t: 0 });
      it.thumb = tc.toDataURL('image/jpeg', 0.7);
      renderList();
    } catch (e) {}
    toast('잘랐어요. 저장하면 이 영역으로 저장돼요.', 'ok');
  }

  function undoAll() {
    var it = item();
    if (!it) return;
    it.crop = full();
    st.box = full();
    st.adj = { b: 0, c: 0, s: 0, t: 0 };
    syncAdjustUI();
    setPreset('none', true);
    syncThumbInfo();
    fitBoxToRatio();
    draw();
    toast('이 사진을 원본 상태로 되돌렸어요.');
  }

  function quality() {
    return QUALITY.filter(function (q) { return q.k === st.quality; })[0] || QUALITY[0];
  }

  function renderCanvas(it, maxSide, adj) {
    var iw = it.img.naturalWidth;
    var ih = it.img.naturalHeight;
    var sx = iw * it.crop.x;
    var sy = ih * it.crop.y;
    var sw = iw * it.crop.w;
    var sh = ih * it.crop.h;
    var sc = Math.min(1, (maxSide || 2400) / Math.max(sw, sh));
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(sw * sc));
    c.height = Math.max(1, Math.round(sh * sc));
    var ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(it.img, sx, sy, sw, sh, 0, 0, c.width, c.height);
    adjustPixels(ctx, c.width, c.height, adj);
    return c;
  }

  function toBlob(c, type, q) {
    return new Promise(function (resolve, reject) {
      c.toBlob(function (b) {
        if (!b) { reject(new Error('파일을 만들지 못했어요.')); return; }
        if (type === 'image/webp' && b.type !== 'image/webp') {
          c.toBlob(function (b2) { resolve(b2 || b); }, 'image/jpeg', q);
          return;
        }
        resolve(b);
      }, type, q);
    });
  }

  async function exportItem(it) {
    var q = quality();
    var c = renderCanvas(it, 2600);
    var blob = await toBlob(c, q.type, q.q);
    var realType = blob.type || q.type;
    var ext = realType === 'image/webp' ? 'webp' : (realType === 'image/png' ? 'png' : 'jpg');
    return { blob: blob, ext: ext, w: c.width, h: c.height };
  }

  function stamp() {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes());
  }

  function fileName(it, ext, i) {
    var base = (it.name || 'photo').replace(/\.[^.]+$/, '').replace(/[^\w가-힣\-]+/g, '_').slice(0, 24);
    return 'CRUSH_' + base + (st.items.length > 1 ? '_' + (i + 1) : '') + '_' + stamp() + '.' + ext;
  }

  function download(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 20000);
  }

  async function saveActive() {
    var it = item();
    if (!it) return;
    if (st.busy) return;
    st.busy = true;
    try {
      var out = await exportItem(it);
      download(out.blob, fileName(it, out.ext, st.active));
      var kb = Math.round(out.blob.size / 1024);
      toast(out.w + '×' + out.h + ' · ' + kb + 'KB로 저장했어요.', 'ok', 3200);
    } catch (e) {
      toast(e.message || '저장하지 못했어요.', 'error');
    } finally {
      st.busy = false;
    }
  }

  async function saveAll() {
    if (!st.items.length || st.busy) return;
    st.busy = true;
    var total = 0;
    try {
      for (var i = 0; i < st.items.length; i++) {
        var out = await exportItem(st.items[i]);
        total += out.blob.size;
        download(out.blob, fileName(st.items[i], out.ext, i));
        await new Promise(function (r) { setTimeout(r, 420); });
      }
      toast(st.items.length + '장 저장을 시작했어요 · 합계 ' + Math.round(total / 1024) + 'KB', 'ok', 3600);
    } catch (e) {
      toast(e.message || '저장하지 못했어요.', 'error');
    } finally {
      st.busy = false;
    }
  }

  async function shareActive() {
    var it = item();
    if (!it) return;
    try {
      var out = await exportItem(it);
      var file = new File([out.blob], 'CRUSH_' + stamp() + '.' + out.ext, { type: out.blob.type });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'CRUSH 사진' });
      } else {
        download(out.blob, fileName(it, out.ext, st.active));
        toast('이 브라우저는 바로 공유가 안 돼서 저장으로 대신했어요.');
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      toast(e.message || '공유하지 못했어요.', 'error');
    }
  }

  async function sendTo(target) {
    var it = item();
    if (!it) { toast('먼저 사진을 올려 주세요.', 'error'); return; }
    try {
      var out = await exportItem(it);
      var name = 'CRUSH_' + (target === 'cut' ? 'cut' : 'shoot') + '_' + stamp() + '.' + out.ext;
      var file = new File([out.blob], name, { type: out.blob.type });
      if (window.__crushUsePhoto) {
        window.__crushUsePhoto(target, file);
        toast(target === 'cut' ? '실물 누끼로 넘겼어요.' : 'AI 착샷으로 넘겼어요.', 'ok');
      }
    } catch (e) {
      toast(e.message || '넘기지 못했어요.', 'error');
    }
  }

  /* ───────── 보정 UI ───────── */
  function setPreset(k, silent) {
    var p = PRESETS.filter(function (x) { return x.k === k; })[0];
    if (!p) return;
    st.adj = { b: p.v.b, c: p.v.c, s: p.v.s, t: p.v.t };
    syncAdjustUI();
    Array.prototype.forEach.call($('ptPresetChips').children, function (c) {
      c.classList.toggle('is-active', c.dataset.k === k);
    });
    redraw();
    if (!silent) toast(p.label + ' 적용', 'ok', 1600);
  }

  function syncAdjustUI() {
    var map = [['ptBright', 'b', 'ptBrightOut', function (v) { return (v > 0 ? '+' : '') + v; }],
      ['ptContrast', 'c', 'ptContrastOut', function (v) { return (v > 0 ? '+' : '') + v; }],
      ['ptSat', 's', 'ptSatOut', function (v) { return (v > 0 ? '+' : '') + v; }],
      ['ptTemp', 't', 'ptTempOut', function (v) { return (v > 0 ? '따뜻 +' : (v < 0 ? '차갑게 ' : '')) + v; }]];
    map.forEach(function (m) {
      var el = $(m[0]), out = $(m[2]);
      if (!el) return;
      el.value = st.adj[m[1]];
      if (out) out.textContent = m[3](st.adj[m[1]]);
    });
  }

  function bindAdjust() {
    var rows = [['ptBright', 'b'], ['ptContrast', 'c'], ['ptSat', 's'], ['ptTemp', 't']];
    rows.forEach(function (r) {
      var el = $(r[0]);
      if (!el) return;
      el.addEventListener('input', function () {
        st.adj[r[1]] = Number(el.value);
        syncAdjustUI();
        Array.prototype.forEach.call($('ptPresetChips').children, function (c) {
          c.classList.toggle('is-active', c.dataset.k === 'none' && !st.adj.b && !st.adj.c && !st.adj.s && !st.adj.t);
        });
        redraw();
      });
    });
  }

  function buildChips(el, items, active, onPick, swatch) {
    if (!el) return;
    el.innerHTML = '';
    items.forEach(function (it) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (it.k === active ? ' is-active' : '');
      b.dataset.k = it.k;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', it.k === active ? 'true' : 'false');
      if (swatch && it.hex) {
        var sw = document.createElement('span');
        sw.className = 'sw tone';
        sw.style.background = it.hex;
        b.appendChild(sw);
      }
      b.appendChild(document.createTextNode(it.label));
      b.addEventListener('click', function () {
        Array.prototype.forEach.call(el.children, function (c) {
          c.classList.toggle('is-active', c === b);
          c.setAttribute('aria-checked', c === b ? 'true' : 'false');
        });
        onPick(it.k);
      });
      el.appendChild(b);
    });
  }

  /* ───────── 시작 ───────── */
  function bind() {
    if (!$('ptDrop') || st.ready) return;
    st.ready = true;

    var input = $('ptFile');
    function pick() { input.value = ''; input.click(); }
    $('ptDrop').addEventListener('click', pick);
    $('ptDrop').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); }
    });
    input.addEventListener('change', function () { addFiles(this.files); });
    ['dragenter', 'dragover'].forEach(function (ev) {
      $('ptDrop').addEventListener(ev, function (e) { e.preventDefault(); $('ptDrop').classList.add('is-over'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      $('ptDrop').addEventListener(ev, function (e) { e.preventDefault(); $('ptDrop').classList.remove('is-over'); });
    });
    $('ptDrop').addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files;
      if (f && f.length) addFiles(f);
    });

    $('ptAdd').addEventListener('click', pick);
    $('ptRemove').addEventListener('click', function () {
      if (!st.items.length) return;
      var it = st.items[st.active];
      try { URL.revokeObjectURL(it.url); } catch (e) {}
      st.items.splice(st.active, 1);
      st.active = clamp(st.active, 0, Math.max(0, st.items.length - 1));
      st.box = full();
      showWork();
      renderList();
      syncThumbInfo();
      if (st.items.length) { fitBoxToRatio(); draw(); }
    });

    buildChips($('ptRatioChips'), RATIOS.map(function (r) {
      return { k: r.k, label: r.label };
    }), st.ratio, function (k) {
      st.ratio = k;
      fitBoxToRatio();
    });

    buildChips($('ptPresetChips'), PRESETS.map(function (p) { return { k: p.k, label: p.label }; }), 'none', function (k) {
      setPreset(k);
    });

    var qSel = $('ptQuality');
    if (qSel) {
      qSel.innerHTML = '';
      QUALITY.forEach(function (q) {
        var o = document.createElement('option');
        o.value = q.k;
        o.textContent = q.label;
        qSel.appendChild(o);
      });
      qSel.value = st.quality;
      qSel.addEventListener('change', function () { st.quality = qSel.value; });
    }

    bindAdjust();

    $('ptApplyCrop').addEventListener('click', applyCrop);
    $('ptResetBox').addEventListener('click', function () {
      st.box = full();
      fitBoxToRatio();
      placeBox();
    });
    $('ptUndo').addEventListener('click', undoAll);
    $('ptResetTone').addEventListener('click', function () { setPreset('none'); });

    $('ptSave').addEventListener('click', saveActive);
    $('ptSaveAll').addEventListener('click', saveAll);
    $('ptShare').addEventListener('click', shareActive);
    $('ptSendCut').addEventListener('click', function () { sendTo('cut'); });
    $('ptSendAi').addEventListener('click', function () { sendTo('ai'); });

    var crop = $('ptCrop');
    crop.addEventListener('pointerdown', onDown);
    ['nw', 'ne', 'sw', 'se'].forEach(function (h) {
      var el = crop.querySelector('[data-h="' + h + '"]');
      if (el) el.addEventListener('pointerdown', onDown);
    });
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);

    var t = 0;
    window.addEventListener('resize', function () {
      clearTimeout(t);
      t = setTimeout(function () { if (st.ready && st.items.length) draw(); }, 120);
    });

    syncAdjustUI();
  }

  window.PhotoLab = {
    open: async function (url, name) {
      try {
        await addUrl(url, name);
        if (window.__crushSetTab) window.__crushSetTab('tool');
        requestAnimationFrame(function () { draw(); });
      } catch (e) {
        toast(e.message || '사진을 열지 못했어요.', 'error');
      }
    },
    refresh: function () { if (st.ready && st.items.length) { renderList(); draw(); } },
    state: st
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();
