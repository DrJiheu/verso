
import { Axis } from '../scene/axis';
import { LinePlot } from '../plots/lines';
import { ScatterPlot } from '../plots/scatter';
import { HeatmapPlot } from '../plots/heatmap';
import { ContourPlot } from '../plots/contour';
import { ContourfPlot } from '../plots/contourf';
import { DatashaderPlot } from '../plots/datashader';
import { Scatter3DPlot } from '../plots/scatter3d';
import { Line3DPlot } from '../plots/line3d';
import { Mesh3DPlot } from '../plots/mesh3d';
import { Volume3DPlot } from '../plots/volume3d';
import { IsoSurface3DPlot } from '../plots/isosurface3d';
import { createLogger } from '../core/log';

const log = createLogger('ItemSettingsPanel');

export class ItemSettingsPanel {
    private axis: Axis;
    private container: HTMLElement;
    private panel: HTMLElement | null = null;
    private currentCleanup?: () => void;

    constructor(axis: Axis, parent: HTMLElement) {
        this.axis = axis;
        this.container = parent;
    }

    public open(id: string, type: 'plot' | 'annotation' | 'axis') {
        // Cleaning up previous panel
        this.close();

        const panel = document.createElement('div');
        this.panel = panel;

        // Basic Styles
        Object.assign(panel.style, {
            position: 'absolute',
            top: '50px',
            right: '20px', // Position on right side of screen
            background: 'white',
            border: '1px solid #ccc',
            borderRadius: '4px',
            padding: '10px',
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
            zIndex: '1100', // Above Layer Panel
            minWidth: '240px',
            maxWidth: '300px',
            maxHeight: '80vh',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            fontFamily: 'Segoe UI, sans-serif'
        });

        // Header
        const name = this.getName(id, type);
        const header = document.createElement('div');
        header.textContent = `Settings: ${name}`;
        Object.assign(header.style, {
            fontWeight: 'bold',
            fontSize: '13px',
            borderBottom: '1px solid #eee',
            paddingBottom: '6px',
            marginBottom: '4px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center'
        });

        const closeBtn = document.createElement('button');
        closeBtn.innerHTML = '&times;';
        Object.assign(closeBtn.style, {
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontSize: '16px',
            fontWeight: 'bold',
            color: '#666'
        });
        closeBtn.onclick = () => this.close();
        header.appendChild(closeBtn);
        panel.appendChild(header);

        // Content
        try {
            if (type === 'plot') this.buildPlotSettings(panel, id);
            else if (type === 'annotation') this.buildAnnotationSettings(panel, id);
            else if (type === 'axis') this.buildAxisSettings(panel);
        } catch (e) {
            log.error('Failed to build settings:', e);
            const err = document.createElement('div');
            err.textContent = 'Error loading settings.';
            err.style.color = 'red';
            panel.appendChild(err);
        }

        this.container.appendChild(panel);
    }

    public close() {
        if (this.currentCleanup) {
            this.currentCleanup();
            this.currentCleanup = undefined;
        }
        if (this.panel) {
            this.panel.remove();
            this.panel = null;
        }
    }

    public dispose() {
        this.close();
    }

    private getName(id: string, type: string): string {
        if (type === 'axis') return 'Axis';
        if (type === 'plot') return this.axis.plots.find(p => p.id === id)?.name || id;
        const ann = this.axis.annotations?.getAnnotationById(id);
        if (ann) return `Annotation (${ann.type})`;
        return id;
    }

    // === Helpers ===

    private addHeader(panel: HTMLElement, text: string) {
        const h = document.createElement('div');
        h.textContent = text;
        Object.assign(h.style, {
            fontWeight: '600',
            fontSize: '11px',
            color: '#666',
            marginTop: '8px',
            marginBottom: '4px',
            borderBottom: '1px solid #f0f0f0'
        });
        panel.appendChild(h);
    }

    private addRow(panel: HTMLElement): HTMLElement {
        const row = document.createElement('div');
        Object.assign(row.style, {
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '12px',
            marginBottom: '4px'
        });
        panel.appendChild(row);
        return row;
    }

    private addInfo(panel: HTMLElement, label: string, value: string) {
        const row = this.addRow(panel);
        const lbl = document.createElement('span');
        lbl.textContent = label;
        const val = document.createElement('span');
        val.textContent = value;
        val.style.fontWeight = 'bold';
        row.appendChild(lbl);
        row.appendChild(val);
    }

    private addCheckbox(panel: HTMLElement, label: string, checked: boolean, onChange: (v: boolean) => void) {
        const row = this.addRow(panel);
        const lbl = document.createElement('label');
        lbl.textContent = label;
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = checked;
        input.onchange = () => onChange(input.checked);
        row.appendChild(lbl);
        row.appendChild(input);
        return input;
    }

    private addSlider(panel: HTMLElement, label: string, min: number, max: number, step: number, value: number, onChange: (v: number) => void) {
        const container = document.createElement('div');
        container.style.fontSize = '12px';
        container.style.marginBottom = '6px';

        const top = document.createElement('div');
        top.style.display = 'flex';
        top.style.justifyContent = 'space-between';

        const lbl = document.createElement('label');
        lbl.textContent = label;
        const valDisp = document.createElement('span');
        valDisp.textContent = value.toFixed(step < 0.1 ? 2 : 1);

        top.appendChild(lbl);
        top.appendChild(valDisp);
        container.appendChild(top);

        const input = document.createElement('input');
        input.type = 'range';
        input.min = min.toString();
        input.max = max.toString();
        input.step = step.toString();
        input.value = value.toString();
        input.style.width = '100%';
        input.oninput = () => {
            const v = parseFloat(input.value);
            valDisp.textContent = v.toFixed(step < 0.1 ? 2 : 1);
            onChange(v);
        };

        container.appendChild(input);
        panel.appendChild(container);
        return input;
    }

    private addColor(panel: HTMLElement, label: string, value: string, onChange: (v: string) => void) {
        const row = this.addRow(panel);
        const lbl = document.createElement('label');
        lbl.textContent = label;
        const input = document.createElement('input');
        input.type = 'color';
        let v = value;
        // Fix short hex or rgb
        if (v.startsWith('#') && v.length === 4) v = '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
        else if (v.startsWith('rgb')) {
            // quick generic fallback for demo
            const ctx = document.createElement('canvas').getContext('2d');
            if (ctx) { ctx.fillStyle = v; v = ctx.fillStyle; }
        }
        input.value = v.startsWith('#') ? v : '#000000';
        input.oninput = () => onChange(input.value);

        row.appendChild(lbl);
        row.appendChild(input);
        return input;
    }

    private addSelect(panel: HTMLElement, label: string, options: string[], value: string, onChange: (v: string) => void) {
        const row = this.addRow(panel);
        const lbl = document.createElement('label');
        lbl.textContent = label;
        const sel = document.createElement('select');
        options.forEach(o => {
            const opt = document.createElement('option');
            opt.value = o;
            opt.textContent = o;
            if (o === value) opt.selected = true;
            sel.appendChild(opt);
        });
        sel.onchange = () => onChange(sel.value);
        row.appendChild(lbl);
        row.appendChild(sel);
        return sel;
    }

