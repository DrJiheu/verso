/**
 * Feature Demo - Showcases new layout, text, and observable features
 * 
 * This demo shows:
 * 1. GridLayout with subplots
 * 2. Legend and Colorbar
 * 3. Observable map(), combineLatest(), and priority
 * 4. Text atlas with rotation
 */

import { Observable, combineLatest, structuralObservable, debounced } from '../reactive/observable';
import {
    createSubplotGrid,
    createAxisWithColorbar
} from '../layout/layout';
import { createLegend } from '../layout/legend';
import { createColorbar, COLORMAPS } from '../layout/colorbar';
import { TextCompiler } from '../text/text_compiler';
import type { TextEntry } from '../text/text_compiler';

// === Demo: Observable Features ===

function demoObservables(): void {
    console.log('\n📦 Observable Features Demo');
    console.log('═'.repeat(40));

    // 1. Basic map()
    const temperature = new Observable(20);
    const fahrenheit = temperature.map(c => c * 9 / 5 + 32);
    console.log(`Temperature: ${temperature.get()}°C = ${fahrenheit.get()}°F`);

    // 2. combineLatest()
    const x = new Observable(100);
    const y = new Observable(50);
    const position = combineLatest(x, y);

    position.subscribe(([posX, posY]) => {
        console.log(`Position updated: (${posX}, ${posY})`);
    });

    x.set(150);  // Triggers update
    y.set(75);   // Triggers update

    // 3. Structural equality
    const config = structuralObservable({
        zoom: 1.0,
        pan: { x: 0, y: 0 }
    }, 'config');

    let updateCount = 0;
    config.subscribe(() => updateCount++);

    config.set({ zoom: 1.0, pan: { x: 0, y: 0 } });  // Same - no update
    console.log(`Updates after same config: ${updateCount}`);

    config.set({ zoom: 2.0, pan: { x: 0, y: 0 } });  // Different - updates
    console.log(`Updates after different config: ${updateCount}`);

    // 4. Priority ordering
    const signal = new Observable(0);
    const order: string[] = [];

    signal.subscribe(() => order.push('render'), 0);      // Default
    signal.subscribe(() => order.push('physics'), 10);    // High priority
    signal.subscribe(() => order.push('logging'), -10);   // Low priority

    signal.set(1);
    console.log(`Update order: ${order.join(' → ')}`);

    // 5. Debounced observable
    const mousePos = new Observable({ x: 0, y: 0 });
    const smoothPos = debounced(mousePos, 100);

    console.log('Created debounced position observable (100ms)');

    // Cleanup
    temperature.dispose();
    position.dispose();
    config.dispose();
    signal.dispose();
    mousePos.dispose();
    smoothPos.dispose();

    console.log('✅ Observable demo complete');
}

// === Demo: Layout System ===

function demoLayout(): void {
    console.log('\n📦 Layout System Demo');
    console.log('═'.repeat(40));

    // 1. Create subplot grid
    const grid = createSubplotGrid(2, 2, { gap: 20, padding: 40 });

    // Add blocks for each subplot
    grid.addBlock({ id: 'plot1', cell: { row: 0, col: 0 } });
    grid.addBlock({ id: 'plot2', cell: { row: 0, col: 1 } });
    grid.addBlock({ id: 'plot3', cell: { row: 1, col: 0 } });
    grid.addBlock({ id: 'plot4', cell: { row: 1, col: 1 } });

    // Compute layout
    grid.compute({ canvasWidth: 800, canvasHeight: 600, devicePixelRatio: 1 });

    // Print rects
    for (const block of grid.getBlocks()) {
        const r = block.rect!;
        console.log(`${block.id}: x=${r.x.toFixed(0)}, y=${r.y.toFixed(0)}, w=${r.width.toFixed(0)}, h=${r.height.toFixed(0)}`);
    }

    // 2. Layout with colorbar
    const withCB = createAxisWithColorbar({ colorbarWidth: 60, gap: 20 });
    withCB.addBlock({ id: 'main', cell: { row: 0, col: 0 } });
    withCB.addBlock({ id: 'colorbar', cell: { row: 0, col: 1 } });
    withCB.compute({ canvasWidth: 800, canvasHeight: 600, devicePixelRatio: 1 });

    const mainRect = withCB.getBlock('main')?.rect;
    const cbRect = withCB.getBlock('colorbar')?.rect;
    console.log(`Main plot: ${mainRect?.width.toFixed(0)}×${mainRect?.height.toFixed(0)}`);
    console.log(`Colorbar: ${cbRect?.width.toFixed(0)}×${cbRect?.height.toFixed(0)}`);

    console.log('✅ Layout demo complete');
}

// === Demo: Legend ===

