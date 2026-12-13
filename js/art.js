// 솔로부대 그림 모음(그림 파일 없이 SVG). 웃음 포인트는 여기 그림이 맡는다.
// 산타 = 솔로부대 대장(선글라스·철모), 루돌프 = 무표정 솔로 대원.

const K = {
  red: '#c0392b', redD: '#932a1f', green: '#2e7d4f', greenD: '#1f4d3a', gold: '#f0b429', goldL: '#ffd166', goldD: '#c98a0c',
  skin: '#f6d2b8', brown: '#bd8552', brownD: '#8f5b30', tan: '#e7c796', cream: '#fffdf7', ink: '#173428', pink: '#e58f7c', nose: '#ff3b30',
};
const F = 'font-family="Jua, \'Noto Sans KR\', sans-serif"';

function star(cx, cy, r, fill = K.goldL) {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    d += `${i ? 'L' : 'M'}${(cx + Math.cos(a) * rr).toFixed(1)} ${(cy + Math.sin(a) * rr).toFixed(1)}`;
  }
  return `<path d="${d}Z" fill="${fill}"/>`;
}
const spark = (x, y, r = 7, fill = K.goldL) => `<path d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z" fill="${fill}"/>`;
const place = (x, y, s, flip, w, inner) => `<g transform="translate(${flip ? x + w * s : x} ${y}) scale(${flip ? -s : s} ${s})">${inner}</g>`;
const helmet = (cy = 0) => `<g transform="translate(0 ${cy})">
<path d="M26 43Q26 5 60 5Q94 5 94 43Z" fill="${K.green}"/>
<path d="M33 36Q34 14 54 10" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".3"/>
<rect x="21" y="38" width="78" height="9" rx="4.500" fill="${K.greenD}"/>
${star(60, 24, 9)}</g>`;

/** 산타. hat: santa|helmet, eyes: shades|dots|happy, arm: salute|mic|up|down */
function santa({ x = 0, y = 0, s = 1, flip = false, hat = 'santa', eyes = 'shades', arm = 'salute' } = {}) {
  const arms = {
    salute: `<path d="M84 96Q114 94 101 62" fill="none" stroke="${K.red}" stroke-width="14" stroke-linecap="round"/><ellipse cx="96" cy="52" rx="12" ry="6.500" transform="rotate(-28 96 52)" fill="#fff"/>`,
    mic: `<path d="M84 96Q108 104 98 82" fill="none" stroke="${K.red}" stroke-width="14" stroke-linecap="round"/><rect x="88" y="62" width="8" height="20" rx="3" transform="rotate(-18 92 72)" fill="${K.ink}"/><circle cx="86" cy="60" r="8.500" fill="#59636b"/><path d="M81 57l9 5M82 62l7-6" stroke="#8b949b" stroke-width="1.200"/><circle cx="98" cy="80" r="8.500" fill="#fff"/>`,
    up: `<path d="M84 96Q112 84 110 54" fill="none" stroke="${K.red}" stroke-width="14" stroke-linecap="round"/><circle cx="110" cy="48" r="8.500" fill="#fff"/>`,
    down: `<path d="M84 96Q100 108 102 128" fill="none" stroke="${K.red}" stroke-width="14" stroke-linecap="round"/><circle cx="102" cy="132" r="8.500" fill="#fff"/>`,
  };
  const eye = {
    shades: `<path d="M33 45H87V52Q87 61 77 61H71Q64 61 63 53H57Q56 61 49 61H43Q33 61 33 52Z" fill="${K.ink}"/><path d="M39 48h9l-6 8zM69 48h9l-6 8z" fill="#fff" opacity=".3"/>`,
    dots: `<circle cx="49" cy="53" r="3.400" fill="${K.ink}"/><circle cx="71" cy="53" r="3.400" fill="${K.ink}"/>`,
    happy: `<path d="M43 54Q49 46 55 54M65 54Q71 46 77 54" fill="none" stroke="${K.ink}" stroke-width="3" stroke-linecap="round"/>`,
  };
  const hats = {
    santa: `<path d="M31 42Q29 3 70 8Q104 12 111 44Q97 30 88 42Z" fill="${K.red}"/><rect x="25" y="34" width="70" height="13" rx="6.500" fill="#fff"/><circle cx="111" cy="47" r="9" fill="#fff"/>`,
    helmet: helmet(0),
  };
  return place(x, y, s, flip, 120, `
<ellipse cx="60" cy="160" rx="46" ry="5" fill="${K.ink}" opacity=".12"/>
<ellipse cx="43" cy="154" rx="14" ry="7" fill="${K.ink}"/><ellipse cx="77" cy="154" rx="14" ry="7" fill="${K.ink}"/>
<path d="M36 96Q20 108 18 128" fill="none" stroke="${K.red}" stroke-width="14" stroke-linecap="round"/><circle cx="18" cy="132" r="8.500" fill="#fff"/>
<path d="M28 150Q20 104 38 86H82Q100 104 92 150Z" fill="${K.red}"/>
<rect x="24" y="140" width="72" height="13" rx="6.500" fill="#fff"/>
<rect x="26" y="117" width="68" height="11" fill="${K.ink}"/><rect x="51" y="114" width="18" height="17" rx="3" fill="${K.gold}"/><rect x="56" y="119" width="8" height="7" rx="1" fill="${K.ink}"/>
${arms[arm] || arms.down}
<circle cx="60" cy="58" r="30" fill="${K.skin}"/>
<path d="M30 60Q27 106 60 110Q93 106 90 60Q82 77 60 75Q38 77 30 60Z" fill="#fff"/>
${eye[eyes] || eye.dots}
<path d="M60 71Q50 62 39 70Q50 82 60 73Q70 82 81 70Q70 62 60 71Z" fill="#fff" stroke="#e6dfcd" stroke-width="1"/>
<circle cx="60" cy="65" r="5.500" fill="${K.pink}"/>
${hats[hat] || hats.santa}`);
}

