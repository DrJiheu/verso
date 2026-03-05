/**
 * LayerManager - Unified layer management for GPU rendering
 * 
 * Provides:
 * - Automatic sortKey computation for DrawPackets
 * - Layer-based organization (background → data → annotations → overlay)
 * - Reordering within and between layers
 * - Observable layer changes for UI updates
 */

import { Observable } from '../reactive/observable';
import { createLogger } from '../core/log';

// === Types ===

export interface LayerItem {
    id: string;
    type: 'plot' | 'annotation' | 'text' | 'shape';
    order: number;           // Order within layer (0-999)
    visible: boolean;
    metadata?: Record<string, unknown>;
    data?: any;
}

export interface Layer {
    id: string;
    name: string;
    baseOrder: number;       // Base order (0, 100, 200, etc.)
    visible: boolean;
    locked: boolean;         // Prevent modifications
    items: LayerItem[];
}


export interface LayerConfig {
    id: string;
    name: string;
    baseOrder: number;
    locked?: boolean;
}

// === Default Layer Configuration ===

export const DEFAULT_LAYERS: LayerConfig[] = [
    { id: 'background', name: 'Background', baseOrder: 0, locked: true },
    { id: 'grid', name: 'Grid', baseOrder: 50, locked: true },
    { id: 'data', name: 'Data', baseOrder: 100 },
    { id: 'annotations', name: 'Annotations', baseOrder: 200 },
    { id: 'text', name: 'Text', baseOrder: 300 },
    { id: 'overlay', name: 'Overlay', baseOrder: 400, locked: true }
];

// === LayerManager Class ===

const log = createLogger('LayerManager');

export class LayerManager {
    private layers: Map<string, Layer> = new Map();
    private itemToLayer: Map<string, string> = new Map();

    // Observable change counter - increment to notify of changes
    private changeCounter = 0;
    public readonly onChange: Observable<number>;

    // Common suffixes for multi-part items
    private static SUFFIX_REGEX = /-(bg|edge|handle|joint|label|outline|glow)$/;

    constructor(config: LayerConfig[] = DEFAULT_LAYERS) {
        this.onChange = new Observable(0);
        this.initializeLayers(config);
    }

    private initializeLayers(config: LayerConfig[]): void {
        for (const layerConfig of config) {
            this.layers.set(layerConfig.id, {
                id: layerConfig.id,
                name: layerConfig.name,
                baseOrder: layerConfig.baseOrder,
                visible: true,
                locked: layerConfig.locked ?? false,
                items: []
            });
        }
    }

    private notifyChange(): void {
        this.changeCounter++;
        this.onChange.set(this.changeCounter);
    }

    // === Layer Access ===

    /**
     * Get a layer by ID
     */
    getLayer(layerId: string): Layer | undefined {
        return this.layers.get(layerId);
    }

    /**
     * Get all layers in order
     */
    getLayers(): Layer[] {
        return Array.from(this.layers.values())
            .sort((a, b) => a.baseOrder - b.baseOrder);
    }

    /**
     * Get layer IDs in order
     */
    getLayerIds(): string[] {
        return this.getLayers().map(l => l.id);
    }

    // === Item Management ===

    /**
     * Add an item to a layer
     */
    addItem(layerId: string, item: Omit<LayerItem, 'order'>): void {
        const layer = this.layers.get(layerId);
        if (!layer) {
            log.warn(`Layer "${layerId}" not found, using "data"`);
            return this.addItem('data', item);
        }

        // Remove from current layer if exists
        if (this.itemToLayer.has(item.id)) {
            this.removeItem(item.id);
        }

        // Add to new layer at end
        const order = layer.items.length;
        layer.items.push({ ...item, order });
        this.itemToLayer.set(item.id, layerId);

        this.notifyChange();
    }

    /**
     * Get the base ID by stripping common suffixes
     */
    public getBaseId(id: string): string {
        if (this.itemToLayer.has(id)) return id;
        return id.replace(LayerManager.SUFFIX_REGEX, '');
    }

    /**
     * Remove an item from its layer
     */
    removeItem(itemId: string): boolean {
        const layerId = this.itemToLayer.get(itemId);
        if (!layerId) return false;

        const layer = this.layers.get(layerId);
        if (!layer) return false;

        const index = layer.items.findIndex(i => i.id === itemId);
        if (index === -1) return false;

        layer.items.splice(index, 1);
        this.itemToLayer.delete(itemId);

        // Reindex remaining items
        this.reindexLayer(layer);

        this.notifyChange();
        return true;
    }

    /**
     * Get an item by ID
     */
    getItem(itemId: string): LayerItem | undefined {
        const layerId = this.itemToLayer.get(itemId);
        if (!layerId) return undefined;

        const layer = this.layers.get(layerId);
        return layer?.items.find(i => i.id === itemId);
    }

    /**
     * Get the layer ID for an item
     */
    getItemLayerId(itemId: string): string | undefined {
        return this.itemToLayer.get(itemId);
    }

    /**
     * Update item properties
     */
    updateItem(itemId: string, updates: Partial<Omit<LayerItem, 'id' | 'order'>>): void {
        const item = this.getItem(itemId);
        if (!item) return;

        Object.assign(item, updates);
        this.notifyChange();
    }

    // === Reordering ===

    /**
     * Move item within its layer
     */
    moveItem(itemId: string, newIndex: number): void {
        const layerId = this.itemToLayer.get(itemId);
        if (!layerId) return;

        const layer = this.layers.get(layerId);
        if (!layer || layer.locked) return;

        const currentIndex = layer.items.findIndex(i => i.id === itemId);
        if (currentIndex === -1) return;

        // Clamp new index
        newIndex = Math.max(0, Math.min(layer.items.length - 1, newIndex));
        if (currentIndex === newIndex) return;

        // Move item
        const [item] = layer.items.splice(currentIndex, 1);
        layer.items.splice(newIndex, 0, item);

        // Reindex
        this.reindexLayer(layer);

        this.notifyChange();
    }

