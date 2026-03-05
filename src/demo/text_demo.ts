import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { AnnotationManager } from '../ui/annotations';
import { Interaction } from '../ui/interaction';

export class TextDemo {
    private fig: Figure;
    private container: HTMLElement;

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = 'text-demo-' + Math.random().toString(36).substring(2, 6);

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

        const ax = new Axis({ margins: { left: 60, right: 30, top: 40, bottom: 50 } });
        applyDemoAxisStyle(ax);
        ax.title = 'Text + Labels';
        ax.xTitle = 'X Axis';
        ax.yTitle = 'Y Axis';
        this.fig.addAxis(ax);

        ax.limits.xmin.set(0);
        ax.limits.xmax.set(10);
        ax.limits.ymin.set(0);
        ax.limits.ymax.set(10);

        const interaction = new Interaction(this.fig);
        const ann = new AnnotationManager(ax, this.container);
        ann.setInteraction(interaction);
        ax.annotations = ann;

        ann.addText({
            x: 2,
            y: 8.5,
            text: 'Rotated 20 deg',
            rotation: 20,
            fontSize: '14px',
            bgColor: '#ffffff',
            borderColor: '#333333',
            borderWidth: 1,
            padding: '6px 10px',
            boxStyle: 'round',
            useAnalytic: true
        });

        ann.addText({
            x: 7.5,
            y: 7.5,
            text: 'Circle label',
            rotation: -15,
            fontSize: '13px',
            bgColor: '#fff7ed',
            borderColor: '#d97706',
            borderWidth: 1,
            padding: '6px 10px',
            boxStyle: 'circle',
            useAnalytic: true
        });

        ann.addText({
            x: 3.0,
            y: 3.0,
            text: 'Square box',
            fontSize: '12px',
            bgColor: '#f0f9ff',
            borderColor: '#0284c7',
            borderWidth: 1,
            padding: '6px 10px',
            boxStyle: 'square',
            useAnalytic: false
        });

        ann.addText({
            x: 7.0,
            y: 2.5,
            text: 'Arrow box',
            fontSize: '12px',
            bgColor: '#fdf2f8',
            borderColor: '#be185d',
            borderWidth: 1,
            padding: '6px 10px',
            boxStyle: 'rarrow',
            toothSize: 14,
            useAnalytic: false
        });
    }
    dispose() {
        this.fig.dispose();
    }


}

export function launchTextDemo() {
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

    const demo = new TextDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}