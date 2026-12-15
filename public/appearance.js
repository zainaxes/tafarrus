// Run in the head before styles are painted, including in packaged webviews.
// The application can still change theme in memory when storage is unavailable.
(() => {
  const key = 'taffarus_theme_mode';
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');
  let button;
  function apply(dark) {
    root.dataset.theme = dark ? 'dark' : 'light';
    root.style.colorScheme = root.dataset.theme;
    if (meta) meta.content = dark ? '#0F0F10' : '#F4F4F2';
    if (button) {
      button.title = dark ? 'Switch to light theme' : 'Switch to dark theme';
      button.setAttribute('aria-label', button.title);
    }
  }

  function restore() {
    let dark;
    try {
      dark = localStorage.getItem(key) === 'dark';
    } catch {
      if (root.dataset.theme) return;
      dark = false;
    }
    apply(dark);
  }

  // Static documents work without the React bundle or JavaScript.
  if (document.currentScript?.hasAttribute('data-document')) {
    document.addEventListener('DOMContentLoaded', () => {
      button = document.querySelector('button.theme');
      if (!button) return;
      apply(root.dataset.theme === 'dark');
      button.addEventListener('click', () => {
        apply(root.dataset.theme !== 'dark');
        try { localStorage.setItem(key, root.dataset.theme); } catch { /* This visit only. */ }
      });
      button.hidden = false;
    }, { once: true });
  }

  restore();
  window.addEventListener('storage', (event) => {
    if ((event.key === key || event.key === null) && event.storageArea === localStorage) restore();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) restore();
  });
})();
