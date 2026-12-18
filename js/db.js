// 데이터 계층. 세 가지 방식 중 하나로 동작하고, 앱 화면은 어떤 방식인지 몰라도 돼요.
//  · p2p      : 설정 없이 GitHub만 올리면 되는 기본 방식. 교사 브라우저가 서버 역할(PeerJS/WebRTC)
//  · firebase : firebase-config.js 를 채우면 사용. 구글 로그인 + 클라우드 DB
//  · local    : 주소 끝에 ?practice=1 을 붙이면 사용. 같은 브라우저의 탭끼리 연습
import { CONFIG, PEER } from './firebase-config.js';

const practice = typeof location !== 'undefined' && /[?&]practice/.test(location.search || '');
export const MODE = CONFIG && CONFIG.apiKey && CONFIG.projectId ? 'firebase' : (practice ? 'local' : 'p2p');
const V = '10.12.2';
const mkErr = (code, message) => Object.assign(new Error(message || code), { code });

/* ───────────────── Firebase 구현 ───────────────── */
let fb = null;
async function load() {
  if (fb) return fb;
  const base = `https://www.gstatic.com/firebasejs/${V}/`;
  const [app, auth, fs] = await Promise.all([
    import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-firestore.js'),
  ]);
  const a = app.initializeApp(CONFIG);
  fb = { auth, fs, au: auth.getAuth(a), db: fs.getFirestore(a) };
  return fb;
}
const F = {
  async onUser(cb) {
    const f = await load();
    f.auth.onAuthStateChanged(f.au, u => cb(u ? { uid: u.uid, name: u.displayName || u.email || '학생', email: u.email || '' } : null));
  },
  async signIn() {
    const f = await load(), p = new f.auth.GoogleAuthProvider();
    try { await f.auth.signInWithPopup(f.au, p); }
    catch (e) {
      if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment')) await f.auth.signInWithRedirect(f.au, p);
      else if (e && e.code === 'auth/popup-closed-by-user') return;
      else throw e;
    }
  },
  async signOut() { const f = await load(); await f.auth.signOut(f.au); },
  async getRoom(code) { const f = await load(); const s = await f.fs.getDoc(f.fs.doc(f.db, 'rooms', code)); return s.exists() ? s.data() : null; },
  async createRoom(code, data) { const f = await load(); await f.fs.setDoc(f.fs.doc(f.db, 'rooms', code), data); },
  async updateRoom(code, patch) { const f = await load(); await f.fs.updateDoc(f.fs.doc(f.db, 'rooms', code), patch); },
  watchRoom(code, cb, onErr) {
    let un = () => {}, dead = false;
    load().then(f => { if (!dead) un = f.fs.onSnapshot(f.fs.doc(f.db, 'rooms', code), s => cb(s.exists() ? s.data() : null), e => onErr && onErr(e)); });
    return () => { dead = true; un(); };
  },
  watchPlayers(code, cb, onErr) {
    let un = () => {}, dead = false;
    load().then(f => { if (!dead) un = f.fs.onSnapshot(f.fs.collection(f.db, 'rooms', code, 'players'), s => cb(s.docs.map(d => ({ uid: d.id, ...d.data() }))), e => onErr && onErr(e)); });
    return () => { dead = true; un(); };
  },
  async setPlayer(code, uid, data) { const f = await load(); await f.fs.setDoc(f.fs.doc(f.db, 'rooms', code, 'players', uid), data, { merge: true }); },
  async delPlayer(code, uid) { const f = await load(); await f.fs.deleteDoc(f.fs.doc(f.db, 'rooms', code, 'players', uid)); },
  watchActions(code, cb, onErr) {
    let un = () => {}, dead = false;
    load().then(f => { if (!dead) un = f.fs.onSnapshot(f.fs.collection(f.db, 'rooms', code, 'actions'), s => { const m = {}; s.docs.forEach(d => (m[d.id] = d.data())); cb(m); }, e => onErr && onErr(e)); });
    return () => { dead = true; un(); };
  },
  watchMyAction(code, slot, cb, onErr) {
    let un = () => {}, dead = false;
    load().then(f => { if (!dead) un = f.fs.onSnapshot(f.fs.doc(f.db, 'rooms', code, 'actions', String(slot)), s => cb(s.exists() ? s.data() : null), e => onErr && onErr(e)); });
    return () => { dead = true; un(); };
  },
  async setAction(code, slot, data) { const f = await load(); await f.fs.setDoc(f.fs.doc(f.db, 'rooms', code, 'actions', String(slot)), data); },
  onStatus() {},
};

