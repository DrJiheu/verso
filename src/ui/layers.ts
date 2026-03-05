import { Axis } from '../scene/axis';
import { LinePlot } from '../plots/lines';
import { ScatterPlot } from '../plots/scatter';
import { Figure } from '../scene/figure'; // Corrected path
import { Interaction } from './interaction'; // Corrected path
import { LayerManager } from '../scene/layer_manager'; // Corrected path
import { getAaMode, setAaMode, setMsaaCount, getRequestedMsaaCount, getPerformanceConfig, setPerformanceConfig } from '../core/config';
import { createLogger } from '../core/log';

const log = createLogger('LayerPanel');

// Define AA modes and mappings
const aaModeMap = {
    'None': 'none',
    'MSAA 4x': 'msaa',
    'MSAA 8x': 'msaa8',
    'FXAA': 'fxaa',
    'SMAA': 'smaa',
    'Combined': 'combined'
};
const reverseAaModeMap = {
    'none': 'None',
    'msaa': 'MSAA 4x',
    'fxaa': 'FXAA',
    'smaa': 'SMAA',
    'combined': 'Combined'
};

export class LayerPanel {
    private axis: Axis;
    private container: HTMLElement;
    private list: HTMLUListElement;

    constructor(figure: Figure, parent: HTMLElement, _plots: any, _interaction: Interaction, _layerManager?: LayerManager) {
        this.axis = figure.axes[0];
        this.container = document.createElement('div');
        this.list = document.createElement('ul');
        this.init(parent);
    }

    private init(parent: HTMLElement) {
        this.container.style.position = 'absolute';
        this.container.style.top = '50px';
        this.container.style.left = '10px';
        this.container.style.background = 'white';
        this.container.style.padding = '10px';
        this.container.style.border = '1px solid #ccc';
        this.container.style.borderRadius = '4px';
        this.container.style.display = 'none';
        this.container.style.zIndex = '1000';
        this.container.style.minWidth = '180px';
        this.container.style.boxShadow = '0 4px 12px rgba(0,0,0,0.15)';
        this.container.style.color = '#333';
        this.container.style.fontFamily = 'Segoe UI, Tahoma, Geneva, Verdana, sans-serif';

        const header = document.createElement('div');
        header.style.padding = '8px';
        header.style.borderBottom = '1px solid #eee';
        header.style.fontWeight = 'bold';
        header.style.display = 'flex';
        header.style.justifyContent = 'space-between';
        header.style.alignItems = 'center';

        const title = document.createElement('span');
        title.textContent = 'Layers';
        header.appendChild(title);



        this.container.appendChild(header);

        this.list.style.listStyle = 'none';
        this.list.style.padding = '0';
        this.list.style.margin = '0';
        this.container.appendChild(this.list);

        // Axis Settings Button at bottom of panel
        const axisSettingsBtn = document.createElement('button');
        axisSettingsBtn.textContent = '⚙️ Axis Settings';
        axisSettingsBtn.style.width = '100%';
        axisSettingsBtn.style.marginTop = '10px';
        axisSettingsBtn.style.padding = '8px';
        axisSettingsBtn.style.background = '#007bff';
        axisSettingsBtn.style.color = 'white';
        axisSettingsBtn.style.border = 'none';
        axisSettingsBtn.style.borderRadius = '4px';
        axisSettingsBtn.style.cursor = 'pointer';
        axisSettingsBtn.style.fontSize = '12px';
        axisSettingsBtn.onclick = () => this.openSettings({ id: 'axis', name: 'Axis', type: 'axis' });
        this.container.appendChild(axisSettingsBtn);

        parent.appendChild(this.container);
        this.refresh();
    }

    public toggle() {
        const isHidden = this.container.style.display === 'none';
        this.container.style.display = isHidden ? 'block' : 'none';
        if (isHidden) this.refresh();
    }

    public show() {
        this.container.style.display = 'block';
        this.refresh();
    }

    public refresh() {
        this.list.innerHTML = '';

        const allAnns = this.axis.annotations?.getAll() || [];

        // Helper to format as LayerItem
        const toLayerItem = (a: any) => ({
            id: a.id,
            name: a.name,
            type: 'annotation' as const,
            annType: a.type
        });

        const getItemsForLayer = (layerId: string) => {
            return allAnns.filter((a: any) => {
                const opts = this.axis.annotations?.getAnnotationById(a.id);
                return (opts?.layer || 'front') === layerId;
            }).map(toLayerItem);
        };

        const createHeader = (title: string, id: string) => {
            const h = document.createElement('li');
            h.textContent = title;
            h.style.background = '#f0f0f0';
            h.style.padding = '4px 8px';
            h.style.fontSize = '11px';
            h.style.fontWeight = 'bold';
            h.style.borderBottom = '1px solid #ddd';
            h.style.marginTop = '4px';
            h.style.color = '#666';
            h.dataset.layerId = id;

            // Only allow dropping on Annotation Layers (not plots)
            if (id !== 'plots') {
                h.addEventListener('dragover', (e) => {
                    e.preventDefault();
                    h.style.background = '#e0dfe0';
                });
                h.addEventListener('dragleave', () => {
                    h.style.background = '#f0f0f0';
                });
                h.addEventListener('drop', (e) => {
                    e.preventDefault();
                    h.style.background = '#f0f0f0';
                    if (this.draggingItem && this.draggingItem.type === 'annotation') {
                        const ann = this.axis.annotations?.getAnnotationById(this.draggingItem.id);
                        if (ann) {
                            if (ann.type === 'text') this.axis.annotations?.updateText(this.draggingItem.id, { layer: id });
                            else if (ann.type === 'band') this.axis.annotations?.updateBand(this.draggingItem.id, { layer: id });
                            else if (ann.type === 'box') this.axis.annotations?.updateBox(this.draggingItem.id, { layer: id });
                            else if (ann.type === 'line') this.axis.annotations?.updateLine(this.draggingItem.id, { layer: id });
                            else if (ann.type === 'callout') this.axis.annotations?.updateCallout(this.draggingItem.id, { layer: id });
                            else if (ann.type === 'path') this.axis.annotations?.updatePath(this.draggingItem.id, { layer: id });
                        }
                    }
                });
            }

            this.list.appendChild(h);
        };

        const layers = [...(this.axis.annotations?.layers || [])].sort((a, b) => b.zIndex - a.zIndex);

        // Split around Canvas (Z=10)
        const frontLayers = layers.filter(l => l.zIndex > 10);
        const backLayers = layers.filter(l => l.zIndex <= 10);

        // Render Front Layers
        frontLayers.forEach(l => {
            createHeader(`${l.name}`, l.id);
            getItemsForLayer(l.id).forEach((item: any) => this.createLayerItem(item));
        });



        // Render Plots
        createHeader('Plots (Canvas)', 'plots');
        const plots = [...this.axis.plots];
        // Render Top-to-Bottom visually matches Front-to-Back (Index N to 0)
        // Top of List = Front (Index N). Bottom of List = Back (Index 0).
        for (let i = plots.length - 1; i >= 0; i--) {
            const p = plots[i];
            if ((p as any).internal) continue;
            if (p.parentId) continue;
            this.createLayerItem({
                id: p.id,
                name: p.name || `Trace ${i + 1}`,
                type: 'plot',
                isChild: !!p.parentId
            });
        }

        // Render Back Layers
        backLayers.forEach(l => {
            createHeader(`${l.name}`, l.id);
            getItemsForLayer(l.id).forEach((item: any) => this.createLayerItem(item));
        });

        if (this.list.children.length === 0) {
            const empty = document.createElement('div');
            empty.textContent = 'No layers';
            empty.style.color = '#888';
            empty.style.textAlign = 'center';
            empty.style.padding = '10px';
            this.list.appendChild(empty);
        }

        this.list.ondragover = (e) => {
            e.preventDefault();
            e.dataTransfer!.dropEffect = 'move';
        };
        this.list.ondrop = (e) => {
            e.preventDefault();
            const draggedId = e.dataTransfer!.getData('text/plain');
            if (!draggedId) return;

            // Check if it is a plot
            // Move to Index 0 (Back / Bottom)
            const fromIndex = this.axis.plots.findIndex(p => p.id === draggedId);
            if (fromIndex !== -1) {
                this.axis.movePlot(fromIndex, 0);
                requestAnimationFrame(() => this.refresh());
            }
        };

        // Restore Settings Panel if open
        if (this.currentSettingsId) {
            const id = this.currentSettingsId;
            const p = this.axis.plots.find(p => p.id === id);
            if (p) {
                this.openSettings({ id: p.id, name: p.name || 'Trace', type: 'plot' });
            } else {
                const a = this.axis.annotations?.getAnnotationById(id);
                if (a) {
                    this.openSettings({ id, name: `Annotation (${a.type})`, type: 'annotation', annType: a.type });
                } else {
                    // Item gone
                    if (this.settingsPanel) {
                        this.settingsPanel.remove();
                        this.settingsPanel = undefined;
                    }
                    this.currentSettingsId = undefined;
                }
            }
        }
    }

    public refreshLayers() {
        this.refresh();
    }

    private draggingItem: { id: string, type: string } | null = null;

