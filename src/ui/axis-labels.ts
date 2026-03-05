import { Axis } from '../scene/axis';
import { resolveTypography } from '../core/theme';
import { formatTick, generateTicks, resolveTickDensityPolicy, transformValue } from '../scene/ticks';

export class AxisLabels {
    private axis: Axis;
    private container: HTMLElement;
    private labelContainer: HTMLDivElement;
    private gridContainer?: HTMLDivElement;
    private bgContainer?: HTMLDivElement;
    private labels: HTMLDivElement[] = [];

    // Margins synced with Axis
    private get margin() { return this.axis.margins; }

    private options: { isInset?: boolean; isOverlay?: boolean } = {};
    private resizeObserver?: ResizeObserver;
    private windowResizeListener?: () => void;
    private limitUnsubs: Array<() => void> = [];
    private destroyed = false;

    constructor(axis: Axis, container: HTMLElement, options?: { isInset?: boolean; isOverlay?: boolean }) {
        this.axis = axis;
        this.container = container;
        this.options = options || {};

        const minimalMode = this.options.isInset || this.options.isOverlay;

        if (!minimalMode) {
            // 1. Background Layer (z=0) - Opaque White
            this.bgContainer = document.createElement('div');
            Object.assign(this.bgContainer.style, {
                position: 'absolute', top: '0', left: '0', width: '100%', height: '100%',
                backgroundColor: '#fff', zIndex: '0', pointerEvents: 'none'
            });
            this.container.appendChild(this.bgContainer);

            // 2. Grid Layer (z=1)
            this.gridContainer = document.createElement('div');
            Object.assign(this.gridContainer.style, {
                position: 'absolute', top: '0', left: '0', width: '100%', height: '100%',
                pointerEvents: 'none', zIndex: '1'
            });
            this.container.appendChild(this.gridContainer);
        }

        // 3. Canvas Layer (z=2)
        if (!minimalMode) {
            const canvas = this.container.querySelector('canvas');
            if (canvas) {
                canvas.style.position = 'absolute';
                canvas.style.top = '0';
                canvas.style.left = '0';
                canvas.style.zIndex = '2';
            }
        }

        // 4. Label Layer (z=3)
        this.labelContainer = document.createElement('div');
        Object.assign(this.labelContainer.style, {
            position: 'absolute', top: '0', left: '0', width: '100%', height: '100%',
            pointerEvents: 'none', overflow: 'visible', // Ensure no clipping
            fontFamily: 'sans-serif', fontSize: '11px', color: '#333',
            zIndex: minimalMode ? '100' : '3', // Force high Z
            // backgroundColor: 'rgba(255, 0, 0, 0.1)' // Debug: see container
        });
        this.container.appendChild(this.labelContainer);

        // Listen to limit changes
        this.limitUnsubs.push(this.axis.limits.xmin.subscribe(() => this.update()));
        this.limitUnsubs.push(this.axis.limits.xmax.subscribe(() => this.update()));
        this.limitUnsubs.push(this.axis.limits.ymin.subscribe(() => this.update()));
        this.limitUnsubs.push(this.axis.limits.ymax.subscribe(() => this.update()));
        this.limitUnsubs.push(this.axis.secondaryLimits.xmin.subscribe(() => this.update()));
        this.limitUnsubs.push(this.axis.secondaryLimits.xmax.subscribe(() => this.update()));
        this.limitUnsubs.push(this.axis.secondaryLimits.ymin.subscribe(() => this.update()));
        this.limitUnsubs.push(this.axis.secondaryLimits.ymax.subscribe(() => this.update()));
        this.limitUnsubs.push(this.axis.styleVersion.subscribe(() => this.update()));

        // Initial update
        this.update();

        // Update on resize
        if (this.options.isInset) {
            this.resizeObserver = new ResizeObserver(() => this.update());
            this.resizeObserver.observe(this.container);
        } else {
            this.windowResizeListener = () => this.update();
            window.addEventListener('resize', this.windowResizeListener);
        }
    }

