/**
 * Observable System - Reactive data binding with GLMakie-like semantics
 * 
 * Features:
 * - dispose() for cleanup
 * - map() for value transformation
 * - combineLatest() for combining observables
 * - Priority ordering for update scheduling
 * - Structural equality mode
 */
import { createLogger } from '../core/log';

const log = createLogger('Observable');

// === Types ===

type Subscriber<T> = (value: T, prevValue?: T) => void;
type Unsubscribe = () => void;
type EqualityFn<T> = (a: T, b: T) => boolean;

export interface IObservable<T> {
    get(): T;
    subscribe(fn: Subscriber<T>, priority?: number): Unsubscribe;
    dispose(): void;
}

export interface ObservableOptions<T> {
    /** Custom equality function. Default is Object.is */
    equals?: EqualityFn<T>;
    /** Use structural equality (deep compare). Default false. */
    structuralEquality?: boolean;
    /** Label for debugging */
    label?: string;
}

// === Global State ===

let batchDepth = 0;
const pendingUpdates: Array<{ priority: number; fn: () => void }> = [];
let activeDependencyTracker: Set<Observable<any>> | null = null;

// === Equality Functions ===

function defaultEquals<T>(a: T, b: T): boolean {
    return Object.is(a, b);
}

function structuralEquals<T>(a: T, b: T): boolean {
    if (a === b) return true;
    if (a == null || b == null) return false;
    if (typeof a !== typeof b) return false;

    if (typeof a === 'object') {
        if (Array.isArray(a) && Array.isArray(b)) {
            if (a.length !== b.length) return false;
            return a.every((v, i) => structuralEquals(v, b[i]));
        }

        const keysA = Object.keys(a);
        const keysB = Object.keys(b);
        if (keysA.length !== keysB.length) return false;

        return keysA.every(key =>
            structuralEquals((a as any)[key], (b as any)[key])
        );
    }

    return a === b;
}

// === Observable Class ===

interface SubscriberEntry<T> {
    fn: Subscriber<T>;
    priority: number;
}

export class Observable<T> implements IObservable<T> {
    private value: T;
    private prevValue: T | undefined;
    private listeners: SubscriberEntry<T>[] = [];
    private disposed = false;
    private equals: EqualityFn<T>;
    readonly label?: string;

    constructor(initialValue: T, options?: ObservableOptions<T>) {
        this.value = initialValue;
        this.label = options?.label;

        if (options?.structuralEquality) {
            this.equals = structuralEquals;
        } else {
            this.equals = options?.equals ?? defaultEquals;
        }
    }

    get(): T {
        if (this.disposed) {
            log.warn(`Observable${this.label ? ` "${this.label}"` : ''} accessed after dispose`);
        }
        if (activeDependencyTracker) {
            activeDependencyTracker.add(this);
        }
        return this.value;
    }

    set(newValue: T): void {
        if (this.disposed) return;
        if (this.equals(this.value, newValue)) return;

        this.prevValue = this.value;
        this.value = newValue;
        this.notify();
    }

    update(fn: (v: T) => T): void {
        this.set(fn(this.value));
    }

    subscribe(fn: Subscriber<T>, priority = 0): Unsubscribe {
        if (this.disposed) {
            log.warn(`Cannot subscribe to disposed Observable${this.label ? ` "${this.label}"` : ''}`);
            return () => { };
        }

        const entry: SubscriberEntry<T> = { fn, priority };
        this.listeners.push(entry);
        // Keep sorted by priority (higher first)
        this.listeners.sort((a, b) => b.priority - a.priority);

        return () => {
            const idx = this.listeners.indexOf(entry);
            if (idx >= 0) this.listeners.splice(idx, 1);
        };
    }

    notify(): void {
        if (this.disposed) return;

        if (batchDepth > 0) {
            // Defer with priority
            for (const entry of this.listeners) {
                pendingUpdates.push({
                    priority: entry.priority,
                    fn: () => entry.fn(this.value, this.prevValue)
                });
            }
        } else {
            const toCall = [...this.listeners];
            for (const entry of toCall) {
                entry.fn(this.value, this.prevValue);
            }
        }
    }

    /**
     * Dispose the observable and all subscriptions
     */
    dispose(): void {
        this.disposed = true;
        this.listeners = [];
    }

