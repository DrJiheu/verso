import type { Figure } from '../scene/figure';
import type { Axis } from '../scene/axis';
import type { ScaleType } from '../scene/axis_model';
import { GPUAxisLabels } from '../text/gpu-labels';
import { generateTicks, resolveTickDensityPolicy, transformValue } from '../scene/ticks';
import { LinePlot } from '../plots/lines';
import { ScatterPlot } from '../plots/scatter';
import { Color } from '../core/color';
import { createLogger } from '../core/log';

const log = createLogger('SavePanel');

export class SavePanel {
    private figure: Figure;
    private container: HTMLElement;
    private parent: HTMLElement;

    private format: 'png' | 'jpeg' | 'svg' | 'pdf' = 'png';
    private quality = 0.95;
    private scale = 1;
    private width = 0;
    private height = 0;
    private keepAspect = true;
    private transparent = false;
    private background = '#ffffff';
    private fileName = 'chart';
    private vectorAxes = true;
    private vectorText = true;
    private embedRaster = true;
    private vectorTraces = true;
    private pdfOrientation: 'auto' | 'portrait' | 'landscape' = 'auto';

    constructor(figure: Figure, parent: HTMLElement) {
        this.figure = figure;
        this.parent = parent;
        this.container = document.createElement('div');
        this.init();
    }

    private init() {
        Object.assign(this.container.style, {
            position: 'absolute',
            top: '50px',
            left: '260px',
            background: 'white',
            padding: '10px',
            border: '1px solid #ccc',
            borderRadius: '4px',
            display: 'none',
            zIndex: '1002',
            minWidth: '260px',
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
            color: '#333',
            fontFamily: 'Segoe UI, Tahoma, Geneva, Verdana, sans-serif',
            flexDirection: 'column',
            gap: '8px',
            maxHeight: '80vh',
            overflowY: 'auto'
        });

        this.parent.appendChild(this.container);
        this.render();
    }

    public show() {
        this.container.style.display = 'flex';
        this.render();
    }

    public hide() {
        this.container.style.display = 'none';
    }

    public toggle() {
        const isHidden = this.container.style.display === 'none';
        if (isHidden) this.show();
        else this.hide();
    }

    public dispose() {
        this.hide();
        this.container.remove();
    }

    private render() {
        this.container.innerHTML = '';

        const header = document.createElement('div');
        header.textContent = 'Save Plot';
        header.style.fontWeight = 'bold';
        header.style.fontSize = '12px';
        header.style.borderBottom = '1px solid #eee';
        header.style.paddingBottom = '4px';
        header.style.marginBottom = '4px';
        header.style.display = 'flex';
        header.style.justifyContent = 'space-between';

        const close = document.createElement('button');
        close.innerHTML = '&times;';
        close.style.border = 'none';
        close.style.background = 'none';
        close.style.cursor = 'pointer';
        close.onclick = () => this.hide();
        header.appendChild(close);
        this.container.appendChild(header);

        const addRow = () => {
            const row = document.createElement('div');
            row.style.display = 'flex';
            row.style.justifyContent = 'space-between';
            row.style.alignItems = 'center';
            row.style.fontSize = '12px';
            this.container.appendChild(row);
            return row;
        };

        const addHeader = (text: string) => {
            const h = document.createElement('div');
            h.textContent = text;
            h.style.fontWeight = 'bold';
            h.style.marginTop = '8px';
            h.style.marginBottom = '4px';
            h.style.fontSize = '12px';
            h.style.borderBottom = '1px solid #eee';
            this.container.appendChild(h);
        };

        const addCheckbox = (label: string, value: boolean, onChange: (v: boolean) => void) => {
            const row = addRow();
            const lbl = document.createElement('label');
            lbl.textContent = label;
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.checked = value;
            input.onchange = () => onChange(input.checked);
            row.appendChild(lbl);
            row.appendChild(input);
        };

        const addText = (label: string, value: string, onChange: (v: string) => void) => {
            const row = addRow();
            const lbl = document.createElement('label');
            lbl.textContent = label;
            const input = document.createElement('input');
            input.type = 'text';
            input.value = value;
            input.style.width = '140px';
            input.oninput = () => onChange(input.value);
            row.appendChild(lbl);
            row.appendChild(input);
        };

        const addNumber = (label: string, value: number, step: number, onChange: (v: number) => void) => {
            const row = addRow();
            const lbl = document.createElement('label');
            lbl.textContent = label;
            const input = document.createElement('input');
            input.type = 'number';
            input.value = value.toString();
            input.step = step.toString();
            input.style.width = '80px';
            input.onchange = () => onChange(parseFloat(input.value));
            row.appendChild(lbl);
            row.appendChild(input);
        };

        const addSelect = (label: string, value: string, options: string[], onChange: (v: string) => void) => {
            const row = addRow();
            const lbl = document.createElement('label');
            lbl.textContent = label;
            const select = document.createElement('select');
            options.forEach(opt => {
                const o = document.createElement('option');
                o.value = opt;
                o.text = opt.toUpperCase();
                if (opt === value) o.selected = true;
                select.appendChild(o);
            });
            select.onchange = () => onChange(select.value);
            row.appendChild(lbl);
            row.appendChild(select);
        };

        const addColor = (label: string, value: string, onChange: (v: string) => void) => {
            const row = addRow();
            const lbl = document.createElement('label');
            lbl.textContent = label;
            const input = document.createElement('input');
            input.type = 'color';
            input.value = value;
            input.oninput = () => onChange(input.value);
            row.appendChild(lbl);
            row.appendChild(input);
        };

        addHeader('File');
        addText('Name', this.fileName, (v) => this.fileName = v || 'chart');
        addSelect('Format', this.format, ['png', 'jpeg', 'svg', 'pdf'], (v) => {
            this.format = v as 'png' | 'jpeg' | 'svg' | 'pdf';
            this.render();
        });

        if (this.format === 'jpeg') {
            const row = addRow();
            const lbl = document.createElement('label');
            lbl.textContent = 'Quality';
            const input = document.createElement('input');
            input.type = 'range';
            input.min = '0.6';
            input.max = '1';
            input.step = '0.05';
            input.value = this.quality.toString();
            input.style.width = '120px';
            input.oninput = () => this.quality = parseFloat(input.value);
            row.appendChild(lbl);
            row.appendChild(input);
        }

        if (this.format === 'svg' || this.format === 'pdf') {
            addHeader('Vector');
            addCheckbox('Embed Raster Plot', this.embedRaster, (v) => this.embedRaster = v);
            addCheckbox('Vector Axes/Ticks', this.vectorAxes, (v) => this.vectorAxes = v);
            addCheckbox('Vector Text', this.vectorText, (v) => this.vectorText = v);
            addCheckbox('Vector Traces', this.vectorTraces, (v) => this.vectorTraces = v);
        }

        if (this.format === 'pdf') {
            addHeader('PDF');
            addSelect('Orientation', this.pdfOrientation, ['auto', 'portrait', 'landscape'], (v) => {
                this.pdfOrientation = v as 'auto' | 'portrait' | 'landscape';
            });
        }

        addHeader('Size');
        const canvas = this.figure.canvas;
        const baseW = canvas.width;
        const baseH = canvas.height;
        if (this.width === 0) this.width = baseW;
        if (this.height === 0) this.height = baseH;

        addNumber('Width (px)', this.width, 1, (v) => {
            this.width = Math.max(1, Math.floor(v));
            if (this.keepAspect) {
                const ratio = baseH / baseW;
                this.height = Math.max(1, Math.floor(this.width * ratio));
                this.render();
            }
        });
        addNumber('Height (px)', this.height, 1, (v) => {
            this.height = Math.max(1, Math.floor(v));
            if (this.keepAspect) {
                const ratio = baseW / baseH;
                this.width = Math.max(1, Math.floor(this.height * ratio));
                this.render();
            }
        });
        addCheckbox('Keep Aspect', this.keepAspect, (v) => this.keepAspect = v);
        addSelect('Scale', this.scale.toString(), ['1', '2', '3', '4'], (v) => this.scale = parseInt(v, 10));

        addHeader('Background');
        addCheckbox('Transparent', this.transparent, (v) => this.transparent = v);
        if (!this.transparent) {
            addColor('Color', this.background, (v) => this.background = v);
        }

        addHeader('Export');
        const saveBtn = document.createElement('button');
        saveBtn.textContent = 'Download';
        saveBtn.style.padding = '6px 10px';
        saveBtn.style.cursor = 'pointer';
        saveBtn.onclick = () => this.exportImage();
        this.container.appendChild(saveBtn);
    }

