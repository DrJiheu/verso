/**
 * Layout System - Flexible grid-based layout for figure elements
 * 
 * Supports:
 * - Grid positioning (rows/columns with spans)
 * - Fixed and proportional sizing
 * - Margin/padding
 * - Layout blocks: axes, legends, colorbars, titles
 */

// === Core Types ===

export interface Rect {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface Padding {
    top: number;
    right: number;
    bottom: number;
    left: number;
}

export type AnchorAlign = 'start' | 'center' | 'end' | 'stretch';
export interface Anchor {
    x?: AnchorAlign;
    y?: AnchorAlign;
}

export type SizeSpec =
    | number                      // Fixed pixels
    | { flex: number }            // Proportional flex
    | 'auto';                     // Content-based

export interface GridCell {
    row: number;
    col: number;
    rowSpan?: number;
    colSpan?: number;
}

// === Layout Block Interface ===

export interface LayoutBlock {
    id: string;
    cell: GridCell;
    padding?: Partial<Padding>;
    minWidth?: number;
    minHeight?: number;
    maxWidth?: number;
    maxHeight?: number;
    anchor?: Anchor;
    layout?: GridLayout; // Nested layout

    // Computed by layout
    rect?: Rect;

    // For content measurement
    measureContent?(ctx: LayoutContext): { width: number; height: number };
}

export interface LayoutContext {
    canvasWidth: number;
    canvasHeight: number;
    devicePixelRatio: number;
}

// === Grid Layout ===

export interface GridLayoutOptions {
    rows: SizeSpec[];
    cols: SizeSpec[];
    gap?: number;
    padding?: Partial<Padding>;
}

/**
 * Computes layout rectangles for a grid of blocks
 */
export class GridLayout {
    private rows: SizeSpec[];
    private cols: SizeSpec[];
    private gap: number;
    private padding: Padding;
    private blocks = new Map<string, LayoutBlock>();

    // Computed sizes
    private rowHeights: number[] = [];
    private colWidths: number[] = [];
    private contentRect: Rect = { x: 0, y: 0, width: 0, height: 0 };

    constructor(options: GridLayoutOptions) {
        this.rows = options.rows;
        this.cols = options.cols;
        this.gap = options.gap ?? 0;
        this.padding = {
            top: options.padding?.top ?? 0,
            right: options.padding?.right ?? 0,
            bottom: options.padding?.bottom ?? 0,
            left: options.padding?.left ?? 0
        };
    }

    /**
     * Add a block to the layout
     */
    addBlock(block: LayoutBlock): void {
        this.blocks.set(block.id, block);
    }

    /**
     * Remove a block
     */
    removeBlock(id: string): void {
        this.blocks.delete(id);
    }

    /**
     * Get a block by ID
     */
    getBlock(id: string): LayoutBlock | undefined {
        return this.blocks.get(id);
    }

    /**
     * Get all blocks
     */
    getBlocks(): LayoutBlock[] {
        return Array.from(this.blocks.values());
    }

    /**
     * Compute layout for all blocks
     */
    compute(ctx: LayoutContext): void {
        const { canvasWidth, canvasHeight } = ctx;

        // Content area after padding
        this.contentRect = {
            x: this.padding.left,
            y: this.padding.top,
            width: canvasWidth - this.padding.left - this.padding.right,
            height: canvasHeight - this.padding.top - this.padding.bottom
        };

        // Resolve row heights
        this.rowHeights = this.resolveSizes(
            this.rows,
            this.contentRect.height - this.gap * (this.rows.length - 1),
            ctx,
            'row'
        );

        // Resolve column widths
        this.colWidths = this.resolveSizes(
            this.cols,
            this.contentRect.width - this.gap * (this.cols.length - 1),
            ctx,
            'col'
        );

        // Compute block rects
        for (const block of this.blocks.values()) {
            block.rect = this.computeBlockRect(block, ctx);
            if (block.layout && block.rect) {
                block.layout.compute({
                    canvasWidth: block.rect.width,
                    canvasHeight: block.rect.height,
                    devicePixelRatio: ctx.devicePixelRatio
                });
            }
        }
    }

    /**
     * Get the rect for a specific cell or cell range
     */
    getCellRect(row: number, col: number, rowSpan = 1, colSpan = 1): Rect {
        let x = this.contentRect.x;
        let y = this.contentRect.y;

        // Calculate x offset
        for (let c = 0; c < col; c++) {
            x += this.colWidths[c] + this.gap;
        }

        // Calculate y offset
        for (let r = 0; r < row; r++) {
            y += this.rowHeights[r] + this.gap;
        }

        // Calculate width (spanning columns)
        let width = 0;
        for (let c = col; c < col + colSpan && c < this.colWidths.length; c++) {
            width += this.colWidths[c];
            if (c > col) width += this.gap;
        }

        // Calculate height (spanning rows)
        let height = 0;
        for (let r = row; r < row + rowSpan && r < this.rowHeights.length; r++) {
            height += this.rowHeights[r];
            if (r > row) height += this.gap;
        }

        return { x, y, width, height };
    }

