// 유사 프랙탈 찾기: 차트에서 고른 구간과 캔들·RSI 흐름이 가장 비슷한 과거 구간을 찾아 그 뒤 흐름을 보여줌
// 비교 방식 (매매 정리 프로젝트 find_similar.py와 같음):
//   창 안의 로그 가격 경로 + 이동평균 20/100/200 배열 (구간 종가 기준 z정규화, 최근 봉일수록 가중)
//   + RSI14 레벨·모양 (10pt 차이 = 1) + 구간 전체 변동폭 비슷한 정도 (×2). 값이 낮을수록 비슷.
{
const api = window.BTCChart;
const REST = 'https://fapi.binance.com';
const BIN_TF = {'15m': 1, '1h': 1, '4h': 1}; // data/<tf>.bin: 2020-01부터 (int32 분, float32 시고저종량)
const DEF_WIN = {'5m': 192, '15m': 192, '1h': 240, '4h': 120, '1d': 60, '1w': 40};
const TOP = 5;
// 점수 가중치: 2021~2023 학습 / 2024~ 검증 (1시간·15분 약 3,500구간), 기준 = 찾은 과거 구간의 이후 가격·RSI 경로가 실제 이후 경로와 얼마나 비슷했나
//   상위 5개 이후 경로 상관: 무작위 과거 구간 0.00, 이전 가중치 0.031, 아래 가중치 0.038 (차이는 작음, RSI 경로 쪽만 무작위보다 뚜렷이 비슷)
let WT = {cp: 0.12, cr: 0.1, dir: 0.08, sp: 0.25, sr: 0.12, sg: 0.1, sc: 0.08, st: 0.15};
let SW = {ord: 1, rord: 1, sync: 1.5, l50: 1, x7030: 1.5, endp: 0.5, reg: 1, tl: 1.5, fs: 1, mtf: 2, dwell: 1, start: 0.5};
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
  <p>차트에서 구간을 드래그하면 2020년부터 지금까지 같은 타임프레임 전체에서 차트에 겹쳐 봤을 때 봉(고가·저가·종가)과 RSI가 가장 잘 겹치는 구간 ${TOP}개를 찾아 그 뒤 흐름을 보여줘요. 순서는 겹침 순, 유사도 점수는 참고용이에요.</p>
  <div class="row"><button class="pb" id="fxPick">구간 선택</button><button class="sb" id="fxRecent">최근 구간으로 찾기</button></div>
  <div class="row"><label>이후 봉 수 <input type="number" id="fxHz" min="5" max="1000"></label><label><input type="checkbox" id="fxGhost" checked> 차트에 예상 흐름 겹쳐 보기</label><label><input type="checkbox" id="fxBand" checked> 상위 10개 분포 띠·목표/무효화 선</label></div>
  <div class="bar" id="fxBar"><i></i></div>
  <div class="msg" id="fxMsg"></div>
  <div id="fxSum"></div>
  <div id="fxTfs" class="row" style="display:none;margin:8px 0 0;gap:2px">${[["5m","5분"],["15m","15분"],["1h","1시간"],["4h","4시간"],["1d","1일"],["1w","1주"]].map(([v,l]) => `<button class="tfb" data-mtf="${v}">${l}</button>`).join("")}</div>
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
function prepC(o,h,l,c,r,s,L,A){let mn=Infinity,mx=-Infinity;
  for(let i=0;i<L;i++){const j=s+i,a=o[j]>c[j]?o[j]:c[j],b=o[j]<c[j]?o[j]:c[j],H=(h[j]+a)/2,Lo=(l[j]+b)/2;A.H[i]=H;A.L[i]=Lo;if(Lo<mn)mn=Lo;if(H>mx)mx=H;}
  const d=mx-mn+1e-9;for(let i=0;i<L;i++){A.H[i]=(A.H[i]-mn)/d;A.L[i]=(A.L[i]-mn)/d;A.C[i]=(c[s+i]-mn)/d;A.R[i]=r[s+i];}A.mn=mn;A.d=d;return A;}
function bufC(n){return {H:new Float64Array(n),L:new Float64Array(n),C:new Float64Array(n),R:new Float64Array(n)};}
function zzC(H,Lo,C,L,th){const t=[0],y=[C[0]],k=[0];let d=0,mx=H[0],ix=0,mn=Lo[0],iN=0;
  for(let i=1;i<L;i++){if(H[i]>mx){mx=H[i];ix=i;}if(Lo[i]<mn){mn=Lo[i];iN=i;}
    if(d>=0&&mx-Lo[i]>th&&ix<i){if(d===0){if(iN<ix&&iN>0){t.push(iN);y.push(mn);k.push(-1);}}
      if(ix>0){t.push(ix);y.push(mx);k.push(1);}else{y[0]=mx;k[0]=1;}d=-1;mn=Lo[i];iN=i;}
    else if(d<=0&&H[i]-mn>th&&iN<i){if(d===0&&ix<iN&&ix>0){t.push(ix);y.push(mx);k.push(1);}
      if(iN>0){t.push(iN);y.push(mn);k.push(-1);}else{y[0]=mn;k[0]=-1;}d=1;mx=H[i];ix=i;}}
  if(d===1&&ix<L-1&&mx-C[L-1]>th*.4){t.push(ix);y.push(mx);k.push(1);}
  if(d===-1&&iN<L-1&&C[L-1]-mn>th*.4){t.push(iN);y.push(mn);k.push(-1);}
  t.push(L-1);y.push(C[L-1]);k.push(0);return {t,y,k};}
function matchC(Q,qC,qR,W,A,L,tol,lam,D,Bk,want){const {t:qt,y:qy,k:qk}=Q,m=qt.length,H=A.H,Lo=A.L,C=A.C,R=A.R,INF=1e9;
  for(let a=0;a<m;a++){const row=D[a];row.fill(INF,0,L);
    const c0=qt[a]/(W-1)*(L-1),w=tol*(L-1);let lo=Math.max(0,Math.ceil(c0-w)),hi=Math.min(L-1,Math.floor(c0+w));
    if(a===0)lo=hi=0;if(a===m-1)lo=hi=L-1;
    // 앞 줄 누적 최소(p<u)
    let pm=INF,pi=0,p=0;const prev=a?D[a-1]:null;
    for(let u=lo;u<=hi;u++){
      if(a){while(p<u){if(prev[p]<pm){pm=prev[p];pi=p;}p++;}if(pm>=INF)continue;}
      const kk=qk[a],v=kk===1?H[u]:kk===-1?Lo[u]:C[u],dt=(u-c0)/(L-1);let e=(v-qy[a])*(v-qy[a])+lam*dt*dt;
      if(kk!==0&&a>0&&a<m-1)for(let z=Math.max(0,u-2);z<Math.min(L,u+3);z++){const g=kk===1?H[z]-v:v-Lo[z];if(g>0)e+=g*g;}
      if(a===0)row[u]=e;else{row[u]=pm+e;Bk[a][u]=pi;}}}
  if(D[m-1][L-1]>=INF)return null;
  const us=new Int32Array(m);let u=L-1;for(let a=m-1;a>=0;a--){us[a]=u;u=Bk[a][u];}
  let ep=0;for(let a=0;a<m;a++){const kk=qk[a],v=kk===1?H[us[a]]:kk===-1?Lo[us[a]]:C[us[a]],g=v-qy[a];ep+=g*g;}
  let es=0,er=0,a=0;
  for(let i=0;i<W;i++){while(a<m-2&&i>qt[a+1])a++;
    const x=us[a]+(i-qt[a])/Math.max(1,qt[a+1]-qt[a])*(us[a+1]-us[a]),j=Math.min(Math.floor(x),L-2),f=x-j;
    const pc=C[j]*(1-f)+C[j+1]*f,pr=R[j]*(1-f)+R[j+1]*f;es+=(pc-qC[i])*(pc-qC[i]);er+=((pr-qR[i])/100)*((pr-qR[i])/100);}
  const piv=Math.sqrt(ep/m),sh=Math.sqrt(es/W),rs=Math.sqrt(er/W);
  return {f:piv+sh+1.2*rs,us:want?Array.from(us):null,piv,sh,rs};}
function legC(o,h,l,c,r,qs,qe,hz,top){const TH=.2,TOL=.08,LAM=.3,W=qe-qs+1,N=c.length;
  const qA=prepC(o,h,l,c,r,qs,W,bufC(W)),Q=zzC(qA.H,qA.L,qA.C,W,TH),qC=Float64Array.from(qA.C),qR=Float64Array.from(qA.R),m=Q.t.length;
  const pr=x=>{const f=Math.floor(x),d=x-f;return Math.abs(d-.5)<1e-9?(f%2?f+1:f):Math.round(x);},LENS=[.75,.85,.93,1,1.08,1.17,1.3].map(f=>pr(W*f)) /* 파이썬 round(짝수 쪽)와 같게 */,Lmax=Math.max(...LENS),A=bufC(Lmax);
  const D=[],Bk=[];for(let a=0;a<m;a++){D.push(new Float64Array(Lmax));Bk.push(new Int32Array(Lmax));}
  const all=[];let cnt=0;const stp=Math.max(qs>60000?2:1,Math.floor(W/40)); // 15m처럼 길면 2봉 간격으로 훑고 좋은 곳 주변 다시 봄
  const ev=(s,L)=>{prepC(o,h,l,c,r,s,L,A);const x=matchC(Q,qC,qR,W,A,L,TOL,LAM,D,Bk,false);cnt++;return x?x.f:1e9;};
  LENS.forEach((L,li)=>{const sEnd=Math.min(qs-L-W,N-L-hz);
    for(let s=219;s<sEnd;s+=stp){const f=ev(s,L);if(f<1e9)all.push([f,s,L,sEnd]);if((cnt&32767)===0)postMessage({p:(li+s/qs)/LENS.length});}});
  if(stp>1){all.sort((a,b)=>a[0]-b[0]);const add=[];for(const [f,s,L,sEnd] of all.slice(0,4000))for(let dz=1-stp;dz<stp;dz++){const z=s+dz;if(dz&&z>=219&&z<sEnd){const g=ev(z,L);if(g<1e9)add.push([g,z,L]);}}all.push(...add);}
  all.sort((a,b)=>a[0]-b[0]);
  // C3 (사용자 12/26 "C3이 낫네"): C 상위 5000을 흐름 방향 어긋남(off)으로 다시 정렬 — research/v15_flowdir.py
  const dirs=(us,H,Lo,R,n)=>{const out=[];for(const typ of [1,-1]){const z=[];for(let a=0;a<us.length;a++)if(Q.k[a]===typ)z.push(us[a]);
      const ex=(i)=>{let v=typ===1?-Infinity:Infinity;for(let j=Math.max(0,i-2);j<Math.min(n,i+3);j++)v=typ===1?Math.max(v,R[j]):Math.min(v,R[j]);return v;};
      for(let j=1;j<z.length;j++){const p=z[j-1],q=z[j],dp=typ===1?H[q]-H[p]:Lo[q]-Lo[p],dr=ex(q)-ex(p);out.push([Math.abs(dp)<.04?0:Math.sign(dp),Math.abs(dr)<2.5?0:Math.sign(dr)]);}}return out;};
  const qd=dirs(Q.t,qA.H,qA.L,qA.R,W);
  const top5=all.slice(0,5000).map(([f,s0,L])=>{let off=0;if(qd.length){prepC(o,h,l,c,r,s0,L,A);const x=matchC(Q,qC,qR,W,A,L,TOL,LAM,D,Bk,true),cd=dirs(x.us,A.H,A.L,A.R,L);
      let sp=0,sr=0;for(let j=0;j<qd.length;j++){sp+=Math.abs(cd[j][0]-qd[j][0])/2;sr+=Math.abs(cd[j][1]-qd[j][1])/2;}off=(sp+sr)/qd.length;}
    return [f+.2*off,s0,L];});
  top5.sort((a,b)=>a[0]-b[0]);all.length=0;all.push(...top5);
  const picked=[];
  for(const [f,s0,L] of all){if(picked.every(p=>s0+L<=p.s||p.s+p.L<=s0)){prepC(o,h,l,c,r,s0,L,A);const x=matchC(Q,qC,qR,W,A,L,TOL,LAM,D,Bk,true);
      picked.push({s:s0,e:s0+L-1,L,d:f,piv:x.piv,sh:x.sh,rs:x.rs,us:x.us.map(u=>s0+u),kind:Q.k.slice(),rank:picked.length+1});}
    if(picked.length>=top)break;}
  return {picked,Q:{t:Q.t.map(u=>qs+u),k:Q.k},count:cnt};}
onmessage=e=>{
  const {c,h,l,v,o,qs,qe,hz,mat,top}=e.data,useRG=false, N=c.length, win=qe-qs+1;
  const ma=[20,100,200].map(n=>mat==='wma'?wma(c,n):vwma(c,v,n));
  const r=rsi(c,14);
  if(o){ // 모든 구간 = 방식 C(사용자 12/23 "c로 ㄱㄱ", B 코드는 아래 그대로 남김·git 7e9fb95): 꼭짓점 하나씩 맞추기 (research/leg.py·v13_leg.py와 동일)
    const R=legC(o,h,l,c,r,qs,qe,hz,top);
    postMessage({done:true,picked:R.picked,mode:'C',qpv:R.Q,ma:ma.map(a=>Array.from(a)),rsi:Array.from(r),count:R.count});return;}
  // 검색 방식 "그림 우선(v7)" (사용자 12/17 "무조건 그림"): 차트에 겹쳐 봤을 때 봉·RSI가 가장 잘 겹치는 순서
  // 후보 길이 0.8/1/1.25배 → 각 구간을 40칸으로 나눠 칸마다 최고가·최저가·마지막 종가·RSI 평균
  // 가격은 구간 최저~최고로 0~1(꼬리 포함), RSI는 실제 값/100. 최근 칸일수록 무겁게(0.7→1.3)
  const W=win, M=Math.max(5,Math.min(40,Math.floor(W*0.8))), LENS=[0.8,0.9,1,1.1,1.25].map(f=>Math.round(W*f)), stp=N>100000?2:1; // 짧은 구간은 칸 수를 줄임
  const wt=new Float64Array(M);for(let k=0;k<M;k++)wt[k]=0.7+0.6*k/(M-1);
  function seg(s,L,o){const b=k=>Math.floor(k*L/M);let mn=Infinity,mx=-Infinity;
    for(let k=0;k<M;k++){const a=b(k),z=Math.max(a+1,k<M-1?b(k+1):L);let hi=-Infinity,lo=Infinity,rs=0;
      for(let i=s+a;i<s+z;i++){if(h[i]>hi)hi=h[i];if(l[i]<lo)lo=l[i];rs+=r[i];}
      o[4*k]=hi;o[4*k+1]=lo;o[4*k+2]=c[s+z-1];o[4*k+3]=rs/Math.max(1,z-a);if(hi>mx)mx=hi;if(lo<mn)mn=lo;}
    o.rg=Math.log(mx/mn);const d=mx-mn+1e-9;for(let k=0;k<M;k++){o[4*k]=(o[4*k]-mn)/d;o[4*k+1]=(o[4*k+1]-mn)/d;o[4*k+2]=(o[4*k+2]-mn)/d;}return o;}
  const q=seg(qs,W,new Float64Array(4*M)), tmp=new Float64Array(4*M), RG=Math.log(1.5);
  const cs=[],cL=[],DP=[],DR=[];let cnt=0;
  LENS.forEach((L,li)=>{for(let e=219+L;e+hz<N;e+=stp){const s=e-L+1;if(!(e+hz<qs||s>qe+hz))continue;
    seg(s,L,tmp);if(useRG&&Math.abs(Math.log(tmp.rg/q.rg))>RG)continue; // (B부터 폭 필터 끔: research/v12_flow.py와 같게)
    let dp=0,dr=0;
    for(let k=0;k<M;k++){const a=tmp[4*k+2]-q[4*k+2],bh=tmp[4*k]-q[4*k],bl=tmp[4*k+1]-q[4*k+1],rr=(tmp[4*k+3]-q[4*k+3])/100;dp+=wt[k]*(a*a+0.5*(bh*bh+bl*bl));dr+=wt[k]*rr*rr;}
    cs.push(s);cL.push(L);DP.push(dp/M);DR.push(dr/M);cnt++;if((cnt&16383)===0)postMessage({p:(li+e/N)/LENS.length});}});
  const med=a=>{const b=Float64Array.from(a).sort();return b.length?b[b.length>>1]||1e-12:1;}, mp=med(DP), mr=med(DR);
  const sc=DP.map((dp,i)=>{const x=dp/mp,y=DR[i]/mr;return Math.max(x,y)+0.5*(x+y);});
  const ord=sc.map((_,i)=>i).sort((a,b)=>sc[a]-sc[b]);
  // 큰 흐름(B, 사용자 12/21 승인): 그림 상위 3000 안에서 큰 꼭짓점(정규화 고저 0.3 이상 되돌림) 순서·높이를 DTW로 비교
  // final = 그림순위/3000 + 2×흐름거리 (research/v12_flow.py와 동일)
  function piv(s,L,th){th=th||0.3;let lo=Infinity,hi=-Infinity;for(let i=s;i<s+L;i++){if(h[i]>hi)hi=h[i];if(l[i]<lo)lo=l[i];}
    const d0=hi-lo||1e-9,Hn=i=>(h[s+i]-lo)/d0,Ln=i=>(l[s+i]-lo)/d0,T=i=>L>1?i/(L-1):0;
    const out=[[0,(c[s]-lo)/d0]];let d=0,mx=Hn(0),imx=0,mn=Ln(0),imn=0;
    for(let i=1;i<L;i++){const Hi=Hn(i),Li=Ln(i);if(Hi>mx){mx=Hi;imx=i;}if(Li<mn){mn=Li;imn=i;}
      if(d>=0&&mx-Li>th&&imx<i){if(d===0&&imn<imx)out[0]=[T(imn),mn];out.push([T(imx),mx,s+imx]);d=-1;mn=Li;imn=i;}
      else if(d<=0&&Hi-mn>th&&imn<i){if(d===0&&imx<imn)out[0]=[T(imx),mx];out.push([T(imn),mn,s+imn]);d=1;mx=Hi;imx=i;}}
    out.push([1,(c[s+L-1]-lo)/d0]);return out;}
  function dtw(a,b){const n=a.length,m=b.length,D=[],Lg=[];for(let i=0;i<=n;i++){D.push(new Float64Array(m+1).fill(Infinity));Lg.push(new Float64Array(m+1));}D[0][0]=0;
    for(let i=1;i<=n;i++)for(let j=1;j<=m;j++){const cst=Math.abs(a[i-1][1]-b[j-1][1])+0.3*Math.abs(a[i-1][0]-b[j-1][0]);
      let pi=i-1,pj=j-1,v=D[i-1][j-1];if(D[i-1][j]<v){v=D[i-1][j];pi=i-1;pj=j;}if(D[i][j-1]<v){v=D[i][j-1];pi=i;pj=j-1;}
      D[i][j]=cst+v;Lg[i][j]=Lg[pi][pj]+1;}
    return D[n][m]/Lg[n][m]+0.15*Math.abs(n-m);}
  const Q=piv(qs,W),NP=Math.min(3000,ord.length),cand=[];
  for(let k=0;k<NP;k++){const i=ord[k],fl=dtw(piv(cs[i],cL[i]),Q);cand.push({i,k,fl,f:k/3000+2*fl});}
  cand.sort((a,b)=>a.f-b.f||a.k-b.k);
  const picked=[];
  for(const x of cand){const i=x.i,s0=cs[i];if(picked.every(p=>Math.abs(s0-p.s)>W*0.5))picked.push({s:s0,e:s0+cL[i]-1,L:cL[i],d:sc[i],prk:x.k+1,fl:x.fl,pv:piv(s0,cL[i]),ovP:Math.sqrt(DP[i]),ovR:Math.sqrt(DR[i])*100,rank:picked.length+1});if(picked.length>=top)break;}
  postMessage({done:true,picked,qpv:Q,ma:ma.map(a=>Array.from(a)),rsi:Array.from(r),count:cnt});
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
  try { R = await compute({c: H.c, h: H.h, l: H.l, v: H.v, o: H.o, qs, qe, hz, mat, top: 30}); }
  catch (e) { prog(null); msg('계산 오류: ' + e.message); return; }
  if (my !== runId) return;
  prog(null);
  // 후보 중 유사도 점수 높은 순으로 상위 TOP개
  const QC = ctxAt(H, R.ma, qe, win), QS = struct(H, R.rsi, qs, qe);
  // 순서 = 그림 겹침(v7) 순위 (사용자 지시 "무조건 그림"), 유사도 점수·고수 체크는 참고 표시만
  const QX = qfeats(H, R.rsi, qs, qe);
  const pool = rankV11(H, R, QX, win).slice(0, TOP * 12).map(p => ({...p, ...score(H, R.rsi, qs, qe, p.e, R.ma, QC, QS, p.L), ...outcome(H, p.e, hz, p.L || win, R.rsi)}));
  const res = pool.slice(0, TOP);
  last = {H, qs, qe, win, hz, tf, res, ma: R.ma, rsi: R.rsi, mat, QC, QS, QX, mode: R.mode, qpv: R.mode === 'C' ? R.qpv : null};
  last.dist = distOf(H, pool.slice(0, 10), hz);
  msg(R.mode === 'C' ? `${fdt(H.t[qs])} ~ ${fdt(H.t[qe])} (${win}봉) 기준 · 꼭짓점 하나씩 맞추기(주황 번호끼리 짝, RSI 흰 점선=기준)` : `${fdt(H.t[qs])} ~ ${fdt(H.t[qe])} (${win}봉) 기준 · 그림 상위 3000곳을 큰 흐름(주황=후보, 하늘 점선=기준)으로 정렬`);
  render(); select(0);
}
// 특징 자리 대입: 기준 구간 주요 특징 자리(f0~f1)를 후보에 그대로 옮겨 양끝 극값을 이은 선 (research/segox.py segpts)
function segpts(H, rsi, s, e, t, f0, f1) {
  const L = e - s, a = s + Math.round(f0 * L), b = s + Math.round(f1 * L), w = Math.max(2, Math.floor((b - a) / 3));
  const P = t === 'L' ? H.l : H.h, better = (x, y) => t === 'L' ? x < y : x > y;
  const pick = (arr, x0, x1) => { let k = Math.max(0, x0); for (let i = k; i <= Math.min(arr.length - 1, x1); i++) if (better(arr[i], arr[k])) k = i; return k; };
  const i0 = pick(P, a - 1, a + w - 1), i1 = pick(P, b - w + 1, b + 1), j0 = pick(rsi, a - 1, a + w - 1), j1 = pick(rsi, b - w + 1, b + 1);
  return {p: [i0, P[i0], i1, P[i1]], r: [j0, rsi[j0], j1, rsi[j1]]};
}
function substOf(H, rsi, QX, s, e) { // 겹치는 자리(시작·끝 비슷)는 위아래로 비켜 그림: off = -1/0/+1
  const out = QX.map((q, k) => { const S = segpts(H, rsi, s, e, q.t, q.f0, q.f1), [cp, cr] = segdir(H, rsi, s, e, q.t, q.f0, q.f1);
    return {k: k + 1, t: q.t, ...S, okP: cp === q.dp, okR: cr === q.dr, off: 0}; });
  out.forEach((o, k) => { const n = out.slice(0, k).filter(x => Math.abs(QX[x.k - 1].f0 - QX[k].f0) < 0.06 && Math.abs(QX[x.k - 1].f1 - QX[k].f1) < 0.06).length; if (n) o.off = n % 2 ? 1 : -1; o.off *= Math.ceil(n / 2) || 1; if (!n) o.off = 0; });
  return out;
}
// 순서: 워커가 정한 큰 흐름(B) 순서 그대로 (그림순위/3000 + 2×흐름거리). 자리별 O/X는 표시만
function rankV11(H, R, QX, win) {
  return R.picked.map(p => { const L = p.L || win, o = oxOf(H, R.rsi, QX, p.e - L + 1, p.e); return {...p, ox: o}; });
}
// 유사도 점수 (100점 만점) = 항목별 점수 × WT 가중치
//   가격 모양: 로그 종가 상관, RSI: 100 - 평균 차이(pt)×3, 변동폭: 고저 폭 비율, 최근 흐름: 마지막 20% 구간 가격·RSI 상관 + RSI 방향 일치
function score(H, rsi, qs, qe, e, ma, QC, QS, Lc) {
  const n = qe - qs + 1, L = Lc || n, s = e - L + 1, I = j => s + (n > 1 ? Math.round(j * (L - 1) / (n - 1)) : 0); // 길이가 다른 후보는 같은 길이로 맞춰 비교
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, rd = 0, qh = -Infinity, ql = Infinity, ch = -Infinity, cl = Infinity;
  for (let j = 0; j < n; j++) {
    const x = Math.log(H.c[qs + j]), y = Math.log(H.c[I(j)]);
    sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
    rd += Math.abs(rsi[qs + j] - rsi[I(j)]);
    qh = Math.max(qh, H.h[qs + j]); ql = Math.min(ql, H.l[qs + j]); ch = Math.max(ch, H.h[I(j)]); cl = Math.min(cl, H.l[I(j)]);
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
  // 맥락(큰 흐름 위치)과 봉·RSI 구조(고저 순서·다이버전스·50선·70/30·마지막 고저)
  const CC = ctxAt(H, ma, e, n), CS = struct(H, rsi, s, e, QS && QS.k), sc = ctxScore(QC, CC), {st, parts} = structScore(QS, CS);
  const comp = {cp: Math.max(0, cp) * 100, cr: Math.max(0, cr) * 100, dir: dir * 100, sp, sr, sg, sc, st};
  let score = 0; for (const k in WT) score += WT[k] * comp[k];
  return {sp, sr, sg, sm, sc, st, parts, comp, qd, cd, ctx: CC.label, stext: structText(CS), score};
}
function outcome(H, e, hz, win, rsi) {
  return {...outcome0(H, e, hz, win), ...plan(H, rsi, e, hz)};
}
function outcome0(H, e, hz, win) {
  const c0 = H.c[e]; let mx = -Infinity, mn = Infinity, im = 0, il = 0;
  for (let i = e + 1; i <= e + hz; i++) { if (H.h[i] > mx) { mx = H.h[i]; im = i; } if (H.l[i] < mn) { mn = H.l[i]; il = i; } }
  let wl = Infinity; for (let i = e - win + 1; i <= e; i++) wl = Math.min(wl, H.l[i]);
  return {up: (mx / c0 - 1) * 100, dn: (mn / c0 - 1) * 100, end: (H.c[e + hz] / c0 - 1) * 100, first: im < il ? '고점 먼저' : '저점 먼저', brk: mn < wl};
}
// ---------- 맥락 · 봉/RSI 구조 · 체크포인트 ----------
// 맥락: 큰 흐름에서 지금이 어디쯤인지 (긴 범위 안 위치, 200선 기울기·위아래)
function ctxAt(H, ma, i, win) {
  const L = Math.max(win * 4, 200), a = Math.max(0, i - L);
  let hi = -Infinity, lo = Infinity; for (let k = a; k <= i; k++) { if (H.h[k] > hi) hi = H.h[k]; if (H.l[k] < lo) lo = H.l[k]; }
  const c = H.c[i], m2 = ma[2][i], m2p = ma[2][Math.max(0, i - win)];
  const pos = hi > lo ? (c - lo) / (hi - lo) : 0.5;
  const slope = m2 && m2p ? (m2 / m2p - 1) * 100 : 0, vs = m2 ? (c / m2 - 1) * 100 : 0;
  let label;
  if (slope > 0 && vs > 0) label = pos > 0.8 ? '상승 추세·고점권' : '상승 추세·눌림';
  else if (slope <= 0 && vs <= 0) label = pos < 0.25 ? '하락 추세·바닥권' : '하락 추세·반등/박스';
  else label = vs > 0 ? '하락 둔화·200선 회복' : '상승 둔화·200선 이탈';
  return {pos, slope, vs, label};
}
function ctxScore(q, c) {
  const t = (x, k) => Math.tanh(x / k);
  const d = 0.45 * Math.abs(q.pos - c.pos) + 0.35 * Math.abs(t(q.slope, 3) - t(c.slope, 3)) / 2 + 0.2 * Math.abs(t(q.vs, 8) - t(c.vs, 8)) / 2;
  return Math.max(0, 100 * (1 - d * 1.6)) * (q.label === c.label ? 1 : 0.8);
}
// 고점·저점 찾기: 양옆 k봉보다 높은(낮은) 점, 같은 종류가 이어지면 더 극단인 것만
function pivots(hiF, loF, s, e, k) {
  const P = [];
  for (let i = s + 1; i < e; i++) {
    const l = Math.min(k, i - s), r = Math.min(k, e - i); let isH = true, isL = true;
    for (let j = 1; j <= Math.max(l, r) && (isH || isL); j++) {
      if (j <= l) { if (hiF(i - j) > hiF(i)) isH = false; if (loF(i - j) < loF(i)) isL = false; }
      if (j <= r) { if (hiF(i + j) >= hiF(i)) isH = false; if (loF(i + j) <= loF(i)) isL = false; }
    }
    const add = (t, v) => { const p = P[P.length - 1]; if (p && p.t === t) { if (t === 'H' ? v > p.v : v < p.v) P[P.length - 1] = {i, t, v}; } else P.push({i, t, v}); };
    if (isH) add('H', hiF(i)); if (isL) add('L', loF(i));
  }
  return P;
}
// 고점·저점마다 직전 같은 종류와 비교: HH(고점↑) LH(고점↓) HL(저점↑) LL(저점↓)
function pivSeq(P) {
  const out = [], lastOf = {};
  P.forEach(p => { const q = lastOf[p.t]; if (q) out.push(p.t === 'H' ? (p.v > q.v ? 'HH' : 'LH') : (p.v > q.v ? 'HL' : 'LL')); lastOf[p.t] = p; });
  return out;
}
const lastDir = (seq, t) => { for (let i = seq.length - 1; i >= 0; i--) if (seq[i][1] === t) return seq[i][0] === 'H' ? 1 : -1; return 0; };
// 봉·RSI 구조 요약 (RSI 분석 7가지: 레짐 범위, 50선 지지·저항, 다이버전스 4종, RSI 추세선, 실패 스윙, 상위 타임프레임, 70/30 체류)
function rsiN(c, n) { const o = new Float64Array(c.length).fill(NaN); if (c.length <= n) return o; let g = 0, l = 0; for (let i = 1; i <= n; i++) { const d = c[i] - c[i - 1]; d > 0 ? g += d : l -= d; } g /= n; l /= n; o[n] = l === 0 ? 100 : 100 - 100 / (1 + g / l); for (let i = n + 1; i < c.length; i++) { const d = c[i] - c[i - 1]; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } return o; }
const HTF = 4; // 상위 타임프레임 = 4배 (15분→1시간, 1시간→4시간, 4시간→16시간), RSI 14×4로 근사
const rsiHi = H => H.rh || (H.rh = rsiN(H.c, 14 * HTF));
function struct(H, rsi, s, e, kq) {
  const n = e - s + 1, k = kq || Math.max(2, Math.round(n / 15));
  const PP = pivots(i => H.h[i], i => H.l[i], s, e, k), RP = pivots(i => rsi[i], i => rsi[i], s, e, k);
  const ps = pivSeq(PP), rs = pivSeq(RP);
  const pH = lastDir(ps, 'H'), pL = lastDir(ps, 'L'), rH = lastDir(rs, 'H'), rL = lastDir(rs, 'L');
  let above = 0, cross = 0, mn = 100, mx = 0, l30 = -1, l70 = -1, d30 = 0, d70 = 0;
  for (let i = s; i <= e; i++) { const v = rsi[i]; if (v >= 50) above++; if (i > s && (rsi[i - 1] - 50) * (v - 50) < 0) cross++; mn = Math.min(mn, v); mx = Math.max(mx, v); if (v <= 30) { l30 = i; d30++; } if (v >= 70) { l70 = i; d70++; } }
  const z = rsi[e] >= 70 ? 3 : rsi[e] >= 50 ? 2 : rsi[e] > 30 ? 1 : 0;
  const lp = PP[PP.length - 1], lr = RP[RP.length - 1];
  // 1) 레짐: RSI가 노는 범위 (상승장 40~80, 하락장 20~60)
  const reg = mn >= 38 && mx >= 62 ? 'bull' : mx <= 62 && mn <= 38 ? 'bear' : mn >= 38 && mx < 62 ? 'mid' : 'wide';
  // 2) 50선: 마지막 50선 사건 (위로 돌파·아래로 이탈·지지 반등·저항 막힘)
  let ev50 = '', ev50i = s;
  for (let i = s + 1; i <= e; i++) if ((rsi[i - 1] - 50) * (rsi[i] - 50) < 0) { ev50 = rsi[i] > 50 ? 'up' : 'dn'; ev50i = i; }
  for (let j = 0; j < RP.length - 1; j++) { const p = RP[j], q = RP[j + 1]; if (p.i < ev50i) continue;
    if (p.t === 'L' && p.v >= 44 && p.v <= 56 && q.v > p.v + 5 && rsi[Math.max(s, p.i - k)] > p.v) { ev50 = 'sup'; ev50i = p.i; }
    if (p.t === 'H' && p.v >= 44 && p.v <= 56 && q.v < p.v - 5 && rsi[Math.max(s, p.i - k)] < p.v) { ev50 = 'res'; ev50i = p.i; } }
  // 3) 다이버전스 4종: 일반(반전) / 히든(추세 지속)
  const div = pL < 0 && rL > 0 ? 'rb' : pH > 0 && rH < 0 ? 'rr' : pL > 0 && rL < 0 ? 'hb' : pH < 0 && rH > 0 ? 'hr' : '';
  // 4) RSI 추세선: 마지막 두 고점(내려오는 선)·두 저점(올라가는 선)을 이어 지금 깨졌나
  const tl = t => { const P = RP.filter(p => p.t === t); if (P.length < 2) return 0; const a = P[P.length - 2], b = P[P.length - 1];
    if (t === 'H' ? b.v >= a.v : b.v <= a.v) return 0; const y = b.v + (b.v - a.v) / (b.i - a.i) * (e - b.i); return (t === 'H' ? rsi[e] > y : rsi[e] < y) ? 2 : 1; };
  const tlH = tl('H'), tlL = tl('L');
  // 5) 실패 스윙: 30 아래 → 반등 고점 X → 30 위에서 높은 저점 → X 돌파 (70은 반대)
  const fsw = () => { for (let j = RP.length - 1; j >= 2; j--) { const A = RP[j - 2], X = RP[j - 1], B = RP[j];
      if (A.t === 'L' && A.v <= 30 && X.t === 'H' && B.t === 'L' && B.v > A.v && B.v > 30) { for (let i = B.i + 1; i <= e; i++) if (rsi[i] > X.v) return 'bull'; return 'bull?'; }
      if (A.t === 'H' && A.v >= 70 && X.t === 'L' && B.t === 'H' && B.v < A.v && B.v < 70) { for (let i = B.i + 1; i <= e; i++) if (rsi[i] < X.v) return 'bear'; return 'bear?'; } }
    return ''; };
  const fs = fsw();
  // 6) 상위 타임프레임 RSI: 구역과 기울기
  // 8) 시작점: 구간을 연 RSI 극점의 종류·깊이
  let si = s; for (let i = s; i < s + Math.max(3, Math.round(n * 0.15)) && i <= e; i++) if (Math.abs(rsi[i] - 50) > Math.abs(rsi[si] - 50)) si = i;
  const r0 = rsi[si];
  const RH = rsiHi(H), hr = RH[e], hs = RH[e] - RH[Math.max(0, e - 3 * HTF)];
  return {n, k, ps, rs, pH, pL, rH, rL, bull: div === 'rb', bear: div === 'rr', div,
    above: above / n, cross, side: rsi[e] >= 50, z, t30: mn <= 30, t70: mx >= 70, mn, mx, reg, ev50, ev50d: (e - ev50i) / n,
    s30: l30 < 0 ? 1 : (e - l30) / n, s70: l70 < 0 ? 1 : (e - l70) / n, d30: d30 / n, d70: d70 / n, tlH, tlL, fs, hr, hs, r0,
    lpt: lp ? lp.t : '', lpd: lp ? (e - lp.i) / n : 1, lrt: lr ? lr.t : '', lrd: lr ? (e - lr.i) / n : 1};
}
const ZN = ['30 아래', '30~50', '50~70', '70 위'];
const DIVN = {rb: '상승 다이버전스', rr: '하락 다이버전스', hb: '히든 상승 다이버전스', hr: '히든 하락 다이버전스'};
const REGN = {bull: '상승 레짐(40~80)', bear: '하락 레짐(20~60)', mid: '중립 박스(40~60)', wide: '넓게 흔들림'};
const EVN = {up: '50 위로 돌파', dn: '50 아래로 이탈', sup: '50 지지 반등', res: '50 저항 막힘'};
const FSN = {bull: '바닥 실패 스윙 완성', 'bull?': '바닥 실패 스윙 진행', bear: '천장 실패 스윙 완성', 'bear?': '천장 실패 스윙 진행'};
function structText(S) {
  const d = (h, l) => [h > 0 ? '고점↑' : h < 0 ? '고점↓' : '', l > 0 ? '저점↑' : l < 0 ? '저점↓' : ''].filter(Boolean).join(' ') || '뚜렷한 고저 없음';
  const tz = [S.t30 ? '30 터치' : '', S.t70 ? '70 터치' : ''].filter(Boolean).join('·');
  const tl = [S.tlH === 2 ? 'RSI 하락 추세선 돌파' : '', S.tlL === 2 ? 'RSI 상승 추세선 이탈' : ''].filter(Boolean).join('·');
  const x = [S.div ? DIVN[S.div] : '', REGN[S.reg], S.ev50 ? EVN[S.ev50] : '', tl, S.fs ? FSN[S.fs] : '',
    S.hr == null || isNaN(S.hr) ? '' : `상위TF RSI ${S.hr.toFixed(0)}${S.hs > 1 ? '↑' : S.hs < -1 ? '↓' : '→'}`].filter(Boolean).join(' · ');
  return `가격 ${d(S.pH, S.pL)} / RSI ${d(S.rH, S.rL)} · RSI 지금 ${ZN[S.z]}, 50 위 ${Math.round(S.above * 100)}%${tz ? ' · ' + tz : ''}${x ? ' · ' + x : ''}`;
}
// 구조 점수: 항목별 0~100점, 가중치(SW)는 과거 데이터 검증으로 정함
function structScore(q, c) {
  const seq = (a, b) => { const m = Math.min(4, Math.max(a.length, b.length)); if (!m) return 60; let s = 0; for (let j = 1; j <= m; j++) if (a[a.length - j] && a[a.length - j] === b[b.length - j]) s += 1 / j; let w = 0; for (let j = 1; j <= m; j++) w += 1 / j; return s / w * 100; }; // 끝쪽일수록 비중 큼
  const eq = (a, b) => a === b ? 1 : 0, cl = x => Math.max(0, Math.min(1, x));
  const ord = (seq(q.ps, c.ps) * 0.5 + (eq(q.pH, c.pH) + eq(q.pL, c.pL)) * 25);                       // 가격 고저 순서
  const rord = (seq(q.rs, c.rs) * 0.5 + (eq(q.rH, c.rH) + eq(q.rL, c.rL)) * 25);                      // RSI 고저 순서
  const har = (eq(Math.sign(q.pH) === Math.sign(q.rH), Math.sign(c.pH) === Math.sign(c.rH)) + eq(Math.sign(q.pL) === Math.sign(q.rL), Math.sign(c.pL) === Math.sign(c.rL))) / 2;
  const dv = q.div === c.div ? 1 : !q.div || !c.div ? 0.3 : q.div[1] === c.div[1] ? 0.4 : 0; // 같은 종류 / 한쪽만 / 같은 방향 다른 종류
  const sync = (dv * 0.6 + har * 0.4) * 100;                                                           // 3) 다이버전스
  const l50 = ((1 - Math.abs(q.above - c.above)) * 0.3 + eq(q.side, c.side) * 0.3 + (1 - Math.abs(q.cross - c.cross) / Math.max(q.cross, c.cross, 1)) * 0.1
    + (q.ev50 === c.ev50 ? 1 - cl(Math.abs(q.ev50d - c.ev50d) * 2) * 0.5 : (q.ev50 && c.ev50 && (q.ev50 === 'up' || q.ev50 === 'sup') === (c.ev50 === 'up' || c.ev50 === 'sup')) ? 0.4 : 0) * 0.3) * 100; // 2) 50선
  const zz = q.z === c.z ? 1 : Math.abs(q.z - c.z) === 1 ? 0.4 : 0;
  const x7030 = (eq(q.t30, c.t30) * 0.2 + eq(q.t70, c.t70) * 0.2 + zz * 0.35 + (1 - Math.min(1, Math.abs(q.s30 - c.s30) + Math.abs(q.s70 - c.s70))) * 0.25) * 100; // 70/30 위치
  const endp = (eq(q.lpt, c.lpt) * 0.35 + eq(q.lrt, c.lrt) * 0.35 + (1 - Math.min(1, Math.abs(q.lpd - c.lpd) * 3)) * 0.15 + (1 - Math.min(1, Math.abs(q.lrd - c.lrd) * 3)) * 0.15) * 100; // 마지막 고저
  const reg = (eq(q.reg, c.reg) * 0.5 + (1 - cl((Math.abs(q.mn - c.mn) + Math.abs(q.mx - c.mx)) / 40)) * 0.5) * 100; // 1) 레짐 범위
  const tl = ((q.tlH === c.tlH ? 1 : q.tlH && c.tlH ? 0.3 : 0.5) * 0.5 + (q.tlL === c.tlL ? 1 : q.tlL && c.tlL ? 0.3 : 0.5) * 0.5) * 100; // 4) RSI 추세선
  const fs = (q.fs === c.fs ? 1 : q.fs && c.fs && q.fs[1] === c.fs[1] ? 0.6 : !q.fs || !c.fs ? 0.3 : 0) * 100; // 5) 실패 스윙
  const mtf = isNaN(q.hr) || isNaN(c.hr) ? 50 : ((1 - cl(Math.abs(q.hr - c.hr) / 20)) * 0.5 + eq(q.hs > 1 ? 1 : q.hs < -1 ? -1 : 0, c.hs > 1 ? 1 : c.hs < -1 ? -1 : 0) * 0.3 + eq(q.hr >= 50, c.hr >= 50) * 0.2) * 100; // 6) 상위 타임프레임
  const dwell = (1 - cl((Math.abs(q.d70 - c.d70) + Math.abs(q.d30 - c.d30)) * 3)) * 100;              // 7) 과매수·과매도 체류
  const z0 = v => v >= 70 ? 2 : v >= 50 ? 1 : v > 30 ? -1 : -2;
  const start = (eq(z0(q.r0), z0(c.r0)) * 0.5 + (1 - cl(Math.abs(q.r0 - c.r0) / 20)) * 0.5) * 100; // 8) 시작 극점 종류·깊이
  const parts = {ord, rord, sync, l50, x7030, endp, reg, tl, fs, mtf, dwell, start};
  let st = 0, ws = 0; for (const key in SW) { st += SW[key] * parts[key]; ws += SW[key]; }
  return {st: ws ? st / ws : 0, parts};
}
// 체크포인트·무효화: 그 과거 구간이 실제로 간 길로 "다음에 어디서 어떻게 반응해야 하는지"
function plan(H, rsi, e, hz) {
  const c0 = H.c[e], k = Math.max(2, Math.round(hz / 10));
  const FP = pivots(i => H.h[i], i => H.l[i], e, e + hz, k);
  const f = FP[0];
  const cp = f ? {j: f.i - e, t: f.t, ret: (f.v / c0 - 1) * 100, r: rsi[f.i]} : null;
  let mx = -Infinity, imx = e, mn = Infinity, imn = e;
  for (let i = e + 1; i <= e + hz; i++) { if (H.h[i] > mx) { mx = H.h[i]; imx = i; } if (H.l[i] < mn) { mn = H.l[i]; imn = i; } }
  const end = (H.c[e + hz] / c0 - 1) * 100, up = end >= 0;
  let adv = up ? Infinity : -Infinity; // 유리한 끝점 가기 전 가장 불리했던 곳
  for (let i = e + 1; i <= (up ? imx : imn); i++) adv = up ? Math.min(adv, H.l[i]) : Math.max(adv, H.h[i]);
  const mae = isFinite(adv) ? (adv / c0 - 1) * 100 : 0;
  const tgt = up ? (mx / c0 - 1) * 100 : (mn / c0 - 1) * 100;
  const inv = up ? Math.min(mae, 0) * 1.25 - 0.3 : Math.max(mae, 0) * 1.25 + 0.3;
  return {scen: up ? '상승' : '하락', cp, tgt, inv, tj: (up ? imx : imn) - e};
}

// ---------- 역흐름 감지기 · 자리별 O/X (v11, 사용자 12/17 "지금 버전으로 업그레이드") ----------
// 참고 구현: fractal/research/marks_lib.py(detect), segox.py, v11_seg_ox.py
const medN = a => { const b = Array.from(a).sort((x, y) => x - y), n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2) : 0; };
function zzP(hi, lo, T) {
  const piv = []; let dr = 0, mx = hi[0], imx = 0, mn = lo[0], imn = 0;
  for (let i = 1; i < hi.length; i++) {
    if (dr === 0) {
      if (hi[i] > mx) { mx = hi[i]; imx = i; } if (lo[i] < mn) { mn = lo[i]; imn = i; }
      if (mx - lo[i] > T && imx < i) { piv.push([imx, 'H']); dr = -1; mn = lo[i]; imn = i; }
      else if (hi[i] - mn > T && imn < i) { piv.push([imn, 'L']); dr = 1; mx = hi[i]; imx = i; }
    } else if (dr === 1) { if (hi[i] > mx) { mx = hi[i]; imx = i; } else if (mx - lo[i] > T) { piv.push([imx, 'H']); dr = -1; mn = lo[i]; imn = i; } }
    else { if (lo[i] < mn) { mn = lo[i]; imn = i; } else if (hi[i] - mn > T) { piv.push([imn, 'L']); dr = 1; mx = hi[i]; imx = i; } }
  }
  if (piv.length) { const lp = piv[piv.length - 1][0]; if (dr === 1 && imx > lp) piv.push([imx, 'H']); else if (dr === -1 && imn > lp) piv.push([imn, 'L']); }
  return piv;
}
const XNAME = {'L,-1,1': '강세 다이버전스', 'L,0,1': '쌍바닥·RSI↑', 'L,0,-1': '쌍바닥·RSI↓', 'H,0,1': '쌍봉·RSI↑', 'L,1,-1': '저점↑·RSI↓',
  'H,1,-1': '약세 다이버전스', 'H,0,-1': '쌍봉·RSI↓', 'H,-1,1': '고점↓·RSI↑'};
// h,l,c,r: 구간 배열. 반환 점 = [봉, RSI봉, 가격, RSI] (구간 안 위치)
function detect(h, l, c, r, span) {
  const n = c.length, tr = [];
  for (let i = 1; i < n; i++) tr.push(Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])));
  const mtr = medN(tr), PT = 0.4 * mtr, RT = 2.5, SPAN = span;
  const PP = zzP(h, l, 2 * mtr), RP = zzP(r, r, 4.0), allp = PP.slice();
  for (const [j, u] of RP) {
    if (PP.some(([i, t]) => t === u && Math.abs(i - j) <= 3)) continue;
    let i = Math.max(0, j - 2); for (let k = i; k < Math.min(n, j + 3); k++) if (u === 'H' ? h[k] > h[i] : l[k] < l[i]) i = k;
    let ok = true; for (let k = Math.max(0, i - 3); k < Math.min(n, i + 4); k++) if (u === 'H' ? h[k] > h[i] : l[k] < l[i]) ok = false;
    if (i > 0 && i < n - 1 && ok) allp.push([i, u]);
  }
  allp.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  const seq = {H: [], L: []};
  for (const [i, t] of allp) {
    let j = Math.max(0, i - 2); for (let k = j; k < Math.min(n, i + 3); k++) if (t === 'H' ? r[k] > r[j] : r[k] < r[j]) j = k;
    seq[t].push([i, j, t === 'H' ? h[i] : l[i], r[j]]);
  }
  const sg = (x, tol) => Math.abs(x) <= tol ? 0 : x > 0 ? 1 : -1;
  const valid = (t, q, k, m) => { const [i0, , p0] = q[k], [i1, , p1] = q[m];
    for (let x = i0 + 1; x < i1; x++) { const y = p0 + (p1 - p0) * (x - i0) / (i1 - i0); if (t === 'H' ? h[x] > y + PT : l[x] < y - PT) return false; } return true; };
  const lines = [], feats = [];
  for (const t of ['H', 'L']) {
    const q = seq[t];
    for (let k = 0; k < q.length - 1; k++) if (q[k + 1][0] - q[k][0] <= SPAN && valid(t, q, k, k + 1)) lines.push([t, q[k], q[k + 1]]);
    for (let k = 1; k < q.length; k++) {
      let best = null;
      for (let m = Math.max(0, k - 4); m < k; m++) {
        if (q[k][0] - q[m][0] > SPAN || !valid(t, q, m, k)) continue;
        const dP = q[k][2] - q[m][2], dR = q[k][3] - q[m][3], dp = sg(dP, PT); let dr = sg(dR, RT); const g = Math.abs(dR);
        let ext = (t === 'L' && Math.min(q[k][3], q[m][3]) <= 30) || (t === 'H' && Math.max(q[k][3], q[m][3]) >= 70);
        if (dp !== 0 && dr === 0 && g >= 1.5 && Math.sign(dR) === -dp) { dr = -dp; ext = true; } // 가격 갱신 + RSI 조금이라도 반대 = 일반 다이버전스
        const nm = XNAME[[t, dp, dr].join()];
        if (nm && (g >= 3.5 || ext)) { const sc = (Math.abs(dP) / mtr + 0.5) * g; if (!best || sc > best[0]) best = [sc, q[m], q[k], nm]; }
      }
      if (!best) continue;
      let f = [t, best[1], best[2], best[3]];
      const pr = feats.filter(x => x[0] === t), p = pr[pr.length - 1];
      if (p && p[3] === f[3] && f[1][0] <= p[2][0]) { // 같은 종류가 이어지면 하나로 합침 (합쳐도 같은 종류일 때만)
        const a_ = p[1], b_ = f[2], key = [t, sg(b_[2] - a_[2], PT), sg(b_[3] - a_[3], RT)].join(), own = [t, sg(f[2][2] - f[1][2], PT), sg(f[2][3] - f[1][3], RT)].join();
        if (XNAME[key] && key === own && valid(t, q, q.indexOf(a_), q.indexOf(b_)) && b_[0] - a_[0] <= SPAN) { feats.splice(feats.indexOf(p), 1); f = [t, a_, b_, XNAME[key]]; }
      }
      feats.push(f);
    }
  }
  const major = (a_, b_, nm) => { const dpv = Math.abs(b_[2] - a_[2]), drv = Math.abs(b_[3] - a_[3]), sp = b_[0] - a_[0];
    if (nm.includes('다이버전스')) return dpv >= 0.4 * mtr; if (nm.includes('쌍')) return drv >= 20; return dpv >= mtr && sp >= 16; };
  return {lines, feats: feats.map(([t, a_, b_, nm]) => [t, a_, b_, nm, major(a_, b_, nm)]), mtr};
}
const xSpan = n => Math.max(32, Math.floor(0.45 * n));
function marksAt(H, rsi, s, e) { // 구간 s..e의 흐름선·역흐름 (절대 봉 위치로)
  const D = detect(H.h.subarray(s, e + 1), H.l.subarray(s, e + 1), H.c.subarray(s, e + 1), rsi.slice(s, e + 1), xSpan(e - s + 1));
  const A = p => [p[0] + s, p[1] + s, p[2], p[3]];
  return {lines: D.lines.map(([t, a, b]) => [t, A(a), A(b)]), feats: D.feats.map(([t, a, b, nm, mj]) => [t, A(a), A(b), nm, mj])};
}
function qfeats(H, rsi, s, e) { // 기준 구간의 주요 역흐름: 종류, 상대 위치, 가격·RSI 방향
  const L = e - s, M = marksAt(H, rsi, s, e);
  return M.feats.filter(f => f[4]).map(([t, a, b, nm]) => ({t, nm, f0: (a[0] - s) / L, f1: (b[0] - s) / L, dp: Math.sign(b[2] - a[2]), dr: Math.sign(b[3] - a[3])})).sort((x, y) => x.f0 - y.f0);
}
function segdir(H, rsi, s, e, t, f0, f1) { // 같은 자리 앞 1/3과 뒤 1/3의 극값으로 가격·RSI 방향
  const L = e - s, a = s + Math.round(f0 * L), b = s + Math.round(f1 * L), w = Math.max(2, Math.floor((b - a) / 3));
  const d = []; for (let i = s + 1; i <= e; i++) d.push(H.h[i] - H.l[i]); const tr = medN(d);
  const ex = (arr, x0, x1) => { let v = t === 'L' ? Infinity : -Infinity; for (let i = Math.max(0, x0); i <= Math.min(arr.length - 1, x1); i++) v = t === 'L' ? Math.min(v, arr[i]) : Math.max(v, arr[i]); return v; };
  const P = t === 'L' ? H.l : H.h, p0 = ex(P, a - 1, a + w - 1), p1 = ex(P, b - w + 1, b + 1), r0 = ex(rsi, a - 1, a + w - 1), r1 = ex(rsi, b - w + 1, b + 1);
  return [Math.abs(p1 - p0) <= 0.4 * tr ? 0 : Math.sign(p1 - p0), Math.abs(r1 - r0) <= 2.5 ? 0 : Math.sign(r1 - r0)];
}
function oxOf(H, rsi, QX, s, e) { // 자리별 O/X: 가격 맞으면 1, RSI 맞으면 0.6
  if (!QX.length) return {ox: 1, p: 0, r: 0, n: 0, list: []};
  let p = 0, r = 0; const list = [];
  for (const q of QX) { const [cp, cr] = segdir(H, rsi, s, e, q.t, q.f0, q.f1); const P = cp === q.dp, R = cr === q.dr; p += P; r += R; list.push([q.nm, P, R]); }
  return {ox: (p + 0.6 * r) / (1.6 * QX.length), p, r, n: QX.length, list};
}

