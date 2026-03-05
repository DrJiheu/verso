import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { lines } from '../plots/lines';
import { scatter } from '../plots/scatter';
import { Observable } from '../reactive/observable';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';
import { loadCsv, type CsvTable } from '../data/loaders';

type SeedData = {
    x: Float32Array;
    y: Float32Array;
};

type StreamSource = 'generator' | 'csv' | 'ws';

export class StreamDemo {
    private fig: Figure;
    private container: HTMLElement;
    private cleanup: (() => void)[] = [];
    private timer: number | null = null;
    private csvTimer: number | null = null;
    private running = true;
    private maxPoints = 800;
    private windowSpan = 20;
    private intervalMs = 40;
    private source: StreamSource = 'generator';
    private csvUrl = '/data/stream.csv';
    private csvPollMs = 1000;
    private csvLastCount = 0;
    private wsUrl = 'ws://localhost:8080';
    private ws: WebSocket | null = null;

    private x = new Float32Array(0);
    private y = new Float32Array(0);
    private xObs = new Observable<Float32Array>(new Float32Array(0));
    private yObs = new Observable<Float32Array>(new Float32Array(0));
    private lastXObs = new Observable<Float32Array>(new Float32Array(0));
    private lastYObs = new Observable<Float32Array>(new Float32Array(0));
    private t = 0;

    constructor(container: HTMLElement) {
        this.container = container;
        if (!container.id) container.id = 'stream-demo-' + Math.random().toString(36).substring(2, 6);

        if (!container.querySelector('canvas')) {
            const canvas = document.createElement('canvas');
            canvas.style.width = '100%';
            canvas.style.height = '100%';
            canvas.style.display = 'block';
            container.appendChild(canvas);
        }

        this.fig = new Figure(container.id);
        void this.init();
    }

    private async init() {
        await this.fig.ready();

        const interaction = new Interaction(this.fig);
        new Toolbar(this.fig, this.container, {}, interaction);

        const ax = new Axis({ margins: { left: 60, right: 20, top: 40, bottom: 40 } });
        applyDemoAxisStyle(ax);
        ax.title = 'Streaming Time Series (Live Updates)';
        ax.xTitle = 'Time (s)';
        ax.yTitle = 'Value';
        this.fig.addAxis(ax);

        const seed = await this.loadSeed();
        this.initializeSeries(seed);

        lines(ax, this.xObs, this.yObs, { name: 'Signal', color: [0.2, 0.7, 1, 1], width: 2 });
        scatter(ax, this.lastXObs, this.lastYObs, { name: 'Latest', color: [1, 0.4, 0.1, 0.9], size: 6, zOrder: 0.2 });

        ax.limits.xmin.set(Math.max(0, this.t - this.windowSpan));
        ax.limits.xmax.set(this.t);
        ax.limits.ymin.set(-2);
        ax.limits.ymax.set(2);

        this.buildPanel();
        this.setSource(this.source);
    }

    private async loadSeed(): Promise<SeedData> {
        try {
            const table = await loadCsv('/data/stream.csv');
            const x = table.columns.t ?? new Float32Array(0);
            const y = table.columns.value ?? new Float32Array(0);
            if (x.length > 0 && y.length > 0) {
                return { x, y };
            }
        } catch {
            // Ignore and fall back to generated seed
        }

        const count = 200;
        const x = new Float32Array(count);
        const y = new Float32Array(count);
        for (let i = 0; i < count; i++) {
            const t = i * 0.05;
            x[i] = t;
            y[i] = Math.sin(t * 0.7) + 0.3 * Math.cos(t * 1.9);
        }
        return { x, y };
    }

    private initializeSeries(seed: SeedData) {
        const start = Math.max(0, seed.x.length - this.maxPoints);
        this.x = seed.x.slice(start);
        this.y = seed.y.slice(start);
        this.xObs.set(this.x);
        this.yObs.set(this.y);

        if (this.x.length > 0) {
            this.t = this.x[this.x.length - 1];
            this.lastXObs.set(new Float32Array([this.t]));
            this.lastYObs.set(new Float32Array([this.y[this.y.length - 1]]));
        }
    }

