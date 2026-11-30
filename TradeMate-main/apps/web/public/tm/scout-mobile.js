/* TradeMate Scout (phones): coded globe, in-place recommended contracts, manual scouting.
   - No static map image: the globe is drawn on a canvas from a built-in land mask.
   - Scouting starts only when the Scout button is tapped, takes ~10.5s, and ends with up to
     6 recommended contracts shown in a swipeable row on the same page (skeletons until done).
   - Light-theme safe: the light theme strips CSS gradients, so nothing here relies on them
     (radar is inline SVG, placeholders are solid shapes, glows are drawn on canvas).
   Desktop (>=900px) keeps the existing Scout page untouched. */
(function () {
  'use strict';
  var MASK = [281,10,106,17,91,7,5,17,87,14,4,15,33,15,25,4,11,14,5,12,14,3,13,29,13,27,10,7,16,6,3,7,2,36,5,28,11,5,5,2,9,56,5,24,6,2,7,3,15,57,8,3,4,15,5,5,23,45,4,3,22,15,2,7,18,2,3,43,6,2,23,24,16,50,5,1,25,24,17,48,31,22,19,47,33,18,20,13,3,32,2,1,31,17,21,4,3,2,1,2,4,30,36,16,22,3,12,28,2,1,3,1,33,15,23,6,8,28,4,2,35,13,23,9,1,3,2,29,41,7,3,1,23,45,43,4,27,22,3,20,45,3,26,18,1,6,4,15,47,3,1,2,23,19,1,5,5,5,2,5,51,4,23,19,1,4,6,3,4,5,4,1,49,2,23,21,9,2,6,3,4,1,50,2,2,4,16,22,8,2,7,1,5,2,52,7,15,20,25,1,52,9,14,1,3,15,22,2,54,9,20,12,17,2,3,3,53,12,18,11,19,2,2,2,1,1,52,15,16,9,21,1,5,1,4,3,45,15,16,9,33,3,45,14,16,9,82,12,17,10,28,4,1,1,48,11,17,9,2,2,24,7,49,10,17,8,3,2,23,9,47,10,19,7,3,1,22,12,46,8,21,6,27,13,45,8,21,6,27,13,45,7,23,4,28,13,45,6,25,1,31,1,5,6,45,5,65,4,8,1,37,3,78,2,36,4,77,2,37,3,117,3,1162,480], MW = 120, MH = 60;
  var HUBS = [[-74,40.7],[-0.1,51.5],[3.4,6.5],[55.3,25.2],[72.8,19],[103.8,1.3],[139.7,35.7],[151.2,-33.9],[-46.6,-23.5],[28,-26],[8.7,50.1],[-99,19.4]];
  var STEP_MS = 3500, MIN_MS = 10500, MAX_MS = 15000;
  var SM = { phase: 'idle', step: 0, t: 0, t0: 0, run: 0, mkDone: false, names: [], doneAt: 0, sl: 0, rot: 0 };
  var LAND = null, raf = 0, last = 0, rgbAt = 0, rgbV = '255,176,46';
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var STEPS = ['Reading available contracts…', 'Filtering open opportunities…', 'Ranking top recommendations…'];

  function land() {
    if (LAND) return LAND;
    var A = [], B = [], C = [], n = 0, on = 0, r, q, j, k;
    for (r = 0; r < MASK.length; r++) {
      for (q = 0; q < MASK[r]; q++, n++) {
        if (on && n < MW * MH) {
          j = Math.floor(n / MW); k = n % MW;
          var lon = (k + 0.5) / MW * 360 - 180, lat = 90 - (j + 0.5) / MH * 180;
          var la = lat * Math.PI / 180, lo = lon * Math.PI / 180;
          A.push(Math.cos(la) * Math.sin(lo)); B.push(Math.cos(la) * Math.cos(lo)); C.push(Math.sin(la));
        }
      }
      on = 1 - on;
    }
    LAND = { A: A, B: B, C: C, n: A.length };
    return LAND;
  }
  function vec(lon, lat) {
    var la = lat * Math.PI / 180, lo = lon * Math.PI / 180;
    return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
  }
  function rgbOf(c) {
    var m = /^#([0-9a-f]{6})$/i.exec(c), n;
    if (m) { n = parseInt(m[1], 16); return (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255); }
    m = /^#([0-9a-f]{3})$/i.exec(c);
    if (m) { var h = m[1]; return parseInt(h[0] + h[0], 16) + ',' + parseInt(h[1] + h[1], 16) + ',' + parseInt(h[2] + h[2], 16); }
    m = /rgba?\(([^)]+)\)/.exec(c);
    if (m) return m[1].split(',').slice(0, 3).join(',');
    return '255,176,46';
  }

  /* ---------- styles (no CSS gradients: the light theme strips them) ---------- */
  function css() {
    if (document.getElementById('smStyles')) return;
    var s = document.createElement('style');
    s.id = 'smStyles';
    s.textContent = [
      '.sm-w{display:flex;flex-direction:column;gap:10px;box-sizing:border-box;max-width:480px;margin:0 auto;padding:4px 14px calc(12px + env(safe-area-inset-bottom,0px));height:calc(100vh - 76px - env(safe-area-inset-top,0px));height:calc(100dvh - 76px - env(safe-area-inset-top,0px));min-height:540px;color:var(--txt)}',
      '.sm-hero{position:relative;flex:1 1 0;min-height:168px;max-height:320px;border-radius:20px;overflow:hidden;border:1px solid color-mix(in srgb,var(--am) 38%,var(--line));background:#050913}',
      'html[data-theme="dark"] .sm-hero{background:#030303}',
      '.sm-cv{position:absolute;inset:0;width:100%;height:100%;display:block}',
      '.sm-hud{position:absolute;z-index:2;font:600 9.5px "DM Mono","JetBrains Mono",ui-monospace,monospace;letter-spacing:.14em;color:rgba(255,255,255,.78);text-transform:uppercase;display:flex;align-items:center;gap:6px}',
      '.sm-hud.tl{left:12px;top:10px}.sm-hud.tr{right:12px;top:10px}.sm-hud.bc{left:0;right:0;bottom:10px;justify-content:center}',
      '.sm-hud i{width:6px;height:6px;border-radius:50%;background:var(--am)}',
      '.sm-hero.scanning .sm-hud i{animation:smBlink .9s ease-in-out infinite}.sm-hero.done .sm-hud.bc{color:#fff}',
      '.sm-mid{flex:0 0 auto}.sm-mid h3{margin:0 2px 8px;font:800 19px "Bricolage Grotesque",sans-serif;letter-spacing:-.02em;color:var(--txt)}',
      '.sm-card{display:flex;align-items:center;gap:14px;padding:12px 14px;border-radius:16px;background:var(--s1);border:1px solid var(--line)}',
      '.sm-radar{position:relative;flex:none;width:68px;height:68px;color:var(--am);opacity:.85;transition:opacity .3s}',
      '.sm-card.scanning .sm-radar,.sm-card.done .sm-radar{opacity:1}',
      '.sm-radar svg{position:absolute;inset:0;width:100%;height:100%;display:block}',
      '.sm-sw{transform-origin:50% 50%;animation:smSpin 2.6s linear infinite}',
      '.sm-dot{position:absolute;left:62%;top:34%;width:6px;height:6px;border-radius:50%;background:var(--am);animation:smPulse 1.3s ease-in-out infinite}',
      '.sm-chk{list-style:none;margin:0;padding:0 0 0 14px;border-left:1px solid var(--line);display:grid;gap:8px;flex:1;min-width:0}',
      '.sm-chk li{display:flex;align-items:center;gap:9px;font-size:12px;color:var(--mut);transition:color .3s;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.sm-chk li b{flex:none;display:grid;place-items:center;width:16px;height:16px;border-radius:50%;border:1.5px solid var(--line);color:transparent;transition:all .3s}',
      '.sm-chk li b svg{width:10px;height:10px;stroke-width:3}.sm-chk li.on{color:var(--txt)}.sm-chk li.on b{background:var(--am);border-color:var(--am);color:var(--ongrad,#fff)}',
      '.sm-res{flex:0 0 auto}',
      '.sm-row{display:flex;gap:10px;overflow-x:auto;overflow-y:hidden;margin:0 -14px;padding:2px 14px 4px;scroll-snap-type:x proximity;-webkit-overflow-scrolling:touch;scrollbar-width:none;overscroll-behavior-x:contain}.sm-row::-webkit-scrollbar{display:none}',
      '.sm-c,.sm-sk,.sm-empty{flex:0 0 calc((100% - 20px) / 3.3);min-width:104px;height:148px;box-sizing:border-box;scroll-snap-align:start;border-radius:16px}',
      '.sm-c{--cc:var(--am);display:flex;flex-direction:column;gap:3px;padding:11px 10px;text-align:left;color:var(--txt);border:1px solid color-mix(in srgb,var(--cc) 32%,var(--line));background:color-mix(in srgb,var(--cc) 8%,var(--s1))}',
      '.sm-c.pop{animation:smIn .45s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--i,0) * 80ms)}',
      '.sm-ct{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px}',
      '.sm-ic{flex:none;display:grid;place-items:center;width:30px;height:30px;border-radius:10px;color:var(--cc);background:color-mix(in srgb,var(--cc) 16%,var(--s1))}.sm-ic svg{width:17px;height:17px}',
      '.sm-tg{min-width:0;max-width:60%;font:700 9px "Hanken Grotesk",sans-serif;padding:2px 7px;border-radius:999px;color:var(--cc);background:color-mix(in srgb,var(--cc) 14%,var(--s1));border:1px solid color-mix(in srgb,var(--cc) 45%,transparent);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.sm-c b{font-size:12.5px;line-height:1.25;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}',
      '.sm-c small{color:var(--mut);font-size:10.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.sm-px{margin-top:auto;font:800 13px "Bricolage Grotesque","Hanken Grotesk",sans-serif;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--txt)}',
      '.sm-sk{display:grid;align-content:start;gap:10px;padding:12px 10px;background:var(--s1);border:1px solid var(--line)}',
      '.sm-sk i{display:block;height:10px;border-radius:6px;background:var(--s3);animation:smPulse 1.4s ease-in-out infinite}',
      '.sm-sk:nth-child(2) i{animation-delay:.12s}.sm-sk:nth-child(3) i{animation-delay:.24s}.sm-sk:nth-child(4) i{animation-delay:.36s}.sm-sk:nth-child(5) i{animation-delay:.48s}.sm-sk:nth-child(6) i{animation-delay:.6s}',
      '.sm-sk i:first-child{width:30px;height:30px;border-radius:10px}.sm-sk i:nth-child(2){width:78%}.sm-sk i:nth-child(3){width:52%;margin-top:4px}.sm-sk i:nth-child(4){width:70%;height:14px}',
      '.sm-w.idle .sm-sk i{animation-duration:2.6s}',
      '.sm-empty{flex-basis:100%;display:grid;place-items:center;text-align:center;padding:14px;background:var(--s1);border:1.5px dashed var(--line);color:var(--mut);font-size:12.5px}.sm-empty b{display:block;color:var(--txt);margin-bottom:4px}',
      '.sm-foot{flex:0 0 auto;display:flex;justify-content:center;padding-top:2px}',
      '.sm-go{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:40px;min-width:150px;padding:0 22px;border-radius:999px;background:var(--grad);color:var(--ongrad,#1b1006);font:800 14px "Hanken Grotesk",sans-serif}',
      '.sm-go svg{width:17px;height:17px}.sm-go[disabled]{opacity:.7;pointer-events:none}.sm-go.busy svg{animation:smSpin 1s linear infinite}',
      '@keyframes smSpin{to{transform:rotate(360deg)}}@keyframes smPulse{50%{opacity:.4}}@keyframes smBlink{50%{opacity:.25}}@keyframes smIn{from{opacity:0;transform:translateY(12px) scale(.94)}to{opacity:1;transform:none}}',
      '@media(prefers-reduced-motion:reduce){.sm-sw,.sm-sk i,.sm-dot,.sm-go.busy svg,.sm-c.pop,.sm-hud i{animation:none!important}}'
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
    var now = Date.now();
    if (now - rgbAt > 500) { rgbAt = now; rgbV = rgbOf((getComputedStyle(cv).getPropertyValue('--am') || '').trim()); }
    function C(a) { return 'rgba(' + rgbV + ',' + a + ')'; }
    var x = cv.getContext('2d'), L = land(), scanning = SM.phase === 'scanning';
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, w, h);
    SM.rot += dt * (scanning ? 0.5 : 0.16);
    var R = Math.min(h * 0.42, w * 0.3), cx = w / 2, cy = h / 2, tau = 0.32, ct = Math.cos(tau), st_ = Math.sin(tau);
    var cr = Math.cos(SM.rot), sr = Math.sin(SM.rot);
    /* glow + sphere */
    var g = x.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 1.5);
    g.addColorStop(0, C(0.2)); g.addColorStop(1, C(0));
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, R * 1.5, 0, 6.2832); x.fill();
    x.fillStyle = 'rgba(6,10,22,.6)'; x.beginPath(); x.arc(cx, cy, R, 0, 6.2832); x.fill();
    x.strokeStyle = C(0.55); x.lineWidth = 1.2; x.stroke();
    function proj(v) {
      var X = v[0] * cr - v[2] * sr, Z0 = v[2] * cr + v[0] * sr, Y = v[1] * ct - Z0 * st_, Z = v[1] * st_ + Z0 * ct;
      return [cx + X * R, cy - Y * R, Z];
    }
    /* graticule */
    x.lineWidth = 0.7; x.strokeStyle = C(0.16);
    var la, lo, p, pen;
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
    x.fillStyle = 'rgb(' + rgbV + ')';
    for (i = 0; i < L.n; i++) {
      X = L.A[i] * cr - L.B[i] * sr; Z0 = L.B[i] * cr + L.A[i] * sr;
      Y = L.C[i] * ct - Z0 * st_; Z = L.C[i] * st_ + Z0 * ct;
      if (Z <= 0.02) continue;
      a = 0.3 + 0.6 * Z; s = 1.5 + 1.1 * Z;
      if (scanning) {
        th = Math.atan2(Y, X); d = (sw - th) % 6.2832; if (d < 0) d += 6.2832;
        if (d < 0.7) { a = Math.min(1, a + (0.7 - d) * 1.2); s += (0.7 - d) * 2.2; }
      }
      x.globalAlpha = a; x.fillRect(cx + X * R - s / 2, cy - Y * R - s / 2, s, s);
    }
    x.globalAlpha = 1;
    /* hub pings + arcs */
    var n = HUBS.length, k, ph, rr;
    for (k = 0; k < n; k++) {
      p = proj(vec(HUBS[k][0], HUBS[k][1])); if (p[2] <= 0.05) continue;
      ph = ((t * (scanning ? 0.9 : 0.35)) + k * 0.37) % 1; rr = 3 + ph * (scanning ? 13 : 9);
      x.strokeStyle = 'rgba(255,255,255,' + ((1 - ph) * 0.7).toFixed(3) + ')'; x.lineWidth = 1.2;
      x.beginPath(); x.arc(p[0], p[1], rr, 0, 6.2832); x.stroke();
      x.fillStyle = '#ffffff'; x.beginPath(); x.arc(p[0], p[1], 2, 0, 6.2832); x.fill();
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
          x.strokeStyle = 'rgba(255,255,255,' + (0.12 + 0.6 * j2 / 14).toFixed(3) + ')'; x.lineWidth = 1.3;
          x.beginPath(); x.moveTo(prev[0], prev[1]); x.lineTo(pp[0], pp[1]); x.stroke();
        }
        prev = pp;
      }
    }
    /* reticle + orbit */
    x.save(); x.translate(cx, cy);
    x.strokeStyle = C(0.6); x.lineWidth = 1; x.setLineDash([2, 7]); x.lineDashOffset = -t * 6;
    x.beginPath(); x.arc(0, 0, R + 9, 0, 6.2832); x.stroke(); x.setLineDash([]);
    x.strokeStyle = C(0.85); x.lineWidth = 1.4;
    for (i = 0; i < 4; i++) { var ag = i * Math.PI / 2 + (scanning ? t * 0.6 : 0); x.beginPath(); x.moveTo(Math.cos(ag) * (R + 3), Math.sin(ag) * (R + 3)); x.lineTo(Math.cos(ag) * (R + 15), Math.sin(ag) * (R + 15)); x.stroke(); }
    x.rotate(-0.22); x.strokeStyle = C(0.28); x.lineWidth = 1;
    x.beginPath(); x.ellipse(0, 0, R * 1.85, R * 0.5, 0, 0, 6.2832); x.stroke();
    var oa = t * (scanning ? 1.1 : 0.45), ox = Math.cos(oa) * R * 1.85, oy = Math.sin(oa) * R * 0.5;
    x.fillStyle = '#ffffff'; x.beginPath(); x.arc(ox, oy, 2.6, 0, 6.2832); x.fill();
    x.restore();
    /* vignette (drawn here because CSS gradients are stripped in the light theme) */
    var vg = x.createRadialGradient(cx, cy, Math.min(w, h) * 0.34, cx, cy, Math.hypot(w, h) / 2);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)');
    x.fillStyle = vg; x.fillRect(0, 0, w, h);
  }

  /* ---------- radar (inline SVG: survives the light theme) ---------- */
  function pt(a) { var r = a * Math.PI / 180; return (34 + 32 * Math.sin(r)).toFixed(2) + ' ' + (34 - 32 * Math.cos(r)).toFixed(2); }
  function radarHTML() {
    var wedge = '', k;
    for (k = 13; k >= 0; k--) {
      wedge += '<path d="M34 34L' + pt(-(k + 1) * 7) + 'A32 32 0 0 1 ' + pt(-k * 7) + 'Z" fill="currentColor" fill-opacity="' + (0.5 * (1 - k / 14)).toFixed(3) + '"/>';
    }
    return '<span class="sm-radar" aria-hidden="true">' +
      '<svg viewBox="0 0 68 68" fill="none" stroke="currentColor"><circle cx="34" cy="34" r="32" stroke-opacity=".5"/><circle cx="34" cy="34" r="21" stroke-opacity=".5"/><circle cx="34" cy="34" r="10" stroke-opacity=".5"/><path d="M34 2V66M2 34H66" stroke-opacity=".22"/></svg>' +
      '<svg class="sm-sw" viewBox="0 0 68 68" stroke="none">' + wedge + '<path d="M34 34V2" stroke="currentColor" stroke-width="1.6"/></svg><i class="sm-dot"></i></span>';
  }
  /* keep CSS animations in phase across page redraws so the radar never restarts or stalls */
  function syncAnims() {
    try { document.getAnimations().forEach(function (a) { if (a.animationName === 'smSpin' || a.animationName === 'smPulse') a.startTime = 0; }); } catch (e) {}
  }

  /* ---------- state + render ---------- */
  function idle() { clearInterval(SM.t); SM.t = 0; SM.run++; SM.phase = 'idle'; SM.step = 0; SM.names = []; SM.sl = 0; }
  function picks() {
    var L = (typeof items !== 'undefined' ? items : []).filter(function (e) { return e && e.srv; }), g = {}, order = [], out = [], i = 0, added;
    L.forEach(function (e) { var k = e.m || 'Other'; if (!g[k]) { g[k] = []; order.push(k); } g[k].push(e); });
    do {
      added = false;
      order.forEach(function (k) { if (out.length < 6 && g[k][i]) { out.push(g[k][i]); added = true; } });
      i++;
    } while (added && out.length < 6);
    return out;
  }
  function start() {
    if (SM.phase === 'scanning') return;
    clearInterval(SM.t);
    var run = ++SM.run, p = null;
    SM.phase = 'scanning'; SM.step = 0; SM.names = []; SM.sl = 0; SM.t0 = Date.now(); SM.mkDone = false;
    try { if (typeof CONNECTED !== 'undefined' && CONNECTED && typeof loadMarket === 'function') p = loadMarket(); } catch (e) { p = null; }
    Promise.resolve(p).catch(function () {}).then(function () { if (SM.run === run) SM.mkDone = true; });
    SM.t = setInterval(tick, 250); drawPage();
  }
  function tick() {
    if (topPage() !== 'scout') { idle(); return; }
    var el = Date.now() - SM.t0, stp = Math.min(3, Math.floor(el / STEP_MS));
    if (stp !== SM.step) {
      SM.step = stp;
      [].forEach.call(document.querySelectorAll('.sm-chk li'), function (li, i) { li.classList.toggle('on', i < SM.step); });
    }
    if (el >= MIN_MS && (SM.mkDone || el >= MAX_MS)) {
      clearInterval(SM.t); SM.t = 0; SM.phase = 'done'; SM.step = 3; SM.doneAt = Date.now();
      SM.names = picks().map(function (m) { return m.n; });
      drawPage();
    }
  }
  function find(n) { if (typeof items === 'undefined') return null; for (var i = 0; i < items.length; i++) if (items[i].n === n) return items[i]; return null; }
  function card(e, i, fresh) {
    var cat = e.m || 'Contract', col = (typeof MC !== 'undefined' && MC[cat]) || 'var(--am)', icn = (typeof MI !== 'undefined' && MI[cat]) || 'box';
    var price = /NaN|undefined/.test(String(e.p)) ? 'Price on request' : String(e.p);
    return '<button type="button" class="sm-c' + (fresh ? ' pop' : '') + '" role="listitem" style="--i:' + i + ';--cc:' + col + '" data-open="' + esc(e.n) + '">' +
      '<span class="sm-ct"><span class="sm-ic">' + (typeof ic === 'function' ? ic(icn) : '') + '</span><span class="sm-tg">' + esc(cat) + '</span></span>' +
      '<b>' + esc(e.n) + '</b><small>' + (e.seller || '') + '</small>' +
      '<span class="sm-px">' + esc(price) + '</span></button>';
  }
  function row() {
    var h = '', i;
    if (SM.phase === 'done') {
      var list = SM.names.map(find).filter(Boolean);
      if (!list.length) {
        var signedIn = typeof CONNECTED !== 'undefined' && CONNECTED;
        return '<div class="sm-empty"><span><b>' + (signedIn ? 'No recommended contracts yet' : 'Sign in to see recommendations') + '</b>' +
          (signedIn ? 'New picks will appear here as members publish contracts. Try again soon.' : 'Scout finds top contracts for you once you are signed in.') + '</span></div>';
      }
      var fresh = Date.now() - SM.doneAt < 1500;
      return list.map(function (e, k) { return card(e, k, fresh); }).join('');
    }
    for (i = 0; i < 6; i++) h += '<div class="sm-sk" aria-hidden="true"><i></i><i></i><i></i><i></i></div>';
    return h;
  }
  function mobile() {
    css();
    var old = document.querySelector('.sm-row'); if (old) SM.sl = old.scrollLeft;
    var ph = SM.phase, n = SM.names.length;
    var hudTxt = ph === 'idle' ? 'Ready to scout' : ph === 'scanning' ? 'Finding top contracts' : (n ? n + ' top picks' : 'Scan complete');
    var label = ph === 'scanning' ? 'Scouting…' : ph === 'done' ? 'Scout again' : 'Scout';
    var html = hdr('Contract Movers', { right: scoutInfo() }) +
      '<div class="sm-w ' + ph + '">' +
      '<div class="sm-hero ' + ph + '"><canvas class="sm-cv" role="img" aria-label="Animated globe scanning for recommended contracts"></canvas>' +
      '<span class="sm-hud tl"><i></i>Contract scan</span><span class="sm-hud tr">Top picks</span><span class="sm-hud bc">' + hudTxt + '</span></div>' +
      '<div class="sm-mid"><h3>Contract Movers</h3><div class="sm-card ' + ph + '">' + radarHTML() + '<ul class="sm-chk">' +
      STEPS.map(function (t, i) {
        return '<li class="' + ((ph === 'done' || i < SM.step) ? 'on' : '') + '"><b>' + si('check') + '</b>' + t + '</li>';
      }).join('') + '</ul></div></div>' +
      '<div class="sm-res"><div class="sm-row" role="list">' + row() + '</div></div>' +
      '<div class="sm-foot"><button type="button" class="sm-go' + (ph === 'scanning' ? ' busy' : '') + '" data-sm-go' + (ph === 'scanning' ? ' disabled' : '') + '>' + si('scout') + label + '</button></div></div>';
    requestAnimationFrame(function () {
      var r = document.querySelector('.sm-row'); if (r && SM.sl) r.scrollLeft = SM.sl;
      syncAnims(); ensure();
    });
    return html;
  }

  /* ---------- install ---------- */
  function install() {
    if (window.__tmSm) return true;
    if (typeof PG === 'undefined' || !PG.scout || typeof scoutWide !== 'function' || typeof items === 'undefined' || typeof hdr !== 'function' || typeof drawPage !== 'function' || typeof topPage !== 'function') return false;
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
