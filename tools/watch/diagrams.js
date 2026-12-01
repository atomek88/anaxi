// anaxi watch · diagrams (@reader-visuals): a ```mermaid block in a design doc is drawn where it stands, with Mermaid
// (vendored, pinned, loaded only when a page has one, securityLevel "strict"). A label naming an item (@id) links to it
// and previews it on hover; ⤢ opens the diagram full screen, with wheel zoom, drag to pan, and Esc to close.
(() => {
  let loading = null, n = 0;
  const dark = () => matchMedia('(prefers-color-scheme: dark)').matches;
  const load = () => (loading ||= new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = '/vendor/mermaid.min.js';
    s.onload = () => { window.mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: dark() ? 'dark' : 'neutral' }); res(window.mermaid); };
    s.onerror = () => { loading = null; rej(new Error('Mermaid did not load')); };
    document.head.appendChild(s);
  }));

  /** Labels that name an item become links: data-go to its page, data-peek for the preview (app.js handles both). */
  function linkIds(el, item) {
    for (const t of el.querySelectorAll('svg text, svg foreignObject span, svg foreignObject div')) {
      if (t.children.length && t.tagName.toLowerCase() !== 'text') continue;
      const id = (t.textContent.match(/@[A-Za-z][\w-]*/) || [])[0], it = id && item(id);
      if (!it) continue;
      t.setAttribute('data-go', it.hash); t.setAttribute('data-peek', it.key); t.classList.add('mmd-link');
    }
  }

  /** Draw every block not drawn yet under `root`. `item(id)` → { key, hash } or null. Resolves to the drawn blocks. */
  async function draw(root, item) {
    const els = [...root.querySelectorAll('.mmd:not([data-drawn])')];
    if (!els.length) return [];
    let mermaid;
    try { mermaid = await load(); } catch (e) { els.forEach((el) => { el.title = e.message; }); return []; }
    for (const el of els) {
      el.setAttribute('data-drawn', '1');
      try {
        const { svg } = await mermaid.render(`mmd-${++n}`, el.getAttribute('data-src'));
        el.innerHTML = `<button class="mmd-big" title="Enlarge (Esc closes)">⤢</button>${svg}`;
        linkIds(el, item);
        el.dispatchEvent(new CustomEvent('anaxi:drawn', { bubbles: true }));
      } catch (e) { el.classList.add('mmd-err'); el.title = `Mermaid couldn't draw this: ${e.message}`; }
    }
    return els;
  }

  // ---------- the enlarged view ----------
  let over = null;
  function close() { over?.remove(); over = null; }
  function enlarge(el) {
    close();
    const svg = el.querySelector('svg')?.cloneNode(true);
    if (!svg) return;
    svg.removeAttribute('style'); svg.setAttribute('width', '100%'); svg.setAttribute('height', '100%');
    over = document.createElement('div');
    over.className = 'mmd-overlay';
    over.innerHTML = '<div class="mmd-bar"><span>scroll to zoom · drag to pan · Esc to close</span><button class="mmd-close" title="Close">✕</button></div><div class="mmd-stage"></div>';
    const stage = over.querySelector('.mmd-stage');
    stage.appendChild(svg);
    let z = 1, x = 0, y = 0, drag = null;
    const apply = () => { svg.style.transform = `translate(${x}px, ${y}px) scale(${z})`; };
    stage.addEventListener('wheel', (e) => { e.preventDefault(); z = Math.min(8, Math.max(0.3, z * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); apply(); }, { passive: false });
    stage.addEventListener('pointerdown', (e) => { if (e.target.closest('[data-go]')) return; drag = { sx: e.clientX - x, sy: e.clientY - y }; stage.setPointerCapture(e.pointerId); });
    stage.addEventListener('pointermove', (e) => { if (drag) { x = e.clientX - drag.sx; y = e.clientY - drag.sy; apply(); } });
    stage.addEventListener('pointerup', () => { drag = null; });
    over.addEventListener('click', (e) => { if (e.target.closest('.mmd-close') || e.target === over || e.target.closest('[data-go]')) close(); });
    document.body.appendChild(over);
  }
  document.addEventListener('click', (e) => { const b = e.target.closest('.mmd-big'); if (b) enlarge(b.closest('.mmd')); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && over) { e.stopPropagation(); close(); } }, true);

  window.anaxiDiagrams = { draw, load, enlarge, close };
})();
