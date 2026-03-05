/**
 * Legend Component - Renders plot legend
 * 
 * Features:
 * - Automatic entry from plots
 * - Compact or extended styles
 * - Interactive toggling
 * - GPU or DOM rendering
 */

import { type TextEntry, type TextRenderer } from '../text/types';

// === Types ===

export interface LegendEntry {
    id: string;
    label: string;
    color: [number, number, number, number];
    lineStyle?: 'solid' | 'dashed' | 'dotted';
    lineWidth?: number;
    marker?: 'circle' | 'square' | 'triangle' | 'diamond' | 'none';
    markerSize?: number;
    visible?: boolean;
    onClick?: () => void;
}

export interface LegendStyle {
    fontSize?: number;
    fontFamily?: string;
    textColor?: [number, number, number, number];
    backgroundColor?: [number, number, number, number];
    borderColor?: [number, number, number, number];
    borderWidth?: number;
    padding?: number;
    itemSpacing?: number;
    iconWidth?: number;
    iconHeight?: number;
}

export interface LegendOptions {
    entries?: LegendEntry[];
    style?: LegendStyle;
    position?: 'right' | 'bottom' | 'top' | 'left' | 'inside-top-right' | 'inside-top-left';
    maxWidth?: number;
    maxHeight?: number;
}

// === Default Style ===

const DEFAULT_LEGEND_STYLE: Required<LegendStyle> = {
    fontSize: 12,
    fontFamily: 'Arial, sans-serif',
    textColor: [0, 0, 0, 1],
    backgroundColor: [1, 1, 1, 0.9],
    borderColor: [0.8, 0.8, 0.8, 1],
    borderWidth: 1,
    padding: 8,
    itemSpacing: 4,
    iconWidth: 24,
    iconHeight: 12
};

// === Legend Class ===

export class Legend {
    private entries: LegendEntry[] = [];
    private style: Required<LegendStyle>;
    private position: LegendOptions['position'] = 'right';

    // Computed dimensions
    private width = 0;
    private height = 0;

    constructor(options?: LegendOptions) {
        this.entries = options?.entries ?? [];
        this.style = { ...DEFAULT_LEGEND_STYLE, ...options?.style };
        this.position = options?.position ?? 'right';
    }

    /**
     * Set legend entries
     */
    setEntries(entries: LegendEntry[]): void {
        this.entries = entries;
    }

    /**
     * Add an entry
     */
    addEntry(entry: LegendEntry): void {
        this.entries.push(entry);
    }

    /**
     * Remove an entry
     */
    removeEntry(id: string): void {
        const idx = this.entries.findIndex(e => e.id === id);
        if (idx >= 0) this.entries.splice(idx, 1);
    }

    /**
     * Get all entries
     */
    getEntries(): LegendEntry[] {
        return this.entries;
    }

    /**
     * Toggle entry visibility
     */
    toggleEntry(id: string): void {
        const entry = this.entries.find(e => e.id === id);
        if (entry) {
            entry.visible = !(entry.visible ?? true);
        }
    }


    /**
     * Measure legend dimensions
     */
    measure(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | TextRenderer): { width: number; height: number } {
        const { fontSize, fontFamily, padding, itemSpacing, iconWidth } = this.style;

        const isRenderer = (c: any): c is TextRenderer => typeof c?.measureText === 'function' && !('canvas' in c);

        if (!isRenderer(ctx)) {
            const canvasCtx = ctx as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
            canvasCtx.font = `${fontSize}px ${fontFamily}`;
        }

        let maxWidth = 0;
        let totalHeight = padding * 2;

        for (let i = 0; i < this.entries.length; i++) {
            const entry = this.entries[i];
            // Keep hidden entries in layout to allow toggling back on

            let textWidth = 0;
            if (isRenderer(ctx)) {
                textWidth = ctx.measureText(entry.label, { fontSize, fontFamily }).width;
            } else {
                textWidth = (ctx as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D).measureText(entry.label).width;
            }

            const itemWidth = iconWidth + 8 + textWidth;  // icon + gap + text
            maxWidth = Math.max(maxWidth, itemWidth);

            if (i > 0) totalHeight += itemSpacing;
            totalHeight += fontSize * 1.2;
        }

        this.width = maxWidth + padding * 2;
        this.height = totalHeight;

        return { width: this.width, height: this.height };
    }

