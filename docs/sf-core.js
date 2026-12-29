
// Snowflake documentation: platform switch (postgres / snowflake), rendering of the
// Snowflake pages, their sub-steps and copy buttons. The texts and the code shown
// live in sf-*.js (window.sfPages); nothing here comes from data.
(() => {
  // ---------- platform switch in the top bar ----------
  const plat = document.getElementById('platform');
  const setPlatform = (p, openFirst) => {
    for (const set of document.querySelectorAll('[data-tabset]')) set.hidden = set.dataset.tabset !== p;
    for (const l of document.querySelectorAll('[data-plat-label]')) l.hidden = l.dataset.platLabel !== p;
    for (const b of document.querySelectorAll('[data-platform]')) b.setAttribute('aria-checked', String(b.dataset.platform === p));
    if (openFirst) {
      const first = document.querySelector('[data-tabset="' + p + '"] .uj-tab');
      if (first) first.click();
    }
  };
  if (plat) {
    const btn = plat.querySelector('.uj-plat-btn');
    const menu = plat.querySelector('.uj-plat-menu');
    const close = () => { if (menu) menu.hidden = true; if (btn) btn.setAttribute('aria-expanded', 'false'); };
    if (btn && menu) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const open = menu.hidden;
        menu.hidden = !open;
        btn.setAttribute('aria-expanded', String(open));
      });
      document.addEventListener('click', (e) => { if (!plat.contains(e.target)) close(); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    }
    for (const opt of plat.querySelectorAll('[data-platform]')) {
      opt.addEventListener('click', () => { setPlatform(opt.dataset.platform, true); close(); });
    }
  }
  // Clicking a card that jumps to another layer keeps the switch in step
  for (const el of document.querySelectorAll('[data-sf-goto]')) {
    el.addEventListener('click', () => {
      const tab = document.querySelector('.uj-tab[data-layer="' + el.dataset.sfGoto + '"]');
      if (tab) tab.click();
      window.scrollTo({top: 0});
    });
  }
  // Deep link: #sf-<page> or #sf-<page>--<step> opens the Snowflake side there
  const start = (location.hash || '').replace('#', '');
  if (start.startsWith('sf-')) {
    const page = start.split('--')[0];
    setPlatform('sf', false);
    const tab = document.querySelector('.uj-tab[data-layer="' + page + '"]');
    if (tab) tab.click();
    window.sfStartStep = start.includes('--') ? start : null;
  }

  // ---------- code highlighting (my own code samples, escaped first) ----------
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const SQL_KW = 'SELECT|FROM|WHERE|AND|OR|NOT|IN|IS|NULL|AS|ON|JOIN|LEFT|INNER|CROSS|WITH|GROUP|BY|ORDER|HAVING|QUALIFY|OVER|PARTITION|CASE|WHEN|THEN|ELSE|END|DISTINCT|UNION|ALL|LIMIT|CREATE|OR REPLACE|REPLACE|IF|EXISTS|TABLE|SCHEMA|DATABASE|WAREHOUSE|ROLE|USER|GRANT|REVOKE|TO|USAGE|OPERATE|SET|UNSET|ALTER|DROP|USE|COPY|INTO|STAGE|FILE|FORMAT|TYPE|TASK|SCHEDULE|AFTER|FINALIZE|RESUME|SUSPEND|EXECUTE|CALL|PROCEDURE|RETURNS|LANGUAGE|BEGIN|DECLARE|RETURN|DEFAULT|VALUES|LATERAL|INTEGRATION|STORAGE|NOTIFICATION|API|GIT|REPOSITORY|FETCH|DEPLOY|DBT|PROJECT|COMMENT|TRUE|FALSE|BETWEEN|LIKE|ILIKE|DESC|ASC|SHOW|LIST|LS|TABLES|SCHEMAS|STAGES|TASKS|FUTURE|VIEWS|ON ACCOUNT|ACCOUNT|RESOURCE|MONITOR|TRIGGERS|DO|NOTIFY|PERCENT|DISTINCT FROM|ROWS|VARCHAR|NUMBER|VARIANT|BOOLEAN|DATE|TIME|TIMESTAMP_TZ|TIMESTAMP_NTZ|PATTERN|SINGLE|OVERWRITE|URL|ENABLED|OWNER|MATCH_BY_COLUMN_NAME';
  const sqlRe = new RegExp("(--[^\\n]*)|('(?:[^'\\\\]|\\\\.)*')|(\\{\\{[\\s\\S]*?\\}\\}|\\{%[\\s\\S]*?%\\})|(\\$\\$)|\\b(" + SQL_KW + ")\\b|\\b([A-Z_][A-Z0-9_$]*)(?=\\()", 'gi');
  const rules = {
    sql: [sqlRe, ['c', 's', 'f', 'k', 'k', 'f']],
    yaml: [/(#[^\n]*)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\{\{[\s\S]*?\}\})|^(\s*-?\s*[A-Za-z_][\w.+-]*)(?=:)/gm, ['c', 's', 'f', 'k']],
    bash: [/(#[^\n]*)|("(?:[^"\\]|\\.)*"|'[^']*')|(\$\([^)]*\)|\$[A-Z_]+)|(?:^|\n|&& |\| )\s*\b(git|aws|cd|uv|dbt|npm|curl|mkdir|grep|rm|ls|openssl|cat|echo)\b/g, ['c', 's', 'f', 'k']],
    json: [/("(?:[^"\\]|\\.)*")(?=\s*:)|("(?:[^"\\]|\\.)*")|\b(true|false|null)\b/g, ['k', 's', 'f']],
    js: [/(\/\/[^\n]*)|('(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`|"(?:[^"\\]|\\.)*")|\b(const|let|async|await|function|return|if|new|throw|import|export)\b|\b([A-Za-z_]\w*)(?=\()/g, ['c', 's', 'k', 'f']]
  };
  const highlight = (code, lang) => {
    const r = rules[lang];
    if (!r) return esc(code);
    const [re, cls] = r;
    re.lastIndex = 0;
    let out = '', last = 0, m;
    while ((m = re.exec(code)) !== null) {
      if (m[0] === '') { re.lastIndex++; continue; }
      let g = -1;
      for (let i = 1; i < m.length; i++) if (m[i] !== undefined) { g = i; break; }
      if (g < 0) continue;
      const tok = m[g];
      const at = m.index + m[0].indexOf(tok);
      out += esc(code.slice(last, at)) + '<span class="uj-' + cls[g - 1] + '">' + esc(tok) + '</span>';
      last = at + tok.length;
    }
    return out + esc(code.slice(last));
  };
  const LANG = {sql: 'SQL', yaml: 'YAML', bash: 'Terminal', json: 'JSON', js: 'JavaScript', text: 'Text'};
  const ICON_CODE = '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline></svg>';
  const ICON_COPY = '<span class="idle"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>Copy</span><span class="done"><svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>Copied</span>';

  let n = 0;
  const codebox = (b) => {
    const id = 'sfc-' + (++n);
    return '<div class="uj-codebox">'
      + '<div class="uj-codebar"><span class="uj-lang">' + ICON_CODE + (LANG[b.lang] || 'Code') + (b.file ? ' <span class="sf-file">' + esc(b.file) + '</span>' : '') + '</span>'
      + '<button class="uj-copy" type="button" data-sfcopy="' + id + '" aria-label="Copy code">' + ICON_COPY + '</button></div>'
      + '<pre class="uj-code" id="' + id + '">' + highlight(b.code.replace(/\s+$/, ''), b.lang) + '</pre></div>';
  };

  const block = (b, tone) => {
    switch (b.t) {
      case 'p': return '<p class="sf-p">' + b.html + '</p>';
      case 'h': return '<h3 class="sf-h">' + b.html + '</h3>';
      case 'why': return '<div class="uj-why sf-why-' + (b.tone || tone) + '"><h3>' + b.title + '</h3>' + [].concat(b.html).map((p) => '<p>' + p + '</p>').join('') + '</div>';
      case 'note': return '<div class="sf-note sf-note-' + (b.kind || 'info') + '"><b>' + b.title + '</b>' + [].concat(b.html).map((p) => '<p>' + p + '</p>').join('') + '</div>';
      case 'list': return '<ul class="sf-list">' + b.items.map((i) => '<li>' + i + '</li>').join('') + '</ul>';
      case 'olist': return '<ol class="sf-list">' + b.items.map((i) => '<li>' + i + '</li>').join('') + '</ol>';
      case 'table': return '<div class="uj-tablewrap sf-tw"><table class="uj-table sf-table"><thead><tr>' + b.head.map((h) => '<th>' + h + '</th>').join('') + '</tr></thead><tbody>'
        + b.rows.map((r) => '<tr>' + r.map((c) => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
      case 'code': return '<div class="uj-out sf-out">' + (b.title ? '<h3>' + b.title + (b.tag ? ' <span class="uj-tag">' + b.tag + '</span>' : '') + '</h3>' : '')
        + (b.hint ? [].concat(b.hint).map((h) => '<p class="uj-hint sf-hint">' + h + '</p>').join('') : '') + codebox(b) + (b.after ? [].concat(b.after).map((h) => '<p class="uj-hint sf-hint">' + h + '</p>').join('') : '') + '</div>';
      case 'flow': return '<div class="sf-flow">' + b.items.map((i, k) => (k ? '<span class="sf-arrow" aria-hidden="true">→</span>' : '') + '<div class="sf-node sf-' + (i.c || 'n') + '"><b>' + i.k + '</b><span>' + i.v + '</span></div>').join('') + '</div>';
      case 'time': return '<ol class="sf-time">' + b.items.map((i) => '<li><span class="sf-at">' + i.at + '</span><b>' + i.k + '</b><span>' + i.v + '</span></li>').join('') + '</ol>';
      case 'cards': return '<div class="sf-cards">' + b.items.map((i) => '<div class="sf-card sf-' + (i.c || 'n') + '"><b>' + i.k + '</b><span>' + i.v + '</span></div>').join('') + '</div>';
      case 'html': return b.html;
      default: return '';
    }
  };

  const renderPage = (page) => {
    const tone = page.tone || 'p';
    let h = '<p class="uj-eyebrow">' + page.eyebrow + '</p><h1 class="uj-title">' + page.title + '</h1><p class="uj-lede">' + page.lede + '</p>';
    if (page.steps.length > 1) {
      h += '<nav class="uj-subnav sf-subnav" aria-label="Steps">' + page.steps.map((s, i) => '<button class="uj-subtab' + (i ? '' : ' on') + '" type="button" data-sfstep="' + s.id + '"' + (i ? '' : ' aria-current="step"') + '><b>' + (s.n ?? i + 1) + '</b>' + s.short + '</button>').join('') + '</nav>';
    }
    page.steps.forEach((s, i) => {
      h += '<div class="uj-card sf-step" id="' + s.id + '"' + (i ? ' hidden' : '') + '>'
        + '<h2><span class="sf-dot sf-' + tone + '"></span>' + (s.n ?? i + 1) + ' · ' + s.title + '</h2>'
        + (s.sub ? '<p class="uj-sub">' + s.sub + '</p>' : '')
        + s.blocks.map((b) => block(b, tone)).join('');
      if (page.steps.length > 1) {
        h += '<div class="uj-stepnav">'
          + (i > 0 ? '<button class="uj-stepbtn" type="button" data-sfstep="' + page.steps[i - 1].id + '" data-sftop>← ' + page.steps[i - 1].short + '</button>' : '<span></span>')
          + (i < page.steps.length - 1 ? '<button class="uj-stepbtn next" type="button" data-sfstep="' + page.steps[i + 1].id + '" data-sftop>' + page.steps[i + 1].short + ' →</button>' : '')
          + '</div>';
      }
      h += '</div>';
    });
    return h;
  };

  const showStep = (root, id) => {
    for (const c of root.querySelectorAll('.sf-step')) c.hidden = c.id !== id;
    for (const b of root.querySelectorAll('.sf-subnav .uj-subtab')) {
      const on = b.dataset.sfstep === id;
      b.classList.toggle('on', on);
      if (on) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    }
  };

  const copy = async (btn, root) => {
    const pre = root.querySelector('#' + CSS.escape(btn.dataset.sfcopy));
    if (!pre) return;
    let ok = false;
    try { await navigator.clipboard.writeText(pre.textContent); ok = true; } catch (e) { ok = false; }
    if (!ok) {
      const range = document.createRange();
      range.selectNodeContents(pre);
      const sel = window.getSelection();
      sel.removeAllRanges(); sel.addRange(range);
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    }
    if (ok) { btn.classList.add('is-copied'); setTimeout(() => btn.classList.remove('is-copied'), 1800); }
  };

  for (const id of Object.keys(window.sfPages || {})) {
    dash.draw(id, {
      mount: (el) => {
        el.innerHTML = renderPage(window.sfPages[id]);
        el.addEventListener('click', (e) => {
          const c = e.target.closest('[data-sfcopy]');
          if (c) { copy(c, el); return; }
          const s = e.target.closest('[data-sfstep]');
          if (s) {
            showStep(el, s.dataset.sfstep);
            dash.setLink(id + '--' + s.dataset.sfstep);
            if (s.hasAttribute('data-sftop')) { const nav = el.querySelector('.sf-subnav'); if (nav) nav.scrollIntoView({block: 'start'}); }
            return;
          }
          const g = e.target.closest('[data-sfgo]');
          if (g) {
            const [page, step] = g.dataset.sfgo.split('--');
            const tab = document.querySelector('.uj-tab[data-layer="' + page + '"]');
            if (tab) tab.click();
            if (step) {
              const other = document.querySelector('[data-draw="' + page + '"]');
              if (other) showStep(other, page + '--' + step);
            }
            window.scrollTo({top: 0});
          }
        });
        if (window.sfStartStep && window.sfStartStep.startsWith(id + '--')) showStep(el, window.sfStartStep);
        return null;
      },
      update: () => {}
    });
  }
})();
