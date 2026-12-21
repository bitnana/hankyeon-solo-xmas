// 한켠 솔로 크리스마스 · TV(관리자) 화면
// 이 화면이 방(4자리 코드)을 열고, 휴대폰이 PeerJS로 붙는다. 게임 상태는 모두 여기(G)에 있다.
// 솔로력 점수는 자동으로 주지 않는다. 관리자가 순위판·게임 화면의 이름 옆 +5 / +10 / +15 / −5 버튼으로 직접 준다.
import { CONFIG, $, $$, esc, cleanText, checkItemsText, checkScoredText, checkBalanceText, CHECK_PTS, rankIndex, sizeClass, peerId, newPeer, keepAwake, letItSnow, flySanta } from './common.js';
import { ART } from './art.js';
import { NEXT_INFO } from './next.js';
import { relayListen, relayOk } from './relay.js';

const DEF = window.SOLO_CONTENT || { check: '', talk: '', balance: '', ranks: [{ emoji: '🌱', title: '솔로 인턴', need: 0 }] };
// v2: 솔로력 점수 100점제(직급 20 / 50 / 100점). v1은 스티커 개수(3 / 6 / 10장)라서 키를 올려 예전 저장값이 새 기준을 덮지 않게 한다.
const SAVE_KEY = 'solo-xmas-host-v2';
const OLD_SAVE_KEY = 'solo-xmas-host-v1';
const CONTENT_KEY = 'solo-xmas-content-v2'; // 관리자가 고친 문항·직급 기준(리셋·새 방에도 남는다)
const OLD_CONTENT_KEY = 'solo-xmas-content-v1';
const SAVE_MAX_AGE = 8 * 60 * 60 * 1000;
const SCORE_MAX = 999; // 100점(명예회장)을 넘어도 계속 쌓인다
const ADJ = [-5, 5, 10, 15]; // 관리자 점수 버튼. −5는 잘못 눌렀을 때 정정용
const DRUM_MS = 3800;
const PROMO_DELAY = 700; // 잘못 눌렀다가 바로 되돌린 경우 승진 연출이 뜨지 않게 잠깐 기다린다

const KINDS = {
  check: {
    title: '① 혼자 어디까지 해봤어?', unit: '문항', min: 1,
    check: (t) => checkScoredText(t, 30, 20), def: DEF.check,
    help: `한 줄에 하나씩 <b>항목 | 점수</b> 로 적어요. 예) 혼자 캠핑 | 15 · 점수를 안 적으면 ${CHECK_PTS.def}점(${CHECK_PTS.min}~${CHECK_PTS.max}점, ${CHECK_PTS.step}점 단위). 항목은 <b>30자까지</b>, 최대 20개.`,
  },
  talk: {
    title: '② 솔로력 뽐내는 토크', unit: '장', min: 1,
    check: (t) => checkItemsText(t, 60, 30), def: DEF.talk,
    help: '한 줄에 카드 한 장. 한 장은 <b>60자까지</b>, 최대 30장. TV에서 한 장씩 뽑아 보여 줘요.',
  },
  bal: {
    title: '③ 솔로 밸런스 게임', unit: '문항', min: 1,
    check: (t) => checkBalanceText(t, 20), def: DEF.balance,
    help: '한 줄에 하나씩 <b>A vs B</b> 로 적어요(한쪽 30자까지). 앞에 <b>상황: </b>을 붙이면 상황 설명으로 따로 보여요. 예) 영화표 2장: 혼자 두 번 보기 vs 엄마랑 보기',
  },
};
const GAMES = {
  check: { no: '①', emoji: '🧾', title: '혼자 어디까지 해봤어?', art: 'alone' },
  talk: { no: '②', emoji: '🎤', title: '솔로력 뽐내는 토크', art: 'talk' },
  bal: { no: '③', emoji: '⚖️', title: '솔로 밸런스 게임', art: 'balance' },
};

let G = null;
const conns = new Map(); // 참가자 id → PeerJS 연결
let peer = null;
let netOk = false;
let lastNextAt = 0;
let autoTimer = null;

const makeCode = () => String(1000 + Math.floor(Math.random() * 9000));
/** 리셋 회차 표시. 방을 새로 만들거나 '참가자 전체 리셋'을 할 때마다 새 값이 된다. */
const newEpoch = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

function freshState(code) {
  return {
    v: 2, code, nextId: 1,
    epoch: newEpoch(), // 휴대폰에 저장된 값과 다르면 그 휴대폰은 옛 기록을 지우고 처음부터 입장한다
    phase: 'lobby',
    sound: true,
    players: [], // { id, key, name, score(솔로력 점수), rank, connected }
    check: null, // { items, pts: [문항별 점수], stage: 'collect'|'reveal'|'done', answers: {id: [bool]}, idx, named: {i: true} }
    talk: null, // { cards, used: [i], cur, speaker, queue: [지원한 순서대로 id], told: 이 카드로 이야기한 횟수, votes: {id: 'y'|'n'}, result, spoke: {id: n} }
    bal: null, // { qs, idx, picks: {id: 'a'|'b'}, names, cands: [id], best: {id: 대상 id}, tally, hist: [] }
    award: null, // { until, winners: [id], top }
    started: false, // 게임을 한 번이라도 시작했는지
    next: { open: false, votes: {} }, // 2차 참여 투표: open = 휴대폰에 투표 화면을 띄우는 중, votes = { 참가자 id: 'yes'|'no' }
  };
}

function loadSaved() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (s && s.v === 2 && Date.now() - s.savedAt <= SAVE_MAX_AGE) return s;
  } catch { /* 아래에서 예전 저장값을 본다 */ }
  return loadOldSaved();
}
/**
 * 스티커 개수 시절(v1)에 저장된 방: 방 코드·회차·참가자(이름·열쇠)·2차 투표만 이어받는다.
 * 그래야 이미 입장한 휴대폰이 그대로 다시 붙는다. 점수는 0점부터, 하던 게임은 비운다.
 */
function loadOldSaved() {
  try {
    const o = JSON.parse(localStorage.getItem(OLD_SAVE_KEY) || 'null');
    localStorage.removeItem(OLD_SAVE_KEY);
    if (!o || o.v !== 1 || !/^\d{4}$/.test(o.code) || !Array.isArray(o.players) || Date.now() - o.savedAt > SAVE_MAX_AGE) return null;
    const s = freshState(o.code);
    if (o.epoch) s.epoch = String(o.epoch);
    s.nextId = Math.max(1, Number(o.nextId) || 1, ...o.players.map((p) => (Number(p.id) || 0) + 1));
    s.sound = o.sound !== false;
    s.started = !!o.started;
    if (o.next && typeof o.next === 'object') s.next = o.next;
    s.players = o.players.filter((p) => p && p.id && p.key && p.name).map((p) => ({ id: p.id, key: p.key, name: p.name, score: 0, rank: 0, connected: false }));
    return s;
  } catch {
    return null;
  }
}
function save() {
  try {
    G.savedAt = Date.now();
    localStorage.setItem(SAVE_KEY, JSON.stringify(G));
  } catch { /* 저장 공간이 없으면 넘어간다 */ }
}

const P = (id) => G.players.find((p) => p.id === id);
const connected = () => G.players.filter((p) => p.connected);
const gameOf = (phase = G.phase) => ({ chk: 'check', talk: 'talk', bal: 'bal', award: 'award' }[phase.split('-')[0]] || null);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** 2차 참여 투표를 한 사람인지. 투표도 기록이라서, 게임 시작 전 로비에서 잠깐 끊겨도(새로고침 등) 자리를 지우지 않는다. */
const hasNextVote = (p) => !!(G.next && G.next.votes && G.next.votes[p.id]);

// ───────────────────────── 문항·기준(관리자가 고칠 수 있다) ─────────────────────────
function loadCustom() {
  try {
    const raw = localStorage.getItem(CONTENT_KEY);
    if (raw) {
      const v = JSON.parse(raw);
      return v && typeof v === 'object' ? v : {};
    }
    // 예전(v1) 저장값에서는 토크 카드·밸런스 문항·"인정!" 기준만 이어받는다.
    // 직급 기준(3 / 6 / 10장)과 체크리스트(점수 없는 옛 목록)는 버리고 새 기본값(20 / 50 / 100점, 문항별 점수)을 쓴다.
    const o = JSON.parse(localStorage.getItem(OLD_CONTENT_KEY) || 'null');
    if (o && typeof o === 'object') return { talk: o.talk ?? null, bal: o.bal ?? null, talkNeed: o.talkNeed ?? null };
  } catch { /* 못 읽으면 기본값 */ }
  return {};
}
let custom = loadCustom();
const saveCustom = () => { try { localStorage.setItem(CONTENT_KEY, JSON.stringify(custom)); } catch { /* 무시 */ } };
saveCustom(); // 예전 저장값에서 이어받았으면 새 키로 한 번 적어 두고, 예전 키는 지운다
try { localStorage.removeItem(OLD_CONTENT_KEY); } catch { /* 무시 */ }
/** 관리자가 고쳐서 저장한 목록. 없거나 쓸 수 없으면 null(기본 목록을 쓴다). */
const customText = (kind) => (typeof custom[kind] === 'string' && KINDS[kind].check(custom[kind]).items.length >= KINDS[kind].min ? custom[kind] : null);
const textOf = (kind) => (customText(kind) ?? String(KINDS[kind].def || '')).trim();
const itemsOf = (kind) => KINDS[kind].check(textOf(kind)).items;
/** ① 체크리스트 문항별 점수(itemsOf('check')와 같은 순서) */
const checkPts = () => KINDS.check.check(textOf('check')).pts;

const DEF_NEEDS = DEF.ranks.slice(1).map((r) => r.need);
const validNeeds = (a) => Array.isArray(a) && a.length === DEF_NEEDS.length
  && a.every((n, i) => Number.isInteger(n) && n >= 1 && n <= SCORE_MAX && (i === 0 || n > a[i - 1]));
/** 직급 목록(필요한 솔로력 점수는 관리자가 고친 값이 있으면 그 값) */
function ranks() {
  const needs = validNeeds(custom.ranks) ? custom.ranks : DEF_NEEDS;
  return DEF.ranks.map((r, i) => ({ ...r, need: i ? needs[i - 1] : 0 }));
}
/** 토크 "인정!" 기준: 'half'(과반) 또는 관리자가 정한 사람 수 */
const talkNeedSetting = () => (Number.isInteger(custom.talkNeed) && custom.talkNeed >= 1 && custom.talkNeed <= 7 ? custom.talkNeed : 'half');
const needFor = (n) => {
  const s = talkNeedSetting();
  return s === 'half' ? Math.floor(n / 2) + 1 : Math.max(1, Math.min(s, n || 1));
};
const needLabel = () => (talkNeedSetting() === 'half' ? '과반' : `${talkNeedSetting()}명 이상`);

