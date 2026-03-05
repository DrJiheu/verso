/**
 * GPUAxisLabels - GPU-rendered axis labels using TextAtlas/TextCompiler
 * 
 * Generates TextEntry[] for:
 * - X-axis tick labels (bottom)
 * - Y-axis tick labels (left, rotated optional)
 * - Secondary X/Y axis labels (top/right)
 * - Axis titles
 */

import type { Axis } from '../scene/axis';
import { Color } from '../core/color';
import { snapDevicePixel } from '../core/config';
import { resolveTypography, type LabelTheme } from '../core/theme';
import type { TextEntry, TextMetrics, TextStyle, TextRenderer } from '../text/types';
import { formatTick, generateTicks, resolveTickDensityPolicy, transformValue } from '../scene/ticks';
import { resolveAxis3DAnchorFrame } from '../plots/axis3d_box';

// === Types ===

export interface GPUAxisLabelsOptions {
    showXLabels?: boolean;
    showYLabels?: boolean;
    showXTitle?: boolean;
    showYTitle?: boolean;
    showTitle?: boolean;
    title?: string;
    xTitle?: string;
    yTitle?: string;
    labelStyle?: Partial<TextStyle>;
    titleStyle?: Partial<TextStyle>;
}

// === GPUAxisLabels ===

export class GPUAxisLabels {
    private axis: Axis;
    private options: GPUAxisLabelsOptions;
    private cachedKey: string | null = null;
    private cachedEntries: TextEntry[] = [];
    private measureCache = new Map<string, TextMetrics>();
    private maxMeasureCacheEntries = 2048;
    constructor(axis: Axis, options: GPUAxisLabelsOptions = {}) {
        this.axis = axis;
        this.options = {
            showXLabels: true,
            showYLabels: true,
            showXTitle: false,
            showYTitle: false,
            ...options
        };
    }