    /**
     * Get row heights (after compute)
     */
    getRowHeights(): number[] {
        return this.rowHeights;
    }

    /**
     * Get column widths (after compute)
     */
    getColWidths(): number[] {
        return this.colWidths;
    }

    // === Private Methods ===

    private resolveSizes(specs: SizeSpec[], available: number, ctx: LayoutContext, axis: 'row' | 'col'): number[] {
        const sizes = new Array(specs.length).fill(0);
        let remaining = available;
        let totalFlex = 0;

        // First pass: fixed and auto sizes
        for (let i = 0; i < specs.length; i++) {
            const spec = specs[i];
            if (typeof spec === 'number') {
                sizes[i] = spec;
                remaining -= spec;
            } else if (spec === 'auto') {
                sizes[i] = this.measureAutoSize(i, ctx, axis);
                remaining -= sizes[i];
            } else {
                totalFlex += spec.flex;
            }
        }

        // Second pass: distribute remaining to flex items
        if (totalFlex > 0 && remaining > 0) {
            const perFlex = remaining / totalFlex;
            for (let i = 0; i < specs.length; i++) {
                const spec = specs[i];
                if (typeof spec === 'object' && 'flex' in spec) {
                    sizes[i] = perFlex * spec.flex;
                }
            }
        }

        return sizes;
    }

    private measureAutoSize(index: number, ctx: LayoutContext, axis: 'row' | 'col'): number {
        let maxSize = 0;
        for (const block of this.blocks.values()) {
            const span = axis === 'row' ? (block.cell.rowSpan ?? 1) : (block.cell.colSpan ?? 1);
            const start = axis === 'row' ? block.cell.row : block.cell.col;
            if (span !== 1 || start !== index) continue;
            if (!block.measureContent) continue;
            const measured = block.measureContent(ctx);
            const pad = block.padding ?? {};
            const padSize = axis === 'row'
                ? (pad.top ?? 0) + (pad.bottom ?? 0)
                : (pad.left ?? 0) + (pad.right ?? 0);
            const raw = axis === 'row' ? measured.height : measured.width;
            const size = raw + padSize;
            const min = axis === 'row' ? block.minHeight : block.minWidth;
            const max = axis === 'row' ? block.maxHeight : block.maxWidth;
            const clamped = Math.max(min ?? 0, max ? Math.min(size, max) : size);
            if (clamped > maxSize) maxSize = clamped;
        }
        return maxSize;
    }