    private addTextInput(panel: HTMLElement, label: string, value: string, placeholder: string, onChange: (v: string) => void) {
        const row = this.addRow(panel);
        const lbl = document.createElement('label');
        lbl.textContent = label;
        const input = document.createElement('input');
        input.type = 'text';
        input.value = value;
        input.placeholder = placeholder;
        input.style.width = '90px';
        input.onchange = () => onChange(input.value);
        row.appendChild(lbl);
        row.appendChild(input);
        return input;
    }

    private addOptionalNumber(panel: HTMLElement, label: string, value: number | undefined, onChange: (v: number | undefined) => void) {
        const text = value === undefined || !isFinite(value) ? '' : value.toString();
        return this.addTextInput(panel, label, text, 'auto', (v) => {
            const trimmed = v.trim();
            if (trimmed === '') {
                onChange(undefined);
                return;
            }
            const parsed = parseFloat(trimmed);
            if (isFinite(parsed)) {
                onChange(parsed);
            }
        });
    }

    private addNumber(panel: HTMLElement, label: string, value: number, step: number, onChange: (v: number) => void) {
        const row = this.addRow(panel);
        const lbl = document.createElement('label');
        lbl.textContent = label;
        const input = document.createElement('input');
        input.type = 'number';
        input.value = value.toString();
        input.step = step.toString();
        input.style.width = '60px';
        input.onchange = () => onChange(parseFloat(input.value));
        row.appendChild(lbl);
        row.appendChild(input);
        return input;
    }

    // === Builders ===

    private buildPlotSettings(panel: HTMLElement, id: string) {
        const plot = this.axis.plots.find(p => p.id === id) as any;
        if (!plot) return;

        const colormapOptions = ['viridis', 'turbo', 'plasma', 'magma', 'gray'];

        this.addCheckbox(panel, 'Visible', plot.opts.visible !== false, (v) => plot.setOpts({ visible: v }));
        this.addSlider(panel, 'Opacity', 0, 1, 0.1, plot.opts.opacity ?? 1, (v) => plot.setOpts({ opacity: v }));

        if (
            plot instanceof Scatter3DPlot
            || plot instanceof Line3DPlot
            || plot instanceof Mesh3DPlot
            || plot.type === 'scatter3d'
            || plot.type === 'line3d'
            || plot.type === 'mesh3d'
            || plot.type === 'surface3d'
        ) {
            this.build3DPlotSettings(panel, plot);
            return;
        }

        if (plot instanceof LinePlot || plot.type === 'line') {
            // Line Plot
            const c = plot.opts.color;
            const hex = Array.isArray(c) ? this.floatToHex(c) : '#0000ff'; // Handle array color
            this.addColor(panel, 'Color', hex, (v) => plot.setOpts({ color: this.hexToFloat(v) }));
            this.addSlider(panel, 'Width', 0.5, 10, 0.5, plot.opts.width || 1, (v) => plot.setOpts({ width: v }));

            // Child marker overlay (if present)
            const markerPlot = this.axis.plots.find(p => p.parentId === plot.id) as any;
            if (markerPlot && (markerPlot instanceof ScatterPlot || markerPlot.type === 'scatter')) {
                this.addHeader(panel, 'Markers');
                this.addCheckbox(panel, 'Show Markers', markerPlot.opts?.visible !== false, (v) => {
                    if (v) {
                        const rawSize = markerPlot.opts?.size;
                        // Recover from "size: 0" defaults so toggling visibility actually shows markers.
                        if (typeof rawSize === 'number' && rawSize <= 0) {
                            markerPlot.setOpts({ size: 5 });
                        }
                    }
                    markerPlot.setOpts({ visible: v });
                });

                const markerColor = markerPlot.opts?.color;
                if (Array.isArray(markerColor) && markerColor.length === 4) {
                    this.addColor(panel, 'Marker Color', this.floatToHex(markerColor), (v) => {
                        markerPlot.setOpts({ color: this.hexToFloat(v) });
                    });
                } else {
                    this.addHeader(panel, 'Marker Color is mapped');
                }

                const markerSize = markerPlot.opts?.size;
                if (typeof markerSize === 'number') {
                    this.addSlider(panel, 'Marker Size', 0, 20, 1, markerSize, (v) => {
                        markerPlot.setOpts({ size: v });
                        if (v <= 0) {
                            markerPlot.setOpts({ visible: false });
                        }
                    });
                } else {
                    this.addHeader(panel, 'Marker Size is mapped');
                    this.addSlider(panel, 'Marker Size Scale', 0.1, 5, 0.1, markerPlot.opts?.sizeScale || 1, (v) => {
                        markerPlot.setOpts({ sizeScale: v });
                    });
                }

                this.addSlider(panel, 'Marker Opacity', 0, 1, 0.1, markerPlot.opts?.opacity ?? 1, (v) => {
                    markerPlot.setOpts({ opacity: v });
                });
                this.addSelect(panel, 'Marker Shape', ['circle', 'square', 'triangle'], markerPlot.opts?.shape || 'circle', (v) => {
                    markerPlot.setOpts({ shape: v });
                });
            }
        }
        else if (plot instanceof ScatterPlot || plot.type === 'scatter') {
            // Scatter Plot
            this.addHeader(panel, 'Markers');
            this.addSlider(panel, 'Size Scale', 0.1, 5, 0.1, plot.opts.sizeScale || 1, (v) => plot.setOpts({ sizeScale: v }));
            this.addSelect(panel, 'Shape', ['circle', 'square', 'triangle', 'cross'], plot.opts.shape || 'circle', (v) => plot.setOpts({ shape: v }));

            // Color logic: if array, it's mapped. If single, we can edit.
            if (Array.isArray(plot.opts.color) && plot.opts.color.length === 4) {
                this.addColor(panel, 'Color', this.floatToHex(plot.opts.color), (v) => plot.setOpts({ color: this.hexToFloat(v) }));
            } else {
                this.addHeader(panel, 'Color is mapped per-point');
            }

            if (typeof plot.opts.size === 'number') {
                this.addSlider(panel, 'Base Size', 1, 20, 1, plot.opts.size, (v) => plot.setOpts({ size: v }));
            } else {
                this.addHeader(panel, 'Size is mapped per-point');
            }
        }
        else if (plot instanceof HeatmapPlot) {
            this.addHeader(panel, 'Heatmap');
            this.addSelect(panel, 'Colormap', colormapOptions, plot.opts.colormap || 'viridis', (v) => plot.setOpts({ colormap: v as any }));
            this.addSelect(panel, 'Interpolation', ['nearest', 'linear'], plot.opts.interpolation || 'nearest', (v) => plot.setOpts({ interpolation: v as any }));
            this.addSelect(panel, 'Origin', ['lower', 'upper'], plot.opts.origin || 'lower', (v) => plot.setOpts({ origin: v as any }));
            this.addOptionalNumber(panel, 'Vmin', plot.opts.vmin, (v) => plot.setOpts({ vmin: v }));
            this.addOptionalNumber(panel, 'Vmax', plot.opts.vmax, (v) => plot.setOpts({ vmax: v }));
            this.addNumber(panel, 'Width', plot.opts.width ?? 256, 1, (v) => plot.setOpts({ width: v }));
            this.addNumber(panel, 'Height', plot.opts.height ?? 256, 1, (v) => plot.setOpts({ height: v }));
        }
        else if (plot instanceof ContourfPlot) {
            this.addHeader(panel, 'Contourf');
            this.addSelect(panel, 'Colormap', colormapOptions, plot.opts.colormap || 'viridis', (v) => plot.setOpts({ colormap: v as any }));
            this.addSelect(panel, 'Interpolation', ['nearest', 'linear'], plot.opts.interpolation || 'nearest', (v) => plot.setOpts({ interpolation: v as any }));
            this.addSelect(panel, 'Origin', ['lower', 'upper'], plot.opts.origin || 'lower', (v) => plot.setOpts({ origin: v as any }));
            if (!Array.isArray(plot.opts.levels)) {
                this.addSlider(panel, 'Levels', 2, 30, 1, plot.opts.levels ?? 12, (v) => plot.setOpts({ levels: Math.round(v) }));
            } else {
                this.addHeader(panel, 'Levels are custom');
            }
            this.addTextInput(panel, 'Levels (comma)', Array.isArray(plot.opts.levels) ? plot.opts.levels.join(', ') : '', 'auto', (v) => {
                const trimmed = v.trim();
                if (!trimmed) {
                    plot.setOpts({ levels: 12 });
                    return;
                }
                const parts = trimmed.split(',').map(p => parseFloat(p.trim())).filter(n => isFinite(n));
                if (parts.length > 0) plot.setOpts({ levels: parts });
            });
            this.addOptionalNumber(panel, 'Vmin', plot.opts.vmin, (v) => plot.setOpts({ vmin: v }));
            this.addOptionalNumber(panel, 'Vmax', plot.opts.vmax, (v) => plot.setOpts({ vmax: v }));
            this.addNumber(panel, 'Width', plot.opts.width ?? 256, 1, (v) => plot.setOpts({ width: v }));
            this.addNumber(panel, 'Height', plot.opts.height ?? 256, 1, (v) => plot.setOpts({ height: v }));
        }
        else if (plot instanceof ContourPlot) {
            this.addHeader(panel, 'Contour');
            this.addSelect(panel, 'Colormap', colormapOptions, plot.opts.colormap || 'viridis', (v) => plot.setOpts({ colormap: v as any }));
            const color = plot.opts.color ? this.floatToHex(Array.isArray(plot.opts.color) ? plot.opts.color : this.hexToFloat('#000000')) : '#000000';
            this.addColor(panel, 'Override Color', color, (v) => plot.setOpts({ color: this.hexToFloat(v) }));
            if (!Array.isArray(plot.opts.levels)) {
                this.addSlider(panel, 'Levels', 2, 30, 1, plot.opts.levels ?? 10, (v) => plot.setOpts({ levels: Math.round(v) }));
            } else {
                this.addHeader(panel, 'Levels are custom');
            }
            this.addTextInput(panel, 'Levels (comma)', Array.isArray(plot.opts.levels) ? plot.opts.levels.join(', ') : '', 'auto', (v) => {
                const trimmed = v.trim();
                if (!trimmed) {
                    plot.setOpts({ levels: 10 });
                    return;
                }
                const parts = trimmed.split(',').map(p => parseFloat(p.trim())).filter(n => isFinite(n));
                if (parts.length > 0) plot.setOpts({ levels: parts });
            });
            this.addOptionalNumber(panel, 'Vmin', plot.opts.vmin, (v) => plot.setOpts({ vmin: v }));
            this.addOptionalNumber(panel, 'Vmax', plot.opts.vmax, (v) => plot.setOpts({ vmax: v }));
            this.addSlider(panel, 'Line Width', 0.5, 6, 0.5, plot.opts.lineWidth ?? 1.5, (v) => plot.setOpts({ lineWidth: v }));
            this.addSelect(panel, 'AA', ['off', 'smooth', 'analytic'], plot.opts.softAA === 'analytic' ? 'analytic' : (plot.opts.softAA === false ? 'off' : 'smooth'), (v) => {
                const val = v === 'off' ? false : (v === 'analytic' ? 'analytic' : true);
                plot.setOpts({ softAA: val });
            });
        }
        else if (plot instanceof DatashaderPlot) {
            this.addHeader(panel, 'Datashader');
            this.addSelect(panel, 'Colormap', colormapOptions, plot.opts.colormap || 'viridis', (v) => plot.setOpts({ colormap: v as any }));
            this.addSelect(panel, 'Normalize', ['linear', 'log'], plot.opts.normalize || 'linear', (v) => plot.setOpts({ normalize: v as any }));
            this.addSelect(panel, 'Aggregation', ['count', 'sum', 'mean', 'max'], plot.opts.aggregation || (plot.opts.weights ? 'sum' : 'count'), (v) => plot.setOpts({ aggregation: v as any }));
            this.addSelect(panel, 'Interpolation', ['nearest', 'linear'], plot.opts.interpolation || 'nearest', (v) => plot.setOpts({ interpolation: v as any }));
            this.addSelect(panel, 'Origin', ['lower', 'upper'], plot.opts.origin || 'lower', (v) => plot.setOpts({ origin: v as any }));
            this.addOptionalNumber(panel, 'Vmin', plot.opts.vmin, (v) => plot.setOpts({ vmin: v }));
            this.addOptionalNumber(panel, 'Vmax', plot.opts.vmax, (v) => plot.setOpts({ vmax: v }));
            this.addNumber(panel, 'Width', plot.opts.width ?? 256, 1, (v) => plot.setOpts({ width: v }));
            this.addNumber(panel, 'Height', plot.opts.height ?? 256, 1, (v) => plot.setOpts({ height: v }));
        }
    }