    /**
     * Check if disposed
     */
    isDisposed(): boolean {
        return this.disposed;
    }

    /**
     * Get listener count (for debugging)
     */
    getListenerCount(): number {
        return this.listeners.length;
    }

    // === Transformations ===

    /**
     * Create a derived observable that transforms this value
     */
    map<U>(fn: (value: T) => U, options?: ObservableOptions<U>): MappedObservable<T, U> {
        return new MappedObservable(this, fn, options);
    }
}

// === MappedObservable ===

export class MappedObservable<TSource, T> implements IObservable<T> {
    private source: Observable<TSource>;
    private mapFn: (value: TSource) => T;
    private cachedValue: T;
    private listeners: SubscriberEntry<T>[] = [];
    private sourceUnsub: Unsubscribe | null = null;
    private disposed = false;
    private equals: EqualityFn<T>;

    constructor(source: Observable<TSource>, mapFn: (value: TSource) => T, options?: ObservableOptions<T>) {
        this.source = source;
        this.mapFn = mapFn;
        this.cachedValue = mapFn(source.get());

        if (options?.structuralEquality) {
            this.equals = structuralEquals;
        } else {
            this.equals = options?.equals ?? defaultEquals;
        }
    }

    get(): T {
        if (this.disposed) return this.cachedValue;
        this.cachedValue = this.mapFn(this.source.get());
        return this.cachedValue;
    }

    subscribe(fn: Subscriber<T>, priority = 0): Unsubscribe {
        if (this.disposed) return () => { };

        // Lazy subscription to source
        if (!this.sourceUnsub) {
            this.sourceUnsub = this.source.subscribe((value) => {
                const prev = this.cachedValue;
                const next = this.mapFn(value);
                if (!this.equals(prev, next)) {
                    this.cachedValue = next;
                    this.notifyListeners(next, prev);
                }
            });
        }

        const entry: SubscriberEntry<T> = { fn, priority };
        this.listeners.push(entry);
        this.listeners.sort((a, b) => b.priority - a.priority);

        return () => {
            const idx = this.listeners.indexOf(entry);
            if (idx >= 0) this.listeners.splice(idx, 1);

            // Cleanup source subscription if no listeners
            if (this.listeners.length === 0 && this.sourceUnsub) {
                this.sourceUnsub();
                this.sourceUnsub = null;
            }
        };
    }

    private notifyListeners(value: T, prev: T): void {
        for (const entry of [...this.listeners]) {
            entry.fn(value, prev);
        }
    }

    dispose(): void {
        this.disposed = true;
        this.sourceUnsub?.();
        this.sourceUnsub = null;
        this.listeners = [];
    }
}

// === Computed ===

export class Computed<T> extends Observable<T> {
    private computeFn: () => T;
    private dependencies = new Set<Observable<any>>();
    private cleanupFns: Unsubscribe[] = [];

    constructor(fn: () => T, options?: ObservableOptions<T>) {
        super(undefined as any, options);
        this.computeFn = fn;
        this.recompute();
    }

    private recompute(): void {
        // Unsubscribe from old deps
        this.cleanupFns.forEach(u => u());
        this.cleanupFns = [];

        // Capture new deps
        const parentTracker = activeDependencyTracker;
        const newDeps = new Set<Observable<any>>();
        activeDependencyTracker = newDeps;

        let result: T;
        try {
            result = this.computeFn();
        } finally {
            activeDependencyTracker = parentTracker;
        }

        // Subscribe to new deps
        this.dependencies = newDeps;
        this.dependencies.forEach(dep => {
            const unsub = dep.subscribe(() => this.recompute());
            this.cleanupFns.push(unsub);
        });

        this.set(result);
    }

    dispose(): void {
        this.cleanupFns.forEach(u => u());
        this.cleanupFns = [];
        this.dependencies.clear();
        super.dispose();
    }
}

// === CombinedObservable ===

type ObservableValues<T extends readonly IObservable<any>[]> = {
    [K in keyof T]: T[K] extends IObservable<infer U> ? U : never;
};