// ───────────────────────── 소리 ─────────────────────────
let actx = null;
function beep(freq, dur = 0.12, type = 'sine', vol = 0.14, when = 0) {
  if (!G.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const t = actx.currentTime + when;
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(actx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  } catch { /* 소리를 못 내도 게임은 계속 */ }
}
const sfx = {
  join: () => beep(660, 0.1),
  ok: () => { beep(784, 0.12); beep(1047, 0.2, 'sine', 0.14, 0.1); },
  plus: () => { beep(880, 0.08); beep(1320, 0.14, 'sine', 0.12, 0.07); },
  minus: () => beep(330, 0.12, 'triangle', 0.1),
  start: () => { beep(523, 0.1); beep(784, 0.18, 'sine', 0.14, 0.12); },
  reveal: () => { beep(523, 0.1); beep(659, 0.1, 'sine', 0.14, 0.1); beep(784, 0.25, 'sine', 0.14, 0.2); },
  card: () => { beep(392, 0.06, 'triangle'); beep(587, 0.12, 'triangle', 0.14, 0.06); },
  promo: () => [523, 659, 784, 1047, 1319].forEach((f, i) => beep(f, 0.24, 'triangle', 0.16, i * 0.11)),
  drum: () => { for (let i = 0; i < DRUM_MS / 70; i++) beep(i % 2 ? 98 : 123, 0.07, 'triangle', 0.05 + (i / (DRUM_MS / 70)) * 0.16, i * 0.07); },
  fanfare: () => [523, 523, 523, 698, 880, 784, 880, 1047].forEach((f, i) => beep(f, i > 4 ? 0.4 : 0.18, 'triangle', 0.17, i * 0.15)),
};

// ───────────────────────── 솔로력 점수·직급·승진 ─────────────────────────
const flash = {}; // 참가자 id → { d: 방금 바뀐 수, at }
let promoPending = [];
let promoQueue = [];
let promoTimer = null;
let promoHide = null;
const promoLog = []; // 지금까지의 승진(자동 테스트·점검용)

/**
 * 관리자가 솔로력 점수를 준다(+5 / +10 / +15) / 뺀다(−5). 0점 아래로는 내려가지 않고, 100점을 넘어도 계속 쌓인다.
 * 점수가 직급 기준을 넘으면 승진 연출이 뜬다.
 */
function adjust(id, d) {
  const p = P(id);
  if (!p || !Number.isInteger(d) || !d || Math.abs(d) > 100) return;
  const before = p.score;
  p.score = Math.max(0, Math.min(SCORE_MAX, before + d));
  if (p.score === before) return;
  const prev = flash[p.id] && Date.now() - flash[p.id].at < 1500 ? flash[p.id].d : 0;
  flash[p.id] = { d: prev + (p.score - before), at: Date.now() };
  const r = rankIndex(ranks(), p.score);
  if (r > p.rank) promoPending.push({ id: p.id, from: p.rank, to: r });
  p.rank = r;
  if (d > 0) sfx.plus(); else sfx.minus();
  clearTimeout(promoTimer);
  promoTimer = setTimeout(flushPromo, PROMO_DELAY);
  sync();
}

function flushPromo() {
  const byId = new Map();
  for (const x of promoPending) {
    const cur = byId.get(x.id);
    byId.set(x.id, cur ? { ...cur, to: Math.max(cur.to, x.to) } : { ...x });
  }
  promoPending = [];
  const R = ranks();
  // 그사이 다시 내려간 사람은 뺀다(잘못 눌렀다 되돌린 경우)
  const batch = [...byId.values()].map((x) => ({ ...x, p: P(x.id) })).filter((x) => x.p && x.p.rank > x.from)
    .map((x) => ({ id: x.id, name: x.p.name, from: R[x.from], to: R[x.p.rank], toIdx: x.p.rank }));
  if (!batch.length) return;
  for (const b of batch) {
    promoLog.push({ id: b.id, name: b.name, to: b.to.title, at: Date.now() });
    const p = P(b.id);
    if (p) send(p, { t: 'promo', emoji: b.to.emoji, title: b.to.title });
  }
  promoQueue.push(batch);
  showPromo();
}

function showPromo() {
  const el = $('#promo');
  if (!el.hidden || !promoQueue.length) return;
  const batch = promoQueue.shift();
  const bits = Array.from({ length: 44 }, (_, i) => `<i style="left:${(Math.random() * 100).toFixed(1)}%;--c:${['#c0392b', '#2e7d4f', '#f0b429', '#fff'][i % 4]};--d:${(Math.random() * 1.2).toFixed(2)}s;--r:${Math.floor(Math.random() * 360)}deg"></i>`).join('');
  el.innerHTML = `<div class="confetti" aria-hidden="true">${bits}</div>
    <div class="promo-box ${batch.length > 1 ? 'many' : ''} ${batch.length > 4 ? 'crowd' : ''}" data-act="promo-close">
      <div class="promo-medal">${ART.medal()}</div>
      <h2 class="promo-title">승진!</h2>
      <div class="promo-list">${batch.map((b) => `
        <div class="promo-row"><b class="promo-name">${esc(b.name)}</b>
          <span class="promo-from">${b.from.emoji} ${esc(b.from.title)}</span><span class="promo-arrow">▶</span>
          <span class="promo-to">${b.to.emoji} ${esc(b.to.title)}</span></div>`).join('')}</div>
      <p class="promo-clap">다 같이 박수! 👏</p>
    </div>`;
  el.hidden = false;
  sfx.promo();
  clearTimeout(promoHide);
  promoHide = setTimeout(hidePromo, batch.length > 1 ? 5200 : 4200);
}
function hidePromo() {
  clearTimeout(promoHide);
  $('#promo').hidden = true;
  showPromo();
}

/** 직급 기준이 바뀌면 조용히(연출 없이) 다시 계산한다. */
function recalcRanks() {
  const R = ranks();
  for (const p of G.players) p.rank = rankIndex(R, p.score);
}

// ───────────────────────── 통신 ─────────────────────────
function send(p, msg) {
  const c = conns.get(p.id);
  if (c && c.open) {
    try { c.send(msg); } catch { /* 끊긴 연결은 heartbeat가 정리한다 */ }
  }
}

// 예비 통로(js/relay.js): 직접 연결이 안 되는 휴대폰이 공개 중계 서버를 거쳐 들어온다. 방 코드가 바뀌면 다시 연다.
let relayHost = null;
let relayCode = '';
function openRelay() {
  if (relayCode === G.code && relayHost) return;
  try {
    if (relayHost) relayHost.close();
    relayHost = null;
    relayCode = G.code;
    if (relayOk()) relayHost = relayListen(G.code, onConnection);
  } catch (e) {
    console.warn('[relay]', e);
  }
}

function openPeer(attempt = 0) {
  openRelay();
  peer = newPeer(peerId(G.code));
  const mine = peer;
  peer.on('open', () => { netOk = true; renderNet(); });
  peer.on('connection', onConnection);
  peer.on('disconnected', () => {
    if (mine !== peer) return;
    netOk = false;
    renderNet();
  });
  peer.on('error', (err) => {
    if (mine !== peer) return;
    if (err.type === 'unavailable-id') {
      peer.destroy();
      const untouched = G.phase === 'lobby' && !G.players.length && !G.started;
      if (untouched && attempt >= 1) {
        G.code = makeCode(); // 다른 사람이 쓰는 번호면 새 번호로
        renderLobbyStatic();
        save();
        openPeer(0);
      } else if (attempt < 6) {
        setTimeout(() => openPeer(attempt + 1), 1500); // 새로고침 직후엔 예전 연결이 정리될 때까지 잠깐 걸린다
      } else {
        showBlocker('이 방이 다른 탭이나 창에서 이미 열려 있어요.', '그 창을 닫고 새로고침하거나, 새 방을 만들어 주세요.');
      }
    } else {
      console.warn('[peer]', err.type, err.message);
    }
  });
}

setInterval(() => {
  // 시그널링 서버와 끊기면 다시 붙는다(이미 연결된 참가자는 영향 없음).
  if (peer && peer.disconnected && !peer.destroyed) {
    try { peer.reconnect(); } catch { /* 다음 주기에 다시 */ }
  }
  const now = Date.now();
  for (const p of G.players) {
    if (!p.connected) continue;
    if (now - (p.lastSeen || 0) > 12000) dropConn(conns.get(p.id));
    else send(p, { t: 'ping' });
  }
}, 3000);

function onConnection(conn) {
  conn.on('data', (m) => {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'join') return onJoin(conn, m);
    const p = P(conn._pid);
    if (!p || conns.get(p.id) !== conn) return;
    p.lastSeen = Date.now();
    switch (m.t) {
      case 'pong': break;
      case 'check': onCheck(p, m); break;
      case 'tvote': onTalkVote(p, m); break;
      case 'tvol': onVolunteer(p, m); break;
      case 'bpick': onBalPick(p, m); break;
      case 'bbest': onBest(p, m); break;
      case 'next': onNextVote(p, m); break;
      default: break;
    }
  });
  conn.on('close', () => dropConn(conn));
  conn.on('error', () => dropConn(conn));
}

function dropConn(conn) {
  if (!conn || conn._dead) return;
  conn._dead = true;
  try { conn.close(); } catch { /* 이미 닫힘 */ }
  const p = P(conn._pid);
  if (!p || conns.get(p.id) !== conn) return;
  conns.delete(p.id);
  p.connected = false;
  // 게임을 시작하기 전 로비에서 점수 없이 나간 사람은 자리를 비운다.
  if (G.phase === 'lobby' && !G.started && !p.score && !hasNextVote(p)) removePlayer(p);
  sync();
  maybeAutoClose();
}

function removePlayer(p) {
  const c = conns.get(p.id);
  conns.delete(p.id);
  if (c) { c._dead = true; try { c.close(); } catch { /* 무시 */ } }
  G.players = G.players.filter((x) => x !== p);
  if (G.next && G.next.votes) delete G.next.votes[p.id];
  if (G.talk && Array.isArray(G.talk.queue)) G.talk.queue = G.talk.queue.filter((x) => x !== p.id);
}

function reject(conn, reason) {
  try { conn.send({ t: 'reject', reason }); } catch { /* 무시 */ }
  conn._dead = true;
  setTimeout(() => { try { conn.close(); } catch { /* 무시 */ } }, 600);
}

/** 휴대폰에게 "저장된 이름을 지우고 첫 화면으로" 를 알리고 연결을 닫는다. */
function sendReset(conn) {
  try { conn.send({ t: 'reset' }); } catch { /* 무시 */ }
  conn._dead = true;
  setTimeout(() => { try { conn.close(); } catch { /* 무시 */ } }, 1000);
}

/**
 * 참가자 전체 리셋: 참가자·솔로력 점수·직급·게임 기록을 모두 비우고 로비로 돌아간다.
 * 방 코드(QR)와 관리자가 고친 문항·직급 기준은 그대로 둔다.
 * 연결된 휴대폰은 바로 첫 화면으로 돌아가고, 꺼져 있던 휴대폰은 다시 붙을 때 회차(epoch)가 달라서 처음부터 입장한다.
 */
function resetAll() {
  for (const c of conns.values()) sendReset(c);
  conns.clear();
  clearTimeout(autoTimer);
  clearTimeout(promoTimer);
  promoPending = [];
  promoQueue = [];
  hidePromo();
  for (const k of Object.keys(flash)) delete flash[k];
  G = Object.assign(freshState(G.code), { sound: G.sound, nextId: G.nextId });
  $('#editor').hidden = true;
  sfx.start();
  sync();
}

function openConfirm() {
  const n = G.players.length;
  $('#cfSub').innerHTML = `${n ? `지금 참가자 <b>${n}명</b>의 점수와 기록이 사라져요. ` : ''}방 코드 <b>${esc(G.code)}</b>와 QR, 고쳐 둔 문항·직급 기준은 그대로예요.`;
  $('#confirm').hidden = false;
  $('#cfNo').focus(); // 엔터·스페이스바를 잘못 눌러도 취소가 되게
}
const closeConfirm = () => { $('#confirm').hidden = true; };

