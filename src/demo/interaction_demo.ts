import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { scatter } from '../plots/scatter';
import { Interaction, type ToolType } from '../ui/interaction';

export class InteractionDemo {
    private fig: Figure;
    private container: HTMLElement;
    private interaction: Interaction;
    private cleanup: (() => void)[] = [];

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = 'interaction-demo-' + Math.random().toString(36).substring(2, 6);

        if (!container.querySelector('canvas')) {
            const canvas = document.createElement('canvas');
            canvas.style.width = '100%';
            canvas.style.height = '100%';
            canvas.style.display = 'block';
            container.appendChild(canvas);
        }

        this.fig = new Figure(container.id);
        this.interaction = new Interaction(this.fig);
        this.init();
    }

    private async init() {
        await this.fig.ready();

        const ax = new Axis({ margins: { left: 60, right: 30, top: 40, bottom: 50 } });
        applyDemoAxisStyle(ax);
        ax.title = 'Interaction Tools';
        ax.xTitle = 'X';
        ax.yTitle = 'Y';
        this.fig.addAxis(ax);

        const count = 1500;
        const x = new Float32Array(count);
        const y = new Float32Array(count);
        for (let i = 0; i < count; i++) {
            const t = Math.random() * Math.PI * 2;
            const r = 1.0 + Math.random() * 2.0;
            x[i] = Math.cos(t) * r + (Math.random() - 0.5) * 0.3;
            y[i] = Math.sin(t) * r + (Math.random() - 0.5) * 0.3;
        }

        scatter(ax, x, y, { color: [0.2, 0.6, 1, 0.85], size: 5, opacity: 0.9 });

        ax.limits.xmin.set(-3.2);
        ax.limits.xmax.set(3.2);
        ax.limits.ymin.set(-3.2);
        ax.limits.ymax.set(3.2);

        this.interaction.setTooltipEnabled(true);
        this.interaction.setCrosshairEnabled(true);
        this.interaction.setSelectionEnabled(true);

        this.buildPanel();
    }

    private buildPanel() {
        const panel = document.createElement('div');
        Object.assign(panel.style, {
            position: 'absolute',
            left: '20px',
            top: '70px',
            background: 'rgba(255,255,255,0.95)',
            border: '1px solid #ccc',
            borderRadius: '6px',
            padding: '10px',
            fontSize: '12px',
            zIndex: '1005',
            minWidth: '220px'
        });

        const tools: { id: ToolType; label: string }[] = [
            { id: 'Pan', label: 'Pan' },
            { id: 'Zoom', label: 'Zoom' },
            { id: 'Brush', label: 'Brush' },
            { id: 'Lasso', label: 'Lasso' },
            { id: 'SliceX', label: 'Slice X' },
            { id: 'SliceY', label: 'Slice Y' }
        ];

        const buttonRow = document.createElement('div');
        buttonRow.style.display = 'flex';
        buttonRow.style.flexWrap = 'wrap';
        buttonRow.style.gap = '6px';
        panel.appendChild(buttonRow);

        const buttons = new Map<ToolType, HTMLButtonElement>();
        for (const tool of tools) {
            const btn = document.createElement('button');
            btn.textContent = tool.label;
            btn.style.padding = '4px 6px';
            btn.onclick = () => this.interaction.setTool(tool.id);
            buttonRow.appendChild(btn);
            buttons.set(tool.id, btn);
        }

        const toggleRow = document.createElement('div');
        toggleRow.style.marginTop = '8px';
        toggleRow.style.display = 'grid';
        toggleRow.style.gridTemplateColumns = 'auto auto';
        toggleRow.style.gap = '6px 8px';
        panel.appendChild(toggleRow);

        const addToggle = (label: string, initial: boolean, onChange: (v: boolean) => void) => {
            const wrap = document.createElement('label');
            wrap.style.display = 'flex';
            wrap.style.alignItems = 'center';
            wrap.style.gap = '6px';
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.checked = initial;
            input.onchange = () => onChange(input.checked);
            const span = document.createElement('span');
            span.textContent = label;
            wrap.appendChild(input);
            wrap.appendChild(span);
            toggleRow.appendChild(wrap);
        };

        addToggle('Tooltip', true, (v) => this.interaction.setTooltipEnabled(v));
        addToggle('Crosshair', true, (v) => this.interaction.setCrosshairEnabled(v));
        addToggle('Selection', true, (v) => this.interaction.setSelectionEnabled(v));

        const status = document.createElement('div');
        status.style.marginTop = '8px';
        status.style.fontFamily = 'monospace';
        status.textContent = 'Selection: none';
        panel.appendChild(status);

        this.interaction.onSelection = (summary) => {
            const total = summary.entries.reduce((acc, e) => acc + e.count, 0);
            status.textContent = `Selection: ${total} points`;
        };

        this.interaction.subscribeToolChange((tool) => {
            for (const [key, btn] of buttons) {
                const active = key === tool;
                btn.style.background = active ? '#2563eb' : '';
                btn.style.color = active ? '#fff' : '';
            }
        });

        this.container.appendChild(panel);
        this.cleanup.push(() => panel.remove());
    }

    dispose() {
        this.cleanup.forEach(fn => fn());
        this.cleanup = [];
        this.fig.dispose();
    }
}

export function launchInteractionDemo() {
    const container = document.createElement('div');
    Object.assign(container.style, {
        position: 'fixed',
        top: '0',
        left: '0',
        width: '100vw',
        height: '100vh',
        background: '#fff',
        zIndex: '99999'
    });
    document.body.appendChild(container);

    const closeBtn = document.createElement('button');
    closeBtn.textContent = 'Close Demo';
    Object.assign(closeBtn.style, {
        position: 'absolute',
        top: '10px',
        right: '10px',
        zIndex: '100000'
    });

    const demo = new InteractionDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}