// anaxi watch · Start here (@onboard): the tour, for someone new to the project. The same reading path as `anaxi tour`
// (tools/lib/tour.mjs, served in /api/model as `tour`): what it is, how to read the marks, the parts in reading order
// with a line each, how they work together, where the code is, how to run it, and what not to rely on yet.
// Route: #/tour, and #/tour?area=<topic>. Read-only, like the rest of the reader.
(() => {
  const STATE = { built: ['yes', 'built'], drifting: ['building', 'drifting'], building: ['building', 'being built'], ready: ['ready', 'ready'], designing: ['design', 'in design'], parked: ['design', 'parked'] };
  const MARKS = [
    ['@id', 'each part of the design is an item; click one to read it'],
    ['D0–D4', 'how far it is designed: why, what, shape, contract, build. Read at D1 first'],
    ['built', 'the code exists and was checked against the doc; work in progress shows in a plan'],
    ['ready', 'designed enough to build, nothing open; agents are warned before building what isn\'t'],
    ['→ decided', 'who settled a question, and when; "(agent)" marks an agent\'s answer'],
  ];

  function page(M, h, q) {
    const t = M.tour;
    if (!t) return '<p class="err">No tour: this reader\'s server is older than the page. Restart anaxi watch.</p>';
    const area = q.get('area'), byId = (id) => M.items.find((it) => it.id === id);
    const link = (id) => { const it = byId(id); return it ? `<button class="tour-id" ${h.go(`${h.itemHash(it)}?at=1`)} data-peek="${h.esc(it.key)}">${h.esc(id)}</button>` : h.esc(id); };
    const p = t.project, n = p.counts;
    const inArea = (id) => !area || (byId(id)?.about || []).includes(area);
    const groups = area ? t.groups.map((g) => ({ ...g, items: g.items.filter((x) => g.topic === area || inArea(x.id)) })).filter((g) => g.items.length) : t.groups;
    const shown = new Set(groups.flatMap((g) => g.items.map((x) => x.id)));
    const walksIn = t.walks.filter((w) => !area || w.items.some((id) => shown.has(id)));
    const sec = (num, title, body) => `<section class="tour-sec"><h3><span class="tour-n">${num}</span>${h.esc(title)}</h3>${body}</section>`;
    const by = (k) => t.caution.filter((c) => c.kind === k && (!area || shown.has(c.id)));

    const parts = groups.map((g) => `<div class="tour-group"><h4>${h.esc(g.topic)}${g.shared ? ' <span class="t">shared: used across the project</span>' : ''}${t.code.byGroup[g.topic]?.length ? ` <span class="t">code: ${h.esc(t.code.byGroup[g.topic].join(', '))}</span>` : ''}</h4>
      <ul>${g.items.map((x) => { const [k, word] = STATE[x.state] || STATE.designing;
        return `<li>${link(x.id)} <span class="tour-title">${h.esc(x.title)}</span> <span class="st b-${k}">${h.esc(word)}</span>${x.line ? `<div class="tour-line">${h.esc(x.line)}</div>` : ''}</li>`; }).join('')}</ul></div>`).join('');

    const walks = walksIn.length ? `<ul>${walksIn.map((w) => `<li><button ${h.go(`#/system?walk=${encodeURIComponent(`${w.file}:${w.line}`)}`)}>▶ ${h.esc(w.title)}</button> <span class="t">${w.steps} steps</span><div class="tour-line">${w.items.map(link).join(' → ')}</div></li>`).join('')}</ul>`
      : '<p class="t">Nothing shows it yet. A mermaid flow in any doc that names the items (<code>@a ->> @b: …</code>) becomes a walk-through here and on the System page.</p>';

    const c = t.code, pct = c.files ? Math.round((100 * c.covered) / c.files) : 0;
    const code = c.roots.length ? `<p>Roots: <code>${h.esc(c.roots.join(', '))}</code> · ${c.covered} of ${c.files} code files described by an item (${pct}%)</p>
      ${c.uncovered.length ? `<p>No item describes: <code>${h.esc(c.uncovered.join(', '))}</code> <span class="t">(anaxi coverage)</span></p>` : ''}
      ${c.outside.length ? `<p class="t">Outside the roots, so not counted: ${h.esc(c.outside.join(', '))}</p>` : ''}`
      : '<p class="t">No code roots set, so Anaxi can\'t say which code the design describes.</p>';

    const dev = t.develop ? `<p>From ${link(t.develop.item)}, “${h.esc(t.develop.heading)}” <span class="t">${h.esc(t.develop.file)}:${t.develop.line}</span></p><pre class="md">${h.esc(t.develop.text)}</pre>`
      : '<p class="t">Not in the design. A Develop section in a shared item (shared/stack.md) would say how to run, test and release.</p>';

    const caution = ['drifting', 'building', 'unbuilt', 'parked', 'decision'].some((k) => by(k).length) ? `<ul>${[...by('drifting'), ...by('building')].map((x) => `<li>${link(x.id)} ${h.esc(x.text)}</li>`).join('')}
      ${by('unbuilt').length ? `<li>Not built: ${by('unbuilt').map((x) => link(x.id)).join(' ')}</li>` : ''}
      ${by('parked').length ? `<li>Parked: ${by('parked').map((x) => link(x.id)).join(' ')}</li>` : ''}
      ${by('decision').length ? `<li>${by('decision').length} decision${by('decision').length > 1 ? 's wait' : ' waits'} on a person: ${[...new Set(by('decision').map((x) => x.id))].map(link).join(' ')}</li>` : ''}</ul>`
      : '<p>Nothing: every item is built and matches its design.</p>';

    const topics = t.groups.map((g) => g.topic);
    return `<div class="tour"><div class="crumb">${h.crumbs([{ label: M.root, hash: '#/' }, { label: 'Start here' }])}</div>
      <header class="tour-head"><h2>${h.esc(p.name)}${area ? ` · ${h.esc(area)}` : ''}</h2>
        ${p.about ? `<p class="tour-about">${h.esc(p.about)}</p><p class="t">from ${h.esc(p.from)}</p>` : ''}
        <p class="t">${n.items} items · ${n.built} built · ${n.building} being built · ${n.ready} ready · ${n.designing} in design · ${n.parked} parked${n.drifting ? ` · ${n.drifting} drifting` : ''}</p>
        <p class="tour-areas">Joining one part? ${topics.map((x) => `<button class="${x === area ? 'on' : ''}" ${h.go(x === area ? '#/tour' : `#/tour?area=${encodeURIComponent(x)}`)}>${h.esc(x)}</button>`).join(' ')}</p></header>
      ${sec(1, 'How to read the marks', `<dl class="tour-marks">${MARKS.map(([k, v]) => `<dt>${h.esc(k)}</dt><dd>${h.esc(v)}</dd>`).join('')}</dl>`)}
      ${sec(2, 'The parts, in reading order', `<p class="t">What others use comes first. Each opens at D1.</p>${parts}`)}
      ${sec(3, 'How it works together', walks)}
      ${sec(4, 'Where the code is', code)}
      ${sec(5, 'How to run it', dev)}
      ${sec(6, 'Don\'t rely on yet', caution)}
      ${sec(7, 'Going deeper', `<p>Open an item and raise the depth (keys 0–4) when D1 isn't enough. The <button ${h.go('#/system')}>System</button> page shows the parts and plays the walk-throughs; the <button ${h.go('#/map')}>Map</button> shows what uses what.</p>`)}
    </div>`;
  }

  window.anaxiTour = { page };
})();
