import * as DB from './db.js';
import * as E from './engines.js';
import { TEACHER_HASH } from './firebase-config.js';

const PAL = ['#e03131', '#1971c2', '#2f9e44', '#e67700', '#9c36b5', '#0c8599', '#d6336c', '#5f3dc4'];
const GAMES = {
  tuna: {
    name: '🐟 참치는 어디로', hid: false, rounds: false,
    init: E.tunaInit,
    rules: ['1~6라운드까지 진행해요.', '1라운드 물고기는 (모둠 수 × 5)마리, 2라운드부터는 (전 라운드 남은 수) × 2마리예요.',
      '매 차례 모든 모둠이 1~5마리 중 하나를 비공개로 골라요.', '모은 물고기는 한 라운드가 지날 때마다 1마리씩 줄어요.',
      '바다에 물고기가 0마리가 되면 즉시 종료돼요.', '종료 시 보유 마릿수가 점수, 1등 모둠은 +5점이고 점수는 월급으로 환산해요.'],
  },
  money: {
    name: '🏭 하늘에서 돈이 내리네', hid: true, rounds: false,
    init: E.moneyInit,
    rules: ['1~6라운드까지 진행해요.', '공장 운영(매연 +3, 5원) / 친환경 공장 운영(매연 +1, 3원) / 공장 가동 중지(매연 −1, 1원 감소) 중 하나를 골라요.',
      '총 매연이 (모둠 수 × 5)개 이상이면 모든 모둠이 환경 부담금 2원을 내요. 단, 그 라운드에 가동을 중지한 모둠은 면제예요.',
      '총 매연이 (모둠 수 × 5 + 10)개 이상이면 심각한 공기 오염으로 게임이 종료돼요.',
      '라운드가 끝나면 토의 시간이 있어요. ({talk})', '자산 1원 = 1점, 1등 모둠은 +5점이고 점수는 월급으로 환산해요.'],
  },
  forest: {
    name: '🌲 숲과 도시 보드게임', hid: true, rounds: true,
    init: E.forestInit,
    rules: ['7×7 보드의 모든 타일은 숲으로 시작해요. 🦌 동물이 사는 숲이 3곳 있어요.', '한 라운드는 1→…→끝 모둠→…→1 순서로 진행해요.',
      '턴마다 하나만 해요: 타일 행동(농장 짓기 / 도시 짓기 / 숲으로 되돌리기) 또는 선 행동(도로 1개 짓기).',
      '내 타일에서 세금을 걷어요. 농장 2원, 도시 4원. 도로로 연결된 내 타일은 1개마다 +1원이에요.',
      '농장과 연결되지 않은 굶주린 도시는 1원만 내요. 농장 1개에 연결할 수 있는 도시는 최대 2개예요.',
      '숲이 8칸 이하가 되면 산소 부족으로 게임이 종료돼요.', '세금 1원 = 1점, 세금이 가장 많은 모둠은 +5점이고 점수는 월급으로 환산해요.'],
  },
};

const app = document.getElementById('app');
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = n => n.toLocaleString('ko-KR');
const sg = n => (n > 0 ? '+' : '') + n;
const fmtMin = s => Number((s / 60).toFixed(1)) + '분';
const talkOf = o => (o && o.talk) || E.STG.map(x => x.t);
const talkText = () => { const tk = talkOf(room && room.set); return E.STG.map((s, i) => `${s.n} ${fmtMin(tk[i])}`).join(' · ') + ` · 총 ${fmtMin(tk.reduce((a, b) => a + b, 0))}`; };
const tq = typeof location !== 'undefined' && /[?&]teacher/.test(location.search || '');
const isTeacher = () => localStorage.getItem('cg:teacher') === '1';
const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('cg|' + s)))].map(x => x.toString(16).padStart(2, '0')).join('');
if (tq && (DB.MODE !== 'p2p' || !TEACHER_HASH)) localStorage.setItem('cg:teacher', '1');

let user = null, code = null, room = null, S = null, players = [], acts = {}, myAct = null;
const un = { room: null, pl: null, act: null, my: null, want: null };
const L = { pick: {}, px: null, tool: null, sel: null, mvp: null, msg: '', err: '', fatal: '', order: null, name: '', seq: -1, busy: false };
const procN = {}; let advancing = false;

const isHost = () => !!(room && user && room.hostUid === user.uid);
const mySlot = () => (room && user && room.slots ? room.slots.indexOf(user.uid) : -1);
const nm = i => (room && room.names && room.names[i]) || `${i + 1}모둠`;
const clone = () => JSON.parse(room.st);
const dot = i => `<span class="dot" style="background:${PAL[i]}"></span>`;
const commit = (t, extra) => DB.updateRoom(code, { st: JSON.stringify(t), ...(extra || {}) });
async function run(fn) { try { L.fatal = ''; await fn(); } catch (e) { console.error(e); L.fatal = friendly(e); render(); } }
function friendly(e) {
  const c = (e && e.code) || '';
  if (c.includes('permission-denied')) return '권한이 없어요. 교사 계정이 아니거나, 이미 시작된 방일 수 있어요. (보안 규칙을 확인해 주세요)';
  if (c.includes('unavailable') || c.includes('network')) return '인터넷 연결을 확인해 주세요.';
  return (e && e.message) || '알 수 없는 오류가 생겼어요.';
}