    /**
     * Generate all text entries for axis labels
     */
    getTextEntries(canvasWidth: number, canvasHeight: number, dpr: number = 1): TextEntry[] {
        // Ensure we can measure
        const renderer = this.axis.figure?.textRenderer;
        const measureCache = renderer ? this.measureCache : null;

        // Get plot area
        const margin = this.axis.margins;
        const vp = this.axis.viewport;

        const containerX = canvasWidth * vp.x;
        const containerY = canvasHeight * vp.y;
        const containerW = canvasWidth * vp.w;
        const containerH = canvasHeight * vp.h;

        const ml = margin.left * dpr;
        const mr = margin.right * dpr;
        const mt = margin.top * dpr;
        const mb = margin.bottom * dpr;

        const plotLeft = containerX + ml;
        const plotRight = containerX + containerW - mr;
        const plotTop = containerY + mt;
        const plotBottom = containerY + containerH - mb;
        const plotWidth = plotRight - plotLeft;
        const plotHeight = plotBottom - plotTop;

        const theme = this.axis.theme;
        const labelTheme = theme.labels;
        const xLabelTheme = theme.xLabels || labelTheme;
        const yLabelTheme = theme.yLabels || labelTheme;

        const plotTitle = this.options.title ?? this.axis.model.title;
        const xTitle = this.options.xTitle ?? this.axis.model.xTitle;
        const yTitle = this.options.yTitle ?? this.axis.model.yTitle;
        const showTitle = this.options.showTitle ?? (plotTitle.length > 0);
        const showXTitle = this.options.showXTitle ?? (xTitle.length > 0);
        const showYTitle = this.options.showYTitle ?? (yTitle.length > 0);

        const cacheKey = this.buildCacheKey({
            canvasWidth,
            canvasHeight,
            dpr,
            plotLeft,
            plotRight,
            plotTop,
            plotBottom,
            plotWidth,
            plotHeight,
            labelTheme,
            xLabelTheme,
            yLabelTheme,
            showTitle,
            showXTitle,
            showYTitle,
            plotTitle,
            xTitle,
            yTitle
        });
        if (cacheKey === this.cachedKey) {
            return this.cachedEntries;
        }

        const entries: TextEntry[] = [];

        const titleTypography = resolveTypography(theme, labelTheme);
        const titleStyle: TextStyle = {
            fontFamily: titleTypography.fontFamily || 'sans-serif',
            fontSize: 14 * dpr,
            fontWeight: 'bold',
            color: [0, 0, 0, 1],
            haloWidthPx: 1.5 * dpr,
            ...this.options.titleStyle,
            ...(this.options.titleStyle?.faceId ? { faceId: this.options.titleStyle.faceId } : {}),
            ...(this.options.titleStyle?.fontSize ? { fontSize: this.options.titleStyle.fontSize * dpr } : {})
        };
        if (!this.options.titleStyle?.haloColor) {
            titleStyle.haloColor = this.defaultHaloColor(titleStyle.color ?? [0, 0, 0, 1]);
        }

        if (this.axis.is3D && this.axis.camera3D) {
            entries.push(...this.generate3DAxisLabels(
                plotLeft,
                plotTop,
                plotWidth,
                plotHeight,
                xLabelTheme,
                yLabelTheme,
                dpr
            ));
        } else {
            // === X Axis Labels (Bottom) ===
            if (this.options.showXLabels && xLabelTheme.visible) {
                entries.push(...this.generateXTickLabels(
                    plotLeft, plotRight, plotBottom,
                    plotWidth, xLabelTheme, 'bottom', dpr, renderer, measureCache
                ));
            }

            // === Y Axis Labels (Left) ===
            if (this.options.showYLabels && yLabelTheme.visible) {
                entries.push(...this.generateYTickLabels(
                    plotLeft, plotTop, plotBottom,
                    plotHeight, yLabelTheme, 'left', dpr, renderer, measureCache
                ));
            }

            // === Secondary X Axis (Top) ===
            if (this.axis.secondaryX?.enabled && xLabelTheme.visible) {
                entries.push(...this.generateSecondaryXLabels(
                    plotLeft, plotRight, plotTop,
                    plotWidth, xLabelTheme, dpr, renderer, measureCache
                ));
            }

            // === Secondary Y Axis (Right) ===
            if (this.axis.secondaryY?.enabled && yLabelTheme.visible) {
                entries.push(...this.generateSecondaryYLabels(
                    plotRight, plotTop, plotBottom,
                    plotHeight, yLabelTheme, dpr, renderer, measureCache
                ));
            }
        }

        // === Plot Title (Top Center) ===
        if (showTitle && plotTitle) {
            const titleOffset = Math.max(14 * dpr, mt * 0.5);
            entries.push({
                id: 'axis-title',
                text: plotTitle,
                x: snapDevicePixel(plotLeft + plotWidth / 2),
                y: snapDevicePixel(plotTop - titleOffset),
                style: { ...titleStyle, halign: 'center', valign: 'bottom', align: 'center', baseline: 'bottom' },
                scale: 1,
                pickable: false
            });
        }

        // === X Axis Title ===
        if (showXTitle && xTitle) {
            const xTitleOffset = Math.max(18 * dpr, mb * 0.6);
            entries.push({
                id: 'x-axis-title',
                text: xTitle,
                x: snapDevicePixel(plotLeft + plotWidth / 2),
                y: snapDevicePixel(plotBottom + xTitleOffset),
                style: { ...titleStyle, halign: 'center', valign: 'top', align: 'center', baseline: 'top' },
                scale: 1, // Render 1:1
                pickable: false
            });
        }

        // === Y Axis Title (Rotated) ===
        if (showYTitle && yTitle) {
            const yTitleOffset = Math.max(18 * dpr, ml * 0.6);
            entries.push({
                id: 'y-axis-title',
                text: yTitle,
                x: snapDevicePixel(plotLeft - yTitleOffset),
                y: snapDevicePixel(plotTop + plotHeight / 2),
                rotation: -Math.PI / 2,  // Rotate -90 degrees
                style: { ...titleStyle, halign: 'center', valign: 'bottom', align: 'center', baseline: 'bottom' },
                scale: 1, // Render 1:1
                pickable: false
            });
        }

        this.cachedKey = cacheKey;
        this.cachedEntries = entries;
        return entries;
    }

