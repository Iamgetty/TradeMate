/*!
 * TradeMate push-style side drawer (ChatGPT-mobile style).
 * Standalone: load AFTER app.js (listed in postAppModules in TradeMateRuntime.tsx).
 * Phones only (<900px): tap the menu button / Home avatar, or swipe right from the left edge, and the
 * main screen slides right as a rounded card while the app's own sidebar (#sbar) sits underneath.
 * The sidebar keeps its original buttons and styling, on the same animated #bg as the main page:
 * this file only moves the main screen and makes the sidebar's own background transparent.
 * Desktop keeps its fixed sidebar. Does not modify app.js.
 */
(function () {
  "use strict";
  var d = document, root = d.documentElement, tries = 0, mw, sc, sb, open = false, animT = 0;

  function boot() {
    var app = d.getElementById("app"), nav = d.getElementById("nav"), pgEl = d.getElementById("pg");
    sb = d.getElementById("sbar");
    if (!app || !nav || !pgEl || !sb) { if (tries++ < 100) return setTimeout(boot, 50); return; }
    if (d.getElementById("mw")) return;

    var mq = window.matchMedia("(max-width:899px)");
    mw = d.createElement("div"); mw.id = "mw";
    sc = d.createElement("div"); sc.id = "mwx";
    var wrapped = false, obs = null;
    function moveBar() { var b = d.getElementById("mwbar"); if (wrapped && b && b.parentNode !== mw) mw.insertBefore(b, sc); }
    function wrap() {
      if (wrapped) return; wrapped = true;
      app.parentNode.insertBefore(mw, app);
      mw.appendChild(app); mw.appendChild(nav); mw.appendChild(pgEl); mw.appendChild(sc);
      moveBar(); root.classList.add("dw-on");
      if (!obs) { obs = new MutationObserver(moveBar); obs.observe(d.body, { childList: true }); }
    }
    function unwrap() {
      if (!wrapped) return; wrapped = false;
      clearTimeout(animT);
      open = false; root.classList.remove("dw-on", "dw-open", "dw-drag", "dw-anim"); mw.classList.remove("dragging"); mw.style.removeProperty("--p");
      var b = d.getElementById("mwbar"), parent = mw.parentNode;
      [app, nav, pgEl].concat(b && b.parentNode === mw ? [b] : []).forEach(function (n) { parent.insertBefore(n, mw); });
      parent.removeChild(mw);
    }
    function sync() { if (mq.matches) wrap(); else unwrap(); }

    var css = d.createElement("style"); css.id = "tm-drawer-css";
    css.textContent = [
      ":root{--dw:min(84vw,320px)}",
      "#mw{position:fixed;inset:0;overflow:hidden;z-index:1;transition:transform .34s cubic-bezier(.22,.8,.24,1),border-radius .34s cubic-bezier(.22,.8,.24,1)}",
      /* the card keeps an opaque background for the whole slide (open AND close) so the menu never shows through */
      "html.dw-open #mw,html.dw-anim #mw,#mw.dragging{background:var(--bg,#050505);box-shadow:0 0 0 1px #ffffff17,-22px 0 46px #000c}",
      "html.dw-open #mw{transform:translate3d(var(--dw),0,0);border-radius:34px}",
      "#mw.dragging{transform:translate3d(calc(var(--dw)*var(--p,0)),0,0);border-radius:calc(34px*var(--p,0));transition:none}",
      "#mwx{position:absolute;inset:0;z-index:100;background:#000;opacity:0;pointer-events:none;transition:opacity .34s}",
      "html.dw-open #mwx{opacity:.38;pointer-events:auto}",
      "#mw.dragging #mwx{opacity:calc(.38*var(--p,0));transition:none}",
      /* the app's own sidebar becomes the layer under the card: same buttons, same look */
      "html.dw-on body #sbar{display:flex!important;transform:none!important;transition:none!important;z-index:0!important;box-shadow:none!important;border-right:0!important;background:transparent!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;visibility:hidden}",
      "html.dw-on.dw-open body #sbar,html.dw-on.dw-drag body #sbar,html.dw-on.dw-anim body #sbar{visibility:visible}",
      "html.dw-on body #sscrim,html.dw-on body #shandle{display:none!important}"
    ].join("\n");
    d.head.appendChild(css);

    function measure() { var w = sb.offsetWidth; if (w > 0) root.style.setProperty("--dw", w + "px"); }
    function animate() {
      root.classList.add("dw-anim"); clearTimeout(animT);
      animT = setTimeout(function () { root.classList.remove("dw-anim"); }, 420);
    }
    function setOpen(v) {
      if (v) measure();
      mw.classList.remove("dragging"); root.classList.remove("dw-drag"); mw.style.removeProperty("--p");
      animate();
      open = v; root.classList.toggle("dw-open", v);
    }
    window.tmDrawer = { open: function () { if (wrapped) setOpen(true); }, close: function () { setOpen(false); }, toggle: function () { if (wrapped) setOpen(!open); } };

    sync();
    if (mq.addEventListener) mq.addEventListener("change", sync); else if (mq.addListener) mq.addListener(sync);

    /* taps: registered on window (capture) so this runs before app.js's own sidebar toggle */
    window.addEventListener("click", function (e) {
      if (!wrapped) return;
      var t = e.target; if (!t || !t.closest) return;
      if (!open && (t.closest("#mwmenu") || t.closest("#app .avb"))) { e.preventDefault(); e.stopPropagation(); setOpen(true); return; }
      if (!open) return;
      if (t.closest("#mwmenu")) { e.preventDefault(); e.stopPropagation(); setOpen(false); return; }
      if (t.closest("#mwx")) { e.stopPropagation(); setOpen(false); return; }
      if (t.closest("#sbar button")) setOpen(false);
    }, true);
    d.addEventListener("keydown", function (e) { if (e.key === "Escape" && open) setOpen(false); });

    /* drag: swipe right from the left edge on Home to open, swipe left to close */
    var g = null;
    function W() { return sb.offsetWidth || Math.min(window.innerWidth * 0.84, 320); }
    function home() { return wrapped && !pgEl.querySelector(".pgs") && !!d.querySelector("#app .top") && getComputedStyle(app).visibility !== "hidden"; }
    d.addEventListener("touchstart", function (e) {
      if (!wrapped || e.touches.length !== 1) { g = null; return; }
      var x = e.touches[0].clientX, y = e.touches[0].clientY;
      if (open) g = { x: x, y: y, mode: "close", on: false };
      else if (x <= 28 && home()) g = { x: x, y: y, mode: "open", on: false };
      else g = null;
    }, { passive: true });
    d.addEventListener("touchmove", function (e) {
      if (!g) return; var dx = e.touches[0].clientX - g.x, dy = e.touches[0].clientY - g.y;
      if (!g.on) {
        if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) { g = null; return; }
        if (Math.abs(dx) < 10) return;
        if ((g.mode === "open" && dx < 0) || (g.mode === "close" && dx > 0)) { g = null; return; }
        measure(); clearTimeout(animT); root.classList.remove("dw-anim");
        g.on = true; mw.classList.add("dragging"); root.classList.add("dw-drag");
        if (g.mode === "close") root.classList.remove("dw-open");
      }
      var p = g.mode === "open" ? dx / W() : 1 + dx / W(); p = Math.max(0, Math.min(1, p)); g.p = p;
      mw.style.setProperty("--p", p); if (e.cancelable) e.preventDefault();
    }, { passive: false });
    function end() {
      if (!g) return; var on = g.on, v = g.p > 0.5; g = null; if (!on) return;
      open = !v; setOpen(v);
    }
    d.addEventListener("touchend", end, { passive: true });
    d.addEventListener("touchcancel", end, { passive: true });
  }
  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", boot); else boot();
})();
