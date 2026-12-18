// 세 게임의 규칙 엔진 (순수 함수). 교사(방장) 브라우저에서만 실행돼요.
export const N = 7;

/* ───────── 1. 참치는 어디로 ───────── */
export function tunaInit(n, set) {
  return { n, round: 1, pool: n * 5, groups: Array.from({ length: n }, () => ({ fish: 0 })), hist: [], phase: 'vote', over: null };
}
export function tunaResolve(s, votes) {
  let avail = s.pool; const caught = [], vs = [];
  s.groups.forEach((g, i) => {
    const v = Math.max(1, Math.min(5, Math.round(+votes[i] || 1)));
    const c = Math.min(v, avail); avail -= c; g.fish += c; vs.push(v); caught.push(c);
  });
  s.hist.push({ round: s.round, pool: s.pool, votes: vs, caught, remaining: avail });
  if (avail === 0) s.over = '물고기가 모두 사라져 게임이 즉시 종료되었어요! 🐟💨';
  else { s.groups.forEach(g => g.fish = Math.max(0, g.fish - 1)); if (s.round === 6) s.over = '6라운드가 모두 끝났어요!'; }
  s.phase = 'result';
}
export function tunaNext(s) {
  if (s.over) { s.phase = 'end'; return; }
  const last = s.hist[s.hist.length - 1];
  s.round++; s.pool = last.remaining * 2; s.phase = 'vote';
}

/* ───────── 2. 하늘에서 돈이 내리네 ───────── */
export const CH = {
  f: { n: '공장 운영', e: '🏭', m: 5, s: 3, d: '매연 +3 · 5원 획득' },
  e: { n: '친환경 공장 운영', e: '🌱', m: 3, s: 1, d: '매연 +1 · 3원 획득' },
  s: { n: '공장 가동 중지', e: '⏸️', m: -1, s: -1, d: '매연 −1 · 1원 감소' },
};
export const STG = [
  { n: '모둠 대표 선정', t: 60, d: '모둠 안에서 대표를 정해요.' },
  { n: '모둠 대표 회의', t: 300, d: '각 모둠 대표끼리 모여 회의해요.' },
  { n: '모둠 토의', t: 240, d: '대표가 돌아와 모둠원과 토의해요.' },
];
export function moneyInit(n, set) {
  const talk = Array.isArray(set && set.talk) && set.talk.length === 3 ? set.talk.map((x, i) => Math.max(10, Math.min(3600, Math.round(+x) || STG[i].t))) : STG.map(x => x.t);
  return { n, hid: !!set.hid, talk, round: 1, smoke: 0, groups: Array.from({ length: n }, () => ({ money: 0, streak: 0 })), hist: [], phase: 'vote', over: null, tk: null };
}
export function moneyResolve(s, ch) {
  const T = s.n * 5; let d = 0;
  const rec = { round: s.round, choices: [], gain: [], bonus: [], fee: 0, feeBy: [], smoke: 0 };
  s.groups.forEach((g, i) => {
    const k = CH[ch[i]] ? ch[i] : 'e', c = CH[k]; let b = 0; d += c.s;
    if (k === 's') { g.streak++; if (s.hid && g.streak >= 2) b = 2 ** (g.streak - 1); } else g.streak = 0;
    g.money += c.m + b; rec.choices.push(k); rec.gain.push(c.m); rec.bonus.push(b);
  });
  s.smoke = Math.max(0, s.smoke + d); rec.smoke = s.smoke;
  rec.feeBy = rec.choices.map(() => 0);
  if (s.smoke >= T + 10) s.over = `총 매연이 ${T + 10}개 이상이 되어 심각한 공기 오염! 모두가 떠나 게임이 종료되었어요. 🌫️`;
  else {
    if (s.smoke >= T) { rec.fee = 2; rec.feeBy = rec.choices.map(k => (k === 's' ? 0 : 2)); s.groups.forEach((g, i) => g.money -= rec.feeBy[i]); }
    if (s.round === 6) s.over = '6라운드가 모두 끝났어요!';
  }
  s.hist.push(rec); s.phase = 'result';
}
export function moneyNext(s) { // 결과 → 토의 / 종료
  if (s.over) { s.phase = 'end'; return; }
  s.phase = 'talk'; s.tk = { st: 0, left: (s.talk || STG.map(x => x.t))[0], run: false, endAt: 0, done: false };
}
export function moneyRound(s) { s.round++; s.phase = 'vote'; s.tk = null; }

