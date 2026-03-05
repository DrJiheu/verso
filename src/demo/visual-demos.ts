/**
 * Visual Demos - Render demos directly on the plot canvas
 * 
 * Uses DOM overlays to show:
 * - Layout grids
 * - Legends
 * - Colorbars
 * - Text with rotation
 */

import {
    createSubplotGrid
} from '../layout/layout';
import { createLegend } from '../layout/legend';
import { createColorbar, COLORMAPS } from '../layout/colorbar';
import { launchLayerDemo } from './layer_demo';
import { launchLogDemo } from './log_demo';
import { launchFluentDemo } from './fluent_demo';
import { launchFeatureGalleryDemo } from './feature_gallery';

// Demo overlay container
let demoOverlay: HTMLDivElement | null = null;

function ensureOverlay(): HTMLDivElement {
    if (!demoOverlay) {
        const container = document.getElementById('plot-container');
        if (!container) throw new Error('plot-container not found');

        demoOverlay = document.createElement('div');
        demoOverlay.id = 'demo-overlay';
        demoOverlay.style.position = 'absolute';
        demoOverlay.style.top = '0';
        demoOverlay.style.left = '0';
        demoOverlay.style.width = '100%';
        demoOverlay.style.height = '100%';
        demoOverlay.style.pointerEvents = 'none';
        demoOverlay.style.zIndex = '1000';
        container.appendChild(demoOverlay);
    }
    return demoOverlay;
}

function clearOverlay(): void {
    if (demoOverlay) {
        demoOverlay.innerHTML = '';
    }
}

// === Visual Layout Demo ===

export function visualLayoutDemo(): void {
    clearOverlay();
    const overlay = ensureOverlay();
    const container = document.getElementById('plot-container');
    if (!container) return;

    const { clientWidth: w, clientHeight: h } = container;

    // Create 2x2 grid
    const grid = createSubplotGrid(2, 2, { gap: 10, padding: 60 });
    grid.addBlock({ id: 'plot1', cell: { row: 0, col: 0 } });
    grid.addBlock({ id: 'plot2', cell: { row: 0, col: 1 } });
    grid.addBlock({ id: 'plot3', cell: { row: 1, col: 0 } });
    grid.addBlock({ id: 'plot4', cell: { row: 1, col: 1 } });
    grid.compute({ canvasWidth: w, canvasHeight: h, devicePixelRatio: 1 });

    const colors = ['#4285f4', '#ea4335', '#34a853', '#fbbc05'];

    grid.getBlocks().forEach((block, i) => {
        if (!block.rect) return;

        const div = document.createElement('div');
        div.style.position = 'absolute';
        div.style.left = `${block.rect.x}px`;
        div.style.top = `${block.rect.y}px`;
        div.style.width = `${block.rect.width}px`;
        div.style.height = `${block.rect.height}px`;
        div.style.background = colors[i] + '30';
        div.style.border = `2px solid ${colors[i]}`;
        div.style.borderRadius = '4px';
        div.style.display = 'flex';
        div.style.alignItems = 'center';
        div.style.justifyContent = 'center';
        div.style.color = colors[i];
        div.style.fontWeight = 'bold';
        div.style.fontSize = '18px';
        div.innerText = block.id;

        overlay.appendChild(div);
    });

    // Add label
    addDemoLabel(overlay, 'Layout Demo: 2×2 Subplot Grid');
}

// === Visual Legend Demo ===