    private buildAnnotationSettings(panel: HTMLElement, id: string) {
        const ann = this.axis.annotations?.getAnnotationById(id);
        if (!ann) return;

        if (ann.type === 'text') {
            this.addHeader(panel, 'Text Style');
            this.addColor(panel, 'Color', ann.color || '#000000', (v) => this.axis.annotations?.updateText(id, { color: v }));
            this.addSlider(panel, 'Font Size', 8, 48, 1, parseInt(ann.fontSize || '11'), (v) => this.axis.annotations?.updateText(id, { fontSize: v + 'px' }));
            this.addSlider(panel, 'Text Opacity', 0, 1, 0.05, ann.opacity ?? 1, (v) => this.axis.annotations?.updateText(id, { opacity: v }));

            this.addHeader(panel, 'Background Box');
            this.addColor(panel, 'Bg Color', ann.bgColor || '#ffffff', (v) => this.axis.annotations?.updateText(id, { bgColor: v }));
            this.addSlider(panel, 'Background Opacity', 0, 1, 0.05, ann.bgOpacity ?? 0.8, (v) => this.axis.annotations?.updateText(id, { bgOpacity: v }));
            this.addColor(panel, 'Border Color', ann.borderColor || '#ccc', (v) => this.axis.annotations?.updateText(id, { borderColor: v }));
            this.addSlider(panel, 'Border Width', 0, 10, 1, ann.borderWidth ?? 1, (v) => this.axis.annotations?.updateText(id, { borderWidth: v }));
            const boxStyle = ann.boxStyle || 'square';
            const eligible = ['square', 'round', 'round4', 'circle'].includes(boxStyle);
            const enabled = ann.useAnalytic !== false;
            const label = eligible ? 'Analytic Box AA' : 'Analytic Box AA (not supported)';
            const toggle = this.addCheckbox(panel, label, eligible ? enabled : false, (v) => {
                this.axis.annotations?.updateText(id, { useAnalytic: v });
                this.axis.onRequestRender?.();
            });
            toggle.disabled = !eligible;

            if (ann.boxStyle) {
                this.addHeader(panel, 'Fancy Box Attributes');
                this.addSelect(panel, 'Style', ['square', 'circle', 'round', 'round4', 'larrow', 'rarrow', 'darrow', 'sawtooth', 'roundtooth'], ann.boxStyle, (v) => this.axis.annotations?.updateText(id, { boxStyle: v as any }));
                this.addSlider(panel, 'Padding', 0, 20, 1, parseInt(ann.padding || '4'), (v) => this.axis.annotations?.updateText(id, { padding: v + 'px' }));
            }

            this.addHeader(panel, 'Anti-Aliasing');
            this.addInfo(panel, 'Text', 'MSDF (analytic)');
            if (ann.boxStyle) {
                const eligible = ['square', 'round', 'round4', 'circle'].includes(ann.boxStyle);
                const enabled = ann.useAnalytic !== false;
                this.addInfo(panel, 'Box', eligible ? (enabled ? 'Analytic' : 'Raster (off)') : 'Raster');
                if (eligible) {
                    this.addCheckbox(panel, 'Analytic Box AA', enabled, (v) => {
                        this.axis.annotations?.updateText(id, { useAnalytic: v });
                        this.axis.onRequestRender?.();
                    });
                }
            } else {
                this.addInfo(panel, 'Box', 'None');
            }

            this.addHeader(panel, 'Position');
            const rangeX = this.axis.limits.xmax.get() - this.axis.limits.xmin.get();
            const rangeY = this.axis.limits.ymax.get() - this.axis.limits.ymin.get();
            this.addNumber(panel, 'X', ann.x, rangeX / 100, (v) => this.axis.annotations?.updateText(id, { x: v }));
            this.addNumber(panel, 'Y', ann.y, rangeY / 100, (v) => this.axis.annotations?.updateText(id, { y: v }));
        }
        else if (ann.type === 'line') {
            this.addHeader(panel, 'Line Style');
            this.addColor(panel, 'Color', ann.color || '#000000', (v) => this.axis.annotations?.updateLine(id, { color: v }));
            this.addSlider(panel, 'Width', 1, 20, 1, ann.width || 2, (v) => this.axis.annotations?.updateLine(id, { width: v }));
            this.addCheckbox(panel, 'Start Arrow', !!ann.arrowStart, (v) => this.axis.annotations?.updateLine(id, { arrowStart: v }));
            this.addCheckbox(panel, 'End Arrow', !!ann.arrowEnd, (v) => this.axis.annotations?.updateLine(id, { arrowEnd: v }));

            this.addHeader(panel, 'Coordinates');
            const rangeX = this.axis.limits.xmax.get() - this.axis.limits.xmin.get();
            this.addNumber(panel, 'X1', ann.x1, rangeX / 100, (v) => this.axis.annotations?.updateLine(id, { x1: v }));
            this.addNumber(panel, 'Y1', ann.y1, rangeX / 100, (v) => this.axis.annotations?.updateLine(id, { y1: v }));
            this.addNumber(panel, 'X2', ann.x2, rangeX / 100, (v) => this.axis.annotations?.updateLine(id, { x2: v }));
            this.addNumber(panel, 'Y2', ann.y2, rangeX / 100, (v) => this.axis.annotations?.updateLine(id, { y2: v }));
        }
        else if (ann.type === 'path') {
            this.addHeader(panel, 'Path Style');
            this.addColor(panel, 'Color', ann.color || '#0ea5e9', (v) => this.axis.annotations?.updatePath(id, { color: v }));
            this.addSlider(panel, 'Width', 1, 20, 1, ann.width ?? 2, (v) => this.axis.annotations?.updatePath(id, { width: v }));
            this.addSlider(panel, 'Opacity', 0, 1, 0.05, ann.opacity ?? 1, (v) => this.axis.annotations?.updatePath(id, { opacity: v }));
            this.addCheckbox(panel, 'Dashed', !!ann.dashed, (v) => this.axis.annotations?.updatePath(id, { dashed: v }));
            this.addCheckbox(panel, 'Closed', !!ann.closed, (v) => this.axis.annotations?.updatePath(id, { closed: v }));
            this.addCheckbox(panel, 'Smooth', !!ann.smooth, (v) => this.axis.annotations?.updatePath(id, { smooth: v }));
            this.addSlider(panel, 'Tension', 0, 1, 0.05, ann.smoothTension ?? 0.5, (v) => this.axis.annotations?.updatePath(id, { smoothTension: v }));

            this.addHeader(panel, 'Metadata');
            this.addInfo(panel, 'Reference', ann.ref || 'data');
            this.addInfo(panel, 'Points', `${ann.points.length}`);
        }
        else if (ann.type === 'band') {
            this.addHeader(panel, 'Band Style');
            this.addColor(panel, 'Color', ann.color || '#rgba(0,0,255,0.2)', (v) => this.axis.annotations?.updateBand(id, { color: v }));
            this.addSlider(panel, 'Opacity', 0, 1, 0.1, ann.opacity ?? 0.3, (v) => this.axis.annotations?.updateBand(id, { opacity: v }));

            this.addHeader(panel, 'Range');
            const range = ann.axis === 'x' ?
                (this.axis.limits.xmax.get() - this.axis.limits.xmin.get()) :
                (this.axis.limits.ymax.get() - this.axis.limits.ymin.get());
            this.addNumber(panel, 'Min', ann.min, range / 100, (v) => this.axis.annotations?.updateBand(id, { min: v }));
            this.addNumber(panel, 'Max', ann.max, range / 100, (v) => this.axis.annotations?.updateBand(id, { max: v }));
        }
        else if (ann.type === 'box') {
            const isInsetSourceBox = !!ann.insetId;
            this.addHeader(panel, isInsetSourceBox ? 'Source Box Style' : 'Box Style');
            this.addColor(panel, 'Fill', ann.color || 'rgba(0,120,255,0.1)', (v) => this.axis.annotations?.updateBox(id, { color: v }));
            this.addColor(panel, 'Border', ann.edgeColor || '#007bff', (v) => this.axis.annotations?.updateBox(id, { edgeColor: v }));
            this.addSlider(panel, 'Border Width', 0, 10, 1, parseFloat((ann.edgeWidth || 2).toString()), (v) => this.axis.annotations?.updateBox(id, { edgeWidth: v }));
            // Inset logic
            if (isInsetSourceBox && ann.insetId) {
                const inset = this.axis.annotations?.getInsetById(ann.insetId);
                this.addHeader(panel, 'Inset Link');
                this.addInfo(panel, 'Inset ID', ann.insetId);

                if (inset?.axis) {
                    const source = inset.sourceBoxId ? this.axis.annotations?.getAnnotationById(inset.sourceBoxId) : null;
                    if (source && source.type === 'box') {
                        this.addCheckbox(panel, 'Always Show Source Box', source.visible ?? false, (v) => {
                            this.axis.annotations?.updateBox(inset.sourceBoxId!, { visible: v });
                        });
                    }

                    this.addHeader(panel, 'Inset Position & Size');
                    const updateViewport = (partial: Partial<{ x: number; y: number; w: number; h: number }>) => {
                        const cur = inset.axis.viewport;
                        inset.axis.setOpts({
                            viewport: {
                                x: partial.x ?? cur.x,
                                y: partial.y ?? cur.y,
                                w: partial.w ?? cur.w,
                                h: partial.h ?? cur.h
                            }
                        });
                    };
                    this.addSlider(panel, 'Inset X', 0, 1, 0.01, inset.axis.viewport.x, (v) => updateViewport({ x: v }));
                    this.addSlider(panel, 'Inset Y', 0, 1, 0.01, inset.axis.viewport.y, (v) => updateViewport({ y: v }));
                    this.addSlider(panel, 'Inset Width', 0.05, 1, 0.01, inset.axis.viewport.w, (v) => updateViewport({ w: v }));
                    this.addSlider(panel, 'Inset Height', 0.05, 1, 0.01, inset.axis.viewport.h, (v) => updateViewport({ h: v }));

                    this.addHeader(panel, 'Inset Appearance');
                    this.addHeader(panel, 'Inset Titles');
                    this.addTextInput(panel, 'Inset Title', inset.axis.title || '', 'title', (v) => {
                        inset.axis.title = v;
                        inset.axis.onRequestRender?.();
                    });
                    this.addTextInput(panel, 'Inset X Label', inset.axis.xTitle || '', 'x label', (v) => {
                        inset.axis.xTitle = v;
                        inset.axis.onRequestRender?.();
                    });
                    this.addTextInput(panel, 'Inset Y Label', inset.axis.yTitle || '', 'y label', (v) => {
                        inset.axis.yTitle = v;
                        inset.axis.onRequestRender?.();
                    });

                    this.addHeader(panel, 'Inset Background');
                    const bg = inset.axis.backgroundColor || [1, 1, 1, 1];
                    this.addColor(panel, 'Inset Bg', this.floatToHex(bg), (v) => {
                        const old = inset.axis.backgroundColor || [1, 1, 1, 1];
                        const next = this.hexToFloat(v, old[3]);
                        inset.axis.setOpts({ backgroundColor: next });
                    });
                    this.addSlider(panel, 'Inset Bg Opacity', 0, 1, 0.05, bg[3], (v) => {
                        const old = inset.axis.backgroundColor || [1, 1, 1, 1];
                        inset.axis.setOpts({ backgroundColor: [old[0], old[1], old[2], v] });
                    });

                    const theme = inset.axis.theme;

                    this.addHeader(panel, 'Inset Frame');
                    const outerFrameColor = this.parseColorString(theme.outerBorder.color);
                    this.addCheckbox(panel, 'Outer Frame', theme.outerBorder.visible, (v) => {
                        inset.axis.setOpts({ theme: { outerBorder: { visible: v } } });
                    });
                    this.addColor(panel, 'Outer Color', outerFrameColor.hex, (v) => {
                        const current = this.parseColorString(inset.axis.theme.outerBorder.color);
                        inset.axis.setOpts({ theme: { outerBorder: { color: this.composeRgbaColor(v, current.alpha) } } });
                    });
                    this.addSlider(panel, 'Outer Opacity', 0, 1, 0.05, outerFrameColor.alpha, (v) => {
                        const current = this.parseColorString(inset.axis.theme.outerBorder.color);
                        inset.axis.setOpts({ theme: { outerBorder: { color: this.composeRgbaColor(current.hex, v) } } });
                    });
                    this.addSlider(panel, 'Outer Width', 0, 12, 0.5, theme.outerBorder.width, (v) => {
                        inset.axis.setOpts({ theme: { outerBorder: { width: v } } });
                    });

                    const innerFrameColor = this.parseColorString(theme.innerBorder.color);
                    this.addCheckbox(panel, 'Inner Frame', theme.innerBorder.visible, (v) => {
                        inset.axis.setOpts({ theme: { innerBorder: { visible: v } } });
                    });
                    this.addColor(panel, 'Inner Color', innerFrameColor.hex, (v) => {
                        const current = this.parseColorString(inset.axis.theme.innerBorder.color);
                        inset.axis.setOpts({ theme: { innerBorder: { color: this.composeRgbaColor(v, current.alpha) } } });
                    });
                    this.addSlider(panel, 'Inner Opacity', 0, 1, 0.05, innerFrameColor.alpha, (v) => {
                        const current = this.parseColorString(inset.axis.theme.innerBorder.color);
                        inset.axis.setOpts({ theme: { innerBorder: { color: this.composeRgbaColor(current.hex, v) } } });
                    });
                    this.addSlider(panel, 'Inner Width', 0, 12, 0.5, theme.innerBorder.width, (v) => {
                        inset.axis.setOpts({ theme: { innerBorder: { width: v } } });
                    });

                    this.addHeader(panel, 'Axis Lines');
                    const xAxisColor = this.parseColorString(theme.xAxis.color);
                    this.addCheckbox(panel, 'X Axis Line', theme.xAxis.visible, (v) => {
                        inset.axis.setOpts({ theme: { xAxis: { visible: v } } });
                    });
                    this.addColor(panel, 'X Axis Color', xAxisColor.hex, (v) => {
                        const current = this.parseColorString(inset.axis.theme.xAxis.color);
                        inset.axis.setOpts({ theme: { xAxis: { color: this.composeRgbaColor(v, current.alpha) } } });
                    });
                    this.addSlider(panel, 'X Axis Width', 0, 8, 0.5, theme.xAxis.width, (v) => {
                        inset.axis.setOpts({ theme: { xAxis: { width: v } } });
                    });

                    const yAxisColor = this.parseColorString(theme.yAxis.color);
                    this.addCheckbox(panel, 'Y Axis Line', theme.yAxis.visible, (v) => {
                        inset.axis.setOpts({ theme: { yAxis: { visible: v } } });
                    });
                    this.addColor(panel, 'Y Axis Color', yAxisColor.hex, (v) => {
                        const current = this.parseColorString(inset.axis.theme.yAxis.color);
                        inset.axis.setOpts({ theme: { yAxis: { color: this.composeRgbaColor(v, current.alpha) } } });
                    });
                    this.addSlider(panel, 'Y Axis Width', 0, 8, 0.5, theme.yAxis.width, (v) => {
                        inset.axis.setOpts({ theme: { yAxis: { width: v } } });
                    });

                    this.addHeader(panel, 'Grid');
                    const majorGridColor = this.parseColorString(theme.grid.major.color);
                    this.addCheckbox(panel, 'Grid Major', theme.grid.major.visible, (v) => {
                        inset.axis.setOpts({ theme: { grid: { major: { visible: v } } } });
                    });
                    this.addColor(panel, 'Grid Major Color', majorGridColor.hex, (v) => {
                        const current = this.parseColorString(inset.axis.theme.grid.major.color);
                        inset.axis.setOpts({ theme: { grid: { major: { color: this.composeRgbaColor(v, current.alpha) } } } });
                    });
                    this.addSlider(panel, 'Grid Major Opacity', 0, 1, 0.05, majorGridColor.alpha, (v) => {
                        const current = this.parseColorString(inset.axis.theme.grid.major.color);
                        inset.axis.setOpts({ theme: { grid: { major: { color: this.composeRgbaColor(current.hex, v) } } } });
                    });
                    this.addSlider(panel, 'Grid Major Width', 0, 6, 0.5, theme.grid.major.width, (v) => {
                        inset.axis.setOpts({ theme: { grid: { major: { width: v } } } });
                    });

                    const minorGridColor = this.parseColorString(theme.grid.minor.color);
                    this.addCheckbox(panel, 'Grid Minor', theme.grid.minor.visible, (v) => {
                        inset.axis.setOpts({ theme: { grid: { minor: { visible: v } } } });
                    });
                    this.addColor(panel, 'Grid Minor Color', minorGridColor.hex, (v) => {
                        const current = this.parseColorString(inset.axis.theme.grid.minor.color);
                        inset.axis.setOpts({ theme: { grid: { minor: { color: this.composeRgbaColor(v, current.alpha) } } } });
                    });
                    this.addSlider(panel, 'Grid Minor Opacity', 0, 1, 0.05, minorGridColor.alpha, (v) => {
                        const current = this.parseColorString(inset.axis.theme.grid.minor.color);
                        inset.axis.setOpts({ theme: { grid: { minor: { color: this.composeRgbaColor(current.hex, v) } } } });
                    });
                    this.addSlider(panel, 'Grid Minor Width', 0, 6, 0.5, theme.grid.minor.width, (v) => {
                        inset.axis.setOpts({ theme: { grid: { minor: { width: v } } } });
                    });

                    this.addHeader(panel, 'Ticks');
                    const majorTickColor = this.parseColorString(theme.ticks.major.color);
                    this.addCheckbox(panel, 'Major Ticks', theme.ticks.major.visible, (v) => {
                        inset.axis.setOpts({ theme: { ticks: { major: { visible: v } } } });
                    });
                    this.addColor(panel, 'Major Tick Color', majorTickColor.hex, (v) => {
                        const current = this.parseColorString(inset.axis.theme.ticks.major.color);
                        inset.axis.setOpts({ theme: { ticks: { major: { color: this.composeRgbaColor(v, current.alpha) } } } });
                    });
                    this.addSlider(panel, 'Major Tick Width', 0, 8, 0.5, theme.ticks.major.width, (v) => {
                        inset.axis.setOpts({ theme: { ticks: { major: { width: v } } } });
                    });
                    this.addSlider(panel, 'Major Tick Length', 0, 24, 1, theme.ticks.major.length, (v) => {
                        inset.axis.setOpts({ theme: { ticks: { major: { length: v } } } });
                    });
                    this.addSelect(panel, 'Major Tick Dir', ['out', 'in', 'center'], theme.ticks.major.direction, (v) => {
                        inset.axis.setOpts({ theme: { ticks: { major: { direction: v as 'in' | 'out' | 'center' } } } });
                    });

                    const minorTickColor = this.parseColorString(theme.ticks.minor.color);
                    this.addCheckbox(panel, 'Minor Ticks', theme.ticks.minor.visible, (v) => {
                        inset.axis.setOpts({ theme: { ticks: { minor: { visible: v } } } });
                    });
                    this.addColor(panel, 'Minor Tick Color', minorTickColor.hex, (v) => {
                        const current = this.parseColorString(inset.axis.theme.ticks.minor.color);
                        inset.axis.setOpts({ theme: { ticks: { minor: { color: this.composeRgbaColor(v, current.alpha) } } } });
                    });
                    this.addSlider(panel, 'Minor Tick Width', 0, 8, 0.5, theme.ticks.minor.width, (v) => {
                        inset.axis.setOpts({ theme: { ticks: { minor: { width: v } } } });
                    });
                    this.addSlider(panel, 'Minor Tick Length', 0, 16, 1, theme.ticks.minor.length, (v) => {
                        inset.axis.setOpts({ theme: { ticks: { minor: { length: v } } } });
                    });
                    this.addSelect(panel, 'Minor Tick Dir', ['out', 'in', 'center'], theme.ticks.minor.direction, (v) => {
                        inset.axis.setOpts({ theme: { ticks: { minor: { direction: v as 'in' | 'out' | 'center' } } } });
                    });

                    this.addHeader(panel, 'Tick Labels');
                    const xLabelColor = this.parseColorString(theme.xLabels.color);
                    this.addCheckbox(panel, 'X Tick Labels', theme.xLabels.visible, (v) => {
                        inset.axis.setOpts({ theme: { xLabels: { visible: v } } });
                    });
                    this.addColor(panel, 'X Label Color', xLabelColor.hex, (v) => {
                        const current = this.parseColorString(inset.axis.theme.xLabels.color);
                        inset.axis.setOpts({ theme: { xLabels: { color: this.composeRgbaColor(v, current.alpha) } } });
                    });
                    this.addSlider(panel, 'X Label Size', 8, 28, 1, theme.xLabels.fontSize, (v) => {
                        inset.axis.setOpts({ theme: { xLabels: { fontSize: v } } });
                    });
                    this.addSelect(panel, 'X Label Format', ['auto', 'sci', 'si', 'eng'], theme.xLabels.format ?? 'auto', (v) => {
                        inset.axis.setOpts({ theme: { xLabels: { format: v as 'auto' | 'sci' | 'si' | 'eng' } } });
                    });

                    const yLabelColor = this.parseColorString(theme.yLabels.color);
                    this.addCheckbox(panel, 'Y Tick Labels', theme.yLabels.visible, (v) => {
                        inset.axis.setOpts({ theme: { yLabels: { visible: v } } });
                    });
                    this.addColor(panel, 'Y Label Color', yLabelColor.hex, (v) => {
                        const current = this.parseColorString(inset.axis.theme.yLabels.color);
                        inset.axis.setOpts({ theme: { yLabels: { color: this.composeRgbaColor(v, current.alpha) } } });
                    });
                    this.addSlider(panel, 'Y Label Size', 8, 28, 1, theme.yLabels.fontSize, (v) => {
                        inset.axis.setOpts({ theme: { yLabels: { fontSize: v } } });
                    });
                    this.addSelect(panel, 'Y Label Format', ['auto', 'sci', 'si', 'eng'], theme.yLabels.format ?? 'auto', (v) => {
                        inset.axis.setOpts({ theme: { yLabels: { format: v as 'auto' | 'sci' | 'si' | 'eng' } } });
                    });
                }
            }
        }
    }

