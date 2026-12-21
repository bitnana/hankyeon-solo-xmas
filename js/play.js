// 한켠 솔로 크리스마스 · 참가자(휴대폰) 화면
// TV(방장)가 보내 주는 상태(state)에 맞춰 화면을 그리고, 누른 것을 TV에 보낸다.
// 솔로력 점수를 주는 버튼은 여기에 없다(관리자 TV에서만 준다).
import { $, $$, esc, cleanText, sizeClass, peerId, newPeer, keepAwake, letItSnow, flySanta } from './common.js';
import { ART } from './art.js';
import { NEXT_INFO } from './next.js';
import { relayDial, relayOk } from './relay.js';

const ME_KEY = 'solo-xmas-me-v1';
const CHECK_KEY = 'solo-xmas-check-v1';
const NOTE_KEY = 'solo-xmas-note-v1'; // 관리자가 리셋해서 첫 화면으로 돌아왔다는 안내(한 번만 보여 준다)
const params = new URLSearchParams(location.search);
// 방 코드: QR로 들어오면 주소에 들어 있고, 주소로 직접 들어오면 첫 화면에서 이름과 함께 입력한다.
let room = (params.get('room') || '').replace(/\D/g, '').slice(0, 4);
const app = $('#app');

// ───────────────────────── 내 정보·임시 저장 ─────────────────────────
function readJson(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}
function writeJson(key, v) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* 저장이 막힌 브라우저면 넘어간다 */ }
}
function randomKey() {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function wipeSaved() {
  for (const k of [ME_KEY, CHECK_KEY]) {
    try { localStorage.removeItem(k); } catch { /* 무시 */ }
  }
}
// 저장된 기록은 "같은 방에 다시 들어올 때"(새로고침·재접속)만 쓴다.
const savedMe = readJson(ME_KEY) || {};
const resuming = !!(room && savedMe.room === room && savedMe.name);
if (!resuming) wipeSaved();
// epoch: TV가 알려 준 리셋 회차. '참가자 전체 리셋'을 하면 값이 바뀌고, 다르면 다시 붙을 때 처음부터 입장한다.
const me = Object.assign({ room: '', name: '', key: '', epoch: '' }, resuming ? savedMe : {});
if (!me.key) me.key = randomKey();
const saveMe = () => writeJson(ME_KEY, me);
let resetNote = false;
try {
  resetNote = sessionStorage.getItem(NOTE_KEY) === '1';
  sessionStorage.removeItem(NOTE_KEY);
} catch { /* 무시 */ }

// "혼자 어디까지 해봤어?" 체크(누르는 중인 것도 휴대폰에 남겨 새로고침해도 이어진다)
let chk = readJson(CHECK_KEY) || { sig: '', list: [], sent: false };
const saveChk = () => writeJson(CHECK_KEY, chk);
let chkEditing = false;

// ───────────────────────── 상태 ─────────────────────────
let mode = 'form'; // 'form' 이름 입력 | 'live' 방에 연결(시도) 중
let S = null; // TV가 보낸 최신 상태
let joinErr = '';
let stopped = '';
let hostMissing = false;
let peer = null;
let conn = null;
let gen = 0;
let retryT = null;
let openT = null;
// 예비 통로(js/relay.js): 직접 연결이 RELAY_AFTER 안에 안 열리면 공개 중계 서버를 거쳐 붙는다.
const RELAY_AFTER = 3000;
let relay = null; // 예비 통로로 붙는 중이거나 붙어 있는 연결
let relayT = null;
let relayTries = 0;
let offSince = 0; // 연결을 시도하기 시작한 때(붙으면 0)
let online = false;
let lastPing = 0;
let viewKey = null;
let viewHtml = null;

// ───────────────────────── 통신 ─────────────────────────
function send(msg) {
  if (conn && conn.open) {
    try { conn.send(msg); return true; } catch { /* 아래에서 false */ }
  }
  return false;
}

function teardown() {
  const c = conn;
  const p = peer;
  conn = null;
  peer = null;
  if (c && c === relay) relay = null;
  try { if (c) c.close(); } catch { /* 무시 */ }
  try { if (p) p.destroy(); } catch { /* 무시 */ }
}

/** 예비 통로 시도까지 모두 그만둔다(첫 화면으로 돌아가거나 멈출 때). */
function dropRelay() {
  clearTimeout(relayT);
  relayT = null;
  const r = relay;
  relay = null;
  if (r && r !== conn) { try { r.close(); } catch { /* 무시 */ } }
}

window.__hkConn = () => (!online ? 'offline' : conn && conn.relay ? 'relay' : 'direct'); // 자동 테스트·점검용: 지금 붙어 있는 통로

/** 직접 연결이 안 열리면 예비 통로로 붙는다. 열쇠 교환이 끝나면 직접 연결 시도를 접고 이 통로로 입장한다. */
function tryRelay() {
  relayT = null;
  if (relay || online || stopped || mode !== 'live' || !relayOk()) return;
  let r;
  try { r = relayDial(room, relayTries++); } catch { return; }
  relay = r;
  r.on('open', () => {
    if (relay !== r) { try { r.close(); } catch { /* 무시 */ } return; }
    // 그 사이 직접 연결이 열렸으면(입장 메시지를 이미 보냈으면) 예비 통로는 닫는다.
    if (online || stopped || mode !== 'live' || (conn && conn.open)) return dropRelay();
    const my = ++gen;
    clearTimeout(retryT);
    retryT = null;
    clearTimeout(openT);
    teardown();
    conn = r;
    try { r.send({ t: 'join', name: me.name, key: me.key, epoch: me.epoch || '' }); } catch { /* 닫혔으면 아래 close에서 다시 붙는다 */ }
    openT = setTimeout(() => { if (my === gen && !online) lost(my); }, 12000);
  });
  r.on('data', (m) => { if (conn === r) onData(m); });
  r.on('close', () => {
    if (relay === r) relay = null;
    if (conn === r) { conn = null; lost(gen); } else if (mode === 'live' && !online && !stopped && !relayT) relayT = setTimeout(tryRelay, 1500);
  });
}

function connect() {
  const my = ++gen;
  clearTimeout(retryT);
  retryT = null;
  clearTimeout(openT);
  teardown();
  online = false;
  renderNet();
  if (!offSince) offSince = Date.now();
  if (!relay && !relayT) relayT = setTimeout(tryRelay, Math.max(0, RELAY_AFTER - (Date.now() - offSince)));
  let p;
  try { p = newPeer(); } catch { return lost(my); }
  peer = p;
  openT = setTimeout(() => { if (my === gen && !online) lost(my); }, 12000);
  p.on('open', () => {
    if (my !== gen) return;
    const c = p.connect(peerId(room), { reliable: true, serialization: 'json' });
    conn = c;
    c.on('open', () => { if (my === gen && conn === c) c.send({ t: 'join', name: me.name, key: me.key, epoch: me.epoch || '' }); });
    c.on('data', (m) => { if (my === gen && conn === c) onData(m); });
    c.on('close', () => lost(my));
    c.on('error', () => lost(my));
  });
  p.on('error', (err) => {
    if (my !== gen) return;
    if (err.type === 'peer-unavailable') { hostMissing = true; render(); }
    lost(my);
  });
  p.on('disconnected', () => { if (my === gen && !online) lost(my); });
}

function lost(my) {
  if (my !== gen || stopped || mode !== 'live') return;
  online = false;
  renderNet();
  if (!retryT) retryT = setTimeout(() => { retryT = null; if (mode === 'live' && !stopped) connect(); }, 2000);
}

function stop(text) {
  stopped = text;
  gen++;
  clearTimeout(retryT);
  dropRelay();
  teardown();
  render();
}

function onData(m) {
  if (!m || typeof m !== 'object') return;
  switch (m.t) {
    case 'joined':
      online = true;
      offSince = 0;
      dropRelay(); // 직접 연결로 붙었으면 예비 통로 시도를 접는다(예비 통로로 붙었으면 그대로 둔다)
      hostMissing = false;
      lastPing = Date.now();
      me.name = m.name;
      me.room = room;
      me.epoch = m.epoch || '';
      saveMe();
      joinErr = '';
      resetNote = false;
      renderNet();
      break;
    case 'reject':
      joinErr = {
        full: '방이 꽉 찼어요 (최대 8명).',
        name: '같은 이름이 이미 들어와 있어요. 본인이라면 10초쯤 뒤에 다시 눌러 주세요.',
        bad: '이름을 다시 확인해 주세요.',
      }[m.reason] || '들어갈 수 없어요. 다시 시도해 주세요.';
      mode = 'form';
      S = null;
      gen++;
      dropRelay();
      teardown();
      render();
      break;
    case 'state':
      S = m;
      afterState();
      render();
      break;
    case 'ping':
      lastPing = Date.now();
      send({ t: 'pong' });
      break;
    case 'promo':
      showPromo(m);
      break;
    case 'reset':
      // 관리자가 '참가자 전체 리셋'을 눌렀다(또는 리셋 전 기록으로 다시 붙으려 했다).
      // 저장된 이름을 지우고 첫 화면(이름 입력)으로 돌아간다. 방 코드는 주소에 남아 있다.
      wipeSaved();
      try { sessionStorage.setItem(NOTE_KEY, '1'); } catch { /* 무시 */ }
      mode = 'form';
      gen++;
      clearTimeout(retryT);
      dropRelay();
      teardown();
      location.reload();
      break;
    case 'replaced':
      stop('다른 화면에서 같은 이름으로 접속했어요. 이 화면은 닫아도 돼요.');
      break;
    case 'kicked':
      me.room = '';
      saveMe();
      stop('진행자가 내보냈어요. 다시 들어오려면 QR을 다시 찍어 주세요.');
      break;
    default:
      break;
  }
}

function afterState() {
  if (S.phase !== 'chk-collect') { chkEditing = false; return; }
  const q = S.q;
  const sig = q.items.join('\n');
  if (chk.sig !== sig || chk.list.length !== q.items.length) {
    chk = { sig, list: q.items.map(() => false), sent: false };
    chkEditing = false;
    saveChk();
  }
  if (q.mine && !chkEditing) {
    chk.list = [...q.mine];
    chk.sent = true;
    saveChk();
  } else if (!q.mine && chk.sent) {
    send({ t: 'check', list: chk.list }); // TV 화면이 새로 열려 내 체크가 사라졌으면 다시 보낸다
  }
}

setInterval(() => {
  if (mode === 'live' && online && Date.now() - lastPing > 10000) lost(gen);
}, 2000);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  keepAwake();
  // 화면을 껐다 켜면 연결이 죽어 있을 수 있다. 바로 다시 붙는다.
  if (mode === 'live' && !stopped && (!online || Date.now() - lastPing > 6000)) connect();
});