    private computeBlockRect(block: LayoutBlock, ctx: LayoutContext): Rect {
        const { row, col, rowSpan = 1, colSpan = 1 } = block.cell;
        const cellRect = this.getCellRect(row, col, rowSpan, colSpan);

        // Apply block padding
        const pad = block.padding ?? {};
        let rect: Rect = {
            x: cellRect.x + (pad.left ?? 0),
            y: cellRect.y + (pad.top ?? 0),
            width: cellRect.width - (pad.left ?? 0) - (pad.right ?? 0),
            height: cellRect.height - (pad.top ?? 0) - (pad.bottom ?? 0)
        };

        // Anchor content inside the cell if requested
        if (block.measureContent && block.anchor) {
            const measured = block.measureContent(ctx);
            const anchorX = block.anchor.x ?? 'stretch';
            const anchorY = block.anchor.y ?? 'stretch';
            const targetWidth = Math.min(rect.width, measured.width);
            const targetHeight = Math.min(rect.height, measured.height);

            if (anchorX !== 'stretch') {
                if (anchorX === 'center') rect.x += (rect.width - targetWidth) * 0.5;
                else if (anchorX === 'end') rect.x += rect.width - targetWidth;
                rect.width = targetWidth;
            }
            if (anchorY !== 'stretch') {
                if (anchorY === 'center') rect.y += (rect.height - targetHeight) * 0.5;
                else if (anchorY === 'end') rect.y += rect.height - targetHeight;
                rect.height = targetHeight;
            }
        }

        return rect;
    }
}

// === Common Layout Blocks ===

/**
 * Axis block - wraps an axis in the layout
 */
export interface AxisBlock extends LayoutBlock {
    type: 'axis';
    axisId: string;
}

/**
 * Legend block - displays plot legend
 */
export interface LegendBlock extends LayoutBlock {
    type: 'legend';
    position?: 'right' | 'bottom' | 'top' | 'left' | 'inside';
    entries?: LegendEntry[];
}

export interface LegendEntry {
    id: string;
    label: string;
    color: [number, number, number, number];
    lineStyle?: 'solid' | 'dashed' | 'dotted';
    marker?: 'circle' | 'square' | 'triangle' | 'none';
    visible?: boolean;
}

/**
 * Colorbar block - displays color scale
 */
export interface ColorbarBlock extends LayoutBlock {
    type: 'colorbar';
    orientation?: 'vertical' | 'horizontal';
    min?: number;
    max?: number;
    label?: string;
    colormap?: string;
}

/**
 * Title block - figure or axis title
 */
export interface TitleBlock extends LayoutBlock {
    type: 'title';
    text: string;
    fontSize?: number;
    fontFamily?: string;
    color?: [number, number, number, number];
    align?: 'left' | 'center' | 'right';
}

// === Factory Functions ===

/**
 * Create a simple single-axis layout
 */
export function createSingleAxisLayout(options?: { padding?: number }): GridLayout {
    const pad = options?.padding ?? 60;
    return new GridLayout({
        rows: [{ flex: 1 }],
        cols: [{ flex: 1 }],
        padding: { top: pad, right: pad, bottom: pad, left: pad }
    });
}

/**
 * Create a 2x2 subplot grid
 */
export function createSubplotGrid(rows: number, cols: number, options?: {
    gap?: number;
    padding?: number;
}): GridLayout {
    const gap = options?.gap ?? 20;
    const pad = options?.padding ?? 40;

    return new GridLayout({
        rows: Array(rows).fill({ flex: 1 }),
        cols: Array(cols).fill({ flex: 1 }),
        gap,
        padding: { top: pad, right: pad, bottom: pad, left: pad }
    });
}

/**
 * Create layout with colorbar on right
 */
export function createAxisWithColorbar(options?: {
    colorbarWidth?: number;
    gap?: number;
    padding?: number;
}): GridLayout {
    const cbWidth = options?.colorbarWidth ?? 60;
    const gap = options?.gap ?? 20;
    const pad = options?.padding ?? 40;

    return new GridLayout({
        rows: [{ flex: 1 }],
        cols: [{ flex: 1 }, cbWidth],
        gap,
        padding: { top: pad, right: pad, bottom: pad, left: pad }
    });
}

/**
 * Create layout with legend on right
 */
export function createAxisWithLegend(options?: {
    legendWidth?: number;
    gap?: number;
    padding?: number;
}): GridLayout {
    const legWidth = options?.legendWidth ?? 120;
    const gap = options?.gap ?? 20;
    const pad = options?.padding ?? 40;

    return new GridLayout({
        rows: [{ flex: 1 }],
        cols: [{ flex: 1 }, legWidth],
        gap,
        padding: { top: pad, right: pad, bottom: pad, left: pad }
    });
}

/**
 * Create a dashboard-style layout with header + main + sidebar.
 */
export function createDashboardLayout(options?: {
    headerHeight?: number;
    sidebarWidth?: number;
    gap?: number;
    padding?: number;
}): GridLayout {
    const headerHeight = options?.headerHeight ?? 48;
    const sidebarWidth = options?.sidebarWidth ?? 220;
    const gap = options?.gap ?? 16;
    const pad = options?.padding ?? 24;

    return new GridLayout({
        rows: [headerHeight, { flex: 1 }],
        cols: [{ flex: 1 }, sidebarWidth],
        gap,
        padding: { top: pad, right: pad, bottom: pad, left: pad }
    });
}

/**
 * Create a layout with header + footer and a central axis.
 */
export function createHeaderFooterLayout(options?: {
    headerHeight?: number;
    footerHeight?: number;
    gap?: number;
    padding?: number;
}): GridLayout {
    const headerHeight = options?.headerHeight ?? 48;
    const footerHeight = options?.footerHeight ?? 36;
    const gap = options?.gap ?? 16;
    const pad = options?.padding ?? 24;

    return new GridLayout({
        rows: [headerHeight, { flex: 1 }, footerHeight],
        cols: [{ flex: 1 }],
        gap,
        padding: { top: pad, right: pad, bottom: pad, left: pad }
    });
}

/**
 * Create a layout with a left sidebar and main plot area.
 */
export function createSidebarLayout(options?: {
    sidebarWidth?: number;
    gap?: number;
    padding?: number;
}): GridLayout {
    const sidebarWidth = options?.sidebarWidth ?? 220;
    const gap = options?.gap ?? 16;
    const pad = options?.padding ?? 24;

    return new GridLayout({
        rows: [{ flex: 1 }],
        cols: [sidebarWidth, { flex: 1 }],
        gap,
        padding: { top: pad, right: pad, bottom: pad, left: pad }
    });
}

// === Utility Functions ===

/**
 * Apply layout to axis viewport
 */
export function applyLayoutToViewport(
    block: LayoutBlock,
    canvasWidth: number,
    canvasHeight: number
): { x: number; y: number; w: number; h: number } {
    if (!block.rect) {
        return { x: 0, y: 0, w: 1, h: 1 };
    }

    return {
        x: block.rect.x / canvasWidth,
        y: block.rect.y / canvasHeight,
        w: block.rect.width / canvasWidth,
        h: block.rect.height / canvasHeight
    };
}
