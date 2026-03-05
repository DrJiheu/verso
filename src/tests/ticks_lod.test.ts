/**
 * Tick Formatting + LOD Tests
 */

import { formatTick } from '../scene/ticks';
import { downsampleStride, downsampleStrideVec4, StrideLOD } from '../core/lod';
import { recordTestFailure, recordTestSuccess } from './runtime';

// === Test Utilities ===

function describe(name: string, fn: () => void): void {
    console.log(`\nðŸ“¦ ${name}`);
    fn();
}

function it(name: string, fn: () => void): void {
    try {
        fn();
        recordTestSuccess();
        console.log(`  âœ… ${name}`);
    } catch (e) {
        recordTestFailure();
        console.error(`  âŒ ${name}`);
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
        }
    };
}

function toArray(values: Float32Array): number[] {
    return Array.from(values);
}

function defineTickLodTests(): void {
// === Tick Formatting ===
describe('formatTick', () => {
    it('should format zero', () => {
        const out = formatTick(0, 1, 'linear');
        expect(out).toBe('0');
    });

    it('should format log decades', () => {
        const out = formatTick(100, 1, 'log');
        expect(out).toBe('10^2');
    });

    it('should format SI with precision', () => {
        const out = formatTick(1500, 1, 'linear', 1, 'si');
        expect(out).toBe('1.5k');
    });

    it('should format engineering with precision', () => {
        const out = formatTick(1200, 1, 'linear', 1, 'eng');
        expect(out).toBe('1.2e3');
    });
});

// === LOD ===

describe('downsampleStride', () => {
    it('should stride basic arrays', () => {
        const out = downsampleStride(new Float32Array([0, 1, 2, 3, 4, 5]), 2);
        expect(toArray(out)).toEqual([0, 2, 4]);
    });

    it('should stride vec4 arrays', () => {
        const data = new Float32Array([
            1, 2, 3, 4,
            5, 6, 7, 8,
            9, 10, 11, 12
        ]);
        const out = downsampleStrideVec4(data, 2);
        expect(toArray(out)).toEqual([1, 2, 3, 4, 9, 10, 11, 12]);
    });

    it('should reduce with stride LOD', () => {
        const lod = new StrideLOD();
        const x = new Float32Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
        const y = new Float32Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
        const out = lod.process(x, y, 5, 1);
        expect(out.x.length).toBe(5);
        expect(out.y.length).toBe(5);
    });
});
}

// === Run ===

export function runTickLodTests(): void {
    console.log("Tick + LOD Tests");
    console.log("=".repeat(50));
    defineTickLodTests();
}


