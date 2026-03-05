export class PerformanceMonitor {
    private el: HTMLDivElement;
    private frameCount = 0;
    private lastTime = performance.now();
    private isRunning = false;
    private container: HTMLElement;

    constructor(container: HTMLElement) {
        this.container = container;
        this.el = document.createElement('div');
        Object.assign(this.el.style, {
            position: 'absolute',
            top: '10px',
            right: '10px',
            padding: '4px 8px',
            background: 'rgba(0, 0, 0, 0.7)',
            color: '#0f0',
            fontFamily: 'monospace',
            fontSize: '12px',
            borderRadius: '4px',
            zIndex: '2000',
            display: 'none',
            pointerEvents: 'none'
        });
        this.el.textContent = 'FPS: --';
        this.container.appendChild(this.el);
    }

    public setVisible(visible: boolean) {
        this.el.style.display = visible ? 'block' : 'none';
        if (visible && !this.isRunning) {
            this.isRunning = true;
            this.update();
        } else if (!visible) {
            this.isRunning = false;
        }
    }

    public isVisible(): boolean {
        return this.el.style.display !== 'none';
    }

    private update = () => {
        if (!this.isRunning) return;

        this.frameCount++;
        const now = performance.now();
        if (now - this.lastTime >= 1000) {
            const fps = Math.round(this.frameCount * 1000 / (now - this.lastTime));
            this.el.textContent = `FPS: ${fps}`;
            this.frameCount = 0;
            this.lastTime = now;
        }
        requestAnimationFrame(this.update);
    }
}
