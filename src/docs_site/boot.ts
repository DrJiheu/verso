import type { DemoDisposer, DemoSpec } from './types';
import { parseDocsContext } from './helpers';
import { guides } from './guides';
import { demos } from './demos';
import { plotReferences } from './plot_references';
import { render } from './renderers';

export async function boot(): Promise<void> {
    const root = document.getElementById('docs-root');
    if (!root) return;
    const context = parseDocsContext(document.body);
    const guideSpecs = guides();
    const demoSpecs = demos();
    const plotRefs = plotReferences();
    render(root, context, guideSpecs, demoSpecs, plotRefs);

    // ── Theme toggle ──
    const savedTheme = localStorage.getItem('docs-theme') ?? 'dark';
    document.documentElement.setAttribute('data-theme', savedTheme);

    const updateToggleUI = (theme: string) => {
        const icon = document.getElementById('toggle-icon');
        const label = document.getElementById('toggle-label');
        if (icon) icon.textContent = theme === 'dark' ? '☀️' : '🌙';
        if (label) label.textContent = theme === 'dark' ? 'Light Mode' : 'Dark Mode';
    };
    updateToggleUI(savedTheme);

    const toggleBtn = document.getElementById('theme-toggle');
    toggleBtn?.addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme') ?? 'dark';
        const next = current === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        localStorage.setItem('docs-theme', next);
        updateToggleUI(next);
    });

    if (!navigator.gpu) {
        const warn = document.createElement('div');
        warn.className = 'gpu-warning';
        warn.textContent = 'WebGPU unavailable in this browser context. Live demos are disabled.';
        document.body.appendChild(warn);
        return;
    }

    const mounted = new Set<string>();
    const disposers = new Map<string, DemoDisposer>();
    const map = new Map(demoSpecs.map((d: DemoSpec) => [d.id, d]));
    const cards = Array.from(document.querySelectorAll<HTMLElement>('.demo-card'));

    const mount = async (card: HTMLElement): Promise<void> => {
        const id = card.dataset.demoId;
        if (!id || mounted.has(id)) return;
        const spec = map.get(id);
        if (!spec) return;
        const stage = card.querySelector<HTMLElement>(`.stage#demo-${id}`);
        const status = card.querySelector<HTMLElement>(`.status#status-${id}`);
        if (!stage || !status) return;
        stage.replaceChildren();
        mounted.add(id);
        status.textContent = 'Loading...';
        try {
            const dispose = await spec.mount(stage.id);
            if (typeof dispose === 'function') disposers.set(id, dispose);
            status.textContent = 'Live demo';
            status.classList.add('live');
        } catch (e) {
            status.textContent = `Failed: ${e instanceof Error ? e.message : String(e)}`;
            status.classList.add('error');
        }
    };

    const observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            void mount(entry.target as HTMLElement);
            observer.unobserve(entry.target);
        }
    }, { rootMargin: '220px 0px' });

    for (const card of cards) observer.observe(card);
    window.addEventListener('beforeunload', () => {
        for (const d of disposers.values()) d();
        disposers.clear();
    });
}
