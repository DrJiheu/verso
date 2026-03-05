import { type ScaleType, transformValue as modelTransformValue } from './axis_model';

export interface TickOptions {
    scale: ScaleType;
    linearThresh: number;
    pixelSpan: number;
    targetPx?: number;
    minCount?: number;
    maxCount?: number;
    includeZero?: boolean;
}

export interface TickResult {
    mode: ScaleType;
    major: number[];
    minor: number[];
    step: number;
    expStep?: number;
}

export interface TickDensityPolicy {
    targetPx: number;
    minCount: number;
    maxCount: number;
}

const DEFAULT_TICK_POLICY: TickDensityPolicy = {
    targetPx: 80,
    minCount: 2,
    maxCount: 12
};

export function transformValue(value: number, scale: ScaleType, linearThresh: number): number {
    return modelTransformValue(value, scale, linearThresh);
}

export function inverseTransformValue(value: number, scale: ScaleType, linearThresh: number): number {
    if (scale === 'log') {
        return Math.exp(value);
    }
    if (scale === 'symlog') {
        const abs = Math.abs(value);
        const sign = value < 0 ? -1 : 1;
        return sign * linearThresh * (Math.exp(abs) - 1);
    }
    return value;
}

export function generateTicks(min: number, max: number, opts: TickOptions): TickResult {
    const scale = opts.scale;
    const linearThresh = opts.linearThresh;
    const pixelSpan = Math.max(1, opts.pixelSpan);
    const densityPolicy = resolveTickDensityPolicy(scale, pixelSpan);
    const targetPx = opts.targetPx ?? densityPolicy.targetPx;
    const minCount = opts.minCount ?? densityPolicy.minCount;
    const maxCount = Math.max(minCount, opts.maxCount ?? densityPolicy.maxCount);
    const includeZero = opts.includeZero ?? true;

    if (!isFinite(min) || !isFinite(max)) {
        return { mode: scale, major: [], minor: [], step: 0 };
    }

    if (max < min) {
        const tmp = min;
        min = max;
        max = tmp;
    }

    if (scale === 'log') {
        return generateLogTicks(min, max, pixelSpan, targetPx, minCount, maxCount);
    }

    if (scale === 'symlog') {
        return generateSymlogTicks(min, max, linearThresh, pixelSpan, targetPx, minCount, maxCount, includeZero);
    }

    return generateLinearTicks(min, max, pixelSpan, targetPx, minCount, maxCount, includeZero);
}

export function resolveTickDensityPolicy(scale: ScaleType, pixelSpan: number): TickDensityPolicy {
    if (!Number.isFinite(pixelSpan) || pixelSpan <= 0) {
        return DEFAULT_TICK_POLICY;
    }

    let targetPx = 80;
    let minCount = 2;
    let maxCount = 12;
    const span = Math.max(1, pixelSpan);

    if (scale === 'log') {
        targetPx = 96;
        minCount = 2;
        maxCount = 10;
    } else if (scale === 'symlog') {
        targetPx = 88;
        minCount = 3;
        maxCount = 12;
    } else {
        targetPx = 78;
        minCount = 2;
        maxCount = 14;
    }

    if (span < 220) {
        targetPx *= 1.35;
        maxCount = Math.max(minCount, maxCount - 3);
    } else if (span < 360) {
        targetPx *= 1.15;
        maxCount = Math.max(minCount, maxCount - 1);
    } else if (span > 1600) {
        targetPx *= 0.82;
        maxCount += 3;
    } else if (span > 1000) {
        targetPx *= 0.9;
        maxCount += 2;
    }

    return {
        targetPx: clamp(targetPx, 48, 140),
        minCount: clamp(Math.floor(minCount), 2, 8),
        maxCount: clamp(Math.floor(maxCount), 4, 18)
    };
}