    private generateXTickLabels(
        plotLeft: number,
        plotRight: number,
        plotBottom: number,
        plotWidth: number,
        labelTheme: LabelTheme,
        _position: 'bottom' | 'top',
        dpr: number,
        renderer?: TextRenderer,
        measureCache?: Map<string, TextMetrics> | null
    ): TextEntry[] {
        const entries: TextEntry[] = [];
        const xmin = this.axis.limits.xmin.get();
        const xmax = this.axis.limits.xmax.get();
        const style = this.buildLabelStyle(labelTheme, dpr);
        const typography = resolveTypography(this.axis.theme, labelTheme);
        const padding = (labelTheme.padding ?? 6) * dpr;
        const tickPolicy = resolveTickDensityPolicy(this.axis.xScale, plotWidth / Math.max(1, dpr));
        const targetPx = tickPolicy.targetPx * dpr;

        const categories = this.axis.model.xCategories;
        const ticks = categories && categories.length > 0
            ? this.buildCategoryTicks(categories, xmin, xmax, plotWidth, targetPx)
            : generateTicks(xmin, xmax, {
                scale: this.axis.xScale,
                linearThresh: this.axis.xLinearThresh,
                pixelSpan: plotWidth,
                targetPx,
                minCount: tickPolicy.minCount,
                maxCount: tickPolicy.maxCount,
                includeZero: true
            });

        const tMin = transformValue(xmin, this.axis.xScale, this.axis.xLinearThresh);
        const tMax = transformValue(xmax, this.axis.xScale, this.axis.xLinearThresh);
        const tSpan = tMax - tMin;

        const minGap = 4 * dpr;
        let lastRight = -Infinity;

        for (const val of ticks.major) {
            const tVal = transformValue(val, this.axis.xScale, this.axis.xLinearThresh);
            if (!isFinite(tVal) || !isFinite(tSpan) || tSpan === 0) continue;
            const px = plotLeft + ((tVal - tMin) / tSpan) * plotWidth;
            const pxSnap = snapDevicePixel(px);
            if (px < plotLeft || px > plotRight) continue;

            const text = categories
                ? (categories[Math.round(val)] ?? '')
                : formatTick(val, ticks.step, this.axis.xScale, labelTheme.precision, labelTheme.format ?? 'auto', typography.numeralLocale);
            if (!text) continue;

            const measure = this.measureTextCached(renderer, text, style, measureCache);
            const width = measure ? measure.width : (text.length * (style.fontSize || 10) * 0.6);
            const left = pxSnap - width / 2;
            const right = pxSnap + width / 2;
            if (left <= lastRight + minGap) continue;
            lastRight = right;

            entries.push({
                id: `x-label-${text}-${val}`,
                text,
                x: pxSnap,
                y: snapDevicePixel(plotBottom + padding),
                style: {
                    ...style,
                    halign: 'center',
                    valign: 'top',
                    align: 'center',
                    baseline: 'top'
                },
                scale: 1,
                pickable: false
            });
        }
        return entries;
    }

    private generateYTickLabels(
        plotLeft: number,
        plotTop: number,
        plotBottom: number,
        plotHeight: number,
        labelTheme: LabelTheme,
        _position: 'left' | 'right',
        dpr: number,
        renderer?: TextRenderer,
        measureCache?: Map<string, TextMetrics> | null
    ): TextEntry[] {
        const entries: TextEntry[] = [];
        const ymin = this.axis.limits.ymin.get();
        const ymax = this.axis.limits.ymax.get();
        const style = this.buildLabelStyle(labelTheme, dpr);
        const typography = resolveTypography(this.axis.theme, labelTheme);
        const padding = (labelTheme.padding ?? 6) * dpr;
        const tickPolicy = resolveTickDensityPolicy(this.axis.yScale, plotHeight / Math.max(1, dpr));
        const targetPx = tickPolicy.targetPx * dpr;

        const categories = this.axis.model.yCategories;
        const ticks = categories && categories.length > 0
            ? this.buildCategoryTicks(categories, ymin, ymax, plotHeight, targetPx)
            : generateTicks(ymin, ymax, {
                scale: this.axis.yScale,
                linearThresh: this.axis.yLinearThresh,
                pixelSpan: plotHeight,
                targetPx,
                minCount: tickPolicy.minCount,
                maxCount: tickPolicy.maxCount,
                includeZero: true
            });

        const tMin = transformValue(ymin, this.axis.yScale, this.axis.yLinearThresh);
        const tMax = transformValue(ymax, this.axis.yScale, this.axis.yLinearThresh);
        const tSpan = tMax - tMin;

        const minGap = 2 * dpr;
        let lastTop = Infinity;

        for (const val of ticks.major) {
            const tVal = transformValue(val, this.axis.yScale, this.axis.yLinearThresh);
            if (!isFinite(tVal) || !isFinite(tSpan) || tSpan === 0) continue;
            const py = plotBottom - ((tVal - tMin) / tSpan) * plotHeight;
            const pySnap = snapDevicePixel(py);
            if (py < plotTop || py > plotBottom) continue;

            const text = categories
                ? (categories[Math.round(val)] ?? '')
                : formatTick(val, ticks.step, this.axis.yScale, labelTheme.precision, labelTheme.format ?? 'auto', typography.numeralLocale);
            if (!text) continue;

            const measure = this.measureTextCached(renderer, text, style, measureCache);
            const ascent = measure ? measure.actualBoundingBoxAscent : (style.fontSize || 10) * 0.8;
            const descent = measure ? measure.actualBoundingBoxDescent : (style.fontSize || 10) * 0.2;
            const top = pySnap - ascent;
            const bottom = pySnap + descent;
            if (bottom >= lastTop - minGap) continue;
            lastTop = top;

            entries.push({
                id: `y-label-${text}-${val}`,
                text,
                x: snapDevicePixel(plotLeft - padding),
                y: pySnap,
                style: { ...style, halign: 'right', valign: 'middle', align: 'right', baseline: 'middle' },
                scale: 1,
                pickable: false
            });
        }
        return entries;
    }