/* ───────────────── 로컬(연습) 구현 ───────────────── */
const LS = window.localStorage, SS = window.sessionStorage;
const watchers = new Set();
const notify = () => watchers.forEach(fn => fn());
window.addEventListener('storage', notify);
const rd = k => { try { return JSON.parse(LS.getItem(k)); } catch (e) { return null; } };
const wr = (k, v) => { LS.setItem(k, JSON.stringify(v)); notify(); };
const key = (c, ...p) => ['cg', c, ...p].join(':');
function watch(read, cb) {
  let last;
  const fn = () => { const v = read(), j = JSON.stringify(v === undefined ? null : v); if (j !== last) { last = j; cb(v); } };
  watchers.add(fn); setTimeout(fn, 0);
  return () => watchers.delete(fn);
}
const keysOf = pre => { const o = []; for (let i = 0; i < LS.length; i++) { const k = LS.key(i); if (k.startsWith(pre)) o.push(k); } return o; };
let userCb = null;
const L = {
  async onUser(cb) { userCb = cb; cb(SS.getItem('cg:me') ? JSON.parse(SS.getItem('cg:me')) : null); },
  async signIn(name) {
    const n = (name || '').trim() || '연습 학생';
    const me = { uid: SS.getItem('cg:uid') || ('u' + Math.random().toString(36).slice(2, 9)), name: n, email: '' };
    SS.setItem('cg:uid', me.uid); SS.setItem('cg:me', JSON.stringify(me)); userCb && userCb(me);
  },
  async signOut() { SS.removeItem('cg:me'); userCb && userCb(null); },
  async getRoom(code) { return rd(key(code, 'room')); },
  async createRoom(code, data) { wr(key(code, 'room'), data); },
  async updateRoom(code, patch) { const r = rd(key(code, 'room')) || {}; wr(key(code, 'room'), { ...r, ...patch }); },
  watchRoom(code, cb) { return watch(() => rd(key(code, 'room')), cb); },
  watchPlayers(code, cb) { return watch(() => keysOf(key(code, 'p', '')).map(k => ({ uid: k.split(':')[3], ...rd(k) })), cb); },
  async setPlayer(code, uid, data) { wr(key(code, 'p', uid), { ...(rd(key(code, 'p', uid)) || {}), ...data }); },
  async delPlayer(code, uid) { LS.removeItem(key(code, 'p', uid)); notify(); },
  watchActions(code, cb) { return watch(() => { const m = {}; keysOf(key(code, 'a', '')).forEach(k => (m[k.split(':')[3]] = rd(k))); return m; }, cb); },
  watchMyAction(code, slot, cb) { return watch(() => rd(key(code, 'a', String(slot))), cb); },
  async setAction(code, slot, data) { wr(key(code, 'a', String(slot)), data); },
  onStatus() {},
};

/* ───────────────── P2P 구현 (PeerJS / WebRTC) ─────────────────
   교사 브라우저가 방의 "서버"예요. 학생 브라우저는 방 코드로 교사에게 직접 연결해요.
   · 각 모둠의 선택(actions)은 그 모둠 대표와 교사에게만 전달돼요.
   · 교사 컴퓨터를 새로고침하면 저장해 둔 상태에서 이어서 진행해요.                         */
const PEERJS_URL = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
const HOSTID = c => 'cgames-' + String(c).toLowerCase();
const HK = 'cg:p2p:host:';
let statusCb = null, sess = null;
const myUid = () => { let u = LS.getItem('cg:p2p:uid'); if (!u) { u = 'p' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36); LS.setItem('cg:p2p:uid', u); } return u; };
const setStatus = s => statusCb && statusCb(s);

async function loadPeer() {
  if (window.Peer) return window.Peer;
  await new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = PEERJS_URL; s.onload = res;
    s.onerror = () => rej(mkErr('peerjs', 'PeerJS를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'));
    document.head.appendChild(s);
  });
  return window.Peer;
}
function openPeer(id) {
  return loadPeer().then(P => new Promise((res, rej) => {
    const peer = id ? new P(id, PEER || {}) : new P(undefined, PEER || {});
    let opened = false;
    peer.on('open', () => { opened = true; res(peer); });
    peer.on('error', e => {
      if (!opened) { peer.destroy(); rej(e && e.type === 'unavailable-id' ? mkErr('id-taken', '이미 사용 중인 방 코드예요.') : mkErr('peer', '연결 서버에 접속하지 못했어요. 잠시 뒤 다시 시도해 주세요.')); }
      else if (peer.__onErr) peer.__onErr(e);
    });
  }));
}
const listPl = s => (s.role === 'host' ? Object.entries(s.players).map(([uid, d]) => ({ uid, ...d })) : s.plist);
const emitRoom = s => s.wRoom.forEach(cb => cb(s.room));
const emitPl = s => s.wPl.forEach(cb => cb(listPl(s)));
const emitActs = s => s.wAct.forEach(cb => cb({ ...s.actions }));
const emitMy = s => s.wMy.forEach(w => w.cb(s.myActs[w.slot] || null));
const persist = s => { if (s.role === 'host') { try { LS.setItem(HK + s.code, JSON.stringify({ room: s.room, players: s.players, actions: s.actions })); } catch (e) { } } };
const bc = (s, m) => s.conns.forEach(c => { try { if (c.open) c.send(m); } catch (e) { } });
function sendMy(s, slot) {
  const uid = s.room.slots && s.room.slots[slot];
  s.conns.forEach(c => { if (uid && c.uid === uid && c.open) c.send({ t: 'act', slot, act: s.actions[slot] || null }); });
}
function pushMyAll(s) { (s.room.slots || []).forEach((_, i) => sendMy(s, i)); }

