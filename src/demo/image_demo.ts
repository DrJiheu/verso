import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { image } from '../plots/image';
import { lines } from '../plots/lines';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';

export class ImageDemo {
    private fig: Figure;
    private container: HTMLElement;
    private cleanup: (() => void)[] = [];

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = 'image-demo-' + Math.random().toString(36).substring(2, 6);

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

        const ax = new Axis({ margins: { left: 60, right: 60, top: 40, bottom: 50 } });
        applyDemoAxisStyle(ax);
        ax.title = 'Image Plot (RGBA, extent + origin)';
        ax.xTitle = 'X';
        ax.yTitle = 'Y';
        this.fig.addAxis(ax);

        const width = 256;
        const height = 192;
        const data = new Uint8ClampedArray(width * height * 4);
        for (let y = 0; y < height; y++) {
            const ty = y / (height - 1);
            for (let x = 0; x < width; x++) {
                const tx = x / (width - 1);
                const i = (y * width + x) * 4;
                const wave = 0.5 + 0.5 * Math.sin(tx * Math.PI * 4) * Math.cos(ty * Math.PI * 3);
                data[i + 0] = Math.round(255 * (0.2 + 0.8 * tx));
                data[i + 1] = Math.round(255 * (0.2 + 0.8 * ty));
                data[i + 2] = Math.round(255 * wave);
                data[i + 3] = 255;
            }
        }

        const img = image(ax, data, {
            width,
            height,
            extent: { xmin: 0, xmax: 10, ymin: 0, ymax: 7.5 },
            origin: 'lower',
            interpolation: 'nearest',
            opacity: 1.0
        });

        const xLine = new Float32Array([0, 10]);
        const yLine = new Float32Array([0, 7.5]);
        lines(ax, xLine, yLine, { color: [1, 1, 1, 0.8], width: 1.5 });

        ax.limits.xmin.set(0);
        ax.limits.xmax.set(10);
        ax.limits.ymin.set(0);
        ax.limits.ymax.set(7.5);

        this.buildPanel(img);
    }

    private buildPanel(img: ReturnType<typeof image>) {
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

        const interp = document.createElement('select');
        ['nearest', 'linear'].forEach(v => {
            const opt = document.createElement('option');
            opt.value = v;
            opt.textContent = `Interpolation: ${v}`;
            interp.appendChild(opt);
        });
        interp.value = 'nearest';
        panel.appendChild(interp);

        const origin = document.createElement('select');
        ['lower', 'upper'].forEach(v => {
            const opt = document.createElement('option');
            opt.value = v;
            opt.textContent = `Origin: ${v}`;
            origin.appendChild(opt);
        });
        origin.value = 'lower';
        origin.style.marginLeft = '8px';
        panel.appendChild(origin);

        const opacity = document.createElement('input');
        opacity.type = 'range';
        opacity.min = '0';
        opacity.max = '1';
        opacity.step = '0.05';
        opacity.value = '1';
        opacity.style.marginLeft = '8px';
        panel.appendChild(opacity);

        const opacityLabel = document.createElement('span');
        opacityLabel.textContent = 'Opacity: 1.00';
        opacityLabel.style.marginLeft = '6px';
        panel.appendChild(opacityLabel);

        interp.onchange = () => img.setOpts({ interpolation: interp.value as 'nearest' | 'linear' });
        origin.onchange = () => img.setOpts({ origin: origin.value as 'lower' | 'upper' });
        opacity.oninput = () => {
            const v = parseFloat(opacity.value);
            opacityLabel.textContent = `Opacity: ${v.toFixed(2)}`;
            img.setOpts({ opacity: v });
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

export function launchImageDemo() {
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

    const demo = new ImageDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}