// ───────────────────────── 화면 조각 ─────────────────────────
function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { el.hidden = true; }, 2600);
}

function showPromo(m) {
  const el = $('#promo');
  el.innerHTML = `<div class="promo-box"><div class="promo-medal">${ART.medal()}</div><h2>승진!</h2>
    <p class="promo-to"><span>${esc(m.emoji)}</span> ${esc(m.title)}</p><p class="promo-sub">축하합니다, 충성! 🫡</p></div>`;
  el.hidden = false;
  if (navigator.vibrate) navigator.vibrate([80, 60, 160]);
  clearTimeout(showPromo.t);
  showPromo.t = setTimeout(() => { el.hidden = true; }, 3600);
}

function renderNet() {
  const el = $('#net');
  const show = mode === 'live' && !online && !!S && !stopped;
  el.hidden = !show;
  if (show) el.textContent = '📡 연결이 끊겼어요. 다시 연결하는 중…';
}

const logo = '<div class="logo"><span>한켠</span><b>솔로 크리스마스</b></div>';
const hero = (inner, art = true) => `<div class="hero">${art ? `<div class="hero-art">${ART.squad()}</div>` : ''}${logo}${inner}</div>`;
const tv = '<p class="tv-hint">📺 TV 화면을 봐 주세요</p>';
/** 솔로력 점수 표시: 빨간 '솔' 딱지 + 숫자 + 점 */
const stk = (n) => `<span class="stk-n"><i class="stk" aria-hidden="true"></i><span>${n}<small>점</small></span></span>`;
const rankOf = (i) => (S.ranks[i] || S.ranks[0]);