    private setSource(source: StreamSource) {
        this.source = source;
        this.stopGenerator();
        this.stopCsvPolling();
        this.closeWebSocket();

        if (source === 'generator') {
            this.startGenerator();
        } else if (source === 'csv') {
            this.csvLastCount = 0;
            this.startCsvPolling();
        } else if (source === 'ws') {
            this.openWebSocket();
        }
    }

    private extractCsvSeries(table: CsvTable): SeedData {
        const headers = table.headers;
        const fallback = headers.length > 0 ? headers[0] : undefined;
        const fallbackY = headers.length > 1 ? headers[1] : undefined;
        const x = table.columns.t ?? (fallback ? table.columns[fallback] : undefined) ?? new Float32Array(0);
        const y = table.columns.value ?? (fallbackY ? table.columns[fallbackY] : undefined) ?? new Float32Array(0);
        return { x, y };
    }

    private startCsvPolling() {
        this.stopCsvPolling();
        this.csvTimer = window.setInterval(() => {
            void this.pollCsv();
        }, this.csvPollMs);
        void this.pollCsv();
    }

    private stopCsvPolling() {
        if (this.csvTimer !== null) {
            window.clearInterval(this.csvTimer);
            this.csvTimer = null;
        }
    }

    private async pollCsv() {
        if (this.source !== 'csv') return;
        try {
            const table = await loadCsv(this.csvUrl, { hasHeader: true });
            const { x, y } = this.extractCsvSeries(table);
            if (x.length === 0 || y.length === 0) return;

            if (!this.running) {
                this.csvLastCount = Math.min(x.length, y.length);
                return;
            }

            if (this.csvLastCount === 0) {
                this.initializeSeries({ x, y });
                this.csvLastCount = Math.min(x.length, y.length);
                return;
            }

            const count = Math.min(x.length, y.length);
            if (count > this.csvLastCount) {
                this.appendPoints(x, y, this.csvLastCount);
                this.csvLastCount = count;
            }
        } catch (err) {
            console.warn('[StreamDemo] CSV poll failed:', err);
        }
    }

    private openWebSocket() {
        this.closeWebSocket();
        if (!this.wsUrl) return;
        try {
            const ws = new WebSocket(this.wsUrl);
            this.ws = ws;

            ws.onmessage = (event) => {
                if (this.source !== 'ws') return;
                if (!this.running) return;
                const payload = String(event.data ?? '').trim();
                if (!payload) return;
                let time: number | null = null;
                let value: number | null = null;
                try {
                    const parsed = JSON.parse(payload);
                    time = Number(parsed.t ?? parsed.time);
                    value = Number(parsed.value ?? parsed.v);
                } catch {
                    const parts = payload.split(',');
                    if (parts.length >= 2) {
                        time = Number(parts[0]);
                        value = Number(parts[1]);
                    }
                }
                if (time === null || value === null) return;
                if (!isFinite(time) || !isFinite(value)) return;
                this.appendPoint(time, value);
            };

            ws.onclose = () => {
                if (this.ws === ws) this.ws = null;
            };
            ws.onerror = () => {
                if (this.ws === ws) this.ws = null;
            };
        } catch (err) {
            console.warn('[StreamDemo] WebSocket failed:', err);
        }
    }

    private closeWebSocket() {
        if (this.ws) {
            this.ws.close();
            this.ws = null;
        }
    }

    private startGenerator() {
        this.stopGenerator();
        this.timer = window.setInterval(() => this.tickGenerator(), this.intervalMs);
    }

    private stopGenerator() {
        if (this.timer !== null) {
            window.clearInterval(this.timer);
            this.timer = null;
        }
    }

    private tickGenerator() {
        if (!this.running || this.source !== 'generator') return;

        const dt = 0.05;
        const nextTime = this.t + dt;
        const value = Math.sin(nextTime * 0.7) + 0.3 * Math.cos(nextTime * 1.9) + (Math.random() - 0.5) * 0.1;
        this.appendPoint(nextTime, value);
    }