    private createLayerItem(item: { id: string, name: string, type: 'plot' | 'annotation', annType?: string, isChild?: boolean }) {
        const li = document.createElement('li');
        li.style.padding = '6px 8px';
        li.style.paddingLeft = item.isChild ? '24px' : '8px';
        li.style.border = '1px solid #eee';
        li.style.marginBottom = '4px';
        li.style.display = 'flex';
        li.style.alignItems = 'center';
        li.style.gap = '8px';
        li.style.transition = 'background 0.2s';

        // Drag and Drop
        li.draggable = true;
        li.ondragstart = (e) => {
            // Use simple ID string
            e.dataTransfer!.setData('text/plain', item.id);
            // Store type in a specialized format or class property as backup, 
            // but looking up by ID is safest.
            e.dataTransfer!.effectAllowed = 'move';
            li.style.opacity = '0.5';
        };
        li.ondragend = () => {
            li.style.opacity = '1.0';
        };
        li.ondragover = (e) => {
            e.preventDefault();
            e.dataTransfer!.dropEffect = 'move';
            li.style.background = '#e6f7ff'; // Highlight drop target
        };
        li.ondragleave = () => {
            li.style.background = (item.type === 'annotation') ? '#fff9db' : (item.isChild ? '#fcfcfc' : '#fff');
        };
        li.ondrop = (e) => {
            e.preventDefault();
            e.stopPropagation(); // Stop bubbling to container
            li.style.background = (item.type === 'annotation') ? '#fff9db' : (item.isChild ? '#fcfcfc' : '#fff');

            const draggedId = e.dataTransfer!.getData('text/plain');
            if (!draggedId) return;

            // Handle Plot Reordering
            // We need to verify the dragged ID is a plot.
            const draggedPlot = this.axis.plots.find(p => p.id === draggedId);
            if (item.type === 'plot' && draggedPlot) {
                const fromId = draggedId;
                const toId = item.id;
                if (fromId === toId) return;

                const fromIndex = this.axis.plots.findIndex(p => p.id === fromId);
                const toIndex = this.axis.plots.findIndex(p => p.id === toId);

                if (fromIndex !== -1 && toIndex !== -1) {
                    this.axis.movePlot(fromIndex, toIndex);

                    // Defer refresh to allow drag event to complete
                    requestAnimationFrame(() => this.refresh());
                }
            }
        };

        // Icon
        const icon = document.createElement('span');
        if (item.type === 'annotation') {
            if (item.annType === 'text') icon.textContent = 'T';
            else if (item.annType === 'band') icon.textContent = 'B';
            else if (item.annType === 'box') icon.textContent = 'R';
            else if (item.annType === 'path') icon.textContent = 'P';
            else icon.textContent = 'A';
        } else {
            icon.textContent = item.isChild ? '->' : 'L';
        }
        icon.style.opacity = '0.6';
        li.appendChild(icon);

        const label = document.createElement('span');
        label.textContent = item.name;
        label.style.flex = '1';
        label.style.overflow = 'hidden';
        label.style.textOverflow = 'ellipsis';
        label.style.whiteSpace = 'nowrap';
        li.appendChild(label);

        // Controls Container
        const controls = document.createElement('div');
        controls.style.display = 'flex';
        controls.style.gap = '4px';

        // Settings Button
        const settingsBtn = document.createElement('button');
        settingsBtn.textContent = '⚙';
        settingsBtn.style.border = 'none';
        settingsBtn.style.background = 'none';
        settingsBtn.style.cursor = 'pointer';
        settingsBtn.style.fontSize = '12px';
        settingsBtn.onclick = () => this.openSettings(item);
        controls.appendChild(settingsBtn);

        // Delete Button
        const delBtn = document.createElement('button');
        delBtn.textContent = '×';
        delBtn.style.border = 'none';
        delBtn.style.background = 'none';
        delBtn.style.cursor = 'pointer';
        delBtn.style.color = '#999';
        delBtn.style.fontWeight = 'bold';
        delBtn.onclick = () => {
            if (item.type === 'plot') {
                const idx = this.axis.plots.findIndex(p => p.id === item.id);
                if (idx !== -1) {
                    this.axis.plots.splice(idx, 1);
                    this.axis.onRequestRender?.();
                }
            } else {
                this.axis.annotations?.removeAnnotation(item.id);
            }
            this.refresh();
        }
        controls.appendChild(delBtn);
        li.appendChild(controls);

        // --- Drag and Drop Logic ---
        li.draggable = true;

        li.addEventListener('dragstart', (e) => {
            // Backup for standard DND
            e.dataTransfer!.setData('text/plain', JSON.stringify({
                id: item.id,
                type: item.type
            }));
            e.dataTransfer!.effectAllowed = 'move';

            // Internal State
            this.draggingItem = { id: item.id, type: item.type };

            li.style.opacity = '0.5';
        });

        li.addEventListener('dragend', () => {
            li.style.opacity = '1';
            this.draggingItem = null;
            Array.from(this.list.children).forEach((c: any) => c.style.borderTop = '');
        });

        li.addEventListener('dragover', (e) => {
            // Prevent dropping Annotation on Plot
            if (this.draggingItem?.type === 'annotation' && item.type === 'plot') return;

            e.preventDefault();
            e.dataTransfer!.dropEffect = 'move';
            li.style.borderTop = '2px solid #007bff';
        });

        li.addEventListener('dragleave', () => {
            li.style.borderTop = '';
        });

        li.addEventListener('drop', (e) => {
            e.preventDefault();
            li.style.borderTop = '';

            // Prefer internal state, fallback to dataTransfer
            let data = this.draggingItem;
            if (!data) {
                try {
                    const raw = e.dataTransfer!.getData('text/plain');
                    if (raw) data = JSON.parse(raw);
                } catch (err) { }
            }

            if (!data) return;

            const fromId = data.id;
            const toId = item.id;

            // If dragging Annotation
            if (data.type === 'annotation') {
                const annOpts = this.axis.annotations?.getAnnotationById(fromId);
                if (annOpts) {
                    // Decide new layer based on target
                    const targetAnn = this.axis.annotations?.getAnnotationById(toId);

                    let newLayer = annOpts.layer; // Keep existing layer by default

                    if (targetAnn) {
                        // Dropped on another annotation: adopt its layer
                        newLayer = targetAnn.layer;
                    }
                    // REMOVED: Dropping on plot logic. It is now blocked by dragover.
                    // But if it somehow happens, we keep existing layer.

                    // Update Layer Property
                    if (annOpts.layer !== newLayer && newLayer) {
                        if (annOpts.type === 'band') this.axis.annotations?.updateBand(fromId, { layer: newLayer });
                        else if (annOpts.type === 'text') this.axis.annotations?.updateText(fromId, { layer: newLayer });
                        else if (annOpts.type === 'box') this.axis.annotations?.updateBox(fromId, { layer: newLayer });
                        else if (annOpts.type === 'line') this.axis.annotations?.updateLine(fromId, { layer: newLayer });
                        else if (annOpts.type === 'callout') this.axis.annotations?.updateCallout(fromId, { layer: newLayer });
                        else if (annOpts.type === 'path') this.axis.annotations?.updatePath(fromId, { layer: newLayer });
                    }

                    // Reorder: Only if target is also an annotation
                    if (item.type === 'annotation' && data.id !== toId) {
                        this.axis.annotations?.move(fromId, toId);
                    }

                    this.refresh();
                }

            } else if (data.type === 'plot' && item.type === 'plot') {
                const plots = this.axis.plots;
                const fromIdx = plots.findIndex(p => p.id === fromId);
                const toIdx = plots.findIndex(p => p.id === toId);
                if (fromIdx !== -1 && toIdx !== -1) {
                    const [moved] = plots.splice(fromIdx, 1);
                    plots.splice(toIdx, 0, moved);
                    this.axis.onRequestRender?.();
                    this.refresh();
                }
            }
        });

        this.list.appendChild(li);
    }



    private settingsPanel?: HTMLElement;
    private currentSettingsId?: string;
    private currentCleanup?: () => void;