    private generateSecondaryXLabels(
        plotLeft: number,
        plotRight: number,
        plotTop: number,
        plotWidth: number,
        labelTheme: LabelTheme,
        dpr: number,
        renderer?: TextRenderer,
        measureCache?: Map<string, TextMetrics> | null
    ): TextEntry[] {
        const entries: TextEntry[] = [];
        const secLimits = this.axis.model.getSecondaryLimits();
        const xmin = secLimits.xmin;
        const xmax = secLimits.xmax;
        const style = this.buildLabelStyle(labelTheme, dpr);
        const typography = resolveTypography(this.axis.theme, labelTheme);
        const padding = (labelTheme.padding ?? 6) * dpr;
        const tickPolicy = resolveTickDensityPolicy(this.axis.secondaryX.scale, plotWidth / Math.max(1, dpr));
        const targetPx = tickPolicy.targetPx * dpr;

        const ticks = generateTicks(xmin, xmax, {
            scale: this.axis.secondaryX.scale,
            linearThresh: this.axis.secondaryX.linearThresh,
            pixelSpan: plotWidth,
            targetPx,
            minCount: tickPolicy.minCount,
            maxCount: tickPolicy.maxCount,
            includeZero: true
        });

        const tMin = transformValue(xmin, this.axis.secondaryX.scale, this.axis.secondaryX.linearThresh);
        const tMax = transformValue(xmax, this.axis.secondaryX.scale, this.axis.secondaryX.linearThresh);
        const tSpan = tMax - tMin;

        const minGap = 4 * dpr;
        let lastRight = -Infinity;

        for (const val of ticks.major) {
            const tVal = transformValue(val, this.axis.secondaryX.scale, this.axis.secondaryX.linearThresh);
            if (!isFinite(tVal) || !isFinite(tSpan) || tSpan === 0) continue;
            const px = plotLeft + ((tVal - tMin) / tSpan) * plotWidth;
            const pxSnap = snapDevicePixel(px);
            if (px < plotLeft || px > plotRight) continue;

            const text = formatTick(val, ticks.step, this.axis.secondaryX.scale, labelTheme.precision, labelTheme.format ?? 'auto', typography.numeralLocale);
            if (!text) continue;

            const measure = this.measureTextCached(renderer, text, style, measureCache);
            const width = measure ? measure.width : (text.length * (style.fontSize || 10) * 0.6);
            const left = pxSnap - width / 2;
            const right = pxSnap + width / 2;
            if (left <= lastRight + minGap) continue;
            lastRight = right;

            entries.push({
                id: `x2-label-${text}-${val}`,
                text,
                x: pxSnap,
                y: snapDevicePixel(plotTop - padding),
                style: { ...style, halign: 'center', valign: 'bottom', align: 'center', baseline: 'bottom' },
                scale: 1,
                pickable: false
            });
        }

        return entries;
    }

    private projectWorldToScreen(
        plotLeft: number,
        plotTop: number,
        plotWidth: number,
        plotHeight: number,
        p: [number, number, number]
    ): { x: number; y: number; visible: boolean } | null {
        const cam = this.axis.camera3D;
        if (!cam) return null;
        const aspect = Math.max(1e-6, plotWidth / Math.max(1, plotHeight));
        const m = cam.getViewProjectionMatrix(aspect);
        const cx = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
        const cy = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
        const cw = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
        if (!Number.isFinite(cw) || Math.abs(cw) <= 1e-12) return null;
        const invW = 1 / cw;
        const ndcX = cx * invW;
        const ndcY = cy * invW;
        if (!Number.isFinite(ndcX) || !Number.isFinite(ndcY)) return null;
        const sx = plotLeft + (ndcX * 0.5 + 0.5) * plotWidth;
        const sy = plotTop + (1 - (ndcY * 0.5 + 0.5)) * plotHeight;
        return {
            x: snapDevicePixel(sx),
            y: snapDevicePixel(sy),
            visible: ndcX >= -1.08 && ndcX <= 1.08 && ndcY >= -1.08 && ndcY <= 1.08
        };
    }