/* ───────── 3. 숲과 도시 보드게임 ───────── */
const AN = [[1, 1], [3, 3], [5, 5]];
export const NEEDDEST = '동물이 이동할 숲을 골라 주세요';
const nbs = (r, c) => [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].filter(p => p[0] >= 0 && p[0] < N && p[1] >= 0 && p[1] < N);
const ek = (a, b) => (a[0] === b[0] ? `h${a[0]}_${Math.min(a[1], b[1])}` : `v${Math.min(a[0], b[0])}_${a[1]}`);
export const ends = k => { const [r, c] = k.slice(1).split('_').map(Number); return k[0] === 'h' ? [[r, c], [r, c + 1]] : [[r, c], [r + 1, c]]; };
const G = (s, r, c) => s.g[r * N + c];
const built = (s, r, c) => { const t = G(s, r, c).t; return t === 'A' || t === 'C'; };
const linked = (s, r, c) => nbs(r, c).filter(p => s.rd[ek([r, c], p)] !== undefined);
const noF = (s, r, c) => nbs(r, c).every(p => G(s, p[0], p[1]).t !== 'F');
const iso = (s, r, c) => G(s, r, c).t === 'F' && noF(s, r, c);
export const forestCount = s => s.g.filter(t => t.t === 'F').length;
export const animalOpts = (s, r, c) => nbs(r, c).filter(p => { const q = G(s, p[0], p[1]); return q.t === 'F' && !q.an; });
function fed(s, r, c) {
  return linked(s, r, c).some(p => {
    if (G(s, p[0], p[1]).t !== 'A') return false;
    const cs = linked(s, p[0], p[1]).filter(q => G(s, q[0], q[1]).t === 'C');
    return cs.slice(0, 2).some(q => q[0] === r && q[1] === c);
  });
}
export function forestInit(n, set) {
  const g = Array.from({ length: N * N }, () => ({ t: 'F', o: null, an: false, warn: false }));
  AN.forEach(([r, c]) => (g[r * N + c].an = true));
  const order = [];
  for (let k = 0; k < set.rounds; k++) { for (let i = 0; i < n; i++) order.push(i); for (let i = n - 1; i >= 0; i--) order.push(i); }
  return { n, hid: !!set.hid, rounds: set.rounds, g, rd: {}, order, t: 0, gs: Array.from({ length: n }, () => ({ tax: 0, fr: 0 })), phase: 'turn', res: null, over: null, err: null };
}
// 행동이 올바른지 검사 (상태는 바꾸지 않아요). 오류 문장을 돌려주고, 문제없으면 ''
export function forestCheck(s, a) {
  if (a.tool === 'R') {
    if (!/^[hv]\d_\d$/.test(a.key || '')) return '잘못된 선이에요';
    const e = ends(a.key);
    if (!e.every(p => p[0] < N && p[1] < N)) return '잘못된 선이에요';
    if (s.rd[a.key] !== undefined) return '이미 도로가 있어요';
    const [A, B] = e, ta = G(s, A[0], A[1]).t, tb = G(s, B[0], B[1]).t;
    if ((ta === 'A' && tb === 'C') || (ta === 'C' && tb === 'A')) {
      const f = ta === 'A' ? A : B;
      if (linked(s, f[0], f[1]).filter(p => G(s, p[0], p[1]).t === 'C').length >= 2) return '농장 하나에 연결할 수 있는 도시는 최대 2개예요';
    }
    return '';
  }
  if (!['A', 'C', 'F'].includes(a.tool)) return '알 수 없는 행동이에요';
  if (!Number.isInteger(a.r) || !Number.isInteger(a.c) || a.r < 0 || a.c < 0 || a.r >= N || a.c >= N) return '잘못된 타일이에요';
  const t = G(s, a.r, a.c);
  if (a.tool === 'F') return t.t === 'F' ? '이미 숲이에요' : '';
  if (t.t !== 'F') return '숲 타일에만 지을 수 있어요';
  if (t.an && s.hid) {
    const o = animalOpts(s, a.r, a.c);
    if (o.length && !(a.dest && o.some(p => p[0] === a.dest.r && p[1] === a.dest.c))) return NEEDDEST;
  }
  return '';
}
export function forestApply(s, a) {
  const gi = s.order[s.t], ev = []; let pen = 0, sub = 0;
  const pos = (r, c) => `(${r + 1}행 ${c + 1}열)`;
  if (a.tool === 'R') s.rd[a.key] = gi;
  else {
    const t = G(s, a.r, a.c);
    if (a.tool === 'F') {
      t.t = 'F'; t.o = null; t.warn = false;
      const q = s.gs[gi]; q.fr++;
      if (s.hid && q.fr % 3 === 0) { sub = 9; ev.push(`🌿 숲을 ${q.fr}번 되돌려 히든 환경 보조금 +9원!`); }
    } else {
      const an = t.an && s.hid;
      t.t = a.tool; t.o = gi; t.warn = false; t.an = false;
      if (an) {
        const o = animalOpts(s, a.r, a.c);
        if (o.length) { G(s, a.dest.r, a.dest.c).an = true; pen = 1; ev.push(`🦌 동물이 ${pos(a.dest.r, a.dest.c)} 숲으로 이동했어요 · 이번 턴 세금 −1원`); }
        else { pen = 3; ev.push('🦌 동물이 갈 숲이 없어요 · 이번 턴 세금 −3원'); }
      }
    }
  }
  // 히든 4) 주변에 숲이 없는 타일 → 경고 후 다음 턴 폐허
  if (s.hid) for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    if (!built(s, r, c)) continue; const t = G(s, r, c);
    if (noF(s, r, c)) {
      if (t.warn) { t.t = 'X'; t.o = null; t.warn = false; ev.push(`🏚️ ${pos(r, c)} 공기 부족으로 사람들이 떠나 폐허가 됐어요`); }
      else { t.warn = true; ev.push(`⚠️ ${pos(r, c)} 주변에 숲이 없어요. 다음 턴에 폐허가 돼요`); }
    } else t.warn = false;
  }
  // 세금 계산
  let bs = 0, cn = 0, hung = 0, sl = 0, tot = 0;
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const t = G(s, r, c); if (t.o !== gi || !built(s, r, c)) continue;
    const L = linked(s, r, c), b = t.t === 'A' ? 2 : (fed(s, r, c) ? 4 : 1);
    if (t.t === 'C' && b === 1) hung++;
    let x = b + (L.length ? 1 : 0); bs += b; if (L.length) cn++;
    if (s.hid && nbs(r, c).some(p => iso(s, p[0], p[1])) && x > 0) { x--; sl++; }
    tot += x;
  }
  tot = tot - pen + sub; s.gs[gi].tax += tot;
  const sum = `기본 세금 ${bs}원 · 연결 보너스 +${cn}원` + (hung ? ` · 굶주린 도시 ${hung}개` : '') + (sl ? ` · 산사태 −${sl}원` : '') + (pen ? ` · 동물 −${pen}원` : '') + (sub ? ` · 히든 환경 보조금 +${sub}원` : '');
  s.res = { gi, tot, sum, ev };
  if (forestCount(s) <= 8) s.over = '숲이 8칸 이하로 줄어 전 지역 산소 부족! 게임이 종료되었어요. 🌫️';
  else if (s.t >= s.order.length - 1) s.over = '모든 라운드가 끝났어요!';
  s.phase = 'result';
}
export function forestNext(s) {
  if (s.over) { s.phase = 'end'; return; }
  s.t++; s.phase = 'turn'; s.res = null; s.err = null;
}
