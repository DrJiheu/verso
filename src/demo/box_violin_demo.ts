import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { boxplot } from '../plots/boxplot';
import { violin } from '../plots/violin';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';

function randomNormal(mu: number, sigma: number): number {
    const u1 = Math.max(1e-12, Math.random());
    const u2 = Math.random();
    const z0 = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return mu + sigma * z0;
}

function makeSamples(mean: number, sigma: number, n: number): Float32Array {
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = randomNormal(mean, sigma);
    return out;
}

export class BoxViolinDemo {
    private fig: Figure;
    private container: HTMLElement;

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = 'box-violin-demo-' + Math.random().toString(36).substring(2, 6);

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

        const top = new Axis({
            viewport: { x: 0.0, y: 0.0, w: 1.0, h: 0.5 },
            margins: { left: 64, right: 22, top: 34, bottom: 42 }
        });
        const bottom = new Axis({
            viewport: { x: 0.0, y: 0.5, w: 1.0, h: 0.5 },
            margins: { left: 64, right: 22, top: 34, bottom: 54 }
        });

        applyDemoAxisStyle(top);
        applyDemoAxisStyle(bottom);
        top.title = 'Box Plot';
        bottom.title = 'Violin Plot';
        top.xTitle = 'Group';
        bottom.xTitle = 'Group';
        top.yTitle = 'Value';
        bottom.yTitle = 'Value';

        this.fig.addAxis(top);
        this.fig.addAxis(bottom);

        const groups = ['A', 'B', 'C', 'D'];
        const x = new Float32Array(groups.length);
        for (let i = 0; i < groups.length; i++) x[i] = i + 1;

        const samples = [
            makeSamples(2.4, 0.6, 200),
            makeSamples(3.0, 0.45, 200),
            makeSamples(3.7, 0.7, 220),
            makeSamples(4.1, 0.5, 220)
        ];

        boxplot(top, x, samples, {
            name: 'Distribution',
            width: 0.6,
            boxColor: '#93c5fd',
            whiskerColor: '#1f2937',
            medianColor: '#dc2626',
            outlierColor: '#475569'
        });
        top.setCategories('x', groups);
        top.limits.xmin.set(0.3);
        top.limits.xmax.set(groups.length + 0.7);
        top.autoscale(0.12);

        violin(bottom, x, samples, {
            name: 'Density',
            width: 0.8,
            outlines: true,
            showMedian: true,
            colors: ['#60a5fa', '#34d399', '#f59e0b', '#f472b6']
        });
        bottom.setCategories('x', groups);
        bottom.limits.xmin.set(0.3);
        bottom.limits.xmax.set(groups.length + 0.7);
        bottom.autoscale(0.12);
    }

    dispose() {
        this.fig.dispose();
    }
}

export function launchBoxViolinDemo() {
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

    const demo = new BoxViolinDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}
