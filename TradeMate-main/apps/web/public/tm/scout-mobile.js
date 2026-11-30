/* TradeMate Scout (phones): coded globe, in-place results, manual scouting.
   - No static map image: the globe is drawn on a canvas from a built-in land mask.
   - Scouting starts only when the Scout button is tapped (no auto-scan on open).
   - Results appear in a swipeable row on the same page (max 6), skeletons until done.
   Desktop (>=900px) keeps the existing Scout page untouched. */
(function () {
  'use strict';
  var MASK = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB/4AAAAAAAAAAAAAAAAAf//AAAAAAAAAAAAAAAfwf//AAAAAAAAAAAAAAH/+H//AAAAAH//AAAAeAD//B/+AAcAB////8AB////wA/gAB+P5/////+D////wAfBgD/////////B///+BgOAAP////////+AcP/+D4AAAP//////+HAAAD//n8AADH//////8DAAAB///+AAH///////+CAAAA////AAB///////+AAAAA///8AAB///////8AAAAAf//gAAH/8f////5AAAAAf//AAAHjYf////gAAAAAf/+AAAHAA////8iAAAAAP/+AAAD8A////8MAAAAAH/8AAAH/c////+AAAAAAD+IAAAP//////+AAAAAAA8AAAAf//+P//8AAAAAAAcAAAA///fh//wAAAAAAAdgAAA///vg+fAAAAAAAAHgAAA///vA4fCAAAAAAAAwAAAf//8AYHCAAAAAAAAZ4AAf//+AYCDAAAAAAAAD+AAP//8AAABAAAAAAAAD/gAEf/8AAAMAAAAAAAAD/gAAH/4AAMcAAAAAAAAH/4AAH/wAAGaAAAAAAAAH//AAD/gAACCHAAAAAAAH//AAD/gAAAADgAAAAAAD//AAD/gAAAAAAAAAAAAB/+AAD/wAAAA9AAAAAAAA/+AAD/mAAAB/AAAAAAAAf+AAD/GAAAD/gAAAAAAA/8AAB/EAAAP/wAAAAAAA/wAAB+AAAAP/4AAAAAAA/wAAB+AAAAP/4AAAAAAA/gAAA8AAAAP/4AAAAAAA/AAAAQAAAAEH4AAAAAAA+AAAAAAAAAADwCAAAAAA4AAAAAAAAAAAAGAAAAAB4AAAAAAAAAAAAMAAAAABwAAAAAAAAAAAAAAAAAABwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA////////////////////////////////////////////////////////////////////////////////', MW = 120, MH = 60;
  var HUBS = [[-74,40.7],[-0.1,51.5],[3.4,6.5],[55.3,25.2],[72.8,19],[103.8,1.3],[139.7,35.7],[151.2,-33.9],[-46.6,-23.5],[28,-26],[8.7,50.1],[-99,19.4]];
  var SM = { phase: 'idle', step: 0, t: 0, names: [], doneAt: 0, sl: 0, rot: 0 };
  var LAND = null, raf = 0, last = 0;
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function land() {
    if (LAND) return LAND;
    var bin = atob(MASK), n = 0, A = [], B = [], C = [], i, b, c, j, k;
    for (i = 0; i < bin.length && n < MW * MH; i++) {
      c = bin.charCodeAt(i);
      for (b = 7; b >= 0 && n < MW * MH; b--, n++) {
        if ((c >> b) & 1) {
          j = Math.floor(n / MW); k = n % MW;
          var lon = (k + 0.5) / MW * 360 - 180, lat = 90 - (j + 0.5) / MH * 180;
          var la = lat * Math.PI / 180, lo = lon * Math.PI / 180;
          A.push(Math.cos(la) * Math.sin(lo)); B.push(Math.cos(la) * Math.cos(lo)); C.push(Math.sin(la));
        }
      }
    }
    LAND = { A: A, B: B, C: C, n: A.length };
    return LAND;
  }
  function vec(lon, lat) {
    var la = lat * Math.PI / 180, lo = lon * Math.PI / 180;
    return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
  }

  /* ---------- styles ---------- */
  function css() {
    if (document.getElementById('smStyles')) return;
    var s = document.createElement('style');
    s.id = 'smStyles';
    s.textContent = [
      '.sm-w{display:flex;flex-direction:column;gap:10px;box-sizing:border-box;max-width:480px;margin:0 auto;padding:4px 14px calc(12px + env(safe-area-inset-bottom,0px));height:calc(100vh - 76px - env(safe-area-inset-top,0px));height:calc(100dvh - 76px - env(safe-area-inset-top,0px));min-height:540px;color:var(--txt)}',
      '.sm-hero{position:relative;flex:1 1 0;min-height:168px;max-height:320px;border-radius:20px;overflow:hidden;border:1px solid color-mix(in srgb,var(--am) 38%,var(--line));background:radial-gradient(70% 90% at 50% 50%,#0f2260 0,#070d22 62%,#04070f 100%)}',
      'html[data-theme="dark"] .sm-hero{background:radial-gradient(70% 90% at 50% 50%,#150d03 0,#050403 62%,#000 100%)}',
      '.sm-cv{position:absolute;inset:0;width:100%;height:100%;display:block}',
      '.sm-hero:after{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(120% 100% at 50% 50%,transparent 55%,rgba(0,0,0,.55))}',
      '.sm-hud{position:absolute;z-index:2;font:600 9.5px "DM Mono","JetBrains Mono",ui-monospace,monospace;letter-spacing:.14em;color:rgba(255,255,255,.72);text-transform:uppercase;display:flex;align-items:center;gap:6px}',
      '.sm-hud.tl{left:12px;top:10px}.sm-hud.tr{right:12px;top:10px}.sm-hud.bc{left:0;right:0;bottom:10px;justify-content:center}',
      '.sm-hud i{width:6px;height:6px;border-radius:50%;background:var(--am);box-shadow:0 0 8px var(--am)}',
      '.sm-hero.scanning .sm-hud i{animation:smBlink .9s ease-in-out infinite}.sm-hero.done .sm-hud.bc{color:var(--am)}',
      '.sm-mid{flex:0 0 auto}.sm-mid h3{margin:0 2px 8px;font:800 19px "Bricolage Grotesque",sans-serif;letter-spacing:-.02em}',
      '.sm-card{display:flex;align-items:center;gap:14px;padding:12px 14px;border-radius:16px;background:var(--s1);border:1px solid var(--line)}',
      '.sm-radar{position:relative;flex:none;width:68px;height:68px;border-radius:50%;overflow:hidden;background:repeating-radial-gradient(circle,transparent 0 10px,color-mix(in srgb,var(--am) 35%,transparent) 10px 11px);opacity:.55;transition:opacity .3s}',
      '.sm-radar:before{content:"";position:absolute;inset:0;background:conic-gradient(from 0deg,transparent 0 78%,color-mix(in srgb,var(--am) 55%,transparent));animation:smSpin 3s linear infinite;animation-play-state:paused}',
      '.sm-radar:after{content:"";position:absolute;left:58%;top:40%;width:6px;height:6px;border-radius:50%;background:var(--am);box-shadow:0 0 10px var(--am)}',
      '.sm-card.scanning .sm-radar,.sm-card.done .sm-radar{opacity:1}.sm-card.scanning .sm-radar:before{animation-play-state:running}',
      '.sm-chk{list-style:none;margin:0;padding:0 0 0 14px;border-left:1px solid var(--line);display:grid;gap:8px;flex:1;min-width:0}',
      '.sm-chk li{display:flex;align-items:center;gap:9px;font-size:12px;color:var(--mut);transition:color .3s;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.sm-chk li b{flex:none;display:grid;place-items:center;width:16px;height:16px;border-radius:50%;border:1.5px solid var(--line);color:transparent;transition:all .3s}',
      '.sm-chk li b svg{width:10px;height:10px;stroke-width:3}.sm-chk li.on{color:var(--txt)}.sm-chk li.on b{background:var(--am);border-color:var(--am);color:var(--ongrad,#1b1006)}',
      '.sm-res{flex:0 0 auto}',
      '.sm-row{display:flex;gap:10px;overflow-x:auto;overflow-y:hidden;margin:0 -14px;padding:2px 14px 4px;scroll-snap-type:x proximity;-webkit-overflow-scrolling:touch;scrollbar-width:none;overscroll-behavior-x:contain}.sm-row::-webkit-scrollbar{display:none}',
      '.sm-c,.sm-sk,.sm-empty{flex:0 0 calc((100% - 20px) / 3.3);min-width:104px;height:148px;box-sizing:border-box;scroll-snap-align:start;border-radius:16px}',
      '.sm-c{--cc:var(--up);display:flex;flex-direction:column;gap:3px;padding:11px 10px;text-align:left;color:var(--txt);border:1px solid color-mix(in srgb,var(--cc) 30%,var(--line));background:radial-gradient(120% 90% at 100% 100%,color-mix(in srgb,var(--cc) 14%,transparent),transparent 62%),var(--s1)}',
      '.sm-c.dn{--cc:var(--dn)}.sm-c.pop{animation:smIn .45s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--i,0) * 80ms)}',
      '.sm-ct{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px}',
      '.sm-c .sc-k,.sm-c .coin{width:30px;height:30px;font-size:11px;flex:none}',
      '.sm-tg{font:700 9px "Hanken Grotesk",sans-serif;padding:2px 7px;border-radius:999px;color:var(--cc);background:color-mix(in srgb,var(--cc) 16%,transparent);border:1px solid color-mix(in srgb,var(--cc) 50%,transparent)}',
      '.sm-c b{font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.sm-c small{color:var(--mut);font-size:10.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.sm-px{margin-top:auto;font:700 12px "Hanken Grotesk",sans-serif;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.sm-ch{font:800 16px "Bricolage Grotesque",sans-serif;color:var(--cc);font-variant-numeric:tabular-nums;white-space:nowrap}',
      '.sm-sk{display:grid;align-content:start;gap:10px;padding:12px 10px;background:var(--s1);border:1px solid var(--line)}',
      '.sm-sk i{display:block;height:10px;border-radius:6px;background:linear-gradient(90deg,var(--s2) 25%,color-mix(in srgb,var(--am) 20%,var(--s2)) 50%,var(--s2) 75%);background-size:200% 100%;animation:smSk 1.5s linear infinite}',
      '.sm-sk i:first-child{width:30px;height:30px;border-radius:50%}.sm-sk i:nth-child(2){width:70%}.sm-sk i:nth-child(3){width:50%;margin-top:6px}.sm-sk i:nth-child(4){width:80%;height:16px}',
      '.sm-w.idle .sm-sk i{animation-duration:3.2s;opacity:.7}',
      '.sm-empty{flex-basis:100%;display:grid;place-items:center;text-align:center;padding:14px;background:var(--s1);border:1.5px dashed var(--line);color:var(--mut);font-size:12.5px}.sm-empty b{display:block;color:var(--txt);margin-bottom:4px}',
      '.sm-foot{flex:0 0 auto;display:flex;justify-content:center;padding-top:2px}',
      '.sm-go{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:40px;min-width:150px;padding:0 22px;border-radius:999px;background:var(--grad);color:var(--ongrad,#1b1006);font:800 14px "Hanken Grotesk",sans-serif;box-shadow:0 0 18px color-mix(in srgb,var(--am) 35%,transparent)}',
      '.sm-go svg{width:17px;height:17px}.sm-go[disabled]{opacity:.7;pointer-events:none}.sm-go.busy svg{animation:smSpin 1s linear infinite}',
      '@keyframes smSpin{to{transform:rotate(360deg)}}@keyframes smSk{to{background-position:-200% 0}}@keyframes smBlink{50%{opacity:.25}}@keyframes smIn{from{opacity:0;transform:translateY(12px) scale(.94)}to{opacity:1;transform:none}}',
      '@media(prefers-reduced-motion:reduce){.sm-radar:before,.sm-sk i,.sm-go.busy svg,.sm-c.pop,.sm-hud i{animation:none!important}}'
    ].join('\n');
    document.head.appendChild(s);
  }

  /* ---------- globe ---------- */
  function frame(ts) {
    var cv = document.querySelector('canvas.sm-cv');
    if (!cv) { raf = 0; return; }
    var dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016;
    last = ts;
    if (!document.hidden) draw(cv, ts / 1000, dt);
    raf = requestAnimationFrame(frame);
  }
  function ensure() {
    if (!document.querySelector('canvas.sm-cv')) return;
    if (calm) { draw(document.querySelector('canvas.sm-cv'), 0, 0); return; }
    if (!raf) { last = 0; raf = requestAnimationFrame(frame); }
  }
  function draw(cv, t, dt) {
    var dpr = Math.min(2, window.devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    var x = cv.getContext('2d'), L = land(), scanning = SM.phase === 'scanning';
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, w, h);
    SM.rot += dt * (scanning ? 0.5 : 0.16);
    var R = Math.min(h * 0.42, w * 0.3), cx = w / 2, cy = h / 2, tau = 0.32, ct = Math.cos(tau), st_ = Math.sin(tau);
    var cr = Math.cos(SM.rot), sr = Math.sin(SM.rot), am = (getComputedStyle(cv).getPropertyValue('--am') || '').trim() || '#ffa02e';
    /* glow + sphere */
    var g = x.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 1.5);
    g.addColorStop(0, 'rgba(255,170,46,.16)'); g.addColorStop(1, 'rgba(255,170,46,0)');
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, R * 1.5, 0, 6.2832); x.fill();
    x.fillStyle = 'rgba(8,12,26,.55)'; x.beginPath(); x.arc(cx, cy, R, 0, 6.2832); x.fill();
    x.strokeStyle = 'rgba(255,176,46,.45)'; x.lineWidth = 1.2; x.stroke();
    /* projector */
    function proj(v) { /* v=[x,y,z] already in globe frame */
      var X = v[0] * cr - v[2] * sr, Z0 = v[2] * cr + v[0] * sr, Y = v[1] * ct - Z0 * st_, Z = v[1] * st_ + Z0 * ct;
      return [cx + X * R, cy - Y * R, Z];
    }
    /* graticule */
    x.lineWidth = 0.7; x.strokeStyle = 'rgba(255,190,90,.12)';
    var la, lo, p, pen, pts;
    for (la = -60; la <= 60; la += 30) {
      x.beginPath(); pen = false;
      for (lo = 0; lo <= 360; lo += 10) { p = proj(vec(lo, la)); if (p[2] > 0) { pen ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]); pen = true; } else pen = false; }
      x.stroke();
    }
    for (lo = 0; lo < 360; lo += 30) {
      x.beginPath(); pen = false;
      for (la = -90; la <= 90; la += 10) { p = proj(vec(lo, la)); if (p[2] > 0) { pen ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]); pen = true; } else pen = false; }
      x.stroke();
    }
    /* land dots (+ radar sweep while scanning) */
    var sw = t * 1.7, i, X, Y, Z, Z0, a, s, d, th;
    x.fillStyle = am;
    for (i = 0; i < L.n; i++) {
      X = L.A[i] * cr - L.B[i] * sr; Z0 = L.B[i] * cr + L.A[i] * sr;
      Y = L.C[i] * ct - Z0 * st_; Z = L.C[i] * st_ + Z0 * ct;
      if (Z <= 0.02) continue;
      a = 0.28 + 0.62 * Z; s = 1.5 + 1.1 * Z;
      if (scanning) {
        th = Math.atan2(Y, X); d = (sw - th) % 6.2832; if (d < 0) d += 6.2832;
        if (d < 0.7) { a = Math.min(1, a + (0.7 - d) * 1.2); s += (0.7 - d) * 2.2; }
      }
      x.globalAlpha = a; x.fillRect(cx + X * R - s / 2, cy - Y * R - s / 2, s, s);
    }
    x.globalAlpha = 1;
    /* hub pings + arcs */
    var n = HUBS.length, k, hv, pr, ph, rr;
    for (k = 0; k < n; k++) {
      p = proj(vec(HUBS[k][0], HUBS[k][1])); if (p[2] <= 0.05) continue;
      ph = ((t * (scanning ? 0.9 : 0.35)) + k * 0.37) % 1; rr = 3 + ph * (scanning ? 13 : 9);
      x.strokeStyle = 'rgba(255,214,140,' + ((1 - ph) * 0.7).toFixed(3) + ')'; x.lineWidth = 1.2;
      x.beginPath(); x.arc(p[0], p[1], rr, 0, 6.2832); x.stroke();
      x.fillStyle = '#ffe9b8'; x.beginPath(); x.arc(p[0], p[1], 2, 0, 6.2832); x.fill();
    }
    var arcs = scanning ? 5 : 2, q, u, v1, v2, om, so, j2, tt, pp, prev;
    for (q = 0; q < arcs; q++) {
      v1 = vec(HUBS[(q * 3) % n][0], HUBS[(q * 3) % n][1]); v2 = vec(HUBS[(q * 5 + 2) % n][0], HUBS[(q * 5 + 2) % n][1]);
      om = Math.acos(Math.max(-1, Math.min(1, v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2]))); so = Math.sin(om);
      if (so < 0.05) continue;
      u = ((t * (scanning ? 0.55 : 0.2)) + q * 0.29) % 1; prev = null;
      for (j2 = 0; j2 <= 14; j2++) {
        tt = Math.max(0, u - 0.4) + (Math.min(1, u) - Math.max(0, u - 0.4)) * j2 / 14;
        var A1 = Math.sin((1 - tt) * om) / so, B1 = Math.sin(tt * om) / so, lift = 1 + 0.16 * Math.sin(Math.PI * tt);
        pp = proj([(A1 * v1[0] + B1 * v2[0]) * lift, (A1 * v1[1] + B1 * v2[1]) * lift, (A1 * v1[2] + B1 * v2[2]) * lift]);
        if (prev && pp[2] > 0 && prev[2] > 0) {
          x.strokeStyle = 'rgba(255,214,140,' + (0.15 + 0.6 * j2 / 14).toFixed(3) + ')'; x.lineWidth = 1.3;
          x.beginPath(); x.moveTo(prev[0], prev[1]); x.lineTo(pp[0], pp[1]); x.stroke();
        }
        prev = pp;
      }
    }
    /* reticle + orbit */
    x.save(); x.translate(cx, cy);
    x.strokeStyle = 'rgba(255,190,90,.55)'; x.lineWidth = 1; x.setLineDash([2, 7]); x.lineDashOffset = -t * 6;
    x.beginPath(); x.arc(0, 0, R + 9, 0, 6.2832); x.stroke(); x.setLineDash([]);
    x.strokeStyle = 'rgba(255,190,90,.8)'; x.lineWidth = 1.4;
    for (i = 0; i < 4; i++) { var ag = i * Math.PI / 2 + (scanning ? t * 0.6 : 0); x.beginPath(); x.moveTo(Math.cos(ag) * (R + 3), Math.sin(ag) * (R + 3)); x.lineTo(Math.cos(ag) * (R + 15), Math.sin(ag) * (R + 15)); x.stroke(); }
    x.rotate(-0.22); x.strokeStyle = 'rgba(255,190,90,.22)'; x.lineWidth = 1;
    x.beginPath(); x.ellipse(0, 0, R * 1.85, R * 0.5, 0, 0, 6.2832); x.stroke();
    var oa = t * (scanning ? 1.1 : 0.45), ox = Math.cos(oa) * R * 1.85, oy = Math.sin(oa) * R * 0.5;
    x.fillStyle = '#ffe9b8'; x.shadowColor = am; x.shadowBlur = 10; x.beginPath(); x.arc(ox, oy, 2.6, 0, 6.2832); x.fill();
    x.restore();
  }

  /* ---------- state + render ---------- */
  function idle() { clearInterval(SM.t); SM.t = 0; SM.phase = 'idle'; SM.step = 0; SM.names = []; SM.sl = 0; }
  function start() {
    if (SM.phase === 'scanning') return;
    clearInterval(SM.t); SM.phase = 'scanning'; SM.step = 0; SM.names = []; SM.sl = 0;
    SM.t = setInterval(tick, 850); drawPage();
  }
  function tick() {
    if (topPage() !== 'scout') { idle(); return; }
    SM.step++;
    if (SM.step >= 3) {
      clearInterval(SM.t); SM.t = 0; SM.phase = 'done'; SM.doneAt = Date.now();
      SM.names = scoutPicks('Trending', 6).map(function (m) { return m.n; });
      drawPage(); return;
    }
    [].forEach.call(document.querySelectorAll('.sm-chk li'), function (li, i) { li.classList.toggle('on', i < SM.step); });
  }
  function find(n) { for (var i = 0; i < items.length; i++) if (items[i].n === n) return items[i]; return null; }

  function card(e, i, fresh) {
    var up = e.c >= 0;
    return '<button type="button" class="sm-c' + (up ? '' : ' dn') + (fresh ? ' pop' : '') + '" role="listitem" style="--i:' + i + '" data-open="' + esc(e.n) + '">' +
      '<span class="sm-ct">' + scoutCoin(e) + '<span class="sm-tg">' + esc(scoutTag(e)) + '</span></span>' +
      '<b>' + esc(e.n) + '</b><small>' + esc(e.assetClass || e.m || '') + '</small>' +
      '<span class="sm-px">' + scoutPx(e) + '</span><span class="sm-ch">' + (up ? '▲ +' : '▼ ') + Math.abs(e.c).toFixed(2) + '%</span></button>';
  }
  function row() {
    var h = '', i;
    if (SM.phase === 'done') {
      var list = SM.names.map(find).filter(function (e) { return e && typeof e.c === 'number' && isFinite(e.c); });
      if (!list.length) return '<div class="sm-empty"><span><b>Waiting for live prices</b>Market data is still loading. Tap Scout again in a moment.</span></div>';
      var fresh = Date.now() - SM.doneAt < 1500;
      return list.map(function (e, k) { return card(e, k, fresh); }).join('');
    }
    for (i = 0; i < 6; i++) h += '<div class="sm-sk" aria-hidden="true"><i></i><i></i><i></i><i></i></div>';
    return h;
  }
  function mobile() {
    css();
    var old = document.querySelector('.sm-row'); if (old) SM.sl = old.scrollLeft;
    var ph = SM.phase, hudTxt = ph === 'idle' ? 'Ready to scout' : ph === 'scanning' ? 'Scanning live quotes' : (SM.names.length || 0) + ' movers locked';
    var label = ph === 'scanning' ? 'Scouting…' : ph === 'done' ? 'Scout again' : 'Scout';
    var html = hdr('Market Movers', { right: scoutInfo() }) +
      '<div class="sm-w ' + ph + '">' +
      '<div class="sm-hero ' + ph + '"><canvas class="sm-cv" role="img" aria-label="Animated globe scanning global markets"></canvas>' +
      '<span class="sm-hud tl"><i></i>Global scope</span><span class="sm-hud tr">24H</span><span class="sm-hud bc">' + hudTxt + '</span></div>' +
      '<div class="sm-mid"><h3>Market Movers</h3><div class="sm-card ' + ph + '"><span class="sm-radar"></span><ul class="sm-chk">' +
      ['Reading available live quotes…', 'Filtering 24-hour market movers…', 'Ranking current market activity…'].map(function (t, i) {
        return '<li class="' + ((ph === 'done' || i < SM.step) ? 'on' : '') + '"><b>' + si('check') + '</b>' + t + '</li>';
      }).join('') + '</ul></div></div>' +
      '<div class="sm-res"><div class="sm-row" role="list">' + row() + '</div></div>' +
      '<div class="sm-foot"><button type="button" class="sm-go' + (ph === 'scanning' ? ' busy' : '') + '" data-sm-go' + (ph === 'scanning' ? ' disabled' : '') + '>' + si('scout') + label + '</button></div></div>';
    requestAnimationFrame(function () {
      var r = document.querySelector('.sm-row'); if (r && SM.sl) r.scrollLeft = SM.sl;
      ensure();
    });
    return html;
  }

  /* ---------- install ---------- */
  function install() {
    if (window.__tmSm) return true;
    if (typeof PG === 'undefined' || !PG.scout || typeof scoutWide !== 'function' || typeof scoutPicks !== 'function' || typeof items === 'undefined' || typeof hdr !== 'function' || typeof drawPage !== 'function') return false;
    window.__tmSm = 1;
    var orig = PG.scout;
    PG.scout = function () {
      try { if (scoutWide()) return orig.apply(this, arguments); return mobile(); }
      catch (err) { try { console.error('[scout-mobile]', err); } catch (e2) {} return orig.apply(this, arguments); }
    };
    var oReset = window.scoutReset;
    if (typeof oReset === 'function') window.scoutReset = function () { if (scoutWide()) return oReset.apply(this, arguments); idle(); };
    document.addEventListener('click', function (e) {
      var b = e.target && e.target.closest && e.target.closest('[data-sm-go]');
      if (b) { e.preventDefault(); start(); }
    });
    document.addEventListener('scroll', function (e) {
      var r = e.target; if (r && r.classList && r.classList.contains('sm-row')) SM.sl = r.scrollLeft;
    }, true);
    return true;
  }
  var tries = 0, iv = setInterval(function () { if (install() || ++tries > 600) clearInterval(iv); }, 100);
})();
