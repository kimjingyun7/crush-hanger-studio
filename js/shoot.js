/* CRUSH 행거 스튜디오 — AI 착샷 · 상세컷 스튜디오
   - 4종 스타일(원목 행거샷 / 스튜디오 코디컷 / 카페 야외컷 / 디테일 클로즈업) + 4종 세트 일괄 생성
   - 고정 모델 얼굴: 이 기기 브라우저(localStorage)에만 저장. 저장소·서버로 절대 올리지 않는다.
   - 이미지 생성은 제미나이 이미지 모델 사용. 무료 등급은 limit:0 (429) 이므로 Tier 1 안내를 구분한다. */
(function () {
  'use strict';

  var API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
  var KEY_STORAGE = 'crush_hanger_gemini_key';
  var MODEL_STORAGE = 'crush_hanger_gemini_model';
  var FACE_STORAGE = 'crush_hanger_fixed_model_face';
  var OPTS_STORAGE = 'crush_hanger_opts';

  var AUTO_MODELS = [
    'gemini-3.1-flash-image',
    'gemini-nano-banana-2.1',
    'gemini-3-pro-image',
    'gemini-3.1-flash-lite-image',
    'gemini-2.5-flash-image'
  ];

  var STYLES = [
    {
      k: 'hanger', emoji: '🪵', label: '원목 행거샷', short: '행거',
      desc: '오프화이트 벽 + 원목 옷걸이 단독 컷', usesModel: false, ratio: '4:5'
    },
    {
      k: 'studio', emoji: '🏷️', label: '스튜디오 코디컷', short: '스튜디오',
      desc: '밝은 자연광 스튜디오 데일리 착샷', usesModel: true, ratio: '3:4'
    },
    {
      k: 'cafe', emoji: '☕', label: '카페 야외컷', short: '카페',
      desc: '서울 카페 테라스 자연광 착용 컷', usesModel: true, ratio: '3:4'
    },
    {
      k: 'detail', emoji: '🔍', label: '디테일 클로즈업', short: '디테일',
      desc: '목~허벅지 반신, 원단·지퍼 강조', usesModel: false, ratio: '3:4'
    },
    {
      k: 'fabric', emoji: '🧵', label: '원단·디테일 4컷', short: '원단',
      desc: '원단 질감·스티치·단추·마감 2×2', usesModel: false, ratio: '1:1'
    }
  ];
  var BATCH_ORDER = ['hanger', 'studio', 'cafe', 'detail'];

  var COLORS = {
    black: 'black (#111111)',
    ivory: 'ivory off-white (#F2EBDD)',
    beige: 'light beige (#D8C3A5)',
    sky: 'sky blue (#A9C8E8)',
    gray: 'medium grey (#9A9A9A)',
    charcoal: 'charcoal grey (#3D3D3D)',
    brown: 'chocolate brown (#6B4A33)',
    burgundy: 'burgundy (#6D2436)'
  };

  var BACKDROPS = {
    white: 'a clean seamless pure-white cyclorama studio backdrop with soft even light and no props',
    cafe: 'a warm sunlit cafe terrace in the afternoon with softly blurred plants, windows and street behind',
    street: 'a clean modern Seoul street with softly blurred storefronts and natural daylight',
    wood: 'a minimal showroom with light oak wood wall panels, warm grey floor and soft window light'
  };

  var TONES = {
    white: 'pure white (#FFFFFF)',
    gray: 'soft studio grey (#F4F4F2)',
    cream: 'warm cream (#FAF7F2)'
  };
  var HANGERS = {
    natural: 'natural light oak wooden shirt hanger',
    walnut: 'dark walnut wooden shirt hanger'
  };

  /* ───────── 저장소 ───────── */
  function readLS(k, d) {
    try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; }
  }
  function writeLS(k, v) {
    try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {}
  }
  function getKey() { return String(readLS(KEY_STORAGE, '') || '').trim(); }
  function getModel() { return readLS(MODEL_STORAGE, 'auto') || 'auto'; }
  function getOpts() {
    try { return JSON.parse(readLS(OPTS_STORAGE, '{}')) || {}; } catch (e) { return {}; }
  }
  function getFormat() { return readLS('crush_hanger_format', 'image/png'); }

  function modelList() {
    var m = getModel();
    if (m && m !== 'auto') return [m].concat(AUTO_MODELS.filter(function (x) { return x !== m; }));
    return AUTO_MODELS.slice();
  }

  /* ───────── 고정 모델 얼굴 ───────── */
  function getFace() { return readLS(FACE_STORAGE, '') || ''; }
  function setFace(dataUrl) { writeLS(FACE_STORAGE, dataUrl || ''); }

  function fileToFaceDataUrl(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !file.type || file.type.indexOf('image/') !== 0) {
        reject(new Error('사진 파일만 등록할 수 있어요.'));
        return;
      }
      var reader = new FileReader();
      reader.onload = function (e) {
        var im = new Image();
        im.onload = function () {
          var W = 500;
          var sc = Math.min(1, W / (im.naturalWidth || im.width));
          var c = document.createElement('canvas');
          c.width = Math.max(1, Math.round((im.naturalWidth || im.width) * sc));
          c.height = Math.max(1, Math.round((im.naturalHeight || im.height) * sc));
          var ctx = c.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(im, 0, 0, c.width, c.height);
          resolve(c.toDataURL('image/jpeg', 0.86));
        };
        im.onerror = function () { reject(new Error('얼굴 사진을 열지 못했어요. 다른 사진으로 시도해 주세요.')); };
        im.src = e.target.result;
      };
      reader.onerror = function () { reject(new Error('사진을 읽지 못했어요.')); };
      reader.readAsDataURL(file);
    });
  }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var im = new Image();
      im.onload = function () { resolve(im); };
      im.onerror = function () { reject(new Error('이미지를 열지 못했어요.')); };
      im.src = src;
    });
  }

  /* ───────── 캔버스 유틸 ───────── */
  function downscaleCanvas(img, maxSide) {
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

  // 왼쪽: 고정 모델 얼굴 / 오른쪽: 상품 사진 — 2분할 레퍼런스
  function composeFaceGarment(faceImg, garmentImg) {
    var H = 1200;
    var FACE_W = 460;
    var gw = garmentImg.naturalWidth || garmentImg.width;
    var gh = garmentImg.naturalHeight || garmentImg.height;
    var gScale = Math.min(H / gh, 1100 / gw);
    var gW = Math.max(1, Math.round(gw * gScale));
    var gH = Math.max(1, Math.round(gh * gScale));

    var c = document.createElement('canvas');
    c.width = FACE_W + gW;
    c.height = H;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);

    // 얼굴은 잘리지 않게 '담기(contain)' 방식으로 크게
    var fw = faceImg.naturalWidth || faceImg.width;
    var fh = faceImg.naturalHeight || faceImg.height;
    var fs = Math.min((FACE_W - 40) / fw, 760 / fh);
    var dw = Math.round(fw * fs);
    var dh = Math.round(fh * fs);
    var dx = Math.round((FACE_W - dw) / 2);
    var dy = Math.round(Math.max(20, (H - dh) / 2 - 60));
    ctx.drawImage(faceImg, dx, dy, dw, dh);

    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(garmentImg, FACE_W, 0, gW, gH);
    return c;
  }

  function canvasBase64(canvas) {
    var url = canvas.toDataURL('image/jpeg', 0.92);
    return url.slice(url.indexOf(',') + 1);
  }

  function b64ToBlob(b64, mime) {
    var bin = atob(b64);
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime || 'image/png' });
  }

  /* ───────── 프롬프트 ───────── */
  var KEEP = [
    'KEEP THE GARMENT EXACTLY',
    '- Identical color and shade, fabric texture and sheen, knit / quilting / print pattern and its alignment.',
    '- Every button, zipper and pull, drawstring and cord stopper, ribbon tie, pocket, seam, trim, label and proportion.',
    '- Same sleeve length, hem shape and silhouette. Do not redesign, restyle, recolor, shorten, lengthen, slim or widen anything.',
    '- Only the setting, pose and framing may change.'
  ].join('\n');

  // 색상 변경을 요청했을 때는 '색은 그대로' 규칙 대신 디자인·재질 유지 규칙을 쓴다
  function keepBlock(colorEn) {
    if (!colorEn) return KEEP;
    return [
      'KEEP THE GARMENT DESIGN, SILHOUETTE AND MATERIAL EXACTLY',
      '- Same fabric texture and sheen, same knit / quilting / print pattern and its alignment (recolor the pattern with the new colour, do not delete it).',
      '- Every button, zipper and pull, drawstring and cord stopper, ribbon tie, pocket, seam, trim, label and proportion stays identical.',
      '- Same sleeve length, hem shape and silhouette. Do not redesign, restyle, shorten, lengthen, slim or widen anything.',
      '- Only the colour, setting, pose and framing may change.'
    ].join('\n');
  }

  function colorName(opts) {
    var o = opts || {};
    if (!o.color || o.color === 'auto') return '';
    if (o.color === 'custom') return String(o.colorCustom || '').trim();
    return COLORS[o.color] || '';
  }

  function backdropDesc(opts) {
    var o = opts || {};
    if (!o.bg || o.bg === 'auto') return '';
    return BACKDROPS[o.bg] || '';
  }

  function noteBlock(opts) {
    var o = opts || {};
    var n = String(o.note || '').trim();
    if (!n) return '';
    return ['', 'SHOP OWNER NOTE — apply this while still following every rule above', '- ' + n].join('\n');
  }

  var CLEAN = [
    'OUTPUT RULES',
    '- One single photograph. No collage, no split image, no side-by-side panels, no border, no grid.',
    '- No text, no watermark, no logo overlay, no price tag with readable text.',
    '- Realistic Korean online-boutique e-commerce photography, natural skin texture, sharp focus.'
  ].join('\n');

  var POSE = 'upright relaxed posture, straight neck alignment, shoulders relaxed back, chin slightly tucked, no forward head posture, natural candid fashion model stance, gentle relaxed smile';

  function faceIntro(hasFace) {
    if (hasFace) {
      return [
        'REFERENCE IMAGE — two panels',
        'The attached image contains two separate references. The LEFT panel is the face of the model to use. The RIGHT panel is the garment to wear.',
        'Use the exact facial identity from the left panel: same face shape, eyes, eyebrows, nose, lips, jawline, skin tone and hairstyle. Give her a natural, gentle, softly smiling expression looking toward the camera.',
        'Do NOT copy the reference layout: the finished image must be one seamless photograph of one single person, with no panels, no visible seams and no second person.'
      ].join('\n');
    }
    return [
      'MODEL',
      'Use a natural-looking Korean woman in her late twenties to early thirties as the model, with a natural, gentle, softly smiling expression looking toward the camera, neat natural dark hair.'
    ].join('\n');
  }

  function buildPrompt(style, opts) {
    var o = opts || {};
    var hasFace = !!o.hasFace;
    var color = colorName(o);
    var bg = backdropDesc(o);
    var lines = ['You are a Korean women\'s fashion e-commerce photographer and retoucher.'];
    var worn = style !== 'hanger' && style !== 'fabric';

    if (color) {
      lines.push(
        '',
        'COLOURWAY CHANGE — the shop owner sells this same design in another colour.',
        '- Reproduce the garment in ' + color + ', applied evenly to every visible part: body, sleeves, ribbing, collar, hood, lining, drawstrings and stitching thread where they match the body.',
        '- The colour must look like real dyed fabric under the scene\'s light — not a flat paint fill, and never a colour cast over the background or the model.'
      );
    }

    if (style === 'fabric') {
      lines.push(
        '',
        'TASK',
        'Create ONE square image that is a clean 2x2 grid of four macro close-up photographs of the exact garment in the uploaded photo — a fabric-and-detail sheet for a product page.',
        '- Panel 1 (top-left): extreme close-up of the fabric weave / knit / quilting texture, raking side light showing the surface and thickness.',
        '- Panel 2 (top-right): stitching and seam finishing, tidy topstitch lines and edge quality, taken at an angle.',
        '- Panel 3 (bottom-left): the garment\'s hardware or focal detail — button, zipper and pull, drawstring and cord stopper, ribbon or buckle — sharp macro.',
        '- Panel 4 (bottom-right): hem / cuff / neckline finishing and any woven label, soft daylight.',
        '- All four panels show the same garment and the same colour, on a consistent warm off-white surface (#FAF8F4) with matched lighting.',
        '- Thin clean white gutters (about 8px) between the four panels, equal panel sizes, no outer border.',
        '',
        'REMOVE',
        '- People, hands, mannequins and other garments. No numbers, no captions, no watermark.',
        '',
        keepBlock(color),
        '',
        'OUTPUT',
        '- One square 1:1 image with the 2x2 grid filling the frame.',
        '- Real photographs, not illustrations. Sharp macro focus, accurate colour, no text.',
        noteBlock(o)
      );
      return lines.join('\n');
    }

    if (worn) {
      lines.push('Create ONE single unified ' + (style === 'detail' ? '3:4' : '3:4') + ' vertical photograph. It is NOT a collage, NOT a split image and NOT a side-by-side layout.');
      lines.push('');
      lines.push(faceIntro(hasFace));
    }

    if (style === 'hanger') {
      var tone = TONES[o.tone] || TONES.white;
      var hanger = HANGERS[o.hanger] || HANGERS.natural;
      lines.push(
        '',
        'TASK',
        'Re-shoot the garment in the uploaded photo as a clean studio "hanger shot" a buyer can use in a line sheet.',
        '- The garment hangs straight down from one ' + hanger + ', seen from the exact front, centered, fully inside the frame with generous margins.',
        '- The hanger\'s metal hook is visible above the neckline; the hanger shoulders are hidden behind the garment.',
        bg
          ? '- Background: ' + bg + ', kept softly out of focus so the garment stays the hero.'
          : '- Background: flat seamless ' + tone + ' studio backdrop, no gradient banding, no props, no floor line.',
        '- Lighting: soft and even from the upper left, with a faint soft contact shadow behind the garment and no blown highlights.',
        '',
        'REMOVE',
        '- People, hands, mannequins, other garments, racks, furniture, background clutter.',
        '',
        keepBlock(color),
        '',
        'OUTPUT',
        '- One ' + (o.ratio === '1:1' ? 'square 1:1' : 'vertical 4:5') + ' product photo, the garment filling about 70% of the frame width.',
        CLEAN,
        noteBlock(o)
      );
      return lines.join('\n');
    }

    if (style === 'detail') {
      lines.push(
        '',
        'TASK',
        'A close-up worn detail shot of the exact garment in the photo, framed from the neck down to mid-thigh. The face is mostly or fully out of the frame — do not invent a face close-up.',
        '- The garment is worn by a woman with a natural figure, showing how it really drapes.',
        '- Emphasize fabric texture and the distinctive details: quilting lines, knit structure, zipper, buttons, drawstrings and cord stoppers, ribbon ties, pockets, stitching and finish.',
        '- Soft bright studio light from the side, ' + (bg || 'warm off-white background') + ', shallow depth of field.',
        '- POSTURE: ' + POSE + '. Shoulders relaxed, body upright, no leaning.',
        '',
        'REMOVE',
        '- Other garments, racks, cluttered store background, price tags with readable text.',
        '',
        keepBlock(color),
        '',
        CLEAN,
        noteBlock(o)
      );
      return lines.join('\n');
    }

    var scene = bg || (style === 'cafe'
      ? 'a sunlit Seoul cafe terrace in the afternoon, warm natural daylight, softly blurred cafe facade, plants and street behind her, editorial lifestyle mood'
      : 'a bright minimalist Seoul daylight studio, seamless warm off-white wall, soft diffused window light from the side, subtle floor shadow, shallow depth of field');

    lines.push(
      '',
      'TASK',
      'A full shopping-mall lookbook photo of the model wearing the exact garment in the photo as the main piece.',
      '- Style it the way a Korean online boutique would: the garment over simple neutral basics, with light-wash wide denim or neutral slacks and clean shoes so the garment stays the focus. If the garment is a full outfit, keep its own look.',
      '- SCENE: ' + scene + '.',
      '- FRAMING: three-quarter or knee-up, centered, the garment fully visible and in focus.',
      '- POSE & POSTURE: standing naturally, ' + POSE + '. Arms relaxed at the sides or lightly clasped, no stiff or exaggerated posing, no hand covering the garment.',
      '',
      'REMOVE',
      '- Other people, other garments, hangers, racks, cluttered backgrounds, readable brand text.',
      '',
      keepBlock(color),
      '',
      CLEAN,
      noteBlock(o)
    );
    return lines.join('\n');
  }

  /* ───────── API ───────── */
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

  function tierMessage(detail) {
    var d = String(detail || '');
    var extra = /limit:\s*0/i.test(d) ? ' (무료 등급은 이미지 모델 한도가 0으로 잡혀 있어요)' : '';
    return '이미지 생성은 Google AI 스튜디오에서 유료 결제(Tier 1)를 연결한 프로젝트의 API 키가 필요해요' + extra +
      '. 무료 키로는 이미지 모델을 쓸 수 없고, 결제를 연결한 프로젝트에서 새 키를 발급해 설정에 넣어 주세요.';
  }

  function mapMessage(status, detail) {
    var d = String(detail || '');
    if (status === 429) return tierMessage(d);
    if (status === 503 || status === 500) return '제미나이 서버가 잠시 혼잡해요. 1~2분 뒤 다시 시도해 주세요.';
    if (status === 400 && /safety|blocked/i.test(d)) return '사진이 안전 필터에 걸렸어요. 다른 사진으로 시도해 주세요.';
    if (status === 400) return '요청을 처리하지 못했어요. 사진을 바꿔 다시 시도해 주세요. (' + d.slice(0, 100) + ')';
    if (status === 404) return '지금 사용할 수 있는 이미지 모델이 없어요. 설정에서 모델을 바꿔 보세요.';
    if (status === 403) return '이 키로는 이미지 생성 권한이 없어요. 유료 결제(Tier 1) 프로젝트의 키인지 확인해 주세요.';
    return d ? d.slice(0, 160) : '이미지를 만들지 못했어요.';
  }

  async function callModel(model, body, key) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 120000);
    try {
      var res = await fetch(API_BASE + '/' + model + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body),
        signal: controller.signal
      });
      if (res.ok) return await res.json();
      var err = {};
      try { err = await res.json(); } catch (e) {}
      var detail = (err && err.error && err.error.message) || ('요청 실패 (' + res.status + ')');
      var e = new Error(detail);
      e.status = res.status;
      e.detail = detail;
      throw e;
    } finally {
      clearTimeout(timer);
    }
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
      var inl = p.inlineData || p.inline_data;
      var mime = inl && (inl.mimeType || inl.mime_type);
      var data = inl && inl.data;
      if (mime && mime.indexOf('image/') === 0 && data) return { b64: data, mime: mime, text: text };
      if (p.text) text += p.text;
    }
    if (cand.finishReason === 'IMAGE_SAFETY' || cand.finishReason === 'SAFETY') {
      throw new Error('사진이 안전 필터에 걸려 이미지를 만들지 못했어요. 다른 사진으로 시도해 주세요.');
    }
    throw new Error(text ? ('이미지 대신 이런 답이 왔어요: ' + text.slice(0, 120)) : '결과 이미지를 받지 못했어요.');
  }

  /* opts: {style, garmentImg, faceImg, tone, hanger, ratio, onStatus} */
  async function generateOne(opts) {
    var key = getKey();
    if (!key) {
      var e0 = new Error('제미나이 API 키가 필요해요. 설정에서 저장해 주세요.');
      e0.code = 'NO_KEY';
      throw e0;
    }
    var st = STYLES.filter(function (s) { return s.k === opts.style; })[0];
    if (!st) throw new Error('알 수 없는 스타일이에요.');
    var onStatus = opts.onStatus || function () {};

    var useFace = !!opts.faceImg && st.usesModel;
    var refCanvas = useFace ? composeFaceGarment(opts.faceImg, opts.garmentImg) : downscaleCanvas(opts.garmentImg, 1536);

    var ratio = st.k === 'hanger' ? (opts.ratio === '1:1' ? '1:1' : '4:5') : (st.k === 'fabric' ? '1:1' : '3:4');
    var body = {
      contents: [{
        role: 'user',
        parts: [
          { inlineData: { mimeType: 'image/jpeg', data: canvasBase64(refCanvas) } },
          { text: buildPrompt(st.k, {
            tone: opts.tone, hanger: opts.hanger, ratio: opts.ratio, hasFace: useFace,
            color: opts.color, colorCustom: opts.colorCustom, bg: opts.bg, note: opts.note
          }) }
        ]
      }],
      generationConfig: {
        responseModalities: ['IMAGE'],
        imageConfig: { aspectRatio: ratio, imageSize: '2K' }
      }
    };

    function variants(base) {
      var full = JSON.parse(JSON.stringify(base));
      var noSize = JSON.parse(JSON.stringify(base));
      delete noSize.generationConfig.imageConfig.imageSize;
      var noIcon = JSON.parse(JSON.stringify(base));
      delete noIcon.generationConfig.imageConfig;
      var minimal = { contents: JSON.parse(JSON.stringify(base.contents)), generationConfig: { responseModalities: ['IMAGE'] } };
      var bare = { contents: JSON.parse(JSON.stringify(base.contents)) };
      return [full, noSize, noIcon, minimal, bare];
    }

    var models = modelList();
    var lastErr = null;
    for (var mi = 0; mi < models.length; mi++) {
      var model = models[mi];
      if (mi > 0) onStatus('다른 모델(' + model + ')로 다시 시도하고 있어요…');
      var tries = variants(body);
      for (var attempt = 0; attempt < tries.length; attempt++) {
        try {
          if (mi === 0 && attempt === 0) onStatus('제미나이에 사진을 보내고 있어요…');
          var json = await callModel(model, tries[attempt], key);
          var out = extractImage(json);
          var blob = b64ToBlob(out.b64, out.mime);
          return { blob: blob, url: URL.createObjectURL(blob), model: model, style: st.k };
        } catch (err) {
          if (err.name === 'AbortError') {
            var te = new Error('제미나이 응답이 너무 오래 걸려서 멈췄어요. 다시 시도해 주세요.');
            te.code = 'TIMEOUT';
            throw te;
          }
          var status = err.status;
          var detail = err.detail || err.message || '';
          if (status === 400 && /imageConfig|imageSize|aspectRatio|responseModalities|Unknown name|Invalid JSON payload|not supported/i.test(detail)) continue;
          if (authError(status, detail)) {
            var ae = new Error('API 키가 올바르지 않거나 권한이 없어요. 설정에서 키를 다시 확인해 주세요.');
            ae.code = 'AUTH';
            throw ae;
          }
          if (modelUnavailable(status, detail)) { lastErr = err; break; }
          if (transient(status, detail)) {
            lastErr = err;
            if (status === 429) {
              var qe = new Error(tierMessage(detail));
              qe.code = 'IMAGE_TIER';
              throw qe;
            }
            if (attempt < 1) { await new Promise(function (r) { setTimeout(r, 2000); }); continue; }
            break;
          }
          var me = new Error(mapMessage(status, detail));
          me.code = 'API';
          throw me;
        }
      }
    }
    var st2 = lastErr && lastErr.status;
    var d2 = lastErr && (lastErr.detail || lastErr.message);
    var e3 = new Error(mapMessage(st2, d2));
    e3.code = st2 === 429 ? 'IMAGE_TIER' : 'API';
    throw e3;
  }

  /* ───────── 저장 · 공유 ───────── */
  function stamp() {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes());
  }
  function extFor(type) { return type === 'image/jpeg' ? 'jpg' : 'png'; }

  function pngToJpeg(blob) {
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(blob);
      var im = new Image();
      im.onload = function () {
        var c = document.createElement('canvas');
        c.width = im.naturalWidth; c.height = im.naturalHeight;
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(im, 0, 0);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { resolve(b || blob); }, 'image/jpeg', 0.94);
      };
      im.onerror = function () { URL.revokeObjectURL(url); resolve(blob); };
      im.src = url;
    });
  }

  async function blobForSave(item) {
    var fmt = getFormat();
    if (fmt === 'image/jpeg') return { blob: await pngToJpeg(item.blob), ext: 'jpg' };
    return { blob: item.blob, ext: 'png' };
  }

  function fileName(styleKey) {
    var st = STYLES.filter(function (s) { return s.k === styleKey; })[0];
    return 'CRUSH_' + (st ? st.short : 'shoot') + '_' + stamp();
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

  async function saveOne(item) {
    var f = await blobForSave(item);
    download(f.blob, fileName(item.style) + '.' + f.ext);
    return f;
  }

  async function shareOne(item) {
    var f = await blobForSave(item);
    var file = new File([f.blob], fileName(item.style) + '.' + f.ext, { type: f.blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'CRUSH ' + styleLabel(item.style) });
      return true;
    }
    download(f.blob, fileName(item.style) + '.' + f.ext);
    return false;
  }

  function styleLabel(k) {
    var st = STYLES.filter(function (s) { return s.k === k; })[0];
    return st ? st.label : k;
  }
  function styleShort(k) {
    var st = STYLES.filter(function (s) { return s.k === k; })[0];
    return st ? st.short : k;
  }

  /* ───────── UI ───────── */
  var state = {
    sel: 'hanger',
    results: [],
    busy: false,
    garmentImg: null,
    faceImg: null
  };

  var $ = function (id) { return document.getElementById(id); };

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

  function renderStyleCards() {
    var el = $('shootStyles');
    if (!el) return;
    el.innerHTML = '';
    STYLES.forEach(function (s) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'style-card' + (s.k === state.sel ? ' is-active' : '');
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', s.k === state.sel ? 'true' : 'false');
      b.dataset.k = s.k;
      b.innerHTML = '<span class="style-emoji" aria-hidden="true">' + s.emoji + '</span>' +
        '<span class="style-name">' + s.label + '</span>' +
        '<span class="style-desc">' + s.desc + '</span>';
      b.addEventListener('click', function () { selectStyle(s.k); });
      el.appendChild(b);
    });
  }

  function selectStyle(k) {
    state.sel = k;
    Array.prototype.forEach.call($('shootStyles').children, function (c) {
      var on = c.dataset.k === k;
      c.classList.toggle('is-active', on);
      c.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    var hangerOpts = $('aiHangerOpts');
    if (hangerOpts) hangerOpts.hidden = k !== 'hanger';
    var hangerOpts2 = $('aiHangerOpts2');
    if (hangerOpts2) hangerOpts2.hidden = k !== 'hanger';
    var hint = $('shootStyleHint');
    if (hint) {
      var st = STYLES.filter(function (s) { return s.k === k; })[0];
      if (!st.usesModel) {
        hint.textContent = k === 'hanger'
          ? '상품 사진만 사용해요. 등록한 얼굴은 쓰지 않습니다.'
          : (k === 'fabric'
            ? '원단 질감·스티치·단추·마감을 2×2 네 칸으로 담아요. 얼굴은 쓰지 않습니다.'
            : '목부터 허벅지까지 반신 컷이라 얼굴은 거의 나오지 않아요. 상품 사진만 사용합니다.');
      } else if (getFace()) {
        hint.textContent = '등록한 고정 모델 얼굴로 만들어요.';
      } else {
        hint.textContent = '기본 한국 2030 여성 모델로 만들어요. 내 얼굴을 쓰려면 위에서 등록하세요.';
      }
    }
    var btnLabel = $('shootGenerateLabel');
    if (btnLabel) btnLabel.textContent = styleLabel(k) + ' 만들기';
  }

  function renderFace() {
    var face = getFace();
    var ava = $('faceAva');
    var badge = $('faceBadge');
    var rm = $('faceRemove');
    var pick = $('facePick');
    if (!ava) return;
    if (face) {
      ava.innerHTML = '<img src="' + face + '" alt="등록된 고정 모델 얼굴">';
      ava.classList.add('has-face');
      badge.textContent = '등록됨';
      badge.className = 'face-badge ok';
      rm.hidden = false;
      pick.textContent = '얼굴 변경';
    } else {
      ava.innerHTML = '👤';
      ava.classList.remove('has-face');
      badge.textContent = '미등록';
      badge.className = 'face-badge';
      rm.hidden = true;
      pick.textContent = '얼굴 등록';
    }
  }

  async function loadFaceImg() {
    var face = getFace();
    state.faceImg = null;
    if (!face) return;
    try { state.faceImg = await loadImage(face); } catch (e) { state.faceImg = null; }
  }

  function statusShow(msg) {
    var box = $('aiStatus');
    if (!box) return;
    box.hidden = false;
    $('aiStatusText').textContent = msg;
  }
  function statusHide() {
    var box = $('aiStatus');
    if (box) box.hidden = true;
  }

  function renderGallery() {
    var wrap = $('shootResult');
    var grid = $('shootGallery');
    if (!wrap || !grid) return;
    if (!state.results.length) {
      wrap.hidden = true;
      grid.innerHTML = '';
      return;
    }
    wrap.hidden = false;
    $('shootResultMeta').textContent = state.results.length + '장 · ' + state.results[0].model.replace('gemini-', '');
    grid.innerHTML = '';
    state.results.forEach(function (r, i) {
      var card = document.createElement('div');
      card.className = 'g-card';
      card.innerHTML =
        '<button class="g-img" type="button" aria-label="' + styleLabel(r.style) + ' 크게 보기">' +
        '<img src="' + r.url + '" alt="' + styleLabel(r.style) + '"></button>' +
        '<div class="g-foot">' +
        '<span class="g-tag">' + styleShort(r.style) + '</span>' +
        '<span class="g-btns">' +
        '<button type="button" class="g-btn" data-act="save" data-i="' + i + '" aria-label="' + styleLabel(r.style) + ' 저장">저장</button>' +
        '<button type="button" class="g-btn primary" data-act="share" data-i="' + i + '" aria-label="' + styleLabel(r.style) + ' 공유">공유</button>' +
        '</span></div>';
      grid.appendChild(card);
    });
    grid.querySelectorAll('[data-act]').forEach(function (b) {
      b.addEventListener('click', async function () {
        var item = state.results[Number(b.dataset.i)];
        if (!item) return;
        try {
          if (b.dataset.act === 'save') { await saveOne(item); toast('사진첩에 저장했어요. (다운로드 폴더 확인)', 'ok'); }
          else {
            var shared = await shareOne(item);
            if (!shared) toast('이 브라우저는 바로 공유가 안 돼서 저장으로 대신했어요.');
          }
        } catch (err) {
          if (err && err.name === 'AbortError') return;
          toast(err.message || '저장에 실패했어요.', 'error');
        }
      });
    });
    grid.querySelectorAll('.g-img').forEach(function (b) {
      b.addEventListener('click', function () {
        var i = Array.prototype.indexOf.call(grid.querySelectorAll('.g-img'), b);
        var item = state.results[i];
        var before = window.__CRUSH_HANGER__ && window.__CRUSH_HANGER__.ai && window.__CRUSH_HANGER__.ai.url;
        if (item && before && window.__openCrushCompare) window.__openCrushCompare(before, item.url);
      });
    });
  }

  async function runOne(styleKey) {
    var s = window.__CRUSH_HANGER__;
    if (!s || !s.ai || !s.ai.img) { toast('먼저 옷 사진을 올려 주세요.', 'error'); return; }
    if (!getKey()) { toast('먼저 제미나이 API 키를 저장해 주세요.', 'error'); if (window.__openCrushSettings) window.__openCrushSettings(); return; }
    if (state.busy) return;
    state.busy = true;
    state.garmentImg = s.ai.img;
    await loadFaceImg();
    var opts = getOpts();
    var st = STYLES.filter(function (x) { return x.k === styleKey; })[0];
    var started = Date.now();
    statusShow(styleLabel(styleKey) + ' 만드는 중이에요…');
    var timer = setInterval(function () {
      var sec = Math.round((Date.now() - started) / 1000);
      var txt = $('aiStatusText').textContent.replace(/\s*\(\d+초\)$/, '');
      $('aiStatusText').textContent = txt + ' (' + sec + '초)';
    }, 1000);
    try {
      var out = await generateOne({
        style: styleKey,
        garmentImg: state.garmentImg,
        faceImg: state.faceImg,
        tone: opts.aiTone,
        hanger: opts.aiHanger,
        ratio: opts.aiRatio,
        color: opts.aiColor,
        colorCustom: opts.aiColorCustom,
        bg: opts.aiBg,
        note: opts.aiNote,
        onStatus: function (m) { $('aiStatusText').textContent = m; }
      });
      state.results = [out].concat(state.results.filter(function (r) { return r.style !== styleKey; }));
      renderGallery();
      toast(styleLabel(styleKey) + ' 완성!', 'ok');
      $('shootResult').scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (err) {
      toast(err.message || '만들지 못했어요.', 'error', 5200);
      if (err.code === 'NO_KEY' || err.code === 'AUTH') { if (window.__openCrushSettings) window.__openCrushSettings(); }
    } finally {
      clearInterval(timer);
      statusHide();
      state.busy = false;
    }
  }

  async function runBatch() {
    var s = window.__CRUSH_HANGER__;
    if (!s || !s.ai || !s.ai.img) { toast('먼저 옷 사진을 올려 주세요.', 'error'); return; }
    if (!getKey()) { toast('먼저 제미나이 API 키를 저장해 주세요.', 'error'); if (window.__openCrushSettings) window.__openCrushSettings(); return; }
    if (state.busy) return;
    state.busy = true;
    state.garmentImg = s.ai.img;
    await loadFaceImg();
    var opts = getOpts();
    state.results = [];
    renderGallery();
    var done = 0;
    try {
      for (var i = 0; i < BATCH_ORDER.length; i++) {
        var k = BATCH_ORDER[i];
        statusShow('4종 세트 ' + (i + 1) + '/4 · ' + styleLabel(k) + ' 만드는 중이에요…');
        try {
          var out = await generateOne({
            style: k,
            garmentImg: state.garmentImg,
            faceImg: state.faceImg,
            tone: opts.aiTone,
            hanger: opts.aiHanger,
            ratio: opts.aiRatio,
            color: opts.aiColor,
            colorCustom: opts.aiColorCustom,
            bg: opts.aiBg,
            note: opts.aiNote,
            onStatus: function (m) { $('aiStatusText').textContent = m; }
          });
          state.results.push(out);
          renderGallery();
          done++;
        } catch (err) {
          if (err.code === 'IMAGE_TIER' || err.code === 'AUTH' || err.code === 'NO_KEY') {
            toast(styleLabel(k) + '에서 멈췄어요. ' + (err.message || ''), 'error', 7000);
            if (err.code !== 'IMAGE_TIER' && window.__openCrushSettings) window.__openCrushSettings();
            break;
          }
          toast(styleLabel(k) + ' 실패: ' + (err.message || ''), 'error', 5000);
        }
      }
      if (done) toast(done + '장을 만들었어요. 마음에 드는 컷을 저장하세요.', 'ok');
    } finally {
      statusHide();
      state.busy = false;
    }
  }

  function syncBusyButtons() {
    var g = $('shootGenerate'), b = $('shootBatch');
    if (g) g.disabled = state.busy;
    if (b) b.disabled = state.busy;
  }

  function bind() {
    var s = $('shootStyles');
    if (!s) return;
    renderStyleCards();
    selectStyle(state.sel);
    renderFace();
    loadFaceImg();

    $('shootGenerate').addEventListener('click', function () { runOne(state.sel).then(syncBusyButtons); syncBusyButtons(); });
    $('shootBatch').addEventListener('click', function () { runBatch().then(syncBusyButtons); syncBusyButtons(); });

    var fi = $('faceInput');
    $('facePick').addEventListener('click', function () { fi.value = ''; fi.click(); });
    fi.addEventListener('change', async function () {
      var f = this.files && this.files[0];
      if (!f) return;
      try {
        var url = await fileToFaceDataUrl(f);
        setFace(url);
        renderFace();
        await loadFaceImg();
        selectStyle(state.sel);
        toast('고정 모델 얼굴을 이 기기에 저장했어요.', 'ok');
      } catch (err) {
        toast(err.message, 'error');
      }
    });
    $('faceRemove').addEventListener('click', function () {
      setFace('');
      renderFace();
      state.faceImg = null;
      selectStyle(state.sel);
      toast('고정 모델 얼굴을 해제했어요. 기본 모델로 만들어요.');
    });

    $('shootSaveAll').addEventListener('click', async function () {
      if (!state.results.length) return;
      var n = 0;
      for (var i = 0; i < state.results.length; i++) {
        try { await saveOne(state.results[i]); n++; } catch (e) {}
        await new Promise(function (r) { setTimeout(r, 450); });
      }
      toast(n + '장 저장을 시작했어요. (다운로드 폴더 확인)', 'ok');
    });
    $('shootShareAll').addEventListener('click', async function () {
      if (!state.results.length) return;
      try {
        var files = [];
        for (var i = 0; i < state.results.length; i++) {
          var f = await blobForSave(state.results[i]);
          files.push(new File([f.blob], fileName(state.results[i].style) + '.' + f.ext, { type: f.blob.type }));
        }
        if (navigator.canShare && navigator.canShare({ files: files })) {
          await navigator.share({ files: files, title: 'CRUSH 착샷 세트' });
        } else {
          toast('이 브라우저는 여러 장 공유가 안 돼서 전체 저장으로 대신할게요.');
          for (var j = 0; j < state.results.length; j++) { await saveOne(state.results[j]); await new Promise(function (r) { setTimeout(r, 450); }); }
        }
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        toast(err.message || '공유하지 못했어요.', 'error');
      }
    });

    // 사진을 새로 올리면 결과 갤러리를 비운다
    document.addEventListener('crush:photo', function (e) {
      if (!e.detail || e.detail.target !== 'ai') return;
      state.results = [];
      renderGallery();
      selectStyle(state.sel);
    });
  }

  window.ShootStudio = {
    STYLES: STYLES,
    regenerate: function () { runOne(state.sel); },
    generateOne: generateOne,
    buildPrompt: buildPrompt,
    fileToFaceDataUrl: fileToFaceDataUrl,
    getFace: getFace,
    setFace: setFace,
    composeFaceGarment: composeFaceGarment
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();