/** 맨 처음 화면: 이름 입력(주소에 방 코드가 없으면 방 코드도). 맨 아래에 관리자 모드 버튼. */
function viewForm() {
  return hero(`
    ${resetNote ? '<p class="reset-note">🔄 <b>새로 시작했어요.</b> 이름부터 다시 입장해 주세요.</p>' : ''}
    <form id="nameForm" class="stack">
      ${room
    ? `<p class="sub room-line">방 코드 <b>${esc(room)}</b></p>`
    : `<label for="roomInput">방 코드 <small>(TV에 보이는 숫자 4자리)</small></label>
       <input id="roomInput" class="code-input" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="0000" autocomplete="off" enterkeyhint="next">`}
      <label for="nameInput">오늘 불릴 이름 <small>(8자까지)</small></label>
      <input id="nameInput" class="text-input" maxlength="8" autocomplete="off" autocapitalize="off" enterkeyhint="go" placeholder="예) 가정동 불주먹" value="${esc(me.name)}">
      ${joinErr ? `<p class="err">${esc(joinErr)}</p>` : ''}
      <button class="btn btn-primary btn-block">입대하기 🫡</button>
    </form>
    <p class="fine">모두 <b>🌱 솔로 인턴</b>으로 시작해요. 솔로력 점수를 쌓으면 승진!<br>중간에 끊겨도 같은 이름으로 다시 들어오면 그대로 이어져요.</p>`)
    + '<a class="admin-link" href="host.html">🔒 관리자 모드</a>';
}

