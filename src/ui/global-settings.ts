
import type { Axis } from '../scene/axis';
import { getAaMode, setAaMode, setMsaaCount, getRequestedMsaaCount, type AAMode, getDebugConfig, setDebugConfig, getRenderConfig, setRenderConfig } from '../core/config';
import { attachLegendToAxis, attachColorbarToPlot, attachGpuLegendToAxis, attachGpuColorbarToPlot } from '../layout/plot_helpers';

export class GlobalSettingsPanel {
    private axis: Axis;
    private container: HTMLElement;
    private parent: HTMLElement;

    constructor(axis: Axis, parent: HTMLElement) {
        this.axis = axis;
        this.parent = parent;
        this.container = document.createElement('div');
        this.init();
    }

    private init() {
        this.container.style.position = 'absolute';
        this.container.style.top = '50px';
        this.container.style.left = '60px'; // Offset from Layer Panel
        this.container.style.background = 'white';
        this.container.style.padding = '10px';
        this.container.style.border = '1px solid #ccc';
        this.container.style.borderRadius = '4px';
        this.container.style.display = 'none';
        this.container.style.zIndex = '1002'; // Higher than Toolbar/Layers
        this.container.style.minWidth = '240px';
        this.container.style.boxShadow = '0 4px 12px rgba(0,0,0,0.15)';
        this.container.style.color = '#333';
        this.container.style.fontFamily = 'Segoe UI, Tahoma, Geneva, Verdana, sans-serif';
        // this.container.style.display = 'flex'; // REMOVED: Should be none initially
        this.container.style.flexDirection = 'column';
        this.container.style.gap = '8px';
        this.container.style.maxHeight = '80vh';
        this.container.style.overflowY = 'auto';

        // Header
        const header = document.createElement('div');
        header.textContent = 'Global Settings';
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
        close.onclick = () => this.toggle();
        header.appendChild(close);
        this.container.appendChild(header);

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

    // Helper to get hex from string (handles named colors poorly, but assumes generic usage)
    private colorToHex(color: string): string {
        if (!color) return '#000000';
        if (color.startsWith('#')) {
            const hex = color.slice(1);
            if (hex.length === 3) {
                return '#' + hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
            } else if (hex.length === 6) {
                return color;
            } else if (hex.length > 6) {
                return '#' + hex.slice(0, 6);
            }
        }
        if (color.startsWith('rgb')) {
            // Extract numbers from rgb(...) or rgba(...)
            const parts = color.match(/[\d.]+/g);
            if (parts && parts.length >= 3) {
                const r = parseInt(parts[0]);
                const g = parseInt(parts[1]);
                const b = parseInt(parts[2]);
                const toHex = (n: number) => {
                    const h = n.toString(16);
                    return h.length === 1 ? '0' + h : h;
                };
                return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
            }
        }
        // Very basic fallback
        return '#000000';
    }

    private parseAlpha(color: string): number {
        if (!color) return 1.0;
        // If #RRGGBBAA
        if (color.startsWith('#') && color.length === 9) {
            return parseInt(color.slice(7), 16) / 255;
        }
        // If rgba(...)
        if (color.startsWith('rgba')) {
            const parts = color.match(/[\d.]+/g);
            if (parts && parts.length === 4) return parseFloat(parts[3]);
        }
        return 1.0;
    }

    private setAlpha(baseColor: string, alpha: number): string {
        // Assume baseColor is hex for now from the picker, or existing rgba?
        let r = 0, g = 0, b = 0;
        if (baseColor.startsWith('#')) {
            const hex = baseColor.slice(1);
            if (hex.length === 6) {
                r = parseInt(hex.slice(0, 2), 16);
                g = parseInt(hex.slice(2, 4), 16);
                b = parseInt(hex.slice(4, 6), 16);
            } else if (hex.length === 3) {
                r = parseInt(hex[0] + hex[0], 16);
                g = parseInt(hex[1] + hex[1], 16);
                b = parseInt(hex[2] + hex[2], 16);
            } else if (hex.length === 8) { // RRGGBBAA
                r = parseInt(hex.slice(0, 2), 16);
                g = parseInt(hex.slice(2, 4), 16);
                b = parseInt(hex.slice(4, 6), 16);
                // Ignore old alpha, use new one
            }
        } else if (baseColor.startsWith('rgb')) {
            const parts = baseColor.match(/[\d.]+/g);
            if (parts && parts.length >= 3) {
                r = parseFloat(parts[0]);
                g = parseFloat(parts[1]);
                b = parseFloat(parts[2]);
            }
        } else {
            // Fallback for named colors or corrupt strings (default black)
            // Ideally we shouldn't get here if input behaves well.
        }

        return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`;
    }

    private requestUpdate() {
        this.axis.onRequestRender?.();
        this.axis.styleVersion.set(this.axis.styleVersion.get() + 1);
    }

    private floatToHex(c: number[] | Float32Array): string {
        const r = Math.floor((c[0] || 0) * 255).toString(16).padStart(2, '0');
        const g = Math.floor((c[1] || 0) * 255).toString(16).padStart(2, '0');
        const b = Math.floor((c[2] || 0) * 255).toString(16).padStart(2, '0');
        return '#' + r + g + b;
    }

    private hexToFloat(h: string, a: number = 1): number[] {
        const r = parseInt(h.slice(1, 3), 16) / 255;
        const g = parseInt(h.slice(3, 5), 16) / 255;
        const b = parseInt(h.slice(5, 7), 16) / 255;
        return [r, g, b, a];
    }

    private render() {
        while (this.container.children.length > 1) {
            this.container.lastChild?.remove();
        }

        // Shared Helpers - using GETTERS to grab fresh state
        const addColor = (label: string, getValue: () => string, onChange: (v: string) => void) => {
            const row = document.createElement('div');
            row.style.display = 'flex';
            row.style.justifyContent = 'space-between';
            row.style.fontSize = '12px';
            const lbl = document.createElement('label');
            lbl.textContent = label;

            const input = document.createElement('input');
            input.type = 'color';
            // Set initial value
            input.value = this.colorToHex(getValue());

            input.oninput = () => {
                // Read fresh value from model to get current alpha
                const currentVal = getValue();
                const currentAlpha = this.parseAlpha(currentVal);
                // Apply current alpha to new color
                const newColor = this.setAlpha(input.value, currentAlpha);
                onChange(newColor);
            };

            // To support external updates (if needed), we'd need to poll or observe.
            // For now, assume this panel drives changes. But we should update input if we re-render.

            row.appendChild(lbl);
            row.appendChild(input);
            this.container.appendChild(row);
        };

        const addOpacity = (label: string, getValue: () => string, onChange: (v: string) => void) => {
            const currentVal = getValue();
            const currentAlpha = this.parseAlpha(currentVal);

            const row = document.createElement('div');
            row.style.display = 'flex';
            row.style.flexDirection = 'column';
            row.style.fontSize = '12px';
            const top = document.createElement('div');
            top.style.display = 'flex';
            top.style.justifyContent = 'space-between';
            const lbl = document.createElement('label');
            lbl.textContent = label;
            const val = document.createElement('span');
            val.textContent = currentAlpha.toFixed(2);
            top.appendChild(lbl);
            top.appendChild(val);

            const input = document.createElement('input');
            input.type = 'range';
            input.min = '0';
            input.max = '1';
            input.step = '0.05';
            input.value = currentAlpha.toString();
            input.style.width = '100%';

            input.oninput = () => {
                const newAlpha = parseFloat(input.value);
                val.textContent = newAlpha.toFixed(2);

                const currentValNow = getValue();
                const newColor = this.setAlpha(currentValNow, newAlpha);
                onChange(newColor);
            };

            row.appendChild(top);
            row.appendChild(input);
            this.container.appendChild(row);
        };

        const addSlider = (label: string, min: number, max: number, step: number, getValue: () => number, onChange: (v: number) => void) => {
            const row = document.createElement('div');
            row.style.display = 'flex';
            row.style.flexDirection = 'column';
            row.style.fontSize = '12px';
            const top = document.createElement('div');
            top.style.display = 'flex';
            top.style.justifyContent = 'space-between';
            const lbl = document.createElement('label');
            lbl.textContent = label;

            const value = getValue();
            const val = document.createElement('span');
            val.textContent = value.toFixed(2);
            top.appendChild(lbl);
            top.appendChild(val);

            const input = document.createElement('input');
            input.type = 'range';
            input.min = min.toString();
            input.max = max.toString();
            input.step = step.toString();
            input.value = value.toString();
            input.style.width = '100%';

            input.oninput = () => {
                const v = parseFloat(input.value);
                val.textContent = v.toFixed(2);
                onChange(v);
            };
            row.appendChild(top);
            row.appendChild(input);
            this.container.appendChild(row);
        };

        const addCheckbox = (label: string, getValue: () => boolean, onChange: (v: boolean) => void) => {
            const row = document.createElement('div');
            row.style.display = 'flex';
            row.style.justifyContent = 'space-between';
            row.style.fontSize = '12px';
            const lbl = document.createElement('label');
            lbl.textContent = label;
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.checked = getValue();
            input.onchange = () => onChange(input.checked);
            row.appendChild(lbl);
            row.appendChild(input);
            this.container.appendChild(row);
        };

        const addNumberInput = (label: string, getValue: () => number, step: number, onChange: (v: number) => void) => {
            const row = document.createElement('div');
            row.style.display = 'flex';
            row.style.justifyContent = 'space-between';
            row.style.fontSize = '12px';
            const lbl = document.createElement('label');
            lbl.textContent = label;
            const input = document.createElement('input');
            input.type = 'number';
            input.step = step.toString();
            input.value = getValue().toString();
            input.style.width = '70px';
            input.onchange = () => onChange(parseFloat(input.value));
            row.appendChild(lbl);
            row.appendChild(input);
            this.container.appendChild(row);
        };

        const addTextInput = (label: string, getValue: () => string, onChange: (v: string) => void) => {
            const row = document.createElement('div');
            row.style.display = 'flex';
            row.style.justifyContent = 'space-between';
            row.style.fontSize = '12px';
            const lbl = document.createElement('label');
            lbl.textContent = label;
            const input = document.createElement('input');
            input.type = 'text';
            input.value = getValue();
            input.style.width = '140px';
            input.oninput = () => onChange(input.value);
            row.appendChild(lbl);
            row.appendChild(input);
            this.container.appendChild(row);
        };

        // Specific helper for Float32 color arrays (Plot Background)
        const addColorFloat = (label: string, getValue: () => number[], onChange: (v: number[]) => void) => {
            const row = document.createElement('div');
            row.style.display = 'flex';
            row.style.justifyContent = 'space-between';
            row.style.fontSize = '12px';
            const lbl = document.createElement('label');
            lbl.textContent = label;

            const input = document.createElement('input');
            input.type = 'color';
            const current = getValue();
            input.value = this.floatToHex(current);

            input.oninput = () => {
                const current = getValue();
                const currentAlpha = current[3] !== undefined ? current[3] : 1.0;
                const newColor = this.hexToFloat(input.value, currentAlpha);
                onChange(newColor);
            };
            row.appendChild(lbl);
            row.appendChild(input);
            this.container.appendChild(row);
        };

        const addOpacityFloat = (label: string, getValue: () => number[], onChange: (v: number[]) => void) => {
            const current = getValue();
            const currentAlpha = current[3] !== undefined ? current[3] : 1.0;

            const row = document.createElement('div');
            row.style.display = 'flex';
            row.style.flexDirection = 'column';
            row.style.fontSize = '12px';
            const top = document.createElement('div');
            top.style.display = 'flex';
            top.style.justifyContent = 'space-between';
            const lbl = document.createElement('label');
            lbl.textContent = label;
            const val = document.createElement('span');
            val.textContent = currentAlpha.toFixed(2);
            top.appendChild(lbl);
            top.appendChild(val);

            const input = document.createElement('input');
            input.type = 'range';
            input.min = '0';
            input.max = '1';
            input.step = '0.05';
            input.value = currentAlpha.toString();
            input.style.width = '100%';

            input.oninput = () => {
                const newAlpha = parseFloat(input.value);
                val.textContent = newAlpha.toFixed(2);

                const current = getValue();
                const newColor = [...current];
                newColor[3] = newAlpha;
                onChange(newColor);
            };

            row.appendChild(top);
            row.appendChild(input);
            this.container.appendChild(row);
        };

        const addHeader = (title: string) => {
            const h = document.createElement('div');
            h.textContent = title;
            h.style.fontWeight = 'bold';
            h.style.marginTop = '8px';
            h.style.marginBottom = '4px';
            h.style.fontSize = '12px';
            h.style.borderBottom = '1px solid #eee';
            this.container.appendChild(h);
        };

        const addSelector = (label: string, options: string[], getValue: () => string, onChange: (v: string) => void) => {
            const row = document.createElement('div');
            row.style.display = 'flex';
            row.style.justifyContent = 'space-between';
            row.style.fontSize = '12px';
            const lbl = document.createElement('label');
            lbl.textContent = label;

            const select = document.createElement('select');
            select.style.fontSize = '11px';
            options.forEach(opt => {
                const o = document.createElement('option');
                o.value = opt;
                o.text = opt.toUpperCase();
                select.appendChild(o);
            });
            select.value = getValue();
            select.onchange = () => onChange(select.value);

            row.appendChild(lbl);
            row.appendChild(select);
            this.container.appendChild(row);
        };

        const addFontSelect = (label: string, getValue: () => string, onChange: (v: string) => void) => {
            const fonts = [
                'Inter',
                'Roboto',
                'sans-serif'
            ];
            const current = getValue() || 'sans-serif';
            if (!fonts.includes(current)) fonts.unshift(current);

            const row = document.createElement('div');
            row.style.display = 'flex';
            row.style.justifyContent = 'space-between';
            row.style.fontSize = '12px';
            const lbl = document.createElement('label');
            lbl.textContent = label;

            const select = document.createElement('select');
            select.style.fontSize = '11px';
            fonts.forEach(opt => {
                const o = document.createElement('option');
                o.value = opt;
                o.text = opt;
                select.appendChild(o);
            });
            select.value = current;
            select.onchange = () => onChange(select.value);

            row.appendChild(lbl);
            row.appendChild(select);
            this.container.appendChild(row);
        };

        const addSelectRow = (label: string, options: { value: string; label: string }[], getValue: () => string, onChange: (v: string) => void) => {
            const row = document.createElement('div');
            row.style.display = 'flex';
            row.style.justifyContent = 'space-between';
            row.style.fontSize = '12px';
            const lbl = document.createElement('label');
            lbl.textContent = label;

            const select = document.createElement('select');
            select.style.fontSize = '11px';
            options.forEach(opt => {
                const o = document.createElement('option');
                o.value = opt.value;
                o.text = opt.label;
                select.appendChild(o);
            });
            select.value = getValue();
            select.onchange = () => onChange(select.value);

            row.appendChild(lbl);
            row.appendChild(select);
            this.container.appendChild(row);
        };

        addHeader('Performance');
        addSelector('Antialiasing', ['none', 'msaa4', 'msaa8', 'fxaa', 'smaa', 'combined'], () => {
            const mode = getAaMode();
            if (mode === 'msaa') return getRequestedMsaaCount() >= 8 ? 'msaa8' : 'msaa4';
            return mode;
        }, (v) => {
            if (v === 'msaa8') {
                setMsaaCount(8);
            } else if (v === 'msaa4') {
                setMsaaCount(4);
            } else {
                setAaMode(v as AAMode);
            }
            this.requestUpdate();
        });

        addCheckbox('Pixel Snap', () => getRenderConfig().pixelSnap, (v) => {
            setRenderConfig({ pixelSnap: v });
            this.requestUpdate();
        });

        addCheckbox('Adaptive DPR', () => getRenderConfig().adaptiveDpr, (v) => {
            setRenderConfig({ adaptiveDpr: v });
            this.axis.figure?.resize();
            this.requestUpdate();
        });

        addNumberInput('Min DPR', () => getRenderConfig().minDevicePixelRatio, 0.25, (v) => {
            setRenderConfig({ minDevicePixelRatio: v });
            this.axis.figure?.resize();
            this.requestUpdate();
        });

        addNumberInput('Max DPR', () => getRenderConfig().maxDevicePixelRatio, 0.25, (v) => {
            setRenderConfig({ maxDevicePixelRatio: v });
            this.axis.figure?.resize();
            this.requestUpdate();
        });

        addHeader('Overlays');
        const overlayState = (this.axis as any)._overlayState ?? ((this.axis as any)._overlayState = {
            domLegend: undefined,
            gpuLegend: undefined,
            domColorbar: undefined,
            gpuColorbar: undefined,
            colorbarPlotId: undefined
        });

        const resolveColorPlots = () => {
            return this.axis.plots.filter((p: any) => typeof p.getColorRange === 'function' || p?.opts?.colormap);
        };

        const colorPlots = resolveColorPlots();
        if (colorPlots.length > 0) {
            const options = colorPlots.map((p: any) => ({
                value: p.id,
                label: p.name || p.opts?.name || p.id
            }));
            if (!overlayState.colorbarPlotId) overlayState.colorbarPlotId = options[0].value;
            addSelectRow('Colorbar Plot', options, () => overlayState.colorbarPlotId, (v) => {
                overlayState.colorbarPlotId = v;
                const plot = colorPlots.find((p: any) => p.id === v) || colorPlots[0];
                if (overlayState.domColorbar) {
                    overlayState.domColorbar.dispose();
                    overlayState.domColorbar = attachColorbarToPlot(this.axis, plot, this.parent);
                }
                if (overlayState.gpuColorbar) {
                    overlayState.gpuColorbar.dispose();
                    overlayState.gpuColorbar = attachGpuColorbarToPlot(this.axis, plot, this.parent);
                }
            });
        }

        addCheckbox('Legend (DOM)', () => !!overlayState.domLegend, (v) => {
            if (v && !overlayState.domLegend) {
                overlayState.domLegend = attachLegendToAxis(this.axis, this.parent, { position: 'top-right' });
            } else if (!v && overlayState.domLegend) {
                overlayState.domLegend.dispose();
                overlayState.domLegend = undefined;
            }
        });
        addCheckbox('Legend (GPU)', () => !!overlayState.gpuLegend, (v) => {
            if (v && !overlayState.gpuLegend) {
                overlayState.gpuLegend = attachGpuLegendToAxis(this.axis, this.parent, { position: 'top-right' });
            } else if (!v && overlayState.gpuLegend) {
                overlayState.gpuLegend.dispose();
                overlayState.gpuLegend = undefined;
            }
        });

        addCheckbox('Colorbar (DOM)', () => !!overlayState.domColorbar, (v) => {
            if (colorPlots.length === 0) return;
            const plot = colorPlots.find((p: any) => p.id === overlayState.colorbarPlotId) || colorPlots[0];
            if (v && !overlayState.domColorbar) {
                overlayState.domColorbar = attachColorbarToPlot(this.axis, plot, this.parent, { position: 'right' });
            } else if (!v && overlayState.domColorbar) {
                overlayState.domColorbar.dispose();
                overlayState.domColorbar = undefined;
            }
        });
        addCheckbox('Colorbar (GPU)', () => !!overlayState.gpuColorbar, (v) => {
            if (colorPlots.length === 0) return;
            const plot = colorPlots.find((p: any) => p.id === overlayState.colorbarPlotId) || colorPlots[0];
            if (v && !overlayState.gpuColorbar) {
                overlayState.gpuColorbar = attachGpuColorbarToPlot(this.axis, plot, this.parent, { position: 'right' });
            } else if (!v && overlayState.gpuColorbar) {
                overlayState.gpuColorbar.dispose();
                overlayState.gpuColorbar = undefined;
            }
        });

        // LOD Toggle
        // Find first plot that supports LOD
        const findLODPlot = () => this.axis.plots.find(p => (p as any).opts?.lod !== undefined);
        const lodPlot = findLODPlot();

        if (lodPlot) {
            addCheckbox('Enable LOD', () => (lodPlot as any).opts.lod ?? false, (v) => {
                (lodPlot as any).setOpts({ lod: v });
                this.requestUpdate();
                this.render(); // Re-render to show/hide slider
            });

            // Optional: Resolution Slider
            if ((lodPlot as any).opts.lod) {
                addSlider('LOD Pixel Res', 0.5, 10, 0.5, () => (lodPlot as any).opts.lodResolution ?? 2.0, (v) => {
                    (lodPlot as any).setOpts({ lodResolution: v });
                    this.requestUpdate();
                });
            }
        }

        addHeader('Interaction');
        const interaction = (this.axis as any).figure?.interaction;
        const fig = (this.axis as any).figure;
        if (interaction?.setCrosshairEnabled) {
            addCheckbox('Crosshair', () => interaction.getCrosshairEnabled?.() ?? false, (v) => {
                interaction.setCrosshairEnabled(v);
            });
        }
        if (interaction?.setTooltipEnabled) {
            addCheckbox('Hover Tooltip', () => interaction.getTooltipEnabled?.() ?? false, (v) => {
                interaction.setTooltipEnabled(v);
            });
        }
        if (interaction?.setSelectionEnabled) {
            addCheckbox('Selection (Pin)', () => interaction.getSelectionEnabled?.() ?? false, (v) => {
                interaction.setSelectionEnabled(v);
            });
        }
        if (interaction?.setSliceMode) {
            addCheckbox('Slice X', () => interaction.getSliceMode?.() === 'x', (v) => {
                if (v) interaction.setTool('SliceX');
                else interaction.setSliceMode('none');
            });
            addCheckbox('Slice Y', () => interaction.getSliceMode?.() === 'y', (v) => {
                if (v) interaction.setTool('SliceY');
                else interaction.setSliceMode('none');
            });
        }

        if (fig?.axes && fig.axes.length > 1) {
            addHeader('Axis Linking');
            addCheckbox('Link X', () => (fig as any)._linkState?.x ?? false, (v) => {
                if (!(fig as any)._linkState) (fig as any)._linkState = { x: false, y: false, disposer: null };
                const state = (fig as any)._linkState;
                state.x = v;
                state.disposer?.();
                if (state.x || state.y) {
                    state.disposer = fig.linkAxes(fig.axes, { x: state.x, y: state.y });
                }
            });
            addCheckbox('Link Y', () => (fig as any)._linkState?.y ?? false, (v) => {
                if (!(fig as any)._linkState) (fig as any)._linkState = { x: false, y: false, disposer: null };
                const state = (fig as any)._linkState;
                state.y = v;
                state.disposer?.();
                if (state.x || state.y) {
                    state.disposer = fig.linkAxes(fig.axes, { x: state.x, y: state.y });
                }
            });
        }

        addHeader('Debug');
        addCheckbox('GPU Validation', () => getDebugConfig().validation, (v) => {
            setDebugConfig({ validation: v });
        });
        addCheckbox('GPU Labels', () => getDebugConfig().labels, (v) => {
            setDebugConfig({ labels: v });
        });
        addSelector('Log Level', ['silent', 'error', 'warn', 'info', 'debug'], () => getDebugConfig().logLevel, (v) => {
            setDebugConfig({ logLevel: v as any });
        });

        addHeader('Axis Scales');
        addSelector('X Scale', ['linear', 'log', 'symlog'], () => this.axis.xScale, (v) => {
            this.axis.setOpts({ xScale: v as any });
            this.requestUpdate();
            this.render(); // Re-render to show/hide threshold
        });
        if (this.axis.xScale === 'symlog') {
            addSlider('X LinThresh', 0.1, 100, 0.1, () => this.axis.xLinearThresh, (v) => {
                this.axis.setOpts({ xLinearThresh: v });
                this.requestUpdate();
            });
        }
        addSelector('Y Scale', ['linear', 'log', 'symlog'], () => this.axis.yScale, (v) => {
            this.axis.setOpts({ yScale: v as any });
            this.requestUpdate();
            this.render();
        });
        if (this.axis.yScale === 'symlog') {
            addSlider('Y LinThresh', 0.1, 100, 0.1, () => this.axis.yLinearThresh, (v) => {
                this.axis.setOpts({ yLinearThresh: v });
                this.requestUpdate();
            });
        }

        addHeader('Axis Titles');
        addTextInput('Title', () => this.axis.title || '', (v) => {
            this.axis.title = v;
            this.requestUpdate();
        });
        addTextInput('X Label', () => this.axis.xTitle || '', (v) => {
            this.axis.xTitle = v;
            this.requestUpdate();
        });
        addTextInput('Y Label', () => this.axis.yTitle || '', (v) => {
            this.axis.yTitle = v;
            this.requestUpdate();
        });

        addHeader('Plot Background');

        addCheckbox('Visible', () => this.axis.backgroundVisible, (v) => {
            this.axis.backgroundVisible = v;
            this.requestUpdate();
        });

        // Always show these
        addColorFloat('Color', () => this.axis.backgroundColor, (v) => {
            this.axis.backgroundColor = v;
            this.requestUpdate();
        });
        addOpacityFloat('Opacity', () => this.axis.backgroundColor, (v) => {
            this.axis.backgroundColor = v;
            this.requestUpdate();
        });

        addHeader('Layout (Margins)');
        addSlider('Top', 0, 200, 1, () => this.axis.margins.top, (v) => {
            this.axis.margins.top = v;
            this.requestUpdate();
        });
        addSlider('Bottom', 0, 200, 1, () => this.axis.margins.bottom, (v) => {
            this.axis.margins.bottom = v;
            this.requestUpdate();
        });
        addSlider('Left', 0, 200, 1, () => this.axis.margins.left, (v) => {
            this.axis.margins.left = v;
            this.requestUpdate();
        });
        addSlider('Right', 0, 200, 1, () => this.axis.margins.right, (v) => {
            this.axis.margins.right = v;
            this.requestUpdate();
        });


        const theme = this.axis.theme;
        if (theme) {
            // Initialize distinct label themes if missing
            if (!theme.xLabels) theme.xLabels = { ...theme.labels };
            if (!theme.yLabels) theme.yLabels = { ...theme.labels };

            if (theme.grid?.major) {
                addHeader('Grid');
                addCheckbox('Show Grid', () => theme.grid.major.visible, (v) => {
                    theme.grid.major.visible = v;
                    this.requestUpdate();
                });
                addColor('Color', () => theme.grid.major.color, (v) => {
                    theme.grid.major.color = v;
                    this.requestUpdate();
                });
                addOpacity('Opacity', () => theme.grid.major.color, (v) => {
                    theme.grid.major.color = v;
                    this.requestUpdate();
                });
                addSlider('Width', 0.5, 4, 0.5, () => theme.grid.major.width, (v) => {
                    theme.grid.major.width = v;
                    this.requestUpdate();
                });
                if (theme.grid.minor) {
                    addCheckbox('Minor Grid', () => theme.grid.minor.visible, (v) => {
                        theme.grid.minor.visible = v;
                        this.requestUpdate();
                    });
                    addColor('Minor Color', () => theme.grid.minor.color, (v) => {
                        theme.grid.minor.color = v;
                        this.requestUpdate();
                    });
                    addOpacity('Minor Opacity', () => theme.grid.minor.color, (v) => {
                        theme.grid.minor.color = v;
                        this.requestUpdate();
                    });
                    addSlider('Minor Width', 0.5, 3, 0.5, () => theme.grid.minor.width, (v) => {
                        theme.grid.minor.width = v;
                        this.requestUpdate();
                    });
                }
            }

            if (theme.xAxis) {
                addHeader('X Axis Line');
                addCheckbox('Visible', () => theme.xAxis.visible, (v) => {
                    theme.xAxis.visible = v;
                    this.requestUpdate();
                });
                addColor('Color', () => theme.xAxis.color, (v) => {
                    theme.xAxis.color = v;
                    this.requestUpdate();
                });
                addOpacity('Opacity', () => theme.xAxis.color, (v) => {
                    theme.xAxis.color = v;
                    this.requestUpdate();
                });
                addSlider('Width', 0.5, 6, 0.5, () => theme.xAxis.width, (v) => {
                    theme.xAxis.width = v;
                    this.requestUpdate();
                });
            }

            if (theme.yAxis) {
                addHeader('Y Axis Line');
                addCheckbox('Visible', () => theme.yAxis.visible, (v) => {
                    theme.yAxis.visible = v;
                    this.requestUpdate();
                });
                addColor('Color', () => theme.yAxis.color, (v) => {
                    theme.yAxis.color = v;
                    this.requestUpdate();
                });
                addOpacity('Opacity', () => theme.yAxis.color, (v) => {
                    theme.yAxis.color = v;
                    this.requestUpdate();
                });
                addSlider('Width', 0.5, 6, 0.5, () => theme.yAxis.width, (v) => {
                    theme.yAxis.width = v;
                    this.requestUpdate();
                });
            }

            if (theme.ticks?.major) {
                addHeader('Major Ticks');
                addCheckbox('Visible', () => theme.ticks.major.visible, (v) => {
                    theme.ticks.major.visible = v;
                    this.requestUpdate();
                });
                addColor('Color', () => theme.ticks.major.color, (v) => {
                    theme.ticks.major.color = v;
                    this.requestUpdate();
                });
                addOpacity('Opacity', () => theme.ticks.major.color, (v) => {
                    theme.ticks.major.color = v;
                    this.requestUpdate();
                });
                addSlider('Length', 2, 20, 1, () => theme.ticks.major.length, (v) => {
                    theme.ticks.major.length = v;
                    this.requestUpdate();
                });
                addSlider('Width', 0.5, 6, 0.5, () => theme.ticks.major.width, (v) => {
                    theme.ticks.major.width = v;
                    this.requestUpdate();
                });
                addSelector('Direction', ['in', 'out', 'center'], () => theme.ticks.major.direction, (v) => {
                    theme.ticks.major.direction = v as any;
                    this.requestUpdate();
                });
            }

            if (theme.ticks?.minor) {
                addHeader('Minor Ticks');
                addCheckbox('Visible', () => theme.ticks.minor.visible, (v) => {
                    theme.ticks.minor.visible = v;
                    this.requestUpdate();
                });
                addColor('Color', () => theme.ticks.minor.color, (v) => {
                    theme.ticks.minor.color = v;
                    this.requestUpdate();
                });
                addOpacity('Opacity', () => theme.ticks.minor.color, (v) => {
                    theme.ticks.minor.color = v;
                    this.requestUpdate();
                });
                addSlider('Length', 1, 12, 1, () => theme.ticks.minor.length, (v) => {
                    theme.ticks.minor.length = v;
                    this.requestUpdate();
                });
                addSlider('Width', 0.5, 4, 0.5, () => theme.ticks.minor.width, (v) => {
                    theme.ticks.minor.width = v;
                    this.requestUpdate();
                });
                addSelector('Direction', ['in', 'out', 'center'], () => theme.ticks.minor.direction, (v) => {
                    theme.ticks.minor.direction = v as any;
                    this.requestUpdate();
                });
            }

            addHeader('X Axis Labels');
            addCheckbox('Visible', () => theme.xLabels.visible, (v) => {
                theme.xLabels.visible = v;
                this.requestUpdate();
            });
            addColor('Color', () => theme.xLabels.color, (v) => {
                theme.xLabels.color = v;
                this.requestUpdate();
            });
            addOpacity('Opacity', () => theme.xLabels.color, (v) => {
                theme.xLabels.color = v;
                this.requestUpdate();
            });
            addSlider('Size', 8, 24, 1, () => theme.xLabels.fontSize, (v) => {
                theme.xLabels.fontSize = v;
                this.requestUpdate();
            });
            addSlider('Padding', 0, 20, 1, () => theme.xLabels.padding ?? 5, (v) => {
                theme.xLabels.padding = v;
                this.requestUpdate();
            });
            addFontSelect('Font', () => theme.xLabels.fontFamily || 'sans-serif', (v) => {
                theme.xLabels.fontFamily = v || 'sans-serif';
                this.requestUpdate();
            });
            addSelector('Format', ['auto', 'sci', 'si', 'eng'], () => theme.xLabels.format ?? 'auto', (v) => {
                theme.xLabels.format = v as any;
                this.requestUpdate();
            });
            addNumberInput('Precision (-1=auto)', () => Number.isFinite(theme.xLabels.precision as number) ? (theme.xLabels.precision as number) : -1, 1, (v) => {
                theme.xLabels.precision = v >= 0 ? Math.floor(v) : undefined;
                this.requestUpdate();
            });

            addHeader('Y Axis Labels');
            addCheckbox('Visible', () => theme.yLabels.visible, (v) => {
                theme.yLabels.visible = v;
                this.requestUpdate();
            });
            addColor('Color', () => theme.yLabels.color, (v) => {
                theme.yLabels.color = v;
                this.requestUpdate();
            });
            addOpacity('Opacity', () => theme.yLabels.color, (v) => {
                theme.yLabels.color = v;
                this.requestUpdate();
            });
            addSlider('Size', 8, 24, 1, () => theme.yLabels.fontSize, (v) => {
                theme.yLabels.fontSize = v;
                this.requestUpdate();
            });
            addSlider('Padding', 0, 20, 1, () => theme.yLabels.padding ?? 5, (v) => {
                theme.yLabels.padding = v;
                this.requestUpdate();
            });
            addFontSelect('Font', () => theme.yLabels.fontFamily || 'sans-serif', (v) => {
                theme.yLabels.fontFamily = v || 'sans-serif';
                this.requestUpdate();
            });
            addSelector('Format', ['auto', 'sci', 'si', 'eng'], () => theme.yLabels.format ?? 'auto', (v) => {
                theme.yLabels.format = v as any;
                this.requestUpdate();
            });
            addNumberInput('Precision (-1=auto)', () => Number.isFinite(theme.yLabels.precision as number) ? (theme.yLabels.precision as number) : -1, 1, (v) => {
                theme.yLabels.precision = v >= 0 ? Math.floor(v) : undefined;
                this.requestUpdate();
            });

            // === Secondary Axes ===
            addHeader('Secondary X Axis (Top)');
            addCheckbox('Enabled', () => this.axis.secondaryX.enabled, (v) => {
                this.axis.secondaryX.enabled = v;
                this.requestUpdate();
                this.render(); // Re-render to show/hide limits
            });
            if (this.axis.secondaryX.enabled) {
                addSelector('Mode', ['independent', 'linked'], () => this.axis.secondaryX.mode, (v) => {
                    this.axis.secondaryX.mode = v as 'independent' | 'linked';
                    this.requestUpdate();
                });
                addSlider('X Min', -1000, 1000, 1, () => this.axis.secondaryLimits.xmin.get(), (v) => {
                    this.axis.secondaryLimits.xmin.set(v);
                    this.requestUpdate();
                });
                addSlider('X Max', -1000, 1000, 1, () => this.axis.secondaryLimits.xmax.get(), (v) => {
                    this.axis.secondaryLimits.xmax.set(v);
                    this.requestUpdate();
                });
            }

            addHeader('Secondary Y Axis (Right)');
            addCheckbox('Enabled', () => this.axis.secondaryY.enabled, (v) => {
                this.axis.secondaryY.enabled = v;
                this.requestUpdate();
                this.render(); // Re-render to show/hide limits
            });
            if (this.axis.secondaryY.enabled) {
                addSelector('Mode', ['independent', 'linked'], () => this.axis.secondaryY.mode, (v) => {
                    this.axis.secondaryY.mode = v as 'independent' | 'linked';
                    this.requestUpdate();
                });
                addSlider('Y Min', -1000, 1000, 1, () => this.axis.secondaryLimits.ymin.get(), (v) => {
                    this.axis.secondaryLimits.ymin.set(v);
                    this.requestUpdate();
                });
                addSlider('Y Max', -1000, 1000, 1, () => this.axis.secondaryLimits.ymax.get(), (v) => {
                    this.axis.secondaryLimits.ymax.set(v);
                    this.requestUpdate();
                });
            }

            if (theme.innerBorder) {
                addHeader('Inner Axis Frame');
                addCheckbox('Visible', () => theme.innerBorder.visible, (v) => {
                    theme.innerBorder.visible = v;
                    this.requestUpdate();
                });
                addColor('Color', () => theme.innerBorder.color, (v) => {
                    theme.innerBorder.color = v;
                    this.requestUpdate();
                });
                addOpacity('Opacity', () => theme.innerBorder.color, (v) => {
                    theme.innerBorder.color = v;
                    this.requestUpdate();
                });
                addSlider('Width', 1, 10, 1, () => theme.innerBorder.width, (v) => {
                    theme.innerBorder.width = v;
                    this.requestUpdate();
                });
            }
            if (theme.outerBorder) {
                addHeader('Outer Axis Frame');
                addCheckbox('Visible', () => theme.outerBorder.visible, (v) => {
                    theme.outerBorder.visible = v;
                    this.requestUpdate();
                });
                addColor('Color', () => theme.outerBorder.color, (v) => {
                    theme.outerBorder.color = v;
                    this.requestUpdate();
                });
                addOpacity('Opacity', () => theme.outerBorder.color, (v) => {
                    theme.outerBorder.color = v;
                    this.requestUpdate();
                });
                addSlider('Width', 1, 10, 1, () => theme.outerBorder.width, (v) => {
                    theme.outerBorder.width = v;
                    this.requestUpdate();
                });
            }
        }
    }
}
