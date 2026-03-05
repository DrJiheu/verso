import { Figure } from '../scene/figure';
import { Interaction, type ToolType } from './interaction';
import { AnnotationPanel } from './annotationPanel';
import { GlobalSettingsPanel } from './global-settings';
import { createLayerPanelV2, type LayerPanelV2 } from './layer_panel_v2';
import type { LayerManager } from '../scene/layer_manager';
import { Observable } from '../reactive/observable';
import { CommandRegistry, type ToolbarState } from './toolbar_commands';
import { ItemSettingsPanel } from './item_settings_panel';
import { SavePanel } from './save_panel';
import { PerfHud } from './perf_hud';
import { ResourceHud } from './resource_hud';
import { createLogger } from '../core/log';
import type { AnnotationPerfStats } from './annotations';

const log = createLogger('Toolbar');

export class Toolbar {
    private disposed = false;
    private figure: Figure;
    private parent: HTMLElement;
    private rootEl: HTMLDivElement | null = null;
    private layerPanelV2: LayerPanelV2 | null = null;
    private layerManager: LayerManager | null = null;
    private globalSettingsPanel: GlobalSettingsPanel | null = null;
    private annotationPanel: AnnotationPanel | null = null;
    private itemSettingsPanel: ItemSettingsPanel | null = null;
    private savePanel: SavePanel | null = null;
    private interaction: Interaction;
    private perfHud: PerfHud | null = null;
    private resourceHud: ResourceHud | null = null;

    private commands: CommandRegistry = new CommandRegistry();
    private state: ToolbarState;
    private buttons: Map<string, HTMLButtonElement> = new Map();
    private subscriptions: Array<() => void> = [];
    private escKeyListener?: (e: KeyboardEvent) => void;
    private editAnnotationListener?: EventListener;
    private outsideClickListener?: (e: MouseEvent) => void;
    private rendererStatsUnsub?: () => void;
    private dropdownCloseHandlers: Array<(target: Node | null) => void> = [];
    private selectionToolsBtn: HTMLButtonElement | null = null;
    private selectionToolMenuItems: Map<ToolType, HTMLDivElement> = new Map();

    constructor(figure: Figure, parent: HTMLElement, _plots: any, interaction: Interaction, layerManager?: LayerManager) {
        this.figure = figure;
        this.parent = parent;
        this.interaction = interaction;
        this.layerManager = layerManager || null;

        if (this.figure.toolbar && this.figure.toolbar !== this) {
            this.figure.toolbar.dispose();
        }
        this.figure.toolbar = this;

        this.state = {
            activeTool: new Observable<ToolType>(this.interaction.getTool()),
            panels: new Observable({
                layers: false as boolean,
                annotations: false as boolean,
                settings: false as boolean,
                save: false as boolean
            })
        };

        this.registerCommands();
        this.init();
        this.setupSubscriptions();
    }

