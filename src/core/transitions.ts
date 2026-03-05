/**
 * Animation Transition System
 *
 * Provides smooth animated transitions between values using configurable
 * easing functions and durations. Designed to integrate with the Observable
 * reactive system for automatic re-rendering during transitions.
 */

// ---- Easing Functions ----

export type EasingFn = (t: number) => number;

/** Built-in easing function names. */
export type EasingName =
    | 'linear'
    | 'easeIn' | 'easeOut' | 'easeInOut'
    | 'easeInCubic' | 'easeOutCubic' | 'easeInOutCubic'
    | 'easeInElastic' | 'easeOutElastic'
    | 'easeInBounce' | 'easeOutBounce';

const EASINGS: Record<EasingName, EasingFn> = {
    linear: t => t,
    easeIn: t => t * t,
    easeOut: t => t * (2 - t),
    easeInOut: t => t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t,
    easeInCubic: t => t * t * t,
    easeOutCubic: t => (--t) * t * t + 1,
    easeInOutCubic: t => t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1,
    easeInElastic: t => {
        if (t === 0 || t === 1) return t;
        return -Math.pow(2, 10 * (t - 1)) * Math.sin((t - 1.1) * 5 * Math.PI);
    },
    easeOutElastic: t => {
        if (t === 0 || t === 1) return t;
        return Math.pow(2, -10 * t) * Math.sin((t - 0.1) * 5 * Math.PI) + 1;
    },
    easeInBounce: t => 1 - EASINGS.easeOutBounce(1 - t),
    easeOutBounce: t => {
        if (t < 1 / 2.75) return 7.5625 * t * t;
        if (t < 2 / 2.75) return 7.5625 * (t -= 1.5 / 2.75) * t + 0.75;
        if (t < 2.5 / 2.75) return 7.5625 * (t -= 2.25 / 2.75) * t + 0.9375;
        return 7.5625 * (t -= 2.625 / 2.75) * t + 0.984375;
    }
};

/**
 * Resolve an easing specification to a function.
 */
export function resolveEasing(easing: EasingName | EasingFn): EasingFn {
    return typeof easing === 'function' ? easing : EASINGS[easing] ?? EASINGS.linear;
}

// ---- Interpolators ----

export type Interpolator<T> = (from: T, to: T, t: number) => T;

/** Numeric lerp. */
export function lerpNumber(a: number, b: number, t: number): number {
    return a + (b - a) * t;
}

/** Float32Array element-wise lerp. */
export function lerpFloat32Array(a: Float32Array, b: Float32Array, t: number): Float32Array {
    const len = Math.min(a.length, b.length);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
        out[i] = a[i] + (b[i] - a[i]) * t;
    }
    return out;
}

/** Color (4-tuple RGBA) lerp. */
export function lerpColor(
    a: [number, number, number, number],
    b: [number, number, number, number],
    t: number
): [number, number, number, number] {
    return [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
        a[3] + (b[3] - a[3]) * t
    ];
}

// ---- Transition ----

export interface TransitionOpts<T> {
    /** Starting value. */
    from: T;
    /** Target value. */
    to: T;
    /** Duration in milliseconds (default: 300). */
    duration?: number;
    /** Easing function or name (default: 'easeInOut'). */
    easing?: EasingName | EasingFn;
    /** Interpolation function. */
    interpolate: Interpolator<T>;
    /** Callback on each frame with the interpolated value. */
    onUpdate: (value: T) => void;
    /** Callback when the transition completes. */
    onComplete?: () => void;
    /** Delay before starting (ms, default: 0). */
    delay?: number;
}

export const TransitionState = {
    Pending: 'pending',
    Running: 'running',
    Complete: 'complete',
    Cancelled: 'cancelled'
} as const;
export type TransitionState = typeof TransitionState[keyof typeof TransitionState];

/**
 * A single animated transition from one value to another.
 */
export class Transition<T> {
    private from: T;
    private to: T;
    private duration: number;
    private delay: number;
    private easingFn: EasingFn;
    private interpolate: Interpolator<T>;
    private onUpdate: (value: T) => void;
    private onComplete?: () => void;
    private startTime: number | null = null;
    private rafId: number | null = null;
    public state: TransitionState = TransitionState.Pending;

    constructor(opts: TransitionOpts<T>) {
        this.from = opts.from;
        this.to = opts.to;
        this.duration = opts.duration ?? 300;
        this.delay = opts.delay ?? 0;
        this.easingFn = resolveEasing(opts.easing ?? 'easeInOut');
        this.interpolate = opts.interpolate;
        this.onUpdate = opts.onUpdate;
        this.onComplete = opts.onComplete;
    }

    /**
     * Start the transition.
     */
    start(): this {
        if (this.state === TransitionState.Running) return this;
        this.state = TransitionState.Running;
        this.startTime = null;
        this.tick(performance.now());
        return this;
    }

    private tick = (now: number) => {
        if (this.state !== TransitionState.Running) return;

        if (this.startTime === null) {
            this.startTime = now + this.delay;
        }

        const elapsed = now - this.startTime;
        if (elapsed < 0) {
            // Still in delay period
            this.rafId = requestAnimationFrame(this.tick);
            return;
        }

        const rawT = this.duration > 0 ? Math.min(1, elapsed / this.duration) : 1;
        const easedT = this.easingFn(rawT);
        const value = this.interpolate(this.from, this.to, easedT);
        this.onUpdate(value);

        if (rawT >= 1) {
            this.state = TransitionState.Complete;
            this.rafId = null;
            this.onComplete?.();
        } else {
            this.rafId = requestAnimationFrame(this.tick);
        }
    };

    /**
     * Cancel the transition.
     */
    cancel(): void {
        this.state = TransitionState.Cancelled;
        if (this.rafId !== null) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
    }

    /**
     * Jump to the end state immediately.
     */
    finish(): void {
        this.cancel();
        this.state = TransitionState.Complete;
        this.onUpdate(this.to);
        this.onComplete?.();
    }

    /**
     * Whether the transition is still running.
     */
    get isRunning(): boolean {
        return this.state === TransitionState.Running;
    }
}

/**
 * Transition manager — tracks active transitions and provides batch control.
 */
export class TransitionManager {
    private transitions: Transition<any>[] = [];

    /**
     * Create and start a transition.
     */
    add<T>(opts: TransitionOpts<T>): Transition<T> {
        const t = new Transition(opts);
        this.transitions.push(t);
        t.start();
        return t;
    }

    /**
     * Cancel all active transitions.
     */
    cancelAll(): void {
        for (const t of this.transitions) {
            if (t.isRunning) t.cancel();
        }
        this.transitions = [];
    }

    /**
     * Finish all active transitions immediately.
     */
    finishAll(): void {
        for (const t of this.transitions) {
            if (t.isRunning) t.finish();
        }
        this.transitions = [];
    }

    /**
     * Remove completed/cancelled transitions.
     */
    prune(): void {
        this.transitions = this.transitions.filter(t => t.isRunning);
    }

    /**
     * Number of active transitions.
     */
    get activeCount(): number {
        return this.transitions.filter(t => t.isRunning).length;
    }
}
