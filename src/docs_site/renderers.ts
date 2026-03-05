import type { DemoSpec, GuideSpec, PlotRefSpec, DocsRenderContext } from './types';
import { esc, plotPageHref } from './helpers';

/* ── Category Map ── */
const PLOT_CATEGORIES: Array<{ label: string; icon: string; ids: string[] }> = [
  { label: 'Core', icon: '⊿', ids: ['line-scatter', 'errorbars', 'step', 'bars', 'hist', 'image', 'band'] },
  { label: 'Contour', icon: '◎', ids: ['contour', 'contourf', 'heatmap-contour'] },
  { label: 'Raster', icon: '▦', ids: ['datashader'] },
  { label: 'Statistical', icon: '◇', ids: ['density1d', 'density2d-hexbin', 'voronoiplot', 'boxplot', 'violin', 'rug', 'strip'] },
  { label: 'Vector', icon: '⟿', ids: ['streamplot', 'vector-overlay'] },
  { label: 'Time Series', icon: '⏱', ids: ['candlestick-stacked'] },
  { label: '3D', icon: '❒', ids: ['scatter-line-3d', 'mesh3d', 'surface3d', 'volume-isosurface'] },
];

function plotCategory(plotId: string): string {
  for (const cat of PLOT_CATEGORIES) {
    if (cat.ids.includes(plotId)) return cat.label;
  }
  return 'Other';
}

/* ── Renderers ── */

export function renderDemoCards(demoSpecs: DemoSpec[]): string {
  return demoSpecs.map((d) => `
      <article class="demo-card" id="d-${d.id}" data-demo-id="${d.id}">
        <h3>${d.title}</h3>
        <p>${d.summary}</p>
        <div class="status" id="status-${d.id}">Waiting...</div>
        <div class="stage" id="demo-${d.id}"></div>
        <details><summary>Code</summary><pre><code>${esc(d.code)}</code></pre></details>
      </article>
    `).join('');
}

export function renderDemoSections(demoSpecs: DemoSpec[], sections: string[]): string {
  return sections.map((section) => {
    const cards = renderDemoCards(demoSpecs.filter((d) => d.section === section));
    return `<section id="s-${section.toLowerCase().replace(/\s+/g, '-')}"><h2>${section}</h2><div class="grid">${cards}</div></section>`;
  }).join('');
}