    private resolvePlotColor(input: unknown, fallback: string): { hex: string; alpha: number } {
        if (Array.isArray(input) && input.length >= 3) {
            const alpha = typeof input[3] === 'number' ? input[3] : 1;
            return { hex: this.floatToHex(input as number[]), alpha: this.clamp01(alpha) };
        }
        if (typeof input === 'string') {
            return this.parseColorString(input);
        }
        return this.parseColorString(fallback);
    }

    private build3DCameraSettings(panel: HTMLElement): void {
        const cam = this.axis.camera3D ?? this.axis.enable3D();
        const notify = () => {
            cam.version.set(cam.version.get() + 1);
            this.axis.onRequestRender?.();
        };

        this.addHeader(panel, '3D Camera');
        this.addSelect(panel, 'Projection', ['perspective', 'orthographic'], cam.projection, (v) => {
            cam.projection = v as 'perspective' | 'orthographic';
            notify();
        });
        this.addSlider(panel, 'Distance', 0.1, 250, 0.1, cam.distance, (v) => {
            cam.distance = Math.max(0.1, v);
            notify();
        });
        this.addSlider(panel, 'Yaw (deg)', -180, 180, 1, (cam.yaw * 180) / Math.PI, (v) => {
            cam.yaw = (v * Math.PI) / 180;
            notify();
        });
        this.addSlider(panel, 'Pitch (deg)', -89, 89, 1, (cam.pitch * 180) / Math.PI, (v) => {
            cam.pitch = (v * Math.PI) / 180;
            notify();
        });
        this.addSlider(panel, 'FOV', 10, 120, 1, cam.fovDeg, (v) => {
            cam.fovDeg = v;
            notify();
        });

        const row = this.addRow(panel);
        const label = document.createElement('label');
        label.textContent = 'Reset Camera';
        const btn = document.createElement('button');
        btn.textContent = 'Home';
        btn.onclick = () => {
            this.axis.enable3D({
                projection: 'perspective',
                target: [0, 0, 0],
                yaw: 0.75,
                pitch: 0.35,
                distance: 24,
                fovDeg: 45
            });
            this.axis.onRequestRender?.();
        };
        row.appendChild(label);
        row.appendChild(btn);
    }

