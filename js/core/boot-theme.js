// foh-opening/js/core/boot-theme.js
// Synchronous pre-paint theme & RTL bootstrap (eliminates white LTR FOUC under strict CSP).
(function () {
  'use strict';
  try {
    var root = document.documentElement;
    var theme = localStorage.getItem('foh-opening.theme');
    var isDark = theme === 'dark';
    root.classList.toggle('dark', isDark);
    var lang = localStorage.getItem('foh-opening.lang');
    if (lang === 'ar' || lang === 'en') {
      root.lang = lang;
      root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isDark ? '#111822' : '#1d2733');
  } catch (err) {
    /* Private browsing or restricted storage: fall back to default light/en theme */
  }
})();
