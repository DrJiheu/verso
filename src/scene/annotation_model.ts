
/**
 * Annotation Model - Data structures for plot annotations
 */

import { type TextStyle } from '../text/types';
import { Observable } from '../reactive/observable';

function distanceToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq <= 0) {
        return Math.hypot(px - x1, py - y1);
    }

    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    const cx = x1 + t * dx;
    const cy = y1 + t * dy;
    return Math.hypot(px - cx, py - cy);
}

// === Types ===

export type AnnotationType = 'text' | 'arrow' | 'shape' | 'callout';

export interface AnnotationStyle {
    color?: number[];        // RGBA
    strokeColor?: number[]; // RGBA
    strokeWidth?: number;
    fillColor?: number[];   // RGBA
    opacity?: number;
    dash?: number[];
    textStyle?: TextStyle;
}

export interface Annotation {
    readonly id: string;
    readonly type: AnnotationType;
    visible: Observable<boolean>;
    selected: Observable<boolean>;

    // Position in data coordinates (or normalized depending on usage)
    // For now assuming data coordinates relative to a plot
    x: Observable<number>;
    y: Observable<number>;

    // Generic style
    style: AnnotationStyle;

    // Hit testing
    containsPoint(x: number, y: number, tolerance: number): boolean;

    // Serialization
    toJSON(): any;
}

// === Implementations ===

/**
 * Text Box Annotation
 */
export class TextBoxAnnotation implements Annotation {
    readonly id: string;
    readonly type = 'text';

    visible = new Observable(true);
    selected = new Observable(false);

    x: Observable<number>;
    y: Observable<number>;
    text: Observable<string>;

    style: AnnotationStyle;

    // Specific text properties
    width: Observable<number>;  // 0 = auto-width
    height: Observable<number>; // 0 = auto-height

    constructor(id: string, x: number, y: number, text: string, style?: AnnotationStyle) {
        this.id = id;
        this.x = new Observable(x);
        this.y = new Observable(y);
        this.text = new Observable(text);
        this.width = new Observable(0);
        this.height = new Observable(0);

        this.style = style || {
            color: [0, 0, 0, 1],
            textStyle: {
                fontSize: 14,
                fontFamily: 'Inter, sans-serif',
                color: [0, 0, 0, 1]
            }
        };
    }

    containsPoint(x: number, y: number, _tolerance: number = 5): boolean {
        // Simplified AABB check
        // Ideally needs measured width/height from renderer
        // For now, assuming standard size just for hit test stub
        const w = this.width.get() || 100;
        const h = this.height.get() || 20;
        const tx = this.x.get();
        const ty = this.y.get();
        return x >= tx && x <= tx + w && y >= ty && y <= ty + h;
    }

    toJSON() {
        return {
            id: this.id,
            type: this.type,
            x: this.x.get(),
            y: this.y.get(),
            text: this.text.get(),
            style: this.style
        };
    }
}

/**
 * Arrow Annotation (Point A to Point B)
 */
export class ArrowAnnotation implements Annotation {
    readonly id: string;
    readonly type = 'arrow';

    visible = new Observable(true);
    selected = new Observable(false);

    x: Observable<number>; // Start (Tail)
    y: Observable<number>;

    endX: Observable<number>; // End (Head)
    endY: Observable<number>;

    style: AnnotationStyle;

    constructor(id: string, x1: number, y1: number, x2: number, y2: number, style?: AnnotationStyle) {
        this.id = id;
        this.x = new Observable(x1);
        this.y = new Observable(y1);
        this.endX = new Observable(x2);
        this.endY = new Observable(y2);

        this.style = style || {
            strokeColor: [0, 0, 0, 1],
            strokeWidth: 2,
            fillColor: [0, 0, 0, 1] // Arrowhead fill
        };
    }

    containsPoint(x: number, y: number, tolerance: number = 5): boolean {
        const distance = distanceToSegment(
            x,
            y,
            this.x.get(),
            this.y.get(),
            this.endX.get(),
            this.endY.get()
        );
        return distance <= Math.max(0, tolerance);
    }

    toJSON() {
        return {
            id: this.id,
            type: this.type,
            start: { x: this.x.get(), y: this.y.get() },
            end: { x: this.endX.get(), y: this.endY.get() },
            style: this.style
        };
    }
}
