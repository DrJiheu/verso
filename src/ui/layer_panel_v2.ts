/**
 * LayerPanelV2 - Simplified layer panel using LayerManager
 * 
 * This replaces the 1500+ line LayerPanel with a cleaner implementation
 * that delegates layer logic to LayerManager.
 * 
 * Features:
 * - Layer list with collapsible sections
 * - Item visibility toggles
 * - Move up/down buttons (no drag-drop complexity)
 * - Layer assignment dropdown
 * - Settings panel integration
 */

import { LayerManager, type Layer, type LayerItem } from '../scene/layer_manager';
import { createLogger } from '../core/log';

const log = createLogger('LayerPanelV2');

// === Types ===

export interface LayerPanelOptions {
    /** Target container element */
    container: HTMLElement;
    /** LayerManager instance from SceneCompiler */
    layerManager: LayerManager;
    /** Callback when item is selected for settings */
    onOpenSettings?: (itemId: string, itemType: string) => void;
    /** Callback when item is deleted */
    onDeleteItem?: (itemId: string, itemType: string) => void;
    /** Callback when render is needed */
    onRequestRender?: () => void;
}

// === LayerPanelV2 Class ===

export class LayerPanelV2 {
    private container: HTMLElement;
    private layerManager: LayerManager;
    private panel: HTMLElement;
    private listContainer: HTMLElement;
    private isVisible = false;

    private onOpenSettings?: LayerPanelOptions['onOpenSettings'];
    private onDeleteItem?: LayerPanelOptions['onDeleteItem'];
    private onRequestRender?: LayerPanelOptions['onRequestRender'];

    private unsubscribe?: () => void;

    constructor(options: LayerPanelOptions) {
        this.container = options.container;
        this.layerManager = options.layerManager;
        this.onOpenSettings = options.onOpenSettings;
        this.onDeleteItem = options.onDeleteItem;
        this.onRequestRender = options.onRequestRender;

        this.panel = this.createPanel();
        this.listContainer = this.panel.querySelector('.layer-list')!;
        this.container.appendChild(this.panel);

        // Subscribe to layer changes
        this.unsubscribe = this.layerManager.onChange.subscribe(() => {
            if (this.isVisible) {
                this.refresh();
            }
        });
    }

    // === Panel Creation ===

    private createPanel(): HTMLElement {
        const panel = document.createElement('div');
        panel.className = 'layer-panel-v2';
        Object.assign(panel.style, {
            position: 'absolute',
            top: '50px',
            left: '10px',
            background: 'white',
            padding: '0',
            border: '1px solid #ccc',
            borderRadius: '6px',
            display: 'none',
            zIndex: '1000',
            minWidth: '220px',
            maxWidth: '300px',
            maxHeight: '70vh',
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
            fontFamily: 'Segoe UI, Tahoma, Geneva, Verdana, sans-serif',
            fontSize: '12px',
            overflow: 'hidden'
        });

        // Header
        const header = document.createElement('div');
        Object.assign(header.style, {
            padding: '10px 12px',
            borderBottom: '1px solid #eee',
            fontWeight: 'bold',
            fontSize: '13px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            background: '#f8f9fa'
        });
        header.innerHTML = `<span>🗂️ Layers</span>`;
        panel.appendChild(header);

        // List container
        const list = document.createElement('div');
        list.className = 'layer-list';
        Object.assign(list.style, {
            padding: '8px',
            overflowY: 'auto',
            maxHeight: 'calc(70vh - 50px)'
        });
        panel.appendChild(list);

        return panel;
    }

    // === Visibility ===

    toggle(): void {
        this.isVisible = !this.isVisible;
        this.panel.style.display = this.isVisible ? 'block' : 'none';
        if (this.isVisible) {
            this.refresh();
        }
    }

    show(): void {
        this.isVisible = true;
        this.panel.style.display = 'block';
        this.refresh();
    }

    hide(): void {
        this.isVisible = false;
        this.panel.style.display = 'none';
    }

    // === Rendering ===

    refresh(): void {
        log.debug('Refreshing UI list...');
        this.listContainer.innerHTML = '';

        const layers = [...this.layerManager.getLayers()].reverse();

        for (const layer of layers) {
            // Skip empty system layers
            if (layer.locked && layer.items.length === 0) continue;

            const section = this.createLayerSection(layer);
            this.listContainer.appendChild(section);
        }

        if (this.listContainer.children.length === 0) {
            const empty = document.createElement('div');
            empty.textContent = 'No layers';
            Object.assign(empty.style, {
                color: '#888',
                textAlign: 'center',
                padding: '20px'
            });
            this.listContainer.appendChild(empty);
        }
    }

    private createLayerSection(layer: Layer): HTMLElement {
        const section = document.createElement('div');
        section.className = 'layer-section';
        Object.assign(section.style, {
            marginBottom: '8px'
        });

        // Layer header
        const header = document.createElement('div');
        Object.assign(header.style, {
            background: layer.locked ? '#f0f0f0' : '#e8f4fd',
            padding: '6px 10px',
            borderRadius: '4px',
            fontWeight: '600',
            fontSize: '11px',
            color: '#555',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '4px'
        });

        const title = document.createElement('span');
        title.textContent = `${layer.name} [Base: ${layer.baseOrder}] (${layer.items.length})`;
        header.appendChild(title);

        // Layer visibility toggle
        if (!layer.locked) {
            const visBtn = this.createIconButton(layer.visible ? '👁' : '👁‍🗨', () => {
                this.layerManager.setLayerVisible(layer.id, !layer.visible);
                this.onRequestRender?.();
            });
            visBtn.title = layer.visible ? 'Hide layer' : 'Show layer';
            header.appendChild(visBtn);
        }

        section.appendChild(header);

        // Items
        const itemsContainer = document.createElement('div');
        Object.assign(itemsContainer.style, {
            paddingLeft: '8px'
        });

        const items = [...layer.items].reverse();

        for (const item of items) {
            const itemEl = this.createItemRow(item, layer);
            itemsContainer.appendChild(itemEl);
        }

        section.appendChild(itemsContainer);
        return section;
    }