/** 루돌프. eyes: deadpan|happy|shock, arm: down|salute|up, acc: none|party|crown|helmet, tag: 목에 거는 SOLO 군번줄 */
function rudolph({ x = 0, y = 0, s = 1, flip = false, eyes = 'deadpan', arm = 'down', acc = 'none', tag = false } = {}) {
  const hoof = (cx, cy) => `<circle cx="${cx}" cy="${cy}" r="7.500" fill="${K.brownD}"/>`;
  const armL = `<path d="M36 104Q22 116 23 132" fill="none" stroke="${K.brown}" stroke-width="12" stroke-linecap="round"/>${hoof(23, 135)}`;
  const arms = {
    down: `${armL}<path d="M84 104Q98 116 97 132" fill="none" stroke="${K.brown}" stroke-width="12" stroke-linecap="round"/>${hoof(97, 135)}`,
    salute: `${armL}<path d="M84 104Q112 100 100 68" fill="none" stroke="${K.brown}" stroke-width="12" stroke-linecap="round"/>${hoof(98, 60)}`,
    up: `<path d="M36 104Q10 92 12 62" fill="none" stroke="${K.brown}" stroke-width="12" stroke-linecap="round"/>${hoof(12, 58)}<path d="M84 104Q110 92 108 62" fill="none" stroke="${K.brown}" stroke-width="12" stroke-linecap="round"/>${hoof(108, 58)}`,
  };
  const one = (cx) => ({
    deadpan: `<circle cx="${cx}" cy="46" r="8.500" fill="#fff"/><circle cx="${cx}" cy="49" r="3.600" fill="${K.ink}"/><path d="M${cx - 9.500} 46a9.500 9.500 0 0 1 19 0z" fill="${K.brownD}"/>`,
    happy: `<path d="M${cx - 7} 49Q${cx} 40 ${cx + 7} 49" fill="none" stroke="${K.ink}" stroke-width="3.200" stroke-linecap="round"/>`,
    shock: `<circle cx="${cx}" cy="45" r="9.500" fill="#fff"/><circle cx="${cx}" cy="45" r="2.600" fill="${K.ink}"/>`,
  }[eyes]);
  const mouth = {
    deadpan: `<path d="M52 82H68" stroke="${K.brownD}" stroke-width="2.600" stroke-linecap="round"/>`,
    happy: `<path d="M50 80Q60 90 70 80Z" fill="${K.redD}"/>`,
    shock: `<ellipse cx="60" cy="83" rx="5" ry="4" fill="${K.redD}"/>`,
  }[eyes];
  const antler = `<path d="M45 34Q36 22 38 5M41 23Q30 21 26 10M40 13Q46 9 47 2" fill="none" stroke="${K.tan}" stroke-width="5" stroke-linecap="round"/>`;
  const accs = {
    none: '',
    party: `<path d="M47 31L62 -4L77 29Z" fill="${K.red}"/><path d="M52 19L71 15M56 9L66 7" stroke="${K.goldL}" stroke-width="4"/><circle cx="62" cy="-5" r="5.500" fill="${K.goldL}"/>`,
    crown: `<path d="M39 33L36 9L50 22L60 4L70 22L84 9L81 33Z" fill="${K.gold}" stroke="${K.goldD}" stroke-width="2" stroke-linejoin="round"/><circle cx="60" cy="24" r="3.500" fill="${K.red}"/><circle cx="46" cy="26" r="2.500" fill="${K.green}"/><circle cx="74" cy="26" r="2.500" fill="${K.green}"/>`,
    helmet: helmet(-6),
  };
  return place(x, y, s, flip, 120, `
<ellipse cx="60" cy="160" rx="44" ry="5" fill="${K.ink}" opacity=".12"/>
<rect x="40" y="136" width="15" height="22" rx="6" fill="${K.brown}"/><rect x="65" y="136" width="15" height="22" rx="6" fill="${K.brown}"/>
<rect x="40" y="150" width="15" height="9" rx="4" fill="${K.brownD}"/><rect x="65" y="150" width="15" height="9" rx="4" fill="${K.brownD}"/>
<ellipse cx="60" cy="116" rx="30" ry="30" fill="${K.brown}"/><ellipse cx="60" cy="122" rx="18" ry="20" fill="${K.tan}"/>
${arms[arm] || arms.down}
${antler}<g transform="translate(120 0) scale(-1 1)">${antler}</g>
<ellipse cx="25" cy="45" rx="12" ry="7" transform="rotate(-25 25 45)" fill="${K.brown}"/><ellipse cx="95" cy="45" rx="12" ry="7" transform="rotate(25 95 45)" fill="${K.brown}"/>
<ellipse cx="60" cy="58" rx="32" ry="28" fill="${K.brown}"/>
<ellipse cx="60" cy="73" rx="21" ry="15" fill="${K.tan}"/>
${one(45)}${one(75)}
<circle cx="60" cy="66" r="17" fill="${K.nose}" opacity=".22"/><circle cx="60" cy="66" r="11" fill="${K.nose}"/><ellipse cx="56" cy="62" rx="3.500" ry="2.500" fill="#fff" opacity=".75"/>
${mouth}
${accs[acc] || ''}
${tag ? `<path d="M44 86Q60 104 76 86" fill="none" stroke="#9aa5ab" stroke-width="1.800"/><rect x="50" y="98" width="20" height="12" rx="2.500" fill="#dfe5e8" stroke="#9aa5ab"/><text x="60" y="107.500" text-anchor="middle" font-size="7" font-weight="700" fill="${K.ink}" font-family="sans-serif">SOLO</text>` : ''}`);
}