    private appendPoint(time: number, value: number) {
        if (!this.running) return;

        const nextLen = Math.min(this.maxPoints, this.x.length + 1);
        const newX = new Float32Array(nextLen);
        const newY = new Float32Array(nextLen);

        if (this.x.length < this.maxPoints) {
            newX.set(this.x, 0);
            newY.set(this.y, 0);
            newX[this.x.length] = time;
            newY[this.y.length] = value;
        } else {
            newX.set(this.x.subarray(1), 0);
            newY.set(this.y.subarray(1), 0);
            newX[this.maxPoints - 1] = time;
            newY[this.maxPoints - 1] = value;
        }

        this.x = newX;
        this.y = newY;
        this.t = time;

        this.xObs.set(newX);
        this.yObs.set(newY);
        this.lastXObs.set(new Float32Array([time]));
        this.lastYObs.set(new Float32Array([value]));

        const ax = this.fig.axes[0];
        if (ax) {
            ax.limits.xmin.set(this.t - this.windowSpan);
            ax.limits.xmax.set(this.t);
        }
    }

    private appendPoints(xs: Float32Array, ys: Float32Array, startIndex: number) {
        const count = Math.min(xs.length, ys.length);
        for (let i = startIndex; i < count; i++) {
            const xv = xs[i];
            const yv = ys[i];
            if (!isFinite(xv) || !isFinite(yv)) continue;
            this.appendPoint(xv, yv);
        }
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
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            minWidth: '180px'
        });

        const sourceRow = document.createElement('label');
        sourceRow.textContent = 'Source';
        sourceRow.style.display = 'flex';
        sourceRow.style.flexDirection = 'column';
        const sourceSelect = document.createElement('select');
        [
            { label: 'Generator', value: 'generator' },
            { label: 'CSV Poll', value: 'csv' },
            { label: 'WebSocket', value: 'ws' }
        ].forEach((opt) => {
            const option = document.createElement('option');
            option.value = opt.value;
            option.textContent = opt.label;
            sourceSelect.appendChild(option);
        });
        sourceSelect.value = this.source;
        sourceSelect.onchange = () => {
            this.setSource(sourceSelect.value as StreamSource);
            updateSourcePanels();
        };
        sourceRow.appendChild(sourceSelect);
        panel.appendChild(sourceRow);

        const toggle = document.createElement('button');
        toggle.textContent = 'Pause';
        toggle.onclick = () => {
            this.running = !this.running;
            toggle.textContent = this.running ? 'Pause' : 'Resume';
        };
        panel.appendChild(toggle);

        const speedRow = document.createElement('label');
        speedRow.textContent = 'Update Interval (ms)';
        speedRow.style.display = 'flex';
        speedRow.style.flexDirection = 'column';
        const speedInput = document.createElement('input');
        speedInput.type = 'range';
        speedInput.min = '10';
        speedInput.max = '120';
        speedInput.step = '5';
        speedInput.value = String(this.intervalMs);
        const speedValue = document.createElement('span');
        speedValue.textContent = `${this.intervalMs} ms`;
        speedInput.oninput = () => {
            this.intervalMs = Number(speedInput.value);
            speedValue.textContent = `${this.intervalMs} ms`;
            if (this.source === 'generator') {
                this.startGenerator();
            }
        };
        speedRow.appendChild(speedInput);
        speedRow.appendChild(speedValue);
        panel.appendChild(speedRow);

        const csvPanel = document.createElement('div');
        csvPanel.style.display = 'none';
        csvPanel.style.flexDirection = 'column';
        csvPanel.style.gap = '6px';

        const csvUrlRow = document.createElement('label');
        csvUrlRow.textContent = 'CSV URL';
        csvUrlRow.style.display = 'flex';
        csvUrlRow.style.flexDirection = 'column';
        const csvUrlInput = document.createElement('input');
        csvUrlInput.type = 'text';
        csvUrlInput.value = this.csvUrl;
        csvUrlInput.onchange = () => {
            this.csvUrl = csvUrlInput.value;
            this.csvLastCount = 0;
            if (this.source === 'csv') this.startCsvPolling();
        };
        csvUrlRow.appendChild(csvUrlInput);
        csvPanel.appendChild(csvUrlRow);

        const csvPollRow = document.createElement('label');
        csvPollRow.textContent = 'CSV Poll (ms)';
        csvPollRow.style.display = 'flex';
        csvPollRow.style.flexDirection = 'column';
        const csvPollInput = document.createElement('input');
        csvPollInput.type = 'range';
        csvPollInput.min = '200';
        csvPollInput.max = '5000';
        csvPollInput.step = '100';
        csvPollInput.value = String(this.csvPollMs);
        const csvPollValue = document.createElement('span');
        csvPollValue.textContent = `${this.csvPollMs} ms`;
        csvPollInput.oninput = () => {
            this.csvPollMs = Number(csvPollInput.value);
            csvPollValue.textContent = `${this.csvPollMs} ms`;
            if (this.source === 'csv') this.startCsvPolling();
        };
        csvPollRow.appendChild(csvPollInput);
        csvPollRow.appendChild(csvPollValue);
        csvPanel.appendChild(csvPollRow);

        panel.appendChild(csvPanel);

        const wsPanel = document.createElement('div');
        wsPanel.style.display = 'none';
        wsPanel.style.flexDirection = 'column';
        wsPanel.style.gap = '6px';

        const wsUrlRow = document.createElement('label');
        wsUrlRow.textContent = 'WebSocket URL';
        wsUrlRow.style.display = 'flex';
        wsUrlRow.style.flexDirection = 'column';
        const wsUrlInput = document.createElement('input');
        wsUrlInput.type = 'text';
        wsUrlInput.value = this.wsUrl;
        wsUrlInput.onchange = () => {
            this.wsUrl = wsUrlInput.value;
            if (this.source === 'ws') this.openWebSocket();
        };
        wsUrlRow.appendChild(wsUrlInput);
        wsPanel.appendChild(wsUrlRow);

        const wsButton = document.createElement('button');
        wsButton.textContent = 'Reconnect';
        wsButton.onclick = () => {
            if (this.source === 'ws') this.openWebSocket();
        };
        wsPanel.appendChild(wsButton);
        panel.appendChild(wsPanel);

        const windowRow = document.createElement('label');
        windowRow.textContent = 'Window (seconds)';
        windowRow.style.display = 'flex';
        windowRow.style.flexDirection = 'column';
        const windowInput = document.createElement('input');
        windowInput.type = 'range';
        windowInput.min = '5';
        windowInput.max = '60';
        windowInput.step = '1';
        windowInput.value = String(this.windowSpan);
        const windowValue = document.createElement('span');
        windowValue.textContent = `${this.windowSpan}s`;
        windowInput.oninput = () => {
            this.windowSpan = Number(windowInput.value);
            windowValue.textContent = `${this.windowSpan}s`;
        };
        windowRow.appendChild(windowInput);
        windowRow.appendChild(windowValue);
        panel.appendChild(windowRow);

        const pointsRow = document.createElement('label');
        pointsRow.textContent = 'Buffer Size';
        pointsRow.style.display = 'flex';
        pointsRow.style.flexDirection = 'column';
        const pointsInput = document.createElement('input');
        pointsInput.type = 'range';
        pointsInput.min = '200';
        pointsInput.max = '2000';
        pointsInput.step = '100';
        pointsInput.value = String(this.maxPoints);
        const pointsValue = document.createElement('span');
        pointsValue.textContent = `${this.maxPoints} pts`;
        pointsInput.oninput = () => {
            this.maxPoints = Number(pointsInput.value);
            pointsValue.textContent = `${this.maxPoints} pts`;
            const seed: SeedData = { x: this.x, y: this.y };
            this.initializeSeries(seed);
        };
        pointsRow.appendChild(pointsInput);
        pointsRow.appendChild(pointsValue);
        panel.appendChild(pointsRow);

        const updateSourcePanels = () => {
            csvPanel.style.display = this.source === 'csv' ? 'flex' : 'none';
            wsPanel.style.display = this.source === 'ws' ? 'flex' : 'none';
        };
        updateSourcePanels();

        this.container.appendChild(panel);
        this.cleanup.push(() => panel.remove());
    }

    dispose() {
        this.stopGenerator();
        this.stopCsvPolling();
        this.closeWebSocket();
        this.cleanup.forEach(fn => fn());
        this.cleanup = [];
        this.fig.dispose();
    }
}

export function launchStreamDemo() {
    const container = document.createElement('div');
    Object.assign(container.style, {
        position: 'fixed',
        top: '0',
        left: '0',
        width: '100vw',
        height: '100vh',
        background: '#0f1115',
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

    const demo = new StreamDemo(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);
}