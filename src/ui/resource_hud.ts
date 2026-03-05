import { formatBytes, resourceTracker } from '../core/resource_tracker';

export interface ResourceHudOptions {
    visible?: boolean;
    maxRows?: number;
    refreshMs?: number;
}

export class ResourceHud {
    private el: HTMLDivElement;
    private visible = false;
    private timer: number | null = null;
    private maxRows: number;
    private refreshMs: number;
    private maxLabelChars = 96;

    constructor(container: HTMLElement, options: ResourceHudOptions = {}) {
        this.el = document.createElement('div');
        this.el.style.position = 'absolute';
        this.el.style.top = '10px';
        this.el.style.right = '10px';
        this.el.style.padding = '8px 10px';
        this.el.style.background = 'rgba(10, 10, 10, 0.85)';
        this.el.style.color = '#fff';
        this.el.style.fontFamily = 'monospace';
        this.el.style.fontSize = '11px';
        this.el.style.borderRadius = '6px';
        this.el.style.zIndex = '1006';
        this.el.style.display = 'none';
        this.el.style.pointerEvents = 'none';
        this.el.style.minWidth = '240px';
        this.el.style.whiteSpace = 'pre';

        container.appendChild(this.el);

        this.maxRows = options.maxRows ?? 8;
        this.refreshMs = options.refreshMs ?? 500;

        if (options.visible) {
            this.show();
        }
    }

    show(): void {
        if (this.visible) return;
        this.visible = true;
        this.el.style.display = 'block';
        this.startTimer();
    }

    hide(): void {
        if (!this.visible) return;
        this.visible = false;
        this.el.style.display = 'none';
        this.stopTimer();
    }

    toggle(): void {
        if (this.visible) this.hide();
        else this.show();
    }

    isVisible(): boolean {
        return this.visible;
    }

    update(): void {
        if (!this.visible) return;
        const summary = resourceTracker.getSummary();
        const live = summary.live;
        const entries = resourceTracker.getLiveEntries(this.maxRows);

        const lines: string[] = [];
        lines.push('Resources');
        lines.push(`Total: ${formatBytes(summary.liveBytes)}`);
        lines.push(`Buffers: ${live.buffer} (${formatBytes(summary.liveBytesByType.buffer)})`);
        lines.push(`Textures: ${live.texture} (${formatBytes(summary.liveBytesByType.texture)})`);
        lines.push(`Pipelines: ${summary.created.pipeline}`);
        lines.push(`BindGroups: ${summary.created.bindGroup}`);

        if (entries.length > 0) {
            lines.push('');
            lines.push('Top Live');
            for (const entry of entries) {
                const safeLabel = this.normalizeLabel(entry.label);
                lines.push(`${entry.type}: ${safeLabel} (${formatBytes(entry.sizeBytes)})`);
            }
        }

        this.el.textContent = lines.join('\n');
    }

    private normalizeLabel(text: string): string {
        let out = text.replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/\s+/g, ' ').trim();
        if (out.length > this.maxLabelChars) {
            out = `${out.slice(0, this.maxLabelChars - 3)}...`;
        }
        return out || '(unnamed)';
    }

    private startTimer(): void {
        this.stopTimer();
        this.timer = window.setInterval(() => this.update(), this.refreshMs);
        this.update();
    }

    private stopTimer(): void {
        if (this.timer !== null) {
            window.clearInterval(this.timer);
            this.timer = null;
        }
    }

    dispose(): void {
        this.stopTimer();
        this.visible = false;
        this.el.remove();
    }
}