    private registerCommands() {
        this.commands.register({
            id: 'view.reset',
            label: 'Reset',
            run: () => this.reset()
        });
        this.commands.register({
            id: 'view.fit',
            label: 'Fit',
            run: () => this.fit()
        });
        this.commands.register({
            id: 'view.perf',
            label: 'Perf',
            run: () => {
                if (!this.perfHud) return;
                this.perfHud.toggle();
                if (this.perfHud.isVisible()) {
                    this.ensurePerfHudStatsSubscription();
                    this.figure.renderer?.requestRender();
                }
            },
            isActive: () => this.perfHud?.isVisible() ?? false
        });
        this.commands.register({
            id: 'view.resources',
            label: 'Resources',
            run: () => this.resourceHud?.toggle(),
            isActive: () => this.resourceHud?.isVisible() ?? false
        });
        this.commands.register({
            id: 'tool.select',
            label: 'Select',
            run: () => this.interaction.setTool('None'),
            isActive: () => this.interaction.getTool() === 'None'
        });
        this.commands.register({
            id: 'tool.pan',
            label: 'Pan',
            run: () => this.interaction.setTool('Pan'),
            isActive: () => this.interaction.getTool() === 'Pan'
        });
        this.commands.register({
            id: 'tool.zoom',
            label: 'Zoom',
            run: () => this.interaction.setTool('Zoom'),
            isActive: () => this.interaction.getTool() === 'Zoom'
        });
        this.commands.register({
            id: 'tool.rect',
            label: 'Rect',
            run: () => this.interaction.setTool('Rect'),
            isActive: () => this.interaction.getTool() === 'Rect'
        });
        this.commands.register({
            id: 'tool.erase',
            label: 'Erase',
            run: () => this.interaction.setTool('Erase'),
            isActive: () => this.interaction.getTool() === 'Erase'
        });
        this.commands.register({
            id: 'tool.brush',
            label: 'Brush',
            run: () => this.interaction.setTool('Brush'),
            isActive: () => this.interaction.getTool() === 'Brush'
        });
        this.commands.register({
            id: 'tool.lasso',
            label: 'Lasso',
            run: () => this.interaction.setTool('Lasso'),
            isActive: () => this.interaction.getTool() === 'Lasso'
        });
        this.commands.register({
            id: 'tool.sliceX',
            label: 'Slice X',
            run: () => this.interaction.setTool('SliceX'),
            isActive: () => this.interaction.getTool() === 'SliceX'
        });
        this.commands.register({
            id: 'tool.sliceY',
            label: 'Slice Y',
            run: () => this.interaction.setTool('SliceY'),
            isActive: () => this.interaction.getTool() === 'SliceY'
        });
        this.commands.register({
            id: 'panel.annotations',
            label: 'Annotations',
            run: () => this.togglePanel('annotations'),
            isActive: () => this.state.panels.get().annotations
        });
        this.commands.register({
            id: 'panel.settings',
            label: 'Settings',
            run: () => this.togglePanel('settings'),
            isActive: () => this.state.panels.get().settings
        });
        this.commands.register({
            id: 'panel.layers',
            label: 'Layers',
            run: () => this.togglePanel('layers'),
            isActive: () => this.state.panels.get().layers
        });
        this.commands.register({
            id: 'panel.save',
            label: 'Save',
            run: () => this.togglePanel('save'),
            isActive: () => this.state.panels.get().save
        });
    }