export function renderPlotRefCard(r: PlotRefSpec): string {
  return `
      <article class="plot-ref-card" id="p-${r.id}">
        <h3>${r.title}</h3>
        <p>${r.summary}</p>
        ${r.intro && r.intro.length ? `<div class="plot-ref-intro">${r.intro.map((p) => `<p>${p}</p>`).join('')}</div>` : ''}
        ${r.possibilities && r.possibilities.length ? `<div class="plot-ref-possibilities"><h4>Common Possibilities</h4><ul>${r.possibilities.map((p) => `<li>${p}</li>`).join('')}</ul></div>` : ''}
        ${r.liveDemoIds && r.liveDemoIds.length ? `<div class="plot-ref-live"><h4>Live Demos</h4><div class="live-chip-row">${r.liveDemoIds.map((d) => `<a class="live-chip" href="#d-${d.id}">${d.label}</a>`).join('')}</div></div>` : ''}
        <div class="sig-list">${r.signatures.map((sig) => `<code>${esc(sig)}</code>`).join('')}</div>
        <details open>
          <summary>Example</summary>
          <pre><code>${esc(r.example)}</code></pre>
        </details>
        <div class="opts-table-wrap">
          <table class="opts-table">
            <thead>
              <tr><th>Option</th><th>Type</th><th>Default</th><th>Notes</th></tr>
            </thead>
            <tbody>
              ${r.options.map((o) => `<tr><td><code>${esc(o.name)}</code></td><td><code>${esc(o.type)}</code></td><td>${o.defaultValue ? `<code>${esc(o.defaultValue)}</code>` : ''}</td><td>${o.notes}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
        ${r.notes && r.notes.length ? `<ul>${r.notes.map((n) => `<li>${n}</li>`).join('')}</ul>` : ''}
      </article>
    `;
}

/* ── Category sidebar for Plot Types + individual plot pages ── */
function buildCategorySidebar(plotRefs: PlotRefSpec[], activePlotId?: string): string {
  return PLOT_CATEGORIES.map((cat) => {
    const plots = cat.ids
      .map((id) => plotRefs.find((r) => r.id === id))
      .filter((r): r is PlotRefSpec => Boolean(r));
    if (!plots.length) return '';
    const links = plots.map((r) =>
      `<a href="${plotPageHref(r.id)}"${r.id === activePlotId ? ' class="active"' : ''}>${r.title}</a>`
    ).join('');
    return `<h4>${cat.icon} ${cat.label}</h4>${links}`;
  }).join('');
}

/* ── Main Render ── */
export function render(root: HTMLElement, context: DocsRenderContext, guideSpecs: GuideSpec[], demoSpecs: DemoSpec[], plotRefs: PlotRefSpec[]): void {
  const { page } = context;
  const sections = Array.from(new Set(demoSpecs.map((s) => s.section)));
  const demoById = new Map(demoSpecs.map((d) => [d.id, d]));

  /* Active plot for dedicated pages */
  const activePlot = page === 'plot'
    ? plotRefs.find((r) => r.id === context.plotId) ?? plotRefs[0]
    : undefined;
  const activePlotDemos = activePlot?.liveDemoIds
    ?.map((d) => demoById.get(d.id))
    .filter((d): d is DemoSpec => Boolean(d)) ?? [];

  /* ── Top nav (3 items — always the same) ── */
  const pageLinks = [
    { id: 'overview' as const, href: '/docs.html', label: 'Overview' },
    { id: 'api' as const, href: '/docs-api.html', label: 'Plot Types' },
    { id: 'demos' as const, href: '/docs-demos.html', label: 'Demos' },
  ];
  const navActiveId = page === 'plot' ? 'api' : page;
  const pageNav = pageLinks.map((p) =>
    `<a href="${p.href}"${p.id === navActiveId ? ' class="active"' : ''}>${p.label}</a>`
  ).join('');

  /* ── Sidebar TOC varies by page ── */
  let tocContent = '';
  if (page === 'overview') {
    tocContent = `
            <h4>On This Page</h4>
            <a href="#categories">Plot Categories</a>
            <a href="#guide">Getting Started</a>
        `;
  } else if (page === 'api') {
    tocContent = buildCategorySidebar(plotRefs);
  } else if (page === 'plot') {
    tocContent = buildCategorySidebar(plotRefs, activePlot?.id);
    if (activePlot) {
      tocContent += `
                <h4 class="toc-sep">On This Page</h4>
                <a href="#p-${activePlot.id}">API Reference</a>
                ${activePlotDemos.length ? '<a href="#live-demos">Live Demos</a>' : ''}
            `;
    }
  } else if (page === 'demos') {
    tocContent = sections.map((s) =>
      `<a href="#s-${s.toLowerCase().replace(/\s+/g, '-')}">${s}</a>`
    ).join('');
  }

  /* ── Guide cards ── */
  const guideContent = guideSpecs.map((g) => `
      <article class="guide-card" id="g-${g.id}">
        <h3>${g.title}</h3>
        <p>${g.summary}</p>
        <ul>${g.bullets.map((b) => `<li>${b}</li>`).join('')}</ul>
      </article>
    `).join('');

  /* ── Main content ── */
  let heroTitle = '';
  let heroText = '';
  let mainContent = '';

  if (page === 'overview') {
    heroTitle = 'WebGPU Chart Documentation';
    heroText = 'GPU-accelerated, Makie-inspired plotting library. Browse plot types by category, explore live demos, or jump to any dedicated plot page.';
    const categoryCards = PLOT_CATEGORIES.map((cat) => {
      const plots = cat.ids
        .map((id) => plotRefs.find((r) => r.id === id))
        .filter((r): r is PlotRefSpec => Boolean(r));
      if (!plots.length) return '';
      const plotLinks = plots.map((r) =>
        `<a class="cat-plot-link" href="${plotPageHref(r.id)}">${r.title}</a>`
      ).join('');
      return `
              <article class="category-card" id="cat-${cat.label.toLowerCase().replace(/\s+/g, '-')}">
                <div class="cat-icon">${cat.icon}</div>
                <h3>${cat.label}</h3>
                <p>${plots.length} plot type${plots.length > 1 ? 's' : ''}</p>
                <div class="cat-links">${plotLinks}</div>
              </article>
            `;
    }).join('');
    mainContent = `
          <section id="categories">
            <h2>Plot Categories</h2>
            <div class="category-grid">${categoryCards}</div>
          </section>
          <section id="guide">
            <h2>Getting Started</h2>
            <div class="guide-grid">${guideContent}</div>
          </section>
        `;
  } else if (page === 'api') {
    heroTitle = 'Plot Types';
    heroText = 'Browse all available plot types organized by category. Click any plot to see its full API reference and live demos.';
    const categorySections = PLOT_CATEGORIES.map((cat) => {
      const plots = cat.ids
        .map((id) => plotRefs.find((r) => r.id === id))
        .filter((r): r is PlotRefSpec => Boolean(r));
      if (!plots.length) return '';
      const cards = plots.map((r) => `
              <a class="plot-index-card" href="${plotPageHref(r.id)}">
                <h3>${r.title}</h3>
                <p>${r.summary}</p>
                <span class="card-arrow">→</span>
              </a>
            `).join('');
      return `
              <section id="cat-${cat.label.toLowerCase().replace(/\s+/g, '-')}">
                <h2>${cat.icon} ${cat.label}</h2>
                <div class="plot-index-grid">${cards}</div>
              </section>
            `;
    }).join('');
    mainContent = categorySections;
  } else if (page === 'plot' && activePlot) {
    const catLabel = plotCategory(activePlot.id);
    heroTitle = activePlot.title;
    heroText = activePlot.summary;
    mainContent = `
          <nav class="breadcrumb">
            <a href="/docs-api.html">Plot Types</a>
            <span>›</span>
            <a href="/docs-api.html#cat-${catLabel.toLowerCase().replace(/\s+/g, '-')}">${catLabel}</a>
            <span>›</span>
            <span class="current">${activePlot.title}</span>
          </nav>
          <section id="api-ref">
            <div class="plot-ref-grid">${renderPlotRefCard(activePlot)}</div>
          </section>
          ${activePlotDemos.length ? `
            <section id="live-demos">
              <h2>Live Demos</h2>
              <p class="section-lead">Interactive chart instances — drag to pan, scroll to zoom.</p>
              <div class="grid">${renderDemoCards(activePlotDemos)}</div>
            </section>
          ` : ''}
        `;
  } else if (page === 'plot') {
    heroTitle = 'Plot Not Found';
    heroText = 'The requested plot type is not in the documentation.';
    mainContent = `
          <nav class="breadcrumb">
            <a href="/docs-api.html">Plot Types</a>
            <span>›</span>
            <span class="current">Not Found</span>
          </nav>
          <p>Try browsing <a href="/docs-api.html">all plot types</a>.</p>
        `;
  } else if (page === 'demos') {
    heroTitle = 'Demo Gallery';
    heroText = 'Live chart demos grouped by category. Each card mounts a real WebGPU chart instance when scrolled into view.';
    mainContent = renderDemoSections(demoSpecs, sections);
  }

  /* ── Assemble ── */
  root.innerHTML = `
      <div class="layout">
        <aside class="side">
          <div class="brand">
            <span>Documentation</span>
            <h1>WebGPU Chart</h1>
          </div>
          <nav class="page-links">${pageNav}</nav>
          <nav class="toc">${tocContent}</nav>
          <div class="links">
            <a href="/README.md" target="_blank" rel="noreferrer">README</a>
            <a href="/docs/API_REFERENCE.md" target="_blank" rel="noreferrer">Full API Reference</a>
            <a href="/docs/SCIENTIFIC_3D_WORKFLOWS.md" target="_blank" rel="noreferrer">3D Workflows</a>
            <a href="https://docs.makie.org/stable/" target="_blank" rel="noreferrer">Makie Reference</a>
            <button class="theme-toggle" id="theme-toggle" type="button">
              <span class="toggle-icon" id="toggle-icon">☀️</span>
              <span id="toggle-label">Light Mode</span>
            </button>
          </div>
        </aside>
        <main class="main">
          <header class="hero">
            <h2>${heroTitle}</h2>
            <p>${heroText}</p>
          </header>
          ${mainContent}
        </main>
      </div>
    `;
}
