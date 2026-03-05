/**
 * Colorbar Component - Displays continuous color scale
 * 
 * Features:
 * - Vertical or horizontal orientation
 * - Automatic tick labeling
 * - Colormap support
 * - GPU rendering integration
 */

// === Types ===

export interface ColorbarOptions {
    min?: number;
    max?: number;
    label?: string;
    orientation?: 'vertical' | 'horizontal';
    colormap?: string | ColorStop[];
    ticks?: number | number[];
    tickFormat?: (value: number) => string;
    scale?: 'linear' | 'log' | 'symlog';
    linThreshold?: number;
    width?: number;
    height?: number;
}

export interface ColorStop {
    position: number;  // 0-1
    color: [number, number, number, number];
}

export interface ColorbarStyle {
    labelFontSize?: number;
    tickFontSize?: number;
    fontFamily?: string;
    textColor?: [number, number, number, number];
    borderColor?: [number, number, number, number];
    borderWidth?: number;
    tickLength?: number;
    tickWidth?: number;
    barWidth?: number;
}

// === Default Styles ===

const DEFAULT_COLORBAR_STYLE: Required<ColorbarStyle> = {
    labelFontSize: 12,
    tickFontSize: 10,
    fontFamily: 'Arial, sans-serif',
    textColor: [0, 0, 0, 1],
    borderColor: [0, 0, 0, 1],
    borderWidth: 1,
    tickLength: 4,
    tickWidth: 1,
    barWidth: 20
};

// === Built-in Colormaps ===

export const COLORMAPS: Record<string, ColorStop[]> = {
    viridis: [
        { position: 0, color: [0.267, 0.004, 0.329, 1] },
        { position: 0.25, color: [0.282, 0.141, 0.458, 1] },
        { position: 0.5, color: [0.127, 0.566, 0.551, 1] },
        { position: 0.75, color: [0.369, 0.789, 0.383, 1] },
        { position: 1, color: [0.993, 0.906, 0.144, 1] }
    ],
    plasma: [
        { position: 0, color: [0.050, 0.030, 0.528, 1] },
        { position: 0.25, color: [0.417, 0.001, 0.659, 1] },
        { position: 0.5, color: [0.798, 0.198, 0.469, 1] },
        { position: 0.75, color: [0.976, 0.539, 0.271, 1] },
        { position: 1, color: [0.940, 0.975, 0.131, 1] }
    ],
    inferno: [
        { position: 0, color: [0.001, 0.001, 0.014, 1] },
        { position: 0.25, color: [0.341, 0.063, 0.426, 1] },
        { position: 0.5, color: [0.735, 0.216, 0.330, 1] },
        { position: 0.75, color: [0.973, 0.557, 0.198, 1] },
        { position: 1, color: [0.988, 1.000, 0.644, 1] }
    ],
    coolwarm: [
        { position: 0, color: [0.230, 0.299, 0.754, 1] },
        { position: 0.5, color: [0.865, 0.865, 0.865, 1] },
        { position: 1, color: [0.706, 0.016, 0.150, 1] }
    ],
    grayscale: [
        { position: 0, color: [0, 0, 0, 1] },
        { position: 1, color: [1, 1, 1, 1] }
    ],
    jet: [
        { position: 0, color: [0, 0, 0.5, 1] },
        { position: 0.125, color: [0, 0, 1, 1] },
        { position: 0.375, color: [0, 1, 1, 1] },
        { position: 0.5, color: [0, 1, 0, 1] },
        { position: 0.625, color: [1, 1, 0, 1] },
        { position: 0.875, color: [1, 0, 0, 1] },
        { position: 1, color: [0.5, 0, 0, 1] }
    ]
};

// === Colorbar Class ===

export class Colorbar {
    private min = 0;
    private max = 1;
    private label = '';
    private orientation: 'vertical' | 'horizontal' = 'vertical';
    private colormap: ColorStop[];
    private numTicks = 5;
    private ticksOverride: number[] | null = null;
    private tickFormat: (value: number) => string = v => v.toFixed(2);
    private style: Required<ColorbarStyle>;
    private scale: 'linear' | 'log' | 'symlog' = 'linear';
    private linThreshold = 1;