    private setupSubscriptions() {
        this.subscriptions.push(this.interaction.subscribeToolChange((tool: ToolType) => {
            this.state.activeTool.set(tool);
            this.updateAllBoundStyles();
        }));

        this.subscriptions.push(this.state.panels.subscribe(() => {
            this.updateAllBoundStyles();
        }));

        if (this.layerManager) {
            this.subscriptions.push(this.layerManager.onChange.subscribe(() => this.syncLayerVisibility()));
        }

        // Global Esc to close panels
        this.escKeyListener = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                const p = this.state.panels.get();
                if (p.layers || p.annotations || p.settings || p.save) {
                    this.state.panels.set({ layers: false, annotations: false, settings: false, save: false });
                    this.closeAllPanels();
                }
            }
        };
        window.addEventListener('keydown', this.escKeyListener);
    }

    private togglePanel(name: keyof ToolbarState['panels'] extends Observable<infer T> ? T : any) {
        const panels = { ...this.state.panels.get() };
        const newVal = !panels[name as keyof typeof panels];

        // Close others
        (Object.keys(panels) as (keyof typeof panels)[]).forEach(k => panels[k] = false);
        panels[name as keyof typeof panels] = newVal;

        this.state.panels.set(panels);
        this.syncPanelVisibility();
    }

    private syncPanelVisibility() {
        const p = this.state.panels.get();

        if (p.annotations) {
            if (!this.annotationPanel) this.annotationPanel = new AnnotationPanel(this.interaction, this.parent);
            this.annotationPanel.show();
        } else if (this.annotationPanel) {
            this.annotationPanel.hide();
        }

        if (p.settings) {
            if (!this.globalSettingsPanel) {
                const ax = this.figure.axes[0];
                if (ax) this.globalSettingsPanel = new GlobalSettingsPanel(ax, this.parent);
            }
            this.globalSettingsPanel?.show();
        } else if (this.globalSettingsPanel) {
            this.globalSettingsPanel.hide();
        }

        if (p.layers) {
            if (!this.layerPanelV2 && this.layerManager) {
                const ax = this.figure.axes[0];
                this.layerPanelV2 = createLayerPanelV2({
                    container: this.parent,
                    layerManager: this.layerManager,
                    onOpenSettings: (id: string, type: string) => {
                        if (!this.itemSettingsPanel) {
                            const ax = this.figure.axes[0];
                            this.itemSettingsPanel = new ItemSettingsPanel(ax, this.parent);
                        }

                        let targetType: 'plot' | 'annotation' | 'axis' = 'annotation';
                        if (type === 'plot') targetType = 'plot';
                        else if (type === 'axis') targetType = 'axis';

                        this.itemSettingsPanel.open(id, targetType);
                    },
                    onDeleteItem: (id: string, type: string) => {
                        log.info(`[Layer Panel] Delete ${type}: ${id}`);
                        // Delegate deletion if needed, but LayerPanelV2 handles simple removal via LayerManager.
                        // However, for Annotations/Plots, we should also remove them from Axis to cleanup listeners/DOM?
                        // LayerManager.removeItem only removes from the layer list.
                        // The actual object (Plot/Annotation) remains in Axis.
                        // Ideally we should call axis.removePlot / axis.annotations.removeAnnotation?
                        // For now, let's leave it as console log or implement proper deletion.
                        const ax = this.figure.axes[0];
                        if (type === 'plot') {
                            const idx = ax.plots.findIndex(p => p.id === id);
                            if (idx !== -1) {
                                ax.plots.splice(idx, 1);
                                ax.onRequestRender?.();
                            }
                        } else if (type === 'text' || type === 'shape' || type === 'annotation') {
                            ax.annotations?.removeAnnotation(id);
                        }
                    },
                    onRequestRender: () => ax?.onRequestRender?.()
                });
            }
            this.layerPanelV2?.show();
        } else if (this.layerPanelV2) {
            this.layerPanelV2.hide();
        }

        if (p.save) {
            if (!this.savePanel) {
                this.savePanel = new SavePanel(this.figure, this.parent);
            }
            this.savePanel.show();
        } else if (this.savePanel) {
            this.savePanel.hide();
        }
    }

    private reset() {
        const ax = this.figure.axes[0];
        if (ax) {
            if (ax.camera3D) {
                let xmin = Infinity;
                let xmax = -Infinity;
                let ymin = Infinity;
                let ymax = -Infinity;
                let zmin = Infinity;
                let zmax = -Infinity;
                let found = false;
                for (const p of ax.plots) {
                    const b = (p as any).getBounds3D?.();
                    if (!b) continue;
                    xmin = Math.min(xmin, b.xmin);
                    xmax = Math.max(xmax, b.xmax);
                    ymin = Math.min(ymin, b.ymin);
                    ymax = Math.max(ymax, b.ymax);
                    zmin = Math.min(zmin, b.zmin);
                    zmax = Math.max(zmax, b.zmax);
                    found = true;
                }
                if (found) {
                    ax.camera3D.fitBounds({ xmin, xmax, ymin, ymax, zmin, zmax });
                } else {
                    ax.enable3D({
                        projection: 'perspective',
                        target: [0, 0, 0],
                        yaw: 0.75,
                        pitch: 0.35,
                        distance: 24,
                        fovDeg: 45
                    });
                }
                ax.onRequestRender?.();
                return;
            }
            ax.limits.xmin.set(0);
            ax.limits.xmax.set(10);
            ax.limits.ymin.set(0);
            ax.limits.ymax.set(10);
        }
    }

    private fit() {
        const ax = this.figure.axes[0];
        if (ax) {
            ax.autoscale();
        }
    }

    private closeAllPanels() {
        this.annotationPanel?.hide();
        this.globalSettingsPanel?.hide();
        this.layerPanelV2?.hide();
        this.savePanel?.hide();
    }

    init() {
        const div = document.createElement('div');
        this.rootEl = div;
        div.style.position = 'absolute';
        div.style.top = '12px';
        div.style.left = '12px';
        div.style.display = 'flex';
        div.style.alignItems = 'center';
        div.style.gap = '8px';
        div.style.background = 'rgba(248, 250, 252, 0.94)';
        div.style.backdropFilter = 'blur(10px)';
        div.style.padding = '8px';
        div.style.border = '1px solid #cbd5e1';
        div.style.borderRadius = '12px';
        div.style.zIndex = '1001';
        div.style.boxShadow = '0 10px 30px rgba(15, 23, 42, 0.16)';

        const viewGroup = this.createToolbarGroup();
        this.createCommandBtn(viewGroup, 'view.reset');
        this.createCommandBtn(viewGroup, 'view.fit');
        this.createCommandBtn(viewGroup, 'view.perf');
        this.createCommandBtn(viewGroup, 'view.resources');
        div.appendChild(viewGroup);

        div.appendChild(this.createToolbarSeparator());

        const navGroup = this.createToolbarGroup();
        this.createCommandBtn(navGroup, 'tool.pan');
        this.createCommandBtn(navGroup, 'tool.zoom');
        this.createSelectionToolsDropdown(navGroup);
        div.appendChild(navGroup);

        div.appendChild(this.createToolbarSeparator());

        const panelGroup = this.createToolbarGroup();
        this.createCommandBtn(panelGroup, 'panel.annotations');
        this.createCommandBtn(panelGroup, 'panel.settings');
        this.createCommandBtn(panelGroup, 'panel.layers');
        this.createCommandBtn(panelGroup, 'panel.save');
        div.appendChild(panelGroup);

        // Demo/Test dropdown
        div.appendChild(this.createToolbarSeparator());
        this.createDemoDropdown(div);

        // Listen for edit requests (e.g. from Double Click on Annotation)
        this.editAnnotationListener = () => {
            if (this.layerPanelV2) {
                this.layerPanelV2.show();
            }
        };
        document.addEventListener('edit-annotation', this.editAnnotationListener);

        this.parent.appendChild(div);

        if (!this.perfHud) {
            this.perfHud = new PerfHud(this.parent, {
                visible: false,
                extraLinesProvider: () => this.getAnnotationPerfLines()
            });
            this.ensurePerfHudStatsSubscription();
        }

        if (!this.resourceHud) {
            this.resourceHud = new ResourceHud(this.parent, { visible: false });
        }

        this.updateAllBoundStyles();
    }

    private ensurePerfHudStatsSubscription(): void {
        if (this.rendererStatsUnsub) return;
        const renderer = this.figure.renderer;
        if (!renderer) return;
        this.rendererStatsUnsub = renderer.addStatsListener((stats) => {
            this.perfHud?.update(stats);
        });
    }

    private syncLayerVisibility() {
        if (!this.layerManager) return;

        for (const layer of this.layerManager.getLayers()) {
            for (const item of layer.items) {
                if (item.type === 'plot' && item.data) {
                    const node = item.data as any; // PlotNode
                    const isVis = this.layerManager.isVisible(item.id);

                    // 1. Observable<boolean> (Standard SceneNode)
                    if (node.visible && typeof node.visible.set === 'function') {
                        if (node.visible.get() !== isVis) {
                            node.visible.set(isVis);
                        }
                    }
                    // 2. setOpts (LinePlot / Legacy)
                    else if (typeof node.setOpts === 'function') {
                        const currentVis = node.opts?.visible ?? true;
                        if (currentVis !== isVis) {
                            node.setOpts({ visible: isVis });
                        }
                    }
                }
            }
        }
    }

    public refreshLayers() {
        if (this.layerPanelV2) this.layerPanelV2.refresh();
    }

    private createToolbarGroup(): HTMLDivElement {
        const group = document.createElement('div');
        group.style.display = 'flex';
        group.style.alignItems = 'center';
        group.style.gap = '4px';
        return group;
    }

    private createToolbarSeparator(): HTMLDivElement {
        const sep = document.createElement('div');
        sep.style.width = '1px';
        sep.style.height = '26px';
        sep.style.background = '#cbd5e1';
        sep.style.opacity = '0.85';
        return sep;
    }

    private buildIcon(iconName: string): SVGSVGElement {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('width', '16');
        svg.setAttribute('height', '16');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.8');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.style.pointerEvents = 'none';

        const addPath = (d: string) => {
            const p = document.createElementNS(ns, 'path');
            p.setAttribute('d', d);
            svg.appendChild(p);
        };
        const addCircle = (cx: string, cy: string, r: string) => {
            const c = document.createElementNS(ns, 'circle');
            c.setAttribute('cx', cx);
            c.setAttribute('cy', cy);
            c.setAttribute('r', r);
            svg.appendChild(c);
        };
        const addRect = (x: string, y: string, w: string, h: string, rx: string = '0') => {
            const r = document.createElementNS(ns, 'rect');
            r.setAttribute('x', x);
            r.setAttribute('y', y);
            r.setAttribute('width', w);
            r.setAttribute('height', h);
            if (rx !== '0') r.setAttribute('rx', rx);
            svg.appendChild(r);
        };

        switch (iconName) {
            case 'reset': addPath('M3 12a9 9 0 1 0 3-6.7'); addPath('M3 4v5h5'); break;
            case 'fit': addPath('M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'); break;
            case 'perf': addPath('M4 14a8 8 0 0 1 16 0'); addPath('M12 14l4-4'); break;
            case 'resources': addPath('M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z'); addPath('M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6'); addPath('M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6'); break;
            case 'select': addPath('M5 4l11 7-6 1 1 6-3 1-1-6-4 3z'); break;
            case 'pan': addPath('M12 2v20M2 12h20'); addPath('M12 2l-2 2M12 2l2 2M22 12l-2-2M22 12l-2 2M12 22l-2-2M12 22l2-2M2 12l2-2M2 12l2 2'); break;
            case 'zoom': addCircle('11', '11', '6'); addPath('M16 16l5 5'); break;
            case 'rect': addRect('5', '5', '14', '14', '1.5'); break;
            case 'erase': addPath('M3 15l7-7 8 8-3 3H7z'); addPath('M14 19h7'); break;
            case 'brush': addPath('M7 14c2 0 3 1 3 3 0 2-1 3-3 3s-3-1-3-3c0-1 1-3 3-3z'); addPath('M9 14l7-7 2 2-7 7'); break;
            case 'lasso': addPath('M5 9c0-3 3-5 7-5s7 2 7 5-3 5-7 5c-2.2 0-4.1-.6-5.3-1.6'); addPath('M6.5 14.2c-1.6.3-2.6 1.3-2.6 2.4 0 1.4 1.5 2.4 3.4 2.4 1.7 0 3.1-.8 3.4-1.9.3-1.2-.8-2.2-2.7-2.4'); break;
            case 'sliceX': addPath('M3 12h18'); addPath('M12 4v16'); addPath('M9 7l3-3 3 3'); break;
            case 'sliceY': addPath('M12 3v18'); addPath('M4 12h16'); addPath('M17 9l3 3-3 3'); break;
            case 'selectionTools':
                addRect('3.5', '4', '8.5', '8.5', '1.5');
                addPath('M3.5 8.25h8.5');
                addPath('M15 13l6 6');
                addPath('M15 9.5v7h7');
                break;
            case 'annotations': addRect('4', '4', '16', '12', '2'); addPath('M9 16v4l3-2 3 2v-4'); break;
            case 'settings': addCircle('12', '12', '3.2'); addPath('M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1'); break;
            case 'layers': addPath('M12 3l9 5-9 5-9-5z'); addPath('M3 12l9 5 9-5'); addPath('M3 16l9 5 9-5'); break;
            case 'save': addPath('M5 4h12l2 2v14H5z'); addRect('8', '4', '8', '5'); addRect('8', '14', '8', '4'); break;
            case 'demos': addPath('M10 2h4l4 7h-4l2 13h-8l2-13H6z'); break;
            default: addCircle('12', '12', '6'); break;
        }

        return svg;
    }

    private applyButtonStyle(btn: HTMLButtonElement, active: boolean): void {
        btn.style.width = '32px';
        btn.style.height = '32px';
        btn.style.padding = '0';
        btn.style.borderRadius = '8px';
        btn.style.border = active ? '1px solid #2563eb' : '1px solid #cbd5e1';
        btn.style.background = active ? '#dbeafe' : '#ffffff';
        btn.style.color = active ? '#1d4ed8' : '#334155';
        btn.style.display = 'inline-flex';
        btn.style.alignItems = 'center';
        btn.style.justifyContent = 'center';
        btn.style.cursor = 'pointer';
        btn.style.transition = 'background 120ms ease, border-color 120ms ease, color 120ms ease';
    }

    createCommandBtn(parent: HTMLElement, id: string): HTMLButtonElement | null {
        const cmd = this.commands.get(id);
        if (!cmd) return null;

        const btn = document.createElement('button');
        const iconName = cmd.icon ?? id.split('.').pop() ?? 'default';
        btn.appendChild(this.buildIcon(iconName));
        btn.title = cmd.label;
        btn.setAttribute('aria-label', cmd.label);
        this.applyButtonStyle(btn, false);
        btn.onclick = () => {
            this.commands.execute(id);
            this.updateAllBoundStyles();
        };
        btn.onmouseenter = () => {
            if (btn.dataset.active !== 'true') btn.style.background = '#f1f5f9';
        };
        btn.onmouseleave = () => {
            if (btn.dataset.active !== 'true') btn.style.background = '#ffffff';
        };
        parent.appendChild(btn);
        this.buttons.set(id, btn);
        return btn;
    }

    private updateAllBoundStyles() {
        this.commands.getAll().forEach(cmd => {
            const btn = this.buttons.get(cmd.id);
            if (btn) {
                const active = cmd.isActive ? cmd.isActive() : false;
                btn.dataset.active = active ? 'true' : 'false';
                this.applyButtonStyle(btn, active);
            }
        });
        this.updateSelectionToolsStyles();
    }

    private isSelectionTool(tool: ToolType): boolean {
        return tool === 'None' ||
            tool === 'Brush' ||
            tool === 'Lasso' ||
            tool === 'SliceX' ||
            tool === 'SliceY';
    }

    private updateSelectionToolsStyles(): void {
        if (this.selectionToolsBtn) {
            const active = this.isSelectionTool(this.interaction.getTool());
            this.selectionToolsBtn.dataset.active = active ? 'true' : 'false';
            this.applyButtonStyle(this.selectionToolsBtn, active);
        }

        const activeTool = this.interaction.getTool();
        this.selectionToolMenuItems.forEach((item, tool) => {
            const selected = tool === activeTool;
            item.style.background = selected ? '#eff6ff' : '';
            item.style.color = selected ? '#1d4ed8' : '#0f172a';
            item.style.fontWeight = selected ? '600' : '400';
        });
    }

    private ensureOutsideClickListener(): void {
        if (this.outsideClickListener) return;
        this.outsideClickListener = (e: MouseEvent) => {
            const target = e.target as Node | null;
            for (const closeHandler of this.dropdownCloseHandlers) {
                closeHandler(target);
            }
        };
        document.addEventListener('click', this.outsideClickListener);
    }

    private registerDropdownCloseHandler(closeHandler: (target: Node | null) => void): void {
        this.dropdownCloseHandlers.push(closeHandler);
        this.ensureOutsideClickListener();
    }

    private createSelectionToolsDropdown(parent: HTMLElement): void {
        const container = document.createElement('div');
        container.style.position = 'relative';
        container.style.display = 'flex';
        container.style.alignItems = 'center';

        const btn = document.createElement('button');
        btn.appendChild(this.buildIcon('selectionTools'));
        btn.title = 'Selection Tools';
        btn.setAttribute('aria-label', 'Selection Tools');
        this.applyButtonStyle(btn, false);
        btn.style.width = '34px';
        btn.style.height = '34px';
        this.selectionToolsBtn = btn;

        const dropdown = document.createElement('div');
        dropdown.style.position = 'absolute';
        dropdown.style.top = '40px';
        dropdown.style.left = '0';
        dropdown.style.background = '#fff';
        dropdown.style.border = '1px solid #cbd5e1';
        dropdown.style.borderRadius = '8px';
        dropdown.style.boxShadow = '0 12px 26px rgba(15,23,42,0.2)';
        dropdown.style.display = 'none';
        dropdown.style.zIndex = '1003';
        dropdown.style.minWidth = '190px';
        dropdown.style.padding = '6px';

        const selectionItems: Array<{ label: string; tool: ToolType; commandId: string }> = [
            { label: 'Select', tool: 'None', commandId: 'tool.select' },
            { label: 'Brush', tool: 'Brush', commandId: 'tool.brush' },
            { label: 'Lasso', tool: 'Lasso', commandId: 'tool.lasso' },
            { label: 'Slice X', tool: 'SliceX', commandId: 'tool.sliceX' },
            { label: 'Slice Y', tool: 'SliceY', commandId: 'tool.sliceY' }
        ];

        for (const item of selectionItems) {
            const menuItem = document.createElement('div');
            menuItem.textContent = item.label;
            menuItem.style.padding = '7px 10px';
            menuItem.style.cursor = 'pointer';
            menuItem.style.fontSize = '12px';
            menuItem.style.borderRadius = '6px';
            menuItem.style.color = '#0f172a';
            menuItem.onmouseenter = () => {
                if (this.interaction.getTool() !== item.tool) {
                    menuItem.style.background = '#f1f5f9';
                }
            };
            menuItem.onmouseleave = () => {
                this.updateSelectionToolsStyles();
            };
            menuItem.onclick = () => {
                this.commands.execute(item.commandId);
                dropdown.style.display = 'none';
            };
            dropdown.appendChild(menuItem);
            this.selectionToolMenuItems.set(item.tool, menuItem);
        }

        btn.onclick = () => {
            const isOpen = dropdown.style.display !== 'none';
            dropdown.style.display = isOpen ? 'none' : 'block';
            if (!isOpen) {
                this.updateSelectionToolsStyles();
            }
        };

        this.registerDropdownCloseHandler((target) => {
            if (!container.contains(target)) {
                dropdown.style.display = 'none';
            }
        });

        container.appendChild(btn);
        container.appendChild(dropdown);
        parent.appendChild(container);
    }

    private createDemoDropdown(parent: HTMLElement) {
        const btn = document.createElement('button');
        btn.appendChild(this.buildIcon('demos'));
        btn.title = 'Demo Launcher';
        btn.setAttribute('aria-label', 'Demo Launcher');
        this.applyButtonStyle(btn, false);
        btn.style.width = '34px';
        btn.style.height = '34px';
        btn.onclick = () => {
            window.dispatchEvent(new CustomEvent('webgpu-chart:toggle-demo-launcher'));
        };
        parent.appendChild(btn);
    }

    private getAnnotationPerfLines(): string[] {
        const ann = this.figure.axes[0]?.annotations;
        if (!ann || typeof ann.getPerfStats !== 'function') return [];
        const p: AnnotationPerfStats = ann.getPerfStats();
        const avg = p.avgHitCandidates.toFixed(1);
        const hitRateDen = Math.max(1, p.textCacheHits + p.textCacheMisses);
        const shapeRateDen = Math.max(1, p.shapeCacheHits + p.shapeCacheMisses);
        const textHitPct = Math.round((p.textCacheHits / hitRateDen) * 100);
        const shapeHitPct = Math.round((p.shapeCacheHits / shapeRateDen) * 100);
        return [
            `AnnCache T:${textHitPct}% S:${shapeHitPct}%`,
            `AnnHit q:${p.hitQueries} avgCand:${avg}`,
            `AnnHit rebuild:${p.hitRebuilds} last:${p.lastHitRebuildMs.toFixed(2)}ms`
        ];
    }

    public dispose(): void {
        if (this.disposed) return;
        this.disposed = true;

        if (this.figure.toolbar === this) {
            this.figure.toolbar = null;
        }

        this.closeAllPanels();

        if (this.escKeyListener) {
            window.removeEventListener('keydown', this.escKeyListener);
            this.escKeyListener = undefined;
        }
        if (this.editAnnotationListener) {
            document.removeEventListener('edit-annotation', this.editAnnotationListener);
            this.editAnnotationListener = undefined;
        }
        if (this.outsideClickListener) {
            document.removeEventListener('click', this.outsideClickListener);
            this.outsideClickListener = undefined;
        }
        this.dropdownCloseHandlers = [];

        for (const unsub of this.subscriptions) unsub();
        this.subscriptions = [];
        this.rendererStatsUnsub?.();
        this.rendererStatsUnsub = undefined;

        this.layerPanelV2?.dispose();
        this.layerPanelV2 = null;
        this.annotationPanel?.dispose();
        this.annotationPanel = null;
        this.globalSettingsPanel?.dispose();
        this.globalSettingsPanel = null;
        this.itemSettingsPanel?.dispose();
        this.itemSettingsPanel = null;
        this.savePanel?.dispose();
        this.savePanel = null;
        this.perfHud?.dispose();
        this.perfHud = null;
        this.resourceHud?.dispose();
        this.resourceHud = null;

        this.state.activeTool.dispose();
        this.state.panels.dispose();
        this.buttons.clear();
        this.selectionToolMenuItems.clear();
        this.selectionToolsBtn = null;
        this.rootEl?.remove();
        this.rootEl = null;
    }
}