    private async exportImage() {
        let w = Math.max(1, Math.floor(this.width * this.scale));
        let h = Math.max(1, Math.floor(this.height * this.scale));
        const needsRaster = this.format === 'png' || this.format === 'jpeg' || this.embedRaster;
        if (needsRaster) {
            const clamped = this.clampExportSize(w, h);
            w = clamped.width;
            h = clamped.height;
        }

        if (this.format === 'svg') {
            await this.exportSvg(w, h);
            return;
        }

        if (this.format === 'pdf') {
            const pdfSize = this.resolvePdfDimensions(w, h);
            await this.exportPdf(pdfSize.width, pdfSize.height);
            return;
        }

        await this.exportRaster(w, h);
    }

    private async exportRaster(width: number, height: number) {
        const canvas = await this.renderToCanvas(width, height);
        const mime = this.format === 'jpeg' ? 'image/jpeg' : 'image/png';
        const quality = this.format === 'jpeg' ? this.quality : undefined;
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, mime, quality));
        if (!blob) return;
        this.downloadBlob(blob, `${this.fileName}.${this.format}`);
    }

    private async exportSvg(width: number, height: number) {
        const rasterCanvas = this.embedRaster ? await this.renderToCanvas(width, height) : null;
        const rasterUrl = rasterCanvas ? await this.canvasToDataUrl(rasterCanvas, 'image/png') : '';
        const svg = this.buildSvgString(width, height, rasterUrl);
        const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
        this.downloadBlob(blob, `${this.fileName}.svg`);
    }

    private async exportPdf(width: number, height: number) {
        const rasterCanvas = this.embedRaster ? await this.renderToCanvas(width, height) : null;
        const rasterUrl = rasterCanvas ? await this.canvasToDataUrl(rasterCanvas, 'image/png') : '';
        const svg = this.buildSvgString(width, height, rasterUrl);

        const { jsPDF } = await import('jspdf');
        const svg2pdfMod = await import('svg2pdf.js');
        const svg2pdf = (svg2pdfMod as any).svg2pdf || (svg2pdfMod as any).default || svg2pdfMod;

        const doc = new jsPDF({ unit: 'px', format: [width, height] });
        const svgDoc = new DOMParser().parseFromString(svg, 'image/svg+xml');
        const svgEl = svgDoc.documentElement as unknown as SVGSVGElement;
        await svg2pdf(svgEl, doc, { x: 0, y: 0, width, height });
        const pdfBlob = doc.output('blob');
        this.downloadBlob(pdfBlob, `${this.fileName}.pdf`);
    }

    private async renderToCanvas(width: number, height: number): Promise<HTMLCanvasElement> {
        const shouldHideVectorParts = (this.format === 'svg' || this.format === 'pdf') && this.embedRaster;
        const snapshot = shouldHideVectorParts ? this.prepareRasterState() : null;
        return this.withTemporaryCanvasSize(width, height, async () => {
            await this.ensureFreshFrame();
            const out = document.createElement('canvas');
            out.width = width;
            out.height = height;

            const ctx = out.getContext('2d');
            if (!ctx) return out;

            if (!this.transparent) {
                ctx.fillStyle = this.background;
                ctx.fillRect(0, 0, width, height);
            }

            if (this.figure.renderer) {
                const image = await this.figure.renderer.captureFrame({ unpremultiply: true });
                if (image) {
                    const imgCanvas = document.createElement('canvas');
                    imgCanvas.width = width;
                    imgCanvas.height = height;
                    const imgCtx = imgCanvas.getContext('2d');
                    if (imgCtx) {
                        imgCtx.putImageData(image, 0, 0);
                    }
                    ctx.drawImage(imgCanvas, 0, 0, width, height);
                } else {
                    ctx.drawImage(this.figure.canvas, 0, 0, width, height);
                }
            } else {
                ctx.drawImage(this.figure.canvas, 0, 0, width, height);
            }
            return out;
        }).finally(() => {
            if (snapshot) this.restoreRasterState(snapshot);
        });
    }

    private async withTemporaryCanvasSize<T>(width: number, height: number, task: () => Promise<T>): Promise<T> {
        const canvas = this.figure.canvas;
        const original = {
            width: canvas.width,
            height: canvas.height,
            styleWidth: canvas.style.width,
            styleHeight: canvas.style.height
        };
        const needsResize = canvas.width !== width || canvas.height !== height;

        if (needsResize) {
            canvas.width = width;
            canvas.height = height;
            canvas.style.width = original.styleWidth;
            canvas.style.height = original.styleHeight;
            if (this.figure.renderer) {
                this.figure.renderer.reconfigureCanvas();
            }
            this.figure.requestRender();
            await this.waitForRender();
        }

        try {
            return await task();
        } finally {
            if (needsResize) {
                canvas.width = original.width;
                canvas.height = original.height;
                canvas.style.width = original.styleWidth;
                canvas.style.height = original.styleHeight;
                if (this.figure.renderer) {
                    this.figure.renderer.reconfigureCanvas();
                }
                this.figure.requestRender();
                await this.waitForRender();
            }
        }
    }

    private async waitForRender() {
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        if (this.figure.renderer) {
            try {
                await this.figure.renderer.device.queue.onSubmittedWorkDone();
            } catch {
                // Ignore and proceed
            }
        }
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    }

    private async ensureFreshFrame() {
        this.figure.requestRender();
        await this.waitForRender();
    }

    private async canvasToDataUrl(canvas: HTMLCanvasElement, mime: string): Promise<string> {
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, mime));
        if (!blob) return '';
        return new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.readAsDataURL(blob);
        });
    }

    private downloadBlob(blob: Blob, filename: string) {
        const link = document.createElement('a');
        link.download = filename;
        link.href = URL.createObjectURL(blob);
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    }

    private buildSvgString(width: number, height: number, rasterUrl: string): string {
        const parts: string[] = [];
        parts.push(`<?xml version="1.0" encoding="UTF-8"?>`);
        parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`);

        if (!this.transparent) {
            parts.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="${this.background}"/>`);
        }

        const defs = this.buildSvgDefs(width, height);
        if (defs) parts.push(defs);

        if (this.embedRaster && rasterUrl) {
            parts.push(`<image href="${rasterUrl}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="none"/>`);
        }

        const overlay = this.buildVectorOverlay(width, height);
        if (overlay) parts.push(overlay);

        parts.push(`</svg>`);
        return parts.join('');
    }

    private buildVectorOverlay(width: number, height: number): string {
        if (!this.vectorAxes && !this.vectorText && !this.vectorTraces) return '';
        const parts: string[] = [];
        const dpr = this.getExportPixelRatio(width);

        for (const axis of this.figure.axes) {
            parts.push(this.buildAxisOverlay(axis, width, height, dpr));
            if (this.vectorText && axis.annotations) {
                const entries = axis.annotations.toGpuTextEntries(width, height, dpr) || [];
                parts.push(this.textEntriesToSvg(entries));
            }
            if (this.vectorTraces) {
                parts.push(this.buildPlotOverlay(axis, width, height, dpr));
            }
        }

        return parts.filter(Boolean).join('');
    }

    private buildAxisOverlay(axis: Axis, width: number, height: number, dpr: number): string {
        const parts: string[] = [];
        const plot = this.getPlotArea(axis, width, height, dpr);
        const theme = axis.theme;

        if (this.vectorAxes) {
            if (theme.outerBorder.visible) {
                parts.push(this.svgRect(plot.plotLeft, plot.plotTop, plot.plotWidth, plot.plotHeight, theme.outerBorder.color, theme.outerBorder.width * dpr));
            }

            if (theme.xAxis.visible) {
                parts.push(this.svgLine(plot.plotLeft, plot.plotBottom, plot.plotRight, plot.plotBottom, theme.xAxis.color, theme.xAxis.width * dpr));
            }
            if (theme.yAxis.visible) {
                parts.push(this.svgLine(plot.plotLeft, plot.plotTop, plot.plotLeft, plot.plotBottom, theme.yAxis.color, theme.yAxis.width * dpr));
            }

            const xMin = axis.limits.xmin.get();
            const xMax = axis.limits.xmax.get();
            const xTickPolicy = resolveTickDensityPolicy(axis.xScale, plot.plotWidth / Math.max(1, dpr));
            const xTicks = generateTicks(xMin, xMax, {
                scale: axis.xScale,
                linearThresh: axis.xLinearThresh,
                pixelSpan: plot.plotWidth,
                targetPx: xTickPolicy.targetPx * dpr,
                minCount: xTickPolicy.minCount,
                maxCount: xTickPolicy.maxCount,
                includeZero: true
            });
            const yMin = axis.limits.ymin.get();
            const yMax = axis.limits.ymax.get();
            const yTickPolicy = resolveTickDensityPolicy(axis.yScale, plot.plotHeight / Math.max(1, dpr));
            const yTicks = generateTicks(yMin, yMax, {
                scale: axis.yScale,
                linearThresh: axis.yLinearThresh,
                pixelSpan: plot.plotHeight,
                targetPx: yTickPolicy.targetPx * dpr,
                minCount: yTickPolicy.minCount,
                maxCount: yTickPolicy.maxCount,
                includeZero: true
            });

            parts.push(this.buildXTicks(plot, axis, xTicks.major, theme.ticks.major, 'bottom', dpr, {
                min: xMin,
                max: xMax,
                scale: axis.xScale,
                linearThresh: axis.xLinearThresh
            }));
            parts.push(this.buildYTicks(plot, axis, yTicks.major, theme.ticks.major, 'left', dpr, {
                min: yMin,
                max: yMax,
                scale: axis.yScale,
                linearThresh: axis.yLinearThresh
            }));

            if (theme.ticks.minor.visible) {
                parts.push(this.buildXTicks(plot, axis, xTicks.minor, theme.ticks.minor, 'bottom', dpr, {
                    min: xMin,
                    max: xMax,
                    scale: axis.xScale,
                    linearThresh: axis.xLinearThresh
                }));
                parts.push(this.buildYTicks(plot, axis, yTicks.minor, theme.ticks.minor, 'left', dpr, {
                    min: yMin,
                    max: yMax,
                    scale: axis.yScale,
                    linearThresh: axis.yLinearThresh
                }));
            }

            if (axis.secondaryX?.enabled) {
                const sec = this.getSecondaryRange(axis, 'x');
                const secXPolicy = resolveTickDensityPolicy(axis.secondaryX.scale, plot.plotWidth / Math.max(1, dpr));
                const secTicks = generateTicks(sec.min, sec.max, {
                    scale: axis.secondaryX.scale,
                    linearThresh: axis.secondaryX.linearThresh,
                    pixelSpan: plot.plotWidth,
                    targetPx: secXPolicy.targetPx * dpr,
                    minCount: secXPolicy.minCount,
                    maxCount: secXPolicy.maxCount,
                    includeZero: true
                });
                parts.push(this.buildXTicks(plot, axis, secTicks.major, theme.ticks.major, 'top', dpr, {
                    min: sec.min,
                    max: sec.max,
                    scale: axis.secondaryX.scale,
                    linearThresh: axis.secondaryX.linearThresh
                }));
                if (theme.ticks.minor.visible) {
                    parts.push(this.buildXTicks(plot, axis, secTicks.minor, theme.ticks.minor, 'top', dpr, {
                        min: sec.min,
                        max: sec.max,
                        scale: axis.secondaryX.scale,
                        linearThresh: axis.secondaryX.linearThresh
                    }));
                }
            }

            if (axis.secondaryY?.enabled) {
                const sec = this.getSecondaryRange(axis, 'y');
                const secYPolicy = resolveTickDensityPolicy(axis.secondaryY.scale, plot.plotHeight / Math.max(1, dpr));
                const secTicks = generateTicks(sec.min, sec.max, {
                    scale: axis.secondaryY.scale,
                    linearThresh: axis.secondaryY.linearThresh,
                    pixelSpan: plot.plotHeight,
                    targetPx: secYPolicy.targetPx * dpr,
                    minCount: secYPolicy.minCount,
                    maxCount: secYPolicy.maxCount,
                    includeZero: true
                });
                parts.push(this.buildYTicks(plot, axis, secTicks.major, theme.ticks.major, 'right', dpr, {
                    min: sec.min,
                    max: sec.max,
                    scale: axis.secondaryY.scale,
                    linearThresh: axis.secondaryY.linearThresh
                }));
                if (theme.ticks.minor.visible) {
                    parts.push(this.buildYTicks(plot, axis, secTicks.minor, theme.ticks.minor, 'right', dpr, {
                        min: sec.min,
                        max: sec.max,
                        scale: axis.secondaryY.scale,
                        linearThresh: axis.secondaryY.linearThresh
                    }));
                }
            }
        }

        if (this.vectorText) {
            const labels = new GPUAxisLabels(axis);
            const entries = labels.getTextEntries(width, height, dpr);
            parts.push(this.textEntriesToSvg(entries));
        }

        return parts.filter(Boolean).join('');
    }

    private getSecondaryRange(axis: Axis, dir: 'x' | 'y') {
        if (dir === 'x') {
            let min = axis.secondaryLimits.xmin.get();
            let max = axis.secondaryLimits.xmax.get();
            if (axis.secondaryX.enabled && axis.secondaryX.mode === 'linked' && axis.secondaryX.forward) {
                min = axis.secondaryX.forward(axis.limits.xmin.get());
                max = axis.secondaryX.forward(axis.limits.xmax.get());
            }
            return { min, max };
        }

        let min = axis.secondaryLimits.ymin.get();
        let max = axis.secondaryLimits.ymax.get();
        if (axis.secondaryY.enabled && axis.secondaryY.mode === 'linked' && axis.secondaryY.forward) {
            min = axis.secondaryY.forward(axis.limits.ymin.get());
            max = axis.secondaryY.forward(axis.limits.ymax.get());
        }
        return { min, max };
    }

    private getPlotArea(axis: Axis, width: number, height: number, dpr: number) {
        const margin = axis.margins;
        const vp = axis.viewport;

        const containerX = width * vp.x;
        const containerY = height * vp.y;
        const containerW = width * vp.w;
        const containerH = height * vp.h;

        const plotLeft = containerX + margin.left * dpr;
        const plotRight = containerX + containerW - margin.right * dpr;
        const plotTop = containerY + margin.top * dpr;
        const plotBottom = containerY + containerH - margin.bottom * dpr;

        return {
            plotLeft,
            plotRight,
            plotTop,
            plotBottom,
            plotWidth: plotRight - plotLeft,
            plotHeight: plotBottom - plotTop
        };
    }

    private buildXTicks(
        plot: ReturnType<SavePanel['getPlotArea']>,
        axis: Axis,
        values: number[],
        theme: { color: string; width: number; length: number; direction: 'in' | 'out' | 'center'; visible?: boolean },
        position: 'bottom' | 'top',
        dpr: number,
        opts?: { min: number; max: number; scale: ScaleType; linearThresh: number }
    ): string {
        if (!theme.visible) return '';
        const xmin = opts?.min ?? axis.limits.xmin.get();
        const xmax = opts?.max ?? axis.limits.xmax.get();
        const scale = opts?.scale ?? axis.xScale;
        const linear = opts?.linearThresh ?? axis.xLinearThresh;
        const tMin = transformValue(xmin, scale, linear);
        const tMax = transformValue(xmax, scale, linear);
        const tSpan = tMax - tMin;
        if (!isFinite(tSpan) || tSpan === 0) return '';

        const y = position === 'bottom' ? plot.plotBottom : plot.plotTop;
        const length = theme.length * dpr;
        const { y0, y1 } = this.resolveTickSpan(y, length, theme.direction, position === 'bottom' ? 'down' : 'up');

        const parts: string[] = [];
        for (const val of values) {
            const tVal = transformValue(val, scale, linear);
            if (!isFinite(tVal)) continue;
            const x = plot.plotLeft + ((tVal - tMin) / tSpan) * plot.plotWidth;
            if (x < plot.plotLeft - 1 || x > plot.plotRight + 1) continue;
            parts.push(this.svgLine(x, y0, x, y1, theme.color, theme.width * dpr));
        }
        return parts.join('');
    }

    private buildYTicks(
        plot: ReturnType<SavePanel['getPlotArea']>,
        axis: Axis,
        values: number[],
        theme: { color: string; width: number; length: number; direction: 'in' | 'out' | 'center'; visible?: boolean },
        position: 'left' | 'right',
        dpr: number,
        opts?: { min: number; max: number; scale: ScaleType; linearThresh: number }
    ): string {
        if (!theme.visible) return '';
        const ymin = opts?.min ?? axis.limits.ymin.get();
        const ymax = opts?.max ?? axis.limits.ymax.get();
        const scale = opts?.scale ?? axis.yScale;
        const linear = opts?.linearThresh ?? axis.yLinearThresh;
        const tMin = transformValue(ymin, scale, linear);
        const tMax = transformValue(ymax, scale, linear);
        const tSpan = tMax - tMin;
        if (!isFinite(tSpan) || tSpan === 0) return '';

        const x = position === 'left' ? plot.plotLeft : plot.plotRight;
        const length = theme.length * dpr;
        const { x0, x1 } = this.resolveTickSpan(x, length, theme.direction, position === 'left' ? 'left' : 'right');

        const parts: string[] = [];
        for (const val of values) {
            const tVal = transformValue(val, scale, linear);
            if (!isFinite(tVal)) continue;
            const y = plot.plotBottom - ((tVal - tMin) / tSpan) * plot.plotHeight;
            if (y < plot.plotTop - 1 || y > plot.plotBottom + 1) continue;
            parts.push(this.svgLine(x0, y, x1, y, theme.color, theme.width * dpr));
        }
        return parts.join('');
    }

    private resolveTickSpan(anchor: number, length: number, direction: 'in' | 'out' | 'center', axisDir: 'down' | 'up'): { y0: number; y1: number };
    private resolveTickSpan(anchor: number, length: number, direction: 'in' | 'out' | 'center', axisDir: 'left' | 'right'): { x0: number; x1: number };
    private resolveTickSpan(anchor: number, length: number, direction: 'in' | 'out' | 'center', axisDir: 'down' | 'up' | 'left' | 'right') {
        if (axisDir === 'down' || axisDir === 'up') {
            if (direction === 'center') {
                return { y0: anchor - length / 2, y1: anchor + length / 2 };
            }
            const sign = axisDir === 'down' ? 1 : -1;
            if (direction === 'out') {
                return { y0: anchor, y1: anchor + sign * length };
            }
            return { y0: anchor - sign * length, y1: anchor };
        }

        if (direction === 'center') {
            return { x0: anchor - length / 2, x1: anchor + length / 2 };
        }
        const sign = axisDir === 'right' ? 1 : -1;
        if (direction === 'out') {
            return { x0: anchor, x1: anchor + sign * length };
        }
        return { x0: anchor - sign * length, x1: anchor };
    }

    private textEntriesToSvg(entries: Array<{ text: string; x: number; y: number; rotation?: number; style: any }>): string {
        return entries.map(entry => this.textEntryToSvg(entry)).join('');
    }

    private textEntryToSvg(entry: { text: string; x: number; y: number; rotation?: number; style: any }): string {
        const style = entry.style || {};
        const fontSize = style.fontSize ?? 12;
        const fontFamily = style.fontFamily ?? 'sans-serif';
        const fontWeight = style.fontWeight ? ` font-weight="${style.fontWeight}"` : '';
        const color = this.colorToCss(style.color);
        const anchor = this.alignToAnchor(style.halign || style.align);
        const baseline = this.alignToBaseline(style.valign || style.baseline);
        const text = this.escapeXml(entry.text);
        const transform = entry.rotation ? ` transform="rotate(${(entry.rotation * 180) / Math.PI} ${entry.x} ${entry.y})"` : '';
        return `<text x="${entry.x}" y="${entry.y}" font-family="${fontFamily}" font-size="${fontSize}" fill="${color}" text-anchor="${anchor}" dominant-baseline="${baseline}"${fontWeight}${transform}>${text}</text>`;
    }

    private colorToCss(color?: number[]) {
        if (!color || color.length < 3) return '#000';
        const r = Math.round((color[0] ?? 0) * 255);
        const g = Math.round((color[1] ?? 0) * 255);
        const b = Math.round((color[2] ?? 0) * 255);
        const a = color.length > 3 ? color[3] : 1;
        return `rgba(${r},${g},${b},${a})`;
    }

    private alignToAnchor(align?: string) {
        if (align === 'center') return 'middle';
        if (align === 'right') return 'end';
        return 'start';
    }

    private alignToBaseline(align?: string) {
        if (align === 'top') return 'text-before-edge';
        if (align === 'middle') return 'central';
        if (align === 'bottom') return 'text-after-edge';
        return 'alphabetic';
    }

    private escapeXml(text: string) {
        return text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&apos;');
    }

    private svgLine(x1: number, y1: number, x2: number, y2: number, color: string, width: number) {
        const w = Math.max(0.5, width);
        return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${w}" shape-rendering="crispEdges"/>`;
    }

    private svgRect(x: number, y: number, w: number, h: number, color: string, width: number) {
        const sw = Math.max(0.5, width);
        return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${color}" stroke-width="${sw}" shape-rendering="crispEdges"/>`;
    }

    private getExportPixelRatio(width: number) {
        const cssWidth = this.figure.canvas.clientWidth || width;
        return cssWidth > 0 ? width / cssWidth : 1;
    }

    private buildPlotOverlay(axis: Axis, width: number, height: number, dpr: number): string {
        const plotArea = this.getPlotArea(axis, width, height, dpr);
        const parts: string[] = [];
        for (const plot of axis.plots) {
            if ((plot as any).opts?.visible === false) continue;
            if (plot instanceof LinePlot) {
                parts.push(this.vectorizeLinePlot(plot, axis, plotArea, dpr));
            } else if (plot instanceof ScatterPlot) {
                parts.push(this.vectorizeScatterPlot(plot, axis, plotArea, dpr));
            }
        }
        const content = parts.filter(Boolean).join('');
        if (!content) return '';
        const clipId = this.getClipId(axis);
        return `<g clip-path="url(#${clipId})">${content}</g>`;
    }

    private vectorizeLinePlot(plot: LinePlot, axis: Axis, plotArea: ReturnType<SavePanel['getPlotArea']>, dpr: number): string {
        const x = plot.x.get();
        const y = plot.y.get();
        if (!x || !y || x.length === 0 || y.length === 0) return '';

        const opts = plot.opts || {};
        const rangeX = this.getAxisRange(axis, 'x', (opts as any).xAxis === 'secondary');
        const rangeY = this.getAxisRange(axis, 'y', (opts as any).yAxis === 'secondary');

        const tMinX = transformValue(rangeX.min, rangeX.scale, rangeX.linearThresh);
        const tMaxX = transformValue(rangeX.max, rangeX.scale, rangeX.linearThresh);
        const tMinY = transformValue(rangeY.min, rangeY.scale, rangeY.linearThresh);
        const tMaxY = transformValue(rangeY.max, rangeY.scale, rangeY.linearThresh);
        const spanX = tMaxX - tMinX;
        const spanY = tMaxY - tMinY;
        if (!isFinite(spanX) || !isFinite(spanY) || spanX === 0 || spanY === 0) return '';

        const finalStroke = (opts.width ?? 2) * dpr;
        const rawColor = opts.color;
        const colorInput = (rawColor instanceof Float32Array)
            ? (rawColor.length >= 4 ? [rawColor[0], rawColor[1], rawColor[2], rawColor[3]] : [0, 0, 0, 1])
            : (Array.isArray(rawColor) && rawColor.length > 4 ? [rawColor[0], rawColor[1], rawColor[2], rawColor[3] ?? 1] : (rawColor ?? [0, 0, 0, 1]));
        const color = this.resolveColorCss(colorInput as any, 1);

        let path = '';
        let started = false;
        const n = Math.min(x.length, y.length);
        for (let i = 0; i < n; i++) {
            const tx = transformValue(x[i], rangeX.scale, rangeX.linearThresh);
            const ty = transformValue(y[i], rangeY.scale, rangeY.linearThresh);
            if (!isFinite(tx) || !isFinite(ty)) {
                started = false;
                continue;
            }
            const px = plotArea.plotLeft + ((tx - tMinX) / spanX) * plotArea.plotWidth;
            const py = plotArea.plotBottom - ((ty - tMinY) / spanY) * plotArea.plotHeight;
            if (!isFinite(px) || !isFinite(py)) {
                started = false;
                continue;
            }
            if (!started) {
                path += `M ${px} ${py} `;
                started = true;
            } else {
                path += `L ${px} ${py} `;
            }
        }
        if (!path) return '';

        return `<path d="${path.trim()}" fill="none" stroke="${color}" stroke-width="${finalStroke}" stroke-linejoin="round" stroke-linecap="round"/>`;
    }

    private vectorizeScatterPlot(plot: ScatterPlot, axis: Axis, plotArea: ReturnType<SavePanel['getPlotArea']>, dpr: number): string {
        const x = plot.x.get();
        const y = plot.y.get();
        if (!x || !y || x.length === 0 || y.length === 0) return '';

        const opts = plot.opts || {};
        const rangeX = this.getAxisRange(axis, 'x', (opts as any).xAxis === 'secondary');
        const rangeY = this.getAxisRange(axis, 'y', (opts as any).yAxis === 'secondary');

        const tMinX = transformValue(rangeX.min, rangeX.scale, rangeX.linearThresh);
        const tMaxX = transformValue(rangeX.max, rangeX.scale, rangeX.linearThresh);
        const tMinY = transformValue(rangeY.min, rangeY.scale, rangeY.linearThresh);
        const tMaxY = transformValue(rangeY.max, rangeY.scale, rangeY.linearThresh);
        const spanX = tMaxX - tMinX;
        const spanY = tMaxY - tMinY;
        if (!isFinite(spanX) || !isFinite(spanY) || spanX === 0 || spanY === 0) return '';

        const sizeScale = (opts.sizeScale ?? 1.0) * dpr;
        const sizeRaw = opts.size;
        const globalSize = (typeof sizeRaw === 'number') ? (sizeRaw * dpr) : sizeScale;
        const sizeData = plot.sizes.get();

        const colorRaw = opts.color;
        const isGlobal = (typeof colorRaw === 'string') || (colorRaw instanceof Color) || (Array.isArray(colorRaw) && colorRaw.length <= 4) || (colorRaw === undefined);
        const globalColor = isGlobal ? Color.parse(colorRaw || [0, 0, 0, 1] as any).toArray() : [0, 0, 0, 1];
        const colorData = plot.colors.get();
        const opacity = opts.opacity ?? 1.0;

        const shape = opts.shape || 'circle';

        const parts: string[] = [];
        const n = Math.min(x.length, y.length);
        for (let i = 0; i < n; i++) {
            const tx = transformValue(x[i], rangeX.scale, rangeX.linearThresh);
            const ty = transformValue(y[i], rangeY.scale, rangeY.linearThresh);
            if (!isFinite(tx) || !isFinite(ty)) continue;
            const px = plotArea.plotLeft + ((tx - tMinX) / spanX) * plotArea.plotWidth;
            const py = plotArea.plotBottom - ((ty - tMinY) / spanY) * plotArea.plotHeight;
            if (!isFinite(px) || !isFinite(py)) continue;

            const sizeVal = sizeData && sizeData.length > i ? sizeData[i] : 1.0;
            const radius = sizeVal * globalSize;
            const color = this.resolveColorCss(
                colorData && colorData.length > i * 4
                    ? [colorData[i * 4 + 0], colorData[i * 4 + 1], colorData[i * 4 + 2], colorData[i * 4 + 3]]
                    : globalColor,
                opacity
            );

            const strokeWidth = opts.strokeWidth ?? 0;
            const strokeColor = strokeWidth > 0 ? this.resolveColorCss(opts.strokeColor ?? [0, 0, 0, 0], 1) : '';
            const stroke = strokeWidth > 0 ? ` stroke="${strokeColor}" stroke-width="${strokeWidth * dpr}"` : '';

            if (shape === 'square') {
                const size = radius * 2;
                parts.push(`<rect x="${px - radius}" y="${py - radius}" width="${size}" height="${size}" fill="${color}"${stroke} />`);
            } else if (shape === 'triangle') {
                const x0 = px;
                const y0 = py - radius;
                const x1 = px - radius;
                const y1 = py + radius;
                const x2 = px + radius;
                const y2 = py + radius;
                parts.push(`<path d="M ${x0} ${y0} L ${x1} ${y1} L ${x2} ${y2} Z" fill="${color}"${stroke}/>`);
            } else {
                parts.push(`<circle cx="${px}" cy="${py}" r="${radius}" fill="${color}"${stroke} />`);
            }
        }

        return parts.join('');
    }

    private getAxisRange(axis: Axis, dir: 'x' | 'y', secondary: boolean) {
        if (!secondary) {
            if (dir === 'x') {
                return { min: axis.limits.xmin.get(), max: axis.limits.xmax.get(), scale: axis.xScale as ScaleType, linearThresh: axis.xLinearThresh };
            }
            return { min: axis.limits.ymin.get(), max: axis.limits.ymax.get(), scale: axis.yScale as ScaleType, linearThresh: axis.yLinearThresh };
        }
        if (dir === 'x') {
            let min = axis.secondaryLimits.xmin.get();
            let max = axis.secondaryLimits.xmax.get();
            if (axis.secondaryX.enabled && axis.secondaryX.mode === 'linked' && axis.secondaryX.forward) {
                min = axis.secondaryX.forward(axis.limits.xmin.get());
                max = axis.secondaryX.forward(axis.limits.xmax.get());
            }
            return { min, max, scale: axis.secondaryX.scale as ScaleType, linearThresh: axis.secondaryX.linearThresh };
        }
        let min = axis.secondaryLimits.ymin.get();
        let max = axis.secondaryLimits.ymax.get();
        if (axis.secondaryY.enabled && axis.secondaryY.mode === 'linked' && axis.secondaryY.forward) {
            min = axis.secondaryY.forward(axis.limits.ymin.get());
            max = axis.secondaryY.forward(axis.limits.ymax.get());
        }
        return { min, max, scale: axis.secondaryY.scale as ScaleType, linearThresh: axis.secondaryY.linearThresh };
    }

    private resolveColorCss(color: number[] | string | Color, opacity: number) {
        const c = color instanceof Color
            ? color.toArray()
            : (typeof color === 'string' ? Color.parse(color).toArray() : color);
        const alpha = (c.length > 3 ? c[3] : 1) * opacity;
        return `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${alpha})`;
    }

    private buildSvgDefs(width: number, height: number): string {
        if (!this.vectorTraces) return '';
        const dpr = this.getExportPixelRatio(width);
        const defs: string[] = [];
        for (const axis of this.figure.axes) {
            const plot = this.getPlotArea(axis, width, height, dpr);
            const id = this.getClipId(axis);
            defs.push(`<clipPath id="${id}" clipPathUnits="userSpaceOnUse"><rect x="${plot.plotLeft}" y="${plot.plotTop}" width="${plot.plotWidth}" height="${plot.plotHeight}"/></clipPath>`);
        }
        if (defs.length === 0) return '';
        return `<defs>${defs.join('')}</defs>`;
    }

    private getClipId(axis: Axis) {
        return `clip-plot-${axis.id}`;
    }

    private clampExportSize(width: number, height: number) {
        const maxDim = this.figure.renderer?.device?.limits?.maxTextureDimension2D ?? 8192;
        const maxCurrent = Math.max(width, height);
        if (maxCurrent <= maxDim) return { width, height };
        const scale = maxDim / maxCurrent;
        const clamped = {
            width: Math.max(1, Math.floor(width * scale)),
            height: Math.max(1, Math.floor(height * scale))
        };
        log.warn(`Requested export ${width}x${height} exceeds GPU max ${maxDim}. Clamped to ${clamped.width}x${clamped.height}.`);
        return clamped;
    }

    private resolvePdfDimensions(width: number, height: number) {
        if (this.pdfOrientation === 'auto') {
            return { width, height };
        }
        if (this.pdfOrientation === 'portrait' && width > height) {
            return { width: height, height: width };
        }
        if (this.pdfOrientation === 'landscape' && height > width) {
            return { width: height, height: width };
        }
        return { width, height };
    }

    private capturePlotVisibility(axis: Axis): Map<string, boolean> {
        const vis = new Map<string, boolean>();
        for (const plot of axis.plots) {
            if (plot instanceof LinePlot || plot instanceof ScatterPlot) {
                const current = (plot as any).opts?.visible;
                vis.set(plot.id, current !== false);
            }
        }
        return vis;
    }

    private setPlotVisibility(axis: Axis, visible: boolean) {
        for (const plot of axis.plots) {
            if (plot instanceof LinePlot || plot instanceof ScatterPlot) {
                if (typeof (plot as any).setOpts === 'function') {
                    (plot as any).setOpts({ visible });
                } else if ((plot as any).opts) {
                    (plot as any).opts.visible = visible;
                }
            }
        }
    }

    private restorePlotVisibility(axis: Axis, snapshot: Map<string, boolean>) {
        for (const plot of axis.plots) {
            if (plot instanceof LinePlot || plot instanceof ScatterPlot) {
                const prev = snapshot.get(plot.id);
                if (prev !== undefined) {
                    if (typeof (plot as any).setOpts === 'function') {
                        (plot as any).setOpts({ visible: prev });
                    } else if ((plot as any).opts) {
                        (plot as any).opts.visible = prev;
                    }
                }
            }
        }
    }

    private prepareRasterState() {
        if (!this.vectorAxes && !this.vectorText && !this.vectorTraces) return null;
        const snapshots = this.figure.axes.map(axis => ({
            axis,
            theme: JSON.parse(JSON.stringify(axis.theme)),
            title: axis.title,
            xTitle: axis.xTitle,
            yTitle: axis.yTitle,
            plotVis: this.capturePlotVisibility(axis)
        }));

        for (const snap of snapshots) {
            const theme = snap.axis.theme;
            if (this.vectorAxes) {
                theme.xAxis.visible = false;
                theme.yAxis.visible = false;
                theme.outerBorder.visible = false;
                theme.innerBorder.visible = false;
                theme.ticks.major.visible = false;
                theme.ticks.minor.visible = false;
            }
            if (this.vectorText) {
                theme.labels.visible = false;
                theme.xLabels.visible = false;
                theme.yLabels.visible = false;
                snap.axis.title = '';
                snap.axis.xTitle = '';
                snap.axis.yTitle = '';
            }
            if (this.vectorTraces) {
                this.setPlotVisibility(snap.axis, false);
            }
            snap.axis.styleVersion.set(snap.axis.styleVersion.get() + 1);
        }

        return snapshots;
    }

    private restoreRasterState(snapshots: Array<{ axis: Axis; theme: any; title: string; xTitle: string; yTitle: string; plotVis: Map<string, boolean> }>) {
        for (const snap of snapshots) {
            snap.axis.theme = snap.theme;
            snap.axis.title = snap.title;
            snap.axis.xTitle = snap.xTitle;
            snap.axis.yTitle = snap.yTitle;
            this.restorePlotVisibility(snap.axis, snap.plotVis);
            snap.axis.styleVersion.set(snap.axis.styleVersion.get() + 1);
        }
    }
}
