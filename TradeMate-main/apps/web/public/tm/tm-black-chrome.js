/* Dark theme: keep the browser chrome (iOS status bar / top and bottom bars)
   true black. The app sets <meta name="theme-color"> from TM_THEMES.dark.bg
   (#05070a, navy) every time the theme is applied, which tints the system
   bars. This forces black while the dark theme is active and leaves the
   light and purple themes alone. */
(function () {
  'use strict';
  var BLACK = '#000000';

  function isDark() {
    return document.documentElement.getAttribute('data-theme') === 'dark';
  }

  function fixConfig() {
    var c = window.TM_MARKET_CONFIG;
    if (c && c.TM_THEMES && c.TM_THEMES.dark && c.TM_THEMES.dark.bg !== BLACK) {
      c.TM_THEMES.dark.bg = BLACK;
    }
  }

  function apply() {
    fixConfig();
    if (!isDark()) return;
    var tc = document.querySelector('meta[name="theme-color"]');
    if (!tc) {
      tc = document.createElement('meta');
      tc.setAttribute('name', 'theme-color');
      document.head.appendChild(tc);
    }
    if (tc.getAttribute('content') !== BLACK) tc.setAttribute('content', BLACK);
  }

  apply();
  new MutationObserver(apply).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  new MutationObserver(apply).observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ['content'] });
})();