export function visualLegendDemo(): void {
    clearOverlay();
    const overlay = ensureOverlay();
    const container = document.getElementById('plot-container');
    if (!container) return;


    const legend = createLegend({
        entries: [
            { id: 'sine', label: 'Sine Wave', color: [0, 0.4, 1, 1], lineStyle: 'solid' },
            { id: 'cos', label: 'Cosine Wave', color: [1, 0.4, 0, 1], lineStyle: 'dashed' },
            { id: 'noise', label: 'Random Noise', color: [0.5, 0.8, 0.3, 1], marker: 'circle' },
            { id: 'trend', label: 'Trend Line', color: [0.8, 0.2, 0.8, 1], lineStyle: 'dotted' }
        ]
    });

    // Create legend box
    const legendBox = document.createElement('div');
    legendBox.style.position = 'absolute';
    legendBox.style.right = '20px';
    legendBox.style.top = '60px';
    legendBox.style.background = 'rgba(255,255,255,0.95)';
    legendBox.style.border = '1px solid #ccc';
    legendBox.style.borderRadius = '6px';
    legendBox.style.padding = '12px';
    legendBox.style.boxShadow = '0 2px 8px rgba(0,0,0,0.15)';
    legendBox.style.pointerEvents = 'auto';

    const title = document.createElement('div');
    title.style.fontWeight = 'bold';
    title.style.marginBottom = '8px';
    title.style.borderBottom = '1px solid #eee';
    title.style.paddingBottom = '4px';
    title.innerText = 'Legend';
    legendBox.appendChild(title);

    for (const entry of legend.getEntries()) {
        const item = document.createElement('div');
        item.style.display = 'flex';
        item.style.alignItems = 'center';
        item.style.padding = '4px 0';
        item.style.cursor = 'pointer';

        // Color indicator
        const indicator = document.createElement('div');
        indicator.style.width = '24px';
        indicator.style.height = '4px';
        indicator.style.marginRight = '8px';
        const [r, g, b, a] = entry.color;
        indicator.style.background = `rgba(${r * 255},${g * 255},${b * 255},${a})`;

        if (entry.lineStyle === 'dashed') {
            indicator.style.background = 'none';
            indicator.style.borderTop = `3px dashed rgba(${r * 255},${g * 255},${b * 255},${a})`;
        } else if (entry.lineStyle === 'dotted') {
            indicator.style.background = 'none';
            indicator.style.borderTop = `3px dotted rgba(${r * 255},${g * 255},${b * 255},${a})`;
        }

        if (entry.marker === 'circle') {
            indicator.style.width = '10px';
            indicator.style.height = '10px';
            indicator.style.borderRadius = '50%';
        }

        // Label
        const label = document.createElement('span');
        label.innerText = entry.label;
        label.style.fontSize = '13px';

        item.appendChild(indicator);
        item.appendChild(label);

        item.onclick = () => {
            legend.toggleEntry(entry.id);
            item.style.opacity = entry.visible === false ? '0.4' : '1';
        };

        legendBox.appendChild(item);
    }

    overlay.appendChild(legendBox);
    addDemoLabel(overlay, 'Legend Demo (click entries to toggle)');
}

// === Visual Colorbar Demo ===

export function visualColorbarDemo(): void {
    clearOverlay();
    const overlay = ensureOverlay();
    const container = document.getElementById('plot-container');
    if (!container) return;

    const { clientHeight: h } = container;

    const colorbar = createColorbar({
        colormap: 'viridis',
        min: 0,
        max: 100,
        label: 'Temperature (°C)',
        ticks: 6
    });

    // Create colorbar container
    const cbContainer = document.createElement('div');
    cbContainer.style.position = 'absolute';
    cbContainer.style.right = '20px';
    cbContainer.style.top = '60px';
    cbContainer.style.height = `${h - 120}px`;
    cbContainer.style.display = 'flex';
    cbContainer.style.flexDirection = 'column';
    cbContainer.style.background = 'rgba(255,255,255,0.95)';
    cbContainer.style.padding = '12px';
    cbContainer.style.border = '1px solid #ccc';
    cbContainer.style.borderRadius = '6px';
    cbContainer.style.boxShadow = '0 2px 8px rgba(0,0,0,0.15)';

    // Label
    const label = document.createElement('div');
    label.style.fontSize = '12px';
    label.style.fontWeight = 'bold';
    label.style.marginBottom = '8px';
    label.style.textAlign = 'center';
    label.innerText = 'Temperature (°C)';
    cbContainer.appendChild(label);

    // Gradient bar
    const barHeight = h - 180;
    const gradient = document.createElement('div');
    gradient.style.width = '20px';
    gradient.style.height = `${barHeight}px`;
    gradient.style.position = 'relative';
    gradient.style.border = '1px solid #333';

    // Build gradient CSS
    const stops: string[] = [];
    for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        const color = colorbar.getColorAt(1 - t);  // Flip for vertical
        const [r, g, b] = color.map(c => Math.round(c * 255));
        stops.push(`rgb(${r},${g},${b}) ${t * 100}%`);
    }
    gradient.style.background = `linear-gradient(to bottom, ${stops.join(', ')})`;

    // Tick labels
    const tickContainer = document.createElement('div');
    tickContainer.style.display = 'flex';
    tickContainer.style.alignItems = 'stretch';

    const tickLabels = document.createElement('div');
    tickLabels.style.display = 'flex';
    tickLabels.style.flexDirection = 'column';
    tickLabels.style.justifyContent = 'space-between';
    tickLabels.style.height = `${barHeight}px`;
    tickLabels.style.marginLeft = '6px';
    tickLabels.style.fontSize = '11px';

    const ticks = colorbar.getTicks().reverse();  // Top to bottom
    for (const tick of ticks) {
        const tickLabel = document.createElement('div');
        tickLabel.innerText = tick.toFixed(0);
        tickLabels.appendChild(tickLabel);
    }

    tickContainer.appendChild(gradient);
    tickContainer.appendChild(tickLabels);
    cbContainer.appendChild(tickContainer);

    // Colormap selector
    const selector = document.createElement('select');
    selector.style.marginTop = '12px';
    selector.style.fontSize = '11px';
    selector.style.pointerEvents = 'auto';

    for (const name of Object.keys(COLORMAPS)) {
        const opt = document.createElement('option');
        opt.value = name;
        opt.innerText = name;
        if (name === 'viridis') opt.selected = true;
        selector.appendChild(opt);
    }

    selector.onchange = () => {
        colorbar.setColormap(selector.value);
        // Update gradient
        const newStops: string[] = [];
        for (let i = 0; i <= 10; i++) {
            const t = i / 10;
            const color = colorbar.getColorAt(1 - t);
            const [r, g, b] = color.map(c => Math.round(c * 255));
            newStops.push(`rgb(${r},${g},${b}) ${t * 100}%`);
        }
        gradient.style.background = `linear-gradient(to bottom, ${newStops.join(', ')})`;
    };

    cbContainer.appendChild(selector);
    overlay.appendChild(cbContainer);
    addDemoLabel(overlay, 'Colorbar Demo (change colormap with dropdown)');
}