/* ───────── 시작 · 입장 · 나가기 ───────── */
DB.onStatus(s => { L.conn = s; render(); });
DB.onUser(u => {
  user = u;
  if (u && !code) { const last = localStorage.getItem('cg:last'); if (last) enter(last, true); }
  if (!u) leave();
  render();
});
async function enter(c, quiet) {
  c = (c || '').trim().toUpperCase();
  try {
    const r = await DB.getRoom(c);
    if (!r) { if (!quiet) L.err = '그런 방 코드가 없어요.'; localStorage.removeItem('cg:last'); render(); return false; }
    code = c; localStorage.setItem('cg:last', c); L.err = ''; subscribe(); return true;
  } catch (e) { L.err = friendly(e); render(); return false; }
}
function unsubAll() { ['room', 'pl', 'act', 'my'].forEach(k => { if (un[k]) un[k](); un[k] = null; }); un.want = null; acts = {}; myAct = null; }
function subscribe() {
  unsubAll();
  un.room = DB.watchRoom(code, r => {
    if (!r) { leave('방이 사라졌어요.'); return; }
    room = r; S = r.st ? JSON.parse(r.st) : null; advancing = false;
    if (L.seq !== r.seq) { L.pick = {}; L.px = null; L.tool = null; L.sel = null; L.mvp = null; L.msg = ''; L.seq = r.seq; }
    syncSubs(); hostProcess(); render();
  }, e => { L.fatal = friendly(e); render(); });
  un.pl = DB.watchPlayers(code, l => { players = l.sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0)); render(); }, e => { L.fatal = friendly(e); render(); });
}
function syncSubs() {
  const want = isHost() ? 'host' : 's' + mySlot();
  if (un.want === want) return;
  un.want = want;
  if (un.act) un.act(); if (un.my) un.my(); un.act = un.my = null; acts = {}; myAct = null;
  if (want === 'host') un.act = DB.watchActions(code, m => { acts = m; hostProcess(); render(); }, e => { L.fatal = friendly(e); render(); });
  else if (mySlot() >= 0) un.my = DB.watchMyAction(code, mySlot(), a => { myAct = a; render(); }, e => { L.fatal = friendly(e); render(); });
}
function leave(msg) {
  unsubAll(); code = null; room = null; S = null; players = []; localStorage.removeItem('cg:last');
  if (msg) L.err = msg; render();
}
const genCode = () => { const cs = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 5; i++) s += cs[Math.floor(Math.random() * cs.length)]; return s; };

/* ───────── 교사(방장) 처리 ───────── */
function hostProcess() {
  if (!isHost() || !room || room.phase !== 'play' || !S) return;
  if (S.phase !== 'vote' && S.phase !== 'turn') return;
  const lk = Array.from({ length: S.n }, (_, i) => { const a = acts[i]; return !!(a && a.seq === room.seq && a.locked); });
  if (JSON.stringify(lk) !== JSON.stringify(room.lk || [])) DB.updateRoom(code, { lk }).catch(e => { L.fatal = friendly(e); render(); });
  if (room.game === 'forest' && S.phase === 'turn' && !advancing) {
    const cur = S.order[S.t], a = acts[cur];
    if (lk[cur] && procN[cur] !== a.n) {
      procN[cur] = a.n; advancing = true;
      const e = E.forestCheck(S, a.data || {});
      const p = e ? DB.updateRoom(code, { err: { slot: cur, n: a.n, msg: e } })
        : (() => { const t = clone(); E.forestApply(t, a.data); return commit(t, { err: null }); })();
      p.catch(x => { advancing = false; L.fatal = friendly(x); render(); });
      if (e) advancing = false;
    }
  }
}
function beep() { try { const a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(); o.connect(a.destination); o.frequency.value = 880; o.start(); setTimeout(() => { o.stop(); a.close(); }, 400); } catch (e) { } }
const remain = k => (k.done ? 0 : k.run ? Math.max(0, Math.ceil((k.endAt - Date.now()) / 1000)) : k.left);
function stageAdvance(k, talk) {
  if (k.st >= 2) { k.run = false; k.left = 0; k.done = true; return; }
  k.st++; k.left = talkOf({ talk })[k.st]; if (k.run) k.endAt = Date.now() + k.left * 1000;
}
setInterval(() => {
  if (!room || !S || room.game !== 'money' || S.phase !== 'talk' || !S.tk) return;
  if (isHost() && S.tk.run && !S.tk.done && !advancing && Date.now() >= S.tk.endAt) {
    advancing = true; beep(); const t = clone(); stageAdvance(t.tk, t.talk); run(() => commit(t));
  }
  updTimer();
}, 500);
function updTimer() {
  const el = $('tm'); if (!el || !S || !S.tk) return;
  const l = remain(S.tk); el.textContent = Math.floor(l / 60) + ':' + ('0' + (l % 60)).slice(-2);
}