// ── 2차 안내·참여 투표("next?" 버튼) ──
// 창은 화면만 덮는다(게임 진행·타이머는 그대로). 투표를 시작하면 참가자 휴대폰에 2차 참여 화면이 뜨고, 마감하면 원래 화면으로 돌아간다.
let nextView = 'info'; // 창에 보이는 것: 'info' 안내 글 | 'result' 투표 결과
/** 예전에 저장된 상태에는 next가 없을 수 있어서 여기서 채운다. */
function nextState() {
  if (!G.next || typeof G.next !== 'object' || !G.next.votes || typeof G.next.votes !== 'object') G.next = { open: false, votes: {} };
  return G.next;
}
/** 지금 방에 있는 참가자를 참여 · 불참 · 아직 안 고름으로 나눈다. */
function nextTally() {
  const v = nextState().votes;
  return {
    yes: G.players.filter((p) => v[p.id] === 'yes'),
    no: G.players.filter((p) => v[p.id] === 'no'),
    wait: G.players.filter((p) => v[p.id] !== 'yes' && v[p.id] !== 'no'),
  };
}
function openNext() {
  nextView = 'info';
  $('#next2').hidden = false;
  renderNext();
  $('#nxClose').focus(); // 스페이스바·엔터를 눌러도 창만 닫히게
}
const closeNext = () => { $('#next2').hidden = true; };
function toggleNextVote() {
  const n = nextState();
  n.open = !n.open;
  sync();
}
function onNextVote(p, m) {
  const n = nextState();
  if (!n.open || (m.v !== 'yes' && m.v !== 'no') || n.votes[p.id] === m.v) return;
  n.votes[p.id] = m.v;
  sync();
}
function renderNext() {
  const n = nextState();
  const t = nextTally();
  const total = G.players.length;
  const done = t.yes.length + t.no.length;
  const btn = $('#nextBtn');
  const label = n.open ? `next? <small>투표 중 ${done}/${total}</small>` : 'next?';
  btn.classList.toggle('live', n.open);
  if (btn._html !== label) { btn._html = label; btn.innerHTML = label; }
  if ($('#next2').hidden) return;
  const names = (list) => list.map((p) => chip(p.name, p.connected ? '' : 'dim')).join('') || '<span class="nx-none">아직 없어요</span>';
  const col = (k, label2, list) => `<div class="nx-col ${k} ${list.length > 4 ? 'many' : ''}"><div class="nx-head"><span class="nx-label">${label2}</span><span class="nx-n"><b>${list.length}</b>명</span></div><div class="chips">${names(list)}</div></div>`;
  const body = nextView === 'result'
    ? `<h2 id="nxTitle">🍻 2차 참여 투표 결과</h2>
      <div class="nx-result">${col('yes', '참여 🙋', t.yes)}${col('no', '불참 👋', t.no)}${col('wait', '미응답', t.wait)}</div>`
    : `<h2 id="nxTitle">${esc(NEXT_INFO.title)}</h2>
      <p class="nx-sub">${esc(NEXT_INFO.sub)}</p>
      <p class="nx-note">${esc(NEXT_INFO.note)}</p>
      <ul class="nx-list">${NEXT_INFO.items.map(([k, v]) => `<li><b>${esc(k)}</b><span>${esc(v)}</span></li>`).join('')}</ul>`;
  const status = n.open ? (total ? `📱 휴대폰에서 투표 중 · <b>${done}/${total}명</b>이 골랐어요` : '📱 투표 중 · 아직 입장한 참가자가 없어요')
    : done ? `투표 마감 · 참여 <b>${t.yes.length}명</b> · 불참 <b>${t.no.length}명</b>`
      : '<b>투표 시작</b>을 누르면 참가자 휴대폰에 2차 참여 화면이 떠요';
  const html = `${body}
    <p class="nx-status ${n.open ? 'live' : ''}">${status}</p>
    <div class="nx-actions">
      <button class="btn ${n.open ? 'nx-stop' : 'btn-primary'}" data-act="next-vote">${n.open ? '투표 마감 ⏹' : done ? '📱 투표 다시 열기' : '📱 투표 시작'}</button>
      <button class="btn nx-view" data-act="next-view">${nextView === 'result' ? '← 안내 보기' : '📊 결과 보기'}</button>
    </div>`;
  const el = $('#nxBody');
  if (el._html !== html) { el._html = html; el.innerHTML = html; }
}

function onJoin(conn, m) {
  const name = cleanText(m.name, 8);
  const key = String(m.key || '').slice(0, 64);
  if (!name || key.length < 8) return reject(conn, 'bad');
  // 리셋 전(또는 예전 방)의 기록으로 다시 붙으려는 휴대폰은 받지 않는다. 저장값을 지우고 이름부터 다시 들어오게 한다.
  if (m.epoch && m.epoch !== G.epoch) return sendReset(conn);

  let p = G.players.find((x) => x.key === key);
  const sameName = G.players.find((x) => x.name === name && x !== p);
  if (p) {
    if (!sameName) p.name = name;
  } else if (sameName) {
    // 같은 이름으로 다시 들어오면(이전 접속이 끊긴 상태일 때) 점수와 직급을 이어받는다.
    if (sameName.connected) return reject(conn, 'name');
    p = sameName;
    p.key = key;
  } else {
    if (G.players.length >= CONFIG.maxPlayers) {
      const gone = G.players.find((x) => !x.connected && !x.score);
      if (!gone) return reject(conn, 'full');
      removePlayer(gone);
    }
    p = { id: G.nextId++, key, name, score: 0, rank: 0, connected: false };
    G.players.push(p);
    sfx.join();
  }

  const old = conns.get(p.id);
  if (old && old !== conn) {
    try { old.send({ t: 'replaced' }); } catch { /* 무시 */ }
    old._dead = true;
    setTimeout(() => { try { old.close(); } catch { /* 무시 */ } }, 300);
  }
  conns.set(p.id, conn);
  conn._pid = p.id;
  p.connected = true;
  p.lastSeen = Date.now();
  send(p, { t: 'joined', id: p.id, name: p.name, epoch: G.epoch });
  sync();
}

// ───────────────────────── 게임 공통 ─────────────────────────
function begin() {
  G.started = true;
  sfx.start();
  sync();
}

function startGame(kind) {
  if (G.phase !== 'lobby') return;
  if (kind === 'check') startCheck();
  else if (kind === 'talk') startTalk();
  else if (kind === 'bal') startBal();
  else if (kind === 'award') startAward();
  // 2차 투표를 열어 둔 채 새 게임을 시작하면 휴대폰이 투표 화면에 묶이지 않게 마감한다
  if (G.phase !== 'lobby' && G.next && G.next.open) { G.next.open = false; sync(); }
}

/** 로비로 돌아간다. 하던 게임은 그대로 남아 있어서, 같은 게임을 다시 누르면 이어서 한다. */
function toLobby() {
  clearTimeout(autoTimer);
  const ph = G.phase;
  if (ph === 'lobby') return;
  if (ph.startsWith('talk-') && G.talk) {
    if (ph === 'talk-result') { G.talk.cur = null; G.talk.queue = []; }
    G.talk.speaker = null;
    G.talk.votes = {};
    G.talk.result = null;
  }
  if (ph.startsWith('bal-') && G.bal) {
    if (ph === 'bal-bestres') balAdvance();
    G.bal.best = {};
    G.bal.tally = null;
  }
  if (ph.startsWith('chk-') && G.check && ph === 'chk-sum') G.check.stage = 'done';
  G.award = null;
  G.phase = 'lobby';
  sync();
}

/** 모두 눌렀으면 잠깐 뒤 자동으로 마감한다. */
function maybeAutoClose() {
  clearTimeout(autoTimer);
  if (G.phase === 'talk-vote') {
    const el = talkVoters();
    if (el.length && el.every((p) => G.talk.votes[p.id])) autoTimer = setTimeout(() => { if (G.phase === 'talk-vote') closeTalkVote(); }, 900);
  } else if (G.phase === 'bal-best') {
    const el = bestVoters();
    if (el.length && el.every((p) => G.bal.best[p.id])) autoTimer = setTimeout(() => { if (G.phase === 'bal-best') closeBest(); }, 900);
  }
}

// ───────────────────────── ① 혼자 어디까지 해봤어? ─────────────────────────
function startCheck() {
  const items = itemsOf('check');
  const c = G.check;
  if (c && same(c.items, items)) {
    c.pts = checkPts(); // 문항은 그대로고 점수만 고쳤으면 체크는 두고 점수만 바꾼다
    // 하던 데서 이어서: 체크 중이면 체크 화면, 결과를 보던 중이면 결과 화면
    if (c.stage === 'done') { c.stage = 'reveal'; c.idx = 0; }
    G.phase = c.stage === 'collect' ? 'chk-collect' : 'chk-reveal';
    return begin();
  }
  G.check = { items, pts: checkPts(), stage: 'collect', answers: {}, idx: 0, named: {} };
  G.phase = 'chk-collect';
  begin();
}

function redoCheck() {
  if (!confirm('모두의 체크를 지우고 처음부터 다시 체크할까요?')) return;
  G.check = { items: itemsOf('check'), pts: checkPts(), stage: 'collect', answers: {}, idx: 0, named: {} };
  G.phase = 'chk-collect';
  begin();
}

function onCheck(p, m) {
  const c = G.check;
  if (G.phase !== 'chk-collect' || !c || !Array.isArray(m.list) || m.list.length !== c.items.length) return;
  const first = !c.answers[p.id];
  c.answers[p.id] = m.list.map((x) => !!x);
  if (first) sfx.ok();
  sync();
}

const checkSubmitted = () => G.players.filter((p) => G.check.answers[p.id]);
/** i번 문항을 해 본 사람들 */
const checkDid = (i) => G.players.filter((p) => (G.check.answers[p.id] || [])[i]);
const checkTotal = (p) => (G.check.answers[p.id] || []).filter(Boolean).length;
/** i번 문항의 점수 */
const checkPt = (i) => (G.check.pts && G.check.pts[i]) || CHECK_PTS.def;
/** 체크한 문항의 점수 합계(관리자가 준 점수를 맞춰 볼 때 쓰는 참고 값) */
const checkSum = (p) => (G.check.answers[p.id] || []).reduce((n, on, i) => n + (on ? checkPt(i) : 0), 0);

function closeCheck() {
  if (!checkSubmitted().length) return tvToast('아직 아무도 제출하지 않았어요.');
  G.check.stage = 'reveal';
  G.check.idx = 0;
  G.phase = 'chk-reveal';
  sfx.reveal();
  sync();
}

function checkMove(d) {
  const c = G.check;
  if (G.phase === 'chk-sum' && d < 0) { G.phase = 'chk-reveal'; c.idx = c.items.length - 1; return sync(); }
  if (G.phase !== 'chk-reveal') return;
  const next = c.idx + d;
  if (next < 0) return;
  if (next >= c.items.length) { G.phase = 'chk-sum'; c.stage = 'done'; sfx.reveal(); return sync(); }
  c.idx = next;
  sfx.card();
  sync();
}

function toggleCheckNames() {
  if (G.phase !== 'chk-reveal') return;
  const c = G.check;
  c.named[c.idx] = !c.named[c.idx];
  if (c.named[c.idx]) sfx.reveal();
  sync();
}

// ───────────────────────── ② 솔로력 뽐내는 토크 ─────────────────────────
// 말하는 사람은 지원자다: 휴대폰의 "🙋 제가 얘기할게요" → TV에 지원한 순서대로 이름 → 관리자가 이름을 눌러 "지금 이야기하는 사람"으로 지정한다.
const TALK_VOL_PHASES = ['talk-card', 'talk-speak', 'talk-result']; // 휴대폰에서 지원(취소)할 수 있는 단계
let talkManual = false; // 말로 지원한 사람을 직접 지정하는 목록을 펼쳤는지(TV 화면에서만 쓰는 값)

function startTalk() {
  const cards = itemsOf('talk');
  if (!G.talk || !same(G.talk.cards, cards)) G.talk = { cards, used: [], cur: null, speaker: null, queue: [], told: 0, votes: {}, result: null, spoke: {} };
  const t = G.talk;
  if (!Array.isArray(t.queue)) t.queue = [];
  t.speaker = null;
  t.votes = {};
  t.result = null;
  talkManual = false;
  G.phase = t.cur === null ? 'talk-deck' : 'talk-card';
  begin();
}

