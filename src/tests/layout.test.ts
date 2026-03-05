/**
 * Layout System Tests
 * 
 * Tests for GridLayout, Legend, and Colorbar
 */

import {
    GridLayout,
    createSingleAxisLayout,
    createSubplotGrid,
    createAxisWithColorbar
} from '../layout/layout';
import { Legend, createLegend } from '../layout/legend';
import { Colorbar, createColorbar, COLORMAPS, generateColormapTexture } from '../layout/colorbar';
import { recordTestFailure, recordTestSuccess } from './runtime';

// === Test Utilities ===

function describe(name: string, fn: () => void): void {
    console.log(`\n📦 ${name}`);
    fn();
}

function it(name: string, fn: () => void): void {
    try {
        fn();
        recordTestSuccess();
        console.log(`  ✅ ${name}`);
    } catch (e) {
        recordTestFailure();
        console.error(`  ❌ ${name}`);
        console.error(`     ${e}`);
    }
}

function expect<T>(actual: T) {
    return {
        toBe(expected: T) {
            if (!Object.is(actual, expected)) {
                throw new Error(`Expected ${expected}, got ${actual}`);
            }
        },
        toEqual(expected: T) {
            if (JSON.stringify(actual) !== JSON.stringify(expected)) {
                throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
            }
        },
        toBeCloseTo(expected: number, precision = 2) {
            if (typeof actual !== 'number') throw new Error('Not a number');
            const diff = Math.abs(actual - expected);
            if (diff > Math.pow(10, -precision)) {
                throw new Error(`Expected ${actual} to be close to ${expected}`);
            }
        },
        toBeDefined() {
            if (actual === undefined) throw new Error('Expected defined, got undefined');
        },
        toBeGreaterThan(n: number) {
            if (typeof actual !== 'number' || actual <= n) {
                throw new Error(`Expected ${actual} > ${n}`);
            }
        }
    };
}

