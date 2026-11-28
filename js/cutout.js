/* CRUSH 행거 스튜디오 — 배경 제거
 * 1) 기기 내 무료 누끼: @imgly/background-removal (CDN ESM, WebAssembly)
 * 2) remove.bg (키가 있을 때, 선택)
 * 3) 폴백: 캔버스 기반 간이 배경 제거 (가장자리 색 번짐 제거)
 */
(function () {
  'use strict';

  var IMGLY_URLS = [
    'https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm',
    'https://esm.sh/@imgly/background-removal@1.7.0'
  ];
  // 모델 크기: quint8 약 44MB, fp16 약 88MB. 기본은 가벼운 quint8.
  var MODEL = "isnet_quint8";
  var modulePromise = null;

  function loadModule() {
    if (modulePromise) return modulePromise;
    modulePromise = (async function () {
      var lastErr = null;
      for (var i = 0; i < IMGLY_URLS.length; i++) {
        try {
          var mod = await import(/* @vite-ignore */ /* webpackIgnore: true */ IMGLY_URLS[i]);
          if (mod && typeof mod.removeBackground === 'function') {
            return mod.removeBackground;
          }
          lastErr = new Error('removeBackground 없음');
        } catch (err) {
          lastErr = err;
          modulePromise = null;
        }
      }
      modulePromise = null;
      throw new Error('누끼 라이브러리를 불러오지 못했어요. ' + (lastErr && lastErr.message ? '(' + lastErr.message + ')' : ''));
    })();
    return modulePromise;
  }

  function imageToBlob(img) {
    return new Promise(function (resolve, reject) {
      var c = document.createElement('canvas');
      c.width = img.naturalWidth || img.width;
      c.height = img.naturalHeight || img.height;
      c.getContext('2d').drawImage(img, 0, 0);
      c.toBlob(function (b) { b ? resolve(b) : reject(new Error('사진을 읽지 못했어요.')); }, 'image/png');
    });
  }

  function blobToCanvas(blob) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(blob);
      var im = new Image();
      im.onload = function () {
        var c = document.createElement('canvas');
        c.width = im.naturalWidth; c.height = im.naturalHeight;
        c.getContext('2d').drawImage(im, 0, 0);
        URL.revokeObjectURL(url);
        resolve(c);
      };
      im.onerror = function () { URL.revokeObjectURL(url); reject(new Error('결과 이미지를 읽지 못했어요.')); };
      im.src = url;
    });
  }

  /* ── 기기 내 AI 누끼 (imgly) ── */
  async function withImgly(img, onProgress) {
    var removeBackground = await loadModule();
    var blob = await imageToBlob(img);
    var lastPct = -1;
    var out = await removeBackground(blob, {
      model: MODEL,
      device: 'cpu',
      output: { format: 'image/png' },
      progress: function (key, current, total) {
        if (!total) return;
        var pct = Math.min(99, Math.round((current / total) * 100));
        if (pct - lastPct >= 3 || pct === 99) {
          lastPct = pct;
          if (onProgress) onProgress({ phase: 'model', pct: pct, key: key });
        }
      }
    });
    return blobToCanvas(out);
  }

  /* ── remove.bg ── */
  async function withRemoveBg(img, apiKey) {
    var blob = await imageToBlob(img);
    var fd = new FormData();
    fd.append('image_file', blob, 'photo.png');
    fd.append('size', 'auto');
    var res = await fetch('https://api.remove.bg/v1.0/removebg', {
      method: 'POST',
      headers: { 'X-Api-Key': apiKey },
      body: fd
    });
    if (!res.ok) {
      var msg = '';
      try {
        var j = await res.json();
        msg = j && j.errors && j.errors[0] ? j.errors[0].title : '';
      } catch (e) { /* ignore */ }
      if (res.status === 402) throw new Error('remove.bg 무료 크레딧을 다 썼어요. (월 50장)');
      if (res.status === 403) throw new Error('remove.bg 키가 올바르지 않아요.' + (msg ? ' ' + msg : ''));
      throw new Error('remove.bg 처리 실패 (' + res.status + ')' + (msg ? ' ' + msg : ''));
    }
    return blobToCanvas(await res.blob());
  }

  /* ── 폴백: 가장자리에서 번져 들어가는 단순 배경 제거 ── */
  function withLocalFallback(img, onProgress) {
    return new Promise(function (resolve) {
      var maxSide = 1400;
      var w = img.naturalWidth || img.width;
      var h = img.naturalHeight || img.height;
      var sc = Math.min(1, maxSide / Math.max(w, h));
      var W = Math.max(1, Math.round(w * sc));
      var H = Math.max(1, Math.round(h * sc));
      var c = document.createElement('canvas');
      c.width = W; c.height = H;
      var ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, W, H);
      var data = ctx.getImageData(0, 0, W, H);
      var px = data.data;
      var visited = new Uint8Array(W * H);
      var stack = [];
      var tol = 34;
      function push(x, y, r, g, b) {
        var i = y * W + x;
        if (visited[i]) return;
        var p = i * 4;
        var dr = px[p] - r, dg = px[p + 1] - g, db = px[p + 2] - b;
        if (dr * dr + dg * dg + db * db > tol * tol * 3) return;
        visited[i] = 1;
        stack.push(i);
      }
      for (var x = 0; x < W; x++) {
        var i1 = x * 4, i2 = ((H - 1) * W + x) * 4;
        push(x, 0, px[i1], px[i1 + 1], px[i1 + 2]);
        push(x, H - 1, px[i2], px[i2 + 1], px[i2 + 2]);
      }
      for (var y = 0; y < H; y++) {
        var j1 = y * W * 4, j2 = (y * W + W - 1) * 4;
        push(0, y, px[j1], px[j1 + 1], px[j1 + 2]);
        push(W - 1, y, px[j2], px[j2 + 1], px[j2 + 2]);
      }
      while (stack.length) {
        var idx = stack.pop();
        var cx = idx % W, cy = (idx - cx) / W;
        var p0 = idx * 4;
        if (cx > 0) push(cx - 1, cy, px[p0], px[p0 + 1], px[p0 + 2]);
        if (cx < W - 1) push(cx + 1, cy, px[p0], px[p0 + 1], px[p0 + 2]);
        if (cy > 0) push(cx, cy - 1, px[p0], px[p0 + 1], px[p0 + 2]);
        if (cy < H - 1) push(cx, cy + 1, px[p0], px[p0 + 1], px[p0 + 2]);
        if (stack.length % 20000 === 0 && onProgress) onProgress({ phase: 'local', pct: Math.round((1 - stack.length / (W * H)) * 100) });
      }
      // 알파 적용 (가장자리 1px 페더)
      var mask = new Uint8ClampedArray(W * H);
      for (var k = 0; k < W * H; k++) mask[k] = visited[k] ? 0 : 255;
      var soft = new Uint8ClampedArray(W * H);
      for (var yy = 0; yy < H; yy++) {
        for (var xx = 0; xx < W; xx++) {
          var sum = 0, n = 0;
          for (var dy = -1; dy <= 1; dy++) {
            for (var dx = -1; dx <= 1; dx++) {
              var nx = xx + dx, ny = yy + dy;
              if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
              sum += mask[ny * W + nx]; n++;
            }
          }
          soft[yy * W + xx] = sum / n;
        }
      }
      for (var m = 0; m < W * H; m++) px[m * 4 + 3] = Math.round(soft[m] * (px[m * 4 + 3] / 255));
      ctx.putImageData(data, 0, 0);
      resolve(c);
    });
  }

  /* 옅은 안개 같은 잔여 알파를 걷어내 가장자리를 또렷하게 */
  function refineAlpha(canvas) {
    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    var d = ctx.getImageData(0, 0, canvas.width, canvas.height);
    var px = d.data;
    for (var i = 3; i < px.length; i += 4) {
      var a = px[i];
      if (a === 0 || a === 255) continue;
      if (a <= 14) { px[i] = 0; continue; }
      var v = (a - 14) * 1.12;
      px[i] = v > 255 ? 255 : v;
    }
    ctx.putImageData(d, 0, 0);
    return canvas;
  }

  /* 알파 기준 실제 옷 영역 찾기 */
  function alphaBounds(canvas) {
    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    var w = canvas.width, h = canvas.height;
    var data = ctx.getImageData(0, 0, w, h).data;
    var minX = w, minY = h, maxX = -1, maxY = -1;
    var step = Math.max(1, Math.floor(Math.max(w, h) / 500));
    for (var y = 0; y < h; y += step) {
      for (var x = 0; x < w; x += step) {
        if (data[(y * w + x) * 4 + 3] > 24) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return { x: 0, y: 0, w: w, h: h, empty: true };
    return {
      x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1,
      empty: (maxX - minX) < 8 || (maxY - minY) < 8
    };
  }

  /* 사진에 옷걸이가 이미 걸려 있는지 (맨 위가 가는 고리 모양인지) 대략 판단 */
  function looksLikeHanger(canvas, bounds) {
    if (!bounds || bounds.empty) return false;
    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    var band = Math.max(2, Math.round(bounds.h * 0.05));
    var y0 = bounds.y;
    var d = ctx.getImageData(0, y0, canvas.width, Math.min(band, canvas.height - y0)).data;
    var minX = 1e9, maxX = -1, any = false;
    for (var y = 0; y < Math.min(band, canvas.height - y0); y += 2) {
      for (var x = 0; x < canvas.width; x += 2) {
        if (d[(y * canvas.width + x) * 4 + 3] > 60) {
          any = true;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
      }
    }
    if (!any) return false;
    var w = maxX - minX;
    return w < bounds.w * 0.22;
  }

  window.Cutout = {
    looksLikeHanger: looksLikeHanger,
    /* opts: {engine:'auto'|'local'|'removebg', removebgKey, onProgress} */
    async remove(img, opts) {
      opts = opts || {};
      var onProgress = opts.onProgress || function () {};
      var engine = opts.engine || 'auto';
      var warnings = [];

      if (engine === 'removebg' && opts.removebgKey) {
        onProgress({ phase: 'removebg', pct: 20, message: 'remove.bg로 배경을 따는 중…' });
        var r = await withRemoveBg(img, opts.removebgKey);
        refineAlpha(r);
        return { canvas: r, engine: 'remove.bg' };
      }

      if (engine !== 'local') {
        try {
          onProgress({ phase: 'load', pct: 1, message: '누끼 도구를 준비하는 중…' });
          var c = await withImgly(img, function (p) {
            var msg = 'AI 누끼 모델을 내려받는 중… ' + p.pct + '%';
            if (p.pct >= 99) msg = '배경을 따고 있어요…';
            onProgress({ phase: 'model', pct: p.pct, message: msg });
          });
          refineAlpha(c);
          var b = alphaBounds(c);
          if (b.empty) throw new Error('옷 영역을 찾지 못했어요.');
          return { canvas: c, engine: 'AI 누끼 (기기 내)' };
        } catch (err) {
          warnings.push(err);
          if (opts.removebgKey && engine === 'auto') {
            try {
              onProgress({ phase: 'removebg', pct: 30, message: 'remove.bg로 다시 시도하는 중…' });
              var r2 = await withRemoveBg(img, opts.removebgKey);
              refineAlpha(r2);
              return { canvas: r2, engine: 'remove.bg' };
            } catch (e2) { warnings.push(e2); }
          }
        }
      }

      onProgress({ phase: 'local', pct: 5, message: '간이 방식으로 배경을 정리하는 중…' });
      var lc = await withLocalFallback(img, onProgress);
      return {
        canvas: lc,
        engine: '간이 누끼',
        warning: '자동 누끼를 쓰지 못해 간이 방식으로 처리했어요. 배경이 복잡하면 결과가 거칠 수 있어요.'
      };
    },
    alphaBounds: alphaBounds,
    preload: function () { return loadModule().catch(function () {}); }
  };
})();