const talkLeft = () => G.talk.cards.map((_, i) => i).filter((i) => !G.talk.used.includes(i));
/** 지금 카드에 지원한 사람들(지원한 순서) */
const talkQueue = () => G.talk.queue.map(P).filter(Boolean);
/** "인정!" 투표를 할 수 있는 사람: 말한 사람을 뺀, 연결된 참가자 */
const talkVoters = () => connected().filter((p) => p.id !== G.talk.speaker);

/** 카드 뽑기: 누른 카드를, 누른 카드가 없으면(아무거나 뽑기) 남은 카드 중 하나를 뽑는다. 사람은 여기서 고르지 않는다. */
function drawCard(i) {
  if (G.phase !== 'talk-deck') return;
  const left = talkLeft();
  if (!left.length) return;
  const pick = left.includes(i) ? i : left[Math.floor(Math.random() * left.length)];
  const t = G.talk;
  t.cur = pick;
  t.used.push(pick);
  t.speaker = null;
  t.queue = [];
  t.told = 0;
  talkManual = false;
  G.phase = 'talk-card';
  sfx.card();
  sync();
}

function reshuffleTalk() {
  if (G.phase !== 'talk-deck') return;
  G.talk.used = [];
  sfx.card();
  sync();
}

/** 휴대폰의 "🙋 제가 얘기할게요"(on) / 지원 취소(off). 지금 이야기하는 사람은 지원 목록에 넣지 않는다. */
function onVolunteer(p, m) {
  const t = G.talk;
  if (!t || !TALK_VOL_PHASES.includes(G.phase)) return;
  const at = t.queue.indexOf(p.id);
  if (m.on && at < 0 && t.speaker !== p.id) {
    t.queue.push(p.id);
    sfx.ok();
  } else if (!m.on && at >= 0) {
    t.queue.splice(at, 1);
  } else {
    return;
  }
  sync();
}

/** 지금 이야기하는 사람이 이야기를 한 번 마쳤다고 적는다. */
function talkTold() {
  const t = G.talk;
  if (!P(t.speaker)) return;
  t.spoke[t.speaker] = (t.spoke[t.speaker] || 0) + 1;
  t.told = (t.told || 0) + 1;
}

/**
 * 관리자가 이름을 눌러 "지금 이야기하는 사람"으로 지정한다.
 * 앞사람이 이야기하는 중에 다음 사람 이름을 누르면, 앞사람은 이야기를 마친 것으로 친다.
 */
function pickSpeaker(id) {
  if (!TALK_VOL_PHASES.includes(G.phase)) return;
  const t = G.talk;
  const p = P(id);
  if (!p || p.id === t.speaker) return;
  if (!p.connected) return tvToast(`${p.name} 님은 지금 연결이 끊겨 있어요.`);
  if (G.phase === 'talk-speak') talkTold();
  t.queue = t.queue.filter((x) => x !== p.id);
  t.speaker = p.id;
  t.votes = {};
  t.result = null;
  talkManual = false;
  G.phase = 'talk-speak';
  sfx.ok();
  sync();
}

/** 지정 취소(이름을 잘못 눌렀을 때): 그 사람은 지원 목록 맨 앞으로 돌아간다. */
function unpickSpeaker() {
  if (G.phase !== 'talk-speak') return;
  const t = G.talk;
  if (P(t.speaker)) t.queue.unshift(t.speaker);
  t.speaker = null;
  G.phase = 'talk-card';
  sync();
}

/** 이야기 끝(인정 투표 없이): 같은 카드로 다음 지원자를 받는다. */
function talkDone() {
  if (G.phase !== 'talk-speak') return;
  talkTold();
  G.talk.speaker = null;
  G.phase = 'talk-card';
  sync();
}

/** 카드 화면의 "다음": 지원자가 있으면 맨 앞 사람을 지정한다. 없으면, 이미 누가 이야기한 카드일 때만 다음 카드로 간다. */
function talkCardNext() {
  const first = talkQueue().find((p) => p.connected);
  if (first) return pickSpeaker(first.id);
  if (G.talk.told) return talkNext();
  return tvToast('아직 지원자가 없어요. 휴대폰의 🙋 버튼을 눌러 주세요.');
}

function startTalkVote() {
  if (G.phase !== 'talk-speak') return;
  if (!talkVoters().length) return tvToast('투표할 사람이 없어요. (말한 사람 말고 한 명 이상 필요)');
  G.talk.votes = {};
  G.phase = 'talk-vote';
  sfx.start();
  sync();
}

function onTalkVote(p, m) {
  if (G.phase !== 'talk-vote' || p.id === G.talk.speaker) return;
  G.talk.votes[p.id] = m.v === 'y' ? 'y' : 'n';
  sync();
  maybeAutoClose();
}

/** 지금까지의 "인정!" 수와 기준. 점수는 주지 않는다(관리자가 결과를 보고 직접 준다). */
function talkCount() {
  const t = G.talk;
  const ids = new Set([...talkVoters().map((p) => p.id), ...Object.keys(t.votes).map(Number)]);
  ids.delete(t.speaker);
  const yes = Object.entries(t.votes).filter(([id, v]) => v === 'y' && Number(id) !== t.speaker).length;
  const n = ids.size;
  const need = needFor(n);
  return { yes, n, need, voted: Object.keys(t.votes).length, ok: yes >= need };
}

function closeTalkVote() {
  if (G.phase !== 'talk-vote') return;
  clearTimeout(autoTimer);
  const t = G.talk;
  t.result = talkCount();
  talkTold();
  G.phase = 'talk-result';
  if (t.result.ok) sfx.reveal(); else sfx.minus();
  sync();
}

/** 같은 카드로 다음 사람(지원 목록은 그대로 둔다) */
function talkAgain() {
  if (G.phase !== 'talk-result') return;
  G.talk.speaker = null;
  G.talk.votes = {};
  G.talk.result = null;
  G.phase = 'talk-card';
  sync();
}

/** 카드 더미로 돌아간다(다음 카드 뽑기). 지원 목록은 카드마다 새로 받는다. */
function talkNext() {
  if (!['talk-result', 'talk-card'].includes(G.phase)) return;
  const t = G.talk;
  t.cur = null;
  t.speaker = null;
  t.queue = [];
  t.told = 0;
  t.votes = {};
  t.result = null;
  talkManual = false;
  G.phase = 'talk-deck';
  sync();
}

// ───────────────────────── ③ 솔로 밸런스 게임 ─────────────────────────
function startBal() {
  const qs = itemsOf('bal');
  if (!G.bal || !same(G.bal.qs, qs) || G.bal.idx >= G.bal.qs.length) G.bal = { qs, idx: 0, picks: {}, names: false, cands: [], best: {}, tally: null, hist: [] };
  G.bal.names = false;
  G.bal.best = {};
  G.bal.tally = null;
  G.phase = 'bal-pick';
  begin();
}

function onBalPick(p, m) {
  if (G.phase !== 'bal-pick' || (m.v !== 'a' && m.v !== 'b')) return;
  G.bal.picks[p.id] = m.v;
  sync();
}

const balPicked = (v) => G.players.filter((p) => G.bal.picks[p.id] === v);

function revealBal() {
  if (G.phase !== 'bal-pick') return;
  if (!Object.keys(G.bal.picks).length) return tvToast('아직 아무도 고르지 않았어요.');
  G.bal.names = false;
  G.phase = 'bal-show';
  sfx.reveal();
  sync();
}

function toggleBalNames() {
  if (G.phase !== 'bal-show') return;
  G.bal.names = !G.bal.names;
  sync();
}

/** 베스트 답변 후보: 이 문항에서 답을 고른 사람 */
const bestCands = () => G.players.filter((p) => G.bal.picks[p.id]);
/** 베스트 답변 투표를 할 수 있는 사람: 자기 말고 고를 후보가 있는, 연결된 참가자 */
const bestVoters = () => connected().filter((p) => G.bal.cands.some((id) => id !== p.id));

function startBest() {
  if (G.phase !== 'bal-show') return;
  const cands = bestCands();
  if (cands.length < 2) return tvToast('답을 고른 사람이 2명 이상이어야 베스트 답변을 뽑을 수 있어요.');
  G.bal.cands = cands.map((p) => p.id);
  G.bal.best = {};
  G.bal.tally = null;
  G.phase = 'bal-best';
  sfx.start();
  sync();
}

function onBest(p, m) {
  const b = G.bal;
  const id = Number(m.id);
  // 자기 자신에게는 투표할 수 없다.
  if (G.phase !== 'bal-best' || id === p.id || !b.cands.includes(id)) return;
  b.best[p.id] = id;
  sync();
  maybeAutoClose();
}

/** 득표 결과만 보여 준다. 점수는 주지 않는다(관리자가 결과를 보고 직접 준다). */
function closeBest() {
  if (G.phase !== 'bal-best') return;
  clearTimeout(autoTimer);
  const b = G.bal;
  const count = {};
  for (const [voter, id] of Object.entries(b.best)) if (Number(voter) !== id) count[id] = (count[id] || 0) + 1;
  const rows = b.cands.map((id) => ({ id, n: count[id] || 0 })).sort((x, y) => y.n - x.n || x.id - y.id);
  const top = rows.length ? rows[0].n : 0;
  b.tally = { rows, top, winners: top > 0 ? rows.filter((r) => r.n === top).map((r) => r.id) : [] };
  b.hist.push({ idx: b.idx, winners: b.tally.winners.map((id) => (P(id) ? P(id).name : '?')), top });
  G.phase = 'bal-bestres';
  sfx.reveal();
  sync();
}

function balAdvance() {
  const b = G.bal;
  b.idx++;
  b.picks = {};
  b.names = false;
  b.cands = [];
  b.best = {};
  b.tally = null;
}

function balNext() {
  if (!['bal-bestres', 'bal-show'].includes(G.phase)) return;
  balAdvance();
  G.phase = G.bal.idx >= G.bal.qs.length ? 'bal-sum' : 'bal-pick';
  sfx.card();
  sync();
}

// ───────────────────────── 시상식 ─────────────────────────
function startAward() {
  if (!G.players.length) return tvToast('참가자가 없어요.');
  G.award = { until: null, winners: null, top: 0 };
  G.phase = 'award-ready';
  begin();
}

function startDrum() {
  if (G.phase !== 'award-ready') return;
  G.award.until = Date.now() + DRUM_MS;
  G.phase = 'award-drum';
  sfx.drum();
  sync();
}

/** 솔로력 점수 1등 공개. 동점이면 동점자 모두. */
function showWinner() {
  if (G.phase !== 'award-drum') return;
  const top = Math.max(0, ...G.players.map((p) => p.score));
  G.award.top = top;
  G.award.winners = G.players.filter((p) => p.score === top).map((p) => p.id);
  G.phase = 'award-show';
  sfx.fanfare();
  sync();
}

function hostNext() {
  if (Date.now() - lastNextAt < 350) return; // 연타 방지
  lastNextAt = Date.now();
  switch (G.phase) {
    case 'chk-collect': return closeCheck();
    case 'chk-reveal': return checkMove(1);
    case 'talk-deck': return talkLeft().length ? drawCard() : toLobby();
    case 'talk-card': return talkCardNext();
    case 'talk-speak': return startTalkVote();
    case 'talk-vote': return closeTalkVote();
    case 'talk-result': return talkQueue().length ? talkAgain() : talkNext();
    case 'bal-pick': return revealBal();
    case 'bal-show': return startBest();
    case 'bal-best': return closeBest();
    case 'bal-bestres': return balNext();
    case 'award-ready': return startDrum();
    case 'chk-sum': case 'bal-sum': case 'award-show': return toLobby();
    default: return undefined;
  }
}