    private build3DPlotSettings(panel: HTMLElement, plot: any): void {
        const color = this.resolvePlotColor(plot.opts?.color, '#4f46e5');
        this.addColor(panel, 'Color', color.hex, (v) => {
            plot.setOpts({ color: this.composeRgbaColor(v, color.alpha) });
        });
        this.addSlider(panel, 'Color Alpha', 0, 1, 0.05, color.alpha, (v) => {
            const current = this.resolvePlotColor(plot.opts?.color, color.hex);
            plot.setOpts({ color: this.composeRgbaColor(current.hex, v) });
        });

        if (plot instanceof Scatter3DPlot || plot instanceof Volume3DPlot || plot.type === 'scatter3d' || plot.type === 'volume3d') {
            this.addHeader(panel, '3D Markers');
            this.addSlider(panel, 'Size Scale', 0.1, 6, 0.1, plot.opts?.sizeScale ?? 1, (v) => {
                plot.setOpts({ sizeScale: v });
            });
            this.addNumber(panel, 'Decimate Stride', plot.opts?.decimateStride ?? 1, 1, (v) => {
                plot.setOpts({ decimateStride: Math.max(1, Math.floor(v)) });
            });
            this.addNumber(panel, 'Max Points', plot.opts?.maxPoints ?? 1000000, 1000, (v) => {
                plot.setOpts({ maxPoints: Math.max(1, Math.floor(v)) });
            });
            this.addSelect(panel, 'Shape', ['circle', 'square', 'triangle'], plot.opts?.shape ?? 'circle', (v) => {
                plot.setOpts({ shape: v });
            });
            this.addCheckbox(panel, 'Soft AA', plot.opts?.softAA !== false, (v) => {
                plot.setOpts({ softAA: v });
            });
        } else if (plot instanceof Line3DPlot || plot.type === 'line3d') {
            this.addHeader(panel, '3D Line');
            this.addNumber(panel, 'Decimate Stride', plot.opts?.decimateStride ?? 1, 1, (v) => {
                plot.setOpts({ decimateStride: Math.max(1, Math.floor(v)) });
            });
            this.addNumber(panel, 'Max Points', plot.opts?.maxPoints ?? 1000000, 1000, (v) => {
                plot.setOpts({ maxPoints: Math.max(2, Math.floor(v)) });
            });
        } else if (plot instanceof Mesh3DPlot || plot instanceof IsoSurface3DPlot || plot.type === 'mesh3d' || plot.type === 'surface3d' || plot.type === 'isosurface3d') {
            this.addHeader(panel, '3D Material');
            this.addSelect(panel, 'Shading', ['unlit', 'lambert', 'phong'], plot.opts?.shading ?? 'lambert', (v) => {
                plot.setOpts({ shading: v });
            });
            this.addSlider(panel, 'Shininess', 1, 128, 1, plot.opts?.shininess ?? 32, (v) => {
                plot.setOpts({ shininess: v });
            });
            this.addSlider(panel, 'Ambient', 0, 1, 0.05, plot.opts?.ambient ?? 0.2, (v) => {
                plot.setOpts({ ambient: v });
            });
            this.addSlider(panel, 'Point Light Intensity', 0, 8, 0.1, plot.opts?.pointLightIntensity ?? 0, (v) => {
                plot.setOpts({ pointLightIntensity: v });
            });
            this.addNumber(panel, 'Tri Decimate Stride', plot.opts?.decimateStride ?? 1, 1, (v) => {
                plot.setOpts({ decimateStride: Math.max(1, Math.floor(v)) });
            });
            this.addNumber(panel, 'Max Triangles', plot.opts?.maxTriangles ?? 500000, 1000, (v) => {
                plot.setOpts({ maxTriangles: Math.max(1, Math.floor(v)) });
            });
            const pointLight = Array.isArray(plot.opts?.pointLightPosition)
                ? plot.opts.pointLightPosition
                : [0, 0, 0];
            this.addNumber(panel, 'Point Light X', pointLight[0] ?? 0, 0.1, (v) => {
                const cur = Array.isArray(plot.opts?.pointLightPosition) ? plot.opts.pointLightPosition : [0, 0, 0];
                plot.setOpts({ pointLightPosition: [v, cur[1] ?? 0, cur[2] ?? 0] });
            });
            this.addNumber(panel, 'Point Light Y', pointLight[1] ?? 0, 0.1, (v) => {
                const cur = Array.isArray(plot.opts?.pointLightPosition) ? plot.opts.pointLightPosition : [0, 0, 0];
                plot.setOpts({ pointLightPosition: [cur[0] ?? 0, v, cur[2] ?? 0] });
            });
            this.addNumber(panel, 'Point Light Z', pointLight[2] ?? 0, 0.1, (v) => {
                const cur = Array.isArray(plot.opts?.pointLightPosition) ? plot.opts.pointLightPosition : [0, 0, 0];
                plot.setOpts({ pointLightPosition: [cur[0] ?? 0, cur[1] ?? 0, v] });
            });
            const pointColor = this.resolvePlotColor(plot.opts?.pointLightColor, '#ffffff');
            this.addColor(panel, 'Point Light Color', pointColor.hex, (v) => {
                plot.setOpts({ pointLightColor: this.composeRgbaColor(v, pointColor.alpha) });
            });
            this.addCheckbox(panel, 'Wireframe', plot.opts?.wireframe === true, (v) => {
                plot.setOpts({ wireframe: v });
            });
            const wireColor = this.resolvePlotColor(plot.opts?.wireColor, '#111827');
            this.addColor(panel, 'Wire Color', wireColor.hex, (v) => {
                plot.setOpts({ wireColor: this.composeRgbaColor(v, wireColor.alpha) });
            });
            this.addSlider(panel, 'Wire Alpha', 0, 1, 0.05, wireColor.alpha, (v) => {
                const current = this.resolvePlotColor(plot.opts?.wireColor, wireColor.hex);
                plot.setOpts({ wireColor: this.composeRgbaColor(current.hex, v) });
            });
        }

        this.build3DCameraSettings(panel);
    }