    private createItemRow(item: LayerItem, layer: Layer): HTMLElement {
        const row = document.createElement('div');
        Object.assign(row.style, {
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '5px 8px',
            background: item.visible ? '#fff' : '#f9f9f9',
            border: '1px solid #eee',
            borderRadius: '4px',
            marginBottom: '3px',
            opacity: item.visible ? '1' : '0.6',
            cursor: 'grab'
        });

        // --- Drag & Drop ---
        row.draggable = true;
        row.ondragstart = (e) => {
            if (e.dataTransfer) {
                e.dataTransfer.setData('application/json', JSON.stringify({
                    id: item.id,
                    type: item.type,
                    layerId: layer.id
                }));
                e.dataTransfer.effectAllowed = 'move';
            }
            row.style.opacity = '0.4';
        };

        row.ondragend = () => {
            row.style.opacity = item.visible ? '1' : '0.6';
        };

        row.ondragover = (e) => {
            e.preventDefault();
            if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
            row.style.borderTop = '2px solid #007bff';
        };

        row.ondragleave = () => {
            row.style.borderTop = '1px solid #eee';
        };

        row.ondrop = (e) => {
            e.preventDefault();
            row.style.borderTop = '1px solid #eee';
            const data = e.dataTransfer?.getData('application/json');
            if (data) {
                const draggedItem = JSON.parse(data);
                if (draggedItem.id === item.id) return;

                // Move logic: Find target index in THIS layer
                // Note: items are displayed REVERSED (Front-to-Back), 
                // but moveItemToLayerAt expects internal order (Back-to-Front).
                this.layerManager.moveItemToLayerAt(draggedItem.id, layer.id, item.order);
                this.refresh(); // Refresh UI immediately
                this.onRequestRender?.();
            }
        };

        // Icon
        const icon = document.createElement('span');
        icon.textContent = this.getItemIcon(item.type);
        icon.style.opacity = '0.7';
        row.appendChild(icon);

        // Name
        const name = document.createElement('span');
        name.textContent = item.id;
        name.style.flex = '1';
        name.style.overflow = 'hidden';
        name.style.textOverflow = 'ellipsis';
        name.style.whiteSpace = 'nowrap';
        row.appendChild(name);

        // Sort Key Badge
        const sortKey = this.layerManager.getSortKey(item.id);
        const badge = document.createElement('span');
        badge.textContent = sortKey.toString();
        Object.assign(badge.style, {
            fontSize: '9px',
            background: '#eee',
            padding: '1px 4px',
            borderRadius: '10px',
            color: '#666',
            minWidth: '24px',
            textAlign: 'center'
        });
        row.appendChild(badge);

        // Controls
        const controls = document.createElement('div');
        controls.style.display = 'flex';
        controls.style.gap = '2px';

        // Visibility toggle
        const visBtn = this.createIconButton(item.visible ? '👁' : '○', () => {
            this.layerManager.updateItem(item.id, { visible: !item.visible });
            this.onRequestRender?.();
        });
        visBtn.title = item.visible ? 'Hide' : 'Show';
        controls.appendChild(visBtn);

        // Settings button
        const settingsBtn = this.createIconButton('⚙', () => {
            this.onOpenSettings?.(item.id, item.type);
        });
        settingsBtn.title = 'Settings';
        controls.appendChild(settingsBtn);

        // Delete button
        const deleteBtn = this.createIconButton('×', () => {
            this.onDeleteItem?.(item.id, item.type);
            this.layerManager.removeItem(item.id);
            this.onRequestRender?.();
        });
        deleteBtn.title = 'Delete';
        deleteBtn.style.color = '#999';
        controls.appendChild(deleteBtn);

        row.appendChild(controls);
        return row;
    }

    private createIconButton(icon: string, onClick: () => void): HTMLButtonElement {
        const btn = document.createElement('button');
        btn.textContent = icon;
        Object.assign(btn.style, {
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontSize: '11px',
            padding: '2px 4px',
            borderRadius: '3px',
            opacity: '0.7'
        });
        btn.onmouseenter = () => { btn.style.background = '#e0e0e0'; };
        btn.onmouseleave = () => { btn.style.background = 'none'; };
        btn.onclick = onClick;
        return btn;
    }

    private getItemIcon(type: LayerItem['type']): string {
        switch (type) {
            case 'plot': return '📈';
            case 'annotation': return '📝';
            case 'text': return '🔤';
            case 'shape': return '🔷';
            default: return '•';
        }
    }

    // === Cleanup ===

    dispose(): void {
        this.unsubscribe?.();
        this.panel.remove();
    }
}

// === Factory Function ===

export function createLayerPanelV2(options: LayerPanelOptions): LayerPanelV2 {
    return new LayerPanelV2(options);
}
