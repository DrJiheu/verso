import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { contour } from '../plots/contour';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';

export class ContourLabelDemo {
    private fig: Figure;
    private container: HTMLElement;
    private cleanup: (() => void)[] = [];

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = 'contour-demo-' + Math.random().toString(36).substring(2, 6);

        if (!container.querySelector('canvas')) {
            const canvas = document.createElement('canvas');
            canvas.style.width = '100%';
            canvas.style.height = '100%';
            canvas.style.display = 'block';
            container.appendChild(canvas);
        }

        this.fig = new Figure(container.id);
        this.init();
    }

    private async init() {
        await this.fig.ready();

        const interaction = new Interaction(this.fig);
        new Toolbar(this.fig, this.container, {}, interaction);

        const ax = new Axis({ margins: { left: 60, right: 30, top: 40, bottom: 50 } });
        applyDemoAxisStyle(ax);
        ax.title = 'Contour Labels + Per-Level Styling';
        ax.xTitle = 'X';
        ax.yTitle = 'Y';
        this.fig.addAxis(ax);

        const gridW = 120;
        const gridH = 120;
        const values = new Float32Array(gridW * gridH);
        for (let j = 0; j < gridH; j++) {
            const y = (j / (gridH - 1)) * 6 - 3;
            for (let i = 0; i < gridW; i++) {
                const x = (i / (gridW - 1)) * 6 - 3;
                const r = Math.sqrt(x * x + y * y);
                values[j * gridW + i] = Math.sin(r * 2) + 0.3 * Math.cos(x * 2);
            }
        }

        const levels = 10;
        const plot = contour(ax, values, {
            width: gridW,
            height: gridH,
            extent: { xmin: -3, xmax: 3, ymin: -3, ymax: 3 },
            levels,
            colormap: 'viridis',
            labels: true,
            labelFontSize: 10,
            labelRotation: 'follow',
            labelLayer: 'text',
            levelWidths: Array.from({ length: levels }, (_, i) => 0.8 + i * 0.15),
            levelOpacities: Array.from({ length: levels }, (_, i) => 0.5 + i * 0.05)
        });

        ax.limits.xmin.set(-3);
        ax.limits.xmax.set(3);
        ax.limits.ymin.set(-3);
        ax.limits.ymax.set(3);

        this.buildPanel(plot);
    }

    private buildPanel(plot: ReturnType<typeof contour>) {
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
            zIndex: '1005'
        });

        const labelsToggle = document.createElement('input');
        labelsToggle.type = 'checkbox';
        labelsToggle.checked = true;
        panel.appendChild(labelsToggle);

        const labelsText = document.createElement('span');
        labelsText.textContent = ' Labels';
        labelsText.style.marginRight = '12px';
        panel.appendChild(labelsText);

        const followToggle = document.createElement('input');
        followToggle.type = 'checkbox';
        followToggle.checked = true;
        panel.appendChild(followToggle);

        const followText = document.createElement('span');
        followText.textContent = ' Follow';
        followText.style.marginRight = '12px';
        panel.appendChild(followText);

        const gapToggle = document.createElement('input');
        gapToggle.type = 'checkbox';
        gapToggle.checked = false;
        panel.appendChild(gapToggle);

        const gapText = document.createElement('span');
        gapText.textContent = ' Cut';
        gapText.style.marginRight = '12px';
        panel.appendChild(gapText);

        const fontSize = document.createElement('input');
        fontSize.type = 'range';
        fontSize.min = '8';
        fontSize.max = '16';
        fontSize.step = '1';
        fontSize.value = '10';
        panel.appendChild(fontSize);

        const sizeLabel = document.createElement('span');
        sizeLabel.textContent = ' Font: 10px';
        sizeLabel.style.marginLeft = '6px';
        panel.appendChild(sizeLabel);

        const boxOpacity = document.createElement('input');
        boxOpacity.type = 'range';
        boxOpacity.min = '0';
        boxOpacity.max = '1';
        boxOpacity.step = '0.05';
        boxOpacity.value = '0.7';
        boxOpacity.style.marginLeft = '12px';
        panel.appendChild(boxOpacity);

        const boxLabel = document.createElement('span');
        boxLabel.textContent = ' Box: 0.70';
        boxLabel.style.marginLeft = '6px';
        panel.appendChild(boxLabel);

        const textOpacity = document.createElement('input');
        textOpacity.type = 'range';
        textOpacity.min = '0';
        textOpacity.max = '1';
        textOpacity.step = '0.05';
        textOpacity.value = '1';
        textOpacity.style.marginLeft = '12px';
        panel.appendChild(textOpacity);

        const textLabel = document.createElement('span');
        textLabel.textContent = ' Text: 1.00';
        textLabel.style.marginLeft = '6px';
        panel.appendChild(textLabel);

        labelsToggle.onchange = () => plot.setOpts({ labels: labelsToggle.checked });
        followToggle.onchange = () => plot.setOpts({ labelRotation: followToggle.checked ? 'follow' : 'none' });
        gapToggle.onchange = () => plot.setOpts({ labelCut: gapToggle.checked });
        fontSize.oninput = () => {
            const v = parseInt(fontSize.value, 10);
            sizeLabel.textContent = ` Font: ${v}px`;
            plot.setOpts({ labelFontSize: v });
        };
        boxOpacity.oninput = () => {
            const v = parseFloat(boxOpacity.value);
            boxLabel.textContent = ` Box: ${v.toFixed(2)}`;
            plot.setOpts({ labelBoxOpacity: v, labelBorderWidth: v <= 0 ? 0 : 1 });
        };
        textOpacity.oninput = () => {
            const v = parseFloat(textOpacity.value);
            textLabel.textContent = ` Text: ${v.toFixed(2)}`;
            plot.setOpts({ labelTextOpacity: v });
        };

        this.container.appendChild(panel);
        this.cleanup.push(() => panel.remove());
    }

    dispose() {
        this.cleanup.forEach(fn => fn());
        this.cleanup = [];
        this.fig.dispose();
    }
}

export function launchContourLabelDemo() {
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

    const demo = new ContourLabelDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}