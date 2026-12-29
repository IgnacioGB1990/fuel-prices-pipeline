
// Gold star schema: lines from the fact table to each dimension
dash.draw('starlines', (svg) => {
  const box = svg.parentElement;
  const fct = box && box.querySelector('#ent-fct');
  svg.replaceChildren();
  if (!fct || getComputedStyle(svg).display === 'none') return;
  const b = box.getBoundingClientRect();
  const f = fct.getBoundingClientRect();
  const ns = 'http://www.w3.org/2000/svg';
  for (const id of ['ent-dstation', 'ent-ddate', 'ent-dfuel', 'ent-dprov']) {
    const d = box.querySelector('#' + id);
    if (!d) continue;
    const r = d.getBoundingClientRect();
    const left = r.right <= f.left;
    const x1 = (left ? f.left : f.right) - b.left;
    const y1 = f.top + f.height / 2 - b.top + (r.top < f.top ? -24 : 24);
    const x2 = (left ? r.right : r.left) - b.left;
    const y2 = r.top + Math.min(r.height / 2, 40) - b.top;
    const line = document.createElementNS(ns, 'line');
    line.setAttribute('x1', x1); line.setAttribute('y1', y1); line.setAttribute('x2', x2); line.setAttribute('y2', y2);
    svg.appendChild(line);
    const many = document.createElementNS(ns, 'text');
    many.setAttribute('x', x1 + (left ? -14 : 6)); many.setAttribute('y', y1 - 6); many.textContent = 'N';
    const one = document.createElementNS(ns, 'text');
    one.setAttribute('x', x2 + (left ? 6 : -12)); one.setAttribute('y', y2 - 6); one.textContent = '1';
    svg.append(many, one);
  }
});
