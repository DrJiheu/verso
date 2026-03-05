/**
 * Coordinate Transform System
 *
 * Pluggable coordinate transforms for non-Cartesian axis types.
 * Provides interfaces and implementations for Cartesian, Polar, and
 * Ternary coordinate systems.
 */

/**
 * Interface for bidirectional coordinate transforms.
 * Maps between data space and normalized pixel space (0..1).
 */
export interface CoordinateTransform {
    /** Transform name for identification. */
    readonly type: string;

    /**
     * Convert data coordinates to normalized [0,1] pixel space.
     * @param x Data X coordinate
     * @param y Data Y coordinate
     * @param limits Current axis limits
     * @returns Normalized pixel position {nx, ny} in [0,1]
     */
    toPixel(
        x: number,
        y: number,
        limits: { xmin: number; xmax: number; ymin: number; ymax: number }
    ): { nx: number; ny: number };

    /**
     * Convert normalized [0,1] pixel coordinates back to data space.
     * @param nx Normalized X in [0,1]
     * @param ny Normalized Y in [0,1]
     * @param limits Current axis limits
     * @returns Data position {x, y}
     */
    toData(
        nx: number,
        ny: number,
        limits: { xmin: number; xmax: number; ymin: number; ymax: number }
    ): { x: number; y: number };

    /**
     * Generate grid lines for this coordinate system.
     * Returns arrays of line segments in normalized pixel space.
     */
    generateGrid?(
        limits: { xmin: number; xmax: number; ymin: number; ymax: number },
        divisions: { x: number; y: number }
    ): GridLine[];
}

export interface GridLine {
    /** Start point in normalized [0,1] pixel space. */
    x1: number;
    y1: number;
    /** End point in normalized [0,1] pixel space. */
    x2: number;
    y2: number;
    /** Whether this is a major or minor grid line. */
    major: boolean;
    /** Label for this grid line (e.g., angle or radius value). */
    label?: string;
}

/**
 * Standard Cartesian transform (identity mapping).
 */
export class CartesianTransform implements CoordinateTransform {
    readonly type = 'cartesian';

    toPixel(
        x: number,
        y: number,
        limits: { xmin: number; xmax: number; ymin: number; ymax: number }
    ): { nx: number; ny: number } {
        const nx = (x - limits.xmin) / (limits.xmax - limits.xmin);
        const ny = (y - limits.ymin) / (limits.ymax - limits.ymin);
        return { nx, ny };
    }

    toData(
        nx: number,
        ny: number,
        limits: { xmin: number; xmax: number; ymin: number; ymax: number }
    ): { x: number; y: number } {
        return {
            x: limits.xmin + nx * (limits.xmax - limits.xmin),
            y: limits.ymin + ny * (limits.ymax - limits.ymin)
        };
    }
}

/**
 * Polar coordinate transform.
 *
 * Data space: x = angle (radians or degrees), y = radius
 * Pixel space: circular layout centered in the axis viewport.
 *
 * Limits interpretation:
 * - xmin/xmax: angle range (e.g., 0 to 2π)
 * - ymin/ymax: radius range (0 to max radius)
 */
export class PolarTransform implements CoordinateTransform {
    readonly type = 'polar';
    /** If true, angles are in degrees; otherwise radians. */
    public degrees: boolean;

    constructor(opts?: { degrees?: boolean }) {
        this.degrees = opts?.degrees ?? false;
    }

    private toRad(angle: number): number {
        return this.degrees ? angle * Math.PI / 180 : angle;
    }

    private fromRad(rad: number): number {
        return this.degrees ? rad * 180 / Math.PI : rad;
    }

    toPixel(
        x: number,
        y: number,
        limits: { xmin: number; xmax: number; ymin: number; ymax: number }
    ): { nx: number; ny: number } {
        const theta = this.toRad(x);
        const rNorm = Math.max(0, (y - limits.ymin) / Math.max(1e-12, limits.ymax - limits.ymin));

        // Map to centered unit circle (0.5, 0.5) with radius 0.5
        const nx = 0.5 + rNorm * 0.5 * Math.cos(theta);
        const ny = 0.5 + rNorm * 0.5 * Math.sin(theta);
        return { nx, ny };
    }

