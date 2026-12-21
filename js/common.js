// TV(방장)와 휴대폰(참가자)이 함께 쓰는 도구 모음

export const CONFIG = Object.assign(
  { prefix: 'hankyeon-solo-xmas-', maxPlayers: 8, peer: null, adminPassword: '' },
  window.SOLO_CONFIG || {},
);

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** 사용자가 입력한 글자를 화면에 넣기 전에 반드시 거친다. */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export function cleanText(s, max) {
  return String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

/**
 * 한 줄에 하나씩 적는 문항(체크리스트·토크 카드)을 검사한다.
 * items: 쓸 수 있는 문항(같은 문항은 한 번만), bad: 너무 긴 줄, over: 개수 제한을 넘어 버린 줄 수
 */
export function checkItemsText(text, maxLen, maxItems) {
  const items = [];
  const bad = [];
  const seen = new Set();
  let over = 0;
  String(text || '').split('\n').forEach((raw, i) => {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line || line.startsWith('#')) return;
    if ([...line].length > maxLen) return bad.push({ line: i + 1, text: line });
    if (seen.has(line)) return;
    seen.add(line);
    if (items.length >= maxItems) { over++; return; }
    items.push(line);
  });
  return { items, bad, over };
}

/** 체크리스트 문항 점수: 안 적으면 def점, min~max 사이 step의 배수만 받는다(관리자 버튼이 +5/+10/+15, 정정이 −5라서). */
export const CHECK_PTS = { def: 5, min: 5, max: 50, step: 5 };
/**
 * "항목 | 점수" 형식의 체크리스트를 검사한다. 점수를 안 적은 줄은 CHECK_PTS.def점.
 * items: 문항 글자, pts: 문항별 점수(items와 같은 순서), bad: 너무 길거나 점수가 틀린 줄, over: 개수 제한을 넘은 줄 수
 */
export function checkScoredText(text, maxLen, maxItems) {
  const items = [];
  const pts = [];
  const bad = [];
  const seen = new Set();
  let over = 0;
  String(text || '').split('\n').forEach((raw, i) => {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line || line.startsWith('#')) return;
    let name = line;
    let pt = CHECK_PTS.def;
    const cut = line.lastIndexOf('|');
    if (cut >= 0) {
      name = line.slice(0, cut).trim();
      const tail = line.slice(cut + 1).trim();
      const m = tail.match(/^\+?(\d{1,3})\s*점?$/);
      if (tail) pt = m ? Number(m[1]) : NaN;
    }
    const okPt = pt >= CHECK_PTS.min && pt <= CHECK_PTS.max && pt % CHECK_PTS.step === 0;
    if (!name || [...name].length > maxLen || !okPt) return bad.push({ line: i + 1, text: line });
    if (seen.has(name)) return;
    seen.add(name);
    if (items.length >= maxItems) { over++; return; }
    items.push(name);
    pts.push(pt);
  });
  return { items, pts, bad, over };
}

export const BAL_SIDE_MAX = 30;
/**
 * "A vs B" 형식의 여러 줄 글자를 검사한다. 앞에 "상황: "이 붙어 있으면 상황 설명(topic)으로 뗀다.
 * items: [{ topic, a, b }], bad: 형식이 틀리거나 너무 긴 줄
 */
export function checkBalanceText(text, maxItems = 20) {
  const items = [];
  const bad = [];
  const seen = new Set();
  let over = 0;
  String(text || '').split('\n').forEach((raw, i) => {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line || line.startsWith('#')) return;
    const parts = line.split(/\s+vs\.?\s+/i).map((x) => x.trim());
    if (parts.length !== 2 || !parts[0] || !parts[1]) return bad.push({ line: i + 1, text: line });
    let topic = '';
    let a = parts[0];
    const cut = a.indexOf(': ');
    if (cut > 0 && cut < a.length - 2) { topic = a.slice(0, cut).trim(); a = a.slice(cut + 2).trim(); }
    const b = parts[1];
    if ([...a].length > BAL_SIDE_MAX || [...b].length > BAL_SIDE_MAX || [...topic].length > 40) return bad.push({ line: i + 1, text: line });
    const key = topic + '|' + a + '|' + b;
    if (seen.has(key)) return;
    seen.add(key);
    if (items.length >= maxItems) { over++; return; }
    items.push({ topic, a, b });
  });
  return { items, bad, over };
}

/** 솔로력 점수로 직급 번호(0부터)를 구한다. ranks: [{ need }] (need 오름차순) */
export function rankIndex(ranks, score) {
  let r = 0;
  ranks.forEach((x, i) => { if (score >= x.need) r = i; });
  return r;
}

/** 글자 길이에 따라 크기 단계를 고른다. steps: [[최대 글자 수, 클래스], …] */
export function sizeClass(text, steps) {
  const n = [...String(text)].length;
  for (const [max, cls] of steps) if (n <= max) return cls;
  return steps[steps.length - 1][1];
}

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const peerId = (code) => CONFIG.prefix + code;

/** PeerJS 연결 객체를 만든다. id를 주면 그 이름으로(방장), 안 주면 임의 이름으로(참가자). */
export function newPeer(id) {
  const opts = Object.assign({ debug: 1 }, CONFIG.peer || {});
  return id ? new window.Peer(id, opts) : new window.Peer(opts);
}

let wakeLock = null;
/** 화면이 꺼지지 않게 한다(지원하는 브라우저에서만). */
export async function keepAwake() {
  try {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    if (wakeLock && !wakeLock.released) return;
    wakeLock = await navigator.wakeLock.request('screen');
  } catch {
    /* 지원하지 않거나 거절된 경우 그냥 넘어간다 */
  }
}

