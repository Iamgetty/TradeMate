/* Profile page redesign: calm, flat and solid (no gradients, glows or shadows).
 * Runs after identity-pass.js and replaces PG.profile only. It keeps every existing data-* hook
 * (data-back, data-pg, data-act, data-f, data-persona-start), so routing, the Persona flow and
 * state behave exactly as before. It keeps the page structure the app and its tests rely on:
 * .ph header, scrolling .pbody (.idp-cq > .idp-grid > .idp-c3 pass) and an anchored .pfoot that
 * holds the Alpha mode switch. All styles are scoped to the profile page (pf2-*). */
(function () {
  "use strict";
  if (window.__tmPf2) return;
  if (typeof PG === "undefined" || typeof st === "undefined" || !PG.profile) return;
  window.__tmPf2 = 1;

  var BG = "var(--sbbg,var(--navbg,#0a0f16))";
  var CSS = [
    'html body .pgs[data-id="profile"]{background:' + BG + '}',
    'html body .pgs[data-id="profile"] .ph.pf2-bar{display:flex;align-items:center;gap:8px;padding:12px 16px;background:' + BG + ';-webkit-backdrop-filter:none;backdrop-filter:none;border:0}',
    ".pf2-sp{flex:1}",
    ".pf2-ib{width:42px;height:42px;display:grid;place-items:center;padding:0;border-radius:13px;border:1px solid var(--line);background:var(--s2);color:var(--txt);cursor:pointer}",
    ".pf2-ib svg{width:20px;height:20px}",
    ".idp-cq .pf2.idp-grid{display:grid;grid-template-columns:minmax(0,1fr);align-items:start;gap:12px;max-width:560px;margin:0 auto;padding:4px 16px 24px;color:var(--txt);font-family:'Hanken Grotesk',system-ui,sans-serif}",
    ".pf2,.pf2 *{box-sizing:border-box}",
    ".pf2 button{font-family:inherit;color:inherit;cursor:pointer}",
    ".pf2-card{background:var(--s2);border:1px solid var(--line);border-radius:22px;padding:18px}",
    ".pf2-eye{font:500 10.5px/1 'DM Mono',monospace;letter-spacing:.18em;text-transform:uppercase;color:var(--mut)}",
    /* identity pass (flip card) */
    ".idp-cq .pf2-pass.idp-c3{perspective:1200px;width:100%;max-width:none;margin:0;aspect-ratio:auto}",
    ".pf2-ci{min-height:300px}",
    ".pf2-cf,.pf2-cb{min-height:300px;padding:16px 16px 22px;border-radius:26px;background:var(--s2);border:1px solid color-mix(in srgb,var(--am) 32%,var(--line))}",
    ".pf2-cb{display:none}",
    ".pf2-pass.flip .pf2-cf{display:none}.pf2-pass.flip .pf2-cb{display:block}",
    ".pf2-top{display:flex;align-items:center;justify-content:space-between;gap:8px}",
    ".pf2-flipb{height:36px;padding:0 14px;border-radius:999px;border:1px solid var(--line);background:var(--s3);font:700 13px 'Hanken Grotesk',sans-serif;display:inline-flex;align-items:center;gap:7px}",
    ".pf2-flipb svg{width:15px;height:15px}",
    ".pf2-id{display:grid;justify-items:center;gap:12px;margin-top:14px;text-align:center}",
    ".pf2-av{width:92px;height:92px;padding:0;border:0;border-radius:28px;background:none;overflow:hidden;outline:3px solid var(--am);outline-offset:3px;display:block}",
    ".pf2-av .big{position:relative;display:grid!important;place-items:center;margin:0!important;width:100%!important;height:100%!important;border-radius:0!important;box-shadow:none}",
    ".pf2-av .big svg{position:absolute;inset:0;width:100%;height:100%;display:block}",
    ".pf2-nm{margin:8px 0 0;font:800 34px/1.05 'Bricolage Grotesque','Hanken Grotesk',sans-serif;letter-spacing:-.02em;word-break:break-word;color:var(--txt)}",
    ".pf2-meta{display:flex;flex-wrap:wrap;justify-content:center;gap:8px}",
    ".pf2-pill{display:inline-flex;align-items:center;gap:7px;height:38px;padding:0 14px;border-radius:999px;border:1px solid var(--line);background:var(--s3);font:700 14px 'Hanken Grotesk',sans-serif}",
    ".pf2-pill svg{width:15px;height:15px}",
    ".pf2-pill.bad{border-color:color-mix(in srgb,var(--dn) 45%,var(--line));background:color-mix(in srgb,var(--dn) 12%,var(--s2));color:var(--dn)}",
    ".pf2-pill.ok{border-color:color-mix(in srgb,var(--up) 45%,var(--line));background:color-mix(in srgb,var(--up) 12%,var(--s2));color:var(--up)}",
    ".pf2-tiles{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:18px}",
    ".pf2-tile{display:flex;align-items:center;gap:10px;min-height:70px;padding:0 12px;border-radius:16px;border:1px solid var(--line);background:var(--s3);text-align:left;font:700 14px 'Hanken Grotesk',sans-serif}",
    ".pf2-tile svg{flex:none;width:20px;height:20px;color:var(--am)}",
    ".pf2-tile small{display:block;margin-top:2px;color:var(--mut);font:600 12px 'Hanken Grotesk',sans-serif}",
    /* verification */
    ".pf2-vh{display:grid;grid-template-columns:44px minmax(0,1fr) auto;grid-template-areas:'ico eye tag' 'ico ttl ttl';column-gap:12px;row-gap:6px;align-items:center}",
    ".pf2-vh>.pf2-ico{grid-area:ico;align-self:start}",
    ".pf2-vh>.pf2-eye{grid-area:eye;color:var(--am)}",
    ".pf2-vh>.pf2-tag{grid-area:tag}",
    ".pf2-vh>h2{grid-area:ttl;margin:0;font:800 21px/1.15 'Bricolage Grotesque','Hanken Grotesk',sans-serif;letter-spacing:-.02em;color:var(--txt)}",
    ".pf2-ico{width:44px;height:44px;flex:none;display:grid;place-items:center;border-radius:13px;background:var(--s3);color:var(--am)}",
    ".pf2-ico svg{width:21px;height:21px}",
    ".pf2-tag{flex:none;display:inline-flex;align-items:center;height:30px;padding:0 11px;border-radius:999px;border:1px solid var(--line);background:var(--s3);color:var(--mut);font:700 12px 'Hanken Grotesk',sans-serif;white-space:nowrap}",
    ".pf2-tag.warn{border-color:color-mix(in srgb,var(--am) 45%,var(--line));color:var(--am)}",
    ".pf2-tag.bad{border-color:color-mix(in srgb,var(--dn) 45%,var(--line));color:var(--dn)}",
    ".pf2-tag.ok{border-color:color-mix(in srgb,var(--up) 45%,var(--line));color:var(--up)}",
    ".pf2-steps{margin:16px 0 0;border-top:1px solid var(--line)}",
    ".pf2-step{display:flex;align-items:center;gap:12px;min-height:54px;border-bottom:1px solid var(--line);font:600 15px 'Hanken Grotesk',sans-serif}",
    ".pf2-step>svg{width:20px;height:20px;flex:none;color:var(--mut)}",
    ".pf2-step span{flex:1}",
    ".pf2-step em{display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:var(--up);color:#06130d}",
    ".pf2-step em svg{width:13px;height:13px}",
    ".pf2-cta{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:52px;margin-top:16px;border:0;border-radius:14px;background:var(--am);color:var(--ongrad,#1b1006)!important;font:800 15px 'Hanken Grotesk',sans-serif}",
    ".pf2-cta svg{width:18px;height:18px}",
    ".pf2-cta[disabled]{background:var(--s3);color:var(--up)!important;cursor:default}",
    ".pf2-note{display:flex;align-items:flex-start;gap:10px;margin-top:14px;color:var(--mut);font:500 12px/1.45 'Hanken Grotesk',sans-serif}",
    ".pf2-note svg{width:15px;height:15px;flex:none;margin-top:1px;color:var(--mut)}",
    ".pf2-note small{font-size:11.5px}",
    /* recent + settings */
    ".pf2-sec{margin:10px 2px -2px}",
    ".pf2-rc{display:flex;flex-wrap:wrap;gap:8px}",
    ".pf2-chip{display:inline-flex;align-items:center;gap:8px;height:42px;padding:0 14px;border-radius:14px;border:1px solid var(--line);background:var(--s2);font:600 14px 'Hanken Grotesk',sans-serif}",
    ".pf2-chip svg{width:16px;height:16px;color:var(--am)}",
    'html body .pgs[data-id="profile"] .pfoot.pf2-foot{display:flex;align-items:stretch;gap:10px;padding:10px 16px calc(10px + env(safe-area-inset-bottom,0px));background:' + BG + ';border-top:1px solid var(--line)}',
    ".pf2-fb{flex:1 1 0;min-width:0;display:flex;align-items:center;gap:8px;height:54px;padding:0 12px;border-radius:16px;border:1px solid var(--line);background:var(--s2);color:var(--txt);font:700 14px 'Hanken Grotesk',sans-serif;text-align:left;cursor:pointer}",
    ".pf2-fb.alpha{flex:1.7 1 0}",
    ".pf2-fb .t{flex:1;white-space:nowrap}",
    ".pf2-fb>svg{width:18px;height:18px;color:var(--mut)}",
    ".pf2-fb .pf2-ico{width:30px;height:30px;border-radius:10px}",
    ".pf2-fb .pf2-ico svg{width:16px;height:16px}",
    ".pf2-sw{position:relative;flex:none;width:46px;height:28px;border-radius:99px;border:1px solid var(--line);background:var(--s3);transition:background .2s,border-color .2s}",
    ".pf2-sw:after{content:'';position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:var(--mut);transition:transform .2s,background .2s}",
    ".pf2-sw.on{background:color-mix(in srgb,var(--am) 24%,var(--s3));border-color:var(--am)}",
    ".pf2-sw.on:after{transform:translateX(18px);background:var(--am)}",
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
      '<div class="pf2-id"><button class="pf2-av" data-pg="avatar" aria-label="Change profile picture">' + avHTML(92, 28) + "</button>" +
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
