
// Menu: bronze / silver / gold
(() => {
  const layers = ['overview', 'model', 'lineage', 'calls', 'bronze', 'silver', 'gold'];
  const show = (name) => {
    for (const sec of document.querySelectorAll('.uj-layer')) sec.hidden = sec.id !== name;
    for (const tab of document.querySelectorAll('.uj-tab')) {
      const on = tab.dataset.layer === name;
      tab.classList.toggle('on', on);
      if (on) tab.setAttribute('aria-current', 'page'); else tab.removeAttribute('aria-current');
    }
  };
  for (const tab of document.querySelectorAll('.uj-tab')) {
    tab.addEventListener('click', () => { show(tab.dataset.layer); dash.setLink(tab.dataset.layer); if (tab.dataset.layer === 'model') requestAnimationFrame(() => dash.draw('starlines')); });
  }
  for (const card of document.querySelectorAll('[data-goto]')) {
    card.addEventListener('click', () => {
      show(card.dataset.goto);
      dash.setLink(card.dataset.goto);
      const root = document.getElementById(card.dataset.goto);
      if (root) root.scrollIntoView({block: 'start'});
    });
  }
  const showStep = (id) => {
    const target = document.querySelector('.uj-stepcard#' + CSS.escape(id) + ', .uj-stepcard[data-group="' + CSS.escape(id) + '"]');
    const scope = target ? target.closest('.uj-layer') : document;
    if (!scope) return;
    for (const card of scope.querySelectorAll('.uj-stepcard')) card.hidden = (card.dataset.group || card.id) !== id;
    for (const b of scope.querySelectorAll('.uj-subtab')) {
      const on = b.dataset.step === id;
      b.classList.toggle('on', on);
      if (on) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    }
  };
  for (const b of document.querySelectorAll('[data-step]')) {
    b.addEventListener('click', () => {
      showStep(b.dataset.step);
      dash.setLink(b.dataset.step);
      const sec = b.closest('.uj-layer');
      const nav = sec && sec.querySelector('.uj-subnav');
      if (nav && b.classList.contains('uj-stepbtn')) nav.scrollIntoView({block: 'start'});
    });
  }
  const start = (location.hash || '').replace('#', '');
  if (layers.includes(start)) show(start);
  else {
    const card = start ? document.querySelector('.uj-stepcard#' + CSS.escape(start) + ', .uj-stepcard[data-group="' + CSS.escape(start) + '"]') : null;
    if (card) { const sec = card.closest('.uj-layer'); if (sec) show(sec.id); showStep(card.dataset.group || card.id); }
  }

  let before = null;
  window.addEventListener('beforeprint', () => {
    if (before) return;
    before = [...document.querySelectorAll('.uj-layer, .uj-stepcard')].map((s) => [s, s.hidden]);
    for (const [s] of before) s.hidden = false;
  });
  window.addEventListener('afterprint', () => {
    if (!before) return;
    for (const [s, h] of before) s.hidden = h;
    before = null;
  });
})();

// Highlight the same part in input and output
for (const box of document.querySelectorAll('.uj-io')) {
  const toggle = (attr, cls, value) => {
    for (const n of box.querySelectorAll(`[data-${attr}]`)) n.classList.toggle(cls, value !== null && n.dataset[attr === 'rawkey' ? 'rawkey' : 'fuel'] === value);
  };
  box.addEventListener('mouseover', (e) => {
    const f = e.target.closest('[data-fuel]');
    toggle('fuel', 'is-hot', f ? f.dataset.fuel : null);
    const k = e.target.closest('[data-rawkey]');
    toggle('rawkey', 'is-hotkey', k ? k.dataset.rawkey : null);
  });
  box.addEventListener('mouseleave', () => { toggle('fuel', 'is-hot', null); toggle('rawkey', 'is-hotkey', null); });
}

// Copy SQL buttons
for (const btn of document.querySelectorAll('.uj-copy')) {
  btn.addEventListener('click', async () => {
    const pre = document.getElementById(btn.dataset.copy);
    if (!pre) return;
    const text = pre.textContent;
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (e) { ok = false; }
    if (!ok) {
      const range = document.createRange();
      range.selectNodeContents(pre);
      const sel = window.getSelection();
      sel.removeAllRanges(); sel.addRange(range);
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    }
    if (ok) {
      btn.classList.add('is-copied');
      setTimeout(() => btn.classList.remove('is-copied'), 1800);
    }
  });
}