export function formatTick(
    value: number,
    step: number,
    scale: ScaleType,
    precision?: number,
    format: 'auto' | 'sci' | 'si' | 'eng' = 'auto',
    locale?: string | 'auto'
): string {
    if (!isFinite(value)) return '';

    const abs = Math.abs(value);
    if (abs < 1e-12) return '0';

    if (scale === 'log') {
        const exp = Math.log10(abs);
        if (Math.abs(exp - Math.round(exp)) < 1e-6) {
            const e = Math.round(exp);
            return localizeNumerals(`10^${e}`, locale);
        }
    }

    const usePrecision = precision !== undefined && isFinite(precision);
    const decimals = usePrecision ? Math.max(0, Math.floor(precision)) : decimalsFromStep(step);

    if (format === 'sci') {
        const expDigits = usePrecision ? decimals : Math.min(4, Math.max(0, decimals));
        const expStr = value.toExponential(expDigits);
        return localizeNumerals(expStr.replace('e+', 'e'), locale);
    }

    if (format === 'si' || format === 'eng') {
        const absVal = Math.abs(value);
        if (absVal === 0) return '0';
        const exp3 = Math.floor(Math.log10(absVal) / 3) * 3;
        const scaled = value / Math.pow(10, exp3);
        const digits = usePrecision ? decimals : Math.min(3, Math.max(0, decimals));
        const fixed = scaled.toFixed(digits).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
        if (format === 'eng') {
            return `${fixed}e${exp3}`;
        }
        const prefix = siPrefix(exp3);
        if (!prefix) {
            const expStr = value.toExponential(digits).replace('e+', 'e');
            return localizeNumerals(expStr, locale);
        }
        return localizeNumerals(`${fixed}${prefix}`, locale);
    }

    if (abs >= 1e6 || abs <= 1e-4) {
        const expDigits = usePrecision ? decimals : Math.min(4, Math.max(0, decimals));
        const expStr = value.toExponential(expDigits);
        return localizeNumerals(expStr.replace('e+', 'e'), locale);
    }

    let fixed = value.toFixed(decimals);
    if (decimals > 0) {
        fixed = fixed.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
    }
    if (fixed === '-0') return '0';
    return localizeNumerals(fixed, locale);
}

const localeDigitCache = new Map<string, string[]>();

export function localizeNumerals(text: string, locale?: string | 'auto'): string {
    const target = locale === 'auto' ? getDefaultLocale() : locale;
    if (!target) return text;
    let digits = localeDigitCache.get(target);
    if (!digits) {
        try {
            const formatter = new Intl.NumberFormat(target, { useGrouping: false });
            digits = Array.from({ length: 10 }, (_, i) => formatter.format(i));
            localeDigitCache.set(target, digits);
        } catch {
            return text;
        }
    }
    return text.replace(/\d/g, d => digits![Number(d)] ?? d);
}

function getDefaultLocale(): string | null {
    if (typeof navigator !== 'undefined' && navigator.language) return navigator.language;
    return null;
}

function generateLinearTicks(
    min: number,
    max: number,
    pixelSpan: number,
    targetPx: number,
    minCount: number,
    maxCount: number,
    includeZero: boolean
): TickResult {
    const range = max - min;
    if (!isFinite(range) || range <= 0) {
        return { mode: 'linear', major: [min], minor: [], step: 0 };
    }

    const desired = clamp(Math.floor(pixelSpan / targetPx), minCount, maxCount);
    const rawStep = range / Math.max(1, desired);
    const step = niceStep(rawStep);

    const major: number[] = [];
    const minor: number[] = [];

    const start = Math.ceil(min / step) * step;
    const eps = step * 1e-6;
    for (let v = start; v <= max + eps; v += step) {
        major.push(cleanZero(v, step));
    }

    const minorDiv = minorDivisions(step);
    const minorStep = step / minorDiv;
    if (minorStep > 0) {
        const mStart = Math.ceil(min / minorStep) * minorStep;
        const mEps = minorStep * 1e-6;
        for (let v = mStart; v <= max + mEps; v += minorStep) {
            const snapped = cleanZero(v, minorStep);
            if (!isNearMajor(snapped, major, minorStep * 0.25)) {
                minor.push(snapped);
            }
        }
    }

    if (includeZero && min < 0 && max > 0 && !isNearMajor(0, major, step * 0.25)) {
        major.push(0);
        major.sort((a, b) => a - b);
    }

    return { mode: 'linear', major, minor, step };
}

function generateLogTicks(
    min: number,
    max: number,
    pixelSpan: number,
    targetPx: number,
    minCount: number,
    maxCount: number
): TickResult {
    if (max <= 0) return { mode: 'log', major: [], minor: [], step: 0 };

    const safeMin = Math.max(min, 1e-300);
    const minExp = Math.floor(Math.log10(safeMin));
    const maxExp = Math.ceil(Math.log10(max));
    const decades = Math.max(1, maxExp - minExp);
    const desired = clamp(Math.floor(pixelSpan / targetPx), minCount, maxCount);
    const expStep = Math.max(1, Math.ceil(decades / Math.max(1, desired)));

    const major: number[] = [];
    const minor: number[] = [];

    for (let e = minExp; e <= maxExp; e += expStep) {
        const v = Math.pow(10, e);
        if (v >= min && v <= max) major.push(v);
    }

    const pxPerDecade = pixelSpan / Math.max(1, decades);
    if (expStep === 1 && pxPerDecade >= 60) {
        for (let e = minExp; e <= maxExp; e++) {
            const base = Math.pow(10, e);
            for (let m = 2; m < 10; m++) {
                const v = m * base;
                if (v >= min && v <= max) minor.push(v);
            }
        }
    }

    return { mode: 'log', major, minor, step: 0, expStep };
}