    private buildAxisSettings(panel: HTMLElement) {
        this.addHeader(panel, 'Axis Limits');
        const lim = this.axis.limits;
        const rangeX = lim.xmax.get() - lim.xmin.get();
        const rangeY = lim.ymax.get() - lim.ymin.get();

        this.addNumber(panel, 'X Min', lim.xmin.get(), rangeX / 100, (v) => lim.xmin.set(v));
        this.addNumber(panel, 'X Max', lim.xmax.get(), rangeX / 100, (v) => lim.xmax.set(v));
        this.addNumber(panel, 'Y Min', lim.ymin.get(), rangeY / 100, (v) => lim.ymin.set(v));
        this.addNumber(panel, 'Y Max', lim.ymax.get(), rangeY / 100, (v) => lim.ymax.set(v));

        this.addHeader(panel, 'Secondary Axes');
        this.addCheckbox(panel, 'Top Axis (Sec X)', this.axis.secondaryX.enabled, (v) => {
            this.axis.secondaryX.enabled = v;
            this.axis.styleVersion.set(this.axis.styleVersion.get() + 1);
        });
        this.addCheckbox(panel, 'Right Axis (Sec Y)', this.axis.secondaryY.enabled, (v) => {
            this.axis.secondaryY.enabled = v;
            this.axis.styleVersion.set(this.axis.styleVersion.get() + 1);
        });

        if (this.axis.is3D) {
            this.build3DCameraSettings(panel);
            this.addHeader(panel, '3D Axis Box');
            const box = this.axis.get3DAxisBoxOptions();
            this.addCheckbox(panel, 'Visible', box.visible, (v) => {
                this.axis.set3DAxisBoxOptions({ visible: v });
            });
            this.addCheckbox(panel, 'Spines', box.showSpines, (v) => {
                this.axis.set3DAxisBoxOptions({ showSpines: v });
            });
            this.addCheckbox(panel, 'Ticks', box.showTicks, (v) => {
                this.axis.set3DAxisBoxOptions({ showTicks: v });
            });
            this.addCheckbox(panel, 'Labels', box.showLabels, (v) => {
                this.axis.set3DAxisBoxOptions({ showLabels: v });
            });
            this.addCheckbox(panel, 'X Axis', box.xAxis, (v) => {
                this.axis.set3DAxisBoxOptions({ xAxis: v });
            });
            this.addCheckbox(panel, 'Y Axis', box.yAxis, (v) => {
                this.axis.set3DAxisBoxOptions({ yAxis: v });
            });
            this.addCheckbox(panel, 'Z Axis', box.zAxis, (v) => {
                this.axis.set3DAxisBoxOptions({ zAxis: v });
            });
            this.addSlider(panel, 'Tick Length', 0.005, 0.08, 0.001, box.tickLengthScale, (v) => {
                this.axis.set3DAxisBoxOptions({ tickLengthScale: v });
            });
            this.addSlider(panel, 'Label Scale', 0.6, 2.2, 0.05, box.labelScale, (v) => {
                this.axis.set3DAxisBoxOptions({ labelScale: v });
            });
            const color = this.resolvePlotColor(box.color, '#1f2937');
            this.addColor(panel, 'Box Color', color.hex, (v) => {
                this.axis.set3DAxisBoxOptions({ color: this.composeRgbaColor(v, color.alpha) });
            });
            this.addSlider(panel, 'Box Alpha', 0, 1, 0.05, color.alpha, (v) => {
                const current = this.resolvePlotColor(this.axis.get3DAxisBoxOptions().color, color.hex);
                this.axis.set3DAxisBoxOptions({ color: this.composeRgbaColor(current.hex, v) });
            });
            this.addTextInput(panel, 'Z Title', box.zTitle || 'Z', 'Z', (v) => {
                this.axis.set3DAxisBoxOptions({ zTitle: v.trim() || 'Z' });
            });
        }
    }