// === Visual Text Demo ===

export function visualTextDemo(): void {
    clearOverlay();
    const overlay = ensureOverlay();
    const container = document.getElementById('plot-container');
    if (!container) return;

    const { clientWidth: w, clientHeight: h } = container;
    const centerX = w / 2;
    const centerY = h / 2;

    const texts = [
        { text: 'Horizontal Text', x: centerX, y: centerY - 100, rotation: 0, color: '#4285f4' },
        { text: 'Rotated 45°', x: centerX + 150, y: centerY - 50, rotation: 45, color: '#ea4335' },
        { text: 'Vertical Text', x: centerX + 200, y: centerY + 50, rotation: 90, color: '#34a853' },
        { text: 'Rotated -30°', x: centerX - 100, y: centerY + 100, rotation: -30, color: '#fbbc05' },
        { text: 'Upside Down', x: centerX, y: centerY + 150, rotation: 180, color: '#9c27b0' }
    ];

    for (const item of texts) {
        const textEl = document.createElement('div');
        textEl.style.position = 'absolute';
        textEl.style.left = `${item.x}px`;
        textEl.style.top = `${item.y}px`;
        textEl.style.transform = `translate(-50%, -50%) rotate(${item.rotation}deg)`;
        textEl.style.fontSize = '16px';
        textEl.style.fontWeight = 'bold';
        textEl.style.color = item.color;
        textEl.style.background = 'rgba(255,255,255,0.9)';
        textEl.style.padding = '4px 8px';
        textEl.style.borderRadius = '4px';
        textEl.style.border = `2px solid ${item.color}`;
        textEl.style.whiteSpace = 'nowrap';
        textEl.innerText = item.text;

        overlay.appendChild(textEl);
    }

    // Axis labels example
    const xLabel = document.createElement('div');
    xLabel.style.position = 'absolute';
    xLabel.style.bottom = '20px';
    xLabel.style.left = '50%';
    xLabel.style.transform = 'translateX(-50%)';
    xLabel.style.fontSize = '14px';
    xLabel.style.fontWeight = 'bold';
    xLabel.innerText = 'X Axis Label';
    overlay.appendChild(xLabel);

    const yLabel = document.createElement('div');
    yLabel.style.position = 'absolute';
    yLabel.style.left = '20px';
    yLabel.style.top = '50%';
    yLabel.style.transform = 'translateY(-50%) rotate(-90deg)';
    yLabel.style.fontSize = '14px';
    yLabel.style.fontWeight = 'bold';
    yLabel.innerText = 'Y Axis Label';
    overlay.appendChild(yLabel);

    addDemoLabel(overlay, 'Text Demo: Rotated Labels');
}

// === Observable Visual Demo ===

