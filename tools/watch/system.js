// anaxi watch · the system view (@system-view): how the parts work together. Two layers:
// - the parts, generated from the model: items in zones by topic (`about:`), `uses:` as lines, coloured by build state,
//   ⚑ where a person's decision is open, ✎ where there are as-built notes. Past 40 items, zones fold to a count.
// - walk-throughs, written: a mermaid sequence or flow diagram that names items. Played, it goes step by step: the step
//   lights up in the diagram, its items light up in the parts, and a panel shows each one's summary and build state.
// Route: #/system, and #/system?walk=<file>:<line> opens a walk-through. Read-only, like the rest of the reader.
(() => {
  const FOLD = 40, STEP_MS = 1500;
  let openZones = new Set(), walkKey = null, step = 0, playing = false, timer = null;
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  const stateOf = (it) => (it.built === 'yes' ? ['yes', 'built'] : it.build?.started || it.built === 'partly' ? ['building', `building · ${it.build ? `${it.build.done}/${it.build.slices} slices` : 'partly'}`]
    : it.gate?.ready ? ['ready', 'ready to build'] : ['design', 'designing']);
  const summary = (it) => { const p = it.blocks.find((b) => b.kind === 'para' && b.level === 'D1') || it.blocks.find((b) => b.kind === 'para' && b.level === 'D0');
    const w = (p ? p.text.join(' ') : '').replace(/\*\*[^*]+\*\*\s*/, '').split(/\s+/); return w.slice(0, 40).join(' ') + (w.length > 40 ? '…' : ''); };

  function parts(M, h, lit) {
    const items = M.items.filter((it) => !it.parent), zones = new Map();
    for (const it of items) { const t = h.topicOf(it); if (!zones.has(t)) zones.set(t, []); zones.get(t).push(it); }
    const fold = items.length > FOLD;
    return [...zones.entries()].sort((a, b) => b[1].length - a[1].length).map(([t, list]) => {
      const shut = fold && !openZones.has(t) && !list.some((it) => lit.has(it.id));
      return `<section class="zone ${shut ? 'shut' : ''}"><h3><button data-zone="${h.esc(t)}">${h.esc(t)}</button> <span class="t">${list.length}</span></h3>${shut ? '' : `<div class="zone-items">${list.map((it) => {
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
      <p class="legend">Items by topic, lines for what each uses. <span class="part b-yes">built</span> <span class="part b-building">building</span> <span class="part b-ready">ready</span> <span class="part b-design">designing</span> · ⚑ a decision waits on a person · ✎ as-built notes. ${M.items.length > FOLD ? 'Click a topic to open it.' : ''}</p>
      <div class="sys-grid"><div class="sys-parts"><svg class="sys-lines"></svg>${parts(M, h, lit)}</div><aside class="sys-side">${side(M, h, w)}</aside></div></div>`;
  }

  // ---------- after render: lines between parts, the lit step in the diagram, the player ----------
  function lines(root, M) {
    const box = root.querySelector('.sys-parts'), svg = root.querySelector('.sys-lines');
    if (!box || !svg) return;
    const o = box.getBoundingClientRect(), at = (k) => { const el = box.querySelector(`[data-part="${CSS.escape(k)}"]`); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left - o.left + r.width / 2, y: r.top - o.top + r.height / 2 }; };
    svg.setAttribute('width', box.scrollWidth); svg.setAttribute('height', box.scrollHeight);
    let s = '';
    for (const it of M.items) for (const u of it.uses) {
      const a = at(it.key), b = u.key && at(u.key);
      if (!a || !b) continue;
      const lit = box.querySelector(`[data-part="${CSS.escape(it.key)}"].lit`) && box.querySelector(`[data-part="${CSS.escape(u.key)}"].lit`);
      s += `<path d="M${a.x} ${a.y} C ${a.x} ${(a.y + b.y) / 2}, ${b.x} ${(a.y + b.y) / 2}, ${b.x} ${b.y}" class="${lit ? 'lit' : ''}"/>`;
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
  window.addEventListener('resize', () => { const r = document.querySelector('.sys'); const M = window.anaxiModel?.(); if (r && M) lines(r, M); });

  window.anaxiSystem = { page, mount };
})();