async function startHost(code, restored, retries) {
  let peer, last;
  for (let i = 0; i <= (retries || 0); i++) {
    try { peer = await openPeer(HOSTID(code)); break; }
    catch (e) { last = e; if (e.code !== 'id-taken' || i === retries) throw e; await new Promise(r => setTimeout(r, 2500)); }
  }
  const s = { role: 'host', code, peer, conns: [], room: restored.room, players: restored.players || {}, actions: restored.actions || {}, wRoom: new Set(), wPl: new Set(), wAct: new Set(), wMy: new Set(), myActs: {} };
  peer.__onErr = e => console.warn('peer', e);
  peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) { } });
  peer.on('connection', conn => {
    conn.on('data', m => hostMsg(s, conn, m));
    conn.on('close', () => { s.conns = s.conns.filter(c => c !== conn); });
  });
  persist(s); sess = s; return s;
}
function hostMsg(s, conn, m) {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'hello') {
    if (typeof m.uid !== 'string') return;
    s.conns.filter(c => c.uid === m.uid && c !== conn).forEach(c => { try { c.close(); } catch (e) { } });
    conn.uid = m.uid; s.conns = s.conns.filter(c => c.uid !== m.uid || c === conn); if (!s.conns.includes(conn)) s.conns.push(conn);
    const slot = (s.room.slots || []).indexOf(m.uid), myActs = {};
    if (slot >= 0 && s.actions[slot]) myActs[slot] = s.actions[slot];
    conn.send({ t: 'snap', room: s.room, players: listPl(s), myActs });
    return;
  }
  if (!conn.uid) return;
  if (m.t === 'setPlayer' && m.uid === conn.uid && m.data && typeof m.data === 'object') {
    const old = s.players[m.uid];
    if (!old && s.room.phase !== 'lobby') return;
    const nm = String(m.data.name == null ? (old && old.name) || '' : m.data.name).slice(0, 12);
    s.players[m.uid] = { ...(old || {}), name: nm, display: String(m.data.display || '').slice(0, 30), joinedAt: old ? old.joinedAt : Date.now() };
    persist(s); emitPl(s); bc(s, { t: 'players', list: listPl(s) });
  } else if (m.t === 'delPlayer' && m.uid === conn.uid) {
    delete s.players[m.uid]; persist(s); emitPl(s); bc(s, { t: 'players', list: listPl(s) });
  } else if (m.t === 'setAction' && Number.isInteger(m.slot) && m.data && typeof m.data === 'object' && s.room.slots && s.room.slots[m.slot] === conn.uid) {
    s.actions[m.slot] = m.data; persist(s); emitActs(s); sendMy(s, m.slot);
  }
}
async function joinClient(code) {
  const peer = await openPeer(null);
  const s = { role: 'client', code, peer, conns: [], room: null, plist: [], actions: {}, myActs: {}, wRoom: new Set(), wPl: new Set(), wAct: new Set(), wMy: new Set(), conn: null, timer: null };
  peer.__onErr = e => { if (e && e.type === 'peer-unavailable' && s.onUnavail) s.onUnavail(); };
  peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) { } });
  try { await clientConnect(s); }
  catch (e) { peer.destroy(); if (e.code === 'none') return null; throw e; }
  sess = s; return s;
}
function clientConnect(s) {
  return new Promise((resolve, reject) => {
    const conn = s.peer.connect(HOSTID(s.code), { reliable: true, serialization: 'json' });
    let done = false;
    const fin = (err, v) => { if (done) return; done = true; clearTimeout(tm); s.onUnavail = null; err ? reject(err) : resolve(v); };
    const tm = setTimeout(() => fin(mkErr('timeout', '교사 컴퓨터에 연결하지 못했어요. 방 코드를 확인하거나, 학교 네트워크가 WebRTC를 막고 있는지 확인해 주세요.')), 10000);
    s.onUnavail = () => fin(mkErr('none'));
    conn.on('open', () => conn.send({ t: 'hello', uid: myUid() }));
    conn.on('data', m => { clientMsg(s, m); if (m && m.t === 'snap') fin(null, true); });
    conn.on('close', () => { if (s.conn === conn && sess === s) { setStatus('lost'); reconnectLater(s); } fin(mkErr('closed', '연결이 끊겼어요.')); });
    conn.on('error', e => fin(e));
    s.conn = conn;
  });
}
function reconnectLater(s) {
  if (s.timer || sess !== s) return;
  s.timer = setTimeout(() => {
    s.timer = null; if (sess !== s) return;
    clientConnect(s).then(() => setStatus('ok')).catch(() => reconnectLater(s));
  }, 3000);
}
function clientMsg(s, m) {
  if (!m) return;
  if (m.t === 'snap') { s.room = m.room; s.plist = m.players || []; s.myActs = m.myActs || {}; emitRoom(s); emitPl(s); emitMy(s); }
  else if (m.t === 'room') { s.room = m.room; emitRoom(s); }
  else if (m.t === 'players') { s.plist = m.list || []; emitPl(s); }
  else if (m.t === 'act') { s.myActs[m.slot] = m.act; emitMy(s); }
}
function closeSess() {
  if (!sess) return;
  const s = sess; sess = null; clearTimeout(s.timer);
  try { s.peer.destroy(); } catch (e) { }
}
const need = code => { if (!sess || sess.code !== code) throw mkErr('no-session', '방에 연결되어 있지 않아요.'); return sess; };
const later = fn => setTimeout(fn, 0);
const P = {
  async onUser(cb) { cb({ uid: myUid(), name: '', email: '' }); },
  async signIn() { }, async signOut() { closeSess(); },
  onStatus(cb) { statusCb = cb; },
  async getRoom(code) {
    code = String(code).toUpperCase();
    if (sess && sess.code === code) return sess.room;
    closeSess();
    const raw = LS.getItem(HK + code);
    if (raw) { try { const st = JSON.parse(raw); if (st.room && st.room.hostUid === myUid()) { await startHost(code, st, 4); return sess.room; } } catch (e) { if (e.code !== 'id-taken') throw e; } }
    const s = await joinClient(code); return s ? s.room : null;
  },
  async createRoom(code, data) {
    closeSess();
    await startHost(code, { room: data, players: {}, actions: {} }, 0);
  },
  async updateRoom(code, patch) {
    const s = need(code); if (s.role !== 'host') throw mkErr('permission-denied', '교사만 바꿀 수 있어요.');
    s.room = { ...s.room, ...patch }; persist(s); emitRoom(s); bc(s, { t: 'room', room: s.room });
    if ('slots' in patch || 'seq' in patch) pushMyAll(s);
  },
  watchRoom(code, cb) { const s = need(code); s.wRoom.add(cb); later(() => s.wRoom.has(cb) && cb(s.room)); return () => s.wRoom.delete(cb); },
  watchPlayers(code, cb) { const s = need(code); s.wPl.add(cb); later(() => s.wPl.has(cb) && cb(listPl(s))); return () => s.wPl.delete(cb); },
  async setPlayer(code, uid, data) {
    const s = need(code);
    if (s.role === 'host') { const old = s.players[uid] || {}; s.players[uid] = { ...old, ...data, joinedAt: old.joinedAt || data.joinedAt || Date.now() }; persist(s); emitPl(s); bc(s, { t: 'players', list: listPl(s) }); }
    else s.conn.send({ t: 'setPlayer', uid, data });
  },
  async delPlayer(code, uid) {
    const s = need(code);
    if (s.role === 'host') { delete s.players[uid]; persist(s); emitPl(s); bc(s, { t: 'players', list: listPl(s) }); }
    else s.conn.send({ t: 'delPlayer', uid });
  },
  watchActions(code, cb) { const s = need(code); s.wAct.add(cb); later(() => s.wAct.has(cb) && cb({ ...s.actions })); return () => s.wAct.delete(cb); },
  watchMyAction(code, slot, cb) { const s = need(code), w = { slot, cb }; s.wMy.add(w); later(() => s.wMy.has(w) && cb(s.myActs[slot] || null)); return () => s.wMy.delete(w); },
  async setAction(code, slot, data) {
    const s = need(code);
    if (s.role === 'host') { s.actions[slot] = data; persist(s); emitActs(s); sendMy(s, slot); }
    else { s.myActs[slot] = data; emitMy(s); s.conn.send({ t: 'setAction', slot, data }); }
  },
};

const I = MODE === 'firebase' ? F : MODE === 'local' ? L : P;
export const onUser = I.onUser, signIn = I.signIn, signOut = I.signOut, getRoom = I.getRoom, createRoom = I.createRoom,
  updateRoom = I.updateRoom, watchRoom = I.watchRoom, watchPlayers = I.watchPlayers, setPlayer = I.setPlayer,
  delPlayer = I.delPlayer, watchActions = I.watchActions, watchMyAction = I.watchMyAction, setAction = I.setAction,
  onStatus = I.onStatus;