    // Dimensions
    private width = 60;
    private height = 200;

    constructor(options?: ColorbarOptions) {
        this.min = options?.min ?? 0;
        this.max = options?.max ?? 1;
        this.label = options?.label ?? '';
        this.orientation = options?.orientation ?? 'vertical';

        if (typeof options?.colormap === 'string') {
            this.colormap = COLORMAPS[options.colormap] ?? COLORMAPS.viridis;
        } else {
            this.colormap = options?.colormap ?? COLORMAPS.viridis;
        }

        if (typeof options?.ticks === 'number') {
            this.numTicks = options.ticks;
        } else if (Array.isArray(options?.ticks)) {
            this.ticksOverride = options.ticks.slice();
        }

        this.scale = options?.scale ?? 'linear';
        this.linThreshold = Math.max(1e-6, options?.linThreshold ?? 1);

        this.tickFormat = options?.tickFormat ?? (v => {
            if (Math.abs(v) < 0.001 || Math.abs(v) >= 10000) {
                return v.toExponential(1);
            }
            return v.toPrecision(3);
        });

        this.width = options?.width ?? 60;
        this.height = options?.height ?? 200;
        this.style = { ...DEFAULT_COLORBAR_STYLE };
    }

    /**
     * Set range
     */
    setRange(min: number, max: number): void {
        this.min = min;
        this.max = max;
    }

    /**
     * Get range
     */
    getRange(): { min: number; max: number } {
        return { min: this.min, max: this.max };
    }

    /**
     * Set colormap
     */
    setColormap(colormap: string | ColorStop[]): void {
        if (typeof colormap === 'string') {
            this.colormap = COLORMAPS[colormap] ?? COLORMAPS.viridis;
        } else {
            this.colormap = colormap;
        }
    }

    /**
     * Set scale for ticks and value mapping
     */
    setScale(scale: 'linear' | 'log' | 'symlog', linThreshold?: number): void {
        this.scale = scale;
        if (linThreshold !== undefined) {
            this.linThreshold = Math.max(1e-6, linThreshold);
        }
    }

    /**
     * Get color at normalized value (0-1)
     */
    getColorAt(t: number): [number, number, number, number] {
        t = Math.max(0, Math.min(1, t));

        // Find surrounding stops
        let lower = this.colormap[0];
        let upper = this.colormap[this.colormap.length - 1];

        for (let i = 0; i < this.colormap.length - 1; i++) {
            if (t >= this.colormap[i].position && t <= this.colormap[i + 1].position) {
                lower = this.colormap[i];
                upper = this.colormap[i + 1];
                break;
            }
        }

        // Interpolate
        const range = upper.position - lower.position;
        const localT = range > 0 ? (t - lower.position) / range : 0;

        return [
            lower.color[0] + (upper.color[0] - lower.color[0]) * localT,
            lower.color[1] + (upper.color[1] - lower.color[1]) * localT,
            lower.color[2] + (upper.color[2] - lower.color[2]) * localT,
            lower.color[3] + (upper.color[3] - lower.color[3]) * localT
        ];
    }

    /**
     * Map data value to color
     */
    valueToColor(value: number): [number, number, number, number] {
        const t = this.valueToT(value);
        return this.getColorAt(t);
    }

    /**
     * Map data value to normalized position (0-1), respecting scale
     */
    valueToT(value: number): number {
        const { tmin, tmax, linearFallback } = this.getTransformedRange();
        if (linearFallback) {
            const denom = this.max - this.min || 1;
            return (value - this.min) / denom;
        }
        const tv = this.transform(value);
        const denom = tmax - tmin || 1;
        return (tv - tmin) / denom;
    }

    /**
     * Generate tick values
     */
    getTicks(): number[] {
        if (this.ticksOverride && this.ticksOverride.length > 0) {
            return this.ticksOverride.slice();
        }
        if (this.scale === 'log') {
            return this.buildLogTicks(this.min, this.max);
        }
        if (this.scale === 'symlog') {
            return this.buildSymlogTicks(this.min, this.max);
        }
        return this.buildLinearTicks(this.min, this.max);
    }

