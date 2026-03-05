import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { lines } from '../plots/lines';
import { scatter } from '../plots/scatter';
import { AnnotationManager } from '../ui/annotations';
import { Interaction } from '../ui/interaction';
import { Observable } from '../reactive/observable';

export class FeatureGalleryDemo {
    private fig: Figure;

    constructor(container: HTMLElement) {
        if (!container.id) container.id = 'feature-demo-' + Math.random().toString(36).substring(2, 6);

        if (!container.querySelector('canvas')) {
            const canvas = document.createElement('canvas');
            canvas.style.width = '100%';
            canvas.style.height = '100%';
            container.appendChild(canvas);
        }

        this.fig = new Figure(container.id);
        this.init(container);
    }

    private async init(container: HTMLElement) {
        await this.fig.ready();

        const interaction = new Interaction(this.fig);

        const viewports = [
            { x: 0, y: 0, w: 0.5, h: 0.5 },
            { x: 0.5, y: 0, w: 0.5, h: 0.5 },
            { x: 0, y: 0.5, w: 0.5, h: 0.5 },
            { x: 0.5, y: 0.5, w: 0.5, h: 0.5 }
        ];

        // === Axis 1: Ticks, Labels, Grid ===
        const ax1 = new Axis({
            viewport: viewports[0],
            margins: { left: 55, right: 12, top: 28, bottom: 40 }
        });
        applyDemoAxisStyle(ax1);
        ax1.title = 'Ticks and Labels';
        ax1.xTitle = 'Distance (m)';
        ax1.yTitle = 'Voltage (V)';
        ax1.setOpts({
            backgroundColor: '#f7f9ff',
            theme: {
                xLabels: { format: 'auto', precision: 2 },
                yLabels: { format: 'auto', precision: 2 },
                grid: {
                    major: { visible: true, color: '#d7dde8', width: 1 },
                    minor: { visible: true, color: '#edf1f6', width: 1 }
                },
                ticks: {
                    major: { visible: true, length: 6, width: 1, direction: 'out' },
                    minor: { visible: true, length: 3, width: 1, direction: 'out' }
                }
            }
        });
        this.fig.addAxis(ax1);

        const x1 = new Float32Array(500);
        const y1 = new Float32Array(500);
        for (let i = 0; i < x1.length; i++) {
            x1[i] = i * 0.2;
            y1[i] = Math.sin(x1[i] * 0.6) * 2 + Math.cos(x1[i] * 0.1);
        }
        lines(ax1, x1, y1, { color: [0.1, 0.4, 0.9, 1], width: 2, softAA: 'analytic' });
        scatter(ax1, x1, y1, { color: [1, 0.5, 0.1, 0.8], size: 4, opacity: 0.8, shape: 'circle' });
        ax1.limits.xmin.set(0);
        ax1.limits.xmax.set(100);
        ax1.limits.ymin.set(-4);
        ax1.limits.ymax.set(4);

        // === Axis 2: Log + Symlog ===
        const ax2 = new Axis({
            viewport: viewports[1],
            margins: { left: 60, right: 12, top: 28, bottom: 40 },
            xScale: 'log',
            yScale: 'symlog',
            yLinearThresh: 1
        });
        applyDemoAxisStyle(ax2);
        ax2.title = 'Log and Symlog';
        ax2.xTitle = 'X (log)';
        ax2.yTitle = 'Y (symlog)';
        ax2.setOpts({
            theme: {
                xLabels: { format: 'auto' },
                yLabels: { format: 'auto' }
            }
        });
        this.fig.addAxis(ax2);

        const x2 = new Float32Array(400);
        const y2 = new Float32Array(400);
        for (let i = 0; i < x2.length; i++) {
            x2[i] = Math.pow(10, i / (x2.length - 1) * 3); // 1 to 1000
            y2[i] = Math.sin(Math.log10(x2[i]) * Math.PI) * 50;
        }
        lines(ax2, x2, y2, { color: [0.2, 0.7, 0.3, 1], width: 2 });
        scatter(ax2, x2, y2, { color: [0.9, 0.2, 0.2, 0.7], size: 4, opacity: 0.7 });
        ax2.limits.xmin.set(1);
        ax2.limits.xmax.set(1000);
        ax2.limits.ymin.set(-60);
        ax2.limits.ymax.set(60);

        // === Axis 3: Annotations + Analytic AA ===
        const ax3 = new Axis({
            viewport: viewports[2],
            margins: { left: 55, right: 12, top: 28, bottom: 40 }
        });
        applyDemoAxisStyle(ax3);
        ax3.title = 'Annotations and AA';
        ax3.xTitle = 'X';
        ax3.yTitle = 'Y';
        this.fig.addAxis(ax3);

        const x3 = new Float32Array(200);
        const y3 = new Float32Array(200);
        for (let i = 0; i < x3.length; i++) {
            x3[i] = i / (x3.length - 1) * 10;
            y3[i] = Math.sin(x3[i]) * 2 + 1.5;
        }
        lines(ax3, x3, y3, { color: [0.2, 0.2, 0.2, 1], width: 2 });
        ax3.limits.xmin.set(0);
        ax3.limits.xmax.set(10);
        ax3.limits.ymin.set(-1);
        ax3.limits.ymax.set(4);

        const ann3 = new AnnotationManager(ax3, container);
        ann3.setInteraction(interaction);
        ax3.annotations = ann3;

        ann3.addBand({
            axis: 'x',
            min: 2,
            max: 4,
            color: '#ffd54f',
            opacity: 0.25,
            edgeColor: '#f9a825',
            edgeWidth: 2
        });

        ann3.addLine({
            x1: 1,
            y1: 3.4,
            x2: 8,
            y2: 2.8,
            color: '#d32f2f',
            width: 2,
            arrowEnd: true,
            arrowSize: 12
        });

        ann3.addText({
            x: 3.2,
            y: 3.2,
            text: 'Round box',
            boxStyle: 'round',
            useAnalytic: true,
            rotation: 15,
            padding: '6px 10px',
            fontSize: '12px',
            bgColor: '#ffffff',
            borderColor: '#333333',
            borderWidth: 2
        });

        ann3.addText({
            x: 7.4,
            y: 1.0,
            text: 'Circle',
            boxStyle: 'circle',
            useAnalytic: true,
            rotation: -20,
            padding: '6px 10px',
            fontSize: '12px',
            bgColor: '#ffffff',
            borderColor: '#333333',
            borderWidth: 2
        });

        ann3.addText({
            x: 7.4,
            y: 2.4,
            text: 'Square',
            boxStyle: 'square',
            useAnalytic: false,
            rotation: 0,
            padding: '6px 10px',
            fontSize: '12px',
            bgColor: '#ffffff',
            borderColor: '#333333',
            borderWidth: 2
        });

        // === Axis 4: Performance + Secondary Axes ===
        const ax4 = new Axis({
            viewport: viewports[3],
            margins: { left: 55, right: 45, top: 28, bottom: 40 }
        });
        applyDemoAxisStyle(ax4);
        ax4.title = 'Performance and Secondary Axes';
        ax4.xTitle = 'Celsius';
        ax4.yTitle = 'Signal';
        ax4.secondaryX.enabled = true;
        ax4.secondaryX.mode = 'linked';
        ax4.secondaryX.scale = 'linear';
        ax4.secondaryX.forward = (c: number) => c * 1.8 + 32;
        ax4.secondaryX.inverse = (f: number) => (f - 32) / 1.8;
        ax4.secondaryY.enabled = true;
        ax4.secondaryY.mode = 'linked';
        ax4.secondaryY.scale = 'linear';
        ax4.secondaryY.forward = (v: number) => v * 0.1;
        ax4.secondaryY.inverse = (v: number) => v * 10;
        this.fig.addAxis(ax4);

        const nLine = 300000;
        const x4 = new Float32Array(nLine);
        const y4 = new Float32Array(nLine);
        for (let i = 0; i < nLine; i++) {
            const t = i / (nLine - 1);
            x4[i] = t * 100;
            y4[i] = Math.sin(t * 40) + Math.sin(t * 3) * 0.5;
        }
        lines(ax4, x4, y4, {
            color: [0.1, 0.6, 0.9, 1],
            width: 1.5,
            lodMode: 'force',
            lodResolution: 1.5,
            lodStrategy: 'minmax'
        });

        const nScatter = 150000;
        const xs = new Float32Array(nScatter);
        const ys = new Float32Array(nScatter);
        for (let i = 0; i < nScatter; i++) {
            xs[i] = Math.random() * 100;
            ys[i] = Math.sin(xs[i] * 0.2) + (Math.random() - 0.5) * 1.5;
        }
        const xObs = new Observable(xs);
        const yObs = new Observable(ys);
        scatter(ax4, xObs, yObs, {
            color: [0.9, 0.2, 0.2, 0.5],
            size: 4,
            maxPoints: 30000,
            sampling: 'stride',
            opacity: 0.6,
            shape: 'circle'
        });

        ax4.limits.xmin.set(0);
        ax4.limits.xmax.set(100);
        ax4.limits.ymin.set(-2.5);
        ax4.limits.ymax.set(2.5);
    }
}

export function launchFeatureGalleryDemo() {
    const container = document.createElement('div');
    Object.assign(container.style, {
        position: 'fixed',
        top: '0',
        left: '0',
        width: '100vw',
        height: '100vh',
        background: '#fff',
        zIndex: 99999
    });
    document.body.appendChild(container);

    const close = document.createElement('button');
    close.innerText = 'Close';
    Object.assign(close.style, {
        position: 'absolute',
        top: '10px',
        right: '10px',
        zIndex: 100000
    });
    close.onclick = () => container.remove();
    container.appendChild(close);

    new FeatureGalleryDemo(container);
}
