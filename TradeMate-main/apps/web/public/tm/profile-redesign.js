/* Profile + User Center redesign: compact, flat and solid (no gradients, glows or shadows).
 * Runs after identity-pass.js and replaces PG.profile / PG.uc only. Every existing data-* hook is kept
 * (data-back, data-pg, data-act, data-f, data-persona-start), so routing, the Persona flow and state
 * behave exactly as before. Page structure the app and its tests rely on is kept as well:
 * .ph header, scrolling .pbody (.idp-cq > .idp-grid | .idp-ucg), and on Profile an anchored .pfoot
 * that holds the Alpha mode switch. On phones both pages sit transparently on top of the same animated
 * #bg canvas as the main page. All styles are scoped to these two pages (pf2-*, ucx-*). */
(function () {
  "use strict";
  if (window.__tmPf2) return;
  if (typeof PG === "undefined" || typeof st === "undefined" || !PG.profile) return;
  window.__tmPf2 = 1;

  var P = 'html body .pgs[data-id="profile"]', U = 'html body .pgs[data-id="uc"]';
  var CSS = [
    /* ---- background: pages sit on the same animated #bg as the main page (phones) ---- */
    "@media(max-width:899px){",
    "html body #pg .pgs[data-id='profile'],html body #pg .pgs[data-id='uc']{background:transparent!important}",
    "html:has(#pg .pgs[data-id='profile']) :is(#app,#nav,#mwbar),html:has(#pg .pgs[data-id='uc']) :is(#app,#nav,#mwbar){visibility:hidden}",
    "}",
    /* ---- shared top bar ---- */
    "html body .pgs :is(.pf2-bar,.ucx-bar){display:flex;align-items:center;gap:8px;padding:8px 14px;background:transparent;-webkit-backdrop-filter:none;backdrop-filter:none;border:0}",
    ".pf2-sp{flex:1}",
    ".pf2-ib{width:34px;height:34px;display:grid;place-items:center;padding:0;border-radius:10px;border:1px solid var(--line);background:var(--s2);color:var(--txt);cursor:pointer}",
    ".pf2-ib svg{width:17px;height:17px}",
    ".idp-cq :is(.pf2,.ucx).idp-grid,.idp-cq .ucx.idp-ucg{display:grid;grid-template-columns:minmax(0,1fr);align-items:start;gap:10px;max-width:560px;margin:0 auto;padding:2px 14px calc(18px + env(safe-area-inset-bottom,0px));color:var(--txt);font-family:'Hanken Grotesk',system-ui,sans-serif}",
    ".pf2,.pf2 *,.ucx,.ucx *{box-sizing:border-box}",
    ".pf2 button,.ucx button{font-family:inherit;color:inherit;cursor:pointer}",
    ".pf2-card{background:var(--s2);border:1px solid var(--line);border-radius:16px;padding:14px}",
    ".pf2-eye{font:500 9.5px/1 'DM Mono',monospace;letter-spacing:.16em;text-transform:uppercase;color:var(--mut)}",
    /* ---- identity pass (flip card) ---- */
    ".idp-cq .pf2-pass.idp-c3{perspective:1200px;width:100%;max-width:none;margin:0;aspect-ratio:auto}",
    ".pf2-ci{min-height:214px}",
    ".pf2-cf,.pf2-cb{min-height:214px;padding:12px 14px 16px;border-radius:18px;background:var(--s2);border:1px solid color-mix(in srgb,var(--am) 26%,var(--line))}",
    ".pf2-cb{display:none}",
    ".pf2-pass.flip .pf2-cf{display:none}.pf2-pass.flip .pf2-cb{display:block}",
    ".pf2-top{display:flex;align-items:center;justify-content:space-between;gap:8px}",
    ".pf2-flipb{height:30px;padding:0 11px;border-radius:999px;border:1px solid var(--line);background:var(--s3);font:700 12px 'Hanken Grotesk',sans-serif;display:inline-flex;align-items:center;gap:6px}",
    ".pf2-flipb svg{width:13px;height:13px}",
    ".pf2-id{display:grid;justify-items:center;gap:7px;margin-top:10px;text-align:center}",
    ".pf2-av{width:64px;height:64px;padding:0;border:0;border-radius:20px;background:none;overflow:hidden;outline:2px solid var(--am);outline-offset:2px;display:block}",
    ".pf2-av .big{position:relative;display:grid!important;place-items:center;margin:0!important;width:100%!important;height:100%!important;border-radius:0!important;box-shadow:none}",
    ".pf2-av .big svg{position:absolute;inset:0;width:100%;height:100%;display:block}",
    ".pf2-nm{margin:4px 0 0;font:800 22px/1.1 'Bricolage Grotesque','Hanken Grotesk',sans-serif;letter-spacing:-.015em;word-break:break-word;color:var(--txt)}",
    ".pf2-meta{display:flex;flex-wrap:wrap;justify-content:center;gap:7px}",
    ".pf2-pill{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 11px;border-radius:999px;border:1px solid var(--line);background:var(--s3);font:700 12.5px 'Hanken Grotesk',sans-serif}",
    ".pf2-pill svg{width:13px;height:13px}",
    ".pf2-pill.bad{border-color:color-mix(in srgb,var(--dn) 45%,var(--line));background:color-mix(in srgb,var(--dn) 12%,var(--s2));color:var(--dn)}",
    ".pf2-pill.ok{border-color:color-mix(in srgb,var(--up) 45%,var(--line));background:color-mix(in srgb,var(--up) 12%,var(--s2));color:var(--up)}",
    ".pf2-tiles{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px}",
    ".pf2-tile{display:flex;align-items:center;gap:9px;min-height:54px;padding:0 10px;border-radius:12px;border:1px solid var(--line);background:var(--s3);text-align:left;font:700 12.5px 'Hanken Grotesk',sans-serif}",
    ".pf2-tile svg{flex:none;width:18px;height:18px;color:var(--am)}",
    ".pf2-tile small{display:block;margin-top:2px;color:var(--mut);font:600 11px 'Hanken Grotesk',sans-serif}",
    /* ---- verification ---- */
    ".pf2-vh{display:grid;grid-template-columns:36px minmax(0,1fr) auto;grid-template-areas:'ico eye tag' 'ico ttl ttl';column-gap:10px;row-gap:3px;align-items:center}",
    ".pf2-vh>.pf2-ico{grid-area:ico;align-self:start}",
    ".pf2-vh>.pf2-eye{grid-area:eye}",
    ".pf2-vh>.pf2-tag{grid-area:tag}",
    ".pf2-vh>h2{grid-area:ttl;margin:0;font:800 17px/1.2 'Bricolage Grotesque','Hanken Grotesk',sans-serif;letter-spacing:-.015em;color:var(--txt)}",
    ".pf2-ico{width:36px;height:36px;flex:none;display:grid;place-items:center;border-radius:10px;background:var(--s3);color:var(--am)}",
    ".pf2-ico svg{width:18px;height:18px}",
    ".pf2-tag{flex:none;display:inline-flex;align-items:center;height:24px;padding:0 9px;border-radius:999px;border:1px solid var(--line);background:var(--s3);color:var(--mut);font:700 11px 'Hanken Grotesk',sans-serif;white-space:nowrap}",
    ".pf2-tag.warn{border-color:color-mix(in srgb,var(--am) 45%,var(--line));color:var(--am)}",
    ".pf2-tag.bad{border-color:color-mix(in srgb,var(--dn) 45%,var(--line));color:var(--dn)}",
    ".pf2-tag.ok{border-color:color-mix(in srgb,var(--up) 45%,var(--line));color:var(--up)}",
    ".pf2-steps{margin:12px 0 0;border-top:1px solid var(--line)}",
    ".pf2-step{display:flex;align-items:center;gap:10px;min-height:44px;border-bottom:1px solid var(--line);font:600 13.5px 'Hanken Grotesk',sans-serif}",
    ".pf2-step>svg{width:18px;height:18px;flex:none;color:var(--mut)}",
    ".pf2-step span{flex:1}",
    ".pf2-step em{display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:var(--up);color:#06130d}",
    ".pf2-step em svg{width:12px;height:12px}",
    ".pf2-cta{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:44px;margin-top:12px;border:0;border-radius:12px;background:var(--am);color:var(--ongrad,#1b1006)!important;font:800 14px 'Hanken Grotesk',sans-serif}",
    ".pf2-cta svg{width:16px;height:16px}",
    ".pf2-cta[disabled]{background:var(--s3);color:var(--up)!important;cursor:default}",
    ".pf2-note{display:flex;align-items:flex-start;gap:8px;margin-top:10px;color:var(--mut);font:500 11px/1.4 'Hanken Grotesk',sans-serif}",
    ".pf2-note svg{width:13px;height:13px;flex:none;margin-top:1px;color:var(--mut)}",
    ".pf2-note small{font-size:10.5px}",
    /* ---- recently used ---- */
    ".pf2-sec{margin:6px 2px -4px}",
    ".pf2-rc{display:flex;flex-wrap:wrap;gap:7px}",
    ".pf2-chip{display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 12px;border-radius:11px;border:1px solid var(--line);background:var(--s2);font:600 12.5px 'Hanken Grotesk',sans-serif}",
    ".pf2-chip svg{width:15px;height:15px;color:var(--am)}",
    /* ---- anchored footer (Profile): Alpha mode + About us ---- */
    P + " .pfoot.pf2-foot{display:flex;align-items:stretch;gap:8px;padding:8px 14px calc(8px + env(safe-area-inset-bottom,0px));background:transparent;border-top:1px solid var(--line)}",
    ".pf2-fb{flex:1 1 0;min-width:0;display:flex;align-items:center;gap:7px;height:46px;padding:0 10px;border-radius:12px;border:1px solid var(--line);background:var(--s2);color:var(--txt);font:700 13px 'Hanken Grotesk',sans-serif;text-align:left;cursor:pointer}",
    ".pf2-fb.alpha{flex:1.7 1 0}",
    ".pf2-fb .t{flex:1;white-space:nowrap}",
    ".pf2-fb>svg{width:16px;height:16px;color:var(--mut)}",
    ".pf2-fb .pf2-ico{width:28px;height:28px;border-radius:8px}",
    ".pf2-fb .pf2-ico svg{width:15px;height:15px}",
    ".pf2-sw{position:relative;flex:none;width:40px;height:24px;border-radius:99px;border:1px solid var(--line);background:var(--s3);transition:background .2s,border-color .2s}",
    ".pf2-sw:after{content:'';position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:var(--mut);transition:transform .2s,background .2s}",
    ".pf2-sw.on{background:color-mix(in srgb,var(--am) 24%,var(--s3));border-color:var(--am)}",
    ".pf2-sw.on:after{transform:translateX(16px);background:var(--am)}",
    /* ---- User Center ---- */
    ".ucx-t{flex:1;min-width:0;margin:0 0 0 4px}",
    ".ucx-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3px;margin:2px 14px 10px;padding:3px;background:var(--s2);border:1px solid var(--line);border-radius:12px}",
    ".ucx-tab{height:34px;border:0;border-radius:9px;background:none;color:var(--mut);font:700 13px 'Hanken Grotesk',sans-serif;text-align:center;cursor:pointer}",
    ".ucx-tab.on{background:var(--s3);color:var(--am)}",
    ".ucx .idp-sec{padding:10px 12px;gap:10px;border-radius:14px;background:var(--s2);box-shadow:none}",
    ".ucx .idp-sec .idp-ico{width:32px;height:32px;border-radius:9px;background:var(--s3)}",
    ".ucx .idp-sl1{font-size:13px}.ucx .idp-sl3{font-size:11.5px}",
    ".ucx-list{background:var(--s2);border:1px solid var(--line);border-radius:16px;overflow:hidden}",
    ".ucx-list .lr{display:flex;align-items:center;gap:12px;width:100%;min-height:50px;padding:0 14px;margin:0;border:0;border-bottom:1px solid var(--line);border-radius:0;background:none;color:var(--txt);font:600 14px 'Hanken Grotesk',sans-serif;text-align:left}",
    ".ucx-list>:last-child{border-bottom:0}",
    ".ucx-list .lr .lic{width:32px;height:32px;flex:none;border-radius:9px;background:var(--s3)!important;border:0!important;box-shadow:none!important;color:var(--am)!important}",
    ".ucx-list .lr .lic svg{width:17px;height:17px}",
    ".ucx-list .lr>span.t{flex:1;min-width:0}",
    ".ucx-list .lr em{font:600 12.5px 'Hanken Grotesk',sans-serif;font-style:normal;color:var(--mut);white-space:nowrap}",
    ".ucx-list .sec{padding:12px 14px 6px;margin:0;border-bottom:1px solid var(--line);font:500 9.5px 'DM Mono',monospace;letter-spacing:.16em;color:var(--mut)}",
    ".ucx-out{width:100%;height:44px;border-radius:12px;border:1px solid var(--line);background:var(--s2);color:var(--txt);font:700 14px 'Hanken Grotesk',sans-serif}",
    "@media(prefers-reduced-motion:reduce){.pf2-sw,.pf2-sw:after{transition:none}}"
  ].join("\n");
  var sty = document.createElement("style");
  sty.id = "tm-profile2-css";
  sty.textContent = CSS;
  document.head.appendChild(sty);

  var flipped = false, flipTimer = 0;

  function isVerified() { return typeof idvVerified === "function" && !!idvVerified(); }

  function passHTML() {
    var m = st.me, ok = isVerified();
    var flipBtn = '<button class="pf2-flipb" data-pf-flip aria-label="Flip the pass">Flip ' + ic("swap") + "</button>";
    var shortcuts = [["Card", "TradeMate Card", "Join waitlist", "card"], ["Rewards", "Rewards Hub", "Check now", "gift"], ["Contracts", "Contracts", "View all", "box"], ["Referral", "Invite Friends", "Invite now", "users"]];
    return '<div class="pf2-pass idp-c3' + (flipped ? " flip" : "") + '"><div class="pf2-ci">' +
      '<div class="pf2-cf"><div class="pf2-top"><span class="pf2-eye">TradeMate · Identity pass</span>' + flipBtn + "</div>" +
      '<div class="pf2-id"><button class="pf2-av" data-pg="avatar" aria-label="Change profile picture">' + avHTML(64, 20) + "</button>" +
      '<h1 class="pf2-nm">' + esc(m.nick) + "</h1>" +
      '<div class="pf2-meta"><span class="pf2-pill ' + (ok ? "ok" : "bad") + '" data-pg="kycinfo" role="button" tabindex="0">' + (ok ? "Verified" : "Not verified") + "</span>" +
      '<button class="pf2-pill" data-act="copy" data-arg="' + m.uid + '" aria-label="Copy UID">UID ' + esc(m.uid) + ic("copy") + "</button></div></div></div>" +
      '<div class="pf2-cb"><div class="pf2-top"><span class="pf2-eye">Shortcuts</span>' + flipBtn + '</div><div class="pf2-tiles">' +
      shortcuts.map(function (x) { return '<button class="pf2-tile" data-f="' + x[0] + '">' + ic(x[3]) + "<span>" + x[1] + "<small>" + x[2] + "</small></span></button>"; }).join("") +
      "</div></div></div></div>";
  }

  function verifyHTML() {
    var ok = isVerified();
    var status = window.__tmPersonaStatus || { status: "not_started", verified: false };
    var done = ok || !!status.verified;
    var active = ["pending", "in_progress", "submitted", "review"].indexOf(status.status) >= 0;
    var failed = ["failed", "rejected", "needs_retry", "action_required"].indexOf(status.status) >= 0;
    var label = done ? "Verified" : active ? "In review" : failed ? "Action required" : "Not verified";
    var tone = done ? "ok" : failed ? "bad" : active ? "warn" : "";
    var cta = done
      ? '<button class="pf2-cta" type="button" disabled>' + ic("check") + " Identity verified</button>"
      : '<button class="pf2-cta" type="button" data-persona-start>' + (active ? "Check verification status" : failed ? "Retry verification" : "Start verification") + ic("right") + "</button>";
    var steps = [["person", "Personal details"], ["id", "Identity document"], ["cam", "Selfie check"]];
    return '<section class="pf2-card"><div class="pf2-vh"><span class="pf2-ico">' + ic("shield") + '</span><div class="pf2-eye">Account trust</div><span class="pf2-tag ' + tone + '">' + label + '</span><h2>Identity verification</h2></div>' +
      '<div class="pf2-steps">' + steps.map(function (s) { return '<div class="pf2-step">' + ic(s[0]) + "<span>" + s[1] + "</span>" + (done ? "<em>" + ic("check") + "</em>" : "") + "</div>"; }).join("") + "</div>" +
      '<div class="pf2-vfoot">' + cta + '<div class="pf2-note">' + ic("lock") + '<span>Secure verification powered by Persona<br><small>Your details are handled securely and used for verification.</small></span></div></div></section>';
  }

  function recentHTML(alpha) {
    var chips = (st.recent || []).filter(function (x) { return "More" !== x && (alpha || "Add Contract" !== x); }).map(function (x) {
      var f = FG.reduce(function (a, b) { return a.concat(b[1]); }, []).filter(function (y) { return y[0] === x; })[0] || ["", "more"];
      return '<button class="pf2-chip" data-f="' + x + '">' + ic(f[1]) + x + "</button>";
    }).join("");
    return chips ? '<div class="pf2-eye pf2-sec">Recently used</div><div class="pf2-rc">' + chips + "</div>" : "";
  }

  function footerHTML(alpha) {
    return '<button class="pf2-fb alpha" data-act="mode" role="switch" aria-checked="' + alpha + '"><span class="pf2-ico">' + ic("swap") + '</span><span class="t">Alpha mode</span><i class="pf2-sw' + (alpha ? " on" : "") + '"></i></button>' +
      '<button class="pf2-fb" data-pg="about"><span class="t">About us</span>' + ic("chev") + "</button>";
  }

  PG.profile = function () {
    var alpha = "Seller" === st.mode;
    return '<header class="ph pf2-bar"><button class="pf2-ib" data-back aria-label="Back">' + ic("left") + '</button><span class="pf2-sp"></span>' +
      '<button class="pf2-ib" data-pg="support" aria-label="Support">' + ic("headset") + '</button><button class="pf2-ib" data-act="uc" data-arg="My info" aria-label="User Center">' + ic("settings") + "</button></header>" +
      '<div class="pbody"><div class="idp-cq"><div class="idp-grid pf2">' + passHTML() + verifyHTML() + recentHTML(alpha) + '</div></div></div>' +
      '<div class="pfoot pf2-foot">' + footerHTML(alpha) + "</div>";
  };

  /* ---- User Center: same rows and handlers as before, new header, tabs and card ---- */
  var prevUC = PG.uc;
  if (typeof prevUC === "function") {
    PG.uc = function () {
      var h = prevUC.apply(this, arguments);
      try {
        var box = document.createElement("div");
        box.innerHTML = h;
        var list = box.querySelector(".idp-list"), tabsEl = box.querySelector(".uc-tabs"), sec = box.querySelector(".idp-sec");
        if (!list || !tabsEl || !box.querySelector('[data-pg="logout"]')) return h;
        var names = ["My info", "Preference", "General"], on = tabsEl.querySelector("button.on");
        var cur = (on && on.getAttribute("data-arg")) || st.uc || names[0];
        var tabs = names.map(function (n) {
          return '<button class="ucx-tab' + (n === cur ? " on" : "") + '" role="tab" aria-selected="' + (n === cur) + '" data-act="uc" data-arg="' + n + '">' + n + "</button>";
        }).join("");
        return '<header class="ph ucx-bar"><button class="pf2-ib" data-back aria-label="Back">' + ic("left") + '</button><h2 class="ucx-t">User Center</h2>' +
          '<button class="pf2-ib" data-pg="theme" aria-label="Theme">' + ic("moon") + '</button><button class="pf2-ib" data-pg="lang" aria-label="Language">' + ic("globe") + "</button></header>" +
          '<div class="ucx-tabs" role="tablist">' + tabs + "</div>" +
          '<div class="pbody"><div class="idp-cq"><div class="idp-ucg ucx">' +
          (cur === names[0] ? passHTML() + (sec ? sec.outerHTML : "") : "") +
          '<div class="ucx-list">' + list.innerHTML + "</div>" +
          '<button class="ucx-out" data-pg="logout">Log Out</button></div></div></div>';
      } catch (x) { return h; }
    };
  }

  function turn(c, v) {
    var ci = c.querySelector(".pf2-ci"), calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!ci || !ci.animate || calm || c.classList.contains("flip") === v) { c.classList.toggle("flip", v); return; }
    var a = ci.animate([{ transform: "rotateY(0deg)" }, { transform: "rotateY(90deg)" }], { duration: 200, easing: "ease-in" });
    a.onfinish = function () {
      c.classList.toggle("flip", v);
      ci.animate([{ transform: "rotateY(-90deg)" }, { transform: "rotateY(0deg)" }], { duration: 200, easing: "ease-out" });
    };
  }
  function setFlip(v) {
    flipped = v;
    var all = document.querySelectorAll(".pf2-pass");
    for (var i = 0; i < all.length; i++) turn(all[i], v);
    clearTimeout(flipTimer);
    if (v) flipTimer = setTimeout(function () { setFlip(false); }, 20000);
  }
  document.addEventListener("click", function (ev) {
    var t = ev.target;
    if (t && t.closest && t.closest("[data-pf-flip]")) setFlip(!flipped);
  }, true);
  ["pointerdown", "keydown", "scroll", "touchstart"].forEach(function (n) {
    document.addEventListener(n, function () {
      if (!flipped) return;
      clearTimeout(flipTimer);
      flipTimer = setTimeout(function () { setFlip(false); }, 20000);
    }, { capture: true, passive: true });
  });

  try { drawPage(); } catch (x) {}
})();