// ───────────────────────── 휴대폰에 보내는 상태 ─────────────────────────
function itemFor(p) {
  const ph = G.phase;
  const nm = (id) => (P(id) ? P(id).name : '');
  if (ph.startsWith('chk-')) {
    const c = G.check;
    const mine = c.answers[p.id] || null;
    if (ph === 'chk-collect') return { items: c.items, mine, nSub: checkSubmitted().length, nAll: G.players.length };
    if (ph === 'chk-reveal') {
      const did = checkDid(c.idx);
      return { n: c.idx + 1, total: c.items.length, text: c.items[c.idx], pt: checkPt(c.idx), did: mine ? !!mine[c.idx] : null, count: did.length, names: c.named[c.idx] ? did.map((x) => x.name) : null };
    }
    return { mine: mine ? checkTotal(p) : null, total: c.items.length, sum: mine ? checkSum(p) : 0 };
  }
  if (ph.startsWith('talk-')) {
    const t = G.talk;
    const base = { text: t.cur === null ? '' : t.cards[t.cur], left: talkLeft().length, total: t.cards.length };
    if (ph === 'talk-deck') return base;
    // vol: 내가 몇 번째 지원자인지(지원하지 않았으면 0), nVol: 지금 지원자 수
    const queue = talkQueue();
    Object.assign(base, { vol: queue.findIndex((x) => x.id === p.id) + 1, nVol: queue.length, speaker: nm(t.speaker), isSpeaker: t.speaker === p.id });
    if (ph === 'talk-card' || ph === 'talk-speak') return base;
    if (ph === 'talk-vote') return Object.assign(base, { my: t.votes[p.id] || null });
    return Object.assign(base, { yes: t.result.yes, n: t.result.n, need: t.result.need, ok: t.result.ok });
  }
  if (ph.startsWith('bal-')) {
    const b = G.bal;
    if (ph === 'bal-sum') return { total: b.qs.length };
    const q = b.qs[b.idx];
    const base = { n: b.idx + 1, total: b.qs.length, topic: q.topic, a: q.a, b: q.b, my: b.picks[p.id] || null };
    if (ph === 'bal-pick') return base;
    Object.assign(base, { ca: balPicked('a').length, cb: balPicked('b').length });
    if (ph === 'bal-show') return base;
    if (ph === 'bal-best') {
      // 자기 자신은 후보에서 뺀다
      return Object.assign(base, { cands: b.cands.filter((id) => id !== p.id).map((id) => ({ id, name: nm(id), v: b.picks[id] })), vote: b.best[p.id] || null });
    }
    return Object.assign(base, { rows: b.tally.rows.map((r) => ({ name: nm(r.id), n: r.n, v: b.picks[r.id], win: b.tally.winners.includes(r.id), me: r.id === p.id })) });
  }
  if (ph === 'award-show') {
    const a = G.award;
    return { winners: a.winners.map(nm), isWinner: a.winners.includes(p.id), top: a.top };
  }
  return null;
}

function stateFor(p) {
  const R = ranks();
  const s = {
    t: 'state',
    code: G.code,
    phase: G.phase,
    you: { id: p.id, name: p.name, score: p.score, rank: p.rank },
    ranks: R,
    players: G.players.map((x) => ({ id: x.id, name: x.name, on: x.connected, score: x.score, rank: x.rank })),
    q: itemFor(p),
  };
  // 2차 참여 투표가 열려 있는 동안에만 보낸다(휴대폰은 이 값이 있으면 2차 참여 화면을 띄운다).
  if (G.next && G.next.open) s.next = { my: G.next.votes[p.id] || null };
  return s;
}

/** 상태가 바뀔 때마다 부른다: 저장 → TV 다시 그리기 → 참가자에게 전송 */
function sync() {
  save();
  render();
  for (const p of G.players) if (p.connected) send(p, stateFor(p));
}

// ───────────────────────── TV 그리기 ─────────────────────────
function qrSvg(text) {
  const qr = window.qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 2},${r + 2}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n + 4} ${n + 4}" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" role="img" aria-label="참가 QR"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#173428"/></svg>`;
}

function joinUrl() {
  const u = new URL('play.html', location.href);
  u.search = '?room=' + G.code;
  u.hash = '';
  return u.href;
}

