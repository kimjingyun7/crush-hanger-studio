/* CRUSH 행거 스튜디오 — 화면 연결 */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var OPTS_KEY = 'crush_hanger_opts';
  var REMOVEBG_KEY = 'crush_hanger_removebg_key';

  var state = {
    tab: 'ai',
    ai: { img: null, file: null, url: null, result: null, busy: false },
    cut: { img: null, file: null, url: null, editor: null, ready: false, blob: null, busy: false },
    pendingTarget: 'ai'
  };

  var opts = loadOpts();

  /* ───────── 설정 저장 ───────── */
  function loadOpts() {
    var d = {
      aiTone: 'white', aiHanger: 'natural', aiRatio: '4:5',
      cutStyle: 'natural', cutStyleManual: false, cutLayer: 'hook', cutTone: 'cream', cutShadow: true, cutRatio: '4:5'
    };
    try {
      var saved = JSON.parse(localStorage.getItem(OPTS_KEY) || '{}');
      Object.keys(d).forEach(function (k) { if (saved[k] !== undefined) d[k] = saved[k]; });
    } catch (e) {}
    return d;
  }
  function saveOpts() {
    try { localStorage.setItem(OPTS_KEY, JSON.stringify(opts)); } catch (e) {}
  }

  function getRemoveBgKey() {
    try { return (localStorage.getItem(REMOVEBG_KEY) || '').trim(); } catch (e) { return ''; }
  }
  function setRemoveBgKey(v) {
    try { v ? localStorage.setItem(REMOVEBG_KEY, v.trim()) : localStorage.removeItem(REMOVEBG_KEY); } catch (e) {}
  }
  function getFormat() {
    try { return localStorage.getItem('crush_hanger_format') || 'image/png'; } catch (e) { return 'image/png'; }
  }
  function setFormat(v) {
    try { localStorage.setItem('crush_hanger_format', v); } catch (e) {}
  }
  function extFor(type) { return type === 'image/jpeg' ? 'jpg' : 'png'; }

  function pngBlobToJpeg(blob) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(blob);
      var im = new Image();
      im.onload = function () {
        var c = document.createElement('canvas');
        c.width = im.naturalWidth; c.height = im.naturalHeight;
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(im, 0, 0);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error('JPG로 바꾸지 못했어요.')); }, 'image/jpeg', 0.94);
      };
      im.onerror = function () { URL.revokeObjectURL(url); reject(new Error('이미지를 읽지 못했어요.')); };
      im.src = url;
    });
  }

  function getEngine() {
    try { return localStorage.getItem('crush_hanger_engine') || 'auto'; } catch (e) { return 'auto'; }
  }
  function setEngine(v) {
    try { localStorage.setItem('crush_hanger_engine', v); } catch (e) {}
  }

  /* ───────── 토스트 ───────── */
  var toastTimer = 0;
  function toast(msg, type, ms) {
    var t = $('toast');
    t.textContent = msg;
    t.className = 'toast show' + (type ? ' ' + type : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      t.classList.remove('show');
      setTimeout(function () { if (!t.classList.contains('show')) t.hidden = true; }, 260);
    }, ms || 2800);
  }

  /* ───────── 탭 ───────── */
  function setTab(tab) {
    state.tab = tab;
    document.querySelectorAll('.tab').forEach(function (b) {
      var on = b.dataset.tab === tab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.querySelector('.tabs').setAttribute('data-tab', tab);
    $('panel-ai').hidden = tab !== 'ai';
    $('panel-cut').hidden = tab !== 'cut';
    $('panel-ai').classList.toggle('is-active', tab === 'ai');
    $('panel-cut').classList.toggle('is-active', tab === 'cut');
    if (tab === 'cut' && state.cut.editor) {
      requestAnimationFrame(function () {
        state.cut.editor.resize();
        state.cut.editor.render();
      });
    }
    // 누끼 모델 미리 받아두기
    if (tab === 'cut' && !state.cut.preloaded) {
      state.cut.preloaded = true;
      Cutout.preload();
    }
  }

  /* ───────── 사진 읽기 ───────── */
  function loadImageEl(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var im = new Image();
      im.onload = function () { resolve({ img: im, url: url }); };
      im.onerror = function () { URL.revokeObjectURL(url); reject(new Error('사진을 열지 못했어요. 다른 사진으로 시도해 주세요.')); };
      im.src = url;
    });
  }
  function fitCanvas(img, maxSide) {
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    var sc = Math.min(1, maxSide / Math.max(w, h));
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * sc));
    c.height = Math.max(1, Math.round(h * sc));
    var ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }
  function humanSize(bytes) {
    if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + 'KB';
    return (bytes / 1024 / 1024).toFixed(1) + 'MB';
  }
  function stamp() {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes());
  }

  function pickFile(target) {
    state.pendingTarget = target;
    var input = $('filePicker');
    input.value = '';
    input.click();
  }

  $('filePicker').addEventListener('change', function () {
    var f = this.files && this.files[0];
    if (f) handleFile(f, state.pendingTarget);
  });

  async function handleFile(file, target) {
    if (!file.type || file.type.indexOf('image/') !== 0) {
      toast('사진 파일만 올릴 수 있어요.', 'error');
      return;
    }
    try {
      var loaded = await loadImageEl(file);
    } catch (err) {
      toast(err.message, 'error');
      return;
    }
    if (target === 'ai') {
      state.ai.img = loaded.img;
      state.ai.file = file;
      state.ai.url = loaded.url;
      state.ai.result = null;
      $('aiThumb').src = loaded.url;
      $('aiFileName').textContent = file.name || '사진';
      $('aiFileInfo').textContent = loaded.img.naturalWidth + '×' + loaded.img.naturalHeight + ' · ' + humanSize(file.size);
      $('aiPreview').src = loaded.url;
      $('aiWork').hidden = false;
      $('aiHero').hidden = true;
      $('aiDrop').hidden = true;
      $('aiResult').hidden = true;
      $('aiStatus').hidden = true;
      $('aiConvert').disabled = false;
      requestAnimationFrame(function () { $('aiWork').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    } else {
      startCut(loaded, file);
    }
  }

  /* ───────── 탭 1 · AI 스튜디오 ───────── */
  var TONE_LIST = [
    { k: 'white', label: '퓨어 화이트', hex: '#FFFFFF' },
    { k: 'gray', label: '스튜디오 그레이', hex: '#F4F4F2' },
    { k: 'cream', label: '웜 크림', hex: '#FAF7F2' }
  ];
  var HANGER_LIST = [
    { k: 'natural', label: '내추럴 원목', hex: 'linear-gradient(135deg,#e3c197,#c59a66)' },
    { k: 'walnut', label: '다크 월넛', hex: 'linear-gradient(135deg,#7b5340,#3d271b)' }
  ];
  var RATIO_LIST = [
    { k: '4:5', label: '4:5 세로' },
    { k: '1:1', label: '1:1 정사각' }
  ];

  function buildChips(el, items, activeKey, onPick, withSwatch) {
    el.innerHTML = '';
    items.forEach(function (it) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (it.k === activeKey ? ' is-active' : '');
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', it.k === activeKey ? 'true' : 'false');
      b.dataset.k = it.k;
      if (withSwatch) {
        var sw = document.createElement('span');
        sw.className = 'sw' + (withSwatch === 'tone' ? ' tone' : '');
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
      if (it.k === activeKey) {
        requestAnimationFrame(function () {
          if (b.offsetLeft + b.offsetWidth > el.clientWidth) {
            el.scrollLeft = b.offsetLeft - 12;
          }
        });
      }
    });
  }

  function initAiChips() {
    buildChips($('aiToneChips'), TONE_LIST, opts.aiTone, function (k) { opts.aiTone = k; saveOpts(); }, 'tone');
    buildChips($('aiHangerChips'), HANGER_LIST, opts.aiHanger, function (k) { opts.aiHanger = k; saveOpts(); });
    buildChips($('aiRatioChips'), RATIO_LIST, opts.aiRatio, function (k) { opts.aiRatio = k; saveOpts(); });
  }

  var aiTimer = 0;
  function aiStatus(msg) {
    var box = $('aiStatus');
    box.hidden = false;
    $('aiStatusText').textContent = msg;
  }
  function aiStatusStop() {
    clearInterval(aiTimer);
    $('aiStatus').hidden = true;
  }

  $('aiConvert').addEventListener('click', async function () {
    if (state.ai.busy || !state.ai.img) return;
    if (!Gemini.getKey()) {
      toast('먼저 제미나이 API 키를 저장해 주세요.', 'error');
      openSettings();
      return;
    }
    state.ai.busy = true;
    var btn = $('aiConvert');
    btn.disabled = true;
    $('aiResult').hidden = true;
    var started = Date.now();
    aiStatus('제미나이에 사진을 보내고 있어요…');
    aiTimer = setInterval(function () {
      var s = Math.round((Date.now() - started) / 1000);
      var txt = $('aiStatusText').textContent.replace(/\s*\(\d+초\)$/, '');
      $('aiStatusText').textContent = txt + ' (' + s + '초)';
    }, 1000);

    try {
      var out = await Gemini.generate({
        img: state.ai.img,
        tone: opts.aiTone,
        hanger: opts.aiHanger,
        ratio: opts.aiRatio,
        onStatus: function (m) { aiStatus(m); }
      });
      state.ai.result = { blob: out.blob, url: out.url, model: out.model };
      var img = $('aiResultImg');
      img.onload = function () { $('aiResultBadge').textContent = 'AI 생성 · ' + out.model.replace('gemini-', ''); };
      img.src = out.url;
      $('aiResult').hidden = false;
      aiStatusStop();
      toast('변환 완료! 비교해 보세요.', 'ok');
      $('aiResult').scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (err) {
      aiStatusStop();
      var msg = err.message || '변환에 실패했어요.';
      toast(msg, 'error', 4200);
      if (err.code === 'NO_KEY' || err.code === 'AUTH') openSettings();
    } finally {
      state.ai.busy = false;
      btn.disabled = false;
      clearInterval(aiTimer);
    }
  });

  $('aiChange').addEventListener('click', function () { pickFile('ai'); });
  $('aiDrop').addEventListener('click', function () { pickFile('ai'); });
  $('aiDrop').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickFile('ai'); }
  });

  $('aiSave').addEventListener('click', async function () {
    if (!state.ai.result) return;
    var fmt = getFormat();
    var blob = state.ai.result.blob;
    if (fmt === 'image/jpeg') {
      try { blob = await pngBlobToJpeg(blob); } catch (e) { toast(e.message, 'error'); return; }
    }
    saveBlob(blob, 'CRUSH_hanger_' + stamp() + '.' + extFor(fmt));
  });
  $('aiShare').addEventListener('click', async function () {
    if (!state.ai.result) return;
    var fmt = getFormat();
    var blob = state.ai.result.blob;
    if (fmt === 'image/jpeg') {
      try { blob = await pngBlobToJpeg(blob); } catch (e) { blob = state.ai.result.blob; fmt = 'image/png'; }
    }
    shareBlob(blob, 'CRUSH_hanger_' + stamp() + '.' + extFor(fmt));
  });
  $('aiCompare').addEventListener('click', function () {
    if (!state.ai.result || !state.ai.url) return;
    openCompare(state.ai.url, state.ai.result.url);
  });

  /* ───────── 탭 2 · 실물 누끼 ───────── */
  function initCutChips() {
    buildChips($('cutHangerChips'), [
      { k: 'natural', label: '내추럴 원목', hex: 'linear-gradient(135deg,#e3c197,#c59a66)' },
      { k: 'walnut', label: '다크 월넛', hex: 'linear-gradient(135deg,#7b5340,#3d271b)' },
      { k: 'white', label: '화이트 우드', hex: 'linear-gradient(135deg,#fbf7f0,#d8cdbb)' },
      { k: 'none', label: '사진 속 옷걸이', hex: 'linear-gradient(135deg,#ffffff,#e7e0d2)' }
    ], opts.cutStyle, function (k) {
      opts.cutStyle = k;
      opts.cutStyleManual = true;
      saveOpts();
      if (state.cut.editor) {
        state.cut.editor.setStyle(k);
        state.cut.editor.autoFit(true);
      }
      syncLayerAvailability();
    });
    buildChips($('cutToneChips'), TONE_LIST, opts.cutTone, function (k) {
      opts.cutTone = k; saveOpts();
      if (state.cut.editor) state.cut.editor.setTone(k);
    }, 'tone');
    buildChips($('cutRatioChips'), RATIO_LIST, opts.cutRatio, function (k) {
      opts.cutRatio = k; saveOpts();
      if (state.cut.editor) {
        $('cutStage').style.aspectRatio = k === '1:1' ? '1 / 1' : '4 / 5';
        requestAnimationFrame(function () {
          state.cut.editor.setRatio(k);
          state.cut.editor.render();
        });
      }
    });
  }

  function usingPhotoHanger() { return opts.cutStyle === 'none'; }

  function selectChip(el, k) {
    Array.prototype.forEach.call(el.children, function (c) {
      var on = c.dataset.k === k;
      c.classList.toggle('is-active', on);
      c.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  }

  $('cutUsePhotoHanger').addEventListener('click', function () {
    opts.cutStyle = 'none';
    saveOpts();
    selectChip($('cutHangerChips'), 'none');
    if (state.cut.editor) {
      state.cut.editor.setStyle('none');
      state.cut.editor.autoFit(true);
    }
    syncLayerAvailability();
    $('cutTip').hidden = true;
    toast('사진 속 옷걸이를 그대로 씁니다.', 'ok');
  });

  function syncLayerAvailability() {
    $('cutLayerSeg').classList.toggle('is-disabled', usingPhotoHanger());
  }

  function setCutLayer(l) {
    opts.cutLayer = l; saveOpts();
    Array.prototype.forEach.call($('cutLayerSeg').children, function (b) {
      var on = b.dataset.layer === l;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    if (state.cut.editor) state.cut.editor.setLayer(l);
  }

  $('cutLayerSeg').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-layer]');
    if (b) setCutLayer(b.dataset.layer);
  });

  $('cutShadow').addEventListener('change', function () {
    opts.cutShadow = this.checked; saveOpts();
    if (state.cut.editor) state.cut.editor.setShadow(this.checked);
  });

  function bindSlider(id, outId, key, fmt) {
    var el = $(id), out = $(outId);
    el.addEventListener('input', function () {
      var v = Number(el.value);
      out.textContent = fmt(v);
      if (!state.cut.editor) return;
      state.cut.editor.adjust[key] = v;
      state.cut.editor.render();
    });
  }
  bindSlider('cutScale', 'cutScaleOut', 'scale', function (v) { return v + '%'; });
  bindSlider('cutRot', 'cutRotOut', 'rot', function (v) { return v + '°'; });
  bindSlider('cutBright', 'cutBrightOut', 'bright', function (v) { return v + '%'; });
  bindSlider('cutContrast', 'cutContrastOut', 'contrast', function (v) { return v + '%'; });

  function syncCutUI() {
    var e = state.cut.editor;
    if (!e) return;
    $('cutScale').value = e.adjust.scale;
    $('cutScaleOut').textContent = e.adjust.scale + '%';
    $('cutRot').value = e.adjust.rot;
    $('cutRotOut').textContent = e.adjust.rot + '°';
    $('cutBright').value = e.adjust.bright;
    $('cutBrightOut').textContent = e.adjust.bright + '%';
    $('cutContrast').value = e.adjust.contrast;
    $('cutContrastOut').textContent = e.adjust.contrast + '%';
  }

  function syncUndoBtn() {
    var e = state.cut.editor;
    $('cutUndo').hidden = !(e && e.canUndo());
  }
  function setCutTool(t) {
    Array.prototype.forEach.call($('cutTools').querySelectorAll('[data-tool]'), function (b) {
      var on = b.dataset.tool === t;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    $('brushRow').hidden = t === 'move';
    $('cutHint').textContent = t === 'erase'
      ? '문질러서 원래 옷걸이·남은 배경 지우기'
      : (t === 'restore' ? '사진 속 옷 일부가 투명해졌으면 문질러 되살리기' : '끌어서 옷 위치 이동');
    $('cutHint').hidden = false;
    if (state.cut.editor) state.cut.editor.setTool(t);
  }
  $('cutTools').addEventListener('click', function (e) {
    var b = e.target.closest('[data-tool]');
    if (b) setCutTool(b.dataset.tool);
  });
  $('cutUndo').addEventListener('click', function () {
    if (state.cut.editor && state.cut.editor.undo()) {
      syncUndoBtn();
      toast('한 단계 되돌렸어요.');
    }
  });
  $('brushSize').addEventListener('input', function () {
    $('brushSizeOut').textContent = this.value;
    if (state.cut.editor) state.cut.editor.setBrush(Number(this.value));
  });

  $('cutAutoFit').addEventListener('click', function () {
    if (!state.cut.editor) return;
    state.cut.editor.autoFit(true);
    syncCutUI();
  });
  $('cutResetAll').addEventListener('click', function () {
    if (!state.cut.editor) return;
    state.cut.editor.resetAdjust();
    syncCutUI();
    toast('조정을 처음 상태로 돌렸어요.');
  });

  async function startCut(loaded, file) {
    state.cut.img = loaded.img;
    state.cut.file = file;
    state.cut.url = loaded.url;
    state.cut.blob = null;
    $('cutThumb').src = loaded.url;
    $('cutFileName').textContent = file.name || '사진';
    $('cutFileInfo').textContent = loaded.img.naturalWidth + '×' + loaded.img.naturalHeight + ' · ' + humanSize(file.size);
    $('cutWork').hidden = false;
    $('cutHero').hidden = true;
    $('cutDrop').hidden = true;
    $('cutStage').style.aspectRatio = opts.cutRatio === '1:1' ? '1 / 1' : '4 / 5';

    var cover = $('cutCover');
    cover.hidden = false;
    $('cutCoverTitle').textContent = '배경을 따고 있어요';
    $('cutCoverText').textContent = '처음 한 번은 AI 모델을 내려받아 조금 걸려요.';

    var src = fitCanvas(loaded.img, 2000);
    var engine = getEngine();
    var key = getRemoveBgKey();
    var started = Date.now();

    try {
      var res = await Cutout.remove(src, {
        engine: key && engine === 'auto' ? 'auto' : engine,
        removebgKey: key,
        onProgress: function (p) {
          if (p.message) $('cutCoverText').textContent = p.message;
          if (p.phase === 'model' && p.pct < 99) $('cutCoverTitle').textContent = '누끼 모델 준비 중';
          else if (p.pct >= 99) $('cutCoverTitle').textContent = '배경을 따고 있어요';
        }
      });
      if (!state.cut.editor) {
        state.cut.editor = new Editor($('cutCanvas'));
        state.cut.editor.setBrush(Number($('brushSize').value));
        state.cut.editor.onChange = function (what) {
          if (what === 'scale') syncCutUI();
          if (what === 'undo' || what === 'erase') syncUndoBtn();
        };
      }
      var ed = state.cut.editor;
      // 사진에 옷걸이가 이미 걸려 있으면 그 옷걸이를 살리는 쪽이 결과가 깔끔하다
      if (!opts.cutStyleManual && opts.cutStyle === 'natural' && Cutout.looksLikeHanger(res.canvas, Cutout.alphaBounds(res.canvas))) {
        opts.cutStyle = 'none';
        saveOpts();
        selectChip($('cutHangerChips'), 'none');
      }
      ed.style = opts.cutStyle;
      ed.tone = opts.cutTone;
      ed.layer = opts.cutLayer;
      ed.shadow = opts.cutShadow;
      ed.ratio = opts.cutRatio;
      ed.resize();
      await ed.setCutout(res.canvas, Cutout.alphaBounds(res.canvas), src);
      await new Promise(function (r) { setTimeout(r, 60); });
      ed.resize();
      ed.autoFit(true);
      syncCutUI();
      cover.hidden = true;
      $('cutTools').hidden = false;
      $('cutTip').hidden = usingPhotoHanger();
      syncLayerAvailability();
      $('cutHint').hidden = false;
      setCutTool('move');
      syncUndoBtn();
      var secs = ((Date.now() - started) / 1000).toFixed(1);
      if (res.warning) toast(res.warning, '', 5000);
      else toast('누끼 완료 (' + res.engine + ' · ' + secs + '초)', 'ok');
      $('cutStage').scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (err) {
      $('cutCoverTitle').textContent = '배경을 따지 못했어요';
      $('cutCoverText').textContent = err.message || '잠시 후 다시 시도해 주세요.';
      if (!$('cutRetry')) {
        var b = document.createElement('button');
        b.className = 'btn small primary';
        b.id = 'cutRetry';
        b.style.marginTop = '6px';
        b.textContent = '다시 시도';
        b.addEventListener('click', function () { b.remove(); startCut({ img: state.cut.img, url: state.cut.url }, state.cut.file); });
        cover.appendChild(b);
      }
    }
  }

  $('cutChange').addEventListener('click', function () { pickFile('cut'); });
  $('cutDrop').addEventListener('click', function () { pickFile('cut'); });
  $('cutDrop').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickFile('cut'); }
  });

  $('cutSave').addEventListener('click', async function () {
    if (!state.cut.editor) return;
    var fmt = getFormat();
    try {
      var out = await state.cut.editor.toBlob(fmt);
      saveBlob(out.blob, 'CRUSH_hanger_' + stamp() + '.' + extFor(fmt));
    } catch (e) { toast(e.message, 'error'); }
  });
  $('cutShare').addEventListener('click', async function () {
    if (!state.cut.editor) return;
    var fmt = getFormat();
    try {
      var out = await state.cut.editor.toBlob(fmt);
      shareBlob(out.blob, 'CRUSH_hanger_' + stamp() + '.' + extFor(fmt));
    } catch (e) { toast(e.message, 'error'); }
  });
  $('cutCompare').addEventListener('click', function () {
    if (!state.cut.editor || !state.cut.url) return;
    var c = state.cut.editor.exportCanvas('image/png');
    openCompare(state.cut.url, c.toDataURL('image/png'));
  });

  // 드래그 앤 드롭
  ['aiDrop', 'cutDrop'].forEach(function (id) {
    var el = $(id);
    ['dragenter', 'dragover'].forEach(function (ev) {
      el.addEventListener(ev, function (e) { e.preventDefault(); el.classList.add('is-over'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      el.addEventListener(ev, function (e) { e.preventDefault(); el.classList.remove('is-over'); });
    });
    el.addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handleFile(f, id === 'aiDrop' ? 'ai' : 'cut');
    });
  });

  /* ───────── 저장 · 공유 ───────── */
  function saveBlob(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 20000);
    toast('사진첩에 저장했어요. (다운로드 폴더 확인)', 'ok');
  }

  async function shareBlob(blob, name) {
    try {
      var file = new File([blob], name, { type: blob.type || 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'CRUSH 행거샷' });
        return;
      }
      toast('이 브라우저는 바로 공유가 안 돼서 저장으로 대신할게요.');
      saveBlob(blob, name);
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      toast('공유를 취소했어요. 저장 버튼으로 사진첩에 넣을 수 있어요.');
    }
  }

  /* ───────── 비교 모달 ───────── */
  function openCompare(beforeSrc, afterSrc) {
    $('compareBefore').src = beforeSrc;
    $('compareAfter').src = afterSrc;
    $('compareRange').value = 50;
    applyCompare(50);
    $('compareModal').hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function applyCompare(v) {
    $('compareAfter').style.clipPath = 'inset(0 0 0 ' + v + '%)';
    $('cmpLine').style.left = v + '%';
  }
  $('compareRange').addEventListener('input', function () { applyCompare(Number(this.value)); });
  $('compareClose').addEventListener('click', closeCompare);
  $('compareModal').addEventListener('click', function (e) { if (e.target === this) closeCompare(); });
  function closeCompare() {
    $('compareModal').hidden = true;
    document.body.style.overflow = '';
  }

  /* ───────── 설정 ───────── */
  function openSettings() {
    var key = Gemini.getKey();
    $('geminiKeyInput').value = key;
    $('geminiKeyState').textContent = key ? '저장됨 · ' + maskKey(key) : '아직 저장된 키가 없어요.';
    $('geminiKeyState').className = 'key-state' + (key ? ' ok' : '');
    $('geminiKeyDelete').hidden = !key;
    $('geminiModelSelect').value = Gemini.getModel();
    $('cutoutEngineSelect').value = getEngine();
    $('saveFormatSelect').value = getFormat();
    var rk = getRemoveBgKey();
    $('removebgKeyInput').value = rk;
    $('removebgKeyState').textContent = rk ? '저장됨 · ' + maskKey(rk) : 'remove.bg 키 없이도 사용할 수 있어요.';
    $('removebgKeyState').className = 'key-state' + (rk ? ' ok' : '');
    $('removebgKeyDelete').hidden = !rk;
    $('settingsModal').hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function closeSettings() {
    $('settingsModal').hidden = true;
    document.body.style.overflow = '';
  }
  function maskKey(k) {
    if (k.length <= 8) return k.slice(0, 2) + '··';
    return k.slice(0, 4) + '····' + k.slice(-4);
  }
  $('settingsBtn').addEventListener('click', openSettings);
  $('settingsClose').addEventListener('click', closeSettings);
  $('settingsModal').addEventListener('click', function (e) { if (e.target === this) closeSettings(); });

  $('geminiKeySave').addEventListener('click', function () {
    var v = $('geminiKeyInput').value.trim();
    if (!v) { toast('키를 입력해 주세요.', 'error'); return; }
    Gemini.setKey(v);
    $('geminiKeyState').textContent = '저장됨 · ' + maskKey(v);
    $('geminiKeyState').className = 'key-state ok';
    $('geminiKeyDelete').hidden = false;
    toast('제미나이 키를 저장했어요.', 'ok');
  });
  $('geminiKeyDelete').addEventListener('click', function () {
    Gemini.setKey('');
    $('geminiKeyInput').value = '';
    $('geminiKeyState').textContent = '아직 저장된 키가 없어요.';
    $('geminiKeyState').className = 'key-state';
    $('geminiKeyDelete').hidden = true;
    toast('키를 삭제했어요.');
  });
  $('geminiModelSelect').addEventListener('change', function () { Gemini.setModel(this.value); });
  $('cutoutEngineSelect').addEventListener('change', function () { setEngine(this.value); });
  $('saveFormatSelect').addEventListener('change', function () {
    setFormat(this.value);
    toast(this.value === 'image/jpeg' ? 'JPG로 저장합니다.' : 'PNG로 저장합니다.', 'ok');
  });
  $('removebgKeySave').addEventListener('click', function () {
    var v = $('removebgKeyInput').value.trim();
    setRemoveBgKey(v);
    $('removebgKeyState').textContent = v ? '저장됨 · ' + maskKey(v) : 'remove.bg 키 없이도 사용할 수 있어요.';
    $('removebgKeyState').className = 'key-state' + (v ? ' ok' : '');
    $('removebgKeyDelete').hidden = !v;
    toast(v ? 'remove.bg 키를 저장했어요.' : '저장할 키가 없어요.', v ? 'ok' : 'error');
  });
  $('removebgKeyDelete').addEventListener('click', function () {
    setRemoveBgKey('');
    $('removebgKeyInput').value = '';
    $('removebgKeyState').textContent = 'remove.bg 키 없이도 사용할 수 있어요.';
    $('removebgKeyState').className = 'key-state';
    $('removebgKeyDelete').hidden = true;
  });
  $('clearCacheBtn').addEventListener('click', async function () {
    try {
      if ('caches' in window) {
        var keys = await caches.keys();
        await Promise.all(keys.map(function (k) { return caches.delete(k); }));
      }
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
        var regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map(function (r) { return r.unregister(); }));
      }
    } catch (e) {}
    location.reload();
  });

  function showKey(id) {
    var input = $(id);
    var btn = id === 'geminiKeyInput' ? $('geminiKeyToggle') : $('removebgKeyToggle');
    var showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    btn.textContent = showing ? '보기' : '가리기';
  }
  $('geminiKeyToggle').addEventListener('click', function () { showKey('geminiKeyInput'); });
  $('removebgKeyToggle').addEventListener('click', function () { showKey('removebgKeyInput'); });

  /* ───────── PWA ───────── */
  var deferredPrompt = null;
  var standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (standalone) $('installBtn').hidden = true;

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
    if (!standalone) $('installBtn').hidden = false;
  });
  $('installBtn').addEventListener('click', async function () {
    if (!deferredPrompt) {
      toast('브라우저 메뉴에서 "앱 설치" 또는 "홈 화면에 추가"를 눌러 주세요.', '', 4200);
      return;
    }
    deferredPrompt.prompt();
    var r = await deferredPrompt.userChoice;
    deferredPrompt = null;
    if (r && r.outcome === 'accepted') toast('홈 화면에 추가했어요!', 'ok');
    $('installBtn').hidden = true;
  });
  window.addEventListener('appinstalled', function () { $('installBtn').hidden = true; });

  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function (e) { console.warn('SW 등록 실패', e); });
    });
  }

  /* ───────── 시작 ───────── */
  document.querySelectorAll('.tab').forEach(function (b) {
    b.addEventListener('click', function () { setTab(b.dataset.tab); });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (!$('compareModal').hidden) closeCompare();
      if (!$('settingsModal').hidden) closeSettings();
    }
  });

  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (state.cut.editor) {
        state.cut.editor.resize();
        state.cut.editor.render();
      }
    }, 120);
  });

  function syncBarHeight() {
    var bar = document.querySelector('.app-bar');
    if (bar) document.documentElement.style.setProperty('--bar-h', bar.offsetHeight + 'px');
  }
  syncBarHeight();
  window.addEventListener('resize', syncBarHeight);

  // 매니페스트 바로가기(?tab=cut)로 바로 열기
  try {
    var q = new URLSearchParams(location.search);
    if (q.get('tab') === 'cut') setTab('cut');
  } catch (e) {}

  initAiChips();
  initCutChips();
  $('cutShadow').checked = opts.cutShadow !== false;
  setCutLayer(opts.cutLayer);
  window.__CRUSH_HANGER__ = state; // 검증용
  void state.tab;
})();