/* ───────── 화면 동작 (window.A) ───────── */
const A = window.A = {
  async login() { await run(() => DB.signIn($('ln') ? $('ln').value : '')); },
  async logout() { leave(); await DB.signOut(); },
  async join() {
    const c = $('jc').value.trim().toUpperCase(), n = ($('jn').value || '').trim() || user.name;
    L.name = n; L.err = '';
    if (!c) { L.err = '방 코드를 입력해 주세요.'; render(); return; }
    if (!n) { L.err = '모둠 이름을 입력해 주세요.'; render(); return; }
    await run(async () => {
      const r = await DB.getRoom(c);
      if (!r) { L.err = '그런 방 코드가 없어요.'; render(); return; }
      if (r.phase === 'lobby') await DB.setPlayer(c, user.uid, { name: n, display: user.name, joinedAt: Date.now() });
      await enter(c);
    });
  },
  async saveName() {
    const n = ($('nm2').value || '').trim(); if (!n) return; L.name = n;
    await run(() => DB.setPlayer(code, user.uid, { name: n, display: user.name }));
  },
  async joinHere() {
    const n = ($('nm2').value || '').trim() || user.name; L.name = n;
    if (!n) { L.fatal = '모둠 이름을 입력해 주세요.'; render(); return; }
    await run(() => DB.setPlayer(code, user.uid, { name: n, display: user.name, joinedAt: Date.now() }));
  },
  async create() {
    if (!isTeacher()) return;
    const g = $('cg').value; L.err = '';
    await run(async () => {
      const data = { hostUid: user.uid, hostName: user.name || '교사', game: g, phase: 'lobby', set: { rounds: 6, hid: GAMES[g].hid, rate: 10000 }, slots: [], names: [], st: '', seq: 1, lk: [], err: null, created: Date.now() };
      let c = '', made = false;
      for (let i = 0; i < 6 && !made; i++) {
        c = genCode();
        if (DB.MODE !== 'p2p' && await DB.getRoom(c)) continue;
        try { await DB.createRoom(c, data); made = true; } catch (e) { if (e.code !== 'id-taken') throw e; }
      }
      if (!made) throw new Error('방 코드를 만들지 못했어요. 다시 시도해 주세요.');
      await enter(c);
    });
  },
  leave() { leave(); },
  kick(uid) { run(() => DB.delPlayer(code, uid)); },
  shuffle() {
    const ids = players.map(p => p.uid);
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    L.order = ids; render();
  },
  setSet(k, v) { run(() => DB.updateRoom(code, { set: { ...room.set, [k]: v } })); },
  start() {
    run(async () => {
      const list = ordered().slice(0, 8), n = list.length;
      if (n < 2) { L.err = '모둠이 2개 이상 있어야 시작할 수 있어요.'; render(); return; }
      const set = { ...room.set }, s = GAMES[room.game].init(n, set);
      await DB.updateRoom(code, { phase: 'play', slots: list.map(p => p.uid), names: list.map((p, i) => p.name || `${i + 1}모둠`), set, st: JSON.stringify(s), seq: room.seq + 1, lk: [], err: null });
    });
  },
  again() { run(() => DB.updateRoom(code, { phase: 'lobby', st: '', slots: [], names: [], seq: room.seq + 1, lk: [], err: null })); },
  // 투표형 게임
  pick(i, v) { L.pick[i] = v; render(); },
  px(i) { L.px = i; render(); },
  lock(i) { const v = L.pick[i]; if (v == null) return; run(() => DB.setAction(code, i, { seq: room.seq, locked: true, n: Date.now(), v })).then(() => { L.px = null; }); },
  unlock(i) { run(() => DB.setAction(code, i, { seq: room.seq, locked: false, n: Date.now(), v: null })); },
  resolve() {
    if (!isHost() || !(room.lk || []).length || (room.lk || []).some(x => !x) || room.lk.length < S.n) return;
    run(() => {
      const t = clone(), votes = Array.from({ length: t.n }, (_, i) => acts[i] && acts[i].v);
      if (room.game === 'tuna') E.tunaResolve(t, votes); else E.moneyResolve(t, votes);
      return commit(t);
    });
  },
  next() {
    if (!isHost()) return;
    run(() => {
      const t = clone(); let bump = false;
      if (room.game === 'tuna') { E.tunaNext(t); bump = t.phase === 'vote'; }
      else if (room.game === 'money') { if (t.phase === 'result') E.moneyNext(t); else if (t.phase === 'talk') { E.moneyRound(t); bump = true; } }
      else { E.forestNext(t); bump = t.phase === 'turn'; }
      return commit(t, bump ? { seq: room.seq + 1, lk: [], err: null } : {});
    });
  },
  // 토의 타이머
  tkToggle() { run(() => { const t = clone(), k = t.tk; if (k.run) { k.left = remain(k); k.run = false; } else { k.endAt = Date.now() + k.left * 1000; k.run = true; } return commit(t); }); },
  tkSkip() { run(() => { const t = clone(); stageAdvance(t.tk, t.talk); return commit(t); }); },
  tkAdd(sec) { run(() => { const t = clone(), k = t.tk; if (k.done) return; if (k.run) k.endAt = Math.max(Date.now() + 1000, k.endAt + sec * 1000); else k.left = Math.max(1, k.left + sec); return commit(t); }); },
  setTalk(i, v) { const tk = talkOf(room.set).slice(); tk[i] = Math.max(10, Math.min(3600, Math.round((+v || 0) * 60) || tk[i])); A.setSet('talk', tk); },
  async tUnlock() { const h = await sha($('tg') ? $('tg').value : ''); if (h === TEACHER_HASH) { localStorage.setItem('cg:teacher', '1'); L.err = ''; } else L.err = '교사 암호가 맞지 않아요.'; render(); },
  async tHash() { const v = ($('tp') ? $('tp').value : '').trim(); L.hashOut = v ? await sha(v) : ''; render(); },
  tExit() { localStorage.removeItem('cg:teacher'); L.hashOut = ''; render(); },
  setRate(v) { A.setSet('rate', Math.max(0, +v || 0)); },
  // 숲과 도시
  tool(k) { L.tool = k; L.sel = null; L.msg = ''; render(); },
  tile(r, c) {
    if (!canAct()) return;
    if (L.mvp) {
      if (L.mvp.opts.some(p => p[0] === r && p[1] === c)) submit({ ...L.mvp.a, dest: { r, c } });
      return;
    }
    if (!L.tool) { L.msg = '먼저 행동을 골라 주세요'; render(); return; }
    if (L.tool === 'R') { L.msg = '도로는 타일 사이의 선을 눌러 주세요'; render(); return; }
    const e = E.forestCheck(S, { tool: L.tool, r, c });
    if (e && e !== E.NEEDDEST) { L.msg = e; L.sel = null; } else { L.sel = { k: 't', r, c }; L.msg = ''; }
    render();
  },
  edge(k) {
    if (!canAct()) return;
    if (L.mvp) return;
    if (L.tool !== 'R') { L.msg = '🛣️ 도로 짓기를 고른 뒤 선을 눌러 주세요'; render(); return; }
    const e = E.forestCheck(S, { tool: 'R', key: k });
    if (e) { L.msg = e; L.sel = null; } else { L.sel = { k: 'e', key: k }; L.msg = ''; }
    render();
  },
  cancel() { L.sel = null; L.mvp = null; L.msg = ''; render(); },
  ok() {
    const s = L.sel; if (!s || !canAct()) return;
    const a = s.k === 'e' ? { tool: 'R', key: s.key } : { tool: L.tool, r: s.r, c: s.c };
    const e = E.forestCheck(S, a);
    if (e === E.NEEDDEST) { L.mvp = { a, opts: E.animalOpts(S, a.r, a.c) }; L.sel = null; L.msg = '🦌 동물이 이동할 숲을 눌러 주세요 (깜빡이는 타일 중 선택)'; render(); return; }
    if (e) { L.msg = e; render(); return; }
    submit(a);
  },
};
function submit(a) {
  const cur = S.order[S.t];
  L.sel = null; L.tool = null; L.mvp = null; L.msg = ''; L.px = null;
  run(() => DB.setAction(code, cur, { seq: room.seq, locked: true, n: Date.now(), data: a }));
}
function pendingFor(cur) {
  const a = isHost() ? acts[cur] : myAct;
  return !!(a && a.seq === room.seq && a.locked && !(room.err && room.err.n === a.n));
}
function canAct() {
  if (!room || !S || room.phase !== 'play' || room.game !== 'forest' || S.phase !== 'turn') return false;
  const cur = S.order[S.t];
  return (mySlot() === cur || (isHost() && L.px === cur)) && !pendingFor(cur);
}
function ordered() {
  const base = players.slice();
  if (L.order) base.sort((a, b) => { const x = L.order.indexOf(a.uid), y = L.order.indexOf(b.uid); return (x < 0 ? 999 : x) - (y < 0 ? 999 : y); });
  return base;
}

