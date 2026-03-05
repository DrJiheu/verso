
/**
 * Validation constraints and helpers
 */
import { createLogger } from './log';

const log = createLogger('Validation');

/**
 * Validates that two array-like objects have the same length.
 * @param a First array
 * @param b Second array
 * @param name Context name (e.g., 'ScatterPlot')
 * @throws Error if lengths mismatch
 */
export function validateArrayLength(a: ArrayLike<any>, b: ArrayLike<any>, name: string): void {
    if (a.length !== b.length) {
        throw new Error(`[${name}] Data length mismatch: x has ${a.length}, y has ${b.length}`);
    }
}

/**
 * Validates that data contains finite numbers.
 * @param data Array of numbers
 * @param name Context name
 */
export function validateFinite(data: ArrayLike<number>, name: string): void {
    // Performance optimization: only check first few and random samples for large datasets?
    // Or check all for correctness? 
    // For now, let's keep it simple and maybe skip for production builds if we had a build flag.
    // We'll check the first 100 elements to catch obvious errors without iterating full arrays on widely large data every time?
    // User requirement says "Add input validation", implies correctness.

    // We will check all, but loop efficiently.
    const len = data.length;
    for (let i = 0; i < len; i++) {
        if (!Number.isFinite(data[i])) {
            log.warn(`${name}: Data contains non-finite value at index ${i}: ${data[i]}`);
            return; // Warn once
        }
    }
}