    // === Color Helpers ===

    private floatToHex(c: number[] | Float32Array): string {
        const r = Math.floor((c[0] || 0) * 255).toString(16).padStart(2, '0');
        const g = Math.floor((c[1] || 0) * 255).toString(16).padStart(2, '0');
        const b = Math.floor((c[2] || 0) * 255).toString(16).padStart(2, '0');
        // Ignore alpha for hex
        return '#' + r + g + b;
    }

    private clamp01(v: number): number {
        if (!Number.isFinite(v)) return 1;
        return Math.max(0, Math.min(1, v));
    }

    private parseColorString(input?: string): { hex: string; alpha: number } {
        const fallback = { hex: '#000000', alpha: 1 };
        if (!input) return fallback;
        const value = input.trim().toLowerCase();

        const shortHex = value.match(/^#([0-9a-f]{3})$/i);
        if (shortHex) {
            const s = shortHex[1];
            return { hex: `#${s[0]}${s[0]}${s[1]}${s[1]}${s[2]}${s[2]}`.toLowerCase(), alpha: 1 };
        }

        const fullHex = value.match(/^#([0-9a-f]{6})$/i);
        if (fullHex) {
            return { hex: `#${fullHex[1].toLowerCase()}`, alpha: 1 };
        }

        const fullHexAlpha = value.match(/^#([0-9a-f]{8})$/i);
        if (fullHexAlpha) {
            const h = fullHexAlpha[1].toLowerCase();
            const a = parseInt(h.slice(6, 8), 16) / 255;
            return { hex: `#${h.slice(0, 6)}`, alpha: this.clamp01(a) };
        }

        const rgb = value.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i);
        if (rgb) {
            const r = Math.max(0, Math.min(255, Math.round(parseFloat(rgb[1]))));
            const g = Math.max(0, Math.min(255, Math.round(parseFloat(rgb[2]))));
            const b = Math.max(0, Math.min(255, Math.round(parseFloat(rgb[3]))));
            const alpha = rgb[4] !== undefined ? this.clamp01(parseFloat(rgb[4])) : 1;
            const hex = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
            return { hex, alpha };
        }

        const ctx = document.createElement('canvas').getContext('2d');
        if (!ctx) return fallback;
        ctx.fillStyle = '#000000';
        ctx.fillStyle = value;
        const normalized = ctx.fillStyle;
        if (normalized.startsWith('#')) {
            return this.parseColorString(normalized);
        }
        return fallback;
    }

    private composeRgbaColor(hex: string, alpha: number): string {
        const raw = hex.trim().toLowerCase();
        const shortHex = raw.match(/^#([0-9a-f]{3})$/i);
        const full = shortHex
            ? `#${shortHex[1][0]}${shortHex[1][0]}${shortHex[1][1]}${shortHex[1][1]}${shortHex[1][2]}${shortHex[1][2]}`
            : raw;
        const fullHex = full.match(/^#([0-9a-f]{6})$/i);
        if (!fullHex) return `rgba(0, 0, 0, ${this.clamp01(alpha)})`;
        const h = fullHex[1];
        const r = parseInt(h.slice(0, 2), 16);
        const g = parseInt(h.slice(2, 4), 16);
        const b = parseInt(h.slice(4, 6), 16);
        return `rgba(${r}, ${g}, ${b}, ${this.clamp01(alpha)})`;
    }

    private hexToFloat(h: string, a: number = 1): number[] {
        const r = parseInt(h.slice(1, 3), 16) / 255;
        const g = parseInt(h.slice(3, 5), 16) / 255;
        const b = parseInt(h.slice(5, 7), 16) / 255;
        return [r, g, b, a];
    }
}