// 여러 유사 구간의 결과 분포 (점수 가중)
function distOf(H, list, hz) {
  const n = list.length; if (!n) return null;
  const W = list.reduce((a, r) => a + r.score, 0) || 1;
  const ends = list.map(r => r.end).sort((a, b) => a - b), qt = (a, p) => a[Math.min(a.length - 1, Math.max(0, Math.round((a.length - 1) * p)))];
  const band = [];
  for (let j = 0; j <= hz; j++) { const v = list.map(r => H.c[r.e + j] / H.c[r.e] - 1).sort((a, b) => a - b); band.push([qt(v, 0.25), qt(v, 0.5), qt(v, 0.75)]); }
  const upN = list.filter(r => r.end > 0).length, wUp = list.filter(r => r.end > 0).reduce((a, r) => a + r.score, 0) / W * 100;
  const maj = wUp >= 50 ? '상승' : '하락', side = list.filter(r => r.scen === maj);
  const med = a => { const b = a.slice().sort((x, y) => x - y); return b.length ? qt(b, 0.5) : 0; };
  return {n, upN, wUp, med: qt(ends, 0.5), q25: qt(ends, 0.25), q75: qt(ends, 0.75),
    avgUp: list.reduce((a, r) => a + r.up, 0) / n, avgDn: list.reduce((a, r) => a + r.dn, 0) / n,
    hiFirst: list.filter(r => r.first === '고점 먼저').length, brk: list.filter(r => r.brk).length, band, maj,
    tgt: med(side.map(r => r.tgt)), inv: med(side.map(r => r.inv)), sameCtx: list.filter(r => r.ctx === (last && last.QC && last.QC.label)), side: side.length};
}
const basePrice = () => { const b = api.getBars(), L = b[b.length - 1], {H, qe, tf} = last; return L && H.t[qe] >= L.time - api.TF_MS[tf] ? L.close : H.c[qe]; };
const px = (p0, r) => api.fmt(p0 * (1 + r / 100));
// 점수 항목 = 프랙탈·RSI 고수가 "이건 그때 그 그림이다"라고 판단할 때 보는 것들
const TOPJ = [
  ['sm', '끝 흐름', '고수는 구간의 마지막 움직임(가격·RSI가 막 오르는 중인지 꺾이는 중인지)이 같아야 같은 그림으로 봄'],
  ['st', '구조', '고점·저점 순서, 다이버전스, 50선, 70/30 등 아래 고수 체크 항목의 종합'],
  ['sp', '전체 모양', '구간 전체 가격 흐름의 모양이 닮았는지'],
  ['sc', '큰 그림', '상위 흐름에서의 위치(200선 위/아래·기울기, 큰 범위의 바닥권/고점권)가 같은지. 같은 모양도 자리가 다르면 다른 심리'],
  ['sr', 'RSI 위치', 'RSI 값 자체가 비슷한 높이에서 움직였는지'],
  ['sg', '변동폭', '흔들림의 크기가 비슷한지. 검증에서 목표·손절 폭을 맞히는 데 가장 도움 된 항목']];