function viewConnecting() {
  return hero(`
    <div class="spinner"></div>
    <p class="sub">${hostMissing ? `방 <b>${esc(room)}</b>을 찾는 중이에요…<br>TV에 보이는 방 코드가 맞는지 확인해 주세요.` : '방에 들어가는 중…'}</p>
    ${hostMissing ? '<a class="btn btn-ghost btn-block" href="play.html">방 코드 다시 입력</a>' : ''}`, false);
}

function viewStopped() {
  return hero(`<p class="sub">${esc(stopped)}</p><button class="btn btn-primary btn-block" data-act="reload">다시 들어가기</button>`, false);
}

/** 내 직급 카드: 직급, 솔로력 점수, 다음 승진까지 */
function rankCard() {
  const r = rankOf(S.you.rank);
  const next = S.ranks[S.you.rank + 1];
  const from = r.need;
  const pct = next ? Math.round(((S.you.score - from) / (next.need - from)) * 100) : 100;
  return `<div class="rank-card r${S.you.rank}">
    <div class="rank-emoji">${r.emoji}</div>
    <div class="rank-title">${esc(r.title)}</div>
    <div class="rank-name">${esc(S.you.name)}</div>
    <div class="rank-stk">솔로력 ${stk(S.you.score)}</div>
    <div class="rank-bar"><i style="width:${Math.max(0, Math.min(100, pct))}%"></i></div>
    <p class="rank-next">${next ? `${next.emoji} ${esc(next.title)}까지 <b>${next.need - S.you.score}점</b>` : '최고 직급 달성! 👏'}</p>
  </div>`;
}

function viewLobby() {
  return `<div class="center">
    ${rankCard()}
    <div class="card"><div class="card-label">솔로부대 ${S.players.length}명</div>
      <div class="chips">${S.players.map((p) => `<span class="chip ${p.on ? '' : 'dim'} ${p.id === S.you.id ? 'me' : ''}">${rankOf(p.rank).emoji} ${esc(p.name)}</span>`).join('')}</div></div>
    ${tv}
  </div>`;
}

function viewCheckCollect() {
  const q = S.q;
  const n = chk.list.filter(Boolean).length;
  if (q.mine && !chkEditing) {
    return `<div class="center">
      <div class="big-emoji">✅</div>
      <h1>제출 완료!</h1>
      <p class="sub">${q.items.length}개 중 <b>${q.mine.filter(Boolean).length}개</b> 해봤어요.<br>다른 사람을 기다리는 중… (${q.nSub}/${q.nAll}명 제출)</p>
      <button class="btn btn-ghost btn-block" data-act="chk-edit">✏️ 체크 고치기</button>
      ${tv}
    </div>`;
  }
  return `<div class="chk">
    <span class="qno">① 혼자 어디까지 해봤어?</span>
    <h1><b>해 본 것</b>을 모두 눌러 주세요</h1>
    <div class="chk-list">${q.items.map((x, i) => `<button class="chk-item ${chk.list[i] ? 'on' : ''}" data-act="chk" data-i="${i}" aria-pressed="${!!chk.list[i]}"><i></i><span>${esc(x)}</span></button>`).join('')}</div>
    <div class="chk-foot"><button class="btn btn-primary btn-block" data-act="chk-send">${q.mine ? '고친 체크 보내기' : '제출하기'} <small>(${n}개 해봤다)</small></button></div>
  </div>`;
}

