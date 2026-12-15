// 유사 프랙탈 찾기: 차트에서 고른 구간과 캔들·RSI 흐름이 가장 비슷한 과거 구간을 찾아 그 뒤 흐름을 보여줌
// 비교 방식 (매매 정리 프로젝트 find_similar.py와 같음):
//   창 안의 로그 가격 경로 + 이동평균 20/100/200 배열 (구간 종가 기준 z정규화, 최근 봉일수록 가중)
//   + RSI14 레벨·모양 (10pt 차이 = 1) + 구간 전체 변동폭 비슷한 정도 (×2). 값이 낮을수록 비슷.
{
const api = window.BTCChart;
const REST = 'https://fapi.binance.com';
const BIN_TF = {'15m': 1, '1h': 1, '4h': 1}; // data/<tf>.bin: 2020-01부터 (int32 분, float32 시고저종량)
const DEF_WIN = {'5m': 192, '15m': 192, '1h': 240, '4h': 120, '1d': 60};
const TOP = 5;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const fmt = api.fmt;
const fdt = ms => { const d = new Date(ms), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const pct = v => (v >= 0 ? '+' : '') + v.toFixed(2) + '%';

// ---------- UI ----------
const css = document.createElement('style');
css.textContent = `
#fx h3{margin:0 0 6px;font-size:15px}
#fx p{color:var(--mute);font-size:12px;margin:0 0 10px}
#fx .row{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:8px}
#fx .pb{background:var(--acc);color:#111;border:0;border-radius:4px;padding:7px 12px;font-weight:600;cursor:pointer;min-height:34px}
#fx .sb{background:transparent;color:var(--ink);border:1px solid var(--line);border-radius:4px;padding:6px 10px;cursor:pointer;min-height:34px}
#fx input[type=number]{width:70px;background:var(--bg);border:1px solid var(--line);border-radius:4px;padding:5px;color:var(--ink)}
#fx .msg{font-size:12px;color:var(--mute);min-height:18px;margin-bottom:6px}
#fx .bar{height:4px;background:var(--line);border-radius:2px;overflow:hidden;margin-bottom:8px;display:none}
#fx .bar i{display:block;height:100%;width:0;background:var(--acc)}
#fx .sum{background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:8px 10px;font-size:13px;margin-bottom:8px;line-height:1.6}
#fx .m{border:1px solid var(--line);border-radius:6px;padding:7px 9px;margin-bottom:6px;cursor:pointer;font-size:12px;line-height:1.55}
#fx .m:hover{background:var(--hov)}
#fx .m.on{border-color:var(--acc)}
#fx .m b{font-size:13px}
#fx .go{margin-top:5px;background:transparent;color:var(--acc);border:1px solid var(--acc);border-radius:4px;padding:3px 10px;cursor:pointer;font-size:12px;min-height:28px}
#fx .star{float:right;background:none;border:0;color:var(--mute);font-size:20px;line-height:1;cursor:pointer;padding:0 0 0 8px;min-height:24px}
#fx .star.on{color:var(--acc)}
#fx .fav h4{margin:14px 0 6px;font-size:14px}
#fx .fi{border:1px solid var(--line);border-radius:6px;padding:6px 9px;margin-bottom:5px;font-size:12px;line-height:1.5;cursor:pointer}
#fx .fi:hover{background:var(--hov)}
#fx .fi.dragging{opacity:.4}
#fx .fi.over-top{box-shadow:0 -2px 0 var(--acc)}
#fx .fi.over-bot{box-shadow:0 2px 0 var(--acc)}
#fx .fi b{font-size:13px}
#fx .fi .memo{width:100%;margin-top:5px;background:var(--bg);border:1px solid var(--line);border-radius:4px;padding:4px 6px;color:var(--ink);font-size:12px;cursor:text}
#fx .fi .memo:focus{outline:1px solid var(--acc)}
#fx .go:hover{background:rgba(240,185,11,.12)}
#fx .up{color:var(--up)}#fx .dn{color:var(--dn)}
#fx .tfb{background:transparent;border:1px solid transparent;color:var(--mute);border-radius:4px;padding:3px 8px;cursor:pointer;font-size:12px;min-height:28px}
#fx .tfb:hover{color:var(--ink)}
#fx .tfb.on{color:var(--acc);border-color:var(--line);background:var(--hov)}
#fxMini{height:220px;margin-top:4px;border:1px solid var(--line);border-radius:6px;overflow:hidden;display:none}
#fxMiniR{height:80px;border:1px solid var(--line);border-top:0;border-radius:0 0 6px 6px;overflow:hidden;display:none}
#fx label{font-size:12px;color:var(--mute);display:flex;gap:6px;align-items:center}
`;
document.head.appendChild(css);
api.panel.innerHTML = `<div id="fx">
  <h3>유사 프랙탈</h3>
  <p>차트에서 구간을 드래그하면 2020년부터 지금까지 같은 타임프레임 전체에서 캔들·이동평균·RSI 흐름이 가장 비슷한 구간 ${TOP}개를 찾아 그 뒤 흐름을 보여줘요.</p>
  <div class="row"><button class="pb" id="fxPick">구간 선택</button><button class="sb" id="fxRecent">최근 구간으로 찾기</button></div>
  <div class="row"><label>이후 봉 수 <input type="number" id="fxHz" min="5" max="1000"></label><label><input type="checkbox" id="fxGhost" checked> 차트에 예상 흐름 겹쳐 보기</label></div>
  <div class="bar" id="fxBar"><i></i></div>
  <div class="msg" id="fxMsg"></div>
  <div id="fxSum"></div>
  <div id="fxTfs" class="row" style="display:none;margin:8px 0 0;gap:2px">${[["5m","5분"],["15m","15분"],["1h","1시간"],["4h","4시간"],["1d","1일"]].map(([v,l]) => `<button class="tfb" data-mtf="${v}">${l}</button>`).join("")}</div>
  <div id="fxMini"></div><div id="fxMiniR"></div>
  <div id="fxList" style="margin-top:8px"></div>
  <div id="fxFav"></div>
</div>`;
const openPanel = () => api.openPanel();
$('fxPick').addEventListener('click', () => { if (api.mode !== 'live') api.showLive(); api.startZone(); msg('차트에서 비교할 구간을 드래그하세요 (또는 시작·끝 두 번 클릭).'); });
$('fxRecent').addEventListener('click', () => { if (api.mode !== 'live') api.showLive();
  const b = api.getBars(); if (!b.length) return;
  const n = Math.min(DEF_WIN[api.timeframe] || 192, b.length);
  api.zone = {a: b[b.length - n].time, b: b[b.length - 1].time};
  run();
});
api.onFractalOff(() => { runId++; if (worker) worker.terminate(); worker = null; last = null; prog(null); msg(''); $('fxSum').innerHTML = ''; $('fxList').innerHTML = ''; hideMini(); });
api.onZone(() => { openPanel(); run(); });
$('fxHz').addEventListener('change', () => { if (api.zone && last) run(); });

let barPct = 0;
function msg(t) { $('fxMsg').textContent = t; }
function prog(p) { const b = $('fxBar'); b.style.display = p == null ? 'none' : 'block'; b.firstElementChild.style.width = (p || 0) * 100 + '%'; }

// ---------- 과거 데이터 ----------
const cache = {};
async function klines(tf, params) {
  const q = new URLSearchParams({symbol: 'BTCUSDT', interval: tf, limit: 1500, ...params});
  const r = await fetch(`${REST}/fapi/v1/klines?${q}`);
  if (!r.ok) throw new Error('바이낸스 HTTP ' + r.status);
  return r.json();
}
async function readBin(tf) {
  const r = await fetch(`data/${tf}.bin`);
  if (!r.ok) throw new Error('data 파일 없음');
  const total = +r.headers.get('content-length') || 0, rd = r.body.getReader(), parts = [];
  let got = 0;
  for (;;) {
    const {done, value} = await rd.read(); if (done) break;
    parts.push(value); got += value.length;
    msg(`과거 데이터 받는 중… ${(got / 1048576).toFixed(1)} MB${total ? ' / ' + (total / 1048576).toFixed(1) + ' MB' : ''}`);
    if (total) prog(got / total * 0.5);
  }
  const buf = new Uint8Array(got); let o = 0; parts.forEach(p => { buf.set(p, o); o += p.length; });
  const n = got / 24, dv = new DataView(buf.buffer);
  const H = mk(n);
  for (let i = 0; i < n; i++) {
    const b = i * 24;
    H.t[i] = dv.getInt32(b, true) * 6e4;
    H.o[i] = dv.getFloat32(b + 4, true); H.h[i] = dv.getFloat32(b + 8, true); H.l[i] = dv.getFloat32(b + 12, true);
    H.c[i] = dv.getFloat32(b + 16, true); H.v[i] = dv.getFloat32(b + 20, true);
  }
  return H;
}
function mk(n) { return {t: new Float64Array(n), o: new Float64Array(n), h: new Float64Array(n), l: new Float64Array(n), c: new Float64Array(n), v: new Float64Array(n), n}; }
function fromRows(rows) {
  const H = mk(rows.length);
  rows.forEach((k, i) => { H.t[i] = k[0]; H.o[i] = +k[1]; H.h[i] = +k[2]; H.l[i] = +k[3]; H.c[i] = +k[4]; H.v[i] = +k[5]; });
  return H;
}
function concat(A, B) {
  const H = mk(A.n + B.n);
  for (const k of ['t', 'o', 'h', 'l', 'c', 'v']) { H[k].set(A[k], 0); H[k].set(B[k], A.n); }
  return H;
}
async function forward(tf, from) { // from 이후 지금까지
  const rows = [];
  for (let i = 0; i < 400; i++) {
    const k = await klines(tf, {startTime: from});
    rows.push(...k);
    if (k.length < 1500) break;
    from = k[k.length - 1][0] + 1;
    msg(`최근 데이터 받는 중… ${rows.length.toLocaleString()}봉`);
  }
  return rows;
}
async function history(tf) {
  const now = Date.now();
  if (cache[tf] && now - cache[tf].at < 60e3) return cache[tf].H;
  let H;
  if (cache[tf]) H = cache[tf].H;
  else if (BIN_TF[tf]) { try { H = await readBin(tf); } catch (e) { H = null; } }
  if (!H) { // 파일이 없으면 바이낸스에서 직접 (5분봉은 최근 약 5개월)
    const start = tf === '5m' ? now - 150 * 864e5 : Date.UTC(2019, 8, 1);
    H = fromRows(await forward(tf, start));
  } else {
    // 파일 이후 ~ 지금. 마지막 봉(아직 진행 중일 수 있음)은 다시 받음
    const lastT = H.t[H.n - 1];
    const rows = (await forward(tf, lastT)).filter(k => k[0] >= lastT);
    let keep = H.n; while (keep > 0 && H.t[keep - 1] >= lastT) keep--;
    const A = {n: keep}; for (const k of ['t', 'o', 'h', 'l', 'c', 'v']) A[k] = H[k].subarray(0, keep);
    H = concat(A, fromRows(rows));
  }
  cache[tf] = {H, at: now};
  return H;
}

// ---------- 계산 (Web Worker) ----------
const workerSrc = `
function vwma(c,v,n){const o=new Float64Array(c.length).fill(NaN);let pv=0,vv=0;for(let i=0;i<c.length;i++){pv+=c[i]*v[i];vv+=v[i];if(i>=n){pv-=c[i-n]*v[i-n];vv-=v[i-n];}if(i>=n-1)o[i]=vv>0?pv/vv:c[i];}return o;}
function wma(c,n){const o=new Float64Array(c.length).fill(NaN);const den=n*(n+1)/2;let s=0,ws=0;
  for(let i=0;i<c.length;i++){ // 증분 계산
    if(i<n){ws+=c[i]*(i+1);s+=c[i];if(i===n-1)o[i]=ws/den;continue;}
    ws=ws+n*c[i]-s; s=s+c[i]-c[i-n]; o[i]=ws/den;}
  return o;}
function rsi(c,n){const o=new Float64Array(c.length).fill(NaN);if(c.length<=n)return o;let g=0,l=0;
  for(let i=1;i<=n;i++){const d=c[i]-c[i-1];d>0?g+=d:l-=d;}g/=n;l/=n;o[n]=l===0?100:100-100/(1+g/l);
  for(let i=n+1;i<c.length;i++){const d=c[i]-c[i-1];g=(g*(n-1)+Math.max(d,0))/n;l=(l*(n-1)+Math.max(-d,0))/n;o[i]=l===0?100:100-100/(1+g/l);}return o;}
function slide(a,w,isMax){const n=a.length,o=new Float64Array(n).fill(NaN),q=new Int32Array(n);let h=0,t=0;
  for(let i=0;i<n;i++){while(t>h&&(isMax?a[q[t-1]]<=a[i]:a[q[t-1]]>=a[i]))t--;q[t++]=i;if(q[h]<=i-w)h++;if(i>=w-1)o[i]=a[q[h]];}return o;}
onmessage=e=>{
  const {c,h,l,v,qs,qe,hz,mat,top}=e.data, N=c.length, win=qe-qs+1;
  const ma=[20,100,200].map(n=>mat==='wma'?wma(c,n):vwma(c,v,n));
  const r=rsi(c,14);
  const F=[c,...ma].map(a=>{const o=new Float64Array(N);for(let i=0;i<N;i++)o[i]=Math.log(a[i]);return o;});
  const lh=slide(h,win,true), ll=slide(l,win,false);
  const w=new Float64Array(win);let ws=0;for(let j=0;j<win;j++){w[j]=Math.exp(2*j/Math.max(win-1,1));ws+=w[j];}for(let j=0;j<win;j++)w[j]/=ws/win;
  const zs=(st)=>{let s=0,s2=0;for(let j=0;j<win;j++){const x=F[0][st+j];s+=x;s2+=x*x;}const mu=s/win;return [mu,Math.sqrt(Math.max(s2/win-mu*mu,0))+1e-9];};
  const [qmu,qsd]=zs(qs);
  const Q=F.map(f=>{const o=new Float64Array(win);for(let j=0;j<win;j++)o[j]=(f[qs+j]-qmu)/qsd;return o;});
  const QR=new Float64Array(win);for(let j=0;j<win;j++)QR[j]=r[qs+j];
  // 최근 흐름: 마지막 m봉의 가격 모양(그 구간 자체로 정규화)과 RSI 방향(끝 값 기준 변화)
  const m=Math.max(8,Math.min(win,Math.round(win*0.2)));
  const mstat=e=>{let a=0,b=0;for(let j=e-m+1;j<=e;j++){a+=F[0][j];b+=F[0][j]*F[0][j];}const mu=a/m;return [mu,Math.sqrt(Math.max(b/m-mu*mu,0))+1e-9];};
  const [qmm,qms]=mstat(qe), qmr=Math.max(qms,1e-3);
  const QM=new Float64Array(m),QMR=new Float64Array(m);for(let j=0;j<m;j++){QM[j]=(F[0][qe-m+1+j]-qmm)/qmr;QMR[j]=r[qe-m+1+j]-r[qe];}
  const qrange=Math.log(lh[qe]/ll[qe]);
  const first=199+win, ends=[], dist=[];
  // 슬라이딩 합으로 각 창 평균·표준편차
  let s=0,s2=0;
  for(let i=0;i<N;i++){const x=F[0][i];s+=x;s2+=x*x;if(i>=win){const y=F[0][i-win];s-=y;s2-=y*y;}
    if(i<first||i+hz>N-1)continue;
    if(!(i+hz<qs||i-win+1>qe+hz))continue; // 선택 구간·그 이후 흐름과 겹치는 곳 제외
    const mu=s/win,sd=Math.sqrt(Math.max(s2/win-mu*mu,0))+1e-9,st=i-win+1;
    let dp=0,dr=0;
    for(let j=0;j<win;j++){let a=0;for(let k=0;k<4;k++){const z=(F[k][st+j]-mu)/sd-Q[k][j];a+=z*z;}dp+=a/4*w[j];const d=(r[st+j]-QR[j])/10;dr+=d*d*w[j];}
    dp/=win;dr/=win;
    // 최근 흐름 차이 (가격 모양 + RSI 변화량 + RSI 레벨)
    const [cm,cs]=mstat(i), cr=Math.max(cs,1e-3);let dm=0;
    for(let j=0;j<m;j++){const k=i-m+1+j;const z=(F[0][k]-cm)/cr-QM[j];const dd=((r[k]-r[i])-QMR[j])/10;const dl=(r[k]-r[qe-m+1+j])/10;dm+=z*z+dd*dd*1.5+dl*dl*0.5;}
    dm/=m;
    const g=Math.log(Math.log(lh[i]/ll[i])/qrange);
    ends.push(i);dist.push(dp+dr+2*g*g+2*dm);
    if((ends.length&4095)===0)postMessage({p:i/N});
  }
  const ord=ends.map((_,i)=>i).sort((a,b)=>dist[a]-dist[b]);const picked=[];
  for(const i of ord){if(picked.every(p=>Math.abs(ends[i]-p.e)>=win/2))picked.push({e:ends[i],d:dist[i]});if(picked.length>=top)break;}
  postMessage({done:true,picked,ma:ma.map(a=>Array.from(a)),rsi:Array.from(r),count:ends.length});
};`;
const wurl = URL.createObjectURL(new Blob([workerSrc], {type: 'text/javascript'}));
let worker = null;
function compute(job) {
  if (worker) worker.terminate();
  worker = new Worker(wurl);
  return new Promise((res, rej) => {
    worker.onmessage = e => { if (e.data.done) res(e.data); else prog(0.5 + e.data.p * 0.5); };
    worker.onerror = e => rej(new Error(e.message || '계산 오류'));
    worker.postMessage(job);
  });
}

// ---------- 실행 ----------
let last = null, selIdx = 0, runId = 0;
async function run() {
  const z = api.zone; if (!z) return;
  api.refreshZone && api.refreshZone();
  const tf = api.timeframe, my = ++runId, TF = api.TF_MS[tf];
  $('fxSum').innerHTML = ''; $('fxList').innerHTML = ''; hideMini(); last = null;
  prog(0); msg('과거 데이터 준비 중…');
  let H;
  try { H = await history(tf); } catch (e) { prog(null); msg('데이터를 받지 못했어요: ' + e.message); return; }
  if (my !== runId) return;
  // 선택 구간을 과거 데이터 위치로
  let qs = -1, qe = -1;
  for (let i = 0; i < H.n; i++) { if (qs < 0 && H.t[i] >= z.a - TF / 2) qs = i; if (H.t[i] <= z.b + TF / 2) qe = i; }
  const win = qe - qs + 1;
  if (qs < 0 || win < 10) { prog(null); msg('구간이 너무 짧아요. 10봉 이상 선택해 주세요.'); return; }
  if (win > 1000) { prog(null); msg(`구간이 너무 길어요 (${win}봉). 1000봉 이하로 선택해 주세요.`); return; }
  if (qs < 220) { prog(null); msg('이 구간 이전 데이터가 부족해요. 더 최근 구간을 골라주세요.'); return; }
  let hz = +$('fxHz').value;
  if (!hz || hz < 5) { hz = Math.max(10, Math.round(win / 2)); $('fxHz').value = hz; }
  msg(`${api.tfLabel()} ${H.n.toLocaleString()}봉에서 ${win}봉 구간과 비슷한 곳 찾는 중…`);
  const mat = (JSON.parse(localStorage.getItem('btc_ind') || '{}').mat) || 'vwma';
  let R;
  try { R = await compute({c: H.c, h: H.h, l: H.l, v: H.v, qs, qe, hz, mat, top: TOP * 8}); }
  catch (e) { prog(null); msg('계산 오류: ' + e.message); return; }
  if (my !== runId) return;
  prog(null);
  // 후보 중 유사도 점수 높은 순으로 상위 TOP개
  const res = R.picked.map(p => ({...p, ...score(H, R.rsi, qs, qe, p.e), ...outcome(H, p.e, hz, win)}))
    .sort((a, b) => b.score - a.score).slice(0, TOP);
  last = {H, qs, qe, win, hz, tf, res, ma: R.ma, rsi: R.rsi, mat};
  msg(`${fdt(H.t[qs])} ~ ${fdt(H.t[qe])} (${win}봉) 기준 · 후보 ${R.count.toLocaleString()}곳 비교`);
  render(); select(0);
}
// 유사도 점수 (100점 만점) = 최근 흐름 40% + 가격 모양 30% + RSI 20% + 변동폭 10%
//   가격 모양: 로그 종가 상관, RSI: 100 - 평균 차이(pt)×3, 변동폭: 고저 폭 비율, 최근 흐름: 마지막 20% 구간 가격·RSI 상관 + RSI 방향 일치
function score(H, rsi, qs, qe, e) {
  const n = qe - qs + 1, s = e - n + 1;
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, rd = 0, qh = -Infinity, ql = Infinity, ch = -Infinity, cl = Infinity;
  for (let j = 0; j < n; j++) {
    const x = Math.log(H.c[qs + j]), y = Math.log(H.c[s + j]);
    sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
    rd += Math.abs(rsi[qs + j] - rsi[s + j]);
    qh = Math.max(qh, H.h[qs + j]); ql = Math.min(ql, H.l[qs + j]); ch = Math.max(ch, H.h[s + j]); cl = Math.min(cl, H.l[s + j]);
  }
  const cov = sxy - sx * sy / n, vx = sxx - sx * sx / n, vy = syy - sy * sy / n;
  const sp = Math.max(0, cov / Math.sqrt(vx * vy || 1)) * 100;
  const sr = Math.max(0, 100 - rd / n * 3);
  const a = Math.log(qh / ql), b = Math.log(ch / cl), sg = Math.min(a, b) / Math.max(a, b) * 100;
  // 최근 흐름: 마지막 m봉의 가격 상관 + RSI 상관 + RSI 방향(올랐나/내렸나와 그 크기)
  const m = Math.max(8, Math.min(n, Math.round(n * 0.2)));
  const corr = (f, g) => {
    let a1 = 0, b1 = 0, aa = 0, bb = 0, ab = 0;
    for (let j = 0; j < m; j++) { const x = f(j), y = g(j); a1 += x; b1 += y; aa += x * x; bb += y * y; ab += x * y; }
    const cv = ab - a1 * b1 / m, v1 = aa - a1 * a1 / m, v2 = bb - b1 * b1 / m;
    return v1 > 0 && v2 > 0 ? cv / Math.sqrt(v1 * v2) : 0;
  };
  const q0 = qe - m + 1, c0 = e - m + 1;
  const cp = corr(j => Math.log(H.c[q0 + j]), j => Math.log(H.c[c0 + j]));
  const cr = corr(j => rsi[q0 + j], j => rsi[c0 + j]);
  const qd = rsi[qe] - rsi[q0], cd = rsi[e] - rsi[c0];
  const dir = Math.sign(qd) === Math.sign(cd) || Math.abs(qd) < 3 && Math.abs(cd) < 3 ? Math.max(0, 1 - Math.abs(qd - cd) / 30) : 0;
  const sm = (Math.max(0, cp) * 0.35 + Math.max(0, cr) * 0.35 + dir * 0.3) * 100;
  return {sp, sr, sg, sm, qd, cd, score: sp * 0.3 + sr * 0.2 + sg * 0.1 + sm * 0.4};
}
function outcome(H, e, hz, win) {
  const c0 = H.c[e]; let mx = -Infinity, mn = Infinity, im = 0, il = 0;
  for (let i = e + 1; i <= e + hz; i++) { if (H.h[i] > mx) { mx = H.h[i]; im = i; } if (H.l[i] < mn) { mn = H.l[i]; il = i; } }
  let wl = Infinity; for (let i = e - win + 1; i <= e; i++) wl = Math.min(wl, H.l[i]);
  return {up: (mx / c0 - 1) * 100, dn: (mn / c0 - 1) * 100, end: (H.c[e + hz] / c0 - 1) * 100, first: im < il ? '고점 먼저' : '저점 먼저', brk: mn < wl};
}
function render() {
  const {res, hz, tf} = last, n = res.length;
  if (!n) { $('fxSum').innerHTML = ''; msg('비슷한 구간을 찾지 못했어요.'); return; }
  const avg = k => res.reduce((a, r) => a + r[k], 0) / n;
  const ups = res.filter(r => r.end > 0).length;
  const hrs = hz * api.TF_MS[tf] / 36e5;
  $('fxSum').innerHTML = `<div class="sum">이후 ${hz}봉 (${hrs >= 48 ? (hrs / 24).toFixed(1) + '일' : hrs.toFixed(hrs < 10 ? 1 : 0) + '시간'}) 동안 상위 ${n}개 평균<br>
    최대 상승 <b class="up">${pct(avg('up'))}</b> · 최대 하락 <b class="dn">${pct(avg('dn'))}</b><br>
    마감 <b class="${avg('end') >= 0 ? 'up' : 'dn'}">${pct(avg('end'))}</b> · 상승 마감 ${ups}/${n} · 구간 저점 이탈 ${res.filter(r => r.brk).length}/${n}</div>`;
  $('fxList').innerHTML = res.map((r, i) => `<div class="m" data-i="${i}"><b>#${i + 1} ${esc(fdt(last.H.t[r.e]))}</b> <button class="star${favKey(i) && favs().some(f => f.key === favKey(i)) ? ' on' : ''}" data-star="${i}" title="즐겨찾기">${favs().some(f => f.key === favKey(i)) ? '★' : '☆'}</button><b style="float:right;color:var(--acc);font-size:15px">유사도 ${r.score.toFixed(0)}점</b><br>
    <span style="color:var(--mute)">최근 흐름 ${r.sm.toFixed(0)} · 가격 모양 ${r.sp.toFixed(0)} · RSI ${r.sr.toFixed(0)} · 변동폭 ${r.sg.toFixed(0)}</span><br>
    최대 <span class="up">${pct(r.up)}</span> / <span class="dn">${pct(r.dn)}</span> · 마감 <span class="${r.end >= 0 ? 'up' : 'dn'}">${pct(r.end)}</span> · ${r.first}<br><button class="go" data-go="${i}">그 때로 이동</button></div>`).join('');
}
$('fxTfs').addEventListener('click', e => { const b = e.target.closest('[data-mtf]'); if (b) miniSwitch(b.dataset.mtf); });
$('fxList').addEventListener('click', e => {
  const st = e.target.closest('[data-star]'); if (st) { toggleFav(+st.dataset.star); return; }
  const g = e.target.closest('[data-go]'); if (g) { select(+g.dataset.go); goTo(+g.dataset.go); return; }
  const m = e.target.closest('.m'); if (m) select(+m.dataset.i);
});
// ---------- 즐겨찾기 (이 브라우저에 저장) ----------
const FKEY = 'btc_fx_favs';
const favOrd = f => f.pos != null ? f.pos : -f.saved; // 순서: 끌어서 바꾼 위치, 없으면 최신순
const favs = () => { try { return JSON.parse(localStorage.getItem(FKEY) || '[]'); } catch (e) { return []; } };
const setFavs = a => { try { localStorage.setItem(FKEY, JSON.stringify(a)); } catch (e) { msg('브라우저 저장소에 저장하지 못했어요.'); } };
const TFL = {'5m': '5분', '15m': '15분', '1h': '1시간', '4h': '4시간', '1d': '1일'};
function favKey(i) { if (!last || !last.res[i]) return null; return `${last.tf}|${last.H.t[last.qs]}|${last.H.t[last.qe]}|${last.H.t[last.res[i].e]}`; }
function toggleFav(i) {
  const k = favKey(i); if (!k) return;
  let a = favs();
  if (a.some(f => f.key === k)) { a = a.filter(f => f.key !== k); markDel(k); }
  else {
    const {H, qs, qe, hz, tf, mat, res} = last;
    a.unshift({key: k, saved: Date.now(), pos: Math.min(0, ...a.map(favOrd)) - 1, tf, mat, qa: H.t[qs], qb: H.t[qe], hz, sel: i,
      res: res.map(r => ({te: H.t[r.e], d: r.d, score: r.score, sp: r.sp, sr: r.sr, sg: r.sg, sm: r.sm, up: r.up, dn: r.dn, end: r.end, first: r.first, brk: r.brk}))});
  }
  setFavs(a); render(); select(selIdx); renderFavs(); syncPush();
}
let favPending = false;
function renderFavs() {
  const ae = document.activeElement; // 메모 입력 중엔 다시 그리지 않음
  if (ae && ae.dataset && ae.dataset.memo != null && $('fxFav').contains(ae)) { favPending = true; return; }
  favPending = false;
  const a = favs();
  const S = syncCfg();
  const head = `<div class="fav"><h4>★ 즐겨찾기 (${a.length}) <button class="tfb" id="fxSyncBtn" style="float:right">${S.token ? '동기화 켜짐 ✓' : '동기화 설정'}</button></h4>
    <div id="fxSyncBox" style="display:none" class="sum">
      ${S.token ? `GitHub 비공개 Gist에 자동 저장 중이에요. <span style="color:var(--mute)">${esc(syncState)}</span><br><button class="sb" id="fxSyncOff" style="margin-top:6px">이 기기에서 동기화 끄기</button>`
      : `여러 기기에서 같은 즐겨찾기를 보려면 GitHub 토큰을 한 번 넣어주세요 (기기마다 한 번).<br>
        1. <a href="https://github.com/settings/tokens/new?scopes=gist&description=btc-chart%20favorites" target="_blank" rel="noopener" style="color:var(--acc)">토큰 만들기</a>를 열고 gist 권한만 체크된 상태로 Generate<br>
        2. 나온 토큰을 아래에 붙여넣고 연결<br>
        <input id="fxTok" type="password" placeholder="ghp_..." style="width:100%;margin:6px 0;background:var(--bg);border:1px solid var(--line);border-radius:4px;padding:6px;color:var(--ink)">
        <button class="pb" id="fxSyncOn">연결</button>
        <div style="color:var(--mute);margin-top:6px">토큰은 이 브라우저에만 보관되고 즐겨찾기 Gist 읽기·쓰기에만 써요.</div>`}
    </div>`;
  $('fxFav').innerHTML = head + a.map((f, j) => {
    const r = f.res[f.sel];
    return `<div class="fi" draggable="true" data-fav="${j}" title="끌어서 순서 바꾸기"><button class="star on" data-unfav="${j}" title="즐겨찾기 해제">★</button>
      <b>${esc(fdt(r.te))}</b> · <span style="color:var(--acc)">유사도 ${r.score.toFixed(0)}점</span> · ${TFL[f.tf] || esc(f.tf)}<br>
      <span style="color:var(--mute)">비교 구간 ${esc(fdt(f.qa))} ~ ${esc(fdt(f.qb))}</span><br>
      이후 ${f.hz}봉: 최대 <span class="up">${pct(r.up)}</span> / <span class="dn">${pct(r.dn)}</span> · 마감 <span class="${r.end >= 0 ? 'up' : 'dn'}">${pct(r.end)}</span>
      <input class="memo" data-memo="${j}" maxlength="200" placeholder="메모 (Enter로 저장)" value="${esc(f.memo || '')}"></div>`;
  }).join('') + '</div>';
}
// ---------- 즐겨찾기 자동 동기화 (GitHub 비공개 Gist) ----------
const SKEY = 'btc_fx_sync', DKEY = 'btc_fx_del', GFILE = 'btc-chart-favs.json';
let syncState = '';
const syncCfg = () => { try { return JSON.parse(localStorage.getItem(SKEY) || '{}'); } catch (e) { return {}; } };
const setSync = o => { try { localStorage.setItem(SKEY, JSON.stringify(o)); } catch (e) {} };
const dels = () => { try { return JSON.parse(localStorage.getItem(DKEY) || '{}'); } catch (e) { return {}; } };
function markDel(k) { const d = dels(); d[k] = Date.now(); try { localStorage.setItem(DKEY, JSON.stringify(d)); } catch (e) {} }
async function gh(path, opt = {}) {
  const S = syncCfg();
  const r = await fetch('https://api.github.com' + path, {...opt, headers: {Authorization: 'Bearer ' + S.token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json'}});
  if (!r.ok) throw new Error(r.status === 401 ? '토큰이 올바르지 않아요' : 'GitHub ' + r.status);
  return r.json();
}
function merge(remote) { // 양쪽 합치기, 지운 건 다시 살리지 않음
  const d = {...(remote.deleted || {}), ...dels()};
  for (const k in remote.deleted || {}) d[k] = Math.max(d[k] || 0, remote.deleted[k]);
  const m = new Map();
  [...(remote.favs || []), ...favs()].forEach(f => { if (!(d[f.key] >= f.saved) && (!m.has(f.key) || (m.get(f.key).upd || m.get(f.key).saved) < (f.upd || f.saved))) m.set(f.key, f); });
  const list = [...m.values()].sort((a, b) => favOrd(a) - favOrd(b));
  try { localStorage.setItem(DKEY, JSON.stringify(d)); } catch (e) {}
  return {favs: list, deleted: d};
}
async function syncPull() {
  const S = syncCfg(); if (!S.token || !S.gist) return;
  try {
    const g = await gh('/gists/' + S.gist);
    const f = g.files[GFILE]; let txt = f ? f.content : '{}';
    if (f && f.truncated) txt = await (await fetch(f.raw_url)).text();
    const m = merge(JSON.parse(txt || '{}'));
    setFavs(m.favs); syncState = '마지막 동기화 ' + fdt(Date.now()); renderFavs(); if (last) { render(); select(selIdx); }
    return m;
  } catch (e) { syncState = '동기화 실패: ' + e.message; renderFavs(); }
}
let pushT = null;
function syncPush() {
  const S = syncCfg(); if (!S.token || !S.gist) return;
  clearTimeout(pushT);
  pushT = setTimeout(async () => {
    try {
      const g = await gh('/gists/' + S.gist); const f = g.files[GFILE];
      let txt = f ? f.content : '{}'; if (f && f.truncated) txt = await (await fetch(f.raw_url)).text();
      const m = merge(JSON.parse(txt || '{}')); setFavs(m.favs);
      await gh('/gists/' + S.gist, {method: 'PATCH', body: JSON.stringify({files: {[GFILE]: {content: JSON.stringify(m)}}})});
      syncState = '마지막 동기화 ' + fdt(Date.now()); renderFavs();
    } catch (e) { syncState = '동기화 실패: ' + e.message; renderFavs(); }
  }, 800);
}
async function syncConnect(token) {
  if (!token) return;
  setSync({token}); syncState = '연결 중…'; renderFavs();
  try {
    let gist = null;
    for (let p = 1; p <= 5 && !gist; p++) {
      const list = await gh(`/gists?per_page=100&page=${p}`);
      gist = (list.find(x => x.files && x.files[GFILE]) || {}).id || null;
      if (list.length < 100) break;
    }
    if (!gist) gist = (await gh('/gists', {method: 'POST', body: JSON.stringify({public: false, description: 'btc-chart 즐겨찾기', files: {[GFILE]: {content: JSON.stringify({favs: [], deleted: {}})}}})})).id;
    setSync({token, gist});
    await syncPull(); syncPush();
  } catch (e) { setSync({}); syncState = ''; renderFavs(); msg('동기화 연결 실패: ' + e.message); }
}
function syncDisconnect() { setSync({}); syncState = ''; renderFavs(); }
addEventListener('focus', () => syncPull());
setInterval(() => { if (document.visibilityState === 'visible') syncPull(); }, 60000);
$('fxFav').addEventListener('click', e => {
  const u = e.target.closest('[data-unfav]');
  if (u) { const a = favs(), [x] = a.splice(+u.dataset.unfav, 1); if (x) markDel(x.key); setFavs(a); renderFavs(); syncPush(); if (last) { render(); select(selIdx); } return; }
  if (e.target.closest('#fxSyncBtn')) { $('fxSyncBox').style.display = $('fxSyncBox').style.display === 'block' ? 'none' : 'block'; return; }
  if (e.target.closest('#fxSyncOn')) { syncConnect($('fxTok').value.trim()); return; }
  if (e.target.closest('#fxSyncOff')) { syncDisconnect(); return; }
  if (e.target.closest('#fxSyncBox') || e.target.closest('[data-memo]')) return;
  const f = e.target.closest('[data-fav]'); if (f) openFav(favs()[+f.dataset.fav]);
});
// 즐겨찾기 순서: 끌어다 놓기
let favDrag = null;
const fxFavEl = $('fxFav');
const clearOver = () => fxFavEl.querySelectorAll('.over-top,.over-bot').forEach(x => x.classList.remove('over-top', 'over-bot'));
fxFavEl.addEventListener('pointerdown', e => { const c = e.target.closest('.fi'); if (c) c.draggable = !e.target.closest('[data-memo]'); });
fxFavEl.addEventListener('dragstart', e => {
  const c = e.target.closest && e.target.closest('.fi'); if (!c || e.target.closest('[data-memo]')) { e.preventDefault(); return; }
  favDrag = +c.dataset.fav; c.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(favDrag)); } catch (_) {}
});
fxFavEl.addEventListener('dragover', e => {
  if (favDrag == null) return;
  const c = e.target.closest('.fi'); if (!c) return;
  e.preventDefault(); e.dataTransfer.dropEffect = 'move';
  const r = c.getBoundingClientRect(), top = e.clientY < r.top + r.height / 2;
  clearOver(); c.classList.add(top ? 'over-top' : 'over-bot');
});
fxFavEl.addEventListener('dragend', () => { favDrag = null; clearOver(); fxFavEl.querySelectorAll('.dragging').forEach(x => x.classList.remove('dragging')); });
fxFavEl.addEventListener('drop', e => {
  const c = e.target.closest('.fi'); if (favDrag == null || !c) return;
  e.preventDefault();
  const r = c.getBoundingClientRect(), top = e.clientY < r.top + r.height / 2;
  const a = favs(), from = favDrag, to0 = +c.dataset.fav + (top ? 0 : 1);
  favDrag = null; clearOver();
  if (from === to0 || from + 1 === to0) { renderFavs(); return; }
  const [x] = a.splice(from, 1); const to = to0 > from ? to0 - 1 : to0;
  a.splice(to, 0, x);
  a.forEach((f, k) => { if (favOrd(f) !== k) { f.pos = k; f.upd = Date.now(); } }); // 순서를 0,1,2…로 다시 매김
  setFavs(a); renderFavs(); syncPush();
});
// 즐겨찾기 메모: 칸을 벗어나거나 Enter 누르면 저장
function saveMemo(inp) {
  const a = favs(), f = a[+inp.dataset.memo], v = inp.value.trim().slice(0, 200);
  if (!f || (f.memo || '') === v) return;
  f.memo = v; f.upd = Date.now(); setFavs(a); syncPush();
}
$('fxFav').addEventListener('focusout', () => setTimeout(() => { if (favPending) renderFavs(); }, 0));
$('fxFav').addEventListener('change', e => { if (e.target.dataset && e.target.dataset.memo != null) saveMemo(e.target); });
$('fxFav').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset && e.target.dataset.memo != null) { e.preventDefault(); e.target.blur(); } e.stopPropagation(); });
// 즐겨찾기 열기: 그때 비교 구간·결과를 그대로 다시 띄움
async function openFav(f) {
  if (!f) return;
  if (api.mode !== 'live') api.showLive();
  const my = ++runId;
  if (api.timeframe !== f.tf) {
    document.querySelector(`#tfs [data-tf="${f.tf}"]`)?.click();
    for (let k = 0; k < 60 && (api.timeframe !== f.tf || !api.getBars().length); k++) await new Promise(r => setTimeout(r, 250));
  }
  msg('즐겨찾기 불러오는 중…'); prog(0);
  let H; try { H = await history(f.tf); } catch (e) { prog(null); msg('데이터를 받지 못했어요: ' + e.message); return; }
  if (my !== runId) return;
  const idx = t => { let lo = 0, hi = H.n - 1; while (lo < hi) { const m = (lo + hi) >> 1; H.t[m] < t ? lo = m + 1 : hi = m; } return lo; };
  const qs = idx(f.qa), qe = idx(f.qb), c = Array.from(H.c), v = Array.from(H.v);
  const ma = [20, 100, 200].map(n => f.mat === 'wma' ? wmaM(c, n) : vwmaM(c, v, n)), rsi = rsiM(c, 14);
  const res = f.res.map(r => ({...r, e: idx(r.te)})).filter(r => r.e + f.hz < H.n);
  api.zone = {a: f.qa, b: f.qb}; api.refreshZone && api.refreshZone();
  last = {H, qs, qe, win: qe - qs + 1, hz: f.hz, tf: f.tf, res, ma, rsi, mat: f.mat};
  $('fxHz').value = f.hz; prog(null);
  msg(`즐겨찾기: ${fdt(f.qa)} ~ ${fdt(f.qb)} (${TFL[f.tf] || f.tf}) 저장 ${fdt(f.saved)}`);
  render(); select(Math.min(f.sel, res.length - 1));
}
renderFavs(); syncPull();