function renderLobbyStatic() {
  const url = joinUrl();
  $('#qr').innerHTML = qrSvg(url);
  $('#code').textContent = G.code;
  $('#chipCode').textContent = G.code;
  $('#joinUrl').textContent = url.replace(/^https?:\/\//, '');
  $('#lobbyArt').innerHTML = ART.squad();
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  $('#localWarn').hidden = !local;
  if (local) $('#localWarn').textContent = '⚠️ 지금 주소(localhost)는 이 컴퓨터에서만 열려요. 휴대폰으로 들어오려면 GitHub Pages 주소로 이 페이지를 여세요.';
}

/** 솔로력 점수 표시: 빨간 '솔' 딱지 + 숫자 + 점 */
const stk = (n) => `<span class="stk-n"><i class="stk" aria-hidden="true"></i><span>${n}<small>점</small></span></span>`;
const adjBtn = (p, d, rec) => `<button class="adj ${d > 0 ? 'plus' : 'minus'}${rec ? ' rec' : ''}" data-act="adj" data-id="${p.id}" data-d="${d}" aria-label="${esc(p.name)} 솔로력 ${Math.abs(d)}점 ${d > 0 ? '주기' : '빼기'}">${d > 0 ? '+' : '−'}${Math.abs(d)}</button>`;
/** 관리자 점수 버튼 묶음. ds: 보여 줄 버튼(기본 −5 / +5 / +10 / +15), rec: 이 화면에서 줄 점수(금테로 강조) */
const adjBtns = (p, ds = ADJ, rec = 0) => ds.map((d) => adjBtn(p, d, d === rec)).join('');
/** 이름 + 솔로력 점수 + 관리자용 점수 버튼. 게임 화면에서도 바로 점수를 줄 수 있다(순위판에는 네 버튼이 늘 있다). */
function adjChip(p, cls = '', ds = ADJ, rec = 0) {
  return `<span class="achip ${cls} ${p.connected ? '' : 'off'}" data-pid="${p.id}"><b>${esc(p.name)}</b>${stk(p.score)}${adjBtns(p, ds, rec)}</span>`;
}
const chip = (name, cls = '') => `<span class="chip ${cls}">${esc(name)}</span>`;

function lobbyGameInfo(kind) {
  if (kind === 'check') {
    const c = G.check;
    const n = itemsOf('check').length;
    if (!c) return `문항 ${n}개`;
    if (c.stage === 'collect') return `체크 중 · 제출 ${checkSubmitted().length}명`;
    return c.stage === 'done' ? '완료 ✓ · 결과 다시 보기' : `결과 보는 중 ${c.idx + 1}/${c.items.length}`;
  }
  if (kind === 'talk') {
    const t = G.talk;
    const n = itemsOf('talk').length;
    return t && same(t.cards, itemsOf('talk')) ? `카드 ${t.used.length}/${t.cards.length}장 사용` : `카드 ${n}장`;
  }
  if (kind === 'bal') {
    const b = G.bal;
    const n = itemsOf('bal').length;
    if (!b || !same(b.qs, itemsOf('bal'))) return `문항 ${n}개`;
    return b.idx >= b.qs.length ? '완료 ✓ · 처음부터 다시' : b.idx ? `${b.idx}/${b.qs.length} 문항 진행` : `문항 ${n}개`;
  }
  return '솔로력 1등 발표';
}

function renderLobby() {
  const on = connected().length;
  const R0 = ranks();
  $('#lobbyNote').innerHTML = `모두 <b>🌱 솔로 인턴</b>으로 시작! 솔로력 점수를 쌓으면 승진 · <b>${R0[R0.length - 1].need}점</b>이면 ${R0[R0.length - 1].emoji} 명예회장`;
  $('#gameBtns').innerHTML = Object.entries(GAMES).map(([k, g]) => `
    <button class="btn btn-game" data-act="start-game" data-v="${k}" ${on ? '' : 'disabled'}>
      <span class="bg-no">${g.no}</span><span class="bg-text"><b>${g.title}</b><small>${lobbyGameInfo(k)}</small></span></button>`).join('')
    + `<button class="btn btn-game btn-award" data-act="start-game" data-v="award" ${G.players.length ? '' : 'disabled'}>
      <span class="bg-no">🏆</span><span class="bg-text"><b>시상식</b><small>${lobbyGameInfo('award')}</small></span></button>`;
  const edited = ['check', 'talk', 'bal'].some((k) => customText(k)) || validNeeds(custom.ranks) || talkNeedSetting() !== 'half';
  $('#editBtn').classList.toggle('custom', edited);
  $('#editBtn').innerHTML = `✏️ 문항·기준 편집${edited ? ' <small>직접 고침</small>' : ''}`;
}

/** "부장까지 12점"처럼 짧게 쓰는 직급 이름(앞의 '솔로'는 뗀다) */
const shortTitle = (r) => String(r.title).replace(/^솔로\s*/, '');

/** 솔로력 순위판: 점수 높은 순. 사람마다 직급 · 다음 직급까지 남은 점수 · 진행 바 · 점수 버튼. 순서가 바뀌면 자리가 스르륵 바뀐다. */
function renderBoard() {
  const box = $('#boardList');
  const R = ranks();
  const before = new Map($$('li[data-pid]', box).map((el) => [el.dataset.pid, el.getBoundingClientRect().top]));
  const list = [...G.players].sort((a, b) => b.score - a.score || a.id - b.id);
  const top = Math.max(0, ...G.players.map((p) => p.score));
  const lobby = G.phase === 'lobby';
  const html = list.map((p) => {
    const r = R[p.rank] || R[0];
    const next = R[p.rank + 1];
    const f = flash[p.id] && Date.now() - flash[p.id].at < 2200 ? flash[p.id].d : 0;
    const pct = next ? Math.max(0, Math.min(100, Math.round(((p.score - r.need) / (next.need - r.need)) * 100))) : 100;
    const goal = !p.connected ? ' · 끊김' : next ? ` <i>· ${esc(shortTitle(next))}까지 ${next.need - p.score}점</i>` : ' <i>· 최고 직급 👏</i>';
    return `<li data-pid="${p.id}" class="${p.connected ? '' : 'off'} ${top > 0 && p.score === top ? 'lead' : ''} r${p.rank}">
      <span class="bd-emoji" title="${esc(r.title)}">${r.emoji}</span>
      <b class="bd-name">${esc(p.name)}</b>
      <span class="bd-n">${stk(p.score)}</span>
      <small class="bd-rank">${esc(r.title)}${goal}</small>
      <span class="bd-adj">${adjBtns(p)}</span>
      <span class="bd-bar ${next ? '' : 'max'}" aria-hidden="true"><i style="width:${pct}%"></i></span>
      ${f ? `<span class="bd-gain ${f > 0 ? 'up' : 'down'}">${f > 0 ? '+' : ''}${f}</span>` : ''}
      ${lobby ? `<button class="bd-kick" data-act="kick" data-id="${p.id}" title="내보내기" aria-label="${esc(p.name)} 내보내기">✕</button>` : ''}
    </li>`;
  }).join('') || '<li class="bd-empty">아직 아무도 없어요.<br>QR을 찍고 들어와 주세요 🎅</li>';
  if (box._html !== html) {
    box._html = html;
    box.innerHTML = html;
    for (const el of $$('li[data-pid]', box)) {
      const was = before.get(el.dataset.pid);
      if (was === undefined) { el.classList.add('new'); continue; }
      const dy = was - el.getBoundingClientRect().top;
      if (Math.abs(dy) > 1 && el.animate) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
    }
  }
  $('#playerCount').textContent = `${G.players.length}/${CONFIG.maxPlayers}명`;
  $('#rankKey').innerHTML = R.map((r) => `<span><b>${r.emoji}</b>${r.need}</span>`).join('<i>›</i>') + '<i>점</i>';
}

function qHead(label, title, count = '', cls = '') {
  return `<div class="q-head"><span class="q-no">${label}</span><span class="q-title">${title}</span>${count ? `<span class="q-count ${cls}">${count}</span>` : ''}</div>`;
}
// 점수 기준(게임 화면 아래 한 줄). 점수는 진행자가 이름 옆 버튼으로 준다.
const HINT = {
  check: (pt) => `<p class="adj-hint">해 본 사람에게 이름 옆 <b>+${pt}</b> · 잘못 눌렀으면 <b>−5</b></p>`,
  sum: '<p class="adj-hint">① 문항마다 <b>5 · 10 · 15점</b> · 막대의 점수는 체크한 문항 합계(참고)</p>',
  talk: '<p class="adj-hint">② 썰 하나 이야기하면 <b>+10</b> · 다 같이 “인정!”이면 <b>+10</b> 더</p>',
  bal: '<p class="adj-hint">③ 그 판 베스트 답변 <b>+10</b></p>',
};

function viewCheckCollect() {
  const c = G.check;
  const sub = checkSubmitted();
  const wait = connected().filter((p) => !c.answers[p.id]);
  return `${qHead('① 혼자 어디까지 해봤어?', '휴대폰에서 <b>해 본 것</b>을 모두 체크!', `제출 ${sub.length}/${G.players.length}명`)}
    <div class="collect">
      <div class="collect-art enter">${ART.alone()}</div>
      <div class="collect-side">
        <ol class="collect-items ${c.items.length > 12 ? 'many' : ''}">${c.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
        <div class="collect-who">
          <div class="chips">${sub.map((p) => chip(p.name + ' ✓', 'ok')).join('')}${wait.map((p) => chip(p.name + ' ✍️')).join('')}</div>
        </div>
      </div>
    </div>
    <p class="foot-hint">${sub.length && !wait.length ? '모두 제출했어요! <em>결과 보기</em>를 눌러 주세요' : '다 체크했으면 휴대폰의 <em>제출</em> 버튼을 눌러 주세요'}</p>`;
}

function viewCheckReveal() {
  const c = G.check;
  const i = c.idx;
  const did = checkDid(i);
  const nSub = checkSubmitted().length;
  const named = !!c.named[i];
  const pt = checkPt(i);
  return `${qHead(`문항 ${i + 1}/${c.items.length}`, '① 혼자 어디까지 해봤어?', `해 봤다면 <b>+${pt}점</b>`, 'pt')}
    <div class="chk-card enter">
      <p class="chk-text ${sizeClass(c.items[i], [[10, 'xl'], [18, 'lg'], [99, 'md']])}">${esc(c.items[i])}</p>
      <div class="chk-count"><span>해 본 사람</span><b>${did.length}</b><span>명 <small>/ ${nSub}명 제출</small></span></div>
      <div class="chk-names ${named ? 'shown' : ''}">${named
    ? (did.length ? did.map((p) => adjChip(p, '', [-5, pt], pt)).join('') : '<span class="none">아무도 없어요… 전설의 난도 🫡</span>')
    : `<button class="btn btn-names" data-act="chk-names" ${did.length ? '' : 'disabled'}>🙋 이름 공개 <small>Enter</small></button>`}</div>
    </div>
    <div class="view-btns">
      <button class="btn btn-ghost" data-act="chk-prev" ${i ? '' : 'disabled'}>◀ 이전</button>
      ${named ? `<button class="btn btn-ghost" data-act="chk-names">이름 가리기</button>${HINT.check(pt)}` : '<span class="vb-gap"></span>'}
      <button class="btn btn-ghost" data-act="chk-redo">🔄 처음부터 다시 체크</button>
    </div>`;
}

function viewCheckSum() {
  const rows = checkSubmitted().map((p) => ({ p, n: checkTotal(p), sum: checkSum(p) })).sort((a, b) => b.sum - a.sum || b.n - a.n || a.p.id - b.p.id);
  const max = Math.max(1, ...rows.map((r) => r.sum));
  return `${qHead('① 결과', '오늘의 <b>혼자력</b> 순위')}
    <div class="sum-list ${rows.length > 5 ? 'two' : ''}">${rows.map((r, k) => `
      <div class="sum-row enter" style="animation-delay:${k * 0.07}s">
        ${adjChip(r.p, '', [-5, 5])}
        <span class="sum-bar"><i style="width:${Math.round((r.sum / max) * 100)}%"></i><em>${r.n}개</em><b>${r.sum}<small>점</small></b></span>
      </div>`).join('')}</div>
    <div class="view-btns"><button class="btn btn-ghost" data-act="chk-prev">◀ 문항 다시 보기</button>${HINT.sum}<button class="btn btn-ghost" data-act="chk-redo">🔄 처음부터 다시 체크</button></div>`;
}

function viewTalkDeck() {
  const t = G.talk;
  const left = talkLeft();
  const n = t.cards.length;
  return `${qHead('② 솔로력 뽐내는 토크', left.length ? '카드를 한 장 <b>뽑아 주세요</b>' : '카드를 모두 뽑았어요!', `남은 카드 ${left.length}/${n}장`)}
    <div class="deck ${n > 10 ? (n > 18 ? 'tiny' : 'small') : ''}">${t.cards.map((_, i) => (t.used.includes(i)
    ? `<div class="deck-card used"><span>${i + 1}</span><small>사용함</small></div>`
    : `<button class="deck-card enter" style="animation-delay:${i * 0.03}s" data-act="talk-draw" data-i="${i}" aria-label="${i + 1}번 카드 뽑기"><span>${i + 1}</span><small>🎅</small></button>`)).join('')}</div>
    <div class="view-btns">${left.length ? '<span class="vb-gap"></span><p class="adj-hint">카드를 누르거나 <b>아무거나 뽑기</b></p>' : '<button class="btn btn-ghost" data-act="talk-reshuffle">🔀 카드 다시 섞기</button>'}<span class="vb-gap"></span></div>`;
}

function viewTalk() {
  const t = G.talk;
  const ph = G.phase;
  const text = t.cards[t.cur] || '';
  const sp = P(t.speaker);
  const queue = talkQueue();
  // 지원자 이름 버튼: 앞의 숫자는 지원한 순서. 누르면 그 사람이 "지금 이야기하는 사람"이 된다.
  const volBtn = (p, i) => `<button class="btn tk-name ${p.connected ? '' : 'off'}" data-act="talk-speaker" data-id="${p.id}"><i>${i + 1}</i>${esc(p.name)}${t.spoke[p.id] ? `<small>${t.spoke[p.id]}번 얘기함</small>` : ''}</button>`;
  let panel = '';
  let btns = '';
  if (ph === 'talk-card') {
    // 직접 지정: 휴대폰 대신 말로 지원한 사람을 관리자가 고를 때만 펼친다
    const others = talkManual ? connected().filter((p) => !t.queue.includes(p.id)) : [];
    panel = `<p class="tk-ask">🙋 누가 얘기할까요? <small>${queue.length ? '지원한 순서예요 · 이름을 누르면 이야기 시작' : '휴대폰에서 <b>제가 얘기할게요</b>를 눌러 주세요'}</small></p>
      <div class="tk-names ${queue.length + others.length > 4 ? 'many' : ''}">${queue.map(volBtn).join('')}${others.map((p) => `<button class="btn tk-name manual" data-act="talk-speaker" data-id="${p.id}">${esc(p.name)}</button>`).join('')}${queue.length + others.length ? '' : `<span class="none">${talkManual ? '연결된 참가자가 없어요' : '아직 지원자가 없어요 · 먼저 손 들 용자는? 🙋'}</span>`}</div>`;
    btns = `<button class="btn btn-ghost" data-act="talk-next">↩ 다른 카드 뽑기</button>${HINT.talk}
      <button class="btn btn-ghost" data-act="talk-manual">${talkManual ? '직접 지정 닫기' : '✋ 말로 지원한 사람 직접 지정'}</button>`;
  } else if (ph === 'talk-speak') {
    const shown = queue.slice(0, 4);
    panel = `<div class="tk-speaker enter"><span class="tk-mic">🎤</span><b>${esc(sp ? sp.name : '?')}</b><span>님, 이야기해 주세요!</span></div>
      ${sp ? adjChip(sp, 'big') : ''}
      ${queue.length ? `<div class="tk-queue"><span>다음 지원자</span>${shown.map(volBtn).join('')}${queue.length > shown.length ? `<em>외 ${queue.length - shown.length}명</em>` : ''}</div>` : ''}`;
    btns = `<button class="btn btn-ghost" data-act="talk-unpick">↩ 지정 취소</button>${HINT.talk}
      <button class="btn btn-ghost" data-act="talk-done">투표 없이 이야기 끝 ✓</button>`;
  } else if (ph === 'talk-vote') {
    const c = talkCount();
    panel = `<div class="tk-vote"><p class="tk-ask"><b>${esc(sp ? sp.name : '?')}</b> 님의 썰, 인정? <small>휴대폰으로 투표!</small></p>
      <div class="tk-meter"><span class="tk-yes">👍 인정 <b>${c.yes}</b></span><span class="tk-prog">투표 ${c.voted}/${c.n}명</span><span class="tk-need">기준 · ${needLabel()} (${c.need}명)</span></div></div>`;
  } else {
    const r = t.result;
    panel = `<div class="tk-result ${r.ok ? 'ok' : 'no'} enter">
        <div class="tk-row"><div class="tk-stamp">${r.ok ? '인정!' : '아쉽…'}</div>
          <div class="tk-score"><span>👍 인정</span><b>${r.yes}</b><span>명 <small>/ ${r.n}명 · 기준 ${needLabel()}(${r.need}명)</small></span></div></div>
        ${sp ? adjChip(sp, 'big', ADJ, r.ok ? 10 : 0) : ''}
      </div>`;
    btns = `<button class="btn btn-ghost" data-act="talk-again">같은 카드로 다음 사람${queue.length ? ` <small>(지원 ${queue.length}명)</small>` : ''}</button>${HINT.talk}
      <button class="btn btn-ghost" data-act="talk-next">다음 카드 뽑기 ▶</button>`;
  }
  return `${qHead(`토크 카드 ${t.cur + 1}`, '② 솔로력 뽐내는 토크', `남은 카드 ${talkLeft().length}/${t.cards.length}장`)}
    <div class="tk-card enter"><span class="tk-quote">“</span><p class="${sizeClass(text, [[18, 'xl'], [32, 'lg'], [99, 'md']])}">${esc(text)}</p></div>
    <div class="tk-panel">${panel}</div>
    <div class="view-btns">${btns}</div>`;
}

function viewBal() {
  const b = G.bal;
  const ph = G.phase;
  const q = b.qs[b.idx];
  const reveal = ph !== 'bal-pick';
  const A = balPicked('a');
  const B = balPicked('b');
  const total = A.length + B.length;
  const cls = (t) => sizeClass(t, [[9, 'xl'], [16, 'lg'], [99, 'md']]);
  const side = (k, list, text) => `<div class="bal-card ${k} enter ${reveal && list.length >= (k === 'a' ? B : A).length && total ? 'win' : ''}" ${reveal && total ? `style="flex-grow:${1 + (list.length / total) * 1.2}"` : ''}>
      <span class="bal-tag">${k.toUpperCase()}</span><p class="${cls(text)}">${esc(text)}</p>
      ${reveal ? `<div class="bal-n">${list.length}<small>표</small></div>
        <div class="bal-who">${b.names ? (list.map((p) => adjChip(p, '', [-5, 10])).join('') || '<span class="none">아무도 없어요</span>') : ''}</div>` : ''}</div>`;
  const nPick = Object.keys(b.picks).filter((id) => P(Number(id))).length;
  const head = qHead(`밸런스 ${b.idx + 1}/${b.qs.length}`, q.topic ? esc(q.topic) : '③ 솔로 밸런스 게임', reveal ? `${total}명 선택` : `선택 ${nPick}/${G.players.length}명`);
  const cards = `<div class="bal ${reveal ? 'reveal' : ''}">${side('a', A, q.a)}<div class="vs">${reveal && A.length === B.length ? '동점' : 'VS'}</div>${side('b', B, q.b)}</div>`;
  if (ph === 'bal-pick') return `${head}${cards}<p class="foot-hint">휴대폰에서 골라 주세요 · 다 골랐으면 <em>결과 공개</em></p>`;
  if (ph === 'bal-show') {
    return `${head}${cards}<div class="view-btns">
      <button class="btn btn-ghost" data-act="bal-names">${b.names ? '이름 가리기' : '🙋 누가 골랐는지 보기'} <small>Enter</small></button>
      ${b.names ? HINT.bal : '<span class="vb-gap"></span>'}
      <button class="btn btn-ghost" data-act="bal-skip">투표 없이 다음 문항 ▶</button></div>`;
  }
  return '';
}

function viewBalBest() {
  const b = G.bal;
  const q = b.qs[b.idx];
  const voters = bestVoters();
  const done = voters.filter((p) => b.best[p.id]);
  const mini = `<div class="bal-mini"><span class="a">A · ${esc(q.a)}</span><i>vs</i><span class="b">B · ${esc(q.b)}</span></div>`;
  if (G.phase === 'bal-best') {
    return `${qHead(`밸런스 ${b.idx + 1}/${b.qs.length}`, '🏅 <b>베스트 답변</b> 투표', `투표 ${done.length}/${voters.length}명`)}
      ${mini}
      <div class="best-wait enter"><div class="best-emoji">🗳️</div>
        <p>이유가 가장 <b>웃기거나 공감 간</b> 사람을 휴대폰에서 뽑아 주세요</p>
        <small>자기 자신은 뽑을 수 없어요</small>
        <div class="chips">${voters.map((p) => chip(p.name + (b.best[p.id] ? ' ✓' : ' …'), b.best[p.id] ? 'ok' : '')).join('')}</div></div>
      <p class="foot-hint">모두 투표하면 자동으로 결과가 나와요</p>`;
  }
  const t = b.tally;
  const max = Math.max(1, t.top);
  return `${qHead(`밸런스 ${b.idx + 1}/${b.qs.length}`, '🏅 <b>베스트 답변</b> 득표 결과')}
    ${mini}
    <div class="best-list ${t.rows.length > 5 ? 'two' : ''}">${t.rows.map((r, k) => {
    const p = P(r.id);
    if (!p) return '';
    const win = t.winners.includes(r.id);
    return `<div class="best-row ${win ? 'win' : ''} enter" style="animation-delay:${k * 0.07}s">
        <span class="best-side ${b.picks[r.id]}">${(b.picks[r.id] || '').toUpperCase()}</span>
        ${adjChip(p, '', [-5, 10], win ? 10 : 0)}
        <span class="sum-bar"><i style="width:${Math.round((r.n / max) * 100)}%"></i><b>${r.n}<small>표</small></b></span>
        ${win ? '<span class="best-medal">🏅</span>' : ''}</div>`;
  }).join('')}</div>
    <div class="view-btns"><span class="vb-gap"></span>${HINT.bal}<span class="vb-gap"></span></div>`;
}

function viewBalSum() {
  const b = G.bal;
  return `<div class="end-card enter"><div class="end-art">${ART.balance()}</div>
    <h1>밸런스 게임 끝!</h1>
    <div class="end-list">${b.hist.length ? b.hist.map((h) => `<div><span>밸런스 ${h.idx + 1}</span><b>${h.winners.length ? '🏅 ' + h.winners.map(esc).join(' · ') : '베스트 없음'}</b></div>`).join('') : '<p class="none">베스트 답변 투표는 하지 않았어요</p>'}</div>
    </div>`;
}

function viewAward() {
  const ph = G.phase;
  const R = ranks();
  if (ph === 'award-ready') {
    return `<div class="award ready enter"><div class="award-art">${ART.award()}</div>
      <h1>🏆 시상식</h1><p class="award-sub">오늘 솔로력 점수가 가장 높은 <b>1등</b>은…?</p>
      <p class="foot-hint"><em>발표하기</em>를 누르면 두구두구…!</p></div>`;
  }
  if (ph === 'award-drum') {
    return `<div class="award drum"><div class="drum-art">${ART.drum()}</div><h1 class="drum-text">두구두구두구…</h1></div>`;
  }
  const a = G.award;
  const win = a.winners.map(P).filter(Boolean);
  // 큰 글씨로 나온 1등은 아래 줄에서 빼고, 나머지 사람만 점수 순으로 보여 준다.
  const rest = G.players.filter((p) => !a.winners.includes(p.id)).sort((x, y) => y.score - x.score || x.id - y.id);
  const names = win.map((p) => esc(p.name)).join('<i> · </i>');
  return `<div class="award show">
      <div class="award-rays" aria-hidden="true"></div>
      <div class="award-art small">${ART.award()}</div>
      <p class="award-label">${win.length > 1 ? `공동 1등! (${win.length}명)` : '오늘의 솔로 1등'}</p>
      <h1 class="award-name ${win.length > 1 ? (win.length > 5 ? 'crowd' : win.length > 3 ? 'many' : 'multi') : sizeClass(win[0] ? win[0].name : '', [[4, 'xl'], [6, 'lg'], [9, 'md']])}">${names}</h1>
      <p class="award-sub">${win[0] ? `${R[win[0].rank].emoji} ${esc(R[win[0].rank].title)} · ` : ''}솔로력 <b>${a.top}</b>점</p>
      ${rest.length ? `<div class="award-rest">${rest.map((p) => `<span>${R[p.rank].emoji} ${esc(p.name)} ${stk(p.score)}</span>`).join('')}</div>` : ''}
    </div>`;
}

let dynKey = '';
function renderDyn() {
  const ph = G.phase;
  let html = '';
  let key = ph;
  if (ph === 'chk-collect') html = viewCheckCollect();
  else if (ph === 'chk-reveal') { html = viewCheckReveal(); key += G.check.idx; }
  else if (ph === 'chk-sum') html = viewCheckSum();
  else if (ph === 'talk-deck') html = viewTalkDeck();
  else if (ph.startsWith('talk-')) { html = viewTalk(); key = 'talk' + G.talk.cur; }
  else if (ph === 'bal-pick' || ph === 'bal-show') { html = viewBal(); key = 'bal' + G.bal.idx; }
  else if (ph === 'bal-best' || ph === 'bal-bestres') html = viewBalBest();
  else if (ph === 'bal-sum') html = viewBalSum();
  else if (ph.startsWith('award-')) html = viewAward();
  const el = $('#dynView');
  // 같은 화면에서 숫자·이름만 바뀔 때는 등장 움직임을 다시 틀지 않는다. (토크는 아래 칸만 바뀌므로 카드가 다시 튀지 않게)
  const still = key === dynKey;
  dynKey = key;
  el.classList.toggle('still', still);
  el.dataset.view = ph;
  if (el._html !== html) { el._html = html; el.innerHTML = html; }
}

function renderNet() {
  const el = $('#netBadge');
  el.hidden = netOk;
  el.textContent = '📡 연결 서버에 다시 접속하는 중… (이미 들어온 사람은 계속 할 수 있어요)';
}

function showBlocker(title, body) {
  const el = $('#blocker');
  el.hidden = false;
  el.innerHTML = `<div class="blocker-box"><h2>${esc(title)}</h2><p>${esc(body)}</p><button class="btn btn-primary" data-act="newroom-now">새 방 만들기</button></div>`;
}

function tvToast(text) {
  const el = $('#tvToast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(tvToast.t);
  tvToast.t = setTimeout(() => { el.hidden = true; }, 2600);
}

const NEXT_LABEL = {
  'chk-collect': '결과 보기 ▶', 'chk-reveal': '다음 문항 ▶', 'chk-sum': '로비로 ▶',
  'talk-deck': '🎲 아무거나 뽑기', 'talk-card': '🙋 지원자 기다리는 중', 'talk-speak': '인정 투표 시작 ▶', 'talk-vote': '투표 마감 ⏹', 'talk-result': '다음 카드 ▶',
  'bal-pick': '결과 공개 ▶', 'bal-show': '베스트 답변 투표 ▶', 'bal-best': '투표 마감 ⏹', 'bal-bestres': '다음 문항 ▶', 'bal-sum': '로비로 ▶',
  'award-ready': '🥁 발표하기', 'award-drum': '두구두구…', 'award-show': '로비로 ▶',
};

function render() {
  const ph = G.phase;
  document.body.dataset.phase = ph;
  document.body.dataset.game = gameOf() || '';
  $('#lobbyView').hidden = ph !== 'lobby';
  $('#dynView').hidden = ph === 'lobby';
  if (ph === 'lobby') { renderLobby(); dynKey = ''; } else renderDyn();
  renderBoard();
  renderNext();
  let label = NEXT_LABEL[ph] || '다음 ▶';
  if (ph === 'chk-reveal' && G.check.idx === G.check.items.length - 1) label = '순위 보기 ▶';
  if (ph === 'talk-deck' && !talkLeft().length) label = '로비로 ▶';
  if (ph === 'talk-card') label = talkQueue().some((p) => p.connected) ? '첫 지원자부터 ▶' : G.talk.told ? '다음 카드 ▶' : label;
  if (ph === 'talk-result' && talkQueue().length) label = '다음 지원자 ▶';
  if (ph === 'bal-bestres' && G.bal.idx === G.bal.qs.length - 1) label = '마무리 ▶';
  $('#nextLabel').textContent = label;
  $$('[data-bind="sound"]').forEach((b) => { b.textContent = G.sound ? '🔊' : '🔇'; });
}

function tick() {
  if (G.phase === 'award-drum' && G.award && Date.now() >= G.award.until) showWinner();
  // 순위판의 "+10" 표시는 잠깐 뒤에 지운다
  let stale = false;
  for (const [id, f] of Object.entries(flash)) if (Date.now() - f.at > 2200) { delete flash[id]; stale = true; }
  if (stale) renderBoard();
}

// ───────────────────────── 버튼·키보드 ─────────────────────────
function newRoom() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* 무시 */ }
  location.href = location.pathname + '?new=1';
}