function viewCheckReveal() {
  const q = S.q;
  return `<div class="center">
    <span class="qno">문항 ${q.n}/${q.total}${q.pt ? ` · ${q.pt}점` : ''}</span>
    <div class="card big"><p class="card-text ${sizeClass(q.text, [[12, 'lg'], [99, 'md']])}">${esc(q.text)}</p></div>
    <div class="mine ${q.did ? 'yes' : 'no'}">${q.did === null ? '체크를 제출하지 않았어요' : q.did ? '나는 해봤다 ✅' : '나는 아직 🙅'}</div>
    <p class="count-line">해 본 사람 <b>${q.count}</b>명</p>
    ${q.names ? `<div class="chips">${q.names.map((x) => `<span class="chip on">${esc(x)}</span>`).join('') || '<span class="sub">아무도 없어요 🫡</span>'}</div>` : ''}
    ${tv}
  </div>`;
}

function viewCheckSum() {
  const q = S.q;
  return `<div class="center">
    <div class="big-emoji">🧾</div>
    <h1>나의 <b>혼자력</b></h1>
    <p class="count-line">${q.mine === null ? '체크를 제출하지 않았어요' : `${q.total}개 중 <b>${q.mine}</b>개${q.sum ? ` <small>· 문항 점수 ${q.sum}점</small>` : ''}`}</p>
    ${tv}
  </div>`;
}

function talkCard(q) {
  return `<div class="card big talk"><p class="card-text ${sizeClass(q.text, [[20, 'lg'], [99, 'md']])}">${esc(q.text)}</p></div>`;
}

/** "🙋 제가 얘기할게요" 버튼. 지원한 뒤에는 몇 번째인지와 취소 버튼을 보여 준다. */
function volBox(q) {
  return q.vol
    ? `<div class="mine yes">🙋 지원 완료! ${q.vol}번째예요</div>
       <button class="btn btn-ghost btn-block vol-off" data-act="tvol" data-on="0">지원 취소</button>`
    : '<button class="btn btn-primary btn-block vol-on" data-act="tvol" data-on="1">🙋 제가 얘기할게요</button>';
}

function viewTalk() {
  const q = S.q;
  const ph = S.phase;
  if (ph === 'talk-deck') {
    return `<div class="center"><div class="art-mid">${ART.talk()}</div><h1>② 솔로력 뽐내는 <b>토크</b></h1>
      <p class="sub">${q.left ? `토크 카드를 뽑는 중… (남은 카드 ${q.left}장)` : '카드를 모두 뽑았어요!'}</p>${tv}</div>`;
  }
  if (ph === 'talk-card') {
    return `<div class="center"><span class="qno">토크 카드</span>${talkCard(q)}
      <p class="sub">이 주제로 얘기하고 싶은 분!${q.nVol ? ` <small>(지금 ${q.nVol}명 지원)</small>` : ''}</p>
      ${volBox(q)}${tv}</div>`;
  }
  if (ph === 'talk-speak') {
    return `<div class="center"><span class="qno">토크 카드</span>${talkCard(q)}
      ${q.isSpeaker
    ? '<div class="mine yes">🎤 내 차례! 이야기해 주세요</div>'
    : `<p class="sub"><b>${esc(q.speaker)}</b> 님이 이야기하는 중…<br>다음 차례에 얘기하고 싶다면 눌러 주세요.</p>${volBox(q)}`}
    </div>`;
  }
  if (ph === 'talk-vote') {
    return `<div class="center"><span class="qno">인정 투표</span>${talkCard(q)}
      ${q.isSpeaker
    ? '<div class="big-emoji">🫣</div><p class="sub">다른 사람들이 투표하는 중…<br>두근두근</p>'
    : `<h1><b>${esc(q.speaker)}</b> 님의 썰, 인정?</h1>
         <div class="vote2">
           <button class="choice yes ${q.my === 'y' ? 'picked' : ''}" data-act="tvote" data-v="y">👍<b>인정!</b></button>
           <button class="choice no ${q.my === 'n' ? 'picked' : ''}" data-act="tvote" data-v="n">🤏<b>아직 부족</b></button>
         </div>
         ${q.my ? '<p class="done-note">투표 완료! (바꿀 수 있어요)</p>' : ''}`}
    </div>`;
  }
  return `<div class="center"><span class="qno">투표 결과</span>${talkCard(q)}
    <div class="stamp ${q.ok ? 'ok' : 'no'}">${q.ok ? '인정!' : '아쉽…'}</div>
    <p class="count-line"><b>${esc(q.speaker)}</b> 님 · 👍 인정 <b>${q.yes}</b>명 <small>/ ${q.n}명</small></p>
    ${q.isSpeaker ? tv : volBox(q)}
  </div>`;
}