export class CombinedObservable<T extends readonly IObservable<any>[]> implements IObservable<ObservableValues<T>> {
    private sources: T;
    private cachedValues: ObservableValues<T>;
    private listeners: SubscriberEntry<ObservableValues<T>>[] = [];
    private sourceUnsubs: Unsubscribe[] = [];
    private disposed = false;

    constructor(sources: T) {
        this.sources = sources;
        this.cachedValues = this.computeValues();
        this.setupSubscriptions();
    }

    private computeValues(): ObservableValues<T> {
        return this.sources.map(s => s.get()) as ObservableValues<T>;
    }

    private setupSubscriptions(): void {
        for (let i = 0; i < this.sources.length; i++) {
            const unsub = this.sources[i].subscribe(() => {
                const prev = this.cachedValues;
                this.cachedValues = this.computeValues();
                this.notifyListeners(this.cachedValues, prev);
            });
            this.sourceUnsubs.push(unsub);
        }
    }

    get(): ObservableValues<T> {
        if (!this.disposed) {
            this.cachedValues = this.computeValues();
        }
        return this.cachedValues;
    }

    subscribe(fn: Subscriber<ObservableValues<T>>, priority = 0): Unsubscribe {
        if (this.disposed) return () => { };

        const entry: SubscriberEntry<ObservableValues<T>> = { fn, priority };
        this.listeners.push(entry);
        this.listeners.sort((a, b) => b.priority - a.priority);

        return () => {
            const idx = this.listeners.indexOf(entry);
            if (idx >= 0) this.listeners.splice(idx, 1);
        };
    }

    private notifyListeners(value: ObservableValues<T>, prev: ObservableValues<T>): void {
        for (const entry of [...this.listeners]) {
            entry.fn(value, prev);
        }
    }

    dispose(): void {
        this.disposed = true;
        this.sourceUnsubs.forEach(u => u());
        this.sourceUnsubs = [];
        this.listeners = [];
    }
}

// === Factory Functions ===

export function computed<T>(fn: () => T, options?: ObservableOptions<T>): Computed<T> {
    return new Computed(fn, options);
}

export function combineLatest<T extends readonly IObservable<any>[]>(
    ...sources: T
): CombinedObservable<T> {
    return new CombinedObservable(sources);
}

// === Autorun ===

export function autorun(fn: () => void): Unsubscribe {
    const c = new Computed(() => {
        fn();
        return null;
    });
    return () => c.dispose();
}

// === Batch ===

export function batch(fn: () => void): void {
    batchDepth++;
    try {
        fn();
    } finally {
        batchDepth--;
        if (batchDepth === 0) {
            // Sort by priority and execute
            pendingUpdates.sort((a, b) => b.priority - a.priority);
            const updates = [...pendingUpdates];
            pendingUpdates.length = 0;
            updates.forEach(u => u.fn());
        }
    }
}

// === Utilities ===

export function isObservable<T>(v: any): v is Observable<T> {
    return v instanceof Observable;
}

export function unwrap<T>(v: T | Observable<T>): T {
    if (isObservable(v)) {
        return (v as Observable<T>).get();
    }
    return v as T;
}

/**
 * Create an observable with structural equality comparison
 */
export function structuralObservable<T>(initialValue: T, label?: string): Observable<T> {
    return new Observable(initialValue, { structuralEquality: true, label });
}

/**
 * Wait for next value change
 */
export function nextValue<T>(obs: IObservable<T>): Promise<T> {
    return new Promise(resolve => {
        const unsub = obs.subscribe(value => {
            unsub();
            resolve(value);
        });
    });
}

/**
 * Debounce observable updates
 */
export function debounced<T>(source: Observable<T>, ms: number): Observable<T> {
    const debounced = new Observable(source.get());
    let timer: ReturnType<typeof setTimeout> | null = null;

    source.subscribe(value => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
            debounced.set(value);
            timer = null;
        }, ms);
    });

    return debounced;
}

/**
 * Throttle observable updates
 */
export function throttled<T>(source: Observable<T>, ms: number): Observable<T> {
    const throttled = new Observable(source.get());
    let lastUpdate = 0;

    source.subscribe(value => {
        const now = Date.now();
        if (now - lastUpdate >= ms) {
            throttled.set(value);
            lastUpdate = now;
        }
    });

    return throttled;
}
