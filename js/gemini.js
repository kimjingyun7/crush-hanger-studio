/* CRUSH 행거 스튜디오 — 제미나이 이미지 변환 */
(function () {
  'use strict';

  var API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
  var KEY_STORAGE = 'crush_hanger_gemini_key';
  var MODEL_STORAGE = 'crush_hanger_gemini_model';

  // 2026년 11월 기준 제미나이 이미지 모델 (앞에서부터 시도)
  var AUTO_MODELS = [
    'gemini-3.1-flash-image',
    'gemini-nano-banana-2.1',
    'gemini-3-pro-image',
    'gemini-3.1-flash-lite-image',
    'gemini-2.5-flash-image'
  ];

  var TONES = {
    white: { name: '퓨어 화이트', hex: '#FFFFFF', en: 'pure white (#FFFFFF)' },
    gray: { name: '스튜디오 그레이', hex: '#F4F4F2', en: 'soft studio grey (#F4F4F2)' },
    cream: { name: '웜 크림', hex: '#FAF7F2', en: 'warm cream (#FAF7F2)' }
  };
  var HANGERS = {
    natural: { name: '내추럴 원목', en: 'natural light oak wooden shirt hanger' },
    walnut: { name: '다크 월넛', en: 'dark walnut wooden shirt hanger' }
  };

  function getKey() {
    try { return (localStorage.getItem(KEY_STORAGE) || '').trim(); } catch (e) { return ''; }
  }
  function setKey(v) {
    try {
      if (v) localStorage.setItem(KEY_STORAGE, v.trim());
      else localStorage.removeItem(KEY_STORAGE);
    } catch (e) {}
  }
  function getModel() {
    try { return localStorage.getItem(MODEL_STORAGE) || 'auto'; } catch (e) { return 'auto'; }
  }
  function setModel(v) {
    try { localStorage.setItem(MODEL_STORAGE, v || 'auto'); } catch (e) {}
  }

  function modelList() {
    var m = getModel();
    if (m && m !== 'auto') return [m].concat(AUTO_MODELS.filter(function (x) { return x !== m; }));
    return AUTO_MODELS.slice();
  }

  function buildPrompt(tone, hanger, ratio) {
    var t = TONES[tone] || TONES.white;
    var h = HANGERS[hanger] || HANGERS.natural;
    var ratioText = ratio === '1:1' ? 'square 1:1' : 'vertical 4:5';
    return [
      'You are a professional fashion e-commerce retoucher for a Korean women\'s clothing wholesale shop.',
      'Re-shoot the garment in the uploaded photo as a clean studio "hanger shot" that a buyer can use in a line sheet.',
      '',
      'LAYOUT',
      '- The garment hangs straight down from one ' + h.en + ', seen from the exact front, centered, fully inside the frame with generous margins.',
      '- The hanger\'s metal hook is visible above the neckline; the hanger shoulders are hidden behind the garment.',
      '- Background: flat seamless ' + t.en + ' studio backdrop, no gradient banding, no props, no floor line.',
      '- Lighting: soft, even, from the upper left; a faint soft contact shadow behind the garment; no blown highlights.',
      '',
      'KEEP EXACTLY',
      '- Same garment: identical color, fabric texture, knit or quilting pattern, print alignment, buttons, zippers, pockets, trims, labels and proportions.',
      '- Same sleeve length, hem shape and silhouette. Do not redesign, restyle, recolor, slim or lengthen anything.',
      '- Only the presentation changes: background, hanger and framing.',
      '',
      'REMOVE',
      '- People, hands, mannequins, other garments, racks, furniture, price tags with text, background clutter.',
      '- No added text, watermark, border, logo or graphic overlay.',
      '',
      'OUTPUT',
      '- One ' + ratioText + ' product photo, the garment filling about 70% of the frame width.'
    ].join('\n');
  }

  function downscale(img, maxSide) {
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

  function canvasToBase64(canvas) {
    var url = canvas.toDataURL('image/jpeg', 0.92);
    return url.slice(url.indexOf(',') + 1);
  }

  function base64ToBlob(b64, mime) {
    var bin = atob(b64);
    var len = bin.length;
    var arr = new Uint8Array(len);
    for (var i = 0; i < len; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  function authError(status, detail) {
    if (status === 401 || status === 403) return true;
    var d = String(detail || '').toUpperCase();
    return d.indexOf('API_KEY_INVALID') >= 0 || d.indexOf('API KEY NOT VALID') >= 0 || d.indexOf('API KEY EXPIRED') >= 0 || d.indexOf('PERMISSION_DENIED') >= 0;
  }
  function modelUnavailable(status, detail) {
    if (status === 404) return true;
    var d = String(detail || '').toLowerCase();
    return d.indexOf('not found') >= 0 || d.indexOf('is not supported') >= 0 || d.indexOf('does not exist') >= 0;
  }
  function transient(status, detail) {
    if (status === 503 || status === 429 || status === 500) return true;
    var d = String(detail || '').toLowerCase();
    return d.indexOf('overloaded') >= 0 || d.indexOf('high demand') >= 0 || d.indexOf('unavailable') >= 0;
  }

  async function callModel(model, body, key, signal) {
    var url = API_BASE + '/' + model + ':generateContent';
    var res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
      signal: signal
    });
    if (res.ok) return await res.json();
    var err = {};
    try { err = await res.json(); } catch (e) {}
    var detail = (err && err.error && err.error.message) || ('요청 실패 (' + res.status + ')');
    var e = new Error(detail);
    e.status = res.status;
    e.detail = detail;
    throw e;
  }

  function extractImage(json) {
    var cand = json && json.candidates && json.candidates[0];
    if (!cand) {
      var blocked = json && json.promptFeedback && json.promptFeedback.blockReason;
      throw new Error(blocked ? '사진이 안전 필터에 걸렸어요. 다른 사진으로 시도해 주세요.' : '결과 이미지를 받지 못했어요.');
    }
    var parts = (cand.content && cand.content.parts) || [];
    var text = '';
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (p.inlineData && p.inlineData.mimeType && p.inlineData.mimeType.indexOf('image/') === 0) {
        return { b64: p.inlineData.data, mime: p.inlineData.mimeType, text: text };
      }
      if (p.inline_data && p.inline_data.mime_type && p.inline_data.mime_type.indexOf('image/') === 0) {
        return { b64: p.inline_data.data, mime: p.inline_data.mime_type, text: text };
      }
      if (p.text) text += p.text;
    }
    if (cand.finishReason === 'IMAGE_SAFETY' || cand.finishReason === 'SAFETY') {
      throw new Error('사진이 안전 필터에 걸려 이미지를 만들지 못했어요. 다른 사진으로 시도해 주세요.');
    }
    throw new Error(text ? ('이미지 대신 이런 답이 왔어요: ' + text.slice(0, 120)) : '결과 이미지를 받지 못했어요. 다시 시도해 주세요.');
  }

  window.Gemini = {
    TONES: TONES,
    HANGERS: HANGERS,
    getKey: getKey,
    setKey: setKey,
    getModel: getModel,
    setModel: setModel,

    /* opts: {img, tone, hanger, ratio, onStatus} */
    async generate(opts) {
      var key = getKey();
      if (!key) {
        var e0 = new Error('제미나이 API 키가 필요해요. 오른쪽 위 설정에서 저장해 주세요.');
        e0.code = 'NO_KEY';
        throw e0;
      }
      var onStatus = opts.onStatus || function () {};
      var small = downscale(opts.img, 1536);
      var mime = opts.img.src && opts.img.src.indexOf('data:image/png') === 0 ? 'image/png' : 'image/jpeg';
      var body = {
        contents: [{
          role: 'user',
          parts: [
            { inlineData: { mimeType: 'image/jpeg', data: canvasToBase64(small) } },
            { text: buildPrompt(opts.tone, opts.hanger, opts.ratio) }
          ]
        }],
        generationConfig: {
          responseModalities: ['IMAGE'],
          imageConfig: {
            aspectRatio: opts.ratio === '1:1' ? '1:1' : '4:5',
            imageSize: '2K'
          }
        }
      };

      // 모델·API 버전에 따라 imageConfig 지원 범위가 달라 단계적으로 옵션을 줄여 재시도한다
      function variants(base) {
        var full = JSON.parse(JSON.stringify(base));
        var noSize = JSON.parse(JSON.stringify(base));
        delete noSize.generationConfig.imageConfig.imageSize;
        var noIcon = JSON.parse(JSON.stringify(base));
        delete noIcon.generationConfig.imageConfig;
        var minimal = {
          contents: JSON.parse(JSON.stringify(base.contents)),
          generationConfig: { responseModalities: ['IMAGE'] }
        };
        var bare = { contents: JSON.parse(JSON.stringify(base.contents)) };
        return [full, noSize, noIcon, minimal, bare];
      }

      var models = modelList();
      var lastErr = null;
      for (var mi = 0; mi < models.length; mi++) {
        var model = models[mi];
        if (mi > 0) onStatus('다른 모델(' + model + ')로 다시 시도하고 있어요…');
        var tries = variants(body);
        var attemptBody = tries[0];
        for (var attempt = 0; attempt < tries.length; attempt++) {
          attemptBody = tries[attempt];
          var controller = new AbortController();
          var timer = setTimeout(function () { controller.abort(); }, 120000);
          try {
            onStatus(model === models[0] ? '제미나이에 사진을 보내고 있어요…' : model + '로 변환 중…');
            var json = await callModel(model, attemptBody, key, controller.signal);
            clearTimeout(timer);
            var out = extractImage(json);
            var blob = base64ToBlob(out.b64, out.mime);
            return { blob: blob, url: URL.createObjectURL(blob), model: model, text: out.text };
          } catch (err) {
            clearTimeout(timer);
            if (err.name === 'AbortError') {
              lastErr = new Error('제미나이 응답이 너무 오래 걸려서 멈췄어요. 다시 시도해 주세요.');
              break;
            }
            var st = err.status;
            var detail = err.detail || err.message || '';
            // 이미지 설정 미지원 → 같은 모델에서 옵션을 줄여 재시도
            if (st === 400 && /imageConfig|imageSize|aspectRatio|responseModalities|Unknown name|Invalid JSON payload|not supported/i.test(detail)) {
              continue;
            }
            if (authError(st, detail)) {
              var e1 = new Error('API 키가 올바르지 않거나 권한이 없어요. 설정에서 키를 다시 확인해 주세요.');
              e1.code = 'AUTH';
              throw e1;
            }
            if (modelUnavailable(st, detail)) { lastErr = err; break; }
            if (transient(st, detail)) {
              lastErr = err;
              if (attempt < 1) { await new Promise(function (r) { setTimeout(r, 2000); }); continue; }
              break;
            }
            // 그 밖의 요청 오류
            var e2 = new Error(mapMessage(st, detail));
            e2.code = 'API';
            throw e2;
          }
        }
      }

      var st2 = lastErr && lastErr.status;
      var d2 = lastErr && (lastErr.detail || lastErr.message);
      var e3 = new Error(mapMessage(st2, d2) || '변환에 실패했어요. 잠시 후 다시 시도해 주세요.');
      e3.code = 'API';
      throw e3;
    }
  };

  function mapMessage(status, detail) {
    var d = String(detail || '');
    if (status === 429) return '이미지 생성은 Google AI 스튜디오에서 유료 결제(Tier 1)를 연결한 프로젝트의 API 키가 필요해요. 무료 등급은 이미지 모델 한도가 0이라 첫 요청부터 429가 납니다.';
    if (status === 503 || status === 500) return '제미나이 서버가 잠시 혼잡해요. 1~2분 뒤 다시 시도해 주세요.';
    if (status === 400 && /safety|blocked/i.test(d)) return '사진이 안전 필터에 걸렸어요. 다른 사진으로 시도해 주세요.';
    if (status === 400) return '요청을 처리하지 못했어요. 사진을 바꿔 다시 시도해 주세요. (' + d.slice(0, 100) + ')';
    if (status === 404) return '지금 사용할 수 있는 이미지 모델이 없어요. 설정에서 모델을 바꿔 보세요.';
    if (status === 403) return '이 키로는 이미지 생성 권한이 없어요. 유료 결제(Tier 1) 프로젝트의 키인지 확인해 주세요.';
    return d ? d.slice(0, 160) : '';
  }
})();
