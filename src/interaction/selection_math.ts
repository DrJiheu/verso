/**
 * Selection Geometry Utilities
 *
 * Pure functions for point-in-polygon testing, selection index computation,
 * and geometric helpers used by the selection system.
 * Extracted from Interaction for testability and reuse.
 */

/**
 * Test if a point lies on a line segment (within epsilon tolerance).
 */
export function pointOnSegment(
    x: number,
    y: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number
): boolean {
    const eps = 1e-9;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const cross = (x - x1) * dy - (y - y1) * dx;
    if (Math.abs(cross) > eps) return false;

    const dot = (x - x1) * dx + (y - y1) * dy;
    if (dot < -eps) return false;

    const len2 = dx * dx + dy * dy;
    return dot <= len2 + eps;
}

/**
 * Test if a point is inside a polygon (ray-casting algorithm).
 * Also returns true if the point is on an edge.
 */
export function pointInPolygon(
    x: number,
    y: number,
    polygon: { x: number; y: number }[]
): boolean {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const xi = polygon[i].x;
        const yi = polygon[i].y;
        const xj = polygon[j].x;
        const yj = polygon[j].y;

        if (pointOnSegment(x, y, xi, yi, xj, yj)) {
            return true;
        }

        const intersect = ((yi > y) !== (yj > y)) &&
            (x <= ((xj - xi) * (y - yi)) / (yj - yi) + xi);
        if (intersect) inside = !inside;
    }
    return inside;
}

/**
 * Sort and deduplicate an array of integer indices in-place.
 */
export function normalizeSelectionIndices(indices: number[]): number[] {
    if (indices.length <= 1) return indices;
    indices.sort((a, b) => a - b);
    let write = 1;
    for (let read = 1; read < indices.length; read++) {
        if (indices[read] !== indices[write - 1]) {
            indices[write++] = indices[read];
        }
    }
    indices.length = write;
    return indices;
}

/**
 * Constrain a drag delta to one axis based on shift key (lock axis).
 */
export function lockDelta(
    dx: number,
    dy: number,
    shiftKey: boolean
): { dx: number; dy: number } {
    if (!shiftKey) return { dx, dy };
    return Math.abs(dx) > Math.abs(dy) ? { dx, dy: 0 } : { dx: 0, dy };
}

/**
 * Enforce a fixed length on a line from `fixed` to `target`.
 * Returns the adjusted target point.
 */
export function enforceFixedLength(
    fixed: { x: number; y: number },
    target: { x: number; y: number },
    length: number
): { x: number; y: number } {
    const dx = target.x - fixed.x;
    const dy = target.y - fixed.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-9) return { x: fixed.x + length, y: fixed.y };
    const scale = length / dist;
    return {
        x: fixed.x + dx * scale,
        y: fixed.y + dy * scale
    };
}
