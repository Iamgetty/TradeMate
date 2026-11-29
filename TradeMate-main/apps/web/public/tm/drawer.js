/*!
 * TradeMate push-style side drawer (ChatGPT-mobile style).
 * Standalone: load AFTER app.js (listed in postAppModules in TradeMateRuntime.tsx).
 * Phones only (<900px): tap the menu button / Home avatar, or swipe right from the left edge, and the
 * main screen slides right as a rounded card while the menu sits underneath. Menu rows reuse the
 * app's own data-f / data-pg attributes, so navigation is handled by app.js. Desktop keeps its sidebar.
 * Does not modify app.js.
 */
(function () {
  "use strict";
  var d = document, root = d.documentElement, tries = 0, mw, dr, sc, open = false;

  function boot() {
    var app = d.getElementById("app"), nav = d.getElementById("nav"), pgEl = d.getElementById("pg");
    if (!app || !nav || !pgEl) { if (tries++ < 100) return setTimeout(boot, 50); return; }
    if (d.getElementById("mw")) return;

    var mq = window.matchMedia("(max-width:899px)");
    mw = d.createElement("div"); mw.id = "mw";
    sc = d.createElement("div"); sc.id = "mwx";
    dr = d.createElement("aside"); dr.id = "drw"; dr.setAttribute("aria-hidden", "true");
    var wrapped = false, obs = null;
    function moveBar() { var b = d.getElementById("mwbar"); if (wrapped && b && b.parentNode !== mw) mw.insertBefore(b, sc); }
    function wrap() {
      if (wrapped) return; wrapped = true;
      app.parentNode.insertBefore(dr, app);
      app.parentNode.insertBefore(mw, app);
      mw.appendChild(app); mw.appendChild(nav); mw.appendChild(pgEl); mw.appendChild(sc);
      moveBar();
      if (!obs) { obs = new MutationObserver(moveBar); obs.observe(d.body, { childList: true }); }
    }
    function unwrap() {
      if (!wrapped) return; wrapped = false;
      if (open) { open = false; root.classList.remove("dw-open", "dw-drag"); mw.classList.remove("dragging"); mw.style.removeProperty("--p"); }
      var b = d.getElementById("mwbar"), parent = mw.parentNode;
      [app, nav, pgEl].concat(b && b.parentNode === mw ? [b] : []).forEach(function (n) { parent.insertBefore(n, mw); });
      if (dr.parentNode) dr.parentNode.removeChild(dr);
      parent.removeChild(mw);
    }
    function sync() { if (mq.matches) wrap(); else unwrap(); }
    sync();
    if (mq.addEventListener) mq.addEventListener("change", sync); else if (mq.addListener) mq.addListener(sync);

    var css = d.createElement("style"); css.id = "tm-drawer-css";
    css.textContent = [
      ":root{--dw:min(82vw,340px)}",
      "#mw{position:fixed;inset:0;overflow:hidden;z-index:1;transition:transform .34s cubic-bezier(.22,.8,.24,1),border-radius .34s cubic-bezier(.22,.8,.24,1),box-shadow .34s}",
      "html.dw-open #mw,#mw.dragging{background:#121214;box-shadow:0 0 0 1px #ffffff17,-22px 0 46px #000c}",
      "html.dw-open #mw{transform:translate3d(var(--dw),0,0);border-radius:34px}",
      "#mw.dragging{transform:translate3d(calc(var(--dw)*var(--p,0)),0,0);border-radius:calc(34px*var(--p,0));transition:none}",
      "#mwx{position:absolute;inset:0;z-index:100;background:#000;opacity:0;pointer-events:none;transition:opacity .34s}",
      "html.dw-open #mwx{opacity:.38;pointer-events:auto}",
      "#mw.dragging #mwx{opacity:calc(.38*var(--p,0));transition:none}",
      "#drw{position:fixed;inset:0;z-index:0;background:#000;visibility:hidden;transition:visibility 0s linear .34s;display:flex;flex-direction:column;width:var(--dw);padding:calc(14px + env(safe-area-inset-top,0px)) 0 calc(14px + env(safe-area-inset-bottom,0px));color:var(--txt,#fff)}",
      "html.dw-open #drw,html.dw-drag #drw{visibility:visible;transition-delay:0s}",
      ".dwh{display:flex;align-items:center;justify-content:space-between;padding:6px 22px 14px}",
      ".dwh b{font:800 28px 'Bricolage Grotesque','Hanken Grotesk',sans-serif;letter-spacing:-.01em}",
      ".dwh button{width:42px;height:42px;display:grid;place-items:center;background:none;border:0;color:inherit;border-radius:50%}",
      "#drw svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}",
      "#drw .psl{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:none;-webkit-overflow-scrolling:touch;padding:4px 12px 12px}",
      ".dwr{width:100%;display:flex;align-items:center;gap:16px;padding:15px 12px;background:none;border:0;color:inherit;font:600 19px 'Hanken Grotesk',sans-serif;text-align:left;border-radius:14px}",
      ".dwr:active{background:#ffffff10}",
      ".dws{height:1px;background:#ffffff1f;margin:12px 12px 10px}",
      ".dwf{display:flex;align-items:center;justify-content:space-between;padding:8px 18px 4px 22px}",
      ".dwn{display:flex;align-items:center;gap:8px;height:52px;padding:0 20px 0 16px;border:0;border-radius:26px;background:var(--grad,#ff9f2e);color:#1b1006;font:800 18px 'Hanken Grotesk',sans-serif}",
      ".dwn svg{width:22px;height:22px;stroke-width:2.2}",
      ".dwa{width:52px;height:52px;border-radius:50%;border:0;padding:0;background:#262628;color:inherit;display:grid;place-items:center;overflow:hidden}",
      ".dwa img{width:100%;height:100%;object-fit:cover;display:block;border-radius:50%}",
      "@media(max-width:899px){#shandle{display:none!important}}"
    ].join("\n");
    d.head.appendChild(css);

    var P = {
      download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
      doc: '<path d="M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5"/>',
      box: '<path d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8"/>',
      swap: '<path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"/>',
      gift: '<path d="M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7S10 3 8 4s0 3 4 3 6-2 4-3-4 3-4 3"/>',
      earn: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M9.5 9.5C9.5 8.5 10.7 8 12 8s2.5.6 2.5 1.7c0 2.3-5 1.3-5 3.6 0 1.1 1.2 1.7 2.5 1.7s2.5-.5 2.5-1.5"/>',
      users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5M16 5a3.5 3.5 0 010 7M18 15c2 .6 3.5 2.2 3.5 5"/>',
      card: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 10h18M7 15h4"/>',
      tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1"/>',
      horn: '<path d="M4 10v4h3l8 5V5L7 10zM18 9a4 4 0 010 6"/>',
      learn: '<path d="M2 9l10-5 10 5-10 5zM6 11.5V16c0 1.5 3 3 6 3s6-1.500 6-3v-4.500"/>',
      help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.500a2.500 2.500 0 115 0c0 1.700-2.500 2-2.500 4M12 17v.5"/>',
      feedback: '<path d="M4 5h16v11H9l-5 4z"/>',
      affiliate: '<circle cx="6" cy="12" r="2.500"/><circle cx="18" cy="6" r="2.500"/><circle cx="18" cy="18" r="2.500"/><path d="M8.300 11l7.400-4M8.300 13l7.400 4"/>',
      settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.500M12 18.500V21M3 12h2.500M18.500 12H21M5.600 5.600l1.800 1.800M16.600 16.600l1.800 1.800M5.600 18.400l1.800-1.800M16.600 7.400l1.800-1.800"/>',
      search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
      plus: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
      person: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>'
    };
    function ic(n) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + P[n] + '</svg>'; }
    var ROWS = [["Deposit","download"],["My orders","doc"],["Cart","box"],["P2P","swap"],["Rewards","gift"],["Earn","earn"],["Referral","users"],["Card","card"],"-",["Promotions","tag"],["Announcements","horn"],["Learn","learn"],["Help Center","help"],["Feedback Hub","feedback"],["Affiliate Programs","affiliate"],["Settings","settings"]];

    function render() {
      var av = d.querySelector("#app .avb img"), a = av ? '<img src="' + av.getAttribute("src") + '" alt="">' : ic("person");
      dr.innerHTML = '<div class="dwh"><b>TradeMate</b><button data-pg="search" aria-label="Search">' + ic("search") + '</button></div>'
        + '<div class="psl">' + ROWS.map(function (r) { return r === "-" ? '<div class="dws"></div>' : '<button class="dwr" data-f="' + r[0] + '">' + ic(r[1]) + '<span>' + r[0] + '</span></button>'; }).join("") + '</div>'
        + '<div class="dwf"><button class="dwn" data-f="Create order">' + ic("plus") + 'Create order</button><button class="dwa" data-pg="profile" aria-label="Profile">' + a + '</button></div>';
    }
    function setOpen(v) {
      mw.classList.remove("dragging"); root.classList.remove("dw-drag"); mw.style.removeProperty("--p");
      if (v && !open) render();
      open = v; root.classList.toggle("dw-open", v); dr.setAttribute("aria-hidden", v ? "false" : "true");
    }
    window.tmDrawer = { open: function () { if (wrapped) setOpen(true); }, close: function () { setOpen(false); }, toggle: function () { setOpen(!open); } };

    /* taps: registered on window (capture) so this runs before app.js's own sidebar toggle */
    window.addEventListener("click", function (e) {
      if (!wrapped) return;
      var t = e.target; if (!t || !t.closest) return;
      if (!open && (t.closest("#mwmenu") || t.closest("#app .avb"))) { e.preventDefault(); e.stopPropagation(); setOpen(true); return; }
      if (!open) return;
      if (t.closest("#mwmenu")) { e.preventDefault(); e.stopPropagation(); setOpen(false); return; }
      if (t.closest("#mwx")) { e.stopPropagation(); setOpen(false); return; }
      if (t.closest("#drw") && t.closest("[data-f],[data-pg]")) setOpen(false);
    }, true);
    d.addEventListener("keydown", function (e) { if (e.key === "Escape" && open) setOpen(false); });

    /* drag: swipe right from the left edge on Home to open, swipe left to close */
    var g = null;
    function W() { return Math.min(window.innerWidth * 0.82, 340); }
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
        g.on = true; mw.classList.add("dragging"); root.classList.add("dw-drag");
        if (g.mode === "open") render(); else root.classList.remove("dw-open");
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