    private generate3DAxisLabels(
        plotLeft: number,
        plotTop: number,
        plotWidth: number,
        plotHeight: number,
        xLabelTheme: LabelTheme,
        yLabelTheme: LabelTheme,
        dpr: number
    ): TextEntry[] {
        const entries: TextEntry[] = [];
        const cam = this.axis.camera3D;
        if (!cam) return entries;
        const bounds = this.axis.get3DBounds();
        if (!bounds) return entries;
        const boxOpts = this.axis.get3DAxisBoxOptions();
        if (!boxOpts.visible || !boxOpts.showLabels) return entries;

        const frame = resolveAxis3DAnchorFrame(bounds, cam.getPosition());
        const center: [number, number, number] = [
            (bounds.xmin + bounds.xmax) * 0.5,
            (bounds.ymin + bounds.ymax) * 0.5,
            (bounds.zmin + bounds.zmax) * 0.5
        ];
        const diag = Math.hypot(bounds.xmax - bounds.xmin, bounds.ymax - bounds.ymin, bounds.zmax - bounds.zmin);
        const labelLift = Math.max(1e-5, diag * Math.max(0.01, boxOpts.tickLengthScale * 1.4));

        const xStyle = this.buildLabelStyle(xLabelTheme, dpr * Math.max(0.5, boxOpts.labelScale));
        const yStyle = this.buildLabelStyle(yLabelTheme, dpr * Math.max(0.5, boxOpts.labelScale));
        const zStyle = this.buildLabelStyle(yLabelTheme, dpr * Math.max(0.5, boxOpts.labelScale));
        const axisTitleStyle: TextStyle = {
            ...xStyle,
            fontWeight: 'bold',
            fontSize: (xStyle.fontSize ?? 11 * dpr) * 1.08
        };

        const xTypography = resolveTypography(this.axis.theme, xLabelTheme);
        const yTypography = resolveTypography(this.axis.theme, yLabelTheme);
        const xTicks = generateTicks(bounds.xmin, bounds.xmax, {
            scale: this.axis.xScale,
            linearThresh: this.axis.xLinearThresh,
            pixelSpan: 260,
            targetPx: 70,
            minCount: 4,
            maxCount: 10,
            includeZero: true
        });
        const yTicks = generateTicks(bounds.ymin, bounds.ymax, {
            scale: this.axis.yScale,
            linearThresh: this.axis.yLinearThresh,
            pixelSpan: 260,
            targetPx: 70,
            minCount: 4,
            maxCount: 10,
            includeZero: true
        });
        const zTicks = generateTicks(bounds.zmin, bounds.zmax, {
            scale: 'linear',
            linearThresh: 1,
            pixelSpan: 260,
            targetPx: 70,
            minCount: 4,
            maxCount: 10,
            includeZero: true
        });

        const pushAxisTicks = (
            axisName: 'x' | 'y' | 'z',
            values: number[],
            min: number,
            max: number,
            step: number,
            style: TextStyle,
            scale: 'linear' | 'log' | 'symlog',
            locale?: string
        ) => {
            const minGap = Math.max(16 * dpr, (style.fontSize ?? 10) * 1.2);
            let lastX = -Infinity;
            let lastY = -Infinity;
            for (const value of values) {
                const atEdge = Math.abs(value - min) <= 1e-7 || Math.abs(value - max) <= 1e-7;
                if (atEdge) continue;
                const p = axisName === 'x'
                    ? [value, frame.origin[1], frame.origin[2]] as [number, number, number]
                    : axisName === 'y'
                        ? [frame.origin[0], value, frame.origin[2]] as [number, number, number]
                        : [frame.origin[0], frame.origin[1], value] as [number, number, number];
                const outward = [
                    p[0] - center[0],
                    p[1] - center[1],
                    p[2] - center[2]
                ] as [number, number, number];
                const len = Math.hypot(outward[0], outward[1], outward[2]) || 1;
                const q: [number, number, number] = [
                    p[0] + (outward[0] / len) * labelLift,
                    p[1] + (outward[1] / len) * labelLift,
                    p[2] + (outward[2] / len) * labelLift
                ];
                const proj = this.projectWorldToScreen(plotLeft, plotTop, plotWidth, plotHeight, q);
                if (!proj || !proj.visible) continue;
                if (Math.hypot(proj.x - lastX, proj.y - lastY) < minGap) continue;
                lastX = proj.x;
                lastY = proj.y;
                entries.push({
                    id: `axis3d-${axisName}-tick-${value}`,
                    text: formatTick(value, step, scale, 4, 'auto', locale),
                    x: proj.x,
                    y: proj.y,
                    style: { ...style, halign: 'center', valign: 'middle', align: 'center', baseline: 'middle' },
                    scale: 1,
                    pickable: false
                });
            }
        };

        if (boxOpts.xAxis) {
            pushAxisTicks('x', xTicks.major, bounds.xmin, bounds.xmax, xTicks.step, xStyle, this.axis.xScale, xTypography.numeralLocale);
        }
        if (boxOpts.yAxis) {
            pushAxisTicks('y', yTicks.major, bounds.ymin, bounds.ymax, yTicks.step, yStyle, this.axis.yScale, yTypography.numeralLocale);
        }
        if (boxOpts.zAxis) {
            pushAxisTicks('z', zTicks.major, bounds.zmin, bounds.zmax, zTicks.step, zStyle, 'linear', yTypography.numeralLocale);
        }

        const axisTitle = (name: 'x' | 'y' | 'z'): string => {
            if (name === 'x') return this.axis.model.xTitle || 'X';
            if (name === 'y') return this.axis.model.yTitle || 'Y';
            return boxOpts.zTitle || 'Z';
        };
        const axisEndPoint = (name: 'x' | 'y' | 'z'): [number, number, number] => {
            if (name === 'x') return frame.xEdge.end;
            if (name === 'y') return frame.yEdge.end;
            return frame.zEdge.end;
        };
        for (const axisName of ['x', 'y', 'z'] as const) {
            if ((axisName === 'x' && !boxOpts.xAxis) || (axisName === 'y' && !boxOpts.yAxis) || (axisName === 'z' && !boxOpts.zAxis)) {
                continue;
            }
            const end = axisEndPoint(axisName);
            const outward = [
                end[0] - center[0],
                end[1] - center[1],
                end[2] - center[2]
            ] as [number, number, number];
            const len = Math.hypot(outward[0], outward[1], outward[2]) || 1;
            const q: [number, number, number] = [
                end[0] + (outward[0] / len) * labelLift * 1.3,
                end[1] + (outward[1] / len) * labelLift * 1.3,
                end[2] + (outward[2] / len) * labelLift * 1.3
            ];
            const proj = this.projectWorldToScreen(plotLeft, plotTop, plotWidth, plotHeight, q);
            if (!proj || !proj.visible) continue;
            entries.push({
                id: `axis3d-${axisName}-title`,
                text: axisTitle(axisName),
                x: proj.x,
                y: proj.y,
                style: { ...axisTitleStyle, halign: 'center', valign: 'middle', align: 'center', baseline: 'middle' },
                scale: 1,
                pickable: false
            });
        }

        return entries;
    }