    /**
     * Generate text entries for GPU rendering
     */
    toTextEntries(x: number, y: number): TextEntry[] {
        const { fontSize, fontFamily, textColor, padding, itemSpacing, iconWidth } = this.style;
        const entries: TextEntry[] = [];

        let currentY = y + padding;

        for (let i = 0; i < this.entries.length; i++) {
            const entry = this.entries[i];
            // Keep hidden entries in layout to allow toggling back on

            const textX = x + padding + iconWidth + 8;
            const textY = currentY + fontSize * 0.8;
            const hidden = entry.visible === false;
            const color = hidden
                ? [textColor[0], textColor[1], textColor[2], textColor[3] * 0.4]
                : (textColor as [number, number, number, number]);

            entries.push({
                id: `legend-${entry.id}`,
                text: entry.label,
                x: textX,
                y: textY,
                style: {
                    fontSize,
                    fontFamily,
                    color
                },
                pickable: true
            });

            currentY += fontSize * 1.2 + (i < this.entries.length - 1 ? itemSpacing : 0);
        }

        return entries;
    }

    /**
     * Render to DOM element
     */
    renderToDOM(container: HTMLElement): void {
        // Clear existing
        container.innerHTML = '';

        const { fontSize, fontFamily, padding, itemSpacing, iconWidth, iconHeight } = this.style;
        const [bgR, bgG, bgB, bgA] = this.style.backgroundColor;
        const [brR, brG, brB, brA] = this.style.borderColor;

        // Container styling
        Object.assign(container.style, {
            backgroundColor: `rgba(${bgR * 255}, ${bgG * 255}, ${bgB * 255}, ${bgA})`,
            border: `${this.style.borderWidth}px solid rgba(${brR * 255}, ${brG * 255}, ${brB * 255}, ${brA})`,
            padding: `${padding}px`,
            fontFamily,
            fontSize: `${fontSize}px`
        });

        for (let i = 0; i < this.entries.length; i++) {
            const entry = this.entries[i];
            const hidden = entry.visible === false;

            const item = document.createElement('div');
            item.style.display = 'flex';
            item.style.alignItems = 'center';
            item.style.cursor = 'pointer';
            if (i > 0) item.style.marginTop = `${itemSpacing}px`;
            if (hidden) item.style.opacity = '0.45';

            // Icon
            const icon = document.createElement('div');
            icon.style.width = `${iconWidth}px`;
            icon.style.height = `${iconHeight}px`;
            icon.style.marginRight = '8px';
            icon.style.flexShrink = '0';

            const [r, g, b, a] = entry.color;
            icon.style.backgroundColor = `rgba(${r * 255}, ${g * 255}, ${b * 255}, ${a})`;

            if (entry.lineStyle === 'dashed') {
                icon.style.background = `repeating-linear-gradient(90deg, rgba(${r * 255}, ${g * 255}, ${b * 255}, ${a}) 0px, rgba(${r * 255}, ${g * 255}, ${b * 255}, ${a}) 4px, transparent 4px, transparent 8px)`;
            }

            // Label
            const label = document.createElement('span');
            label.textContent = entry.label;
            const [tr, tg, tb, ta] = this.style.textColor;
            label.style.color = `rgba(${tr * 255}, ${tg * 255}, ${tb * 255}, ${ta})`;

            item.appendChild(icon);
            item.appendChild(label);

            // Click handler
            if (entry.onClick) {
                item.addEventListener('click', entry.onClick);
            }

            container.appendChild(item);
        }
    }

    /**
     * Get position
     */
    getPosition(): LegendOptions['position'] {
        return this.position;
    }

    /**
     * Set position
     */
    setPosition(position: LegendOptions['position']): void {
        this.position = position;
    }

    /**
     * Get computed width
     */
    getWidth(): number {
        return this.width;
    }

    /**
     * Get computed height
     */
    getHeight(): number {
        return this.height;
    }
}

// === Factory Function ===

export function createLegend(options?: LegendOptions): Legend {
    return new Legend(options);
}
