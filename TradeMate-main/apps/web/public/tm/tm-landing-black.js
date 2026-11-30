/* Landing page: true-black background.
   The landing overlay (#lp) renders inside a shadow root, so page-level CSS
   can't reach it. This injects a small override stylesheet into that shadow
   root (and re-injects it if the landing re-renders). Nothing in app.js is
   changed, and the landing's own animations are untouched. */
(function () {
  'use strict';
  var CSS =
    '.sc{background:radial-gradient(60% 30% at 90% 0,#2a1a0c,transparent 70%),#000000!important;' +
    '--s1:#0a0a0a!important;--s2:#121212!important;--line:#1f1f1f!important}' +
    ":host([data-env='desktop']) nav{background:#000000eb!important}";

  function inject(root) {
    if (!root || root.querySelector('style[data-tm-black]')) return;
    var s = document.createElement('style');
    s.setAttribute('data-tm-black', '1');
    s.textContent = CSS;
    root.appendChild(s);
  }

  var watching = null;
  function attach() {
    var host = document.getElementById('lp');
    var root = host && host.shadowRoot;
    if (!root) return;
    inject(root);
    if (watching === root) return;
    watching = root;
    new MutationObserver(function () { inject(root); }).observe(root, { childList: true });
  }

  attach();
  new MutationObserver(attach).observe(document.documentElement, { childList: true, subtree: true });
})();