/* ───────── 화면 ───────── */
function render() {
  const ae = document.activeElement, fid = ae && ae.id && app.contains(ae) ? ae.id : null;
  const fv = fid ? ae.value : null, fs = fid && ae.selectionStart != null ? [ae.selectionStart, ae.selectionEnd] : null;
  let h = '';
  if (L.conn === 'lost') h += `<div class="card warn err">📡 교사 컴퓨터와 연결이 끊겼어요. 다시 연결하는 중이에요…</div>`;
  if (L.fatal) h += `<div class="card warn err">⚠️ ${esc(L.fatal)}</div>`;
  if (!user) h += loginView();
  else if (!code || !room) h += homeView();
  else h += roomView();
  app.innerHTML = h;
  if (fid && $(fid)) { const e = $(fid); e.focus(); if (fv != null && e.tagName === 'INPUT' && (e.type === 'text' || e.type === 'password')) { e.value = fv; if (fs) try { e.setSelectionRange(fs[0], fs[1]); } catch (x) { } } }
  updTimer();
}
function loginView() {
  const loc = DB.MODE === 'local';
  return `<h1>🎲 모둠 보드게임 교실</h1><p class="sub">참치는 어디로 · 하늘에서 돈이 내리네 · 숲과 도시</p>`
    + (loc ? `<div class="card warn"><b>🧪 연습 모드</b><br>이 컴퓨터의 같은 브라우저에서 탭을 여러 개 열고, 탭마다 다른 이름으로 시작하면 교사·학생 화면을 미리 써 볼 수 있어요. 실제 수업에서는 README의 설정을 먼저 해 주세요.</div>
       <div class="card"><label>이 탭에서 사용할 이름</label><input type="text" id="ln" placeholder="예: 선생님, 1모둠 대표" style="margin:8px 0"><button class="p w" onclick="A.login()">연습 모드로 시작</button></div>`
      : `<div class="card"><p style="margin-top:0">학교(또는 개인) 구글 계정으로 로그인해요.</p><button class="p w" onclick="A.login()">Google 계정으로 로그인</button></div>`);
}
function homeView() {
  let h = `<div class="top"><h1 style="margin:0">🎲 모둠 보드게임 교실</h1>${DB.MODE === 'p2p' ? '' : `<div class="row"><span class="mu">${esc(user.name)}</span><button onclick="A.logout()">로그아웃</button></div>`}</div>`;
  if (L.err) h += `<p class="err">${esc(L.err)}</p>`;
  h += `<div class="card"><h2>🙋 방에 입장하기</h2>
       <div class="grid"><div><label class="mu">방 코드</label><input type="text" id="jc" maxlength="8" placeholder="예: AB3K7" style="text-transform:uppercase"></div>
       <div><label class="mu">모둠 이름</label><input type="text" id="jn" maxlength="12" value="${esc(L.name)}" placeholder="예: 1모둠"></div></div>
       <button class="p w" style="margin-top:10px" onclick="A.join()">입장</button></div>`;
  if (isTeacher()) h += createCard();
  else if (tq && DB.MODE === 'p2p' && TEACHER_HASH) h += `<div class="card"><h2>👩‍🏫 교사 확인</h2><input type="password" id="tg" placeholder="교사 암호" style="margin-bottom:8px"><button class="w" onclick="A.tUnlock()">교사 모드 열기</button></div>`;
  return h;
}
function createCard() {
  const note = { firebase: '교사로 등록된 계정만 방을 만들 수 있어요.', p2p: '이 컴퓨터가 게임을 진행해요. 수업이 끝날 때까지 이 탭을 닫지 마세요.', local: '연습 모드에서는 누구나 만들 수 있어요.' }[DB.MODE];
  return `<div class="card"><h2>👩‍🏫 교사: 새 게임방 만들기</h2>
       <select id="cg">${Object.keys(GAMES).map(k => `<option value="${k}">${GAMES[k].name}</option>`).join('')}</select>
       <button class="w" style="margin-top:10px" onclick="A.create()">방 만들기</button>
       <p class="mu" style="margin:8px 0 0">${note}</p>`
    + (DB.MODE === 'p2p' ? `<details style="margin-top:10px"><summary>🔐 교사 암호 만들기 ${TEACHER_HASH ? '(설정됨)' : '(아직 없음)'}</summary>
         <p class="mu">암호를 정하고 아래 값을 <b>js/firebase-config.js</b>의 <code>TEACHER_HASH</code>에 붙여 넣어 GitHub에 올리면, 학생이 교사 주소(?teacher)로 들어와도 암호 없이는 방을 만들 수 없어요.</p>
         <div class="row"><input type="text" id="tp" placeholder="새 교사 암호" style="flex:1;width:auto"><button onclick="A.tHash()">값 만들기</button></div>
         ${L.hashOut ? `<p class="mu" style="word-break:break-all;margin-bottom:0"><code>${esc(L.hashOut)}</code></p>` : ''}</details>` : '')
    + `<button style="margin-top:10px" onclick="A.tExit()">교사 모드 끝내기</button></div>`;
}
function roleLabel() {
  if (isHost()) return '교사(방장)';
  const s = mySlot(); if (s >= 0) return `${dot(s)} ${esc(nm(s))}`;
  return room.phase === 'lobby' ? '대기 중' : '관전 중';
}
function roomView() {
  const g = GAMES[room.game];
  let h = `<div class="top"><div><b style="font-size:1.1rem">${g.name}</b><div class="mu">${roleLabel()}</div></div><div class="row"><span class="code">${esc(code)}</span><button onclick="A.leave()">나가기</button></div></div>`;
  h += room.phase === 'lobby' ? lobbyView() : playView();
  return h;
}
function lobbyView() {
  const g = GAMES[room.game], host = isHost(), me = players.find(p => p.uid === user.uid), list = ordered();
  let h = `<div class="card warn"><b>🤫 금지 사항</b><br>모둠 간 대화는 금지! 게임 중에는 속삭이는 소리로 모둠 토의를 진행해요.</div>`;
  h += `<div class="card"><h2>📜 진행 규칙</h2><ol style="margin:0;padding-left:20px;font-size:.9rem">${g.rules.map(r => `<li>${esc(r.replace('{talk}', talkText()))}</li>`).join('')}</ol></div>`;
  h += `<div class="card"><h2>👥 참가 모둠 (${list.length})</h2>`;
  h += list.length ? list.map((p, i) => `<div class="pl">${dot(i)}<b style="flex:1">${esc(p.name)}</b><span class="mu">${esc(p.display || '')}</span>${host ? `<button onclick="A.kick('${esc(p.uid)}')">내보내기</button>` : ''}</div>`).join('') : '<p class="mu">아직 아무도 없어요. 학생들에게 방 코드를 알려 주세요.</p>';
  if (list.length > 8) h += '<p class="err">모둠은 최대 8개예요. 9번째부터는 관전자가 돼요.</p>';
  h += '</div>';
  if (!host) {
    h += `<div class="card"><label class="mu">우리 모둠 이름</label><div class="row" style="margin-top:6px"><input type="text" id="nm2" maxlength="12" value="${esc(me ? me.name : L.name || user.name)}" style="flex:1;width:auto">`
      + (me ? `<button onclick="A.saveName()">이름 저장</button></div><p class="mu" style="margin:8px 0 0">✅ 입장했어요. 선생님이 시작할 때까지 기다려 주세요.</p>`
        : `<button class="p" onclick="A.joinHere()">입장</button></div>`) + '</div>';
  } else {
    h += `<div class="card"><h2>⚙️ 게임 설정</h2><div class="row">`;
    if (g.rounds) h += `<label>라운드 수</label><input type="number" min="1" max="12" value="${room.set.rounds}" style="width:80px" onchange="A.setSet('rounds',Math.max(1,Math.min(12,+this.value||1)))">`;
    h += `<label>1점당 월급(원)</label><input type="number" min="0" value="${room.set.rate}" style="width:130px" onchange="A.setRate(this.value)"></div>`;
    if (room.game === 'money') { const tk = talkOf(room.set); h += `<div class="row" style="margin-top:10px"><b>🗣️ 라운드 후 토의 시간(분)</b>` + E.STG.map((s, i) => `<label class="mu">${s.n}</label><input type="number" min="0.5" max="60" step="0.5" value="${Number((tk[i] / 60).toFixed(1))}" style="width:72px" onchange="A.setTalk(${i},this.value)">`).join('') + `</div>`; }
    if (g.hid) h += `<details style="margin-top:10px"><summary>교사용 설정 (히든 규칙)</summary><label class="row" style="margin-top:8px"><input type="checkbox" ${room.set.hid ? 'checked' : ''} onchange="A.setSet('hid',this.checked)"> 히든 규칙 적용 <span class="mu">(학생 화면에는 규칙 목록으로 나오지 않아요)</span></label></details>`;
    h += `</div>`;
    h += `<div class="row"><button onclick="A.shuffle()" style="flex:1">🔀 모둠 순서 섞기</button><button class="p" style="flex:2" onclick="A.start()" ${list.length < 2 ? 'disabled' : ''}>게임 시작</button></div>`;
    if (L.err) h += `<p class="err">${esc(L.err)}</p>`;
    h += `<p class="mu">모둠 번호와 숲 게임의 차례는 위 목록의 순서를 따라요.</p>`;
  }
  return h;
}
function playView() {
  if (!S) return '<p class="mu">불러오는 중…</p>';
  if (S.phase === 'end') return endView();
  return { tuna: tunaView, money: moneyView, forest: forestView }[room.game]();
}
const whisper = () => `<div class="card warn"><b>🤫 금지 사항</b><br>모둠 간 대화 금지! 속삭이는 소리로 모둠 토의를 해요.</div>`;
const nextBtn = (label) => isHost() ? `<button class="p w" onclick="A.next()">${label}</button>` : `<p class="mu" style="text-align:center">선생님이 다음으로 넘기면 계속돼요.</p>`;

