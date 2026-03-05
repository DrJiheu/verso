import { Chart } from '../chart';

export async function launchFluentDemo() {
    // Create full screen container similar to other demos
    const container = document.createElement('div');
    container.id = 'fluent-demo-root';
    Object.assign(container.style, {
        position: 'fixed',
        top: '0', left: '0', width: '100vw', height: '100vh',
        background: '#fff', zIndex: 10000
    });
    document.body.appendChild(container);

    // Close button
    const closeBtn = document.createElement('button');
    closeBtn.textContent = 'Close Demo';
    Object.assign(closeBtn.style, {
        position: 'absolute', top: '10px', right: '10px', zIndex: 10001
    });
    closeBtn.onclick = () => {
        container.remove();
    };
    container.appendChild(closeBtn);

    console.log('Initializing Fluent API Demo...');

    // 1. Create Chart
    // Pass the container ID
    const chart = await Chart.create(container.id);

    // 2. Mock Data
    const N = 1000;
    const x = new Float32Array(N);
    const y1 = new Float32Array(N);
    const y2 = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        x[i] = i / 10;
        y1[i] = Math.sin(x[i]);
        y2[i] = Math.cos(x[i]);
    }

    // 3. Chainable Configuration
    chart.addAxis(ax => {
        ax.rangeX(0, 100)
            .rangeY(-1.5, 1.5)
            .theme({ background: '#f5f5f5' })
            .addLine(x, y1, { color: 'blue', name: 'Sine', width: 2 })
            .addScatter(x, y2, { color: 'red', name: 'Cos Points', size: 4 });

        console.log('Axis configured via Fluent API');
    });

    console.log('Fluent API Demo Ready!');
}