function balHead(q) {
  return `<span class="qno">밸런스 ${q.n}/${q.total}</span>${q.topic ? `<p class="topic">${esc(q.topic)}</p>` : ''}`;
}

function viewBal() {
  const q = S.q;
  const ph = S.phase;
  if (ph === 'bal-sum') {
    return `<div class="center"><div class="art-mid">${ART.balance()}</div><h1>밸런스 게임 <b>끝!</b></h1>${tv}</div>`;
  }
  if (ph === 'bal-pick') {
    return `<div class="vote">${balHead(q)}
      <button class="choice bal a ${q.my === 'a' ? 'picked' : ''}" data-act="bpick" data-v="a"><i>A</i>${esc(q.a)}</button>
      <div class="vs-mini">VS</div>
      <button class="choice bal b ${q.my === 'b' ? 'picked' : ''}" data-act="bpick" data-v="b"><i>B</i>${esc(q.b)}</button>
      <p class="done-note">${q.my ? '선택 완료! (공개 전까지 바꿀 수 있어요)' : '&nbsp;'}</p>
    </div>`;
  }
  const total = q.ca + q.cb;
  const bar = (k, text, n) => `<div class="bar ${k} ${q.my === k ? 'mine' : ''}"><span class="bar-fill" style="width:${total ? Math.round((n / total) * 100) : 0}%"></span>
    <span class="bar-text">${k.toUpperCase()}. ${esc(text)} ${q.my === k ? '<em>내 선택</em>' : ''}</span><b>${n}<small>표</small></b></div>`;
  const bars = `${bar('a', q.a, q.ca)}${bar('b', q.b, q.cb)}`;
  if (ph === 'bal-show') {
    return `<div class="vote">${balHead(q)}${bars}<p class="sub center-text">왜 그걸 골랐는지 이유를 말해 주세요!<br>웃기거나 공감 가는 답변에 투표할 거예요.</p>${tv}</div>`;
  }
  if (ph === 'bal-best') {
    return `<div class="vote">${balHead(q)}
      <h1>🏅 <b>베스트 답변</b>은 누구?</h1>
      <p class="guide">이유가 가장 웃기거나 공감 간 사람을 뽑아 주세요. (나는 뽑을 수 없어요)</p>
      ${q.cands.length ? `<div class="names">${q.cands.map((c) => `<button class="choice name ${q.vote === c.id ? 'picked' : ''}" data-act="bbest" data-id="${c.id}"><i class="${c.v}">${c.v.toUpperCase()}</i>${esc(c.name)}</button>`).join('')}</div>` : '<p class="sub">뽑을 사람이 없어요.</p>'}
      ${q.vote ? '<p class="done-note">투표 완료! (바꿀 수 있어요)</p>' : ''}
    </div>`;
  }
  const mine = q.rows.find((r) => r.me);
  const max = Math.max(1, ...q.rows.map((r) => r.n));
  return `<div class="vote">${balHead(q)}
    <h1>🏅 베스트 답변 <b>득표 결과</b></h1>
    ${mine && mine.win ? '<div class="mine yes">🏅 내가 베스트 답변!</div>' : ''}
    ${q.rows.map((r) => `<div class="bar ${r.win ? 'win' : ''} ${r.me ? 'mine' : ''}"><span class="bar-fill" style="width:${Math.round((r.n / max) * 100)}%"></span>
      <span class="bar-text">${r.win ? '🏅 ' : ''}${esc(r.name)} ${r.me ? '<em>나</em>' : ''}</span><b>${r.n}<small>표</small></b></div>`).join('')}
    ${tv}
  </div>`;
}

