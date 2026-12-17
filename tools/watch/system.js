// anaxi watch · the system view (@system-view): how the parts work together. Two layers:
// - the parts, generated from the model: items in zones by topic (`about:`), `uses:` as lines, coloured by build state,
//   ⚑ where a person's decision is open, ✎ where there are as-built notes. Past 12 items it opens at topic level:
//   zones shut to a count, one line per pair of topics that connect, labelled with how many uses: it stands for.
// - walk-throughs, written: a mermaid sequence or flow diagram that names items. Played, it goes step by step: the step
//   lights up in the diagram, its items light up in the parts, and a panel shows each one's summary and build state.
// Route: #/system, and #/system?walk=<file>:<line> opens a walk-through. Read-only, like the rest of the reader.
(() => {
  const FOLD = 12, STRONG = 3, STEP_MS = 1500;
  let openZones = new Set(), walkKey = null, step = 0, playing = false, timer = null;
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  const stateOf = (it) => (it.built === 'yes' ? ['yes', 'built'] : it.build?.started ? ['building', `building · ${it.build.done}/${it.build.slices} slices`]
    : it.gate?.ready ? ['ready', 'ready to build'] : ['design', 'designing']);
  const summary = (it) => { const p = it.blocks.find((b) => b.kind === 'para' && b.level === 'D1') || it.blocks.find((b) => b.kind === 'para' && b.level === 'D0');
    const w = (p ? p.text.join(' ') : '').replace(/\*\*[^*]+\*\*\s*/, '').split(/\s+/); return w.slice(0, 40).join(' ') + (w.length > 40 ? '…' : ''); };

  function parts(M, h, lit) {
    const items = M.items.filter((it) => !it.parent), zones = new Map();
    for (const it of items) { const t = h.topicOf(it); if (!zones.has(t)) zones.set(t, []); zones.get(t).push(it); }
    const fold = items.length > FOLD;
    return [...zones.entries()].sort((a, b) => b[1].length - a[1].length).map(([t, list]) => {
      const shut = fold && !openZones.has(t) && !list.some((it) => lit.has(it.id));
      return `<section class="zone ${shut ? 'shut' : ''}" data-keys="${h.esc(list.map((it) => it.key).join(' '))}"><h3><button data-zone="${h.esc(t)}">${h.esc(t)}</button> <span class="t">${list.length}</span></h3>${shut ? '' : `<div class="zone-items">${list.map((it) => {
        const [k, word] = stateOf(it), d = it.decisions || {};
        return `<button class="part b-${k} ${lit.has(it.id) ? 'lit' : ''}" data-part="${h.esc(it.key)}" ${h.go(h.itemHash(it))} data-peek="${h.esc(it.key)}" title="${h.esc(`${h.name(it)}: ${word}${d.person ? ` · ${d.person} for a person` : ''}${it.asBuilt?.length ? ` · ${it.asBuilt.length} as built` : ''}`)}">${h.esc(h.name(it))}${d.person ? ' <span class="hl person">⚑</span>' : ''}${it.asBuilt?.length ? ` <span class="ab">✎${it.asBuilt.length}</span>` : ''}</button>`; }).join('')}</div>`}</section>`;
    }).join('');
  }

  function side(M, h, w) {
    if (!w) return `<h4>Walk-throughs <span class="t">${M.walks.length}</span></h4>${M.walks.length ? M.walks.map((x) => `<button class="walk" ${h.go(`#/system?walk=${encodeURIComponent(`${x.file}:${x.line}`)}`)}><b>${h.esc(x.title)}</b> <span class="t">${x.steps.length} steps · ${h.esc(x.item)}</span></button>`).join('')
      : '<p class="t">None yet. A mermaid sequence or flow diagram in a design doc that names items (<code>participant A as @task-api</code>, <code>A[@login] --> B[@session]</code>) shows here, and plays step by step.</p>'}`;
    const s = w.steps[step], byId = (id) => M.items.find((it) => it.id === id);
    return `<div class="walk-head"><button ${h.go('#/system')}>← all walk-throughs</button><h4>${h.esc(w.title)} <span class="t">${h.esc(w.file)}:${w.line}</span></h4></div>
      <div class="mmd walk-diagram" data-src="${h.esc(w.source)}"><pre class="md">${h.esc(w.source)}</pre></div>
      <div class="walk-ctl"><button data-walk="prev" title="previous step (←)">◀</button>${still() ? '' : `<button data-walk="play" title="play or pause (space)">${playing ? '❚❚' : '▶'}</button>`}<button data-walk="next" title="next step (→)">▶|</button>
        <span class="t">step ${step + 1} of ${w.steps.length}</span></div>
      <div class="walk-step"><b>${step + 1}.</b> ${h.esc(s.text || '(no label)')}</div>
      ${s.items.map((id) => { const it = byId(id); if (!it) return `<div class="walk-item t">${h.esc(id)}: not an item</div>`; const [k, word] = stateOf(it);
        return `<div class="walk-item"><button ${h.go(h.itemHash(it))} data-peek="${h.esc(it.key)}">${h.esc(h.name(it))}</button> <span class="st b-${k}">${h.esc(word)}</span><p>${h.esc(summary(it))}</p></div>`; }).join('')}`;
  }

  /** The page's HTML. `h`: helpers from app.js (esc, go, itemHash, name, topicOf). */
  function page(M, h, q) {
    const w = q.get('walk') && M.walks.find((x) => `${x.file}:${x.line}` === q.get('walk'));
    if ((w ? `${w.file}:${w.line}` : null) !== walkKey) { walkKey = w ? `${w.file}:${w.line}` : null; step = 0; playing = false; }
    const lit = new Set(w ? w.steps[step].items : []);
    return `<div class="sys"><div class="crumb">${h.crumbs([{ label: M.root, hash: '#/' }, { label: 'System' }])}</div>
      <h1>How it works together</h1>
      <p class="legend">${M.items.length > FOLD ? 'Topics, with a line where one uses another often (the number: how many uses). Point at a topic for all its links; click it to see its items.' : 'Items by topic, lines for what each uses.'} <span class="part b-yes">built</span> <span class="part b-building">building</span> <span class="part b-ready">ready</span> <span class="part b-design">designing</span> · ⚑ a decision waits on a person · ✎ as-built notes.</p>
      <div class="sys-grid"><div class="sys-parts ${M.items.filter((it) => !it.parent).length > FOLD ? 'topics' : ''}"><svg class="sys-lines"></svg>${parts(M, h, lit)}</div><aside class="sys-side">${side(M, h, w)}</aside></div></div>`;
  }

  // ---------- after render: lines between parts, the lit step in the diagram, the player ----------
  function lines(root, M) {
    const box = root.querySelector('.sys-parts'), svg = root.querySelector('.sys-lines');
    if (!box || !svg) return;
    const o = box.getBoundingClientRect(), mid = (el) => { const r = el.getBoundingClientRect(); return { x: r.left - o.left + r.width / 2, y: r.top - o.top + r.height / 2 }; };
    // each item's end: its own box when its zone is open, else its zone's box
    const end = (k) => box.querySelector(`[data-part="${CSS.escape(k)}"]`) || [...box.querySelectorAll('.zone.shut')].find((z) => z.dataset.keys.split(' ').includes(k)) || null;
    const topics = box.classList.contains('topics');
    svg.setAttribute('width', box.scrollWidth); svg.setAttribute('height', box.scrollHeight);
    const pairs = new Map(), idx = new Map([...box.querySelectorAll('[data-part], .zone.shut')].map((el, i) => [el, i]));
    for (const it of M.items) for (const u of it.uses) {
      const a = end(it.key), b = u.key && end(u.key);
      if (!a || !b || a === b) continue;
      const [x, y] = [a, b].sort((p, q) => idx.get(p) - idx.get(q)), id = `${idx.get(x)}-${idx.get(y)}`;
      const p = pairs.get(id) || { a: x, b: y, n: 0 };
      p.n++; pairs.set(id, p);
    }
    let s = '';
    for (const { a, b, n } of pairs.values()) {
      // a gentle bow, so lines between boxes in one row don't run through the boxes between them; heavier for more uses
      const p = mid(a), q = mid(b), lit = a.classList.contains('lit') && b.classList.contains('lit');
      const dx = q.x - p.x, dy = q.y - p.y, c = { x: (p.x + q.x) / 2 - dy * 0.22, y: (p.y + q.y) / 2 + dx * 0.22 };
      // at topic level only the strong links (STRONG uses or more) show; pointing at a topic shows all of its own
      const weak = topics && n < STRONG && !lit ? ' weak' : '', ends = `data-ends="${idx.get(a)} ${idx.get(b)}"`;
      s += `<path d="M${p.x} ${p.y} Q ${c.x} ${c.y}, ${q.x} ${q.y}" class="${lit ? 'lit' : ''}${weak}" ${ends} style="stroke-width:${Math.min(1 + Math.log2(n), 4)}"/>`;
      if (n > 1) s += `<text x="${(p.x + 2 * c.x + q.x) / 4}" y="${(p.y + 2 * c.y + q.y) / 4}" class="n${weak}" ${ends}>${n}</text>`;
    }
    svg.innerHTML = s;
  }
  function light(root) {
    const svg = root.querySelector('.walk-diagram svg');
    if (!svg) return;
    svg.querySelectorAll('.walk-on').forEach((e) => e.classList.remove('walk-on'));
    const pick = (sel) => [...svg.querySelectorAll(sel)][step];
    for (const el of [pick('.messageText'), pick('[class*="messageLine"]'), pick('path.flowchart-link')]) el?.classList.add('walk-on');
  }
  let rerender = null;
  function go(to, M) {
    const w = M.walks.find((x) => `${x.file}:${x.line}` === walkKey);
    if (!w) return;
    step = (to + w.steps.length) % w.steps.length;
    rerender?.();
  }
  function play(M) {
    clearInterval(timer); timer = null;
    if (!playing) return;
    timer = setInterval(() => { if (!document.querySelector('.walk-diagram')) { playing = false; clearInterval(timer); return; } go(step + 1, M); }, STEP_MS);
  }
  /** Wire the page after app.js has put it in `root`. */
  function mount(root, M, h) {
    rerender = h.rerender;
    lines(root, M);
    root.querySelector('.walk-diagram')?.addEventListener('anaxi:drawn', () => light(root));
    light(root);
  }
  document.addEventListener('click', (e) => {
    const z = e.target.closest('[data-zone]');
    if (z) { const t = z.getAttribute('data-zone'); if (openZones.has(t)) openZones.delete(t); else openZones.add(t); rerender?.(); return; }
    const b = e.target.closest('[data-walk]'), M = window.anaxiModel?.();
    if (!b || !M) return;
    const a = b.getAttribute('data-walk');
    if (a === 'play') { playing = !playing; play(M); rerender?.(); } else { playing = false; play(M); go(step + (a === 'next' ? 1 : -1), M); }
  });
  document.addEventListener('keydown', (e) => {
    if (!walkKey || !document.querySelector('.walk-diagram') || /input|textarea/i.test(e.target.tagName)) return;
    const M = window.anaxiModel?.(); if (!M) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); playing = false; play(M); go(step + (e.key === 'ArrowRight' ? 1 : -1), M); }
    if (e.key === ' ' && !still()) { e.preventDefault(); playing = !playing; play(M); rerender?.(); }
  });
  // pointing at a topic (or an item): every link of its own shows, the rest fade
  document.addEventListener('mouseover', (e) => {
    const box = document.querySelector('.sys-parts'), svg = box?.querySelector('.sys-lines');
    if (!svg) return;
    const el = e.target.closest('.sys-parts [data-part], .sys-parts .zone.shut'), all = [...box.querySelectorAll('[data-part], .zone.shut')];
    const i = el ? String(all.indexOf(el)) : null;
    svg.classList.toggle('focus', !!el);
    svg.querySelectorAll('[data-ends]').forEach((p) => p.classList.toggle('on', !!el && p.dataset.ends.split(' ').includes(i)));
  });
  window.addEventListener('resize', () => { const r = document.querySelector('.sys'); const M = window.anaxiModel?.(); if (r && M) lines(r, M); });

  window.anaxiSystem = { page, mount };
})();