    public openSettings(item: { id: string, name: string, type: 'plot' | 'annotation' | 'axis', annType?: string }) {
        this.currentSettingsId = item.id;
        try {
            // Remove existing
            if (this.currentCleanup) {
                this.currentCleanup();
                this.currentCleanup = undefined;
            }
            if (this.settingsPanel) {
                this.settingsPanel.remove();
                this.settingsPanel = undefined;
            }

            const panel = document.createElement('div');
            this.settingsPanel = panel;
            Object.assign(panel.style, {
                position: 'absolute',
                top: '0px',
                left: 'calc(100% + 10px)', // To the right of the layer panel
                background: 'white',
                border: '1px solid #ccc',
                borderRadius: '4px',
                padding: '10px',
                boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
                zIndex: '1001',
                minWidth: '200px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                maxHeight: '80vh',
                overflowY: 'auto'
            });

            // Header
            const header = document.createElement('div');
            header.textContent = `Settings: ${item.name}`;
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
            close.onclick = () => {
                if (this.currentCleanup) {
                    this.currentCleanup();
                    this.currentCleanup = undefined;
                }
                panel.remove();
                this.settingsPanel = undefined;
                this.currentSettingsId = undefined;
            };
            header.appendChild(close);
            panel.appendChild(header);

            // Helpers
            const parseAlpha = (color: string): number => {
                if (!color) return 1;
                if (color.startsWith('#')) return 1;
                if (color.startsWith('rgba')) {
                    const match = color.match(/rgba?\(.*,\s*([\d\.]+)\)/);
                    if (match && match[1]) return parseFloat(match[1]);
                }
                return 1;
            };

            const setAlpha = (color: string, alpha: number): string => {
                let r = 0, g = 0, b = 0;
                if (color.startsWith('#')) {
                    let c = color.substring(1).split('');
                    if (c.length === 3) {
                        c = [c[0], c[0], c[1], c[1], c[2], c[2]];
                    }
                    const cInt = parseInt(c.join(''), 16);
                    r = (cInt >> 16) & 255;
                    g = (cInt >> 8) & 255;
                    b = cInt & 255;
                } else if (color.startsWith('rgb')) {
                    const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
                    if (match) {
                        r = parseInt(match[1]);
                        g = parseInt(match[2]);
                        b = parseInt(match[3]);
                    }
                } else {
                    return color; // Unknown format
                }
                return `rgba(${r},${g},${b},${alpha})`;
            };

            const addOpacity = (label: string, getValue: () => string, onChange: (v: string) => void) => {
                const currentValue = getValue();
                const alpha = parseAlpha(currentValue);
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
                val.textContent = alpha.toFixed(2);
                top.appendChild(lbl);
                top.appendChild(val);

                const input = document.createElement('input');
                input.type = 'range';
                input.min = '0';
                input.max = '1';
                input.step = '0.05';
                input.value = alpha.toString();
                input.style.width = '100%';

                input.oninput = () => {
                    const newAlpha = parseFloat(input.value);
                    val.textContent = newAlpha.toFixed(2);
                    const freshColor = getValue();
                    onChange(setAlpha(freshColor, newAlpha));
                };
                row.appendChild(top);
                row.appendChild(input);
                panel.appendChild(row);
                return input;
            };

            // Helpers
            const addColor = (label: string, value: string, onChange: (v: string) => void) => {
                const row = document.createElement('div');
                row.style.display = 'flex';
                row.style.justifyContent = 'space-between';
                row.style.fontSize = '12px';
                const lbl = document.createElement('label');
                lbl.textContent = label;
                const input = document.createElement('input');
                input.type = 'color';

                // Expand short hex if needed
                let val = value;
                if (val && val.startsWith('#') && val.length === 4) {
                    val = '#' + val[1] + val[1] + val[2] + val[2] + val[3] + val[3];
                }
                input.value = val;

                input.oninput = () => onChange(input.value);
                row.appendChild(lbl);
                row.appendChild(input);
                panel.appendChild(row);
                return input;
            };

            const addSlider = (label: string, min: number, max: number, step: number, value: number, onChange: (v: number) => void) => {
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
                panel.appendChild(row);
                return input;
            };

            const addCheckbox = (label: string, checked: boolean, onChange: (v: boolean) => void) => {
                const row = document.createElement('div');
                row.style.display = 'flex';
                row.style.justifyContent = 'space-between';
                row.style.fontSize = '12px';
                const lbl = document.createElement('label');
                lbl.textContent = label;
                const input = document.createElement('input');
                input.type = 'checkbox';
                input.checked = checked;
                input.onchange = () => onChange(input.checked);
                row.appendChild(lbl);
                row.appendChild(input);
                panel.appendChild(row);
                return input;
            };

            const addSelect = (label: string, options: string[], value: string, onChange: (v: string) => void) => {
                const row = document.createElement('div');
                row.style.display = 'flex';
                row.style.justifyContent = 'space-between';
                row.style.fontSize = '12px';
                const lbl = document.createElement('label');
                lbl.textContent = label;
                const sel = document.createElement('select');
                options.forEach(opt => {
                    const el = document.createElement('option');
                    el.value = opt;
                    el.textContent = opt;
                    if (opt === value) el.selected = true;
                    sel.appendChild(el);
                });
                sel.onchange = () => onChange(sel.value);
                row.appendChild(lbl);
                row.appendChild(sel);
                panel.appendChild(row);
                return sel;
            };

            const addNumberInput = (label: string, value: number, step: number, onChange: (v: number) => void) => {
                const row = document.createElement('div');
                row.style.display = 'flex';
                row.style.justifyContent = 'space-between';
                row.style.fontSize = '12px';
                const lbl = document.createElement('label');
                lbl.textContent = label;
                const input = document.createElement('input');
                input.type = 'number';
                input.step = step.toString();
                input.value = value.toString();
                input.style.width = '60px'; // Fixed width
                input.oninput = () => onChange(parseFloat(input.value));
                row.appendChild(lbl);
                row.appendChild(input);
                panel.appendChild(row);
                return input;
            };

            const addTextInput = (label: string, value: string, onChange: (v: string) => void) => {
                const row = document.createElement('div');
                row.style.display = 'flex';
                row.style.justifyContent = 'space-between';
                row.style.fontSize = '12px';
                const lbl = document.createElement('label');
                lbl.textContent = label;
                const input = document.createElement('input');
                input.type = 'text';
                input.value = value;
                input.style.width = '140px';
                input.oninput = () => onChange(input.value);
                row.appendChild(lbl);
                row.appendChild(input);
                panel.appendChild(row);
                return input;
            };

            const addHeader = (title: string) => {
                const h = document.createElement('div');
                h.textContent = title;
                h.style.fontWeight = 'bold';
                h.style.marginTop = '8px';
                h.style.marginBottom = '4px';
                h.style.fontSize = '12px';
                h.style.borderBottom = '1px solid #eee';
                panel.appendChild(h);
            };

            const addInfo = (label: string, value: string) => {
                const row = document.createElement('div');
                row.style.display = 'flex';
                row.style.justifyContent = 'space-between';
                row.style.fontSize = '12px';
                const lbl = document.createElement('span');
                lbl.textContent = label;
                const val = document.createElement('span');
                val.textContent = value;
                val.style.fontWeight = 'bold';
                row.appendChild(lbl);
                row.appendChild(val);
                panel.appendChild(row);
            };

            const addMoveButtons = (_plot: any, index: number, total: number) => {
                const row = document.createElement('div');
                row.style.display = 'flex';
                row.style.gap = '4px';
                row.style.marginBottom = '4px';

                const createBtn = (text: string, onClick: () => void, disabled: boolean) => {
                    const btn = document.createElement('button');
                    btn.textContent = text;
                    btn.disabled = disabled;
                    btn.style.fontSize = '10px';
                    btn.style.padding = '2px 6px';
                    btn.onclick = onClick;
                    return btn;
                };

                row.appendChild(createBtn('Move Up', () => {
                    this.axis.movePlot(index, index - 1);
                    this.refreshLayers();
                }, index === 0));

                row.appendChild(createBtn('Move Down', () => {
                    this.axis.movePlot(index, index + 1);
                    this.refreshLayers();
                }, index === total - 1));

                panel.appendChild(row);
            };

            const floatToHex = (c: number[] | Float32Array) => {
                const r = Math.floor((c[0] || 0) * 255).toString(16).padStart(2, '0');
                const g = Math.floor((c[1] || 0) * 255).toString(16).padStart(2, '0');
                const b = Math.floor((c[2] || 0) * 255).toString(16).padStart(2, '0');
                return '#' + r + g + b;
            };
            const hexToFloat = (h: string, a: number = 1) => {
                const r = parseInt(h.slice(1, 3), 16) / 255;
                const g = parseInt(h.slice(3, 5), 16) / 255;
                const b = parseInt(h.slice(5, 7), 16) / 255;
                return [r, g, b, a];
            };

            // Populate Content


            // Populate Content
            if (item.type === 'plot') {
                const plot = this.axis.plots.find(p => p.id === item.id);
                if (plot) {
                    const p = plot as any;
                    // Common
                    addCheckbox('Visible', p.opts?.visible !== false, (v) => p.setOpts({ visible: v }));

                    // Order
                    const idx = this.axis.plots.indexOf(plot);
                    addMoveButtons(plot, idx, this.axis.plots.length);

                    // Line Specific
                    if (p instanceof LinePlot || p.type === 'line') {
                        addColor('Color', floatToHex(p.opts.color || [0, 0, 1, 1]), (v) => p.setOpts({ color: hexToFloat(v) }));
                        addSlider('Width', 0.5, 10, 0.5, p.opts.width || 1, (v) => p.setOpts({ width: v }));
                        const zIndex = 1.0 - (p.opts.zOrder !== undefined ? p.opts.zOrder : 0.001);
                        // Indicator only (Auto-managed by Layer Order)
                        addHeader(`Layer Priority: ${(zIndex * 100).toFixed(0)}%`);

                        addHeader('Performance');
                        const perfLine = getPerformanceConfig();
                        const lodMode = p.opts.lod !== undefined ? (p.opts.lod ? 'force' : 'off') : (p.opts.lodMode ?? perfLine.lodMode);
                        addSelect('LOD Mode', ['off', 'auto', 'force'], lodMode, (v) => p.setOpts({ lodMode: v as any }));
                        addSelect('LOD Strategy', ['minmax', 'stride'], p.opts.lodStrategy ?? perfLine.lodStrategy, (v) => p.setOpts({ lodStrategy: v as any }));
                        addSlider('LOD Resolution', 0.5, 8, 0.5, p.opts.lodResolution ?? perfLine.lodResolution, (v) => p.setOpts({ lodResolution: v }));
                        addNumberInput('LOD Min Points', p.opts.lodMinPoints ?? perfLine.lodMinPoints, 1000, (v) => p.setOpts({ lodMinPoints: v }));

                        // Axis binding for secondary axes
                        addSelect('X Axis', ['primary', 'secondary'], p.opts.xAxis || 'primary', (v) => p.setOpts({ xAxis: v as 'primary' | 'secondary' }));
                        addSelect('Y Axis', ['primary', 'secondary'], p.opts.yAxis || 'primary', (v) => p.setOpts({ yAxis: v as 'primary' | 'secondary' }));

                        // Check for Child Markers
                        const child = this.axis.plots.find(cp => cp.parentId === p.id);
                        if (child) {
                            const cp = child as any;
                            addHeader('Markers');
                            const check = addCheckbox('Show Markers', cp.opts?.visible !== false, (v) => cp.setOpts({ visible: v }));

                            const rawColor = cp.opts.color;
                            if (Array.isArray(rawColor) && rawColor.length === 4) {
                                addColor('Color', floatToHex(rawColor), (v) => cp.setOpts({ color: hexToFloat(v) }));
                            } else {
                                addHeader('Color: Mapped');
                            }

                            const rawSize = cp.opts.size;
                            if (typeof rawSize === 'number') {
                                addSlider('Base Size', 0, 20, 1, rawSize, (v) => {
                                    cp.setOpts({ size: v });
                                    if (v === 0) {
                                        cp.setOpts({ visible: false });
                                        check.checked = false;
                                    }
                                });
                            } else {
                                addHeader('Size: Mapped');
                                addSlider('Size Scale', 0.1, 5.0, 0.1, cp.opts.sizeScale || 1.0, (v) => cp.setOpts({ sizeScale: v }));
                            }


                            addSlider('Opacity', 0, 1, 0.1, cp.opts.opacity !== undefined ? cp.opts.opacity : 1.0, (v) => cp.setOpts({ opacity: v }));
                            // Edge controls removed

                            addSelect('Shape', ['circle', 'square', 'triangle'], cp.opts.shape || 'circle', (v) => cp.setOpts({ shape: v }));
                        }
                    }

                    // Scatter Specific
                    else if (p instanceof ScatterPlot || p.type === 'scatter') {
                        const rawColor = p.opts.color;
                        if (Array.isArray(rawColor) && rawColor.length === 4) {
                            addColor('Color', floatToHex(rawColor), (v) => p.setOpts({ color: hexToFloat(v) }));
                        } else {
                            addHeader('Color is mapped per-point');
                        }

                        const rawSize = p.opts.size;
                        if (typeof rawSize === 'number') {
                            addSlider('Base Size', 1, 20, 1, rawSize, (v) => p.setOpts({ size: v }));
                        } else {
                            addHeader('Size is mapped per-point');
                        }

                        // Global Scale Factor (always visible)
                        addSlider('Size Scale', 0.1, 5.0, 0.1, p.opts.sizeScale || 1.0, (v) => p.setOpts({ sizeScale: v }));
                        const zIndex = 1.0 - (p.opts.zOrder !== undefined ? p.opts.zOrder : 0.0);
                        // Indicator only (Auto-managed by Layer Order)
                        addHeader(`Layer Priority: ${(zIndex * 100).toFixed(0)}%`);

                        addSlider('Opacity', 0, 1, 0.1, p.opts.opacity !== undefined ? p.opts.opacity : 1.0, (v) => p.setOpts({ opacity: v }));
                        // Stroke controls removed by user request
                        // addSlider('Edge Width', ...
                        // addColor('Edge Color', ...

                        addSelect('Shape', ['circle', 'square', 'triangle'], p.opts.shape || 'circle', (v) => p.setOpts({ shape: v }));

                        addHeader('Performance');
                        const perfScatter = getPerformanceConfig();
                        addNumberInput('Max Points', p.opts.maxPoints ?? perfScatter.scatterMaxPoints, 1000, (v) => {
                            p.setOpts({ maxPoints: v });
                        });
                        addSelect('Sampling', ['stride'], p.opts.sampling ?? perfScatter.scatterSampling, (v) => {
                            p.setOpts({ sampling: v as any });
                        });

                        // Axis binding for secondary axes
                        addSelect('X Axis', ['primary', 'secondary'], p.opts.xAxis || 'primary', (v) => p.setOpts({ xAxis: v as 'primary' | 'secondary' }));
                        addSelect('Y Axis', ['primary', 'secondary'], p.opts.yAxis || 'primary', (v) => p.setOpts({ yAxis: v as 'primary' | 'secondary' }));
                    }
                }
            } else if (item.type === 'annotation') {
                const ann = this.axis.annotations?.getAnnotationById(item.id);
                if (ann) {
                    if (ann.type === 'text') {
                        const rangeX = this.axis.limits.xmax.get() - this.axis.limits.xmin.get();
                        const rangeY = this.axis.limits.ymax.get() - this.axis.limits.ymin.get();

                        addHeader('General');
                        addInfo('ID', ann.id || item.id);
                        const annLayers = this.axis.annotations?.layers || [];
                        const lm = this.axis.annotations?.layerManager;
                        if (lm && lm.getItem(item.id)) {
                            addCheckbox('Visible', lm.isVisible(item.id), (v) => {
                                lm.updateItem(item.id, { visible: v });
                                this.axis.onRequestRender?.();
                            });
                        }
                        if (annLayers.length > 0) {
                            addSelect('Layer', annLayers.map((l: { id: string }) => l.id), ann.layer || annLayers[0].id, (v) => {
                                this.axis.annotations?.updateText(item.id, { layer: v });
                            });
                        }

                        addHeader('Content');
                        addTextInput('Text', ann.text || '', (v) => {
                            this.axis.annotations?.updateText(item.id, { text: v });
                        });

                        // Only show Box Style if it was created as a Fancy Box (has boxStyle)
                        // Only show Box Style if it was created as a Fancy Box (has boxStyle)
                        let boxStyleInput: HTMLSelectElement | null = null;
                        let paddingInput: HTMLInputElement | null = null;
                        let roundingInput: HTMLInputElement | null = null;
                        let toothSizeInput: HTMLInputElement | null = null;
                        let arrowDepthInput: HTMLInputElement | null = null;

                        const currentBoxStyle = ann.boxStyle || 'square';
                        boxStyleInput = addSelect('Box Style', ['square', 'circle', 'round', 'round4', 'larrow', 'rarrow', 'darrow', 'sawtooth', 'roundtooth'], currentBoxStyle, (v) => {
                            this.axis.annotations?.updateText(item.id, { boxStyle: v as any });
                            setTimeout(() => this.refresh(), 10);
                        });

                        paddingInput = addSlider('Padding', 0, 20, 1, parseInt(ann.padding || '4'), (v) => {
                            this.axis.annotations?.updateText(item.id, { padding: `${v}px` });
                        });

                        // Conditional Settings based on Shape
                        const s = currentBoxStyle;
                        if (s === 'round' || s === 'round4') {
                            roundingInput = addSlider('Round Radius', 0, 50, 1, ann.rounding ?? 10, (v) => {
                                this.axis.annotations?.updateText(item.id, { rounding: v });
                            });
                        }
                        if (s === 'sawtooth' || s === 'roundtooth') {
                            toothSizeInput = addSlider('Tooth Size', 1, 30, 1, ann.toothSize ?? 5, (v) => {
                                this.axis.annotations?.updateText(item.id, { toothSize: v });
                            });
                        }
                        if (s === 'larrow' || s === 'rarrow' || s === 'darrow') {
                            arrowDepthInput = addSlider('Arrow Depth', 1, 30, 1, ann.toothSize ?? 5, (v) => { // Reusing toothSize for depth
                                this.axis.annotations?.updateText(item.id, { toothSize: v });
                            });
                        }

                        addHeader('Anti-Aliasing');
                        addInfo('Text', 'MSDF (analytic)');
                        if (currentBoxStyle) {
                            const eligible = ['square', 'round', 'round4', 'circle'].includes(currentBoxStyle);
                            const enabled = ann.useAnalytic !== false;
                            addInfo('Box', eligible ? (enabled ? 'Analytic' : 'Raster (off)') : 'Raster');
                            if (eligible) {
                                addCheckbox('Analytic Box AA', enabled, (v) => {
                                    this.axis.annotations?.updateText(item.id, { useAnalytic: v });
                                    this.axis.onRequestRender?.();
                                    setTimeout(() => this.refresh(), 10);
                                });
                            }
                        } else {
                            addInfo('Box', 'None');
                        }

                        // Transform
                        addHeader('Transform');
                        const xInput = addNumberInput('X', ann.x, rangeX / 100, (v) => this.axis.annotations?.updateText(item.id, { x: v }));
                        const yInput = addNumberInput('Y', ann.y, rangeY / 100, (v) => this.axis.annotations?.updateText(item.id, { y: v }));
                        const wInput = addNumberInput('Width', ann.width || 0, 10, (v) => this.axis.annotations?.updateText(item.id, { width: v }));
                        const hInput = addNumberInput('Height', ann.height || 0, 10, (v) => this.axis.annotations?.updateText(item.id, { height: v }));
                        const rotInput = addSlider('Rotation', 0, 360, 1, ann.rotation || 0, (v) => {
                            this.axis.annotations?.updateText(item.id, { rotation: v });
                        });

                        addHeader('Font Style');
                        const currentFontSize = parseInt(ann.fontSize || '11');
                        addSlider('Font Size', 8, 48, 1, currentFontSize, (v) => {
                            this.axis.annotations?.updateText(item.id, { fontSize: v + 'px' });
                        });
                        addSlider('Opacity', 0, 1, 0.05, ann.opacity ?? 1, (v) => {
                            this.axis.annotations?.updateText(item.id, { opacity: v });
                        });

                        const currentColor = ann.color || '#333333';
                        // Handle Hex/RGBA for color picker
                        // ... (keep toHex helper) ...
                        const toHex = (c: string) => {
                            if (!c) return '#000000';
                            if (c.startsWith('#')) return c;
                            if (c.startsWith('rgb')) {
                                // Parse rgb/rgba
                                const m = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
                                if (m) {
                                    const r = parseInt(m[1]).toString(16).padStart(2, '0');
                                    const g = parseInt(m[2]).toString(16).padStart(2, '0');
                                    const b = parseInt(m[3]).toString(16).padStart(2, '0');
                                    return `#${r}${g}${b}`;
                                }
                            }
                            // Fallback to canvas for named colors
                            const ctx = document.createElement('canvas').getContext('2d');
                            ctx!.fillStyle = c;
                            // Recurse in case canvas returns rgba for named transparent color (unlikely for main names)
                            const res = ctx!.fillStyle;
                            if (res.startsWith('#')) return res;
                            // If canvas returned rgba, parse it
                            const m = res.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
                            if (m) {
                                const r = parseInt(m[1]).toString(16).padStart(2, '0');
                                const g = parseInt(m[2]).toString(16).padStart(2, '0');
                                const b = parseInt(m[3]).toString(16).padStart(2, '0');
                                return `#${r}${g}${b}`;
                            }
                            return '#000000';
                        };

                        const getLiveText = () => {
                            const cur = this.axis.annotations?.getAnnotationById(item.id);
                            return cur && cur.type === 'text' ? cur : null;
                        };

                        addColor('Text Color', toHex(currentColor), (v) => {
                            const curC = getLiveText()?.color || '#000000';
                            const alpha = parseAlpha(curC);
                            this.axis.annotations?.updateText(item.id, { color: setAlpha(v, alpha) });
                        });

                        addOpacity('Text Opacity', () => {
                            return getLiveText()?.color || '#000000';
                        }, (v) => {
                            this.axis.annotations?.updateText(item.id, { color: v });
                        });

                        addHeader('Background');
                        const currentBg = ann.bgColor || '#ffffff';
                        addColor('Fill Color', toHex(currentBg), (v) => {
                            this.axis.annotations?.updateText(item.id, { bgColor: v });
                        });
                        addSlider('Fill Opacity', 0, 1, 0.05, ann.bgOpacity ?? 0.8, (v) => {
                            this.axis.annotations?.updateText(item.id, { bgOpacity: v });
                        });
                        const currentRadius = parseInt(ann.borderRadius || '4');
                        addSlider('Corner Radius', 0, 50, 1, Number.isFinite(currentRadius) ? currentRadius : 4, (v) => {
                            this.axis.annotations?.updateText(item.id, { borderRadius: `${v}px` });
                        });



                        // Border
                        const currentBorderWidth = ann.borderWidth ?? 1;

                        addHeader('Border');
                        addSlider('Border Width', 0, 10, 1, currentBorderWidth, (v) => {
                            this.axis.annotations?.updateText(item.id, { borderWidth: v });
                        });

                        const currentBorderColor = ann.borderColor || '#cccccc';
                        addColor('Border Color', toHex(currentBorderColor), (v) => {
                            const cur = getLiveText()?.borderColor || '#cccccc';
                            const alpha = parseAlpha(cur);
                            this.axis.annotations?.updateText(item.id, { borderColor: setAlpha(v, alpha) });
                        });

                        addOpacity('Border Opacity', () => {
                            return getLiveText()?.borderColor || '#cccccc';
                        }, (v) => {
                            this.axis.annotations?.updateText(item.id, { borderColor: v });
                        });

                        // Sync
                        const unsubText = this.axis.styleVersion.subscribe(() => {
                            const cur = this.axis.annotations?.getAnnotationById(item.id);
                            if (cur && cur.type === 'text') {
                                // Position
                                if (Math.abs(parseFloat(xInput.value) - cur.x) > 1e-4) xInput.value = cur.x.toString();
                                if (Math.abs(parseFloat(yInput.value) - cur.y) > 1e-4) yInput.value = cur.y.toString();
                                if (Math.abs(parseFloat(wInput.value) - (cur.width || 0)) > 1e-4) wInput.value = (cur.width || 0).toString();
                                if (Math.abs(parseFloat(hInput.value) - (cur.height || 0)) > 1e-4) hInput.value = (cur.height || 0).toString();

                                // Box Sync
                                if (boxStyleInput && cur.boxStyle && cur.boxStyle !== boxStyleInput.value) {
                                    this.refresh(); // Full refresh if style changes (different sliders)
                                    return;
                                }
                                if (paddingInput) {
                                    const p = parseInt(cur.padding || '4');
                                    if (parseInt(paddingInput.value) !== p) paddingInput.value = p.toString();
                                }
                                if (roundingInput) {
                                    const r = cur.rounding ?? 10;
                                    if (parseInt(roundingInput.value) !== r) roundingInput.value = r.toString();
                                }
                                if (toothSizeInput) {
                                    const t = cur.toothSize ?? 5;
                                    if (parseInt(toothSizeInput.value) !== t) toothSizeInput.value = t.toString();
                                }
                                if (arrowDepthInput) {
                                    const t = cur.toothSize ?? 5;
                                    if (parseInt(arrowDepthInput.value) !== t) arrowDepthInput.value = t.toString();
                                }
                                if (rotInput) {
                                    const r = cur.rotation ?? 0;
                                    if (parseInt(rotInput.value) !== r) rotInput.value = r.toString();
                                }
                            }
                        });
                        this.currentCleanup = unsubText;

                        const oldClose = close.onclick;
                        close.onclick = (e) => {
                            unsubText();
                            if (oldClose) oldClose.call(close, e);
                        };

                    } else if (ann.type === 'line') {
                        addHeader('General');
                        addInfo('ID', ann.id || item.id);
                        const annLayers = this.axis.annotations?.layers || [];
                        const lm = this.axis.annotations?.layerManager;
                        if (lm && lm.getItem(item.id)) {
                            addCheckbox('Visible', lm.isVisible(item.id), (v) => {
                                lm.updateItem(item.id, { visible: v });
                                this.axis.onRequestRender?.();
                            });
                        }
                        if (annLayers.length > 0) {
                            addSelect('Layer', annLayers.map((l: { id: string }) => l.id), ann.layer || annLayers[0].id, (v) => {
                                this.axis.annotations?.updateLine(item.id, { layer: v });
                            });
                        }

                        addHeader('Coordinates');
                        const rangeX = this.axis.limits.xmax.get() - this.axis.limits.xmin.get();
                        const rangeY = this.axis.limits.ymax.get() - this.axis.limits.ymin.get();

                        const x1Input = addNumberInput('X1', ann.x1, rangeX / 100, (v) => this.axis.annotations?.updateLine(item.id, { x1: v }));
                        const y1Input = addNumberInput('Y1', ann.y1, rangeY / 100, (v) => this.axis.annotations?.updateLine(item.id, { y1: v }));
                        const x2Input = addNumberInput('X2', ann.x2, rangeX / 100, (v) => this.axis.annotations?.updateLine(item.id, { x2: v }));
                        const y2Input = addNumberInput('Y2', ann.y2, rangeY / 100, (v) => this.axis.annotations?.updateLine(item.id, { y2: v }));

                        // Sync Position (Two-way binding)
                        const unsubLine = this.axis.styleVersion.subscribe(() => {
                            const cur = this.axis.annotations?.getAnnotationById(item.id);
                            if (cur && cur.type === 'line') {
                                if (Math.abs(parseFloat(x1Input.value) - cur.x1) > 1e-4) x1Input.value = cur.x1.toString();
                                if (Math.abs(parseFloat(y1Input.value) - cur.y1) > 1e-4) y1Input.value = cur.y1.toString();
                                if (Math.abs(parseFloat(x2Input.value) - cur.x2) > 1e-4) x2Input.value = cur.x2.toString();
                                if (Math.abs(parseFloat(y2Input.value) - cur.y2) > 1e-4) y2Input.value = cur.y2.toString();
                            }
                        });

                        const oldClose = close.onclick;
                        close.onclick = (e) => {
                            unsubLine();
                            if (oldClose) oldClose.call(close, e);
                        };

                        addHeader('Style');
                        // Helper
                        const toHex = (c: string | undefined) => {
                            if (!c) return '#000000';
                            if (c.startsWith('#')) return c;
                            return c; // Fallback
                        };

                        addColor('Color', toHex(ann.color), (v) => {
                            this.axis.annotations?.updateLine(item.id, { color: v });
                        });

                        addSlider('Opacity', 0, 1, 0.05, ann.opacity ?? 1, (v) => {
                            this.axis.annotations?.updateLine(item.id, { opacity: v });
                        });

                        addSlider('Width', 1, 20, 1, ann.width || 2, (v) => {
                            this.axis.annotations?.updateLine(item.id, { width: v });
                        });
                        addCheckbox('Dashed', !!ann.dashed, (v) => {
                            this.axis.annotations?.updateLine(item.id, { dashed: v });
                        });

                        addHeader('Arrows');
                        addCheckbox('Start Arrow', !!ann.arrowStart, (v) => this.axis.annotations?.updateLine(item.id, { arrowStart: v }));
                        addCheckbox('End Arrow', !!ann.arrowEnd, (v) => this.axis.annotations?.updateLine(item.id, { arrowEnd: v }));

                        addSlider('Arrow Size', 5, 30, 1, ann.arrowSize || 10, (v) => {
                            this.axis.annotations?.updateLine(item.id, { arrowSize: v });
                        });



                    } else if (ann.type === 'path') {
                        addHeader('General');
                        addInfo('ID', ann.id || item.id);
                        addInfo('Points', `${ann.points.length}`);
                        const annLayers = this.axis.annotations?.layers || [];
                        const lm = this.axis.annotations?.layerManager;
                        if (lm && lm.getItem(item.id)) {
                            addCheckbox('Visible', lm.isVisible(item.id), (v) => {
                                lm.updateItem(item.id, { visible: v });
                                this.axis.onRequestRender?.();
                            });
                        }
                        if (annLayers.length > 0) {
                            addSelect('Layer', annLayers.map((l: { id: string }) => l.id), ann.layer || annLayers[0].id, (v) => {
                                this.axis.annotations?.updatePath(item.id, { layer: v });
                            });
                        }
                        addSelect('Reference', ['data', 'axes', 'figure', 'pixel'], ann.ref || 'data', (v) => {
                            this.axis.annotations?.updatePath(item.id, { ref: v as 'data' | 'axes' | 'figure' | 'pixel' });
                        });

                        addHeader('Style');
                        const ctx = document.createElement('canvas').getContext('2d');
                        if (ctx) ctx.fillStyle = ann.color || '#0ea5e9';
                        const colorHex = (ctx?.fillStyle as string) || '#0ea5e9';
                        addColor('Color', colorHex, (v) => {
                            this.axis.annotations?.updatePath(item.id, { color: v });
                        });
                        addSlider('Width', 1, 20, 1, ann.width ?? 2, (v) => {
                            this.axis.annotations?.updatePath(item.id, { width: v });
                        });
                        addSlider('Opacity', 0, 1, 0.05, ann.opacity ?? 1, (v) => {
                            this.axis.annotations?.updatePath(item.id, { opacity: v });
                        });
                        addCheckbox('Dashed', !!ann.dashed, (v) => {
                            this.axis.annotations?.updatePath(item.id, { dashed: v });
                        });
                        addCheckbox('Closed', !!ann.closed, (v) => {
                            this.axis.annotations?.updatePath(item.id, { closed: v });
                        });
                        addCheckbox('Smooth', !!ann.smooth, (v) => {
                            this.axis.annotations?.updatePath(item.id, { smooth: v });
                        });
                        addSlider('Tension', 0, 1, 0.05, ann.smoothTension ?? 0.5, (v) => {
                            this.axis.annotations?.updatePath(item.id, { smoothTension: v });
                        });

                        if (ann.points.length > 0) {
                            addHeader('Start Point');
                            const rangeX = this.axis.limits.xmax.get() - this.axis.limits.xmin.get();
                            const rangeY = this.axis.limits.ymax.get() - this.axis.limits.ymin.get();
                            const stepX = Math.max(1e-6, rangeX / 100);
                            const stepY = Math.max(1e-6, rangeY / 100);
                            addNumberInput('Start X', ann.points[0].x, stepX, (v) => {
                                const next = ann.points.map((pt) => ({ x: pt.x, y: pt.y }));
                                next[0].x = v;
                                this.axis.annotations?.updatePath(item.id, { points: next });
                            });
                            addNumberInput('Start Y', ann.points[0].y, stepY, (v) => {
                                const next = ann.points.map((pt) => ({ x: pt.x, y: pt.y }));
                                next[0].y = v;
                                this.axis.annotations?.updatePath(item.id, { points: next });
                            });
                            if (ann.points.length > 1) {
                                const idx = ann.points.length - 1;
                                addHeader('End Point');
                                addNumberInput('End X', ann.points[idx].x, stepX, (v) => {
                                    const next = ann.points.map((pt) => ({ x: pt.x, y: pt.y }));
                                    next[idx].x = v;
                                    this.axis.annotations?.updatePath(item.id, { points: next });
                                });
                                addNumberInput('End Y', ann.points[idx].y, stepY, (v) => {
                                    const next = ann.points.map((pt) => ({ x: pt.x, y: pt.y }));
                                    next[idx].y = v;
                                    this.axis.annotations?.updatePath(item.id, { points: next });
                                });
                            }
                        }
                    } else if (ann.type === 'band') {
                        addHeader('General');
                        addInfo('ID', ann.id || item.id);
                        const annLayers = this.axis.annotations?.layers || [];
                        const lm = this.axis.annotations?.layerManager;
                        if (lm && lm.getItem(item.id)) {
                            addCheckbox('Visible', lm.isVisible(item.id), (v) => {
                                lm.updateItem(item.id, { visible: v });
                                this.axis.onRequestRender?.();
                            });
                        }
                        if (annLayers.length > 0) {
                            addSelect('Layer', annLayers.map((l: { id: string }) => l.id), ann.layer || annLayers[0].id, (v) => {
                                this.axis.annotations?.updateBand(item.id, { layer: v });
                            });
                        }
                        addSelect('Axis', ['x', 'y'], ann.axis, (v) => {
                            this.axis.annotations?.updateBand(item.id, { axis: v as any });
                        });

                        // Fill
                        const currentColor = ann.color || 'rgba(0,120,255,0.3)';
                        // Parse rgba string... simple regex for demo
                        // Or keep simpler: assume hex or generic
                        // For now, let's just support simple color picking which returns hex.
                        // We need to parse the existing rgba/hex to hex for the input.
                        // Simple hack: create a temp element
                        const ctx = document.createElement('canvas').getContext('2d');
                        ctx!.fillStyle = currentColor;
                        const fillHex = ctx!.fillStyle as string; // Valid hex

                        addColor('Fill Color', fillHex, (v) => this.axis.annotations?.updateBand(item.id, { color: v })); // This might lose opacity if we just set hex
                        addSlider('Opacity', 0, 1, 0.05, ann.opacity ?? 0.3, (v) => this.axis.annotations?.updateBand(item.id, { opacity: v }));

                        // Position & Size
                        addHeader('Position');
                        const isX = ann.axis === 'x';
                        const labelMin = isX ? 'Start (X)' : 'Start (Y)';
                        const labelMax = isX ? 'End (X)' : 'End (Y)';

                        // Step prediction? 
                        const range = isX ? (this.axis.limits.xmax.get() - this.axis.limits.xmin.get()) : (this.axis.limits.ymax.get() - this.axis.limits.ymin.get());
                        const step = range / 1000;

                        const minInput = addNumberInput(labelMin, ann.min, step, (v) => this.axis.annotations?.updateBand(item.id, { min: v }));
                        const maxInput = addNumberInput(labelMax, ann.max, step, (v) => this.axis.annotations?.updateBand(item.id, { max: v }));

                        // Sync Position
                        const unsubBand = this.axis.styleVersion.subscribe(() => {
                            const cur = this.axis.annotations?.getAnnotationById(item.id);
                            if (cur && cur.type === 'band') { // Type guard
                                if (Math.abs(parseFloat(minInput.value) - cur.min) > step) minInput.value = cur.min.toString();
                                if (Math.abs(parseFloat(maxInput.value) - cur.max) > step) maxInput.value = cur.max.toString();
                            }
                        });
                        // Cleanup
                        const oldClose = close.onclick;
                        close.onclick = (e) => {
                            unsubBand();
                            if (oldClose) oldClose.call(close, e);
                        };



                        // Edges
                        addHeader('Border');
                        const edgeColor = ann.edgeColor || '#000000';
                        addColor('Edge Color', edgeColor, (v) => this.axis.annotations?.updateBand(item.id, { edgeColor: v }));
                        addSlider('Edge Width', 0, 5, 1, ann.edgeWidth ?? 0, (v) => this.axis.annotations?.updateBand(item.id, { edgeWidth: v }));
                    } else if (ann.type === 'box') {
                        log.debug('Open Settings Box', ann);
                        addHeader('General');
                        addInfo('ID', ann.id || item.id);
                        const annLayers = this.axis.annotations?.layers || [];
                        const lm = this.axis.annotations?.layerManager;
                        if (lm && lm.getItem(item.id)) {
                            addCheckbox('Visible', lm.isVisible(item.id), (v) => {
                                lm.updateItem(item.id, { visible: v });
                                this.axis.onRequestRender?.();
                            });
                        }
                        if (annLayers.length > 0) {
                            addSelect('Layer', annLayers.map((l: { id: string }) => l.id), ann.layer || annLayers[0].id, (v) => {
                                this.axis.annotations?.updateBox(item.id, { layer: v });
                            });
                        }

                        addHeader('Bounds');
                        const rangeX = this.axis.limits.xmax.get() - this.axis.limits.xmin.get();
                        const rangeY = this.axis.limits.ymax.get() - this.axis.limits.ymin.get();
                        const stepX = rangeX / 100;
                        const stepY = rangeY / 100;
                        addNumberInput('X Min', ann.xmin, stepX, (v) => this.axis.annotations?.updateBox(item.id, { xmin: v }));
                        addNumberInput('X Max', ann.xmax, stepX, (v) => this.axis.annotations?.updateBox(item.id, { xmax: v }));
                        addNumberInput('Y Min', ann.ymin, stepY, (v) => this.axis.annotations?.updateBox(item.id, { ymin: v }));
                        addNumberInput('Y Max', ann.ymax, stepY, (v) => this.axis.annotations?.updateBox(item.id, { ymax: v }));

                        if (!ann.insetId) {
                            addHeader('Style');
                            const ctx = document.createElement('canvas').getContext('2d');
                            const boxColor = ann.color || 'rgba(0, 120, 255, 0.1)';
                            if (ctx) ctx.fillStyle = boxColor;
                            const fillHex = (ctx?.fillStyle as string) || '#0078ff';
                            addColor('Fill Color', fillHex, (v) => {
                                this.axis.annotations?.updateBox(item.id, { color: v });
                            });
                            addSlider('Opacity', 0, 1, 0.05, ann.opacity ?? 0.1, (v) => {
                                this.axis.annotations?.updateBox(item.id, { opacity: v });
                            });
                            const borderHex = ann.edgeColor || '#007bff';
                            addColor('Border Color', borderHex, (v) => this.axis.annotations?.updateBox(item.id, { edgeColor: v }));
                            addSlider('Border Width', 0, 10, 1, Number(ann.edgeWidth ?? 2), (v) => this.axis.annotations?.updateBox(item.id, { edgeWidth: v }));
                        }

                        if (ann.insetId) {
                            const inset = this.axis.annotations?.getInsetById(ann.insetId);
                            if (inset && inset.axis) {
                                // Source Box Settings
                                addHeader('Source Box Look');
                                // Default color? 
                                // We need a helper to read current style or opt?
                                // Opts are authoritative.
                                const boxColor = ann.color || 'rgba(0, 120, 255, 0.1)';
                                // Simple parsing for initial value of color/opacity
                                // Assuming hex for color picker?
                                // Let's just default to blue if generic.
                                // Or use a helper context?
                                let initialHex = '#0078ff';
                                try {
                                    const ctx = document.createElement('canvas').getContext('2d');
                                    ctx!.fillStyle = boxColor;
                                    const fs = ctx!.fillStyle;
                                    if (typeof fs === 'string') initialHex = fs;
                                } catch (e) { }

                                addColor('Box Color', initialHex, (v) => {
                                    // Update color (preserving opacity? No, separate slider)
                                    // We'll construct rgba?
                                    // Or just set 'color' to hex and rely on opacity prop.
                                    // updateBox handles this combination.
                                    this.axis.annotations?.updateBox(item.id, { color: v });
                                });
                                addSlider('Box Opacity', 0, 1, 0.05, ann.opacity ?? 0.1, (v) => {
                                    this.axis.annotations?.updateBox(item.id, { opacity: v });
                                });

                                const boxBorder = ann.edgeColor || '#007bff';
                                addColor('Border Color', boxBorder, (v) => this.axis.annotations?.updateBox(item.id, { edgeColor: v }));
                                addSlider('Border Width', 0, 10, 1, Number(ann.edgeWidth ?? 2), (v) => this.axis.annotations?.updateBox(item.id, { edgeWidth: v }));

                                // Always Show Source Box (Moved here, simplified)
                                if (inset.sourceBoxId) {
                                    const source = this.axis.annotations?.getAnnotationById(inset.sourceBoxId);
                                    if (source && source.type === 'box') {
                                        addCheckbox('Always Show Source Box', source.visible ?? false, (v) => {
                                            this.axis.annotations?.updateBox(inset.sourceBoxId, { visible: v });
                                        });
                                    }
                                }

                                addHeader('Inset Position & Size');
                                // Using Sliders for normalized viewport coordinates (0.0 - 1.0)
                                const vp = inset.axis.viewport;
                                const xSlider = addSlider('X Position', 0, 1, 0.01, vp.x, (v) => {
                                    const c = inset.axis.viewport;
                                    c.x = v;
                                    inset.axis.setOpts({ viewport: c });
                                });
                                const ySlider = addSlider('Y Position', 0, 1, 0.01, vp.y, (v) => {
                                    const c = inset.axis.viewport;
                                    c.y = v;
                                    inset.axis.setOpts({ viewport: c });
                                });
                                const wSlider = addSlider('Width', 0.05, 1, 0.01, vp.w, (v) => {
                                    const c = inset.axis.viewport;
                                    c.w = v;
                                    inset.axis.setOpts({ viewport: c });
                                });
                                const hSlider = addSlider('Height', 0.05, 1, 0.01, vp.h, (v) => {
                                    const c = inset.axis.viewport;
                                    c.h = v;
                                    inset.axis.setOpts({ viewport: c });
                                });

                                // Subscribe to Inset Axis changes (drag/resize)
                                const unsubVP = inset.axis.styleVersion.subscribe(() => {
                                    const cur = inset.axis.viewport;
                                    // Update Sliders if value changed externally (or by us, but that's fine)
                                    // Use setAttribute/value to update UI
                                    // Note: We need to update the text span too if we want full polish, 
                                    // but input.value is main thing. 
                                    // The helpers embedded the text update in the input.oninput, 
                                    // so changing .value programmatically won't update the text span unless we fix that.
                                    // For now, let's just update the input value so user sees position.
                                    if (Math.abs(parseFloat(xSlider.value) - cur.x) > 0.001) xSlider.value = cur.x.toFixed(3);
                                    if (Math.abs(parseFloat(ySlider.value) - cur.y) > 0.001) ySlider.value = cur.y.toFixed(3);
                                    if (Math.abs(parseFloat(wSlider.value) - cur.w) > 0.001) wSlider.value = cur.w.toFixed(3);
                                    if (Math.abs(parseFloat(hSlider.value) - cur.h) > 0.001) hSlider.value = cur.h.toFixed(3);
                                });

                                // Clean up subscription when panel closes
                                const oldClose = close.onclick;
                                close.onclick = (e) => {
                                    unsubVP();
                                    if (oldClose) oldClose.call(close, e);
                                };

                                addHeader('Inset Background');
                                const bg = inset.axis.backgroundColor || [1, 1, 1, 1];

                                addColor('Background', floatToHex(bg), (v) => {
                                    const old = inset.axis.backgroundColor || [1, 1, 1, 1];
                                    const newC = hexToFloat(v, old[3]);
                                    inset.axis.setOpts({ backgroundColor: newC });
                                });

                                addSlider('Opacity', 0, 1, 0.05, bg[3], (v) => {
                                    const old = inset.axis.backgroundColor || [1, 1, 1, 1];
                                    const newC = [...old];
                                    newC[3] = v;
                                    inset.axis.setOpts({ backgroundColor: newC });
                                });

                                addHeader('Layout (Margins)');
                                const m = inset.axis.margins;
                                addSlider('Top', 0, 100, 1, m.top, (v) => {
                                    inset.axis.margins.top = v;
                                    inset.axis.onRequestRender?.();
                                });
                                addSlider('Bottom', 0, 100, 1, m.bottom, (v) => {
                                    inset.axis.margins.bottom = v;
                                    inset.axis.onRequestRender?.();
                                });
                                addSlider('Left', 0, 100, 1, m.left, (v) => {
                                    inset.axis.margins.left = v;
                                    inset.axis.onRequestRender?.();
                                });
                                addSlider('Right', 0, 100, 1, m.right, (v) => {
                                    inset.axis.margins.right = v;
                                    inset.axis.onRequestRender?.();
                                });

                                addHeader('Titles');
                                addTextInput('Plot Title', inset.axis.title ?? '', (v) => {
                                    inset.axis.title = v;
                                    inset.axis.onRequestRender?.();
                                });
                                addTextInput('X Label', inset.axis.xTitle ?? '', (v) => {
                                    inset.axis.xTitle = v;
                                    inset.axis.onRequestRender?.();
                                });
                                addTextInput('Y Label', inset.axis.yTitle ?? '', (v) => {
                                    inset.axis.yTitle = v;
                                    inset.axis.onRequestRender?.();
                                });

                                const theme = inset.axis.theme;
                                if (theme) {
                                    // Axis Borders (Inner/Outer)
                                    if (theme.innerBorder) {
                                        addHeader('Inner Frame');
                                        addCheckbox('Visible', theme.innerBorder.visible, (v) => {
                                            inset.axis.setOpts({ theme: { innerBorder: { visible: v } } });
                                        });
                                        addColor('Color', theme.innerBorder.color, (v) => {
                                            inset.axis.setOpts({ theme: { innerBorder: { color: v } } });
                                        });
                                        addOpacity('Opacity', () => theme.innerBorder.color, (v) => {
                                            inset.axis.setOpts({ theme: { innerBorder: { color: v } } });
                                        });
                                        addSlider('Width', 1, 10, 1, theme.innerBorder.width, (v) => {
                                            inset.axis.setOpts({ theme: { innerBorder: { width: v } } });
                                        });
                                    }
                                    if (theme.outerBorder) {
                                        addHeader('Outer Frame');
                                        addCheckbox('Visible', theme.outerBorder.visible, (v) => {
                                            inset.axis.setOpts({ theme: { outerBorder: { visible: v } } });
                                        });
                                        addColor('Color', theme.outerBorder.color, (v) => {
                                            inset.axis.setOpts({ theme: { outerBorder: { color: v } } });
                                        });
                                        addOpacity('Opacity', () => theme.outerBorder.color, (v) => {
                                            inset.axis.setOpts({ theme: { outerBorder: { color: v } } });
                                        });
                                        addSlider('Width', 1, 10, 1, theme.outerBorder.width, (v) => {
                                            inset.axis.setOpts({ theme: { outerBorder: { width: v } } });
                                        });
                                    }

                                    if (theme.grid?.major) {
                                        addHeader('Grid');
                                        addCheckbox('Show Major', theme.grid.major.visible, (v) => {
                                            inset.axis.setOpts({ theme: { grid: { major: { visible: v } } } });
                                        });
                                        addColor('Major Color', theme.grid.major.color, (v) => {
                                            inset.axis.setOpts({ theme: { grid: { major: { color: v } } } });
                                        });
                                        addSlider('Major Width', 0.5, 4, 0.5, theme.grid.major.width, (v) => {
                                            inset.axis.setOpts({ theme: { grid: { major: { width: v } } } });
                                        });

                                        if (theme.grid.minor) {
                                            addCheckbox('Show Minor', theme.grid.minor.visible, (v) => {
                                                inset.axis.setOpts({ theme: { grid: { minor: { visible: v } } } });
                                            });
                                            addColor('Minor Color', theme.grid.minor.color, (v) => {
                                                inset.axis.setOpts({ theme: { grid: { minor: { color: v } } } });
                                            });
                                            addSlider('Minor Width', 0.5, 3, 0.5, theme.grid.minor.width, (v) => {
                                                inset.axis.setOpts({ theme: { grid: { minor: { width: v } } } });
                                            });
                                        }
                                    }

                                    if (theme.ticks?.major) {
                                        addHeader('Ticks');
                                        addCheckbox('Show Major', theme.ticks.major.visible, (v) => {
                                            inset.axis.setOpts({ theme: { ticks: { major: { visible: v } } } });
                                        });
                                        addColor('Major Color', theme.ticks.major.color, (v) => {
                                            inset.axis.setOpts({ theme: { ticks: { major: { color: v } } } });
                                        });
                                        addSlider('Major Length', 2, 20, 1, theme.ticks.major.length, (v) => {
                                            inset.axis.setOpts({ theme: { ticks: { major: { length: v } } } });
                                        });
                                        addSlider('Major Width', 0.5, 6, 0.5, theme.ticks.major.width, (v) => {
                                            inset.axis.setOpts({ theme: { ticks: { major: { width: v } } } });
                                        });
                                        addSelect('Major Direction', ['in', 'out', 'center'], theme.ticks.major.direction, (v) => {
                                            inset.axis.setOpts({ theme: { ticks: { major: { direction: v as any } } } });
                                        });

                                        if (theme.ticks.minor) {
                                            addCheckbox('Show Minor', theme.ticks.minor.visible, (v) => {
                                                inset.axis.setOpts({ theme: { ticks: { minor: { visible: v } } } });
                                            });
                                            addColor('Minor Color', theme.ticks.minor.color, (v) => {
                                                inset.axis.setOpts({ theme: { ticks: { minor: { color: v } } } });
                                            });
                                            addSlider('Minor Length', 1, 12, 1, theme.ticks.minor.length, (v) => {
                                                inset.axis.setOpts({ theme: { ticks: { minor: { length: v } } } });
                                            });
                                            addSlider('Minor Width', 0.5, 4, 0.5, theme.ticks.minor.width, (v) => {
                                                inset.axis.setOpts({ theme: { ticks: { minor: { width: v } } } });
                                            });
                                            addSelect('Minor Direction', ['in', 'out', 'center'], theme.ticks.minor.direction, (v) => {
                                                inset.axis.setOpts({ theme: { ticks: { minor: { direction: v as any } } } });
                                            });
                                        }
                                    }

                                    if (theme.xAxis) {
                                        addHeader('X Axis');
                                        addCheckbox('Visible', theme.xAxis.visible, (v) => {
                                            inset.axis.setOpts({ theme: { xAxis: { visible: v } } });
                                        });
                                        addColor('Color', theme.xAxis.color, (v) => {
                                            inset.axis.setOpts({ theme: { xAxis: { color: v } } });
                                        });
                                        addOpacity('Opacity', () => theme.xAxis.color, (v) => {
                                            inset.axis.setOpts({ theme: { xAxis: { color: v } } });
                                        });
                                        addSlider('Thickness', 1, 10, 1, theme.xAxis.width, (v) => {
                                            inset.axis.setOpts({ theme: { xAxis: { width: v } } });
                                        });
                                    }

                                    if (theme.yAxis) {
                                        addHeader('Y Axis');
                                        addCheckbox('Visible', theme.yAxis.visible, (v) => {
                                            inset.axis.setOpts({ theme: { yAxis: { visible: v } } });
                                        });
                                        addColor('Color', theme.yAxis.color, (v) => {
                                            inset.axis.setOpts({ theme: { yAxis: { color: v } } });
                                        });
                                        addOpacity('Opacity', () => theme.yAxis.color, (v) => {
                                            inset.axis.setOpts({ theme: { yAxis: { color: v } } });
                                        });
                                        addSlider('Thickness', 1, 10, 1, theme.yAxis.width, (v) => {
                                            inset.axis.setOpts({ theme: { yAxis: { width: v } } });
                                        });
                                    }

                                    // Initialize distinct label themes if missing (backward compatibility)
                                    if (!theme.xLabels) theme.xLabels = { ...theme.labels };
                                    if (!theme.yLabels) theme.yLabels = { ...theme.labels };

                                    addHeader('X Axis Labels');
                                    addCheckbox('Visible', theme.xLabels.visible, (v) => {
                                        inset.axis.setOpts({ theme: { xLabels: { visible: v } } });
                                    });
                                    addColor('Color', theme.xLabels.color, (v) => {
                                        inset.axis.setOpts({ theme: { xLabels: { color: v } } });
                                    });
                                    addOpacity('Opacity', () => theme.xLabels.color, (v) => {
                                        inset.axis.setOpts({ theme: { xLabels: { color: v } } });
                                    });
                                    addSlider('Size', 8, 24, 1, theme.xLabels.fontSize, (v) => {
                                        inset.axis.setOpts({ theme: { xLabels: { fontSize: v } } });
                                    });
                                    const xPrecInset = Number.isFinite(theme.xLabels.precision as number) ? (theme.xLabels.precision as number) : -1;
                                    addNumberInput('Precision (-1=auto)', xPrecInset, 1, (v) => {
                                        inset.axis.setOpts({ theme: { xLabels: { precision: v >= 0 ? v : undefined } } });
                                    });
                                    addSelect('Format', ['auto', 'sci', 'si', 'eng'], theme.xLabels.format ?? 'auto', (v) => {
                                        inset.axis.setOpts({ theme: { xLabels: { format: v as any } } });
                                    });

                                    addHeader('Y Axis Labels');
                                    addCheckbox('Visible', theme.yLabels.visible, (v) => {
                                        inset.axis.setOpts({ theme: { yLabels: { visible: v } } });
                                    });
                                    addColor('Color', theme.yLabels.color, (v) => {
                                        inset.axis.setOpts({ theme: { yLabels: { color: v } } });
                                    });
                                    addOpacity('Opacity', () => theme.yLabels.color, (v) => {
                                        inset.axis.setOpts({ theme: { yLabels: { color: v } } });
                                    });
                                    addSlider('Size', 8, 24, 1, theme.yLabels.fontSize, (v) => {
                                        inset.axis.setOpts({ theme: { yLabels: { fontSize: v } } });
                                    });
                                    const yPrecInset = Number.isFinite(theme.yLabels.precision as number) ? (theme.yLabels.precision as number) : -1;
                                    addNumberInput('Precision (-1=auto)', yPrecInset, 1, (v) => {
                                        inset.axis.setOpts({ theme: { yLabels: { precision: v >= 0 ? v : undefined } } });
                                    });
                                    addSelect('Format', ['auto', 'sci', 'si', 'eng'], theme.yLabels.format ?? 'auto', (v) => {
                                        inset.axis.setOpts({ theme: { yLabels: { format: v as any } } });
                                    });
                                }
                            }
                        }
                    }
                }
            } else if (item.type === 'axis') {
                const theme = this.axis.theme;
                if (theme) {
                    // Initialize distinct label themes if missing
                    if (!theme.xLabels) theme.xLabels = { ...theme.labels };
                    if (!theme.yLabels) theme.yLabels = { ...theme.labels };

                    addHeader('Rendering');
                    const currentMode = getAaMode();
                    const msaaLabel = getRequestedMsaaCount() >= 8 ? 'MSAA 8x' : 'MSAA 4x';
                    const currentLabel = currentMode === 'msaa' ? msaaLabel : (reverseAaModeMap as Record<string, string>)[currentMode] || 'None';
                    addSelect('Anti-Aliasing', ['None', 'MSAA 4x', 'MSAA 8x', 'FXAA', 'SMAA', 'Combined'], currentLabel, v => {
                        const mode = (aaModeMap as Record<string, string>)[v];
                        if (mode === 'msaa8') {
                            setMsaaCount(8);
                        } else if (mode === 'msaa') {
                            setMsaaCount(4);
                        } else {
                            setAaMode(mode as 'none' | 'msaa' | 'fxaa' | 'smaa' | 'combined');
                        }
                        this.axis.resetPipeline(); // Assuming resetPipeline() exists on Axis (it does)
                        // this.axis.onRequestRender?.(); // Redundant resetPipeline triggers render usually? No.
                        if (this.axis.onRequestRender) this.axis.onRequestRender();
                        setTimeout(() => this.refresh(), 10); // Refresh to show thresh sliders
                    });

                    const lm = this.axis.annotations?.layerManager;
                    if (lm) {
                        addHeader('Layers Visibility');
                        for (const layer of lm.getLayers()) {
                            addCheckbox(layer.name, layer.visible, (v) => {
                                lm.setLayerVisible(layer.id, v);
                                this.axis.onRequestRender?.();
                            });
                        }
                    }

                    addHeader('Performance');
                    const perf = getPerformanceConfig();
                    addSelect('LOD Mode', ['off', 'auto', 'force'], perf.lodMode, (v) => {
                        setPerformanceConfig({ lodMode: v as any });
                        this.axis.onRequestRender?.();
                    });
                    addSelect('LOD Strategy', ['minmax', 'stride'], perf.lodStrategy, (v) => {
                        setPerformanceConfig({ lodStrategy: v as any });
                        this.axis.onRequestRender?.();
                    });
                    addSlider('LOD Resolution', 0.5, 8, 0.5, perf.lodResolution, (v) => {
                        setPerformanceConfig({ lodResolution: v });
                        this.axis.onRequestRender?.();
                    });
                    addNumberInput('LOD Min Points', perf.lodMinPoints, 1000, (v) => {
                        setPerformanceConfig({ lodMinPoints: v });
                        this.axis.onRequestRender?.();
                    });
                    addNumberInput('Scatter Max Points', perf.scatterMaxPoints, 1000, (v) => {
                        setPerformanceConfig({ scatterMaxPoints: v });
                        this.axis.onRequestRender?.();
                    });
                    addSelect('Scatter Sampling', ['stride'], perf.scatterSampling, (v) => {
                        setPerformanceConfig({ scatterSampling: v as any });
                        this.axis.onRequestRender?.();
                    });

                    addHeader('Scales');
                    addSelect('X Scale', ['linear', 'log', 'symlog'], this.axis.xScale, (v) => {
                        this.axis.xScale = v as any;
                        this.axis.onRequestRender?.();
                        setTimeout(() => this.refresh(), 10); // Refresh to show thresh sliders
                    });
                    if (this.axis.xScale === 'symlog') {
                        addSlider('X LinThresh', 0.1, 10, 0.1, this.axis.xLinearThresh, (v) => {
                            this.axis.xLinearThresh = v;
                            this.axis.onRequestRender?.();
                        });
                    }

                    addSelect('Y Scale', ['linear', 'log', 'symlog'], this.axis.yScale, (v) => {
                        this.axis.yScale = v as any;
                        this.axis.onRequestRender?.();
                        setTimeout(() => this.refresh(), 10);
                    });
                    if (this.axis.yScale === 'symlog') {
                        addSlider('Y LinThresh', 0.1, 10, 0.1, this.axis.yLinearThresh, (v) => {
                            this.axis.yLinearThresh = v;
                            this.axis.onRequestRender?.();
                        });
                    }

                    addHeader('Titles');
                    addTextInput('Plot Title', this.axis.title ?? '', (v) => {
                        this.axis.title = v;
                        this.axis.onRequestRender?.();
                    });
                    addTextInput('X Label', this.axis.xTitle ?? '', (v) => {
                        this.axis.xTitle = v;
                        this.axis.onRequestRender?.();
                    });
                    addTextInput('Y Label', this.axis.yTitle ?? '', (v) => {
                        this.axis.yTitle = v;
                        this.axis.onRequestRender?.();
                    });

                    if (theme.grid?.major) {
                        addHeader('Grid');
                        addCheckbox('Show Major', theme.grid.major.visible, (v) => {
                            this.axis.setOpts({ theme: { grid: { major: { visible: v } } } });
                        });
                        addColor('Major Color', theme.grid.major.color, (v) => {
                            this.axis.setOpts({ theme: { grid: { major: { color: v } } } });
                        });
                        addSlider('Major Width', 0.5, 4, 0.5, theme.grid.major.width, (v) => {
                            this.axis.setOpts({ theme: { grid: { major: { width: v } } } });
                        });

                        if (theme.grid.minor) {
                            addCheckbox('Show Minor', theme.grid.minor.visible, (v) => {
                                this.axis.setOpts({ theme: { grid: { minor: { visible: v } } } });
                            });
                            addColor('Minor Color', theme.grid.minor.color, (v) => {
                                this.axis.setOpts({ theme: { grid: { minor: { color: v } } } });
                            });
                            addSlider('Minor Width', 0.5, 3, 0.5, theme.grid.minor.width, (v) => {
                                this.axis.setOpts({ theme: { grid: { minor: { width: v } } } });
                            });
                        }
                    }

                    if (theme.ticks?.major) {
                        addHeader('Ticks');
                        addCheckbox('Show Major', theme.ticks.major.visible, (v) => {
                            this.axis.setOpts({ theme: { ticks: { major: { visible: v } } } });
                        });
                        addColor('Major Color', theme.ticks.major.color, (v) => {
                            this.axis.setOpts({ theme: { ticks: { major: { color: v } } } });
                        });
                        addSlider('Major Length', 2, 20, 1, theme.ticks.major.length, (v) => {
                            this.axis.setOpts({ theme: { ticks: { major: { length: v } } } });
                        });
                        addSlider('Major Width', 0.5, 6, 0.5, theme.ticks.major.width, (v) => {
                            this.axis.setOpts({ theme: { ticks: { major: { width: v } } } });
                        });
                        addSelect('Major Direction', ['in', 'out', 'center'], theme.ticks.major.direction, (v) => {
                            this.axis.setOpts({ theme: { ticks: { major: { direction: v as any } } } });
                        });

                        if (theme.ticks.minor) {
                            addCheckbox('Show Minor', theme.ticks.minor.visible, (v) => {
                                this.axis.setOpts({ theme: { ticks: { minor: { visible: v } } } });
                            });
                            addColor('Minor Color', theme.ticks.minor.color, (v) => {
                                this.axis.setOpts({ theme: { ticks: { minor: { color: v } } } });
                            });
                            addSlider('Minor Length', 1, 12, 1, theme.ticks.minor.length, (v) => {
                                this.axis.setOpts({ theme: { ticks: { minor: { length: v } } } });
                            });
                            addSlider('Minor Width', 0.5, 4, 0.5, theme.ticks.minor.width, (v) => {
                                this.axis.setOpts({ theme: { ticks: { minor: { width: v } } } });
                            });
                            addSelect('Minor Direction', ['in', 'out', 'center'], theme.ticks.minor.direction, (v) => {
                                this.axis.setOpts({ theme: { ticks: { minor: { direction: v as any } } } });
                            });
                        }
                    }

                    if (theme.xAxis) {
                        addHeader('X Axis');
                        addCheckbox('Visible', theme.xAxis.visible, (v) => {
                            this.axis.setOpts({ theme: { xAxis: { visible: v } } });
                        });
                        addColor('Color', theme.xAxis.color, (v) => {
                            this.axis.setOpts({ theme: { xAxis: { color: v } } });
                        });
                    }

                    if (theme.yAxis) {
                        addHeader('Y Axis');
                        addCheckbox('Visible', theme.yAxis.visible, (v) => {
                            this.axis.setOpts({ theme: { yAxis: { visible: v } } });
                        });
                        addColor('Color', theme.yAxis.color, (v) => {
                            this.axis.setOpts({ theme: { yAxis: { color: v } } });
                        });
                    }

                    addHeader('X Axis Labels');
                    addCheckbox('Visible', theme.xLabels.visible, (v) => {
                        this.axis.setOpts({ theme: { xLabels: { visible: v } } });
                    });
                    addColor('Color', theme.xLabels.color, (v) => {
                        this.axis.setOpts({ theme: { xLabels: { color: v } } });
                    });
                    addSlider('Size', 8, 24, 1, theme.xLabels.fontSize, (v) => {
                        this.axis.setOpts({ theme: { xLabels: { fontSize: v } } });
                    });
                    const xPrec = Number.isFinite(theme.xLabels.precision as number) ? (theme.xLabels.precision as number) : -1;
                    addNumberInput('Precision (-1=auto)', xPrec, 1, (v) => {
                        this.axis.setOpts({ theme: { xLabels: { precision: v >= 0 ? v : undefined } } });
                    });
                    addSelect('Format', ['auto', 'sci', 'si', 'eng'], theme.xLabels.format ?? 'auto', (v) => {
                        this.axis.setOpts({ theme: { xLabels: { format: v as any } } });
                    });

                    addHeader('Y Axis Labels');
                    addCheckbox('Visible', theme.yLabels.visible, (v) => {
                        this.axis.setOpts({ theme: { yLabels: { visible: v } } });
                    });
                    addColor('Color', theme.yLabels.color, (v) => {
                        this.axis.setOpts({ theme: { yLabels: { color: v } } });
                    });
                    addSlider('Size', 8, 24, 1, theme.yLabels.fontSize, (v) => {
                        this.axis.setOpts({ theme: { yLabels: { fontSize: v } } });
                    });
                    const yPrec = Number.isFinite(theme.yLabels.precision as number) ? (theme.yLabels.precision as number) : -1;
                    addNumberInput('Precision (-1=auto)', yPrec, 1, (v) => {
                        this.axis.setOpts({ theme: { yLabels: { precision: v >= 0 ? v : undefined } } });
                    });
                    addSelect('Format', ['auto', 'sci', 'si', 'eng'], theme.yLabels.format ?? 'auto', (v) => {
                        this.axis.setOpts({ theme: { yLabels: { format: v as any } } });
                    });

                    // === Secondary Axes Settings ===
                    addHeader('Secondary X Axis (Top)');
                    addCheckbox('Enabled', this.axis.secondaryX.enabled, (v) => {
                        this.axis.secondaryX.enabled = v;
                        this.axis.styleVersion.set(this.axis.styleVersion.get() + 1);
                    });
                    addSelect('Mode', ['independent', 'linked'], this.axis.secondaryX.mode, (v) => {
                        this.axis.secondaryX.mode = v as 'independent' | 'linked';
                        this.axis.styleVersion.set(this.axis.styleVersion.get() + 1);
                    });
                    addSlider('X Min', -1000, 1000, 1, this.axis.secondaryLimits.xmin.get(), (v) => {
                        this.axis.secondaryLimits.xmin.set(v);
                    });
                    addSlider('X Max', -1000, 1000, 1, this.axis.secondaryLimits.xmax.get(), (v) => {
                        this.axis.secondaryLimits.xmax.set(v);
                    });

                    addHeader('Secondary Y Axis (Right)');
                    addCheckbox('Enabled', this.axis.secondaryY.enabled, (v) => {
                        this.axis.secondaryY.enabled = v;
                        this.axis.styleVersion.set(this.axis.styleVersion.get() + 1);
                    });
                    addSelect('Mode', ['independent', 'linked'], this.axis.secondaryY.mode, (v) => {
                        this.axis.secondaryY.mode = v as 'independent' | 'linked';
                        this.axis.styleVersion.set(this.axis.styleVersion.get() + 1);
                    });
                    addSlider('Y Min', -1000, 1000, 1, this.axis.secondaryLimits.ymin.get(), (v) => {
                        this.axis.secondaryLimits.ymin.set(v);
                    });
                    addSlider('Y Max', -1000, 1000, 1, this.axis.secondaryLimits.ymax.get(), (v) => {
                        this.axis.secondaryLimits.ymax.set(v);
                    });
                }
            }

            this.container.appendChild(panel);
        } catch (e) {
            log.error(e);
            alert('Error settings: ' + e);
        }
    }
}
