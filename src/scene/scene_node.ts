/**
 * SceneNode - Foundation of the scene graph hierarchy
 * 
 * SceneNodes form a tree structure that describes the visual hierarchy.
 * Each node can have children, visibility, and an optional clip rect.
 * 
 * The scene graph is traversed by the SceneCompiler to produce DrawPackets.
 */

import { Observable } from '../reactive/observable';

// === Types ===

export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export type NodeType = 'root' | 'axis' | 'plot' | 'overlay' | 'annotation' | 'custom';

// === SceneNode Class ===

export class SceneNode {
    public readonly id: string = Math.random().toString(36).slice(2, 9);
    public readonly nodeType: NodeType;
    public name: string;

    // Hierarchy
    public parent?: SceneNode;
    public children: SceneNode[] = [];

    // Visibility
    public visible = new Observable(true);

    // Clipping
    public clipRect?: Observable<Rect | null>;

    // Z-ordering within parent (lower = drawn first)
    public zIndex = new Observable(0);

    // User data for extensibility
    public userData: Record<string, unknown> = {};

    constructor(nodeType: NodeType = 'custom', name?: string) {
        this.nodeType = nodeType;
        this.name = name ?? nodeType;
    }

    /**
     * Add a child node
     */
    addChild(node: SceneNode): void {
        if (node.parent) {
            node.parent.removeChild(node);
        }
        node.parent = this;
        this.children.push(node);
    }

    /**
     * Remove a child node
     */
    removeChild(node: SceneNode): void {
        const idx = this.children.indexOf(node);
        if (idx !== -1) {
            this.children.splice(idx, 1);
            node.parent = undefined;
        }
    }

    /**
     * Get all children sorted by zIndex
     */
    getSortedChildren(): SceneNode[] {
        return [...this.children].sort((a, b) => a.zIndex.get() - b.zIndex.get());
    }

    /**
     * Traverse the tree depth-first, calling fn for each visible node
     */
    traverse(fn: (node: SceneNode, depth: number) => void, depth: number = 0): void {
        if (!this.visible.get()) return;

        fn(this, depth);

        for (const child of this.getSortedChildren()) {
            child.traverse(fn, depth + 1);
        }
    }

    /**
     * Traverse the tree and collect results
     */
    collect<T>(fn: (node: SceneNode, depth: number) => T | null): T[] {
        const results: T[] = [];
        this.traverse((node, depth) => {
            const result = fn(node, depth);
            if (result !== null) {
                results.push(result);
            }
        });
        return results;
    }

    /**
     * Find a node by id
     */
    findById(id: string): SceneNode | undefined {
        if (this.id === id) return this;
        for (const child of this.children) {
            const found = child.findById(id);
            if (found) return found;
        }
        return undefined;
    }

    /**
     * Find nodes by type
     */
    findByType(nodeType: NodeType): SceneNode[] {
        const results: SceneNode[] = [];
        this.traverse((node) => {
            if (node.nodeType === nodeType) {
                results.push(node);
            }
        });
        return results;
    }

    /**
     * Get the effective clip rect by walking up the tree
     */
    getEffectiveClipRect(): Rect | null {
        let currentRect: Rect | null = null;
        let node: SceneNode | undefined = this;

        while (node) {
            if (node.clipRect) {
                const nodeRect = node.clipRect.get();
                if (nodeRect) {
                    if (currentRect) {
                        // Intersect rects
                        currentRect = intersectRects(currentRect, nodeRect);
                    } else {
                        currentRect = nodeRect;
                    }
                }
            }
            node = node.parent;
        }

        return currentRect;
    }

    /**
     * Debug print the tree structure
     */
    debugPrint(indent: string = ''): string {
        const visibility = this.visible.get() ? '✓' : '✗';
        let output = `${indent}[${visibility}] ${this.nodeType}: ${this.name} (${this.id})\n`;

        for (const child of this.getSortedChildren()) {
            output += child.debugPrint(indent + '  ');
        }

        return output;
    }
}

// === Factory Functions ===

/**
 * Create a root scene node
 */
export function createSceneRoot(name: string = 'root'): SceneNode {
    return new SceneNode('root', name);
}

/**
 * Create an axis node
 */
export function createAxisNode(name: string = 'axis'): SceneNode {
    return new SceneNode('axis', name);
}

/**
 * Create a plot node
 */
export function createPlotNode(name: string = 'plot'): SceneNode {
    return new SceneNode('plot', name);
}

/**
 * Create an overlay node (for text, tooltips, etc.)
 */
export function createOverlayNode(name: string = 'overlay'): SceneNode {
    return new SceneNode('overlay', name);
}

// === Utility Functions ===

/**
 * Intersect two rectangles
 */
export function intersectRects(a: Rect, b: Rect): Rect | null {
    const x = Math.max(a.x, b.x);
    const y = Math.max(a.y, b.y);
    const w = Math.min(a.x + a.w, b.x + b.w) - x;
    const h = Math.min(a.y + a.h, b.y + b.h) - y;

    if (w <= 0 || h <= 0) return null;
    return { x, y, w, h };
}

/**
 * Check if a point is inside a rect
 */
export function pointInRect(px: number, py: number, rect: Rect): boolean {
    return px >= rect.x && px < rect.x + rect.w && py >= rect.y && py < rect.y + rect.h;
}

/**
 * Check if two rects overlap
 */
export function rectsOverlap(a: Rect, b: Rect): boolean {
    return intersectRects(a, b) !== null;
}
