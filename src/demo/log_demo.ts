import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { lines } from '../plots/lines';
import { scatter } from '../plots/scatter';
import { Interaction } from '../ui/interaction';

export class LogDemo {
    private fig: Figure;

    constructor(container: HTMLElement) {
        if (!container.id) container.id = 'log-demo-' + Math.random().toString(36).substr(2, 5);

        // Ensure canvas
        if (!container.querySelector('canvas')) {
            const canvas = document.createElement('canvas');
            canvas.style.width = '100%';
            canvas.style.height = '100%';
            container.appendChild(canvas);
        }

        this.fig = new Figure(container.id);
        this.init();
    }

    private async init() {
        await this.fig.ready();

        // 1. Log-Y Axis
        const ax = new Axis({
            yScale: 'log',
            // viewport: { x: 0, y: 0, w: 1, h: 0.5 },
            margins: { left: 60, right: 20, top: 20, bottom: 40 }
        });
        applyDemoAxisStyle(ax);
        ax.setOpts({
            theme: {
                xLabels: { format: 'auto' },
                yLabels: { format: 'auto' }
            }
        });
        ax.title = 'Log Scale Demo';
        ax.xTitle = 'X (linear)';
        ax.yTitle = 'Y (log)';
        this.fig.addAxis(ax);

        // Data: y = 10^x for x in [0, 4]
        // On Log-Y, this should be a straight line.
        const N = 100;
        const x = new Float32Array(N);
        const y = new Float32Array(N);
        for (let i = 0; i < N; i++) {
            x[i] = i / (N - 1) * 4; // 0 to 4
            y[i] = Math.pow(10, x[i]); // 1 to 10000
        }

        lines(ax, x, y, {
            name: 'Exponential (Should optionally be straight)',
            color: [0, 0.5, 1, 1],
            width: 3
        });

        scatter(ax, x, y, {
            name: 'Points',
            color: [1, 0, 0, 1],
            size: 5
        });

        // Add some noise around y=x for linear comparison? 
        // No, let's keep it simple.

        // Initial Limits
        ax.limits.xmin.set(0);
        ax.limits.xmax.set(4);
        ax.limits.ymin.set(1);
        ax.limits.ymax.set(10000);

        // Interaction
        new Interaction(this.fig);
    }
}

export function launchLogDemo() {
    const container = document.createElement('div');
    Object.assign(container.style, {
        position: 'fixed', top: '0', left: '0', width: '100vw', height: '100vh',
        background: '#fff', zIndex: 99999
    });
    document.body.appendChild(container);

    const close = document.createElement('button');
    close.innerText = 'Close';
    Object.assign(close.style, {
        position: 'absolute', top: '10px', right: '10px', zIndex: 100000
    });
    close.onclick = () => container.remove();
    container.appendChild(close);

    new LogDemo(container);
}