function generateSymlogTicks(
    min: number,
    max: number,
    linearThresh: number,
    pixelSpan: number,
    targetPx: number,
    minCount: number,
    maxCount: number,
    includeZero: boolean
): TickResult {
    const tMin = transformValue(min, 'symlog', linearThresh);
    const tMax = transformValue(max, 'symlog', linearThresh);
    const tRange = tMax - tMin;

    if (!isFinite(tRange) || Math.abs(tRange) <= 0) {
        return { mode: 'symlog', major: [min], minor: [], step: 0 };
    }

    const desired = clamp(Math.floor(pixelSpan / targetPx), minCount, maxCount);
    const rawStep = Math.abs(tRange) / Math.max(1, desired);
    const tStep = niceStep(rawStep);

    const major: number[] = [];
    const minor: number[] = [];
    const start = Math.ceil(tMin / tStep) * tStep;
    const eps = tStep * 1e-6;

    for (let t = start; t <= tMax + eps; t += tStep) {
        const v = inverseTransformValue(t, 'symlog', linearThresh);
        major.push(cleanZero(v, tStep));
    }

    const pxPerMajor = pixelSpan / Math.max(1, major.length);
    if (pxPerMajor >= 60) {
        const minorDiv = minorDivisions(tStep);
        const minorStep = tStep / minorDiv;
        if (minorStep > 0) {
            const mStart = Math.ceil(tMin / minorStep) * minorStep;
            const mEps = minorStep * 1e-6;
            for (let t = mStart; t <= tMax + mEps; t += minorStep) {
                const v = inverseTransformValue(t, 'symlog', linearThresh);
                if (!isNearMajor(v, major, minorStep * 0.25)) {
                    minor.push(cleanZero(v, minorStep));
                }
            }
        }
    }

    if (includeZero && min < 0 && max > 0 && !isNearMajor(0, major, tStep * 0.25)) {
        major.push(0);
        major.sort((a, b) => a - b);
    }

    return { mode: 'symlog', major, minor, step: tStep };
}

function niceStep(rawStep: number): number {
    if (!isFinite(rawStep) || rawStep <= 0) return 1;
    const exponent = Math.floor(Math.log10(rawStep));
    const fraction = rawStep / Math.pow(10, exponent);
    let niceFraction = 1;

    if (fraction <= 1.5) niceFraction = 1;
    else if (fraction <= 3) niceFraction = 2;
    else if (fraction <= 7) niceFraction = 5;
    else niceFraction = 10;

    return niceFraction * Math.pow(10, exponent);
}

function minorDivisions(step: number): number {
    if (step <= 0 || !isFinite(step)) return 5;
    const exponent = Math.floor(Math.log10(step));
    const fraction = step / Math.pow(10, exponent);
    if (fraction <= 1) return 5;
    if (fraction <= 2) return 4;
    if (fraction <= 5) return 5;
    return 5;
}

function decimalsFromStep(step: number): number {
    if (!isFinite(step) || step <= 0) return 2;
    const exp = Math.floor(Math.log10(step));
    return clamp(-exp, 0, 8);
}

function cleanZero(value: number, step: number): number {
    if (Math.abs(value) < 1e-12) return 0;
    if (step > 0 && Math.abs(value) < step * 1e-8) return 0;
    return value;
}

function isNearMajor(value: number, majors: number[], tol: number): boolean {
    for (const m of majors) {
        if (Math.abs(m - value) <= tol) return true;
    }
    return false;
}

function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
}

function siPrefix(exp: number): string {
    switch (exp) {
        case -24: return 'y';
        case -21: return 'z';
        case -18: return 'a';
        case -15: return 'f';
        case -12: return 'p';
        case -9: return 'n';
        case -6: return 'u';
        case -3: return 'm';
        case 0: return '';
        case 3: return 'k';
        case 6: return 'M';
        case 9: return 'G';
        case 12: return 'T';
        case 15: return 'P';
        case 18: return 'E';
        case 21: return 'Z';
        case 24: return 'Y';
        default: return '';
    }
}