// 그 때로 이동: 왼쪽 큰 차트에 그 시기를 띄움 (비슷한 구간 노랑, 이후 흐름 파랑)
let view = null;
function goTo(i) {
  const {H, win, hz} = last, e = last.res[i].e, s = e - win + 1;
  const a = Math.max(0, s - 600), z = Math.min(H.n - 1, e + hz + 300), arr = [];
  for (let k = a; k <= z; k++) arr.push({time: H.t[k], open: H.o[k], high: H.h[k], low: H.l[k], close: H.c[k], volume: H.v[k]});
  view = {s: H.t[s], e: H.t[e], f: H.t[e + hz], i};
  api.showHistory(arr, s - a - 30, e + hz - a + 40, `#${i + 1} ${fdt(H.t[e])} · 유사도 ${last.res[i].score.toFixed(0)}점 보는 중`);
}
api.onView(v => { if (v === 'live' || v === 'tf') view = null; });
api.addOverlay((cx, g) => {
  if (api.mode !== 'hist' || !view) return;
  const TF = g.TF_MS[g.tf], h = cx.canvas.height;
  const band = (t1, t2, fill, line, label) => {
    const A = g.toXY({t: t1, p: 0}), B = g.toXY({t: t2, p: 0}); if (!A || !B) return;
    const sp = g.barSpacing / 2, x0 = A.x - sp, x1 = B.x + sp;
    cx.fillStyle = fill; cx.fillRect(x0, 0, x1 - x0, h);
    cx.strokeStyle = line; cx.lineWidth = 1; cx.setLineDash([4, 3]); cx.beginPath(); cx.moveTo(x0, 0); cx.lineTo(x0, h); cx.moveTo(x1, 0); cx.lineTo(x1, h); cx.stroke(); cx.setLineDash([]);
    cx.fillStyle = line; cx.font = 'bold 12px sans-serif'; cx.fillText(label, x0 + 5, 96);
  };
  band(view.s, view.e, 'rgba(240,185,11,.10)', '#f0b90b', '비슷한 구간');
  band(view.e + TF, view.f, 'rgba(66,165,245,.10)', '#42a5f5', '이후 흐름');
});