function viewAward() {
  const q = S.q;
  if (S.phase === 'award-show') {
    return `<div class="center award">
      <div class="art-mid">${ART.award()}</div>
      <p class="sub">${q.winners.length > 1 ? '공동 1등!' : '오늘의 솔로 1등'}</p>
      <h1 class="winner">${q.winners.map(esc).join(' · ')}</h1>
      <p class="count-line">솔로력 <b>${q.top}</b>점</p>
      ${q.isWinner ? '<div class="mine yes">🏆 축하해요! 내가 1등!</div>' : '<p class="sub">큰 박수! 👏</p>'}
    </div>`;
  }
  return `<div class="center"><div class="big-emoji ${S.phase === 'award-drum' ? 'shake' : ''}">${S.phase === 'award-drum' ? '🥁' : '🏆'}</div>
    <h1>${S.phase === 'award-drum' ? '두구두구두구…' : '시상식'}</h1><p class="sub">오늘의 솔로 1등은…?</p>${tv}</div>`;
}

/** 2차 참여 투표: 진행자가 TV에서 투표를 열어 둔 동안 뜬다. 고른 뒤에도 다시 고를 수 있다. */
function viewNext() {
  const my = S.next.my;
  const b = (k) => `<button class="next-choice ${k} ${my === k ? 'picked' : my ? 'dim' : ''}" data-act="next-vote" data-v="${k}" aria-pressed="${my === k}">${esc(NEXT_INFO[k])}${my === k ? '<em>내가 고른 답</em>' : ''}</button>`;
  return `<div class="center next2">
    <div class="big-emoji">🍻</div>
    <h1>${esc(NEXT_INFO.ask)}</h1>
    <p class="sub">${esc(NEXT_INFO.sub)}<br><b class="next-short">💬 ${esc(NEXT_INFO.short)}</b></p>
    <ul class="next-info">${NEXT_INFO.items.map(([k, v]) => `<li><b>${esc(k)}</b><span>${esc(v)}</span></li>`).join('')}</ul>
    ${b('yes')}${b('no')}
    <p class="guide">${my ? `<b>“${esc(NEXT_INFO[my])}”</b>로 골랐어요. 마음이 바뀌면 다른 쪽을 눌러 주세요.` : '둘 중 하나를 눌러 주세요. 고른 뒤에도 바꿀 수 있어요.'}</p>
  </div>`;
}

// ───────────────────────── 화면 고르기·그리기 ─────────────────────────
function currentView() {
  if (stopped) return ['stopped', viewStopped];
  if (mode === 'form') return ['form', viewForm];
  if (!S) return ['connecting', viewConnecting];
  // 2차 참여 투표가 열려 있으면 어느 단계에 있든 그 화면을 먼저 보여 준다(마감하면 원래 화면으로 돌아온다).
  if (S.next) return ['next', viewNext];
  const q = S.q || {};
  const ph = S.phase;
  if (ph === 'lobby') return ['lobby', viewLobby];
  if (ph === 'chk-collect') return ['chk-collect:' + (q.mine && !chkEditing ? 'sent' : 'edit'), viewCheckCollect];
  if (ph === 'chk-reveal') return ['chk-reveal:' + q.n, viewCheckReveal];
  if (ph === 'chk-sum') return ['chk-sum', viewCheckSum];
  if (ph.startsWith('talk-')) return [ph + ':' + q.text, viewTalk];
  if (ph.startsWith('bal-')) return [ph + ':' + q.n, viewBal];
  if (ph.startsWith('award-')) return [ph, viewAward];
  return ['lobby', viewLobby];
}

function render() {
  const [key, build] = currentView();
  const html = build();
  if (html !== viewHtml) {
    const fresh = key !== viewKey;
    viewHtml = html;
    app.innerHTML = html;
    // 화면 종류가 바뀔 때만 등장 움직임을 틀고 맨 위로 올린다(투표 수가 바뀔 때마다 튀지 않게)
    app.classList.toggle('fresh', fresh);
    if (fresh) {
      viewKey = key;
      document.body.dataset.view = key.split(':')[0];
      app.scrollTop = 0;
      window.scrollTo(0, 0);
      const auto = [$('#roomInput'), $('#nameInput')].find((el) => el && !el.value);
      if (auto && key === 'form') auto.focus();
    }
  }
  const top = $('#top');
  top.hidden = !S || mode !== 'live' || !!stopped;
  if (S) {
    const r = rankOf(S.you.rank);
    $('#topName').textContent = S.you.name;
    const h = `<span class="top-rank">${r.emoji} ${esc(r.title)}</span>${stk(S.you.score)}`;
    if ($('#topRank')._html !== h) { $('#topRank')._html = h; $('#topRank').innerHTML = h; }
  }
  renderNet();
}