    private buildCacheKey(params: {
        canvasWidth: number;
        canvasHeight: number;
        dpr: number;
        plotLeft: number;
        plotRight: number;
        plotTop: number;
        plotBottom: number;
        plotWidth: number;
        plotHeight: number;
        labelTheme: LabelTheme;
        xLabelTheme: LabelTheme;
        yLabelTheme: LabelTheme;
        showTitle: boolean;
        showXTitle: boolean;
        showYTitle: boolean;
        plotTitle: string;
        xTitle: string;
        yTitle: string;
    }): string {
        const axis = this.axis;
        const secLimits = axis.model.getSecondaryLimits();
        const styleVersion = axis.model.styleVersion.get();
        const cam3d = axis.camera3D;
        const bounds3d = axis.get3DBounds();
        const axis3dOptions = axis.get3DAxisBoxOptions();
        const axis3dKey = axis.is3D && cam3d
            ? [
                cam3d.version.get(),
                cam3d.projection,
                cam3d.target[0],
                cam3d.target[1],
                cam3d.target[2],
                cam3d.yaw,
                cam3d.pitch,
                cam3d.distance,
                cam3d.fovDeg,
                cam3d.orthoSize,
                bounds3d?.xmin ?? '',
                bounds3d?.xmax ?? '',
                bounds3d?.ymin ?? '',
                bounds3d?.ymax ?? '',
                bounds3d?.zmin ?? '',
                bounds3d?.zmax ?? '',
                axis3dOptions.visible ? 1 : 0,
                axis3dOptions.showSpines ? 1 : 0,
                axis3dOptions.showTicks ? 1 : 0,
                axis3dOptions.showLabels ? 1 : 0,
                axis3dOptions.xAxis ? 1 : 0,
                axis3dOptions.yAxis ? 1 : 0,
                axis3dOptions.zAxis ? 1 : 0,
                axis3dOptions.labelScale,
                axis3dOptions.tickLengthScale,
                axis3dOptions.zTitle
            ].join(',')
            : '2d';

        const labelKey = (t: LabelTheme | undefined) => {
            if (!t) return 'none';
            const typography = resolveTypography(this.axis.theme, t);
            return [
                t.visible ? 1 : 0,
                typography.fontFamily ?? '',
                t.fontSize ?? '',
                t.padding ?? '',
                t.color ?? '',
                t.precision ?? '',
                t.format ?? '',
                typography.numeralLocale ?? ''
            ].join(',');
        };

        const optionsKey = JSON.stringify({
            showXLabels: this.options.showXLabels,
            showYLabels: this.options.showYLabels,
            showXTitle: this.options.showXTitle,
            showYTitle: this.options.showYTitle,
            showTitle: this.options.showTitle,
            title: this.options.title,
            xTitle: this.options.xTitle,
            yTitle: this.options.yTitle,
            labelStyle: this.options.labelStyle,
            titleStyle: this.options.titleStyle
        });

        return [
            params.canvasWidth,
            params.canvasHeight,
            params.dpr,
            params.plotLeft,
            params.plotRight,
            params.plotTop,
            params.plotBottom,
            params.plotWidth,
            params.plotHeight,
            axis.viewport.x,
            axis.viewport.y,
            axis.viewport.w,
            axis.viewport.h,
            axis.margins.left,
            axis.margins.right,
            axis.margins.top,
            axis.margins.bottom,
            axis.limits.xmin.get(),
            axis.limits.xmax.get(),
            axis.limits.ymin.get(),
            axis.limits.ymax.get(),
            axis.xScale,
            axis.yScale,
            axis.xLinearThresh,
            axis.yLinearThresh,
            axis.secondaryX?.enabled ? 1 : 0,
            axis.secondaryY?.enabled ? 1 : 0,
            axis.secondaryX?.scale ?? '',
            axis.secondaryY?.scale ?? '',
            axis.secondaryX?.linearThresh ?? '',
            axis.secondaryY?.linearThresh ?? '',
            secLimits.xmin,
            secLimits.xmax,
            secLimits.ymin,
            secLimits.ymax,
            axis.model.xCategories ? axis.model.xCategories.join(',') : '',
            axis.model.yCategories ? axis.model.yCategories.join(',') : '',
            axis3dKey,
            labelKey(params.labelTheme),
            labelKey(params.xLabelTheme),
            labelKey(params.yLabelTheme),
            optionsKey,
            styleVersion,
            params.showTitle ? 1 : 0,
            params.showXTitle ? 1 : 0,
            params.showYTitle ? 1 : 0,
            params.plotTitle,
            params.xTitle,
            params.yTitle
        ].join('|');
    }

