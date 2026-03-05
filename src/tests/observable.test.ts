/**
 * Observable System Tests
 * 
 * Tests for dispose(), map(), combineLatest(), priority, and structural equality
 */

import {
    Observable,
    computed,
    combineLatest,
    autorun,
    batch,
    structuralObservable
} from '../reactive/observable';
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
        toBeTruthy() {
            if (!actual) throw new Error(`Expected truthy, got ${actual}`);
        },
        toBeFalsy() {
            if (actual) throw new Error(`Expected falsy, got ${actual}`);
        },
        toBeGreaterThan(n: number) {
            if (typeof actual !== 'number' || actual <= n) {
                throw new Error(`Expected ${actual} > ${n}`);
            }
        }
    };
}

function defineObservableTests(): void {
// === Observable Basic Tests ===
describe('Observable', () => {
    it('should store and retrieve value', () => {
        const obs = new Observable(42);
        expect(obs.get()).toBe(42);
    });

    it('should update value', () => {
        const obs = new Observable(1);
        obs.set(2);
        expect(obs.get()).toBe(2);
    });

    it('should notify subscribers on change', () => {
        const obs = new Observable(0);
        let received = -1;
        obs.subscribe(v => { received = v; });
        obs.set(10);
        expect(received).toBe(10);
    });

    it('should not notify if value unchanged (Object.is)', () => {
        const obs = new Observable(5);
        let count = 0;
        obs.subscribe(() => { count++; });
        obs.set(5);  // Same value
        expect(count).toBe(0);
    });

    it('should update with function', () => {
        const obs = new Observable(10);
        obs.update(v => v * 2);
        expect(obs.get()).toBe(20);
    });
});

// === Dispose Tests ===

describe('Observable.dispose', () => {
    it('should dispose and clear listeners', () => {
        const obs = new Observable(1);
        let count = 0;
        obs.subscribe(() => { count++; });
        obs.dispose();
        obs.set(2);  // Should not trigger
        expect(count).toBe(0);
    });

    it('should report isDisposed correctly', () => {
        const obs = new Observable(1);
        expect(obs.isDisposed()).toBeFalsy();
        obs.dispose();
        expect(obs.isDisposed()).toBeTruthy();
    });

    it('should return listener count', () => {
        const obs = new Observable(1);
        expect(obs.getListenerCount()).toBe(0);
        const unsub = obs.subscribe(() => { });
        expect(obs.getListenerCount()).toBe(1);
        unsub();
        expect(obs.getListenerCount()).toBe(0);
    });
});

// === Map Tests ===

describe('Observable.map', () => {
    it('should transform values', () => {
        const obs = new Observable(5);
        const doubled = obs.map(v => v * 2);
        expect(doubled.get()).toBe(10);
    });

    it('should update mapped value when source changes', () => {
        const obs = new Observable(3);
        const squared = obs.map(v => v * v);
        let received = 0;
        squared.subscribe(v => { received = v; });
        obs.set(4);
        expect(received).toBe(16);
    });

    it('should cleanup source subscription on dispose', () => {
        const obs = new Observable(1);
        const mapped = obs.map(v => v + 1);
        mapped.subscribe(() => { });
        expect(obs.getListenerCount()).toBe(1);
        mapped.dispose();
        expect(obs.getListenerCount()).toBe(0);
    });
});

// === CombineLatest Tests ===

describe('combineLatest', () => {
    it('should combine multiple observables', () => {
        const a = new Observable(1);
        const b = new Observable('x');
        const combined = combineLatest(a, b);
        expect(combined.get()).toEqual([1, 'x']);
    });

    it('should update when any source changes', () => {
        const a = new Observable(1);
        const b = new Observable(2);
        const combined = combineLatest(a, b);
        let received: number[] = [];
        combined.subscribe(v => { received = [...v]; });
        a.set(10);
        expect(received).toEqual([10, 2]);
        b.set(20);
        expect(received).toEqual([10, 20]);
    });

    it('should dispose all source subscriptions', () => {
        const a = new Observable(1);
        const b = new Observable(2);
        const combined = combineLatest(a, b);
        combined.subscribe(() => { });
        expect(a.getListenerCount()).toBe(1);
        expect(b.getListenerCount()).toBe(1);
        combined.dispose();
        expect(a.getListenerCount()).toBe(0);
        expect(b.getListenerCount()).toBe(0);
    });
});

// === Priority Tests ===

describe('Priority Ordering', () => {
    it('should call higher priority subscribers first', () => {
        const obs = new Observable(0);
        const order: number[] = [];
        obs.subscribe(() => order.push(2), 0);
        obs.subscribe(() => order.push(1), 10);  // Higher priority
        obs.subscribe(() => order.push(3), -5);  // Lower priority
        obs.set(1);
        expect(order).toEqual([1, 2, 3]);
    });
});

// === Structural Equality Tests ===

describe('Structural Equality', () => {
    it('should not notify if structurally equal', () => {
        const obs = structuralObservable({ a: 1, b: [2, 3] });
        let count = 0;
        obs.subscribe(() => { count++; });
        obs.set({ a: 1, b: [2, 3] });  // Same structure
        expect(count).toBe(0);
    });

    it('should notify if structurally different', () => {
        const obs = structuralObservable({ a: 1 });
        let count = 0;
        obs.subscribe(() => { count++; });
        obs.set({ a: 2 });  // Different
        expect(count).toBe(1);
    });

    it('should compare arrays structurally', () => {
        const obs = structuralObservable([1, 2, 3]);
        let count = 0;
        obs.subscribe(() => { count++; });
        obs.set([1, 2, 3]);  // Same
        expect(count).toBe(0);
        obs.set([1, 2, 4]);  // Different
        expect(count).toBe(1);
    });
});

// === Computed Tests ===

describe('Computed', () => {
    it('should compute derived value', () => {
        const a = new Observable(2);
        const b = new Observable(3);
        const sum = computed(() => a.get() + b.get());
        expect(sum.get()).toBe(5);
    });

    it('should recompute when dependencies change', () => {
        const x = new Observable(10);
        const doubled = computed(() => x.get() * 2);
        expect(doubled.get()).toBe(20);
        x.set(5);
        expect(doubled.get()).toBe(10);
    });

    it('should dispose and stop updating', () => {
        const x = new Observable(1);
        const c = computed(() => x.get() * 2);
        c.dispose();
        x.set(100);
        // Value should be stale after dispose
        expect(c.isDisposed()).toBeTruthy();
    });
});

// === Batch Tests ===

describe('batch', () => {
    it('should defer notifications until batch ends', () => {
        const a = new Observable(1);
        const b = new Observable(2);
        let calls = 0;
        a.subscribe(() => calls++);
        b.subscribe(() => calls++);

        batch(() => {
            a.set(10);
            b.set(20);
            expect(calls).toBe(0);  // Still 0 during batch
        });

        expect(calls).toBe(2);  // Both fired after batch
    });

    it('should sort batched updates by priority', () => {
        const obs = new Observable(0);
        const order: string[] = [];
        obs.subscribe(() => order.push('low'), -10);
        obs.subscribe(() => order.push('high'), 10);

        batch(() => {
            obs.set(1);
        });

        expect(order).toEqual(['high', 'low']);
    });
});

// === Autorun Tests ===

describe('autorun', () => {
    it('should run immediately and on changes', () => {
        const x = new Observable(5);
        const values: number[] = [];
        autorun(() => values.push(x.get()));
        expect(values).toEqual([5]);
        x.set(10);
        expect(values).toEqual([5, 10]);
    });

    it('should stop on dispose', () => {
        const x = new Observable(1);
        const values: number[] = [];
        const stop = autorun(() => values.push(x.get()));
        x.set(2);
        stop();
        x.set(3);  // Should not be recorded
        expect(values).toEqual([1, 2]);
    });
});
}

// === Run All Tests ===

export function runObservableTests(): void {
    console.log("Observable Tests");
    console.log("=".repeat(50));
    defineObservableTests();
}