const JUDGE = [
  ['reg', '레짐', 'RSI가 노는 범위. 상승장은 40~80, 하락장은 20~60에서 놂. 범위가 곧 시장 심리'],
  ['l50', '50선', 'RSI 50선을 지지로 쓰는지 저항으로 막히는지, 돌파·이탈했는지. 매수·매도 우위 전환 신호'],
  ['sync', '다이버전스', '가격과 RSI가 같은 방향인지 엇갈리는지. 일반 다이버전스=힘 빠짐(반전), 히든 다이버전스=추세 지속'],
  ['tl', 'RSI 추세선', 'RSI 고점끼리·저점끼리 이은 선이 깨졌는지. 가격보다 먼저 깨지는 선행 신호'],
  ['fs', '실패 스윙', 'RSI가 30 아래 갔다가 반등 후 다시 내려와도 저점을 안 깨고 직전 반등 고점을 넘는 바닥 확인(70은 반대)'],
  ['mtf', '상위TF', '한 단계 위 타임프레임 RSI의 높이와 방향. 위에서 방향, 아래에서 타이밍'],
  ['dwell', '과열 체류', 'RSI가 70 위/30 아래에 얼마나 오래 머물렀나. 오래 머무는 건 힘이 세다는 뜻'],
  ['x7030', '70/30 위치', '지금 RSI 구역과 70/30을 언제 찍고 나왔는지'],
  ['ord', '가격 고저순서', '가격 고점·저점이 높아지는지 낮아지는지 순서'],
  ['rord', 'RSI 고저순서', 'RSI 고점·저점 순서'],
  ['start', '시작 극점', '구간을 연 RSI 극점(과매도 바닥·과매수 천장 등)의 종류와 깊이가 같은지. 같은 심리에서 출발했나'],
  ['endp', '마지막 고저', '마지막으로 찍은 게 고점인지 저점인지, 얼마나 전인지']];
