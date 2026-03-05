export type TooltipTemplateName = 'xy' | 'compact' | 'scientific' | 'range' | 'ohlc';

export interface TooltipTemplateOptions {
    xLabel?: string;
    yLabel?: string;
    precision?: number;
    locale?: string | 'auto';
}

export interface TooltipTemplateContext {
    name?: string;
    index: number;
    x?: number;
    y?: number;
    data?: Record<string, unknown>;
}

function isFiniteNumber(v: unknown): v is number {
    return typeof v === 'number' && Number.isFinite(v);
}

function getArrayValue(data: Record<string, unknown> | undefined, key: string, index: number): number | undefined {
    if (!data) return undefined;
    const src = data[key];
    if (!src || typeof src !== 'object' || !('length' in src)) return undefined;
    const arr = src as { length: number; [k: number]: unknown };
    if (index < 0 || index >= arr.length) return undefined;
    const value = arr[index];
    return isFiniteNumber(value) ? value : undefined;
}

const tooltipFormatterCache = new Map<string, Intl.NumberFormat>();

function resolveLocale(locale?: string | 'auto'): string | null {
    if (!locale) return null;
    if (locale === 'auto') {
        if (typeof navigator !== 'undefined' && navigator.language) {
            return navigator.language;
        }
        return null;
    }
    return locale;
}

function getCachedFormatter(
    locale: string,
    kind: 'fixed' | 'scientific',
    precision: number
): Intl.NumberFormat | null {
    const key = `${locale}|${kind}|${precision}`;
    const hit = tooltipFormatterCache.get(key);
    if (hit) return hit;

    try {
        const formatter = new Intl.NumberFormat(locale, {
            useGrouping: false,
            notation: kind === 'scientific' ? 'scientific' : 'standard',
            minimumFractionDigits: Math.max(0, precision),
            maximumFractionDigits: Math.max(0, precision)
        });
        tooltipFormatterCache.set(key, formatter);
        return formatter;
    } catch {
        return null;
    }
}

function fmt(value: number | undefined, precision: number, locale?: string | 'auto'): string {
    if (!isFiniteNumber(value)) return 'n/a';
    const resolvedLocale = resolveLocale(locale);
    if (!resolvedLocale) return value.toFixed(precision);
    const formatter = getCachedFormatter(resolvedLocale, 'fixed', precision);
    if (!formatter) return value.toFixed(precision);
    return formatter.format(value);
}

function fmtScientific(value: number | undefined, precision: number, locale?: string | 'auto'): string {
    if (!isFiniteNumber(value)) return 'n/a';
    const digits = Math.max(0, precision);
    const resolvedLocale = resolveLocale(locale);
    if (!resolvedLocale) return value.toExponential(digits);
    const formatter = getCachedFormatter(resolvedLocale, 'scientific', digits);
    if (!formatter) return value.toExponential(digits);
    return formatter.format(value);
}

export function formatTooltipTemplate(
    template: TooltipTemplateName,
    context: TooltipTemplateContext,
    options: TooltipTemplateOptions = {}
): string {
    const precision = options.precision ?? 3;
    const name = context.name ?? 'Plot';
    const x = context.x;
    const y = context.y;
    const xLabel = options.xLabel ?? 'x';
    const yLabel = options.yLabel ?? 'y';
    const locale = options.locale;

    switch (template) {
        case 'compact':
            return `${name} (${fmt(x, precision, locale)}, ${fmt(y, precision, locale)})`;
        case 'scientific': {
            const fx = fmtScientific(x, precision, locale);
            const fy = fmtScientific(y, precision, locale);
            return `${name} ${xLabel}=${fx} ${yLabel}=${fy}`;
        }
        case 'range': {
            const y1 = getArrayValue(context.data, 'y1', context.index);
            const y2 = getArrayValue(context.data, 'y2', context.index);
            if (isFiniteNumber(y1) && isFiniteNumber(y2)) {
                return `${name} ${xLabel}=${fmt(x, precision, locale)} ${yLabel}=[${fmt(y1, precision, locale)}, ${fmt(y2, precision, locale)}]`;
            }
            return `${name} ${xLabel}=${fmt(x, precision, locale)} ${yLabel}=${fmt(y, precision, locale)}`;
        }
        case 'ohlc': {
            const open = getArrayValue(context.data, 'open', context.index);
            const high = getArrayValue(context.data, 'high', context.index);
            const low = getArrayValue(context.data, 'low', context.index);
            const close = getArrayValue(context.data, 'close', context.index);
            if ([open, high, low, close].every(isFiniteNumber)) {
                return `${name} ${xLabel}=${fmt(x, precision, locale)} O=${fmt(open, precision, locale)} H=${fmt(high, precision, locale)} L=${fmt(low, precision, locale)} C=${fmt(close, precision, locale)}`;
            }
            return `${name} ${xLabel}=${fmt(x, precision, locale)} ${yLabel}=${fmt(y, precision, locale)}`;
        }
        case 'xy':
        default:
            return `${name} ${xLabel}=${fmt(x, precision, locale)} ${yLabel}=${fmt(y, precision, locale)}`;
    }
}

export function createTooltipFormatter(
    template: TooltipTemplateName,
    options: TooltipTemplateOptions = {}
): (ctx: TooltipTemplateContext) => string {
    return (ctx: TooltipTemplateContext) => formatTooltipTemplate(template, ctx, options);
}