// 모둠별 비공개 선택 카드
function voteCards(opts, hint) {
  const host = isHost(), me = mySlot(), lk = room.lk || [];
  let h = '<div class="grid">';
  for (let i = 0; i < S.n; i++) {
    const mine = i === me, px = host && L.px === i;
    const done = mine && !host ? !!(myAct && myAct.seq === room.seq && myAct.locked) : !!lk[i]; // 내 카드는 내 선택을 바로 반영
    h += `<div class="card" style="margin:0"><div class="row" style="justify-content:space-between;margin-bottom:8px"><b>${dot(i)} ${esc(nm(i))}${mine ? ' (나)' : ''}</b><span class="badge ${done ? 'ok' : ''}">${done ? '선택 완료 ✓' : '선택 중'}</span></div>`;
    if (mine || px) {
      if (done) {
        h += (mine && myAct && myAct.v != null ? `<p class="mu">내 선택: <b>${esc(hint(myAct.v))}</b></p>` : '<p class="mu">선택은 비공개예요. 모두 끝나면 함께 공개돼요.</p>') + `<button onclick="A.unlock(${i})">다시 선택</button>`;
      } else {
        h += opts(i) + `<button class="p w" style="margin-top:6px" ${L.pick[i] == null ? 'disabled' : ''} onclick="A.lock(${i})">선택 확정</button>`;
      }
    } else if (host && !done) h += `<button onclick="A.px(${i})">대신 입력</button>`;
    else h += '<p class="mu" style="margin:0">선택은 비공개예요.</p>';
    h += '</div>';
  }
  return h + '</div>';
}
function resolveBtn() {
  if (!isHost()) return `<p class="mu" style="text-align:center;margin-top:12px">모든 모둠이 선택하면 선생님이 결과를 공개해요. (${(room.lk || []).filter(Boolean).length}/${S.n})</p>`;
  const lk = room.lk || [], all = lk.length >= S.n && lk.every(Boolean);
  return `<div style="margin:12px 0"><button class="p w" ${all ? '' : 'disabled'} onclick="A.resolve()">${all ? '📣 결과 공개' : `모든 모둠이 선택하면 공개할 수 있어요 (${lk.filter(Boolean).length}/${S.n})`}</button></div>`;
}
function histTable(cell, extra) {
  let h = `<div class="scroll"><table><tr><th>라운드</th>${S.hist[0] && S.hist[0].pool != null ? '<th>시작</th>' : ''}`;
  for (let i = 0; i < S.n; i++) h += `<th>${esc(nm(i))}</th>`;
  h += `<th>${extra[0]}</th>${extra[1] ? `<th>${extra[1]}</th>` : ''}</tr>`;
  S.hist.forEach(r => { h += `<tr><td>${r.round}</td>${r.pool != null ? `<td>${r.pool}</td>` : ''}${Array.from({ length: S.n }, (_, i) => `<td>${cell(r, i)}</td>`).join('')}${extra[2](r)}</tr>`; });
  return h + '</table></div>';
}