// ───────────────────────── 누르기·입력 ─────────────────────────
app.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act;
  keepAwake();
  if (act === 'reload') return location.reload();
  if (!S) return;
  const q = S.q || {};
  if (act === 'chk') {
    const i = Number(b.dataset.i);
    chk.list[i] = !chk.list[i];
    saveChk();
    render();
  } else if (act === 'chk-edit') {
    chkEditing = true;
    render();
  } else if (act === 'chk-send') {
    if (!send({ t: 'check', list: chk.list })) return toast('연결을 확인하는 중이에요. 잠시 뒤 다시 눌러 주세요.');
    chk.sent = true;
    saveChk();
    chkEditing = false;
    q.mine = [...chk.list]; // TV의 확인을 기다리지 않고 바로 "제출 완료"로 바꾼다
    if (navigator.vibrate) navigator.vibrate(40);
    render();
  } else if (act === 'tvote') {
    if (!send({ t: 'tvote', v: b.dataset.v })) return toast('연결을 확인하는 중이에요. 잠시 뒤 다시 눌러 주세요.');
    q.my = b.dataset.v;
    render();
  } else if (act === 'tvol') {
    const on = b.dataset.on === '1';
    if (!send({ t: 'tvol', on })) return toast('연결을 확인하는 중이에요. 잠시 뒤 다시 눌러 주세요.');
    q.vol = on ? (q.nVol || 0) + 1 : 0; // TV의 확인을 기다리지 않고 바로 표시한다(순서는 TV가 곧 다시 알려 준다)
    if (navigator.vibrate) navigator.vibrate(40);
    render();
  } else if (act === 'bpick') {
    if (!send({ t: 'bpick', v: b.dataset.v })) return toast('연결을 확인하는 중이에요. 잠시 뒤 다시 눌러 주세요.');
    q.my = b.dataset.v;
    render();
  } else if (act === 'bbest') {
    const id = Number(b.dataset.id);
    if (!send({ t: 'bbest', id })) return toast('연결을 확인하는 중이에요. 잠시 뒤 다시 눌러 주세요.');
    q.vote = id;
    render();
  } else if (act === 'next-vote') {
    const v = b.dataset.v === 'yes' ? 'yes' : 'no';
    if (!S.next) return;
    if (!send({ t: 'next', v })) return toast('연결을 확인하는 중이에요. 잠시 뒤 다시 눌러 주세요.');
    S.next.my = v; // TV의 확인을 기다리지 않고 바로 표시한다
    if (navigator.vibrate) navigator.vibrate(40);
    render();
  }
});

$('#promo').addEventListener('click', () => { $('#promo').hidden = true; });

app.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.id !== 'nameForm') return;
  if (!room) {
    // 주소에 방 코드가 없으면 여기서 받은 코드를 주소에 넣는다(새로고침해도 같은 방으로).
    const code = $('#roomInput').value.replace(/\D/g, '');
    if (code.length !== 4) { $('#roomInput').focus(); return toast('방 코드는 숫자 4자리예요.'); }
    const name = cleanText($('#nameInput').value, 8);
    if (!name) { $('#nameInput').focus(); return toast('이름을 입력해 주세요.'); }
    room = code;
    try { history.replaceState(null, '', 'play.html?room=' + code); } catch { /* 주소를 못 바꿔도 진행 */ }
  }
  const name = cleanText($('#nameInput').value, 8);
  if (!name) { $('#nameInput').focus(); return toast('이름을 입력해 주세요.'); }
  me.name = name;
  saveMe();
  joinErr = '';
  mode = 'live';
  keepAwake();
  render();
  connect();
});

// ───────────────────────── 시작 ─────────────────────────
if (resuming) {
  // 같은 방에 들어온 적이 있으면(새로고침·재접속) 이름을 다시 묻지 않는다.
  mode = 'live';
  connect();
}
letItSnow(14);
flySanta(document.body);
render();
window.__play = { get S() { return S; }, get online() { return online; }, send }; // 자동 테스트·점검용