    private generateSecondaryYLabels(
        plotRight: number,
        plotTop: number,
        plotBottom: number,
        plotHeight: number,
        labelTheme: LabelTheme,
        dpr: number,
        renderer?: TextRenderer,
        measureCache?: Map<string, TextMetrics> | null
    ): TextEntry[] {
        const entries: TextEntry[] = [];
        const secLimits = this.axis.model.getSecondaryLimits();
        const ymin = secLimits.ymin;
        const ymax = secLimits.ymax;
        const style = this.buildLabelStyle(labelTheme, dpr);
        const typography = resolveTypography(this.axis.theme, labelTheme);
        const padding = (labelTheme.padding ?? 6) * dpr;
        const tickPolicy = resolveTickDensityPolicy(this.axis.secondaryY.scale, plotHeight / Math.max(1, dpr));
        const targetPx = tickPolicy.targetPx * dpr;

        const ticks = generateTicks(ymin, ymax, {
            scale: this.axis.secondaryY.scale,
            linearThresh: this.axis.secondaryY.linearThresh,
            pixelSpan: plotHeight,
            targetPx,
            minCount: tickPolicy.minCount,
            maxCount: tickPolicy.maxCount,
            includeZero: true
        });

        const tMin = transformValue(ymin, this.axis.secondaryY.scale, this.axis.secondaryY.linearThresh);
        const tMax = transformValue(ymax, this.axis.secondaryY.scale, this.axis.secondaryY.linearThresh);
        const tSpan = tMax - tMin;

        const minGap = 2 * dpr;
        let lastTop = Infinity;

        for (const val of ticks.major) {
            const tVal = transformValue(val, this.axis.secondaryY.scale, this.axis.secondaryY.linearThresh);
            if (!isFinite(tVal) || !isFinite(tSpan) || tSpan === 0) continue;
            const py = plotBottom - ((tVal - tMin) / tSpan) * plotHeight;
            const pySnap = snapDevicePixel(py);
            if (py < plotTop || py > plotBottom) continue;

            const text = formatTick(val, ticks.step, this.axis.secondaryY.scale, labelTheme.precision, labelTheme.format ?? 'auto', typography.numeralLocale);
            if (!text) continue;

            const measure = this.measureTextCached(renderer, text, style, measureCache);
            const ascent = measure ? measure.actualBoundingBoxAscent : (style.fontSize || 10) * 0.8;
            const descent = measure ? measure.actualBoundingBoxDescent : (style.fontSize || 10) * 0.2;
            const top = pySnap - ascent;
            const bottom = pySnap + descent;
            if (bottom >= lastTop - minGap) continue;
            lastTop = top;

            entries.push({
                id: `y2-label-${text}-${val}`,
                text,
                x: snapDevicePixel(plotRight + padding),
                y: pySnap,
                style: { ...style, halign: 'left', valign: 'middle', align: 'left', baseline: 'middle' },
                scale: 1,
                pickable: false
            });
        }

        return entries;
    }