// 설문 QR 창: 화면 위에 창만 띄운다. 게임 상태(G)·타이머·연결은 건드리지 않는다.
const openSurvey = () => { $('#survey').hidden = false; };
const closeSurvey = () => { $('#survey').hidden = true; };

document.addEventListener('click', (e) => {
  if (e.target.id === 'survey') return closeSurvey(); // 창 바깥(어두운 배경)을 누르면 닫는다
  if (e.target.id === 'next2') return closeNext(); // 2차 안내 창도 같은 방식으로 닫는다
  const b = e.target.closest('[data-act]');
  if (!b) return;
  b.blur(); // 버튼에 초점이 남아 스페이스바가 엉뚱한 버튼을 누르지 않게
  const act = b.dataset.act;
  const id = Number(b.dataset.id);
  switch (act) {
    case 'next': hostNext(); break;
    case 'adj': adjust(id, Number(b.dataset.d)); break;
    case 'start-game': startGame(b.dataset.v); break;
    case 'lobby': toLobby(); break;
    case 'promo-close': hidePromo(); break;
    case 'chk-names': toggleCheckNames(); break;
    case 'chk-prev': checkMove(-1); break;
    case 'chk-redo': redoCheck(); break;
    case 'talk-draw': drawCard(Number(b.dataset.i)); break;
    case 'talk-reshuffle': reshuffleTalk(); break;
    case 'talk-speaker': pickSpeaker(id); break;
    case 'talk-unpick': unpickSpeaker(); break;
    case 'talk-done': talkDone(); break;
    case 'talk-manual': talkManual = !talkManual; render(); break;
    case 'talk-again': talkAgain(); break;
    case 'talk-next': talkNext(); break;
    case 'bal-names': toggleBalNames(); break;
    case 'bal-skip': balNext(); break;
    case 'reset': openConfirm(); break;
    case 'cf-no': closeConfirm(); break;
    case 'cf-yes': closeConfirm(); resetAll(); break;
    case 'ed-open': openEditor(); break;
    case 'ed-tab': switchEditor(b.dataset.v); break;
    case 'ed-save': saveEditor(); break;
    case 'ed-reset': resetEditor(); break;
    case 'ed-close': closeEditor(); break;
    case 'kick': {
      const p = P(id);
      if (p && G.phase === 'lobby' && confirm(`${p.name} 님을 내보낼까요?`)) {
        send(p, { t: 'kicked' });
        setTimeout(() => { removePlayer(p); sync(); }, 150);
      }
      break;
    }
    case 'sound': G.sound = !G.sound; save(); render(); break;
    case 'fullscreen':
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => {});
      break;
    case 'newroom':
      if (confirm('새 방을 만들까요? 지금 방의 참가자·점수·게임 기록이 모두 지워져요.')) newRoom();
      break;
    case 'newroom-now': newRoom(); break;
    case 'survey-open': openSurvey(); break;
    case 'survey-close': closeSurvey(); break;
    case 'next-open': openNext(); break;
    case 'next-close': closeNext(); break;
    case 'next-vote': toggleNextVote(); break;
    case 'next-view': nextView = nextView === 'result' ? 'info' : 'result'; renderNext(); break;
    default: break;
  }
});