/* ── 1. 참치 ── */
function tunaView() {
  const hold = () => `<div class="grid">${S.groups.map((g, i) => `<div class="card" style="margin:0"><span class="mu">${dot(i)} ${esc(nm(i))}</span><div style="font-size:1.6rem;font-weight:800">${g.fish}<span class="mu" style="font-size:.9rem"> 마리 보유</span></div></div>`).join('')}</div>`;
  const hist = () => S.hist.length ? `<div class="card" style="margin-top:12px"><h2>라운드 기록</h2>${histTable((r, i) => r.caught[i], ['남은 물고기', '', r => `<td>${r.remaining}</td>`])}</div>` : '';
  if (S.phase === 'vote') {
    return `<h1>라운드 ${S.round} / 6</h1>${whisper()}<div class="card pool"><div class="mu">현재 바다의 물고기</div><div class="big">${fmt(S.pool)}</div><div class="mu">마리</div></div>`
      + voteCards(i => `<div class="chips">${[1, 2, 3, 4, 5].map(k => `<button class="chip ${L.pick[i] === k ? 'sel' : ''}" onclick="A.pick(${i},${k})">${k}</button>`).join('')}</div>`, v => v + '마리')
      + resolveBtn() + hist();
  }
  const r = S.hist[S.hist.length - 1];
  return `<h1>라운드 ${r.round} 결과</h1><div class="card"><div class="grid">${S.groups.map((g, i) => `<div><div class="mu">${dot(i)} ${esc(nm(i))}</div><div style="font-size:1.4rem;font-weight:800">🎣 ${r.caught[i]}마리</div>${r.votes[i] !== r.caught[i] ? `<div class="mu">(선택 ${r.votes[i]}마리, 물고기 부족)</div>` : ''}</div>`).join('')}</div></div>`
    + `<div class="card pool"><div class="mu">잡기 전 ${r.pool}마리 → 남은 물고기</div><div class="big">${r.remaining}</div>${S.over ? `<p><b>${esc(S.over)}</b></p>` : `<p class="mu">모둠별 보유 물고기는 1마리씩 차감됐어요.<br>다음 라운드 물고기: <b>${r.remaining * 2}마리</b></p>`}</div>`
    + `<h2>현재 보유 물고기</h2>${hold()}<div style="margin-top:12px">${nextBtn(S.over ? '최종 결과 보기' : '다음 라운드 ▶')}</div>${hist()}`;
}