function defineLayoutTests(): void {
// === GridLayout Tests ===
describe('GridLayout', () => {
    it('should create layout with flex sizing', () => {
        const layout = new GridLayout({
            rows: [{ flex: 1 }, { flex: 1 }],
            cols: [{ flex: 1 }],
            padding: { top: 0, right: 0, bottom: 0, left: 0 }
        });

        layout.compute({ canvasWidth: 100, canvasHeight: 200, devicePixelRatio: 1 });
        const heights = layout.getRowHeights();

        expect(heights.length).toBe(2);
        expect(heights[0]).toBe(100);  // Half of 200
        expect(heights[1]).toBe(100);
    });

    it('should create layout with fixed sizing', () => {
        const layout = new GridLayout({
            rows: [{ flex: 1 }],
            cols: [{ flex: 1 }, 60],  // Main + 60px sidebar
            padding: { top: 0, right: 0, bottom: 0, left: 0 }
        });

        layout.compute({ canvasWidth: 200, canvasHeight: 100, devicePixelRatio: 1 });
        const widths = layout.getColWidths();

        expect(widths[1]).toBe(60);
        expect(widths[0]).toBe(140);  // 200 - 60
    });

    it('should handle gap between cells', () => {
        const layout = new GridLayout({
            rows: [{ flex: 1 }, { flex: 1 }],
            cols: [{ flex: 1 }],
            gap: 10,
            padding: { top: 0, right: 0, bottom: 0, left: 0 }
        });

        layout.compute({ canvasWidth: 100, canvasHeight: 110, devicePixelRatio: 1 });
        const heights = layout.getRowHeights();

        // 110 - 10 gap = 100, split = 50 each
        expect(heights[0]).toBe(50);
        expect(heights[1]).toBe(50);
    });

    it('should compute block rects', () => {
        const layout = new GridLayout({
            rows: [{ flex: 1 }],
            cols: [{ flex: 1 }],
            padding: { top: 10, right: 10, bottom: 10, left: 10 }
        });

        layout.addBlock({ id: 'main', cell: { row: 0, col: 0 } });
        layout.compute({ canvasWidth: 100, canvasHeight: 100, devicePixelRatio: 1 });

        const block = layout.getBlock('main');
        expect(block?.rect?.x).toBe(10);
        expect(block?.rect?.y).toBe(10);
        expect(block?.rect?.width).toBe(80);  // 100 - 20 padding
        expect(block?.rect?.height).toBe(80);
    });

    it('should handle row/col spans', () => {
        const layout = new GridLayout({
            rows: [{ flex: 1 }, { flex: 1 }],
            cols: [{ flex: 1 }, { flex: 1 }],
            padding: { top: 0, right: 0, bottom: 0, left: 0 }
        });

        layout.addBlock({ id: 'span', cell: { row: 0, col: 0, rowSpan: 2, colSpan: 1 } });
        layout.compute({ canvasWidth: 100, canvasHeight: 100, devicePixelRatio: 1 });

        const block = layout.getBlock('span');
        expect(block?.rect?.height).toBe(100);  // Full height
        expect(block?.rect?.width).toBe(50);    // Half width
    });

    it('should auto-size tracks from measured content', () => {
        const layout = new GridLayout({
            rows: ['auto', { flex: 1 }],
            cols: [{ flex: 1 }],
            padding: { top: 0, right: 0, bottom: 0, left: 0 }
        });

        layout.addBlock({
            id: 'auto',
            cell: { row: 0, col: 0 },
            measureContent: () => ({ width: 80, height: 30 })
        });

        layout.compute({ canvasWidth: 100, canvasHeight: 130, devicePixelRatio: 1 });
        const heights = layout.getRowHeights();
        expect(heights[0]).toBe(30);
        expect(heights[1]).toBe(100);
    });

    it('should honor anchors when content is smaller than cell', () => {
        const layout = new GridLayout({
            rows: [{ flex: 1 }],
            cols: [{ flex: 1 }],
            padding: { top: 0, right: 0, bottom: 0, left: 0 }
        });

        layout.addBlock({
            id: 'anchored',
            cell: { row: 0, col: 0 },
            anchor: { x: 'center', y: 'center' },
            measureContent: () => ({ width: 40, height: 20 })
        });

        layout.compute({ canvasWidth: 100, canvasHeight: 100, devicePixelRatio: 1 });
        const block = layout.getBlock('anchored');
        expect(block?.rect?.width).toBe(40);
        expect(block?.rect?.height).toBe(20);
        expect(block?.rect?.x).toBe(30);
        expect(block?.rect?.y).toBe(40);
    });

    it('should compute nested layouts', () => {
        const child = new GridLayout({
            rows: ['auto'],
            cols: ['auto'],
            padding: { top: 0, right: 0, bottom: 0, left: 0 }
        });
        child.addBlock({
            id: 'child',
            cell: { row: 0, col: 0 },
            measureContent: () => ({ width: 20, height: 10 })
        });

        const layout = new GridLayout({
            rows: [{ flex: 1 }],
            cols: [{ flex: 1 }],
            padding: { top: 0, right: 0, bottom: 0, left: 0 }
        });
        layout.addBlock({ id: 'container', cell: { row: 0, col: 0 }, layout: child });
        layout.compute({ canvasWidth: 100, canvasHeight: 50, devicePixelRatio: 1 });

        expect(child.getRowHeights()[0]).toBe(10);
        expect(child.getColWidths()[0]).toBe(20);
    });
});

// === Factory Layout Tests ===

describe('Layout Factories', () => {
    it('should create single axis layout', () => {
        const layout = createSingleAxisLayout({ padding: 40 });
        layout.compute({ canvasWidth: 800, canvasHeight: 600, devicePixelRatio: 1 });

        const widths = layout.getColWidths();
        const heights = layout.getRowHeights();

        expect(widths[0]).toBe(720);  // 800 - 80 padding
        expect(heights[0]).toBe(520); // 600 - 80 padding
    });

    it('should create subplot grid', () => {
        const layout = createSubplotGrid(2, 2, { gap: 20, padding: 0 });
        layout.compute({ canvasWidth: 420, canvasHeight: 420, devicePixelRatio: 1 });

        const widths = layout.getColWidths();

        // 420 - 20 gap = 400, split = 200 each
        expect(widths[0]).toBe(200);
        expect(widths[1]).toBe(200);
    });

    it('should create axis with colorbar', () => {
        const layout = createAxisWithColorbar({ colorbarWidth: 60, gap: 20, padding: 0 });
        layout.compute({ canvasWidth: 400, canvasHeight: 300, devicePixelRatio: 1 });

        const widths = layout.getColWidths();

        expect(widths[1]).toBe(60);         // Colorbar
        expect(widths[0]).toBe(400 - 60 - 20);  // Main - gap
    });
});

// === Legend Tests ===

describe('Legend', () => {
    it('should create legend with entries', () => {
        const legend = createLegend({
            entries: [
                { id: 'a', label: 'Series A', color: [1, 0, 0, 1] },
                { id: 'b', label: 'Series B', color: [0, 1, 0, 1] }
            ]
        });

        expect(legend.getEntries().length).toBe(2);
    });

    it('should add and remove entries', () => {
        const legend = new Legend();
        legend.addEntry({ id: 'x', label: 'X', color: [1, 0, 0, 1] });
        expect(legend.getEntries().length).toBe(1);

        legend.removeEntry('x');
        expect(legend.getEntries().length).toBe(0);
    });

    it('should toggle entry visibility', () => {
        const legend = createLegend({
            entries: [{ id: 'a', label: 'A', color: [1, 0, 0, 1], visible: true }]
        });

        legend.toggleEntry('a');
        expect(legend.getEntries()[0].visible).toBe(false);

        legend.toggleEntry('a');
        expect(legend.getEntries()[0].visible).toBe(true);
    });

    it('should generate text entries for GPU rendering', () => {
        const legend = createLegend({
            entries: [{ id: 'a', label: 'Test', color: [1, 0, 0, 1] }]
        });

        const textEntries = legend.toTextEntries(100, 50);
        expect(textEntries.length).toBe(1);
        expect(textEntries[0].text).toBe('Test');
    });
});

// === Colorbar Tests ===

describe('Colorbar', () => {
    it('should create colorbar with range', () => {
        const cb = createColorbar({ min: 0, max: 100 });
        const range = cb.getRange();
        expect(range.min).toBe(0);
        expect(range.max).toBe(100);
    });

    it('should set and get range', () => {
        const cb = new Colorbar();
        cb.setRange(-10, 10);
        const range = cb.getRange();
        expect(range.min).toBe(-10);
        expect(range.max).toBe(10);
    });

    it('should get color at normalized position', () => {
        const cb = createColorbar({ colormap: 'grayscale' });

        const black = cb.getColorAt(0);
        expect(black[0]).toBeCloseTo(0);
        expect(black[1]).toBeCloseTo(0);
        expect(black[2]).toBeCloseTo(0);

        const white = cb.getColorAt(1);
        expect(white[0]).toBeCloseTo(1);
        expect(white[1]).toBeCloseTo(1);
        expect(white[2]).toBeCloseTo(1);
    });

    it('should map value to color', () => {
        const cb = createColorbar({ colormap: 'grayscale', min: 0, max: 100 });

        const mid = cb.valueToColor(50);
        expect(mid[0]).toBeCloseTo(0.5);
    });

    it('should generate tick values', () => {
        const cb = createColorbar({ min: 0, max: 100, ticks: 5 });
        const ticks = cb.getTicks();

        expect(ticks.length).toBe(5);
        expect(ticks[0]).toBe(0);
        expect(ticks[4]).toBe(100);
    });

    it('should generate colormap texture', () => {
        const texture = generateColormapTexture('viridis', 256);
        expect(texture.length).toBe(256 * 4);  // RGBA
    });
});

// === Colormap Tests ===

describe('Colormaps', () => {
    it('should have built-in colormaps', () => {
        expect(COLORMAPS.viridis).toBeDefined();
        expect(COLORMAPS.plasma).toBeDefined();
        expect(COLORMAPS.inferno).toBeDefined();
        expect(COLORMAPS.coolwarm).toBeDefined();
        expect(COLORMAPS.grayscale).toBeDefined();
        expect(COLORMAPS.jet).toBeDefined();
    });

    it('should interpolate between colormap stops', () => {
        const cb = createColorbar({ colormap: 'coolwarm' });

        // Coolwarm: blue (0) -> white (0.5) -> red (1)
        const blue = cb.getColorAt(0);
        const white = cb.getColorAt(0.5);
        const red = cb.getColorAt(1);

        expect(blue[2]).toBeGreaterThan(blue[0]);  // More blue
        expect(red[0]).toBeGreaterThan(red[2]);    // More red
        expect(white[0]).toBeCloseTo(white[1], 1); // Gray-ish
    });
});
}

// === Run All Tests ===

export function runLayoutTests(): void {
    console.log("Layout Tests");
    console.log("=".repeat(50));
    defineLayoutTests();
}


