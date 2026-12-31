(() => {
  const locale = document.documentElement.lang.startsWith('zh') ? 'zh' : 'en';
  const messages = JSON.parse(document.getElementById('i18n-messages').textContent);
  function t(key, ...values) {
    const text = Object.hasOwn(messages, String(key)) ? messages[String(key)] : String(key);
    return text.replace(/\{(\d+)\}/g, (match, index) => index < values.length ? String(values[index]) : match);
  }
  function url(value) {
    return value;
  }
  window.I18n = Object.freeze({locale, t, url});
  document.addEventListener('click', event => {
    const link = event.target.closest('[data-language]');
    if (!link) return;
    const path = location.pathname.replace(/^\/(?:en|zh)(?=\/|$)/, '') || '/';
    link.href = '/' + link.dataset.language + path + location.search + location.hash;
  }, true);
  document.addEventListener('DOMContentLoaded', () => {
    const settings = document.getElementById('nav-settings');
    const toggle = document.getElementById('settings-toggle');
    const panel = document.getElementById('nav-settings-panel');
    if (!settings || !toggle || !panel) return;
    function close() { panel.hidden = true; toggle.setAttribute('aria-expanded', 'false'); }
    toggle.addEventListener('click', () => {
      panel.hidden = !panel.hidden;
      toggle.setAttribute('aria-expanded', String(!panel.hidden));
    });
    document.addEventListener('click', event => { if (!settings.contains(event.target)) close(); });
    settings.addEventListener('focusout', event => { if (!settings.contains(event.relatedTarget)) close(); });
    settings.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !panel.hidden) { event.preventDefault(); close(); toggle.focus(); }
    });
    document.getElementById('menu-toggle')?.addEventListener('click', close);
  });
})();
