/* CRUSH 행거 스튜디오 — 원목 옷걸이 그래픽 (SVG → 캔버스 래스터)
 * viewBox: 0 0 1000 380  (고리 꼭대기 y=18, 어깨선 y≈150~336)
 * 옷걸이 본체와 고리를 따로 그려 레이어 순서(고리만 위로 등)를 제어한다.
 */
(function () {
  'use strict';

  var VB_W = 1000;
  var VB_H = 320;
  var HOOK_TOP = 52;      // 고리 꼭대기
  var ARM_Y = 250;        // 옷 어깨가 걸리는 대략적인 선

  var PALETTES = {
    natural: {
      label: '내추럴 원목',
      wood: ['#F0D6B2', '#DDB68A', '#C79A66', '#A2723F'],
      edge: 'rgba(90,58,28,0.55)',
      grainDark: 'rgba(96,60,26,0.42)',
      grainLight: 'rgba(255,238,214,0.5)',
      hook: ['#7C838A', '#F2F5F7', '#C9CED3', '#5A6068']
    },
    walnut: {
      label: '다크 월넛',
      wood: ['#8A5E42', '#6B4430', '#4E3021', '#301C12'],
      edge: 'rgba(30,16,8,0.6)',
      grainDark: 'rgba(18,10,4,0.5)',
      grainLight: 'rgba(196,148,110,0.34)',
      hook: ['#5D6469', '#DFE4E7', '#9AA1A7', '#3F4449']
    },
    white: {
      label: '화이트 우드',
      wood: ['#FDFAF5', '#F0E9DD', '#E0D6C6', '#C9BCA8'],
      edge: 'rgba(150,132,108,0.45)',
      grainDark: 'rgba(150,128,98,0.3)',
      grainLight: 'rgba(255,255,255,0.65)',
      hook: ['#8B9197', '#F4F6F8', '#CBD0D5', '#666C72']
    }
  };

  // 어깨 바: 왼쪽 끝 → 위쪽 가장자리 → 오른쪽 끝 → 아래쪽 가장자리
  var TOP_EDGE = 'M 66 256 C 120 240 220 205 330 180 C 400 164 450 151 500 148 C 550 151 600 164 670 180 C 780 205 880 240 934 256';
  var BOTTOM_EDGE = 'M 934 278 C 880 274 780 262 670 238 C 600 219 550 207 500 204 C 450 207 400 219 330 238 C 220 262 120 274 66 280';
  var BODY_PATH = [
    'M 66 256',
    'C 120 240 220 205 330 180',
    'C 400 164 450 151 500 148',
    'C 550 151 600 164 670 180',
    'C 780 205 880 240 934 256',
    'C 948 261 948 273 934 278',
    'C 880 274 780 262 670 238',
    'C 600 219 550 207 500 204',
    'C 450 207 400 219 330 238',
    'C 220 262 120 274 66 280',
    'C 52 275 52 261 66 256 Z'
  ].join(' ');

  // 고리: 봉 + 반원 갈고리 + 끝 살짝 말림
  var HOOK_PATH = 'M 500 176 L 500 88 A 29 29 0 0 1 558 88 C 558 102 552 110 542 108';

  var cache = {};

  function defs(p, uid) {
    return [
      '<defs>',
      '<linearGradient id="wood-' + uid + '" x1="0" y1="0" x2="0" y2="1">',
      '<stop offset="0" stop-color="' + p.wood[0] + '"/>',
      '<stop offset="0.28" stop-color="' + p.wood[1] + '"/>',
      '<stop offset="0.72" stop-color="' + p.wood[2] + '"/>',
      '<stop offset="1" stop-color="' + p.wood[3] + '"/>',
      '</linearGradient>',
      '<linearGradient id="woodside-' + uid + '" x1="0" y1="0" x2="1" y2="0">',
      '<stop offset="0" stop-color="' + p.wood[3] + '" stop-opacity="0.55"/>',
      '<stop offset="0.12" stop-color="' + p.wood[2] + '" stop-opacity="0"/>',
      '<stop offset="0.88" stop-color="' + p.wood[2] + '" stop-opacity="0"/>',
      '<stop offset="1" stop-color="' + p.wood[3] + '" stop-opacity="0.55"/>',
      '</linearGradient>',
      '<linearGradient id="hook-' + uid + '" x1="0" y1="0" x2="1" y2="0">',
      '<stop offset="0" stop-color="' + p.hook[0] + '"/>',
      '<stop offset="0.32" stop-color="' + p.hook[1] + '"/>',
      '<stop offset="0.58" stop-color="' + p.hook[2] + '"/>',
      '<stop offset="1" stop-color="' + p.hook[3] + '"/>',
      '</linearGradient>',
      '<filter id="grain-' + uid + '" x="-5%" y="-20%" width="110%" height="140%">',
      '<feTurbulence type="fractalNoise" baseFrequency="0.012 0.16" numOctaves="4" seed="17" result="noise"/>',
      '<feColorMatrix in="noise" type="saturate" values="0"/>',
      '</filter>',
      '<filter id="grain2-' + uid + '" x="-5%" y="-20%" width="110%" height="140%">',
      '<feTurbulence type="fractalNoise" baseFrequency="0.008 0.28" numOctaves="3" seed="43" result="noise"/>',
      '<feColorMatrix in="noise" type="saturate" values="0"/>',
      '</filter>',
      '<filter id="soft-' + uid + '" x="-20%" y="-40%" width="140%" height="200%">',
      '<feGaussianBlur stdDeviation="6"/>',
      '</filter>',
      '<clipPath id="clip-' + uid + '"><path d="' + BODY_PATH + '"/></clipPath>',
      '</defs>'
    ].join('');
  }

  function bodySVG(style) {
    var p = PALETTES[style] || PALETTES.natural;
    var uid = 'b' + style;
    return [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + VB_W + ' ' + VB_H + '" width="' + VB_W + '" height="' + VB_H + '">',
      defs(p, uid),
      // 바닥 그림자 (아래쪽에 살짝)
      '<g clip-path="url(#clip-' + uid + ')">',
      '<rect x="0" y="0" width="1000" height="380" fill="url(#wood-' + uid + ')"/>',
      // 나뭇결
      '<rect x="0" y="0" width="1000" height="380" filter="url(#grain-' + uid + ')" opacity="0.55" fill="' + p.grainDark + '"/>',
      '<rect x="0" y="0" width="1000" height="380" filter="url(#grain2-' + uid + ')" opacity="0.5" fill="' + p.grainLight + '"/>',
      // 좌우 끝 어둡게 (입체감)
      '<rect x="0" y="0" width="1000" height="380" fill="url(#woodside-' + uid + ')"/>',
      // 위쪽 가장자리 하이라이트
      '<path d="' + TOP_EDGE + '" fill="none" stroke="rgba(255,255,255,0.5)" stroke-width="5" stroke-linecap="round" filter="url(#soft-' + uid + ')"/>',
      // 아래쪽 가장자리 음영
      '<path d="' + BOTTOM_EDGE + '" fill="none" stroke="rgba(40,24,10,0.42)" stroke-width="9" stroke-linecap="round" filter="url(#soft-' + uid + ')"/>',
      '</g>',
      // 윤곽선
      '<path d="' + BODY_PATH + '" fill="none" stroke="' + p.edge + '" stroke-width="2.4" stroke-linejoin="round"/>',
      '</svg>'
    ].join('');
  }

  function hookSVG(style) {
    var p = PALETTES[style] || PALETTES.natural;
    var uid = 'h' + style;
    return [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + VB_W + ' ' + VB_H + '" width="' + VB_W + '" height="' + VB_H + '">',
      defs(p, uid),
      '<path d="' + HOOK_PATH + '" fill="none" stroke="rgba(0,0,0,0.28)" stroke-width="17" stroke-linecap="round" stroke-linejoin="round" transform="translate(3,3)" filter="url(#soft-' + uid + ')"/>',
      '<path d="' + HOOK_PATH + '" fill="none" stroke="url(#hook-' + uid + ')" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>',
      '<path d="' + HOOK_PATH + '" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" transform="translate(-1.6,-1.6)"/>',
      '</svg>'
    ].join('');
  }

  function toImage(svg, key) {
    if (cache[key]) return cache[key];
    var url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    cache[key] = new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('옷걸이 그래픽을 그리지 못했습니다.')); };
      img.src = url;
    });
    return cache[key];
  }

  window.Hanger = {
    VB_W: VB_W,
    VB_H: VB_H,
    HOOK_TOP: HOOK_TOP,
    ARM_Y: ARM_Y,
    PALETTES: PALETTES,
    styles: ['natural', 'walnut', 'white'],
    bodySVG: bodySVG,
    hookSVG: hookSVG,
    images: function (style) {
      return Promise.all([
        toImage(bodySVG(style), 'body-' + style),
        toImage(hookSVG(style), 'hook-' + style)
      ]).then(function (arr) {
        return { body: arr[0], hook: arr[1] };
      });
    }
  };
})();
