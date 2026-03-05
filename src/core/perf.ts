export class PerfMonitor {
    private fpsElement: HTMLDivElement;
    private lastTime = 0;
    private frameCount = 0;
    private lastFpsUpdate = 0;
    private active = false;

    constructor(enabled: boolean = false) {
        this.active = enabled;
        this.fpsElement = document.createElement('div');
        Object.assign(this.fpsElement.style, {
            position: 'fixed',
            top: '56px',
            right: '12px',
            color: '#0f0',
            fontFamily: 'monospace',
            fontSize: '12px',
            backgroundColor: 'rgba(0, 0, 0, 0.7)',
            padding: '8px',
            borderRadius: '4px',
            pointerEvents: 'none',
            zIndex: '100100',
            minWidth: '100px',
            textAlign: 'right',
            display: enabled ? 'block' : 'none'
        });
        document.body.appendChild(this.fpsElement);
    }

    setVisible(visible: boolean) {
        this.active = visible;
        this.fpsElement.style.display = visible ? 'block' : 'none';
        if (visible) {
            this.frameCount = 0;
            this.lastTime = performance.now();
        }
    }

    toggle() {
        this.setVisible(!this.active);
    }

    isVisible(): boolean {
        return this.active;
    }

    update() {
        if (!this.active) return;

        const now = performance.now();
        this.frameCount++;

        if (now - this.lastFpsUpdate >= 1000) {
            const fps = this.frameCount;
            const frameTime = (now - this.lastTime).toFixed(2);
            this.fpsElement.textContent = `FPS: ${fps}\nFrame: ${frameTime}ms`;
            this.fpsElement.style.whiteSpace = 'pre';
            this.fpsElement.style.color = '#0f0';

            this.frameCount = 0;
            this.lastFpsUpdate = now;
        }
        this.lastTime = now;
    }

    dispose() {
        this.active = false;
        if (this.fpsElement && this.fpsElement.parentElement) {
            this.fpsElement.parentElement.removeChild(this.fpsElement);
        }
    }
}
