
export type AAMode = 'none' | 'msaa' | 'fxaa' | 'smaa' | 'combined';
export type LodMode = 'off' | 'auto' | 'force';
export type LodStrategyId = 'minmax' | 'stride';
export type ScatterSampling = 'stride';
export type LogLevel = 'silent' | 'error' | 'warn' | 'info' | 'debug';

export interface PerformanceConfig {
    lodMode: LodMode;
    lodStrategy: LodStrategyId;
    lodResolution: number; // pixels per bucket/point
    lodMinPoints: number; // threshold for auto mode
    scatterMaxPoints: number; // 0 = disabled
    scatterSampling: ScatterSampling;
}

export interface DebugConfig {
    validation: boolean;
    labels: boolean;
    logLevel: LogLevel;
}

export interface RenderConfig {
    pixelSnap: boolean;
    adaptiveDpr: boolean;
    minDevicePixelRatio: number;
    maxDevicePixelRatio: number;
}

export const Config = {
    msaaCount: 4,
    aaMode: 'combined' as AAMode
};

export const Performance: PerformanceConfig = {
    lodMode: 'auto',
    lodStrategy: 'minmax',
    lodResolution: 2.0,
    lodMinPoints: 5000,
    scatterMaxPoints: 200000,
    scatterSampling: 'stride'
};

export const Debug: DebugConfig = {
    validation: false,
    labels: true,
    logLevel: 'warn'
};

export const Render: RenderConfig = {
    pixelSnap: true,
    adaptiveDpr: false,
    minDevicePixelRatio: 1,
    maxDevicePixelRatio: 2
};

export function getMsaaCount() {
    // Only return > 1 if we are in MSAA mode
    // FXAA renders at 1x and applies post-process
    return (Config.aaMode === 'msaa' || Config.aaMode === 'combined') ? Config.msaaCount : 1;
}

export function setAaMode(mode: AAMode) {
    Config.aaMode = mode;
}

export function getAaMode() {
    return Config.aaMode;
}

export function setMsaaCount(n: number) {
    // Legacy support: if n>1 set msaa, else none
    Config.msaaCount = n;
    Config.aaMode = n > 1 ? 'msaa' : 'none';
}

export function getRequestedMsaaCount() {
    return Config.msaaCount;
}

export function getPerformanceConfig(): PerformanceConfig {
    return Performance;
}

export function setPerformanceConfig(partial: Partial<PerformanceConfig>) {
    Object.assign(Performance, partial);
}

export function getDebugConfig(): DebugConfig {
    return Debug;
}

export function setDebugConfig(partial: Partial<DebugConfig>) {
    Object.assign(Debug, partial);
}

export function getRenderConfig(): RenderConfig {
    return Render;
}

export function setRenderConfig(partial: Partial<RenderConfig>) {
    Object.assign(Render, partial);
}

export function resolveDevicePixelRatio(): number {
    if (typeof window === 'undefined') return 1;
    const raw = window.devicePixelRatio || 1;
    if (!Render.adaptiveDpr) return raw;
    const min = Math.max(0.5, Render.minDevicePixelRatio);
    const max = Math.max(min, Render.maxDevicePixelRatio);
    return Math.min(max, Math.max(min, raw));
}

export function snapDevicePixel(value: number): number {
    return Render.pixelSnap ? Math.round(value) : value;
}