/* ── 2. 하늘에서 돈이 내리네 ── */
function gauge() {
  const T = S.n * 5, mx = T + 10, p = Math.min(100, S.smoke / mx * 100), c = S.smoke >= T ? '#e03131' : (S.smoke >= T * .7 ? '#f59f00' : '#868e96');
  return `<div class="card"><div class="row" style="justify-content:space-between"><b>💨 총 매연</b><b style="font-size:1.6rem">${S.smoke}개</b></div><div class="gauge"><i style="width:${p}%;background:${c}"></i><div class="mk" style="left:${T / mx * 100}%"><span>${T} 부담금</span></div><div class="mk" style="left:99.5%"><span style="transform:translateX(-100%)">${mx} 종료</span></div></div><div class="mu">${T}개 이상 → 모둠마다 환경 부담금 −2원 (가동 중지 모둠 면제) · ${mx}개 이상 → 게임 종료</div></div>`;
}
function moneyView() {
  const CH = E.CH;
  const assets = () => `<div class="grid">${S.groups.map((g, i) => `<div class="card" style="margin:0"><span class="mu">${dot(i)} ${esc(nm(i))}</span><div style="font-size:1.6rem;font-weight:800">${g.money}<span class="mu" style="font-size:.9rem"> 원</span></div></div>`).join('')}</div>`;
  const hist = () => S.hist.length ? `<div class="card" style="margin-top:12px"><h2>지난 라운드</h2>${histTable((r, i) => CH[r.choices[i]].e, ['총 매연', '부담금', r => `<td>${r.smoke}</td><td>${r.fee ? '−2' : '-'}</td>`])}<p class="mu">🏭 공장 운영 · 🌱 친환경 · ⏸️ 가동 중지</p></div>` : '';
  if (S.phase === 'vote') {
    return `<h1>라운드 ${S.round} / 6</h1>${whisper()}${gauge()}`
      + voteCards(i => Object.keys(CH).map(k => `<button class="opt ${L.pick[i] === k ? 'sel' : ''}" onclick="A.pick(${i},'${k}')">${CH[k].e} ${CH[k].n}<small>${CH[k].d}</small></button>`).join(''), v => CH[v].e + ' ' + CH[v].n)
      + resolveBtn() + hist();
  }
  if (S.phase === 'result') {
    const r = S.hist[S.hist.length - 1];
    let h = `<h1>라운드 ${r.round} 결과</h1><div class="card"><div class="grid">`;
    S.groups.forEach((g, i) => {
      const fb = r.fee ? r.feeBy[i] : 0, net = r.gain[i] + r.bonus[i] - fb;
      h += `<div><div class="mu">${dot(i)} ${esc(nm(i))}</div><div style="font-weight:800">${CH[r.choices[i]].e} ${CH[r.choices[i]].n}</div><div class="${net >= 0 ? 'pos' : 'neg'}">${sg(r.gain[i])}원${r.bonus[i] ? ` · 히든규칙 +${r.bonus[i]}원` : ''}${fb ? ' · 부담금 −2원' : (r.fee ? ' · 부담금 면제 ✓' : '')}</div><div class="mu">자산 ${g.money}원</div></div>`;
    });
    h += `</div></div>${gauge()}`;
    if (r.fee) h += `<div class="card warn">⚠️ 총 매연이 ${S.n * 5}개 이상이라 공장을 가동한 모둠은 환경 부담금 2원을 냈어요. (가동 중지 모둠은 면제)</div>`;
    if (S.over) h += `<div class="card warn"><b>${esc(S.over)}</b></div>`;
    return h + nextBtn(S.over ? '최종 결과 보기' : `🗣️ ${fmtMin(S.talk.reduce((a, b) => a + b, 0))} 토의 시작`);
  }
  // 토의
  const k = S.tk, host = isHost();
  return `<h1>🗣️ 라운드 ${S.round} 종료 · 토의 시간</h1><p class="sub">다음 라운드는 토의가 끝난 뒤에 진행해요.</p>`
    + `<div class="stg">${E.STG.map((s, i) => `<div class="${i === k.st && !k.done ? 'on' : ''}">${s.n}<br>${fmtMin(talkOf(S)[i])}</div>`).join('')}</div>`
    + `<div class="card">${k.done ? '<div class="timer">끝!</div><p class="mu" style="text-align:center">토의가 모두 끝났어요.</p>' : `<div class="mu" style="text-align:center">${E.STG[k.st].n} — ${E.STG[k.st].d}</div><div class="timer" id="tm"></div>`
      + (host ? `<div class="row" style="justify-content:center"><button class="p" onclick="A.tkToggle()">${k.run ? '⏸ 일시정지' : '▶ 시작'}</button><button onclick="A.tkSkip()">다음 단계 ⏭</button></div><div class="row" style="justify-content:center;margin-top:8px"><span class="mu">이 단계 시간 조정</span><button onclick="A.tkAdd(-60)">−1분</button><button onclick="A.tkAdd(60)">+1분</button></div>` : '<p class="mu" style="text-align:center;margin:0">타이머는 선생님이 조작해요.</p>')}</div>`
    + gauge() + `<h2>현재 자산</h2>${assets()}${hist()}<div style="margin-top:12px">${host ? `<button class="p w" onclick="A.next()">${k.done ? '다음 라운드 ▶' : '토의 건너뛰고 다음 라운드 ▶'}</button>` : ''}</div>`;
}

