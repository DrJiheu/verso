import type { RenderStats } from '../core/renderer';

export interface PerfHudOptions {
    visible?: boolean;
    updateIntervalMs?: number;
    extraLinesProvider?: () => string[];
}

export class PerfHud {
    private el: HTMLDivElement;
    private visible = false;
    private lastUpdate = 0;
    private updateIntervalMs: number;
    private fpsFrameCount = 0;
    private fpsLastTime = performance.now();
    private fps = 0;
    private extraLinesProvider?: () => string[];

    constructor(container: HTMLElement, options: PerfHudOptions = {}) {
        this.visible = options.visible ?? false;
        this.updateIntervalMs = options.updateIntervalMs ?? 200;
        this.extraLinesProvider = options.extraLinesProvider;
        this.el = document.createElement('div');
        Object.assign(this.el.style, {
            position: 'fixed',
            top: '56px',
            right: '12px',
            background: 'rgba(0, 0, 0, 0.75)',
            color: '#d6ffb7',
            fontFamily: 'monospace',
            fontSize: '12px',
            padding: '8px 10px',
            borderRadius: '6px',
            lineHeight: '1.4',
            zIndex: '100100',
            pointerEvents: 'none',
            display: this.visible ? 'block' : 'none',
            minWidth: '150px',
            whiteSpace: 'pre'
        });
        this.el.textContent = 'Perf HUD';
        container.appendChild(this.el);
    }

    setVisible(visible: boolean) {
        this.visible = visible;
        this.el.style.display = visible ? 'block' : 'none';
        if (visible) {
            this.lastUpdate = 0;
            this.fpsFrameCount = 0;
            this.fpsLastTime = performance.now();
        }
    }

    toggle() {
        this.setVisible(!this.visible);
    }

    isVisible(): boolean {
        return this.visible;
    }

    update(stats: RenderStats) {
        if (!this.visible) return;

        const now = performance.now();
        this.fpsFrameCount++;
        if (now - this.fpsLastTime >= 1000) {
            this.fps = Math.round((this.fpsFrameCount * 1000) / (now - this.fpsLastTime));
            this.fpsFrameCount = 0;
            this.fpsLastTime = now;
        }

        if (now - this.lastUpdate < this.updateIntervalMs) return;
        this.lastUpdate = now;

        const frameMs = stats.frameMs.toFixed(2);
        const compileMs = stats.compileMs.toFixed(2);
        const encodeMs = stats.encodeMs.toFixed(2);

        const lines = [
            `FPS: ${this.fps}`,
            `Frame: ${frameMs} ms`,
            `Compile: ${compileMs} ms`,
            `Encode: ${encodeMs} ms`,
            `Draws: ${stats.drawCalls}`,
            `Packets: ${stats.packetCount} (M:${stats.packetMain} O:${stats.packetOverlay} P:${stats.packetPicking})`,
            `Legacy: ${stats.legacyItems}`
        ];
        const extra = this.extraLinesProvider?.() ?? [];
        for (const line of extra) {
            lines.push(line);
        }
        this.el.textContent = lines.join('\n');
    }

    dispose() {
        if (this.el.parentElement) {
            this.el.parentElement.removeChild(this.el);
        }
    }
}