// ---------- 결과 미니 차트 ----------
let mini = null, miniR = null;
function hideMini() { $('fxMini').style.display = $('fxMiniR').style.display = $('fxTfs').style.display = 'none'; }
let miniTf = null;
function select(i) {
  if (!last || !last.res[i]) return;
  selIdx = i;
  document.querySelectorAll('#fx .m').forEach(m => m.classList.toggle('on', +m.dataset.i === i));
  miniTf = last.tf; syncMiniTf();
  const {H, win, hz, ma, rsi} = last, e = last.res[i].e, s = e - win + 1, t = e + hz;
  const rows = [];
  for (let k = s; k <= t; k++) rows.push({t: H.t[k], o: H.o[k], h: H.h[k], l: H.l[k], c: H.c[k], ma: ma.map(a => a[k]), r: rsi[k]});
  drawMini(rows, H.t[e] + api.TF_MS[last.tf], H.t[e]);
}
// 같은 시기를 다른 타임프레임으로 (바이낸스에서 받아서 이평·RSI 계산)
async function miniSwitch(tf) {
  if (!last || !last.res[selIdx]) return;
  miniTf = tf; syncMiniTf();
  if (tf === last.tf) return select(selIdx);
  const {H, win, hz, mat} = last, e = last.res[selIdx].e, s = e - win + 1, my = selIdx;
  const T = api.TF_MS[tf], from = H.t[s] - 250 * T, to = H.t[e + hz] + api.TF_MS[last.tf];
  if ((to - from) / T > 30000) { msg('이 타임프레임으로 보기엔 기간이 너무 길어요.'); return; }
  msg(`${tf} 데이터 받는 중…`);
  const raw = [];
  try {
    let st = from;
    for (let p = 0; p < 25 && st < to; p++) {
      const k = await klines(tf, {startTime: st, endTime: to});
      raw.push(...k); if (k.length < 1500) break; st = k[k.length - 1][0] + 1;
    }
  } catch (er) { msg('데이터를 받지 못했어요: ' + er.message); return; }
  if (my !== selIdx || miniTf !== tf) return;
  const c = raw.map(k => +k[4]), v = raw.map(k => +k[5]);
  const ma = [20, 100, 200].map(n => mat === 'wma' ? wmaM(c, n) : vwmaM(c, v, n)), r = rsiM(c, 14);
  const rows = [];
  raw.forEach((k, j) => { if (k[0] >= H.t[s]) rows.push({t: k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], ma: ma.map(a => a[j]), r: r[j]}); });
  const endT = H.t[e] + api.TF_MS[last.tf];
  let mk = rows.length - 1; while (mk > 0 && rows[mk].t + T > endT) mk--;
  drawMini(rows, endT, rows[mk] ? rows[mk].t : H.t[e]);
  msg(`#${selIdx + 1}을 ${tf}로 보는 중`);
}
function vwmaM(c, v, n) { const o = []; let pv = 0, vv = 0; for (let i = 0; i < c.length; i++) { pv += c[i] * v[i]; vv += v[i]; if (i >= n) { pv -= c[i - n] * v[i - n]; vv -= v[i - n]; } o.push(i >= n - 1 && vv > 0 ? pv / vv : null); } return o; }
function wmaM(c, n) { const o = [], d = n * (n + 1) / 2; for (let i = 0; i < c.length; i++) { if (i < n - 1) { o.push(null); continue; } let s = 0; for (let k = 0; k < n; k++) s += c[i - k] * (n - k); o.push(s / d); } return o; }
function rsiM(c, n) { const o = new Array(c.length).fill(null); if (c.length <= n) return o; let g = 0, l = 0; for (let i = 1; i <= n; i++) { const d = c[i] - c[i - 1]; d > 0 ? g += d : l -= d; } g /= n; l /= n; o[n] = l === 0 ? 100 : 100 - 100 / (1 + g / l); for (let i = n + 1; i < c.length; i++) { const d = c[i] - c[i - 1]; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } return o; }
function syncMiniTf() { document.querySelectorAll('#fxTfs button').forEach(b => b.classList.toggle('on', b.dataset.mtf === miniTf)); $('fxTfs').style.display = 'flex'; }
function drawMini(rows, endT, markT) {
  $('fxMini').style.display = $('fxMiniR').style.display = 'block';
  const opt = {
    layout: {background: {type: 'solid', color: '#0e1117'}, textColor: '#8a91a0', fontSize: 11},
    grid: {vertLines: {visible: false}, horzLines: {color: '#1a1e27'}},
    rightPriceScale: {borderColor: '#262b36', minimumWidth: 64}, timeScale: {borderColor: '#262b36', timeVisible: true},
    localization: {priceFormatter: p => fmt(p, 0)}, autoSize: true, handleScroll: true, handleScale: true,
  };
  if (!mini) {
    mini = LightweightCharts.createChart($('fxMini'), opt);
    miniR = LightweightCharts.createChart($('fxMiniR'), {...opt, localization: {priceFormatter: p => p.toFixed(0)}, timeScale: {visible: false}});
    mini.c = mini.addCandlestickSeries({borderVisible: false});
    mini.m = ['#26c6da', '#ffffff', '#ab47bc'].map((c, k) => mini.addLineSeries({color: c, lineWidth: k ? 2 : 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false}));
    miniR.r = miniR.addLineSeries({color: '#b388ff', lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerRadius: 2});
    [70, 30].forEach(p => miniR.r.createPriceLine({price: p, color: '#787b86', lineWidth: 1, lineStyle: 2, axisLabelVisible: false}));
    miniR.r.applyOptions({autoscaleInfoProvider: () => ({priceRange: {minValue: 0, maxValue: 100}})});
    let sy = false;
    const lk = (a, b) => a.timeScale().subscribeVisibleLogicalRangeChange(r => { if (sy || !r) return; sy = true; try { b.timeScale().setVisibleLogicalRange(r); } catch (e) {} finally { sy = false; } });
    lk(mini, miniR); lk(miniR, mini);
    // 십자선 연동
    let xs = false;
    const xl = (src, dst, dstSeries, vals) => src.subscribeCrosshairMove(p => {
      if (xs) return; xs = true;
      try {
        const v = p && p.time != null ? vals().get(p.time) : null;
        if (v == null) dst.clearCrosshairPosition(); else dst.setCrosshairPosition(v, p.time, dstSeries());
      } catch (e) { try { dst.clearCrosshairPosition(); } catch (_) {} }
      finally { xs = false; }
    });
    xl(mini, miniR, () => miniR.r, () => miniR.vals); xl(miniR, mini, () => mini.c, () => mini.vals);
  }
  const C = [], M = [[], [], []], RS = [];
  const MC = ['rgba(38,198,218,.35)', 'rgba(255,255,255,.3)', 'rgba(171,71,188,.35)'];
  const T = api.TF_MS[miniTf] || 0;
  rows.forEach(x => {
    const tm = api.t2c(x.t), fut = x.t + T > endT && x.t > markT, up = x.c >= x.o;
    const col = fut ? (up ? 'rgba(38,166,154,.45)' : 'rgba(239,83,80,.45)') : (up ? '#26a69a' : '#ef5350');
    C.push({time: tm, open: x.o, high: x.h, low: x.l, close: x.c, color: col, wickColor: col});
    x.ma.forEach((a, j) => M[j].push(a == null ? {time: tm} : fut ? {time: tm, value: a, color: MC[j]} : {time: tm, value: a}));
    RS.push(x.r == null ? {time: tm} : fut ? {time: tm, value: x.r, color: 'rgba(179,136,255,.35)'} : {time: tm, value: x.r});
  });
  mini.c.setData(C); mini.m.forEach((sr, j) => sr.setData(M[j])); miniR.r.setData(RS);
  mini.vals = new Map(C.map(x => [x.time, x.close])); miniR.vals = new Map(RS.filter(x => x.value != null).map(x => [x.time, x.value]));
  mini.c.setMarkers(mini.vals.has(api.t2c(markT)) ? [{time: api.t2c(markT), position: 'aboveBar', color: '#f0b90b', shape: 'arrowDown', text: '여기까지 비교'}] : []);
  mini.timeScale().fitContent(); miniR.timeScale().fitContent();
}
// ---------- 메인 차트에 예상 흐름 겹쳐 보기 ----------
// 기준점: 구간이 최신 봉까지면 실시간 현재가·현재 봉에 맞춰 따라감, 아니면 선택 구간 끝
function anchor(g) {
  const {H, qe} = last, e = last.res[selIdx].e, TF = g.TF_MS[g.tf], L = g.bars[g.bars.length - 1];
  if (L && H.t[qe] >= L.time - TF) return {t0: L.time, k: L.close / H.c[e], r0: g.rsi ? g.rsi[g.bars.length - 1] : null, live: true};
  return {t0: H.t[qe], k: H.c[qe] / H.c[e], r0: last.rsi[qe], live: false};
}
const ghostOn = g => api.mode === 'live' && last && $('fxGhost').checked && last.tf === g.tf && last.res[selIdx];
function candlesAt(cx, g, from, to, A, alpha) {
  const {H} = last, e = last.res[selIdx].e, TF = g.TF_MS[g.tf], w = Math.max(1, g.barSpacing * 0.6);
  for (let j = from; j <= to; j++) {
    const i = e + j, t = A.t0 + j * TF;
    if (i < 0 || i >= H.n) continue;
    const O = g.toXY({t, p: H.o[i] * A.k}), C = g.toXY({t, p: H.c[i] * A.k}), Hh = g.toXY({t, p: H.h[i] * A.k}), L = g.toXY({t, p: H.l[i] * A.k});
    if (!O || !C || !Hh || !L) continue;
    const col = H.c[i] >= H.o[i] ? `rgba(38,166,154,${alpha})` : `rgba(239,83,80,${alpha})`;
    cx.strokeStyle = col; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(O.x, Hh.y); cx.lineTo(O.x, L.y); cx.stroke();
    cx.fillStyle = col; cx.fillRect(O.x - w / 2, Math.min(O.y, C.y), w, Math.max(1, Math.abs(C.y - O.y)));
  }
}
api.addOverlay((cx, g) => {
  if (!ghostOn(g)) return;
  const {H, hz, win} = last, e = last.res[selIdx].e, TF = g.TF_MS[g.tf], A = anchor(g);
  // 비슷했던 구간(이전 흐름)은 흐리게, 이후 흐름은 진하게
  candlesAt(cx, g, -(win - 1), 0, A, 0.16);
  cx.strokeStyle = 'rgba(240,185,11,.35)'; cx.lineWidth = 1.2; cx.setLineDash([3, 2]); cx.beginPath();
  for (let j = -(win - 1); j <= 0; j++) { const P = g.toXY({t: A.t0 + j * TF, p: H.c[e + j] * A.k}); if (P) j > -(win - 1) ? cx.lineTo(P.x, P.y) : cx.moveTo(P.x, P.y); }
  cx.stroke();
  candlesAt(cx, g, 1, hz, A, 0.4);
  cx.strokeStyle = 'rgba(240,185,11,.9)'; cx.lineWidth = 1.5; cx.beginPath();
  for (let j = 0; j <= hz; j++) { const P = g.toXY({t: A.t0 + j * TF, p: H.c[e + j] * A.k}); if (P) j ? cx.lineTo(P.x, P.y) : cx.moveTo(P.x, P.y); }
  cx.stroke(); cx.setLineDash([]);
  { // 오른쪽 위 고정 배지: 지금 겹쳐 보는 결과와 점수
    const r = last.res[selIdx], t = `#${selIdx + 1} ${fdt(H.t[e])} · 유사도 ${r.score.toFixed(0)}점 (최근 ${r.sm.toFixed(0)} · 가격 ${r.sp.toFixed(0)} · RSI ${r.sr.toFixed(0)} · 변동폭 ${r.sg.toFixed(0)})${A.live ? ' · 실시간 기준' : ''}`;
    cx.font = 'bold 13px sans-serif'; const w = cx.measureText(t).width + 16, x = g.plotW() - w - 8;
    cx.fillStyle = 'rgba(240,185,11,.95)'; cx.fillRect(x, 8, w, 24); cx.fillStyle = '#111'; cx.fillText(t, x + 8, 25);
  }
  const E = g.toXY({t: A.t0 + hz * TF, p: H.c[e + hz] * A.k});
  if (E) { const sc = last.res[selIdx].score, t = `#${selIdx + 1} 유사도 ${sc.toFixed(0)}점`;
    cx.font = 'bold 13px sans-serif'; const w = cx.measureText(t).width + 12;
    cx.fillStyle = 'rgba(240,185,11,.95)'; cx.fillRect(E.x + 6, E.y - 11, w, 22); cx.fillStyle = '#111'; cx.fillText(t, E.x + 12, E.y + 5); }
});
// RSI 칸: 이전 흐름은 흐리게, 이후 흐름은 진하게 (RSI는 값 그대로)
api.addRsiOverlay((cx, g) => {
  if (!ghostOn(g)) return;
  const {hz, win, rsi} = last, e = last.res[selIdx].e, TF = g.TF_MS[g.tf], A = anchor(g);
  const line = (from, to, style, width, first0) => {
    cx.strokeStyle = style; cx.lineWidth = width; cx.setLineDash([3, 2]); cx.beginPath(); let f = true;
    for (let j = from; j <= to; j++) {
      const v = j === 0 && first0 && A.r0 != null ? A.r0 : rsi[e + j];
      const P = g.toXY({t: A.t0 + j * TF, v}); if (!P) continue; f ? cx.moveTo(P.x, P.y) : cx.lineTo(P.x, P.y); f = false;
    }
    cx.stroke(); cx.setLineDash([]);
  };
  line(-(win - 1), 0, 'rgba(240,185,11,.35)', 1.2, false);
  line(0, hz, '#f0b90b', 2, true);
  const E = g.toXY({t: A.t0 + hz * TF, v: rsi[e + hz]});
  if (E) { cx.fillStyle = '#f0b90b'; cx.font = 'bold 12px sans-serif'; cx.fillText(`#${selIdx + 1} 예상 RSI ${rsi[e + hz].toFixed(0)}`, E.x + 6, E.y + 4); }
});
}