    update() {
        if (this.destroyed) return;

        // Clear existing labels and grid
        this.labelContainer.innerHTML = '';
        if (this.gridContainer) this.gridContainer.innerHTML = '';
        this.labels = [];

        const rect = this.container.getBoundingClientRect();

        // Apply Axis Viewport
        let containerX, containerY, containerW, containerH;

        if (this.options.isInset) {
            // In inset mode, the container (box) IS the viewport
            containerX = 0;
            containerY = 0;
            containerW = rect.width;
            containerH = rect.height;
        } else {
            const vp = this.axis.viewport;
            containerX = rect.width * vp.x;
            containerY = rect.height * vp.y;
            containerW = rect.width * vp.w;
            containerH = rect.height * vp.h;
        }

        const plotLeft = containerX + this.margin.left;
        const plotRight = containerX + containerW - this.margin.right;
        const plotTop = containerY + this.margin.top;
        const plotBottom = containerY + containerH - this.margin.bottom;
        const plotWidth = plotRight - plotLeft;
        const plotHeight = plotBottom - plotTop;

        const xmin = this.axis.limits.xmin.get();
        const xmax = this.axis.limits.xmax.get();
        const ymin = this.axis.limits.ymin.get();
        const ymax = this.axis.limits.ymax.get();

        const theme = this.axis.theme;
        const majorTick = theme.ticks.major;
        // const minorTick = theme.ticks.minor;

        // Label Themes
        const xLabelTheme = theme.xLabels || theme.labels;
        const yLabelTheme = theme.yLabels || theme.labels;
        const xTypography = resolveTypography(theme, xLabelTheme);
        const yTypography = resolveTypography(theme, yLabelTheme);

        const xCategories = this.axis.model.xCategories;
        const xTickPolicy = resolveTickDensityPolicy(this.axis.xScale, plotWidth);
        const xTicks = xCategories && xCategories.length > 0
            ? this.buildCategoryTicks(xCategories, xmin, xmax, plotWidth, xTickPolicy.targetPx)
            : generateTicks(xmin, xmax, {
                scale: this.axis.xScale,
                linearThresh: this.axis.xLinearThresh,
                pixelSpan: plotWidth,
                targetPx: xTickPolicy.targetPx,
                minCount: xTickPolicy.minCount,
                maxCount: xTickPolicy.maxCount,
                includeZero: true
            });

        const yCategories = this.axis.model.yCategories;
        const yTickPolicy = resolveTickDensityPolicy(this.axis.yScale, plotHeight);
        const yTicks = yCategories && yCategories.length > 0
            ? this.buildCategoryTicks(yCategories, ymin, ymax, plotHeight, yTickPolicy.targetPx)
            : generateTicks(ymin, ymax, {
                scale: this.axis.yScale,
                linearThresh: this.axis.yLinearThresh,
                pixelSpan: plotHeight,
                targetPx: yTickPolicy.targetPx,
                minCount: yTickPolicy.minCount,
                maxCount: yTickPolicy.maxCount,
                includeZero: true
            });

        const tXmin = transformValue(xmin, this.axis.xScale, this.axis.xLinearThresh);
        const tXmax = transformValue(xmax, this.axis.xScale, this.axis.xLinearThresh);
        const tYmin = transformValue(ymin, this.axis.yScale, this.axis.yLinearThresh);
        const tYmax = transformValue(ymax, this.axis.yScale, this.axis.yLinearThresh);
        const xSpan = tXmax - tXmin;
        const ySpan = tYmax - tYmin;

        const mapX = (val: number) => {
            const tVal = transformValue(val, this.axis.xScale, this.axis.xLinearThresh);
            if (!isFinite(tVal) || !isFinite(xSpan) || xSpan === 0) return NaN;
            return plotLeft + ((tVal - tXmin) / xSpan) * plotWidth;
        };
        const mapY = (val: number) => {
            const tVal = transformValue(val, this.axis.yScale, this.axis.yLinearThresh);
            if (!isFinite(tVal) || !isFinite(ySpan) || ySpan === 0) return NaN;
            return plotBottom - ((tVal - tYmin) / ySpan) * plotHeight;
        };

        const maxXLabels = Math.max(1, Math.floor(plotWidth / Math.max(40, xLabelTheme.fontSize * 4)));
        const xStride = Math.max(1, Math.ceil(xTicks.major.length / maxXLabels));
        let xIndex = 0;

        // X axis labels (bottom)
        for (const x of xTicks.major) {
            const px = mapX(x);
            if (!isFinite(px)) {
                xIndex++;
                continue;
            }

            if (xLabelTheme.visible && xIndex % xStride === 0) {
                const label = xCategories
                    ? (xCategories[Math.round(x)] ?? '')
                    : formatTick(x, xTicks.step, this.axis.xScale, xLabelTheme.precision, xLabelTheme.format ?? 'auto', xTypography.numeralLocale);
                this.createLabel(label, px, plotBottom + (xLabelTheme.padding ?? 5), 'center', 'top', xLabelTheme);
            }
            if (majorTick.visible) this.createTickX(px, plotBottom, majorTick);
            xIndex++;
        }

        const maxYLabels = Math.max(1, Math.floor(plotHeight / Math.max(30, yLabelTheme.fontSize * 2.5)));
        const yStride = Math.max(1, Math.ceil(yTicks.major.length / maxYLabels));
        let yIndex = 0;

        // Y axis labels (left)
        for (const y of yTicks.major) {
            const py = mapY(y);
            if (!isFinite(py)) {
                yIndex++;
                continue;
            }
            if (yLabelTheme.visible && yIndex % yStride === 0) {
                const label = yCategories
                    ? (yCategories[Math.round(y)] ?? '')
                    : formatTick(y, yTicks.step, this.axis.yScale, yLabelTheme.precision, yLabelTheme.format ?? 'auto', yTypography.numeralLocale);
                this.createLabel(label, plotLeft - (yLabelTheme.padding ?? 5), py, 'right', 'middle', yLabelTheme);
            }
            if (majorTick.visible) this.createTickY(plotLeft, py, majorTick);
            yIndex++;
        }


        // === Secondary X Axis (Top) ===
        if (this.axis.secondaryX.enabled) {
            const secLimits = this.axis.model.getSecondaryLimits();
            const sxMin = secLimits.xmin;
            const sxMax = secLimits.xmax;

            const secXTicks = generateTicks(sxMin, sxMax, {
                scale: this.axis.secondaryX.scale,
                linearThresh: this.axis.secondaryX.linearThresh,
                pixelSpan: plotWidth,
                targetPx: xTickPolicy.targetPx,
                minCount: xTickPolicy.minCount,
                maxCount: xTickPolicy.maxCount,
                includeZero: true
            });

            const tSecMin = transformValue(sxMin, this.axis.secondaryX.scale, this.axis.secondaryX.linearThresh);
            const tSecMax = transformValue(sxMax, this.axis.secondaryX.scale, this.axis.secondaryX.linearThresh);
            const secSpan = tSecMax - tSecMin;

            const mapSecX = (val: number) => {
                const tVal = transformValue(val, this.axis.secondaryX.scale, this.axis.secondaryX.linearThresh);
                if (!isFinite(tVal) || !isFinite(secSpan) || secSpan === 0) return NaN;
                return plotLeft + ((tVal - tSecMin) / secSpan) * plotWidth;
            };

            const maxLabels = Math.max(1, Math.floor(plotWidth / Math.max(40, xLabelTheme.fontSize * 4)));
            const stride = Math.max(1, Math.ceil(secXTicks.major.length / maxLabels));
            let idx = 0;

            for (const x of secXTicks.major) {
                const px = mapSecX(x);
                if (!isFinite(px)) {
                    idx++;
                    continue;
                }
                if (xLabelTheme.visible && idx % stride === 0) {
                    const label = formatTick(x, secXTicks.step, this.axis.secondaryX.scale, xLabelTheme.precision, xLabelTheme.format ?? 'auto', xTypography.numeralLocale);
                    this.createLabel(label, px, plotTop - (xLabelTheme.padding ?? 5), 'center', 'bottom', xLabelTheme);
                }

                if (majorTick.visible) {
                    const tickLen = majorTick.length;
                    const yBase = plotTop;
                    let yStart = yBase;
                    if (majorTick.direction === 'out') yStart = yBase - tickLen;
                    else if (majorTick.direction === 'in') yStart = yBase;
                    else if (majorTick.direction === 'center') yStart = yBase - tickLen / 2;

                    const tick = document.createElement('div');
                    tick.style.position = 'absolute';
                    tick.style.left = `${px}px`;
                    tick.style.top = `${yStart}px`;
                    tick.style.width = `${majorTick.width}px`;
                    tick.style.height = `${tickLen}px`;
                    tick.style.backgroundColor = majorTick.color;
                    this.labelContainer.appendChild(tick);
                }
                idx++;
            }
        }

        // === Secondary Y Axis (Right) ===
        if (this.axis.secondaryY.enabled) {
            const secLimits = this.axis.model.getSecondaryLimits();
            const syMin = secLimits.ymin;
            const syMax = secLimits.ymax;

            const secYTicks = generateTicks(syMin, syMax, {
                scale: this.axis.secondaryY.scale,
                linearThresh: this.axis.secondaryY.linearThresh,
                pixelSpan: plotHeight,
                targetPx: yTickPolicy.targetPx,
                minCount: yTickPolicy.minCount,
                maxCount: yTickPolicy.maxCount,
                includeZero: true
            });

            const tSecMin = transformValue(syMin, this.axis.secondaryY.scale, this.axis.secondaryY.linearThresh);
            const tSecMax = transformValue(syMax, this.axis.secondaryY.scale, this.axis.secondaryY.linearThresh);
            const secSpan = tSecMax - tSecMin;

            const mapSecY = (val: number) => {
                const tVal = transformValue(val, this.axis.secondaryY.scale, this.axis.secondaryY.linearThresh);
                if (!isFinite(tVal) || !isFinite(secSpan) || secSpan === 0) return NaN;
                return plotBottom - ((tVal - tSecMin) / secSpan) * plotHeight;
            };

            const maxLabels = Math.max(1, Math.floor(plotHeight / Math.max(30, yLabelTheme.fontSize * 2.5)));
            const stride = Math.max(1, Math.ceil(secYTicks.major.length / maxLabels));
            let idx = 0;

            for (const y of secYTicks.major) {
                const py = mapSecY(y);
                if (!isFinite(py)) {
                    idx++;
                    continue;
                }
                if (yLabelTheme.visible && idx % stride === 0) {
                    const label = formatTick(y, secYTicks.step, this.axis.secondaryY.scale, yLabelTheme.precision, yLabelTheme.format ?? 'auto', yTypography.numeralLocale);
                    this.createLabel(label, plotRight + (yLabelTheme.padding ?? 5), py, 'left', 'middle', yLabelTheme);
                }

                if (majorTick.visible) {
                    const xBase = plotRight;
                    let xStart = xBase;
                    if (majorTick.direction === 'out') xStart = xBase;
                    else if (majorTick.direction === 'in') xStart = xBase - majorTick.length;
                    else if (majorTick.direction === 'center') xStart = xBase - majorTick.length / 2;

                    const tick = document.createElement('div');
                    tick.style.position = 'absolute';
                    tick.style.left = `${xStart}px`;
                    tick.style.top = `${py}px`;
                    tick.style.width = `${majorTick.length}px`;
                    tick.style.height = `${majorTick.width}px`;
                    tick.style.backgroundColor = majorTick.color;
                    this.labelContainer.appendChild(tick);
                }
                idx++;
            }
        }

        // === Titles ===
        const titleTheme = { ...theme.labels, fontSize: (theme.labels?.fontSize || 11) + 2 };
        const plotTitle = this.axis.title;
        if (plotTitle) {
            const titleY = plotTop - (this.margin.top * 0.5);
            this.createLabel(plotTitle, plotLeft + plotWidth / 2, titleY, 'center', 'bottom', titleTheme);
        }

        const xTitle = this.axis.xTitle;
        if (xTitle) {
            const y = plotBottom + (this.margin.bottom * 0.6);
            this.createLabel(xTitle, plotLeft + plotWidth / 2, y, 'center', 'top', titleTheme);
        }

        const yTitle = this.axis.yTitle;
        if (yTitle) {
            const x = plotLeft - (this.margin.left * 0.6);
            this.createLabel(yTitle, x, plotTop + plotHeight / 2, 'center', 'bottom', titleTheme, -Math.PI / 2);
        }
    }