    /**
     * Set tick values or count
     */
    setTicks(ticks: number | number[]): void {
        if (typeof ticks === 'number') {
            this.numTicks = ticks;
            this.ticksOverride = null;
        } else {
            this.ticksOverride = ticks.slice();
        }
    }

    /**
     * Set tick formatter
     */
    setTickFormat(formatter: (value: number) => string): void {
        this.tickFormat = formatter;
    }

    /**
     * Set orientation
     */
    setOrientation(orientation: 'vertical' | 'horizontal'): void {
        this.orientation = orientation;
    }

    /**
     * Render to Canvas2D
     */
    renderToCanvas(ctx: CanvasRenderingContext2D, x: number, y: number): void {
        const { barWidth, labelFontSize, tickFontSize, fontFamily, textColor, borderWidth, borderColor, tickLength } = this.style;

        const isVertical = this.orientation === 'vertical';
        const barLength = isVertical ? this.height - labelFontSize * 2 : this.width - labelFontSize * 4;

        // Draw color gradient
        if (isVertical) {
            for (let i = 0; i < barLength; i++) {
                const t = 1 - i / barLength;  // Top is max
                const [r, g, b, a] = this.getColorAt(t);
                ctx.fillStyle = `rgba(${r * 255}, ${g * 255}, ${b * 255}, ${a})`;
                ctx.fillRect(x, y + labelFontSize + i, barWidth, 1);
            }
        } else {
            for (let i = 0; i < barLength; i++) {
                const t = i / barLength;
                const [r, g, b, a] = this.getColorAt(t);
                ctx.fillStyle = `rgba(${r * 255}, ${g * 255}, ${b * 255}, ${a})`;
                ctx.fillRect(x + labelFontSize * 2 + i, y, 1, barWidth);
            }
        }

        // Draw border
        const [br, bg, bb, ba] = borderColor;
        ctx.strokeStyle = `rgba(${br * 255}, ${bg * 255}, ${bb * 255}, ${ba})`;
        ctx.lineWidth = borderWidth;

        if (isVertical) {
            ctx.strokeRect(x, y + labelFontSize, barWidth, barLength);
        } else {
            ctx.strokeRect(x + labelFontSize * 2, y, barLength, barWidth);
        }

        // Draw ticks and labels
        const [tr, tg, tb, ta] = textColor;
        ctx.fillStyle = `rgba(${tr * 255}, ${tg * 255}, ${tb * 255}, ${ta})`;
        ctx.font = `${tickFontSize}px ${fontFamily}`;
        ctx.textBaseline = 'middle';

        const ticks = this.getTicks();

        if (isVertical) {
            ctx.textAlign = 'left';
            for (const tick of ticks) {
                const t = this.valueToT(tick);
                const tickY = y + labelFontSize + barLength * (1 - t);

                // Tick line
                ctx.beginPath();
                ctx.moveTo(x + barWidth, tickY);
                ctx.lineTo(x + barWidth + tickLength, tickY);
                ctx.stroke();

                // Label
                ctx.fillText(this.tickFormat(tick), x + barWidth + tickLength + 4, tickY);
            }
        } else {
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            for (const tick of ticks) {
                const t = this.valueToT(tick);
                const tickX = x + labelFontSize * 2 + barLength * t;

                ctx.beginPath();
                ctx.moveTo(tickX, y + barWidth);
                ctx.lineTo(tickX, y + barWidth + tickLength);
                ctx.stroke();

                ctx.fillText(this.tickFormat(tick), tickX, y + barWidth + tickLength + 2);
            }
        }

        // Draw label
        if (this.label) {
            ctx.font = `${labelFontSize}px ${fontFamily}`;
            ctx.textAlign = 'center';

            if (isVertical) {
                ctx.save();
                ctx.translate(x - labelFontSize, y + this.height / 2);
                ctx.rotate(-Math.PI / 2);
                ctx.textBaseline = 'middle';
                ctx.fillText(this.label, 0, 0);
                ctx.restore();
            } else {
                ctx.textBaseline = 'bottom';
                ctx.fillText(this.label, x + this.width / 2, y - 4);
            }
        }
    }

