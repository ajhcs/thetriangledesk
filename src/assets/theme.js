(() => {
  const key = 'triangle-desk-theme';
  let preference = 'system';

  try {
    const stored = localStorage.getItem(key);
    if (stored === 'light' || stored === 'dark') preference = stored;
  } catch {
    // A blocked storage policy still allows theme changes for the current page.
  }

  const apply = () => {
    if (preference === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = preference;
  };
  apply();

  document.addEventListener('DOMContentLoaded', () => {
    const control = document.querySelector('.theme-control');
    const buttons = [...control.querySelectorAll('[data-theme-choice]')];
    const sync = () => {
      for (const button of buttons) {
        button.setAttribute('aria-pressed', String(button.dataset.themeChoice === preference));
      }
    };
    for (const button of buttons) {
      button.addEventListener('click', () => {
        preference = button.dataset.themeChoice;
        try {
          localStorage.setItem(key, preference);
        } catch {
          // Keep the current choice in memory.
        }
        apply();
        sync();
      });
    }
    sync();
    control.hidden = false;
  }, { once: true });
})();