function demoLegend(): void {
    console.log('\n📦 Legend Demo');
    console.log('═'.repeat(40));

    const legend = createLegend({
        entries: [
            { id: 'sine', label: 'Sine Wave', color: [0, 0.4, 1, 1], lineStyle: 'solid' },
            { id: 'cos', label: 'Cosine Wave', color: [1, 0.4, 0, 1], lineStyle: 'dashed' },
            { id: 'noise', label: 'Random Noise', color: [0.5, 0.5, 0.5, 0.6], marker: 'circle' }
        ],
        position: 'right'
    });

    console.log(`Legend entries: ${legend.getEntries().length}`);

    // Toggle visibility
    legend.toggleEntry('noise');
    console.log(`Noise visible: ${legend.getEntries()[2].visible}`);

    // Generate GPU text entries
    const textEntries = legend.toTextEntries(700, 50);
    console.log(`Text entries generated: ${textEntries.length}`);

    for (const entry of textEntries) {
        console.log(`  "${entry.text}" at (${entry.x}, ${entry.y})`);
    }

    console.log('✅ Legend demo complete');
}

// === Demo: Colorbar ===

function demoColorbar(): void {
    console.log('\n📦 Colorbar Demo');
    console.log('═'.repeat(40));

    const colorbar = createColorbar({
        colormap: 'viridis',
        min: 0,
        max: 100,
        label: 'Temperature (°C)',
        ticks: 5
    });

    console.log('Colormap: viridis');
    console.log(`Range: ${colorbar.getRange().min} to ${colorbar.getRange().max}`);

    // Sample colors
    const samples = [0, 25, 50, 75, 100];
    for (const val of samples) {
        const color = colorbar.valueToColor(val);
        const rgb = color.slice(0, 3).map(c => Math.round(c * 255));
        console.log(`  ${val}: rgb(${rgb.join(', ')})`);
    }

    // Ticks
    const ticks = colorbar.getTicks();
    console.log(`Ticks: ${ticks.join(', ')}`);

    console.log('\nAvailable colormaps:');
    console.log(`  ${Object.keys(COLORMAPS).join(', ')}`);

    console.log('✅ Colorbar demo complete');
}

// === Demo: Text Atlas ===

function demoTextAtlas(): void {
    console.log('\n📦 Text Atlas Demo');
    console.log('═'.repeat(40));

    // Create text compiler
    const compiler = new TextCompiler();
    const atlas = compiler.getAtlas();

    // Add sample text
    const sampleTexts = [
        'X Axis Label',
        'Y Axis Label',
        '0', '25', '50', '75', '100',
        'Figure Title',
        'Legend Entry 1'
    ];

    for (const text of sampleTexts) {
        const glyphs = atlas.addText(text, {
            fontSize: 14,
            color: [0, 0, 0, 1]
        });
        if (glyphs) {
            console.log(`Added "${text}": ${glyphs[0].width}×${glyphs[0].height}px at (${glyphs[0].x}, ${glyphs[0].y})`);
        } else {
            console.warn(`Failed to add "${text}": Atlas full`);
        }
    }

    console.log(`\nAtlas size: ${atlas.width}×${atlas.height}`);
    console.log('Note: Atlas texture requires GPU context to upload');

    // Create text entries with rotation
    const rotatedLabels: TextEntry[] = [
        {
            id: 'rotated-1',
            text: 'Rotated 45°',
            x: 100,
            y: 100,
            rotation: Math.PI / 4,
            style: { fontSize: 14, color: [1, 0, 0, 1] },
            pickable: true
        },
        {
            id: 'rotated-2',
            text: 'Vertical Text',
            x: 200,
            y: 100,
            rotation: -Math.PI / 2,
            style: { fontSize: 14, color: [0, 0, 1, 1] },
            pickable: true
        }
    ];

    console.log(`\nRotated labels prepared: ${rotatedLabels.length}`);
    for (const label of rotatedLabels) {
        console.log(`  "${label.text}" at (${label.x}, ${label.y}), rotation: ${((label.rotation ?? 0) * 180 / Math.PI).toFixed(0)}°`);
    }

    compiler.dispose();
    console.log('✅ Text atlas demo complete');
}

// === Main Demo Runner ===

export function runFeatureDemo(): void {
    console.log('🎨 WebGPU Chart - New Features Demo');
    console.log('═'.repeat(50));
    console.log(`Date: ${new Date().toISOString()}\n`);

    demoObservables();
    demoLayout();
    demoLegend();
    demoColorbar();
    demoTextAtlas();

    console.log('\n' + '═'.repeat(50));
    console.log('🎉 All feature demos complete!');
}

// Export for use in main demo
export {
    demoObservables,
    demoLayout,
    demoLegend,
    demoColorbar,
    demoTextAtlas
};