    toData(
        nx: number,
        ny: number,
        limits: { xmin: number; xmax: number; ymin: number; ymax: number }
    ): { x: number; y: number } {
        const dx = nx - 0.5;
        const dy = ny - 0.5;
        const rNorm = Math.sqrt(dx * dx + dy * dy) * 2; // back to 0..1
        const theta = Math.atan2(dy, dx);

        return {
            x: this.fromRad(theta < 0 ? theta + 2 * Math.PI : theta),
            y: limits.ymin + rNorm * (limits.ymax - limits.ymin)
        };
    }

    generateGrid(
        limits: { xmin: number; xmax: number; ymin: number; ymax: number },
        divisions: { x: number; y: number }
    ): GridLine[] {
        const lines: GridLine[] = [];
        const rDivisions = Math.max(1, divisions.y);
        const aDivisions = Math.max(4, divisions.x);

        // Radial rings
        for (let i = 1; i <= rDivisions; i++) {
            const rNorm = i / rDivisions;
            const radius = limits.ymin + rNorm * (limits.ymax - limits.ymin);
            const segments = 64;
            for (let s = 0; s < segments; s++) {
                const a1 = (s / segments) * 2 * Math.PI;
                const a2 = ((s + 1) / segments) * 2 * Math.PI;
                lines.push({
                    x1: 0.5 + rNorm * 0.5 * Math.cos(a1),
                    y1: 0.5 + rNorm * 0.5 * Math.sin(a1),
                    x2: 0.5 + rNorm * 0.5 * Math.cos(a2),
                    y2: 0.5 + rNorm * 0.5 * Math.sin(a2),
                    major: i === rDivisions,
                    label: i === rDivisions ? `r=${radius.toFixed(1)}` : undefined
                });
            }
        }

        // Angular spokes
        for (let i = 0; i < aDivisions; i++) {
            const angle = (i / aDivisions) * 2 * Math.PI;
            const angleDeg = this.fromRad(angle);
            lines.push({
                x1: 0.5,
                y1: 0.5,
                x2: 0.5 + 0.5 * Math.cos(angle),
                y2: 0.5 + 0.5 * Math.sin(angle),
                major: i % (aDivisions / 4) === 0,
                label: `${angleDeg.toFixed(0)}°`
            });
        }

        return lines;
    }
}

/**
 * Ternary coordinate transform.
 *
 * Data space: x = component A (0..1), y = component B (0..1), C = 1-A-B
 * Pixel space: equilateral triangle layout.
 */
export class TernaryTransform implements CoordinateTransform {
    readonly type = 'ternary';

    toPixel(
        x: number,
        y: number,
        _limits: { xmin: number; xmax: number; ymin: number; ymax: number }
    ): { nx: number; ny: number } {
        // A = x, B = y, C = 1 - x - y
        const a = Math.max(0, Math.min(1, x));
        const b = Math.max(0, Math.min(1, y));

        // Equilateral triangle with vertices:
        // A=1 at (0.5, 1), B=1 at (0, 0), C=1 at (1, 0)
        const adjustedNx = (1 - a - b) + 0.5 * a; // C contribution: right, A: center, B: left
        const ny = a * Math.sqrt(3) / 2;

        return {
            nx: Math.max(0, Math.min(1, adjustedNx)),
            ny: Math.max(0, Math.min(1, ny))
        };
    }

    toData(
        nx: number,
        ny: number,
        _limits: { xmin: number; xmax: number; ymin: number; ymax: number }
    ): { x: number; y: number } {
        // Inverse of the ternary mapping
        const a = ny / (Math.sqrt(3) / 2);
        const c = nx - 0.5 * a;
        const b = 1 - a - c;
        return { x: Math.max(0, Math.min(1, a)), y: Math.max(0, Math.min(1, b)) };
    }
}