const svg = (w, h, inner, label) => `<svg class="art" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${label}" focusable="false">${inner}</svg>`;

/** 커플 출입금지 표지판 */
const noCouple = (x, y) => `<g transform="translate(${x} ${y})">
<rect x="27" y="62" width="7" height="92" rx="3" fill="${K.brownD}"/>
<circle cx="30" cy="34" r="33" fill="#fff" stroke="${K.red}" stroke-width="7"/>
<path d="M19 30c-6-9 6-16 11-6 5-10 17-3 11 6-3 5-8 8-11 12-3-4-8-7-11-12z" fill="${K.pink}"/>
<path d="M8 13L52 55" stroke="${K.red}" stroke-width="7" stroke-linecap="round"/>
<rect x="-14" y="76" width="88" height="24" rx="6" fill="${K.cream}" stroke="${K.ink}" stroke-width="2"/>
<text x="30" y="93.500" text-anchor="middle" font-size="14.500" fill="${K.ink}" ${F}>커플 출입금지</text></g>`;

export const ART = {
  /** 로비: 솔로부대 집합(대장 산타 + 대원 루돌프 경례) */
  squad: () => svg(470, 236, `
<ellipse cx="235" cy="226" rx="225" ry="9" fill="${K.green}" opacity=".12"/>
<rect x="34" y="30" width="6" height="196" rx="3" fill="${K.brownD}"/><circle cx="37" cy="28" r="6" fill="${K.gold}"/>
<path d="M40 38H132L118 64L132 90H40Z" fill="${K.green}"/>
<text x="80" y="72" text-anchor="middle" font-size="22" fill="#fff" ${F}>솔로부대</text>
${santa({ x: 122, y: 44, s: 1.12, hat: 'helmet', eyes: 'shades', arm: 'salute' })}
${rudolph({ x: 256, y: 52, s: 1.06, eyes: 'deadpan', arm: 'salute', acc: 'helmet', tag: true })}
${noCouple(388, 70)}
${spark(224, 26, 8)}${spark(366, 40, 6, K.red)}${spark(160, 20, 5, K.green)}`, '솔로부대: 철모 쓴 산타 대장과 루돌프 대원이 경례하고, 옆에는 커플 출입금지 표지판'),

  /** ① 혼자 어디까지 해봤어?: 1인분 케이크 앞의 무표정 루돌프 */
  alone: () => svg(320, 236, `
<ellipse cx="160" cy="226" rx="150" ry="8" fill="${K.green}" opacity=".12"/>
<path d="M262 112Q256 70 276 62Q296 70 290 112" fill="none" stroke="${K.ink}" stroke-width="1.500" opacity=".5"/>
<ellipse cx="276" cy="44" rx="20" ry="24" fill="${K.red}"/><ellipse cx="269" cy="36" rx="5" ry="7" fill="#fff" opacity=".35"/>
${rudolph({ x: 92, y: 26, s: 1.15, eyes: 'deadpan', arm: 'down', acc: 'party' })}
<rect x="40" y="176" width="240" height="14" rx="5" fill="${K.brownD}"/><rect x="60" y="190" width="10" height="38" fill="${K.brownD}"/><rect x="250" y="190" width="10" height="38" fill="${K.brownD}"/>
<ellipse cx="160" cy="176" rx="46" ry="6" fill="#fff"/>
<rect x="134" y="148" width="52" height="27" rx="5" fill="${K.cream}" stroke="${K.tan}" stroke-width="2"/>
<path d="M134 156q6.500 8 13 0t13 0 13 0 13 0" fill="none" stroke="${K.pink}" stroke-width="5" stroke-linecap="round"/>
<rect x="157.500" y="128" width="5" height="20" rx="2" fill="${K.green}"/><path d="M160 115q6 8 0 13q-6-5 0-13z" fill="${K.gold}"/>
<path d="M196 150l34-12v20z" fill="${K.gold}"/><rect x="194" y="136" width="3" height="40" fill="${K.brownD}"/>
<text x="210" y="153" text-anchor="middle" font-size="10.500" fill="${K.ink}" ${F}>1인분</text>
<rect x="76" y="160" width="5" height="16" fill="#cfd6da"/><path d="M73 146h11l-2 16h-7z" fill="#e9eef0"/>`, '파티 모자를 쓴 무표정 루돌프가 1인분 케이크 앞에 혼자 앉아 있다'),

  /** ② 솔로력 뽐내는 토크: 마이크 잡은 산타 */
  talk: () => svg(320, 236, `
<ellipse cx="150" cy="226" rx="140" ry="8" fill="${K.green}" opacity=".12"/>
${santa({ x: 46, y: 36, s: 1.16, hat: 'santa', eyes: 'happy', arm: 'mic' })}
<path d="M196 30h100a14 14 0 0 1 14 14v52a14 14 0 0 1-14 14h-62l-26 22 6-22h-18a14 14 0 0 1-14-14V44a14 14 0 0 1 14-14z" fill="${K.cream}" stroke="${K.ink}" stroke-width="2.500"/>
<text x="246" y="66" text-anchor="middle" font-size="21" fill="${K.red}" ${F}>내가 말이야</text>
<text x="246" y="93" text-anchor="middle" font-size="21" fill="${K.ink}" ${F}>혼자서…!</text>
${spark(300, 150, 8)}${spark(214, 160, 5, K.red)}`, '마이크를 잡고 썰을 푸는 산타'),

  /** ③ 솔로 밸런스 게임: A냐 B냐 고민하는 루돌프 */
  balance: () => svg(340, 236, `
<ellipse cx="170" cy="226" rx="150" ry="8" fill="${K.green}" opacity=".12"/>
<circle cx="54" cy="92" r="42" fill="${K.red}"/><text x="54" y="111" text-anchor="middle" font-size="56" fill="#fff" ${F}>A</text>
<circle cx="286" cy="92" r="42" fill="${K.green}"/><text x="286" y="111" text-anchor="middle" font-size="56" fill="#fff" ${F}>B</text>
<circle cx="104" cy="60" r="6" fill="${K.red}" opacity=".5"/><circle cx="236" cy="60" r="6" fill="${K.green}" opacity=".5"/>
${rudolph({ x: 104, y: 44, s: 1.1, eyes: 'shock', arm: 'up' })}
<text x="170" y="34" text-anchor="middle" font-size="40" fill="${K.gold}" ${F}>?</text>
<path d="M220 78q7 10 0 15q-7-5 0-15z" fill="#8cc8ee"/>`, 'A와 B 사이에서 고민하는 루돌프'),

  /** 시상식: 왕관 쓴 루돌프와 트로피 */
  award: () => svg(320, 250, `
<ellipse cx="160" cy="240" rx="140" ry="8" fill="${K.green}" opacity=".12"/>
<rect x="84" y="196" width="152" height="44" rx="6" fill="${K.red}"/><rect x="84" y="196" width="152" height="9" rx="4" fill="${K.redD}"/>
<text x="160" y="233" text-anchor="middle" font-size="30" fill="${K.goldL}" ${F}>1등</text>
${rudolph({ x: 96, y: 30, s: 1.08, eyes: 'happy', arm: 'up', acc: 'crown' })}
<g transform="translate(232 62)"><path d="M6 0h40v20a20 20 0 0 1-40 0z" fill="${K.gold}" stroke="${K.goldD}" stroke-width="2"/>
<path d="M6 6H-4q0 18 14 20M46 6h10q0 18-14 20" fill="none" stroke="${K.goldD}" stroke-width="4"/>
<rect x="22" y="38" width="8" height="14" fill="${K.goldD}"/><rect x="10" y="52" width="32" height="8" rx="3" fill="${K.gold}" stroke="${K.goldD}" stroke-width="2"/>${star(26, 17, 8, '#fff')}</g>
${spark(52, 60, 10)}${spark(286, 40, 8)}${spark(40, 150, 6, K.red)}${spark(296, 150, 7, K.green)}`, '왕관을 쓴 루돌프가 1등 단상에서 트로피와 함께 만세'),

  /** 승진 메달 */
  medal: () => svg(200, 220, `
<path d="M62 6h30l22 74H84z" fill="${K.red}"/><path d="M138 6h-30L86 80h30z" fill="${K.green}"/>
<circle cx="100" cy="132" r="68" fill="${K.gold}" stroke="${K.goldD}" stroke-width="5"/>
<circle cx="100" cy="132" r="54" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="3 7" opacity=".8"/>
<text x="100" y="150" text-anchor="middle" font-size="50" fill="${K.redD}" ${F}>승진</text>`, '승진 메달'),

  /** 시상식 북(두구두구) */
  drum: () => svg(260, 220, `
<g class="stick l"><g transform="rotate(-24 56 110)"><rect x="51" y="10" width="11" height="100" rx="5" fill="${K.tan}" stroke="${K.brownD}" stroke-width="2"/><circle cx="56.500" cy="104" r="9" fill="${K.tan}" stroke="${K.brownD}" stroke-width="2"/></g></g>
<g class="stick r"><g transform="rotate(24 204 110)"><rect x="198" y="10" width="11" height="100" rx="5" fill="${K.tan}" stroke="${K.brownD}" stroke-width="2"/><circle cx="203.500" cy="104" r="9" fill="${K.tan}" stroke="${K.brownD}" stroke-width="2"/></g></g>
<path d="M40 112v64a90 26 0 0 0 180 0v-64z" fill="${K.red}"/>
<path d="M40 128l45 70 45-74 45 74 45-70" fill="none" stroke="${K.goldL}" stroke-width="4"/>
<ellipse cx="130" cy="176" rx="90" ry="26" fill="none" stroke="${K.gold}" stroke-width="8"/>
<ellipse cx="130" cy="112" rx="90" ry="26" fill="${K.cream}" stroke="${K.gold}" stroke-width="8"/>`, '북'),

  santa,
  rudolph,
};