document.addEventListener('keydown', (e) => {
  if (document.body.classList.contains('locked')) return;
  // 설문 창이 떠 있을 때는 Esc로 창만 닫는다(스페이스바 등으로 뒤의 게임이 넘어가지 않게)
  if (!$('#survey').hidden) { if (e.key === 'Escape') closeSurvey(); return; }
  // 2차 안내 창도 같다: Esc = 닫기. 스페이스바로 뒤의 게임이 넘어가지 않게 한다.
  if (!$('#next2').hidden) { if (e.key === 'Escape') closeNext(); return; }
  if (!$('#confirm').hidden) { if (e.key === 'Escape') closeConfirm(); return; }
  if (!$('#editor').hidden) { if (e.key === 'Escape') closeEditor(); return; }
  if (e.target.closest('input, textarea, select')) return;
  if (!$('#promo').hidden) {
    // 승진 연출이 떠 있을 때는 키를 누르면 연출만 닫는다(게임이 넘어가지 않게)
    if ([' ', 'Enter', 'Escape', 'ArrowRight'].includes(e.key)) { e.preventDefault(); hidePromo(); }
    return;
  }
  if (e.key === ' ' || e.key === 'ArrowRight' || e.key === 'PageDown') {
    e.preventDefault();
    if (G.phase !== 'lobby') hostNext();
  } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
    if (G.phase === 'chk-reveal' || G.phase === 'chk-sum') checkMove(-1);
  } else if (e.key === 'Enter' || e.key.toLowerCase() === 'n') {
    if (G.phase === 'chk-reveal') toggleCheckNames();
    else if (G.phase === 'bal-show') toggleBalNames();
  }
});

// ───────────────────────── 문항·기준 편집 ─────────────────────────
let edKind = 'check';

function rulesForm() {
  const R = ranks();
  const need = talkNeedSetting();
  return `<div class="rule-group"><h3>직급 기준 <small>필요한 솔로력 점수 · 100점을 넘어도 점수는 계속 쌓여요</small></h3>
      <div class="rule-row fixed"><span>${R[0].emoji} ${esc(R[0].title)}</span><b>시작 (0점)</b></div>
      ${R.slice(1).map((r, i) => `<label class="rule-row"><span>${r.emoji} ${esc(r.title)}</span><span><input type="number" data-rank="${i}" min="1" max="${SCORE_MAX}" step="5" value="${r.need}" inputmode="numeric"> 점</span></label>`).join('')}
    </div>
    <div class="rule-group"><h3>토크 "인정!" 기준 <small>TV에 "인정!" 도장이 찍히는 기준(점수는 진행자가 직접 줍니다)</small></h3>
      <label class="rule-row"><span>👍 인정한 사람이</span><select id="talkNeed">
        <option value="half" ${need === 'half' ? 'selected' : ''}>과반 (투표한 사람의 절반 초과)</option>
        ${[1, 2, 3, 4, 5, 6, 7].map((n) => `<option value="${n}" ${need === n ? 'selected' : ''}>${n}명 이상</option>`).join('')}
      </select></label>
    </div>`;
}
const rulesValue = () => JSON.stringify([$$('[data-rank]', $('#edRules')).map((x) => x.value), $('#talkNeed') ? $('#talkNeed').value : '']);

function editorCheck() {
  const st = $('#edStatus');
  if (edKind === 'rules') {
    const needs = $$('[data-rank]', $('#edRules')).map((x) => Number(x.value));
    const ok = validNeeds(needs);
    st.className = 'ed-status' + (ok ? '' : ' bad');
    st.innerHTML = ok ? `직급 기준: ${needs.join(' → ')}점` : `⚠️ 점수는 1~${SCORE_MAX} 사이 숫자로, 직급이 올라갈수록 더 커야 해요.`;
    return { ok, needs };
  }
  const r = KINDS[edKind].check($('#edText').value);
  const bad = r.bad.length;
  st.className = 'ed-status' + (bad || !r.items.length ? ' bad' : '');
  st.innerHTML = !r.items.length && !bad ? `⚠️ ${KINDS[edKind].unit === '장' ? '카드' : '문항'}를 한 개 이상 적어 주세요.`
    : bad ? `⚠️ ${r.bad.map((x) => `${x.line}번째 줄`).slice(0, 4).join(', ')}${bad > 4 ? ` 외 ${bad - 4}줄` : ''}을 고쳐 주세요 (${edKind === 'bal' ? '"A vs B" 형식, 한쪽 30자까지' : edKind === 'check' ? `항목이 너무 길거나 점수가 틀렸어요 · 점수는 ${CHECK_PTS.min}~${CHECK_PTS.max} 사이 ${CHECK_PTS.step}점 단위` : '너무 길어요'}).`
      : `쓸 수 있는 ${KINDS[edKind].unit === '장' ? '카드' : '문항'} <b>${r.items.length}${KINDS[edKind].unit === '장' ? '장' : '개'}</b>${r.pts ? ` · 모두 해 봤다면 ${r.pts.reduce((a, b) => a + b, 0)}점` : ''}${r.over ? ` (개수 제한을 넘은 ${r.over}줄은 빠져요)` : ''}`;
  return { ok: !bad && r.items.length > 0, items: r.items, pts: r.pts };
}

const editorValue = () => (edKind === 'rules' ? rulesValue() : $('#edText').value);
const editorDirty = () => editorValue() !== $('#editor').dataset.orig;

function loadEditorTab() {
  const rules = edKind === 'rules';
  $$('#edTabs button').forEach((b) => b.classList.toggle('on', b.dataset.v === edKind));
  $('#edText').hidden = rules;
  $('#edRules').hidden = !rules;
  $('#edWarn').hidden = true;
  if (rules) {
    $('#edHelp').innerHTML = '솔로력 몇 점에 승진하는지 정해요. 바꾸면 지금 참가자의 직급도 바로 다시 계산돼요(승진 연출 없이).';
    $('#edRules').innerHTML = rulesForm();
  } else {
    $('#edHelp').innerHTML = `<b>${KINDS[edKind].title}</b> — ${KINDS[edKind].help}`;
    $('#edText').value = textOf(edKind);
    const running = (edKind === 'check' && G.check) || (edKind === 'talk' && G.talk && G.talk.used.length) || (edKind === 'bal' && G.bal && G.bal.idx);
    if (running) {
      $('#edWarn').hidden = false;
      $('#edWarn').textContent = '이 게임은 이미 진행한 기록이 있어요. 내용을 바꿔 저장하면 이 게임은 처음부터 다시 시작해요.';
    }
  }
  $('#editor').dataset.orig = editorValue();
  editorCheck();
}

function openEditor() {
  if (G.phase !== 'lobby') return;
  $('#editor').hidden = false;
  loadEditorTab();
}

function switchEditor(kind) {
  if (kind === edKind) return;
  if (editorDirty() && !confirm('저장하지 않은 내용이 있어요. 버리고 다른 탭으로 갈까요?')) return;
  edKind = kind;
  loadEditorTab();
}

function closeEditor(force) {
  if (!force && editorDirty() && !confirm('저장하지 않은 내용이 있어요. 닫을까요?')) return;
  $('#editor').hidden = true;
}

function saveEditor() {
  const r = editorCheck();
  if (!r.ok) {
    $('#edStatus').classList.remove('shake');
    void $('#edStatus').offsetWidth;
    $('#edStatus').classList.add('shake');
    return;
  }
  if (edKind === 'rules') {
    custom.ranks = same(r.needs, DEF_NEEDS) ? null : r.needs;
    const tn = $('#talkNeed').value;
    custom.talkNeed = tn === 'half' ? null : Number(tn);
    saveCustom();
    recalcRanks();
  } else {
    const text = $('#edText').value;
    const def = KINDS[edKind].check(String(KINDS[edKind].def || ''));
    custom[edKind] = same([r.items, r.pts], [def.items, def.pts]) ? null : text; // 기본값과 같으면 따로 저장하지 않는다
    saveCustom();
  }
  $('#editor').dataset.orig = editorValue();
  tvToast('저장했어요.');
  sync();
  editorCheck();
}

function resetEditor() {
  if (edKind === 'rules') {
    if (!confirm('직급 기준과 인정 기준을 기본값으로 되돌릴까요?')) return;
    custom.ranks = null;
    custom.talkNeed = null;
    saveCustom();
    recalcRanks();
  } else {
    if (!confirm(`"${KINDS[edKind].title}" 문항을 기본값으로 되돌릴까요?`)) return;
    custom[edKind] = null;
    saveCustom();
  }
  loadEditorTab();
  tvToast('기본값으로 되돌렸어요.');
  sync();
}

document.addEventListener('input', (e) => {
  if (e.target.closest('#editor')) editorCheck();
});

// ───────────────────────── 시작 ─────────────────────────
function init() {
  const params = new URLSearchParams(location.search);
  const saved = params.has('new') ? null : loadSaved();
  if (params.has('new')) history.replaceState(null, '', location.pathname);
  if (saved) {
    G = saved;
    G.players.forEach((p) => { p.connected = false; if (!Number.isFinite(p.score)) p.score = 0; });
    if (G.talk && !Array.isArray(G.talk.queue)) G.talk.queue = [];
    if (G.phase === 'award-drum') G.phase = 'award-ready'; // 두구두구 도중에 새로고침했으면 발표 전으로
    if ((G.phase.startsWith('chk-') && !G.check) || (G.phase.startsWith('talk-') && !G.talk) || (G.phase.startsWith('bal-') && !G.bal) || (G.phase.startsWith('award-') && !G.award)) G.phase = 'lobby';
    nextState(); // 예전에 저장된 상태에는 2차 투표 칸이 없다
    if (G.phase === 'lobby' && !G.started) G.players = G.players.filter((p) => p.score || hasNextVote(p));
    recalcRanks();
  } else {
    G = freshState(makeCode());
  }
  letItSnow(26);
  flySanta($('#sky'));
  renderLobbyStatic();
  save();
  render();
  openPeer();
  setInterval(tick, 200);
  keepAwake();
  // 자동 테스트·점검용
  window.__solo = { get G() { return G; }, get custom() { return custom; }, promoLog, ranks, needFor, itemsOf, checkPts, sync, resetAll, adjust, tick };
}

init();