    // Grid lines handled by WebGPU now
    /*
    private createGridLine(x1: number, y1: number, x2: number, y2: number, theme: any) {
        ...
    }
    */

    private createLabel(text: string, x: number, y: number, align: string, baseline: string, theme: any, rotation: number = 0) {
        const label = document.createElement('div');
        label.textContent = text;
        label.style.position = 'absolute';
        label.style.left = `${x}px`;
        label.style.top = `${y}px`;
        const baseTransform = this.getTransform(align, baseline);
        label.style.transformOrigin = 'top left';
        label.style.transform = rotation !== 0 ? `${baseTransform} rotate(${rotation}rad)` : baseTransform;
        label.style.whiteSpace = 'nowrap';
        const typography = resolveTypography(this.axis.theme, theme);
        label.style.fontFamily = typography.fontFamily;
        label.style.fontSize = `${theme.fontSize}px`;
        label.style.color = theme.color;
        this.labelContainer.appendChild(label);
        this.labels.push(label);
    }

    private createTickX(x: number, yBase: number, theme: any) {
        let yStart = yBase;
        if (theme.direction === 'out') yStart = yBase;
        else if (theme.direction === 'in') yStart = yBase - theme.length;
        else if (theme.direction === 'center') yStart = yBase - theme.length / 2;

        const tick = document.createElement('div');
        tick.style.position = 'absolute';
        tick.style.left = `${x}px`;
        tick.style.top = `${yStart}px`;
        tick.style.width = `${theme.width}px`;
        tick.style.height = `${theme.length}px`;
        tick.style.backgroundColor = theme.color;
        this.labelContainer.appendChild(tick);
    }

