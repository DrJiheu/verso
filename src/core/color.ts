/**
 * Color class for robust color handling.
 * Supports RGBA, HSLA, Hex parsing, and mixing.
 */
export class Color {
    public readonly r: number;
    public readonly g: number;
    public readonly b: number;
    public readonly a: number;

    constructor(r: number, g: number, b: number, a: number = 1.0) {
        this.r = Math.max(0, Math.min(1, r));
        this.g = Math.max(0, Math.min(1, g));
        this.b = Math.max(0, Math.min(1, b));
        this.a = Math.max(0, Math.min(1, a));
    }

    /**
     * Create a Color from a hex string (e.g. "#FF0000" or "#F00" or "#FF0000FF")
     */
    static fromHex(hex: string): Color {
        if (!hex) return Color.BLACK;
        hex = hex.replace('#', '');

        let r = 0, g = 0, b = 0, a = 1;

        if (hex.length === 3) {
            r = parseInt(hex[0] + hex[0], 16) / 255;
            g = parseInt(hex[1] + hex[1], 16) / 255;
            b = parseInt(hex[2] + hex[2], 16) / 255;
        } else if (hex.length === 6) {
            r = parseInt(hex.substring(0, 2), 16) / 255;
            g = parseInt(hex.substring(2, 4), 16) / 255;
            b = parseInt(hex.substring(4, 6), 16) / 255;
        } else if (hex.length === 8) {
            r = parseInt(hex.substring(0, 2), 16) / 255;
            g = parseInt(hex.substring(2, 4), 16) / 255;
            b = parseInt(hex.substring(4, 6), 16) / 255;
            a = parseInt(hex.substring(6, 8), 16) / 255;
        }

        return new Color(r, g, b, a);
    }

    /**
     * Create from 0-255 RGB values
     */
    static fromRGB(r: number, g: number, b: number, a: number = 1.0): Color {
        return new Color(r / 255, g / 255, b / 255, a);
    }

    /**
     * Create from HSL values
     * h: 0-360, s: 0-1, l: 0-1
     */
    static fromHSL(h: number, s: number, l: number, a: number = 1.0): Color {
        const c = (1 - Math.abs(2 * l - 1)) * s;
        const x = c * (1 - Math.abs((h / 60) % 2 - 1));
        const m = l - c / 2;
        let r = 0, g = 0, b = 0;

        if (0 <= h && h < 60) { r = c; g = x; b = 0; }
        else if (60 <= h && h < 120) { r = x; g = c; b = 0; }
        else if (120 <= h && h < 180) { r = 0; g = c; b = x; }
        else if (180 <= h && h < 240) { r = 0; g = x; b = c; }
        else if (240 <= h && h < 300) { r = x; g = 0; b = c; }
        else if (300 <= h && h < 360) { r = c; g = 0; b = x; }

        return new Color(r + m, g + m, b + m, a);
    }

    /**
     * Create from CSS-style string (hex, rgb, named)
     * Note: Named support is limited to basic ones without a full map.
     */
    static parse(val: string | number[] | Color | Float32Array): Color {
        if (typeof val === 'string') {
            if (val.startsWith('#')) return Color.fromHex(val);
            if (val.startsWith('rgb')) {
                const parts = val.match(/[\d.]+/g);
                if (parts && parts.length >= 3) {
                    return Color.fromRGB(parseFloat(parts[0]), parseFloat(parts[1]), parseFloat(parts[2]), parts[3] ? parseFloat(parts[3]) : 1.0);
                }
            }
            // Basic named colors
            const lower = val.toLowerCase();
            if (lower === 'red') return Color.RED;
            if (lower === 'green') return Color.GREEN;
            if (lower === 'blue') return Color.BLUE;
            if (lower === 'black') return Color.BLACK;
            if (lower === 'white') return Color.WHITE;
            if (lower === 'transparent') return Color.TRANSPARENT;
            return Color.BLACK;
        }
        if (val instanceof Color) return val;
        if (Array.isArray(val) || val instanceof Float32Array) {
            return new Color(val[0], val[1], val[2], val[3] ?? 1.0);
        }
        return Color.BLACK;
    }

    withAlpha(a: number): Color {
        return new Color(this.r, this.g, this.b, a);
    }

    toArray(): [number, number, number, number] {
        return [this.r, this.g, this.b, this.a];
    }

    toFloat32Array(): Float32Array {
        return new Float32Array([this.r, this.g, this.b, this.a]);
    }

    toHex(includeAlpha = false): string {
        const toHex = (c: number) => Math.round(c * 255).toString(16).padStart(2, '0');
        let hex = `#${toHex(this.r)}${toHex(this.g)}${toHex(this.b)}`;
        if (includeAlpha) hex += toHex(this.a);
        return hex;
    }

    toCSS(): string {
        const toVal = (c: number) => Math.round(c * 255);
        return `rgba(${toVal(this.r)}, ${toVal(this.g)}, ${toVal(this.b)}, ${this.a})`;
    }

    static readonly BLACK = new Color(0, 0, 0, 1);
    static readonly WHITE = new Color(1, 1, 1, 1);
    static readonly RED = new Color(1, 0, 0, 1);
    static readonly GREEN = new Color(0, 1, 0, 1);
    static readonly BLUE = new Color(0, 0, 1, 1);
    static readonly TRANSPARENT = new Color(0, 0, 0, 0);
}