/** 눈송이를 만든다. */
export function letItSnow(count) {
  if (document.getElementById('snow')) return;
  const box = document.createElement('div');
  box.id = 'snow';
  box.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < count; i++) {
    const f = document.createElement('i');
    const size = 0.5 + Math.random() * 0.7;
    const dur = 11 + Math.random() * 12;
    f.style.cssText = `left:${(Math.random() * 100).toFixed(1)}%;--s:${size.toFixed(2)};--drift:${(Math.random() * 6 - 3).toFixed(1)}vw;animation-duration:${dur.toFixed(1)}s;animation-delay:-${(Math.random() * dur).toFixed(1)}s;opacity:${(0.55 + Math.random() * 0.4).toFixed(2)}`;
    box.appendChild(f);
  }
  document.body.prepend(box);
}

// 산타 썰매 그림(그림 파일 없이 SVG). 오른쪽으로 날아간다: 반짝이 → 선물 자루·산타·썰매 → 순록 → 루돌프
const deer = (x, y, rudolph) => `<g transform="translate(${x} ${y})">
<path d="M-10 4-22 13M-6 6-15 17M10 4 22 12M7 6 17 16" fill="none" stroke="#a06a3a" stroke-width="3.2" stroke-linecap="round"/>
<path d="M-16-3-22-7" stroke="#a06a3a" stroke-width="3" stroke-linecap="round"/>
<ellipse rx="17" ry="8.5" fill="#bd8552"/>
<path d="M8-5 19-20 27-15 17 3Z" fill="#bd8552"/>
<ellipse cx="27" cy="-18" rx="8.5" ry="5.6" transform="rotate(-8 27 -18)" fill="#bd8552"/>
<path d="M21-22l-5-4.5 6.5-.5Z" fill="#a06a3a"/>
<path d="M24-23l-2-10M23-28l-5-3M22.500-31l4-4M28-23l3-9M29.500-27.500l5-2" fill="none" stroke="#e2bf8a" stroke-width="1.9" stroke-linecap="round"/>
<circle cx="29" cy="-19.500" r="1.1" fill="#173428"/>
${rudolph ? '<circle cx="35.500" cy="-17" r="6" fill="#ff3b30" opacity=".3"/><circle cx="35.500" cy="-17" r="3" fill="#ff3b30"/>' : '<circle cx="35.500" cy="-17" r="2" fill="#3a2a1e"/>'}
<path d="M11-9 20-1" stroke="#c0392b" stroke-width="2.6" stroke-linecap="round"/>
<circle cx="17" cy="0" r="2" fill="#ffd166"/>
</g>`;
const SANTA_SVG = `<svg viewBox="0 0 320 90" xmlns="http://www.w3.org/2000/svg" focusable="false">
<g fill="#ffd166"><circle cx="6" cy="64" r="2"/><circle cx="17" cy="54" r="2.6"/><circle cx="27" cy="68" r="1.8"/><path d="M36 50l1.700 4.300 4.300 1.700-4.300 1.700-1.700 4.300-1.700-4.300-4.300-1.700 4.300-1.700z"/></g>
<path d="M118 45Q150 57 181 44M200 45Q228 55 257 41" fill="none" stroke="#ffd166" stroke-width="1.8" stroke-linecap="round"/>
<path d="M52 56C40 36 52 21 65 24 78 27 81 44 75 58Z" fill="#a8743f"/>
<rect x="56" y="14" width="12" height="11" rx="1.5" fill="#ffd166"/><path d="M62 14v11M56 19.500h12" stroke="#c0392b" stroke-width="2.200"/>
<ellipse cx="91" cy="50" rx="13" ry="15" fill="#c0392b"/>
<path d="M97 46Q108 41 117 45" fill="none" stroke="#c0392b" stroke-width="7" stroke-linecap="round"/>
<circle cx="118.500" cy="45" r="3.700" fill="#fff"/>
<circle cx="94" cy="28" r="8.500" fill="#f6d2b8"/>
<path d="M85.500 29Q87 44 95 44 103.500 44 103 32 99 36 94 35 89 34 85.500 29Z" fill="#fff"/>
<path d="M102 23C100 10 88 6 76 13 84 13 86 18 85.500 23Z" fill="#c0392b"/>
<rect x="84" y="21" width="19.500" height="5.500" rx="2.750" fill="#fff"/>
<circle cx="75" cy="13.500" r="3.700" fill="#fff"/>
<circle cx="98.500" cy="29.500" r="1.200" fill="#173428"/>
<circle cx="103.500" cy="32" r="1.700" fill="#e58f7c"/>
<path d="M46 40C46 62 52 71 70 71H112C123 71 129 62 129 51 129 45.500 122 45 120.500 50 118.500 56 114 58 108 58H76C67 58 62 52 60 40Z" fill="#c0392b"/>
<path d="M47.500 40.500h11" stroke="#ffd166" stroke-width="3.400" stroke-linecap="round"/>
<circle cx="125" cy="49.500" r="3" fill="#ffd166"/>
<path d="M66 71v10M104 71v10" stroke="#ffd166" stroke-width="2.600"/>
<path d="M52 81H114C126 81 131 76 132.500 68" fill="none" stroke="#ffd166" stroke-width="3.200" stroke-linecap="round"/>
${deer(190, 49, false)}${deer(266, 44, true)}
</svg>`;

/** 산타 썰매를 box 안에 넣는다. 지나가는 움직임·보이기·숨기기는 CSS(#santa, .santa-fly)가 맡는다. */
export function flySanta(box) {
  if (!box || document.getElementById('santa')) return;
  const el = document.createElement('div');
  el.id = 'santa';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<div class="santa-fly">${SANTA_SVG}</div>`;
  box.appendChild(el);
}
