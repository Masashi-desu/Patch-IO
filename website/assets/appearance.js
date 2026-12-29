// Runs before the stylesheet so a saved preference is applied on the first paint.
(() => {
  const key = 'patch-io:site-theme';
  const system = matchMedia('(prefers-color-scheme: dark)');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;
  const color = document.querySelector('meta[name="theme-color"]');
  let preference = 'auto';
  let fade;

  function currentTheme() {
    return preference === 'auto' ? (system.matches ? 'dark' : 'light') : preference;
  }
  function apply() {
    const theme = currentTheme();
    root.dataset.theme = theme;
    color.content = theme === 'dark' ? '#14151b' : '#ffffff';
    for (const button of document.querySelectorAll('.theme-pill button')) {
      button.setAttribute('aria-pressed', String(button.dataset.theme === theme));
    }
  }
  function changeTheme() {
    if (currentTheme() === root.dataset.theme || reducedMotion.matches || document.hidden || !document.startViewTransition) {
      apply();
      return;
    }
    // Keep the slide reserved for page navigation. Re-read the latest choice
    // in the callback if the user switches twice before the next paint.
    root.classList.add('theme-fade');
    const transition = document.startViewTransition(apply);
    fade = transition;
    transition.finished.finally(() => {
      if (fade !== transition) return;
      root.classList.remove('theme-fade');
      fade = null;
    });
  }
  function restore(animate = false) {
    try {
      const value = localStorage.getItem(key);
      preference = value === 'dark' || value === 'light' ? value : 'auto';
    } catch { /* A private or local window may deny storage. */ }
    if (animate) changeTheme();
    else apply();
  }

  restore();
  // Defer the first fragment jump until site.js can scroll from the top.
  // Only fresh navigations need this. Keep history traversal and reloads native.
  const entry = performance.getEntriesByType('navigation')[0];
  const fragment = location.hash;
  if (entry?.type === 'navigate' && /^#[-\w]+$/.test(fragment) && !reducedMotion.matches) {
    try {
      history.replaceState(history.state,'',location.href.split('#')[0]);
      addEventListener('pageshow', () => {
        if (!location.hash) history.replaceState(history.state,'',fragment);
      }, {once:true});
    } catch { /* Keep the native jump when the browser restricts history access. */ }
  }

  // Local files and older browsers may navigate without a native view transition.
  // Keep links, browser history, scroll restoration and the back/forward cache intact.
  const guideFlag = 'patch-io:from-guide';
  let restored = false;
  addEventListener('onpagereveal' in window ? 'pagereveal' : 'pageshow', event => {
    let fromGuide = document.referrer.includes('/guide/');
    if (location.protocol === 'file:') {
      // Local WebKit omits the referrer, even when following a guide's home link.
      try {
        fromGuide = sessionStorage.getItem(guideFlag) === '1';
        sessionStorage.removeItem(guideFlag);
      } catch { /* A blocked store must not interfere with navigation. */ }
    }
    if (event.viewTransition) return;
    const returning = restored || entry?.type === 'back_forward' || fromGuide;
    root.classList.add(returning ? 'page-return' : 'page-entry');
  });
  addEventListener('pagehide', () => {
    restored = true;
    root.classList.remove('page-entry','page-return','theme-fade');
    if (location.protocol === 'file:' && document.body.classList.contains('docs')) {
      try { sessionStorage.setItem(guideFlag,'1'); } catch { /* Optional hint only. */ }
    }
  });

  system.addEventListener('change', () => {
    if (preference === 'auto') changeTheme();
  });
  addEventListener('storage', event => {
    if (event.key === key || event.key === null) restore(true);
  });
  addEventListener('pageshow', event => {
    if (event.persisted) restore();
  });
  document.addEventListener('DOMContentLoaded', () => {
    apply();
    document.querySelector('.theme-pill').addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      preference = button.dataset.theme;
      changeTheme();
      try {
        localStorage.setItem(key, preference);
      } catch { /* Keep the choice active for this page. */ }
    });
  });
})();
