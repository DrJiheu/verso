export interface PlotInspectorContext {
    x: number;
    y: number;
    z?: number;
    index: number;
    name?: string;
    data?: unknown;
}

export interface PlotCommonOpts {
    name?: string;
    label?: string;
    visible?: boolean;
    zOrder?: number;
    zorder?: number;
    inspectable?: boolean;
    inspector_label?: string | ((ctx: PlotInspectorContext) => string);
    inspector_hover?: (ctx: PlotInspectorContext) => void;
    inspector_clear?: () => void;
    pick_radius?: number;
    transparency?: boolean;
    overdraw?: boolean;
    fxaa?: boolean;
    alpha?: number;
    opacity?: number;
}

type AnyRecord = Record<string, unknown>;

function isFiniteNumber(v: unknown): v is number {
    return typeof v === 'number' && Number.isFinite(v);
}

export function normalizeCommonPlotOpts<T extends AnyRecord>(opts: T): T {
    const normalized = { ...opts } as T & PlotCommonOpts;

    if (typeof normalized.label === 'string' && normalized.label.length > 0 && normalized.name === undefined) {
        normalized.name = normalized.label;
    }

    if (isFiniteNumber(normalized.zorder) && !isFiniteNumber(normalized.zOrder)) {
        normalized.zOrder = normalized.zorder;
    }

    if (isFiniteNumber(normalized.alpha) && !isFiniteNumber(normalized.opacity)) {
        normalized.opacity = normalized.alpha;
    }

    return normalized as T;
}

export function getPlotOpts(value: unknown): PlotCommonOpts & AnyRecord {
    if (!value || typeof value !== 'object') return {};
    const candidate = value as { opts?: unknown };
    const rawOpts = candidate.opts;
    if (rawOpts && typeof rawOpts === 'object') {
        const obs = rawOpts as { get?: () => unknown };
        if (typeof obs.get === 'function') {
            const resolved = obs.get();
            if (resolved && typeof resolved === 'object') return resolved as PlotCommonOpts & AnyRecord;
        }
        return rawOpts as PlotCommonOpts & AnyRecord;
    }
    return value as PlotCommonOpts & AnyRecord;
}

export function resolvePlotLabel(value: unknown, fallback = 'Plot'): string {
    const opts = getPlotOpts(value);
    const candidate = (opts.label ?? opts.name ?? (value as { name?: unknown } | null)?.name) as unknown;
    if (typeof candidate === 'string' && candidate.trim().length > 0) return candidate;
    return fallback;
}

export function resolvePlotZOrder(value: unknown, fallback = 0): number {
    const opts = getPlotOpts(value);
    if (isFiniteNumber(opts.zorder)) return opts.zorder;
    if (isFiniteNumber(opts.zOrder)) return opts.zOrder;
    return fallback;
}

export function isPlotInspectable(value: unknown): boolean {
    const opts = getPlotOpts(value);
    return opts.inspectable !== false;
}

export function resolveInspectorLabel(
    value: unknown,
    ctx: PlotInspectorContext
): string | null {
    const opts = getPlotOpts(value);
    const label = opts.inspector_label;
    if (typeof label === 'string' && label.trim().length > 0) return label;
    if (typeof label === 'function') {
        const out = label(ctx);
        if (typeof out === 'string' && out.trim().length > 0) return out;
    }
    return null;
}