    private createTickY(xBase: number, y: number, theme: any) {
        let xStart = xBase;
        // For Y axis on left: 'out' is to the left (xBase - length)
        if (theme.direction === 'out') xStart = xBase - theme.length;
        else if (theme.direction === 'in') xStart = xBase;
        else if (theme.direction === 'center') xStart = xBase - theme.length / 2;

        const tick = document.createElement('div');
        tick.style.position = 'absolute';
        tick.style.left = `${xStart}px`;
        tick.style.top = `${y}px`;
        tick.style.width = `${theme.length}px`;
        tick.style.height = `${theme.width}px`;
        tick.style.backgroundColor = theme.color;
        this.labelContainer.appendChild(tick);
    }



    private getTransform(align: string, baseline: string): string {
        let tx = '0%';
        let ty = '0%';

        if (align === 'center') tx = '-50%';
        else if (align === 'right') tx = '-100%';

        if (baseline === 'middle') ty = '-50%';
        else if (baseline === 'bottom') ty = '-100%';

        return `translate(${tx}, ${ty})`;
    }

    private buildCategoryTicks(categories: string[], min: number, max: number, pixelSpan: number, targetPx: number) {
        const positions = categories.map((_, i) => i);
        const visible = positions.filter(v => v >= min - 1e-6 && v <= max + 1e-6);
        const maxLabels = Math.max(1, Math.floor(pixelSpan / Math.max(1, targetPx)));
        const stride = Math.max(1, Math.ceil(visible.length / maxLabels));
        const major = visible.filter((_, i) => i % stride === 0);
        return { mode: 'linear' as const, major, minor: [], step: stride };
    }

    destroy() {
        if (this.destroyed) return;
        this.destroyed = true;

        if (this.resizeObserver) {
            this.resizeObserver.disconnect();
            this.resizeObserver = undefined;
        }
        if (this.windowResizeListener) {
            window.removeEventListener('resize', this.windowResizeListener);
            this.windowResizeListener = undefined;
        }
        for (const unsub of this.limitUnsubs) {
            unsub();
        }
        this.limitUnsubs = [];

        // Remove containers
        this.labelContainer.remove();
        this.bgContainer?.remove();
        this.gridContainer?.remove();
    }
}