function render() {
  const {res, hz, tf, QC, QS, dist: D} = last, n = res.length;
  if (!n) { $('fxSum').innerHTML = ''; msg('비슷한 구간을 찾지 못했어요.'); return; }
  const hrs = hz * api.TF_MS[tf] / 36e5, hl = hrs >= 48 ? (hrs / 24).toFixed(1) + '일' : hrs.toFixed(hrs < 10 ? 1 : 0) + '시간';
  const p0 = basePrice(), cls = v => v >= 0 ? 'up' : 'dn';
  const sc = D && D.sameCtx.length ? `같은 맥락(${esc(QC.label)})만 보면 ${D.sameCtx.length}개 중 상승 마감 ${D.sameCtx.filter(r => r.end > 0).length}개` : '같은 맥락인 과거 구간 없음';
  $('fxSum').innerHTML = `<div class="sum">
    <b>지금 구간</b> · ${esc(QC.label)} (200선 대비 ${pct(QC.vs)}, 큰 범위 안 위치 ${Math.round(QC.pos * 100)}%)<br>
    <span style="color:#b39dff">주요 역흐름: ${last.QX && last.QX.length ? last.QX.map(q => esc(q.nm)).join(' → ') : '없음 (그림 순서 그대로)'}</span>
    ${D ? `<hr style="border:0;border-top:1px solid var(--line);margin:6px 0">
    <b>${last.distNew ? '지금 방식 재검색 ' : ''}상위 ${D.n}개 분포 · 이후 ${hz}봉 (${hl})</b><br>
    상승 마감 <b class="up">${D.upN}</b> / 하락 마감 <b class="dn">${D.n - D.upN}</b> · 점수 가중 상승 확률 <b class="${cls(D.wUp - 50)}">${D.wUp.toFixed(0)}%</b><br>
    마감 중앙값 <b class="${cls(D.med)}">${pct(D.med)}</b> (가운데 절반 ${pct(D.q25)} ~ ${pct(D.q75)}) · 평균 최대 <span class="up">${pct(D.avgUp)}</span> / <span class="dn">${pct(D.avgDn)}</span><br>
    고점 먼저 ${D.hiFirst}/${D.n} · 구간 저점 이탈 ${D.brk}/${D.n} · ${sc}<br>
    <b>우세 시나리오: <span class="${D.maj === '상승' ? 'up' : 'dn'}">${D.maj}</span></b> (${D.side}/${D.n}) · 목표 ${px(p0, D.tgt)} (${pct(D.tgt)}) · <span class="dn">무효화 ${px(p0, D.inv)} (${pct(D.inv)})</span>` : ''}</div>`;
  const P = r => r.parts ? JUDGE.map(([k, nm, why]) => `<span title="${esc(why)}">${nm} <b>${(r.parts[k] || 0).toFixed(0)}</b></span>`).join(' · ') : '';
  const cpT = r => r.cp ? `첫 반응 ${r.cp.j}봉 뒤 ${r.cp.t === 'H' ? '고점' : '저점'} ${px(p0, r.cp.ret)} (${pct(r.cp.ret)}, RSI ${r.cp.r.toFixed(0)}) 찍고 ${r.cp.t === 'H' ? '꺾임' : '반등'}` : '첫 반응 뚜렷하지 않음';
  $('fxList').innerHTML = res.map((r, i) => `<div class="m" data-i="${i}"><b>#${i + 1} ${esc(fdt(last.H.t[r.e - (r.L || last.win) + 1]))} ~ ${esc(fdt(last.H.t[r.e]))}</b>${r.ox && r.ox.n ? ` <span style="font-size:12px">${r.ox.list.map(([nm, p, q], k) => `${k + 1}:<span class="${p ? 'up' : 'dn'}">가격${p ? 'O' : 'X'}</span>·<span class="${q ? 'up' : 'dn'}">RSI ${q ? 'O' : 'X'}</span>`).join(' ')}</span>` : ''} <button class="star${favKey(i) && favs().some(f => f.key === favKey(i)) ? ' on' : ''}" data-star="${i}" title="즐겨찾기">${favs().some(f => f.key === favKey(i)) ? '★' : '☆'}</button><b style="float:right;color:var(--acc);font-size:15px">유사도 ${r.score.toFixed(0)}점</b><br>
    ${r.ox && r.ox.n ? `<span style="font-size:12px">자리별 O/X <b style="color:#b39dff">${Math.round(r.ox.ox * 100)}%</b></span><br>` : ''}
    ${r.ovP != null ? `<span style="font-size:12px">겹침오차 가격 <b>${(r.ovP * 100).toFixed(1)}%</b> · RSI <b>${r.ovR.toFixed(1)}pt</b></span><br>` : ''}
    맥락 ${esc(r.ctx || '')} ${r.ctx === QC.label ? '<span class="up">✓ 같음</span>' : '<span class="dn">✗ 다름</span>'}<br>
    최대 <span class="up">${pct(r.up)}</span> / <span class="dn">${pct(r.dn)}</span> · 마감 <span class="${cls(r.end)}">${pct(r.end)}</span> · ${r.first}<br>
    ${r.scen ? `<span class="${r.scen === '상승' ? 'up' : 'dn'}">${r.scen}</span> 시나리오 · ${cpT(r)}<br>목표 ${px(p0, r.tgt)} (${pct(r.tgt)}, ${r.tj}봉) · <span class="dn">무효화 ${px(p0, r.inv)} (${pct(r.inv)}) 넘어가면 이 그림 아님</span><br>` : ''}
    <button class="go" data-go="${i}">그 때로 이동</button></div>`).join('');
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
const TFL = {'5m': '5분', '15m': '15분', '1h': '1시간', '4h': '4시간', '1d': '1일', '1w': '1주'};
function favKey(i) { if (!last || !last.res[i]) return null; return `${last.tf}|${last.H.t[last.qs]}|${last.H.t[last.qe]}|${last.H.t[last.res[i].e]}`; }
function toggleFav(i) {
  const k = favKey(i); if (!k) return;
  let a = favs();
  if (a.some(f => f.key === k)) { a = a.filter(f => f.key !== k); markDel(k); }
  else {
    const {H, qs, qe, hz, tf, mat, res} = last;
    a.unshift({key: k, saved: Date.now(), pos: Math.min(0, ...a.map(favOrd)) - 1, tf, mat, qa: H.t[qs], qb: H.t[qe], hz, sel: i,
      res: res.map(r => ({te: H.t[r.e], L: r.L, d: r.d, ovP: r.ovP, ovR: r.ovR, score: r.score, sp: r.sp, sr: r.sr, sg: r.sg, sm: r.sm, up: r.up, dn: r.dn, end: r.end, first: r.first, brk: r.brk, ut: r.us ? r.us.map(u => H.t[u]) : undefined, kind: r.kind}))}); a[0].qpt = last.qpv ? {t: last.qpv.t.map(u => H.t[u]), k: last.qpv.k} : undefined;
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
    await syncPull(); syncPush(); api.drawSync && api.drawSync();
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
  const QC = ctxAt(H, ma, qe, qe - qs + 1), QS = struct(H, rsi, qs, qe);
  const res = f.res.map(r => ({...r, e: idx(r.te), us: r.ut ? r.ut.map(idx) : undefined})).filter(r => r.e + f.hz < H.n)
    .map(r => ({...r, ...score(H, rsi, qs, qe, r.e, ma, QC, QS, r.L), ...outcome(H, r.e, f.hz, r.L || qe - qs + 1, rsi)}));
  const QXf = qfeats(H, rsi, qs, qe); res.forEach(r => { const L = r.L || qe - qs + 1; r.ox = oxOf(H, rsi, QXf, r.e - L + 1, r.e); });
  api.zone = {a: f.qa, b: f.qb}; api.refreshZone && api.refreshZone();
  last = {H, qs, qe, win: qe - qs + 1, hz: f.hz, tf: f.tf, res, ma, rsi, mat: f.mat, QC, QS, QX: QXf, qpv: f.qpt ? {t: f.qpt.t.map(idx), k: f.qpt.k} : null};
  last.dist = distOf(H, res, f.hz);
  $('fxHz').value = f.hz; prog(null);
  msg(`즐겨찾기: ${fdt(f.qa)} ~ ${fdt(f.qb)} (${TFL[f.tf] || f.tf}) 저장 ${fdt(f.saved)}`);
  render(); select(Math.min(f.sel, res.length - 1));
  // 분포 띠는 저장 당시 결과가 아니라 지금 방식으로 같은 구간을 다시 검색한 상위 10개로
  const L0 = last; msg($('fxMsg').textContent + ' · 분포 띠 다시 계산 중…');
  try {
    const R = await compute({c: H.c, h: H.h, l: H.l, v: H.v, o: H.o, qs, qe, hz: f.hz, mat: f.mat || 'vwma', top: 30});
    if (my !== runId || last !== L0) return;
    const pool = rankV11(H, R, qfeats(H, R.rsi, qs, qe), qe - qs + 1).slice(0, 10).map(p => ({...p, ...score(H, R.rsi, qs, qe, p.e, R.ma, QC, QS, p.L), ...outcome(H, p.e, f.hz, p.L || qe - qs + 1, R.rsi)}));
    last.dist = distOf(H, pool, f.hz); last.distNew = true;
    msg(`즐겨찾기: ${fdt(f.qa)} ~ ${fdt(f.qb)} (${TFL[f.tf] || f.tf}) 저장 ${fdt(f.saved)} · 분포 띠 = 지금 방식 재검색 상위 10개`);
    render(); select(selIdx);
  } catch (e) { if (my === runId) msg('분포 띠 재검색 실패: ' + e.message); }
  prog(null);
}
renderFavs(); syncPull();

// 그 때로 이동: 왼쪽 큰 차트에 그 시기를 띄움 (비슷한 구간 노랑, 이후 흐름 파랑)
let view = null;
function goTo(i) {
  const {H, win, hz} = last, e = last.res[i].e, s = e - (last.res[i].L || win) + 1;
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
  const {H, win, hz, ma, rsi} = last, e = last.res[i].e, s = e - (last.res[i].L || win) + 1, t = e + hz;
  const rows = [];
  for (let k = s; k <= t; k++) rows.push({t: H.t[k], o: H.o[k], h: H.h[k], l: H.l[k], c: H.c[k], ma: ma.map(a => a[k]), r: rsi[k]});
  drawMini(rows, H.t[e] + api.TF_MS[last.tf], H.t[e], {...marksAt(H, rsi, s, e), flow: last.res[i].us ? null : flowPts(H, s, e - s + 1, last.qs, last.qe - last.qs + 1), leg: last.res[i].us ? {us: last.res[i].us, k: last.res[i].kind, s, L: e - s + 1} : null, subst: last.QX && last.QX.length ? substOf(H, rsi, last.QX, s, e) : null});
}
// 방식 C 꼭짓점 가격: 고점=(고가+몸통 위)/2, 저점=(저가+몸통 아래)/2, 끝점=종가
const legPx = (H, i, k) => k === 1 ? (H.h[i] + Math.max(H.o[i], H.c[i])) / 2 : k === -1 ? (H.l[i] + Math.min(H.o[i], H.c[i])) / 2 : H.c[i];
// 큰 흐름 꼭짓점 (워커 piv와 같음): [[봉 위치, 가격], ...]. 기준 흐름은 후보 창에 같은 비율로 옮김
function flowPts(H, s, L, qs, qL) {
  const pv = (s0, L0) => { let lo = Infinity, hi = -Infinity; for (let i = s0; i < s0 + L0; i++) { hi = Math.max(hi, H.h[i]); lo = Math.min(lo, H.l[i]); }
    const d0 = hi - lo || 1e-9, Hn = i => (H.h[s0 + i] - lo) / d0, Ln = i => (H.l[s0 + i] - lo) / d0, T = i => L0 > 1 ? i / (L0 - 1) : 0;
    const out = [[0, (H.c[s0] - lo) / d0]]; let d = 0, mx = Hn(0), imx = 0, mn = Ln(0), imn = 0;
    for (let i = 1; i < L0; i++) { const Hi = Hn(i), Li = Ln(i); if (Hi > mx) { mx = Hi; imx = i; } if (Li < mn) { mn = Li; imn = i; }
      if (d >= 0 && mx - Li > 0.3 && imx < i) { if (d === 0 && imn < imx) out[0] = [T(imn), mn]; out.push([T(imx), mx]); d = -1; mn = Li; imn = i; }
      else if (d <= 0 && Hi - mn > 0.3 && imn < i) { if (d === 0 && imx < imn) out[0] = [T(imx), mx]; out.push([T(imn), mn]); d = 1; mx = Hi; imx = i; } }
    out.push([1, (H.c[s0 + L0 - 1] - lo) / d0]); return out; };
  let lo = Infinity, hi = -Infinity; for (let i = s; i < s + L; i++) { hi = Math.max(hi, H.h[i]); lo = Math.min(lo, H.l[i]); }
  const map = P => P.map(([t, y]) => [s + Math.round(t * (L - 1)), lo + y * (hi - lo)]);
  return {c: map(pv(s, L)), q: map(pv(qs, qL))};
}
// 같은 시기를 다른 타임프레임으로 (바이낸스에서 받아서 이평·RSI 계산)
async function miniSwitch(tf) {
  if (!last || !last.res[selIdx]) return;
  miniTf = tf; syncMiniTf();
  if (tf === last.tf) return select(selIdx);
  const {H, win, hz, mat} = last, e = last.res[selIdx].e, s = e - (last.res[selIdx].L || win) + 1, my = selIdx;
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
function drawMini(rows, endT, markT, MK) {
  $('fxMini').style.display = $('fxMiniR').style.display = 'block';
  const opt = {
    layout: {background: {type: 'solid', color: '#0e1117'}, textColor: '#8a91a0', fontSize: 11, attributionLogo: false},
    grid: {vertLines: {visible: false}, horzLines: {color: '#1a1e27'}},
    rightPriceScale: {borderColor: '#262b36', minimumWidth: 64}, timeScale: {borderColor: '#262b36', timeVisible: true},
    localization: {priceFormatter: p => fmt(p, 0)}, autoSize: true, handleScroll: true, handleScale: true,
  };
  if (!mini) {
    mini = LightweightCharts.createChart($('fxMini'), opt);
    miniR = LightweightCharts.createChart($('fxMiniR'), {...opt, localization: {priceFormatter: p => p.toFixed(0)}, timeScale: {visible: false}});
    mini.c = mini.addCandlestickSeries({borderVisible: false});
    mini.m = ['#26c6da', '#ffeb00', '#ab47bc'].map((c, k) => mini.addLineSeries({color: c, lineWidth: k ? 2 : 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false}));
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
  const MC = ['rgba(38,198,218,.35)', 'rgba(255,235,0,.35)', 'rgba(171,71,188,.35)'];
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
  mini.subMk = [];
  const baseMk = mini.vals.has(api.t2c(markT)) ? [{time: api.t2c(markT), position: 'aboveBar', color: '#f0b90b', shape: 'arrowDown', text: '여기까지 비교'}] : [];
  // 흐름선(가는 흰 선)·주요 역흐름(굵은 보라) — 가격·RSI 양쪽
  (mini.ln || []).forEach(x => mini.removeSeries(x)); (miniR.ln || []).forEach(x => miniR.removeSeries(x)); mini.ln = []; miniR.ln = [];
  if (MK && miniTf === last.tf) {
    const H = last.H, seg = (ch, arr, a, b, col, w) => { if (a[0] >= b[0]) return; const sr = ch.addLineSeries({color: col, lineWidth: w, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, autoscaleInfoProvider: () => null});
      sr.setData([{time: api.t2c(H.t[a[0]]), value: a[1]}, {time: api.t2c(H.t[b[0]]), value: b[1]}]); arr.push(sr); };
    MK.lines.forEach(([t, a, b]) => { seg(mini, mini.ln, [a[0], a[2]], [b[0], b[2]], 'rgba(255,255,255,.55)', 1); if (a[1] !== b[1]) seg(miniR, miniR.ln, [a[1], a[3]], [b[1], b[3]], 'rgba(255,255,255,.55)', 1); });
    if (MK.flow) { // 큰 흐름: 후보 주황 실선, 기준 하늘색 점선 (같은 봉이면 뒤 점만)
      const line = (P, col, ls) => { const d = []; P.forEach(([i, v]) => { const tm = api.t2c(H.t[i]); if (d.length && d[d.length - 1].time >= tm) d.pop(); d.push({time: tm, value: v}); });
        const sr = mini.addLineSeries({color: col, lineWidth: 2, lineStyle: ls, pointMarkersVisible: true, pointMarkersRadius: 3, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, autoscaleInfoProvider: () => null});
        sr.setData(d); mini.ln.push(sr); };
      line(MK.flow.q, '#4fc3f7', 2); line(MK.flow.c, '#ff9800', 0);
    }
    if (MK.leg) { // 방식 C: 짝지은 꼭짓점(주황, 번호) + 기준 RSI(흰 점선, 후보 길이에 맞춰 늘림)
      const {us, k, s: s0, L} = MK.leg, d = [];
      us.forEach((u, a) => { const tm = api.t2c(H.t[u]); if (d.length && d[d.length - 1].time >= tm) d.pop(); d.push({time: tm, value: legPx(H, u, k[a])}); });
      const sr = mini.addLineSeries({color: '#ffb300', lineWidth: 2, pointMarkersVisible: true, pointMarkersRadius: 3, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, autoscaleInfoProvider: () => null});
      sr.setData(d); mini.ln.push(sr);
      mini.legMk = us.map((u, a) => ({time: api.t2c(H.t[u]), position: k[a] === -1 ? 'belowBar' : 'aboveBar', color: '#ffb300', shape: 'circle', size: 0, text: String(a + 1)}));
      const W = last.qe - last.qs + 1, qr = [], seen = new Set();
      for (let i = 0; i < W; i++) { const x = s0 + Math.round(i * (L - 1) / Math.max(1, W - 1)), tm = api.t2c(H.t[x]); if (seen.has(tm)) continue; seen.add(tm); qr.push({time: tm, value: last.rsi[last.qs + i]}); }
      const rr = miniR.addLineSeries({color: 'rgba(255,255,255,.6)', lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, autoscaleInfoProvider: () => null});
      rr.setData(qr); miniR.ln.push(rr);
    } else mini.legMk = [];
    if (MK.subst) { // 후보: 기준 특징 자리 대입 선 (방향 같으면 초록 O, 다르면 빨강 X), 번호 = 기준 구간 순서
      let lo = Infinity, hi = -Infinity; rows.forEach(x => { lo = Math.min(lo, x.l); hi = Math.max(hi, x.h); }); const dP = (hi - lo) * 0.025, dR = 2.5, mk = [], mkR = [];
      MK.subst.forEach(o => {
        const [i0, p0, i1, p1] = o.p, [j0, r0, j1, r1] = o.r, oy = o.off * dP, ry = o.off * dR;
        seg(mini, mini.ln, [i0, p0 + oy], [i1, p1 + oy], o.okP ? '#00e676' : '#ff1744', 3);
        seg(miniR, miniR.ln, [j0, r0 + ry], [j1, r1 + ry], o.okR ? '#00e676' : '#ff1744', 3);
        const pos = (o.t === 'H') !== (o.off < 0) ? 'aboveBar' : 'belowBar';
        mk.push({time: api.t2c(H.t[Math.round((i0 + i1) / 2)]), position: pos, color: '#fff', shape: 'circle', size: 0, text: String(o.k)});
      });
      mini.subMk = mk;
    } else MK.feats.filter(f => f[4]).forEach(([t, a, b]) => { seg(mini, mini.ln, [a[0], a[2]], [b[0], b[2]], '#651fff', 4); if (a[1] !== b[1]) seg(miniR, miniR.ln, [a[1], a[3]], [b[1], b[3]], '#651fff', 4); });
  }
  mini.c.setMarkers(baseMk.concat(mini.subMk || [], MK && MK.leg ? mini.legMk : []).filter(m => mini.vals.has(m.time)).sort((a, b) => a.time - b.time));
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
// 기준 구간(메인 차트)에 주요 특징 자리를 보라 선 + 번호로
const qSubst = g => api.mode === 'live' && last && last.tf === g.tf && last.QX && last.QX.length ? (last.qSub || (last.qSub = substOf(last.H, last.rsi, last.QX, last.qs, last.qe))) : null;
function qDraw(cx, g, key, P) {
  const Q = qSubst(g); if (!Q) return; const H = last.H;
  cx.save(); cx.lineWidth = 3; cx.strokeStyle = '#651fff'; cx.fillStyle = '#fff'; cx.font = 'bold 12px sans-serif'; cx.textAlign = 'center';
  Q.forEach(o => { const [i0, v0, i1, v1] = o[key], d = o.off * (key === 'p' ? 14 : 6);
    const A = g.toXY(P(H.t[i0], v0)), B = g.toXY(P(H.t[i1], v1)); if (!A || !B) return;
    cx.beginPath(); cx.moveTo(A.x, A.y - d); cx.lineTo(B.x, B.y - d); cx.stroke();
    if (key === 'p') cx.fillText(String(o.k), (A.x + B.x) / 2, (A.y + B.y) / 2 - d + (o.t === 'H' ? -8 : 16)); });
  cx.restore();
}
api.addOverlay((cx, g) => qDraw(cx, g, 'p', (t, p) => ({t, p})));
api.addOverlay((cx, g) => { // 방식 C: 기준 구간 꼭짓점 번호(주황) — 후보 번호와 짝
  if (api.mode !== 'live' || !last || !last.qpv || last.tf !== g.tf) return; const H = last.H, {t, k} = last.qpv;
  const P = t.map((u, a) => g.toXY({t: H.t[u], p: legPx(H, u, k[a])})); if (P.some(p => !p)) return;
  cx.save(); cx.strokeStyle = '#ffb300'; cx.fillStyle = '#ffb300'; cx.lineWidth = 2; cx.beginPath(); P.forEach((p, a) => a ? cx.lineTo(p.x, p.y) : cx.moveTo(p.x, p.y)); cx.stroke();
  cx.font = 'bold 12px sans-serif'; cx.textAlign = 'center';
  P.forEach((p, a) => { cx.beginPath(); cx.arc(p.x, p.y, 3, 0, 7); cx.fill(); cx.fillText(String(a + 1), p.x, p.y + (k[a] === -1 ? 16 : -8)); }); cx.restore();
});
api.addRsiOverlay((cx, g) => qDraw(cx, g, 'r', (t, v) => ({t, v})));
api.addOverlay((cx, g) => {
  if (!ghostOn(g)) return;
  const {H, hz} = last, win = last.res[selIdx].L || last.win, e = last.res[selIdx].e, TF = g.TF_MS[g.tf], A = anchor(g);
  // 비슷했던 구간(이전 흐름)은 흐리게, 이후 흐름은 진하게
  candlesAt(cx, g, -(win - 1), 0, A, 0.16);
  cx.strokeStyle = 'rgba(240,185,11,.35)'; cx.lineWidth = 1.2; cx.setLineDash([3, 2]); cx.beginPath();
  for (let j = -(win - 1); j <= 0; j++) { const P = g.toXY({t: A.t0 + j * TF, p: H.c[e + j] * A.k}); if (P) j > -(win - 1) ? cx.lineTo(P.x, P.y) : cx.moveTo(P.x, P.y); }
  cx.stroke();
  const A0 = H.c[e] * A.k, X = j => g.toXY({t: A.t0 + j * TF, p: A0});
  if ($('fxBand').checked && last.dist) { // 상위 10개가 실제로 간 범위 (가운데 절반) + 중앙값
    const B = last.dist.band, up = [], dn = [];
    for (let j = 0; j <= hz; j++) { const P1 = g.toXY({t: A.t0 + j * TF, p: A0 * (1 + B[j][2])}), P2 = g.toXY({t: A.t0 + j * TF, p: A0 * (1 + B[j][0])}); if (P1 && P2) { up.push(P1); dn.push(P2); } }
    if (up.length > 1) {
      cx.fillStyle = 'rgba(66,165,245,.12)'; cx.beginPath(); up.forEach((P, k) => k ? cx.lineTo(P.x, P.y) : cx.moveTo(P.x, P.y)); for (let k = dn.length - 1; k >= 0; k--) cx.lineTo(dn[k].x, dn[k].y); cx.closePath(); cx.fill();
      cx.strokeStyle = 'rgba(66,165,245,.8)'; cx.lineWidth = 1.2; cx.setLineDash([5, 3]); cx.beginPath(); let f = true;
      for (let j = 0; j <= hz; j++) { const P = g.toXY({t: A.t0 + j * TF, p: A0 * (1 + B[j][1])}); if (P) { f ? cx.moveTo(P.x, P.y) : cx.lineTo(P.x, P.y); f = false; } }
      cx.stroke(); cx.setLineDash([]);
    }
  }
  candlesAt(cx, g, 1, hz, A, 0.4);
  cx.strokeStyle = 'rgba(240,185,11,.9)'; cx.lineWidth = 1.5; cx.beginPath();
  for (let j = 0; j <= hz; j++) { const P = g.toXY({t: A.t0 + j * TF, p: H.c[e + j] * A.k}); if (P) j ? cx.lineTo(P.x, P.y) : cx.moveTo(P.x, P.y); }
  cx.stroke(); cx.setLineDash([]);
  const r = last.res[selIdx];
  if ($('fxBand').checked && r.scen) { // 이 결과의 목표·무효화 선과 첫 반응 자리
    const S = X(0), Ee = X(hz);
    const lvl = (ret, col, label) => { const P = g.toXY({t: A.t0, p: A0 * (1 + ret / 100)}); if (!P || !S || !Ee) return;
      cx.strokeStyle = col; cx.lineWidth = 1.3; cx.setLineDash([6, 4]); cx.beginPath(); cx.moveTo(S.x, P.y); cx.lineTo(Ee.x, P.y); cx.stroke(); cx.setLineDash([]);
      cx.font = 'bold 11px sans-serif'; const w = cx.measureText(label).width + 8; cx.fillStyle = col; cx.fillRect(Ee.x - w, P.y - 15, w, 14); cx.fillStyle = '#111'; cx.fillText(label, Ee.x - w + 4, P.y - 4); };
    lvl(r.tgt, '#26a69a', `목표 ${api.fmt(A0 * (1 + r.tgt / 100))}`);
    lvl(r.inv, '#ef5350', `무효화 ${api.fmt(A0 * (1 + r.inv / 100))}`);
    if (r.cp) { const C = g.toXY({t: A.t0 + r.cp.j * TF, p: A0 * (1 + r.cp.ret / 100)}); if (C) {
      cx.strokeStyle = '#fff'; cx.lineWidth = 2; cx.beginPath(); cx.arc(C.x, C.y, 6, 0, 7); cx.stroke();
      cx.fillStyle = '#fff'; cx.font = 'bold 11px sans-serif'; cx.fillText(`체크 ${r.cp.j}봉 ${r.cp.t === 'H' ? '고점' : '저점'}`, C.x + 9, C.y + (r.cp.t === 'H' ? -8 : 14)); } }
  }
  { // 오른쪽 위 고정 배지: 지금 겹쳐 보는 결과와 점수
    const t = `#${selIdx + 1} ${fdt(H.t[e])} · 유사도 ${r.score.toFixed(0)}점 (최근 ${r.sm.toFixed(0)} · 구조 ${(r.st || 0).toFixed(0)} · 가격 ${r.sp.toFixed(0)} · 맥락 ${(r.sc || 0).toFixed(0)} · RSI ${r.sr.toFixed(0)})${A.live ? ' · 실시간 기준' : ''}`;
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
  const {hz, rsi} = last, win = last.res[selIdx].L || last.win, e = last.res[selIdx].e, TF = g.TF_MS[g.tf], A = anchor(g);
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