    /**
     * Get dimensions
     */
    getDimensions(): { width: number; height: number } {
        return { width: this.width, height: this.height };
    }

    /**
     * Set dimensions
     */
    setDimensions(width: number, height: number): void {
        this.width = width;
        this.height = height;
    }

    /**
     * Generate text entries for GPU rendering
     */
    toTextEntries(x: number, y: number): import('../text/text_atlas').TextEntry[] {
        const { labelFontSize, tickFontSize, fontFamily, textColor, barWidth, tickLength } = this.style;
        const entries: import('../text/text_atlas').TextEntry[] = [];

        const isVertical = this.orientation === 'vertical';
        const barLength = isVertical ? this.height - labelFontSize * 2 : this.width - labelFontSize * 4;

        const ticks = this.getTicks();

        if (isVertical) {
            // Tick labels on right side of bar
            for (const tick of ticks) {
                const t = this.valueToT(tick);
                const tickY = y + labelFontSize + barLength * (1 - t);

                entries.push({
                    id: `colorbar-tick-${tick.toFixed(4)}`,
                    text: this.tickFormat(tick),
                    x: x + barWidth + tickLength + 4,
                    y: tickY,
                    style: {
                        fontSize: tickFontSize,
                        fontFamily,
                        color: textColor as [number, number, number, number],
                        align: 'left',
                        baseline: 'middle'
                    },
                    pickable: false
                });
            }

            // Main label (rotated)
            if (this.label) {
                entries.push({
                    id: 'colorbar-label',
                    text: this.label,
                    x: x - labelFontSize,
                    y: y + this.height / 2,
                    rotation: -Math.PI / 2,
                    style: {
                        fontSize: labelFontSize,
                        fontFamily,
                        color: textColor as [number, number, number, number],
                        align: 'center',
                        baseline: 'middle'
                    },
                    pickable: false
                });
            }
        } else {
            // Horizontal orientation
            for (const tick of ticks) {
                const t = this.valueToT(tick);
                const tickX = x + labelFontSize * 2 + barLength * t;

                entries.push({
                    id: `colorbar-tick-${tick.toFixed(4)}`,
                    text: this.tickFormat(tick),
                    x: tickX,
                    y: y + barWidth + tickLength + 8,
                    style: {
                        fontSize: tickFontSize,
                        fontFamily,
                        color: textColor as [number, number, number, number],
                        align: 'center',
                        baseline: 'top'
                    },
                    pickable: false
                });
            }

            // Main label
            if (this.label) {
                entries.push({
                    id: 'colorbar-label',
                    text: this.label,
                    x: x + this.width / 2,
                    y: y - 4,
                    style: {
                        fontSize: labelFontSize,
                        fontFamily,
                        color: textColor as [number, number, number, number],
                        align: 'center',
                        baseline: 'bottom'
                    },
                    pickable: false
                });
            }
        }

        return entries;
    }

    /**
     * Set label
     */
    setLabel(label: string): void {
        this.label = label;
    }

    private buildLinearTicks(min: number, max: number): number[] {
        if (this.numTicks <= 1) return [min];
        const ticks: number[] = [];
        const step = (max - min) / (this.numTicks - 1);
        for (let i = 0; i < this.numTicks; i++) {
            ticks.push(min + step * i);
        }
        return ticks;
    }

    private buildLogTicks(min: number, max: number): number[] {
        if (min <= 0 || max <= 0 || !isFinite(min) || !isFinite(max)) {
            return this.buildLinearTicks(min, max);
        }

        const minExp = Math.floor(Math.log10(min));
        const maxExp = Math.ceil(Math.log10(max));
        const multipliers = [1, 2, 5];
        const candidates: number[] = [];
        for (let exp = minExp; exp <= maxExp; exp++) {
            const base = Math.pow(10, exp);
            for (const m of multipliers) {
                const v = m * base;
                if (v >= min && v <= max) candidates.push(v);
            }
        }
        if (candidates.length === 0) {
            return [min, max];
        }
        candidates.sort((a, b) => a - b);
        return this.downsampleTicks(candidates, this.numTicks);
    }

