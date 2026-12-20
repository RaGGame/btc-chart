// 15분 쌍바닥·쌍봉 알림 (사용자 12/21, 쌍봉은 쌍바닥을 거꾸로): 2차 저점 < 1차 저점, RSI 저점은 상승, 두 저점 사이 12봉 이내
// → 마감된 15분봉 종가가 넥라인(두 저점 사이 최고가)을 넘으면 알림. 2차 저점 이탈이나 48봉 지나면 취소.
// 페이지가 열려 있을 때만 동작. 차트에는 자동으로 그리지 않고, 기록을 누르면 그 신호만 표시.
// 판정 방식은 research/w_neckline_1h.py (tf=15m)와 같음.
(() => {
const api = window.BTCChart, REST = 'https://fapi.binance.com', TF = 9e5, LKEY = 'btc_dbl_log';
const $ = id => document.getElementById(id);
const fmt = api.fmt;
const fdt = ms => { const d = new Date(ms), p = n => String(n).padStart(2, '0'); return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };

const css = document.createElement('style');
css.textContent = `#dbl{margin:0 0 10px;padding:6px 8px;border:1px solid var(--line);border-radius:6px;background:#11151d;font-size:12px}
#dbl .hd{display:flex;align-items:center;gap:6px;color:var(--mute);margin-bottom:4px}
#dbl .hd b{color:var(--ink)}#dbl .hd button{margin-left:auto;background:none;border:1px solid var(--line);color:var(--mute);border-radius:4px;font-size:11px;padding:1px 6px;cursor:pointer}
#dbl .it{padding:4px 6px;border-radius:4px;cursor:pointer;line-height:1.5}#dbl .it:hover{background:var(--hov)}#dbl .it.on{background:#2a2410;outline:1px solid #ffeb00}
#dbl .em{color:var(--mute)}#dbl .bt{color:#00e676}#dbl .tp{color:#ff5252}`;
document.head.appendChild(css);
const box = document.createElement('div'); box.id = 'dbl';
$('side').insertBefore(box, $('fractalOut'));

const log = () => { try { return JSON.parse(localStorage.getItem(LKEY) || '[]'); } catch (e) { return []; } };
const setLog = a => { try { localStorage.setItem(LKEY, JSON.stringify(a.slice(0, 20))); } catch (e) {} };
let selKey = null;
function render() {
  const L = log().slice(0, 3), perm = window.Notification ? Notification.permission : 'denied';
  box.innerHTML = `<div class="hd"><b>15분 쌍바닥·쌍봉 알림</b>${perm === 'default' ? '<button id="dblPerm">알림 켜기</button>' : ''}</div>` +
    (L.length ? L.map(s => `<div class="it${s.key === selKey ? ' on' : ''}" data-k="${s.key}"><b class="${s.kind === 'top' ? 'tp' : 'bt'}">${s.kind === 'top' ? '쌍봉' : '쌍바닥'}</b> ${fdt(s.te)} · 넥라인 ${fmt(s.neck)} · 2차 ${s.kind === 'top' ? '고점' : '저점'} ${fmt(s.l2)} · RSI ${s.r1.toFixed(0)}→${s.r2.toFixed(0)}</div>`).join('')
      : '<div class="em">아직 없음</div>');
}
box.addEventListener('click', e => {
  if (e.target.id === 'dblPerm') { Notification.requestPermission().then(render); return; }
  const it = e.target.closest('[data-k]'); if (!it) return;
  const k = it.dataset.k; selKey = selKey === k ? null : k; render();
  if (selKey) show(log().find(s => s.key === selKey)); else redraw();
});
const redraw = () => { try { api.charts.main.timeScale().applyOptions({}); } catch (e) {} window.dispatchEvent(new Event('resize')); };
async function show(s) {
  if (!s) return;
  if (api.mode !== 'live') api.showLive();
  if (api.timeframe !== '15m') {
    document.querySelector('#tfs [data-tf="15m"]')?.click();
    for (let k = 0; k < 60 && (api.timeframe !== '15m' || !api.getBars().length); k++) await new Promise(r => setTimeout(r, 250));
  }
  api.goTo(s.ta); redraw();
}
// 선택한 신호만 차트에 표시: 두 저점, 넥라인, RSI 저점
const sel = () => selKey && log().find(s => s.key === selKey);
api.addOverlay((cx, g) => {
  const s = sel(); if (!s) return;
  const A = g.toXY({t: s.ta, p: s.l1}), B = g.toXY({t: s.tb, p: s.l2}), N0 = g.toXY({t: s.ta, p: s.neck}), N1 = g.toXY({t: s.te, p: s.neck});
  cx.save();
  if (N0 && N1) { cx.strokeStyle = '#ffeb00'; cx.lineWidth = 1.5; cx.setLineDash([6, 4]); cx.beginPath(); cx.moveTo(N0.x, N0.y); cx.lineTo(N1.x + 6, N1.y); cx.stroke(); cx.setLineDash([]);
    cx.fillStyle = '#ffeb00'; cx.font = '11px sans-serif'; cx.fillText('넥라인', N1.x + 8, N1.y - 4); }
  if (A && B) { cx.strokeStyle = '#ff1744'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(A.x, A.y); cx.lineTo(B.x, B.y); cx.stroke(); }
  const top = s.kind === 'top', dy = top ? -6 : 6;
  cx.fillStyle = '#ff1744'; [A, B].forEach((P, k) => { if (!P) return; cx.beginPath(); cx.arc(P.x, P.y + dy, 4, 0, 7); cx.fill(); cx.fillText(k ? '2차' : '1차', P.x - 8, P.y + (top ? -14 : 22)); });
  cx.restore();
});
api.addRsiOverlay((cx, g) => {
  const s = sel(); if (!s) return;
  const A = g.toXY({t: s.tra, v: s.r1}), B = g.toXY({t: s.trb, v: s.r2}); if (!A || !B) return;
  cx.save(); cx.strokeStyle = '#ffeb00'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(A.x, A.y); cx.lineTo(B.x, B.y); cx.stroke();
  cx.fillStyle = '#ffeb00'; [A, B].forEach(P => { cx.beginPath(); cx.arc(P.x, P.y, 3.5, 0, 7); cx.fill(); }); cx.restore();
});

// ---------- 감지 ----------
function rsiW(c, n) { const o = new Array(c.length).fill(NaN); if (c.length <= n) return o; let g = 0, l = 0;
  for (let i = 1; i <= n; i++) { const d = c[i] - c[i - 1]; d > 0 ? g += d : l -= d; } g /= n; l /= n; o[n] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  for (let i = n + 1; i < c.length; i++) { const d = c[i] - c[i - 1]; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } return o; }
const med = a => { const b = a.slice().sort((x, y) => x - y), n = b.length; return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2; };
function detect(B) { // B: 마감된 15분봉들. 마지막 봉에서 넥라인 돌파가 난 신호를 돌려줌
  const n = B.length, h = B.map(b => b.high), l = B.map(b => b.low), c = B.map(b => b.close), r = rsiW(c, 14);
  const tr = B.map((b, i) => i ? Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])) : h[0] - l[0]);
  const TRm = tr.map((_, i) => i < 49 ? null : med(tr.slice(Math.max(0, i - 199), i + 1))); const f = TRm.find(x => x != null); for (let i = 0; i < n; i++) if (TRm[i] == null) TRm[i] = f;
  const P = []; let d = 0, mx = h[0], imx = 0, mn = l[0], imn = 0;
  for (let i = 1; i < n; i++) { const T = 2 * TRm[i];
    if (h[i] > mx) { mx = h[i]; imx = i; } if (l[i] < mn) { mn = l[i]; imn = i; }
    if (d >= 0 && mx - l[i] > T && imx < i) { P.push([imx, 'H']); d = -1; mn = l[i]; imn = i; }
    else if (d <= 0 && h[i] - mn > T && imn < i) { P.push([imn, 'L']); d = 1; mx = h[i]; imx = i; } }
  const rlow = i => { let k = Math.max(0, i - 2); for (let j = k; j <= Math.min(n - 1, i + 2); j++) if (r[j] < r[k]) k = j; return k; };
  const rhigh = i => { let k = Math.max(0, i - 2); for (let j = k; j <= Math.min(n - 1, i + 2); j++) if (r[j] > r[k]) k = j; return k; };
  const out = [];
  for (let j = 2; j < P.length; j++) {
    const [a, ta] = P[j - 2], [, tm] = P[j - 1], [b, tb] = P[j];
    if (ta + tm + tb !== 'LHL' || !(l[b] < l[a]) || b - a > 12) continue;
    const ra = rlow(a), rb = rlow(b); if (!(r[rb] > r[ra])) continue;
    let neck = -Infinity; for (let i = a; i <= b; i++) neck = Math.max(neck, h[i]);
    let ent = null;
    for (let i = b + 1; i < Math.min(n, b + 49); i++) { if (l[i] < l[b]) break; if (c[i] > neck) { ent = i; break; } }
    if (ent === n - 1) out.push({key: `${B[a].time}_${B[b].time}`, ta: B[a].time, tb: B[b].time, te: B[ent].time, tra: B[ra].time, trb: B[rb].time,
      l1: l[a], l2: l[b], neck, r1: r[ra], r2: r[rb], close: c[ent], kind: 'bot'});
  }
  for (let j = 2; j < P.length; j++) { // 쌍봉: 2차 고점 > 1차 고점, RSI 고점은 하락 → 종가가 넥라인(두 고점 사이 최저가) 아래로
    const [a, ta] = P[j - 2], [, tm] = P[j - 1], [b, tb] = P[j];
    if (ta + tm + tb !== 'HLH' || !(h[b] > h[a]) || b - a > 12) continue;
    const ra = rhigh(a), rb = rhigh(b); if (!(r[rb] < r[ra])) continue;
    let neck = Infinity; for (let i = a; i <= b; i++) neck = Math.min(neck, l[i]);
    let ent = null;
    for (let i = b + 1; i < Math.min(n, b + 49); i++) { if (h[i] > h[b]) break; if (c[i] < neck) { ent = i; break; } }
    if (ent === n - 1) out.push({key: `T${B[a].time}_${B[b].time}`, ta: B[a].time, tb: B[b].time, te: B[ent].time, tra: B[ra].time, trb: B[rb].time,
      l1: h[a], l2: h[b], neck, r1: r[ra], r2: r[rb], close: c[ent], kind: 'top'});
  }
  return out;
}
function beep() { try { const A = new (window.AudioContext || window.webkitAudioContext)(); [0, 0.25].forEach(t => { const o = A.createOscillator(), g = A.createGain();
  o.frequency.value = 880; o.connect(g); g.connect(A.destination); g.gain.setValueAtTime(0.25, A.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, A.currentTime + t + 0.2); o.start(A.currentTime + t); o.stop(A.currentTime + t + 0.22); }); } catch (e) {} }
let lastClosed = 0;
async function check() {
  try {
    const k = await (await fetch(`${REST}/fapi/v1/klines?symbol=BTCUSDT&interval=15m&limit=600`)).json();
    const now = Date.now(), B = k.map(x => ({time: x[0], high: +x[2], low: +x[3], close: +x[4]})).filter(b => b.time + TF <= now);
    if (!B.length || B[B.length - 1].time === lastClosed) return;
    lastClosed = B[B.length - 1].time;
    const L = log(); let added = false;
    for (const s of detect(B)) {
      if (L.some(x => x.key === s.key)) continue;
      L.unshift(s); added = true; beep();
      if (window.Notification && Notification.permission === 'granted')
        new Notification(s.kind === 'top' ? '15분 쌍봉 넥라인 이탈' : '15분 쌍바닥 넥라인 돌파', {body: `넥라인 ${fmt(s.neck)} · 2차 ${s.kind === 'top' ? '고점' : '저점'} ${fmt(s.l2)} · RSI ${s.r1.toFixed(0)}→${s.r2.toFixed(0)}`});
    }
    if (added) { setLog(L); render(); }
  } catch (e) {}
}
render(); check(); setInterval(check, 20000);
window.BTCDouble = {detect, check};
})();