    // === Helpers ===

    private buildLabelStyle(labelTheme: LabelTheme, dpr: number): TextStyle {
        const typography = resolveTypography(this.axis.theme, labelTheme);
        const color = Color.parse(labelTheme.color || '#333').toArray();
        const style: TextStyle = {
            fontFamily: typography.fontFamily || 'sans-serif',
            fontSize: (labelTheme.fontSize || 11) * dpr,
            color,
            haloWidthPx: 1.0 * dpr,
            ...this.options.labelStyle,
            ...(this.options.labelStyle?.faceId ? { faceId: this.options.labelStyle.faceId } : {}),
            ...(this.options.labelStyle?.fontSize ? { fontSize: this.options.labelStyle.fontSize * dpr } : {})
        };
        if (!this.options.labelStyle?.haloColor) {
            style.haloColor = this.defaultHaloColor(style.color ?? color);
        }

        return style;
    }

    private defaultHaloColor(fillColor: number[]): [number, number, number, number] {
        const r = fillColor[0] ?? 0;
        const g = fillColor[1] ?? 0;
        const b = fillColor[2] ?? 0;
        const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (luminance < 0.5) {
            return [1, 1, 1, 0.92];
        }
        return [0, 0, 0, 0.7];
    }

    private measureTextCached(
        renderer: TextRenderer | undefined,
        text: string,
        style: TextStyle,
        cache?: Map<string, TextMetrics> | null
    ): TextMetrics | null {
        if (!renderer) return null;
        if (!cache) return renderer.measureText(text, style);

        const key = [
            text,
            style.faceId ?? '',
            style.fontFamily ?? '',
            style.fontStyle ?? '',
            style.fontWeight ?? '',
            style.fontSize ?? ''
        ].join('|');

        const hit = cache.get(key);
        if (hit) return hit;

        const measured = renderer.measureText(text, style);
        if (cache.size >= this.maxMeasureCacheEntries) {
            cache.clear();
        }
        cache.set(key, measured);
        return measured;
    }

    private buildCategoryTicks(categories: string[], min: number, max: number, pixelSpan: number, targetPx: number) {
        const positions = categories.map((_, i) => i);
        const visible = positions.filter(v => v >= min - 1e-6 && v <= max + 1e-6);
        const maxLabels = Math.max(1, Math.floor(pixelSpan / Math.max(1, targetPx)));
        const stride = Math.max(1, Math.ceil(visible.length / maxLabels));
        const major = visible.filter((_, i) => i % stride === 0);
        return { mode: 'linear' as const, major, minor: [], step: stride };
    }
}