    private buildSymlogTicks(min: number, max: number): number[] {
        if (!isFinite(min) || !isFinite(max)) {
            return this.buildLinearTicks(min, max);
        }
        const lt = Math.max(1e-6, this.linThreshold);
        if (min >= 0) {
            if (max <= lt) return this.buildLinearTicks(min, max);
            return this.buildLogTicks(Math.max(min, lt), max);
        }
        if (max <= 0) {
            if (min >= -lt) return this.buildLinearTicks(min, max);
            const neg = this.buildLogTicks(Math.max(-max, lt), Math.max(-min, lt)).map(v => -v);
            neg.sort((a, b) => a - b);
            return this.downsampleTicks(neg, this.numTicks);
        }

        const candidates: number[] = [];
        if (min < -lt) {
            const neg = this.buildLogTicks(lt, Math.abs(min)).map(v => -v);
            candidates.push(...neg);
        }

        const linMin = Math.max(min, -lt);
        const linMax = Math.min(max, lt);
        const linTicks = this.buildLinearTicks(linMin, linMax);
        candidates.push(...linTicks);

        if (max > lt) {
            const pos = this.buildLogTicks(lt, max);
            candidates.push(...pos);
        }

        const unique = Array.from(new Set(candidates.map(v => +v.toFixed(12)))).map(v => v);
        unique.sort((a, b) => a - b);

        if (min < 0 && max > 0 && !unique.includes(0)) {
            unique.push(0);
            unique.sort((a, b) => a - b);
        }

        let ticks = this.downsampleTicks(unique, this.numTicks);
        if (min < 0 && max > 0 && !ticks.includes(0)) {
            const mid = Math.floor(ticks.length / 2);
            ticks[mid] = 0;
            ticks = Array.from(new Set(ticks)).sort((a, b) => a - b);
        }
        return ticks;
    }

    private downsampleTicks(ticks: number[], count: number): number[] {
        if (ticks.length === 0) return [];
        if (count <= 1) return [ticks[0]];
        if (ticks.length <= count) return ticks.slice();
        const out: number[] = [];
        const maxIndex = ticks.length - 1;
        const step = maxIndex / (count - 1);
        for (let i = 0; i < count; i++) {
            const idx = Math.round(i * step);
            out.push(ticks[Math.min(maxIndex, Math.max(0, idx))]);
        }
        return Array.from(new Set(out));
    }

    private transform(value: number): number {
        if (this.scale === 'log') {
            return Math.log1p(Math.max(0, value));
        }
        if (this.scale === 'symlog') {
            const t = Math.max(1e-6, this.linThreshold);
            return Math.sign(value) * Math.log1p(Math.abs(value) / t);
        }
        return value;
    }

    private getTransformedRange(): { tmin: number; tmax: number; linearFallback: boolean } {
        if (this.scale === 'log' && (this.min <= 0 || this.max <= 0)) {
            return { tmin: this.min, tmax: this.max, linearFallback: true };
        }
        const tmin = this.transform(this.min);
        const tmax = this.transform(this.max);
        if (!isFinite(tmin) || !isFinite(tmax)) {
            return { tmin: this.min, tmax: this.max, linearFallback: true };
        }
        return { tmin, tmax, linearFallback: false };
    }
}

// === Factory Function ===

export function createColorbar(options?: ColorbarOptions): Colorbar {
    return new Colorbar(options);
}

// === Colormap Utilities ===

/**
 * Generate colormap texture data
 */
export function generateColormapTexture(
    colormap: string | ColorStop[],
    width = 256
): Uint8Array {
    const stops = typeof colormap === 'string'
        ? (COLORMAPS[colormap] ?? COLORMAPS.viridis)
        : colormap;

    const data = new Uint8Array(width * 4);
    const cb = new Colorbar({ colormap: stops });

    for (let i = 0; i < width; i++) {
        const t = i / (width - 1);
        const color = cb.getColorAt(t);
        data[i * 4] = Math.round(color[0] * 255);
        data[i * 4 + 1] = Math.round(color[1] * 255);
        data[i * 4 + 2] = Math.round(color[2] * 255);
        data[i * 4 + 3] = Math.round(color[3] * 255);
    }

    return data;
}