    /**
     * Move item up one position (higher render order = on top)
     */
    moveItemUp(itemId: string): void {
        const item = this.getItem(itemId);
        if (!item) return;
        this.moveItem(itemId, item.order + 1);
    }

    /**
     * Move item down one position (lower render order = below)
     */
    moveItemDown(itemId: string): void {
        const item = this.getItem(itemId);
        if (!item) return;
        this.moveItem(itemId, item.order - 1);
    }

    /**
     * Move item to a different layer at a specific position
     */
    moveItemToLayerAt(itemId: string, targetLayerId: string, targetIndex?: number): void {
        const currentLayerId = this.itemToLayer.get(itemId);
        if (!currentLayerId) return;

        const currentLayer = this.layers.get(currentLayerId);
        const targetLayer = this.layers.get(targetLayerId);
        if (!currentLayer || !targetLayer) return;

        // Find and remove from current layer
        const index = currentLayer.items.findIndex(i => i.id === itemId);
        if (index === -1) return;

        const [item] = currentLayer.items.splice(index, 1);
        this.reindexLayer(currentLayer);

        // Add to target layer
        const finalIndex = (targetIndex === undefined) ? targetLayer.items.length : Math.max(0, Math.min(targetLayer.items.length, targetIndex));
        targetLayer.items.splice(finalIndex, 0, item);
        this.itemToLayer.set(itemId, targetLayerId);
        this.reindexLayer(targetLayer);

        this.notifyChange();
    }

    /**
     * Move item to a different layer (at the end)
     */
    moveToLayer(itemId: string, targetLayerId: string): void {
        this.moveItemToLayerAt(itemId, targetLayerId);
    }

    private reindexLayer(layer: Layer): void {
        for (let i = 0; i < layer.items.length; i++) {
            layer.items[i].order = i;
        }
    }

    // === Sort Key Computation ===

    /**
     * Get the sortKey for a specific item
     * Formula: layer.baseOrder * 1000 + item.order
     */
    getSortKey(itemId: string): number {
        const baseId = this.getBaseId(itemId);
        const layerId = this.itemToLayer.get(baseId);
        if (!layerId) {
            // Keep unregistered plots in the data band instead of forcing them behind everything.
            // This preserves legacy behavior for child/auxiliary plots (e.g. line markers).
            return this.getSortKeyForLayer('data');
        }

        const layer = this.layers.get(layerId);
        if (!layer) {
            return this.getSortKeyForLayer('data');
        }

        const item = layer.items.find(i => i.id === baseId);
        if (!item) {
            return this.getSortKeyForLayer('data');
        }

        return layer.baseOrder * 1000 + item.order;
    }

    /**
     * Get sortKey for a layer + order (for items not yet registered)
     */
    getSortKeyForLayer(layerId: string, order: number = 0): number {
        const layer = this.layers.get(layerId);
        if (!layer) return 0;
        return layer.baseOrder * 1000 + order;
    }

    // === Visibility ===

    /**
     * Set layer visibility
     */
    setLayerVisible(layerId: string, visible: boolean): void {
        const layer = this.layers.get(layerId);
        if (!layer) return;
        layer.visible = visible;
        this.notifyChange();
    }

    /**
     * Check if an item should be visible (item visible AND layer visible)
     */
    isVisible(itemId: string): boolean {
        const baseId = this.getBaseId(itemId);
        const layerId = this.itemToLayer.get(baseId);
        if (!layerId) return false;

        const layer = this.layers.get(layerId);
        if (!layer || !layer.visible) return false;

        const item = layer.items.find(i => i.id === baseId);
        return item?.visible ?? false;
    }

    // === Ordered Items ===

    /**
     * Get all visible items in render order (sorted by sortKey)
     */
    getOrderedItems(): Array<LayerItem & { layerId: string; sortKey: number }> {
        const result: Array<LayerItem & { layerId: string; sortKey: number }> = [];

        for (const layer of this.getLayers()) {
            if (!layer.visible) continue;

            for (const item of layer.items) {
                if (!item.visible) continue;

                result.push({
                    ...item,
                    layerId: layer.id,
                    sortKey: layer.baseOrder * 1000 + item.order
                });
            }
        }

        return result.sort((a, b) => a.sortKey - b.sortKey);
    }

    // === Serialization ===

    /**
     * Export layer state for persistence
     */
    toJSON(): Record<string, LayerItem[]> {
        const result: Record<string, LayerItem[]> = {};
        for (const [id, layer] of this.layers) {
            result[id] = [...layer.items];
        }
        return result;
    }

    /**
     * Import layer state
     */
    fromJSON(data: Record<string, LayerItem[]>): void {
        // Clear current items
        for (const layer of this.layers.values()) {
            layer.items = [];
        }
        this.itemToLayer.clear();

        // Import items
        for (const [layerId, items] of Object.entries(data)) {
            const layer = this.layers.get(layerId);
            if (!layer) continue;

            for (const item of items) {
                layer.items.push(item);
                this.itemToLayer.set(item.id, layerId);
            }
        }

        this.notifyChange();
    }

    // === Cleanup ===

    /**
     * Clear all items from all layers
     */
    clear(): void {
        for (const layer of this.layers.values()) {
            layer.items = [];
        }
        this.itemToLayer.clear();
        this.notifyChange();
    }

    /**
     * Dispose
     */
    dispose(): void {
        this.clear();
        this.onChange.dispose();
    }
}

// === Factory Function ===

export function createLayerManager(config?: LayerConfig[]): LayerManager {
    return new LayerManager(config);
}