export function visualObservableDemo(): void {
    clearOverlay();
    const overlay = ensureOverlay();
    const container = document.getElementById('plot-container');
    if (!container) return;

    // Create interactive observable demo
    const panel = document.createElement('div');
    panel.style.position = 'absolute';
    panel.style.left = '50%';
    panel.style.top = '50%';
    panel.style.transform = 'translate(-50%, -50%)';
    panel.style.background = 'rgba(255,255,255,0.98)';
    panel.style.border = '1px solid #ccc';
    panel.style.borderRadius = '8px';
    panel.style.padding = '20px';
    panel.style.boxShadow = '0 4px 20px rgba(0,0,0,0.2)';
    panel.style.pointerEvents = 'auto';
    panel.style.minWidth = '300px';

    const title = document.createElement('h3');
    title.style.margin = '0 0 16px 0';
    title.innerText = '📊 Observable Demo';
    panel.appendChild(title);

    // Import and use Observable
    import('../reactive/observable').then(({ Observable, combineLatest }) => {
        const temperature = new Observable(20);
        const humidity = new Observable(50);
        const combined = combineLatest(temperature, humidity);

        // Temperature slider
        addSlider(panel, 'Temperature', temperature, '°C', 0, 40);

        // Humidity slider
        addSlider(panel, 'Humidity', humidity, '%', 0, 100);

        // Combined output
        const output = document.createElement('div');
        output.style.marginTop = '16px';
        output.style.padding = '12px';
        output.style.background = '#f0f7ff';
        output.style.borderRadius = '4px';
        output.style.fontFamily = 'monospace';

        combined.subscribe(([temp, hum]) => {
            const heatIndex = temp + (hum > 40 ? (hum - 40) * 0.1 : 0);
            output.innerHTML = `
                <div><strong>Temperature:</strong> ${temp}°C</div>
                <div><strong>Humidity:</strong> ${hum}%</div>
                <div><strong>Heat Index:</strong> ${heatIndex.toFixed(1)}°C</div>
                <div style="margin-top:8px;font-size:11px;color:#666">
                    (combineLatest updates on any change)
                </div>
            `;
        });

        panel.appendChild(output);
    });

    overlay.appendChild(panel);
    addDemoLabel(overlay, 'Observable Demo: Reactive Sliders');
}

function addSlider(
    parent: HTMLElement,
    label: string,
    observable: { get(): number; set(v: number): void },
    unit: string,
    min: number,
    max: number
): void {
    const row = document.createElement('div');
    row.style.marginBottom = '12px';

    const labelEl = document.createElement('div');
    labelEl.style.display = 'flex';
    labelEl.style.justifyContent = 'space-between';
    labelEl.style.marginBottom = '4px';

    const name = document.createElement('span');
    name.innerText = label;

    const value = document.createElement('span');
    value.style.fontWeight = 'bold';
    value.innerText = `${observable.get()}${unit}`;

    labelEl.appendChild(name);
    labelEl.appendChild(value);

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = String(min);
    slider.max = String(max);
    slider.value = String(observable.get());
    slider.style.width = '100%';

    slider.oninput = () => {
        const v = parseInt(slider.value);
        observable.set(v);
        value.innerText = `${v}${unit}`;
    };

    row.appendChild(labelEl);
    row.appendChild(slider);
    parent.appendChild(row);
}

// === Clear Demo ===

export function clearDemo(): void {
    clearOverlay();
}

// === Helper ===

function addDemoLabel(overlay: HTMLElement, text: string): void {
    const label = document.createElement('div');
    label.style.position = 'absolute';
    label.style.bottom = '60px';
    label.style.left = '50%';
    label.style.transform = 'translateX(-50%)';
    label.style.background = 'rgba(0,0,0,0.8)';
    label.style.color = 'white';
    label.style.padding = '8px 16px';
    label.style.borderRadius = '20px';
    label.style.fontSize = '14px';
    label.style.fontWeight = 'bold';
    label.innerText = text;
    overlay.appendChild(label);
}

// === Run All Visual Demos ===

let currentDemoIndex = 0;
const demos = [
    { name: 'Layout', fn: visualLayoutDemo },
    { name: 'Legend', fn: visualLegendDemo },
    { name: 'Colorbar', fn: visualColorbarDemo },
    { name: 'Text', fn: visualTextDemo },
    { name: 'Observable', fn: visualObservableDemo },
    { name: 'Layers', fn: launchLayerDemo },
    { name: 'Log Scale', fn: launchLogDemo },
    { name: 'Fluent API', fn: launchFluentDemo },
    { name: 'Feature Gallery', fn: launchFeatureGalleryDemo }
];

export function runAllVisualDemos(): void {
    currentDemoIndex = 0;
    runNextDemo();
}

function runNextDemo(): void {
    if (currentDemoIndex >= demos.length) {
        clearOverlay();
        alert('All demos complete!');
        return;
    }

    const demo = demos[currentDemoIndex];
    demo.fn();

    // Add next button
    const overlay = ensureOverlay();
    const nextBtn = document.createElement('button');
    nextBtn.style.position = 'absolute';
    nextBtn.style.bottom = '20px';
    nextBtn.style.right = '20px';
    nextBtn.style.padding = '8px 16px';
    nextBtn.style.fontSize = '14px';
    nextBtn.style.cursor = 'pointer';
    nextBtn.style.pointerEvents = 'auto';
    nextBtn.innerText = currentDemoIndex < demos.length - 1 ? 'Next Demo →' : 'Finish';
    nextBtn.onclick = () => {
        currentDemoIndex++;
        runNextDemo();
    };
    overlay.appendChild(nextBtn);
}