/* ── 3. 숲과 도시 ── */
function tileH(r, c, can) {
  const t = S.g[r * E.N + c]; let x = '', st = '';
  if (t.t === 'F') x = t.an ? '<span class="dr">🦌</span><em>🌲</em>' : '🌲';
  else if (t.t === 'X') x = '<span class="rn">🏚️</span><span class="sm">💨</span><span class="sm s2">💨</span>';
  else { x = (t.t === 'A' ? '🌾' : '🏙️') + `<small>${t.o + 1}</small>`; st = `background:${PAL[t.o]};color:#fff`; }
  if (t.warn) x += '<i>⚠️</i>';
  const sel = L.sel && L.sel.k === 't' && L.sel.r === r && L.sel.c === c, mv = L.mvp && L.mvp.opts.some(p => p[0] === r && p[1] === c);
  return `<button class="tl ${t.t}${t.an ? ' an' : ''}${sel ? ' sel2' : ''}${mv ? ' mv' : ''}" style="${st}" onclick="A.tile(${r},${c})" aria-label="${r + 1}행 ${c + 1}열">${x}</button>`;
}
function edgeH(k) {
  const o = S.rd[k], s = L.sel && L.sel.k === 'e' && L.sel.key === k;
  return `<button class="eg ${k[0]}${o !== undefined ? ' on' : ''}${s ? ' sel2' : ''}" ${o !== undefined ? `style="--c:${PAL[o]}"` : ''} onclick="A.edge('${k}')" aria-label="도로 칸"></button>`;
}
function boardH() {
  let h = '<div class="bd">';
  for (let gr = 0; gr < 13; gr++) for (let gc = 0; gc < 13; gc++) {
    const er = gr % 2 === 0, ec = gc % 2 === 0;
    if (er && ec) h += tileH(gr / 2, gc / 2);
    else if (er) h += edgeH('h' + (gr / 2) + '_' + ((gc - 1) / 2));
    else if (ec) h += edgeH('v' + ((gr - 1) / 2) + '_' + (gc / 2));
    else h += '<div></div>';
  }
  return h + '</div>';
}
function forestView() {
  const cur = S.order[S.t], rd = Math.floor(S.t / (2 * S.n)) + 1, ix = S.t % (2 * S.n) + 1, f = E.forestCount(S), host = isHost();
  const posS = (r, c) => `(${r + 1}행 ${c + 1}열)`, ends = E.ends;
  let h = `<h1>라운드 ${rd} / ${S.rounds} · ${ix}번째 턴</h1>`;
  h += `<div class="card" style="border:2px solid ${PAL[cur]}"><div class="row" style="justify-content:space-between"><b style="font-size:1.1rem">${dot(cur)} ${esc(nm(cur))} 차례</b><span>🌲 숲 <b style="color:${f <= 12 ? 'var(--bad)' : 'inherit'}">${f}</b>칸 <span class="mu">(8칸 이하 종료)</span></span>`
    + (host ? `<button class="p" onclick="A.next()" ${S.phase === 'result' ? '' : 'disabled'}>${S.over ? '최종 결과 보기' : '다음 턴 ▶'}</button>` : '') + `</div></div>`;
  h += `<div class="grid" style="margin-bottom:10px">${S.gs.map((g, i) => `<div class="sc ${cur === i ? 'me' : ''}">${dot(i)}<span style="flex:1">${esc(nm(i))}</span><b>${g.tax}</b></div>`).join('')}</div>`;
  const can = canAct(), mine = mySlot() === cur;
  if (S.phase === 'turn') {
    const a = host ? acts[cur] : myAct, bad = room.err && a && room.err.n === a.n ? room.err.msg : '';
    if (can) {
      h += `<div class="card"><div class="mu" style="margin-bottom:6px">${host && !mine ? `${esc(nm(cur))} 대신 진행 중 · ` : ''}타일 행동 또는 선 행동 중 하나만 선택해요</div><div class="tools">`
        + [['A', '🌾 농장 짓기'], ['C', '🏙️ 도시 짓기'], ['F', '🌲 숲으로 되돌리기'], ['R', '🛣️ 도로 짓기']].map(([k, l]) => `<button class="${L.tool === k ? 'sel' : ''}" onclick="A.tool('${k}')" ${L.mvp ? 'disabled' : ''}>${l}</button>`).join('') + '</div>';
      if (L.msg || bad) h += `<p class="err">${esc(L.msg || bad)}</p>`;
      if (L.sel) {
        const d = L.sel.k === 't' ? `${posS(L.sel.r, L.sel.c)} ${({ A: '농장 짓기', C: '도시 짓기', F: '숲으로 되돌리기' })[L.tool]}` : (() => { const e = ends(L.sel.key); return `${posS(e[0][0], e[0][1])}↔${posS(e[1][0], e[1][1])} 도로 짓기`; })();
        h += `<div class="row" style="margin-top:8px"><b style="flex:1">${d}</b><button onclick="A.cancel()">취소</button><button class="p" onclick="A.ok()">확정</button></div>`;
      } else if (L.mvp) h += `<div class="row" style="margin-top:8px"><span style="flex:1"></span><button onclick="A.cancel()">취소</button></div>`;
      h += '</div>';
    } else if (pendingFor(cur)) h += `<div class="card warn">⏳ 처리 중이에요… (선택이 전달됐어요)</div>`;
    else if (host) h += `<button class="w" style="margin-bottom:10px" onclick="A.px(${cur})">${esc(nm(cur))} 대신 진행하기</button>`;
    else if (!mine) h += `<div class="card warn">지금은 ${esc(nm(cur))} 차례예요. 보드를 잘 살펴보세요.</div>`;
  }
  h += boardH() + `<p class="mu">🌲 숲 · 🦌 동물(갈색 타일) · 🌾 농장 · 🏙️ 도시(숫자=모둠) · 🏚️ 폐허 · 타일 사이 선을 눌러 도로 짓기</p>`;
  if (S.phase === 'result' && S.res) {
    const R = S.res;
    h += `<div class="card"><b>${dot(R.gi)} ${esc(nm(R.gi))} 턴 결과</b><div class="big">${sg(R.tot)}원</div><div class="mu">${esc(R.sum)}</div>${R.ev.length ? `<ul class="ev">${R.ev.map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}${S.over ? `<p><b>${esc(S.over)}</b></p>` : ''}${host ? '' : '<p class="mu">선생님이 다음 턴으로 넘겨요.</p>'}</div>`;
  }
  return h;
}

/* ── 최종 결과 ── */
function endView() {
  const val = g => room.game === 'tuna' ? g.fish : room.game === 'money' ? g.money : g.tax;
  const lst = room.game === 'forest' ? S.gs : S.groups, label = { tuna: '물고기', money: '자산', forest: '세금' }[room.game];
  const mx = Math.max(...lst.map(val)), rows = lst.map((g, i) => ({ i, v: val(g), b: val(g) === mx ? 5 : 0 })).map(r => ({ ...r, t: r.v + r.b })).sort((a, b) => b.t - a.t);
  let h = `<h1>🏆 최종 결과</h1><p class="sub">${esc(S.over || '')}</p><div class="card">`;
  rows.forEach((r, k) => { h += `<div class="rank"><div><b class="${r.b ? 'win' : ''}">${dot(r.i)} ${k + 1}위 ${esc(nm(r.i))}${r.b ? ' 👑' : ''}</b><div class="mu">${label} ${r.v}점${r.b ? ' + 승자 보너스 5점' : ''}</div></div><div style="text-align:right"><div style="font-size:1.3rem;font-weight:800">${r.t}점</div><div class="mu">월급 ${fmt(r.t * room.set.rate)}원</div></div></div>`; });
  h += '</div>';
  if (isHost()) h += `<div class="card"><div class="row"><label>1점당 월급(원)</label><input type="number" min="0" value="${room.set.rate}" style="width:140px" onchange="A.setRate(this.value)"></div></div>`;
  if (room.game === 'forest') h += boardH();
  else if (room.game === 'tuna') h += `<div class="card"><h2>라운드 기록</h2>${histTable((r, i) => r.caught[i], ['남은 물고기', '', r => `<td>${r.remaining}</td>`])}</div>`;
  else h += `<div class="card"><h2>라운드 기록</h2>${histTable((r, i) => E.CH[r.choices[i]].e, ['총 매연', '부담금', r => `<td>${r.smoke}</td><td>${r.fee ? '−2' : '-'}</td>`])}</div>`;
  if (isHost()) h += `<button class="p w" style="margin-top:8px" onclick="A.again()">다시 하기 (대기실로)</button>`;
  return h;
}

render();
