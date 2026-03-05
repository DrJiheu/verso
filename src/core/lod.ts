/**
 * Level of Detail (LOD) Processor
 * Optimizes line chart rendering by reducing the number of points drawn while preserving visual fidelity.
 */

export interface LODStrategy {
    process(x: Float32Array, y: Float32Array, width: number, resolution: number): { x: Float32Array; y: Float32Array };
}

/**
 * Stride LOD Strategy
 * Simple decimation by uniform stride to cap points.
 */
export class StrideLOD implements LODStrategy {
    process(x: Float32Array, y: Float32Array, width: number, resolution: number = 1): { x: Float32Array; y: Float32Array } {
        const len = Math.min(x.length, y.length);
        if (len === 0) return { x, y };

        const target = Math.max(2, Math.floor(width / Math.max(0.1, resolution)));
        if (target >= len) return { x, y };

        const stride = Math.max(1, Math.floor(len / target));
        const outLen = Math.ceil(len / stride);
        const outX = new Float32Array(outLen);
        const outY = new Float32Array(outLen);
        let ptr = 0;
        for (let i = 0; i < len; i += stride) {
            outX[ptr] = x[i];
            outY[ptr] = y[i];
            ptr++;
        }
        return { x: outX.slice(0, ptr), y: outY.slice(0, ptr) };
    }
}

export function downsampleStride(values: Float32Array, stride: number): Float32Array {
    if (stride <= 1) return values;
    const outLen = Math.ceil(values.length / stride);
    const out = new Float32Array(outLen);
    let ptr = 0;
    for (let i = 0; i < values.length; i += stride) {
        out[ptr++] = values[i];
    }
    return out;
}

export function downsampleStrideVec4(values: Float32Array, stride: number): Float32Array {
    if (stride <= 1) return values;
    const count = Math.floor(values.length / 4);
    const outCount = Math.ceil(count / stride);
    const out = new Float32Array(outCount * 4);
    let ptr = 0;
    for (let i = 0; i < count; i += stride) {
        const base = i * 4;
        out[ptr++] = values[base];
        out[ptr++] = values[base + 1];
        out[ptr++] = values[base + 2];
        out[ptr++] = values[base + 3];
    }
    return out;
}

/**
 * Min-Max LOD Strategy
 * Divides the dataset into buckets (bins) based on screen width and resolution.
 * For each bucket, it finds the minimum and maximum Y values and their corresponding X values.
 * It emits these two points in their original temporal/spatial order.
 * This ensures that the visual "envelope" of the high-frequency data is preserved.
 */
export class MinMaxLOD implements LODStrategy {
    process(x: Float32Array, y: Float32Array, width: number, resolution: number = 1): { x: Float32Array; y: Float32Array } {
        const len = x.length;
        if (len === 0) return { x, y };

        // Calculate target number of points
        // We want 'resolution' pixels per point roughly.
        // Actually, we want 'resolution' pixels per BUCKET.
        // Each bucket yields 2 points (min and max).
        // So buckets = width / resolution.
        // Total points = 2 * buckets.

        const buckets = Math.max(1, Math.ceil(width / Math.max(0.1, resolution)));
        const pointsPerBucket = len / buckets;

        // If downsampling would result in more or similar points, return original
        if (pointsPerBucket <= 2) {
            return { x, y };
        }

        const capacity = buckets * 4; // Buffer safety
        const outX = new Float32Array(capacity);
        const outY = new Float32Array(capacity);
        let ptr = 0;

        // First point always included
        outX[ptr] = x[0];
        outY[ptr] = y[0];
        ptr++;

        for (let i = 0; i < buckets; i++) {
            let start = Math.floor(i * pointsPerBucket);
            let end = Math.floor((i + 1) * pointsPerBucket);
            end = Math.min(end, len);

            if (start >= end) continue;

            let minVal = y[start];
            let maxVal = y[start];
            let minIdx = start;
            let maxIdx = start;

            for (let j = start + 1; j < end; j++) {
                const val = y[j];
                if (val < minVal) {
                    minVal = val;
                    minIdx = j;
                }
                if (val > maxVal) {
                    maxVal = val;
                    maxIdx = j;
                }
            }

            // Add min and max in order of appearance
            if (minIdx === maxIdx) {
                // Single point (flat line in this bucket)
                outX[ptr] = x[minIdx];
                outY[ptr] = minVal;
                ptr++;
            } else if (minIdx < maxIdx) {
                outX[ptr] = x[minIdx];
                outY[ptr] = minVal;
                ptr++;
                outX[ptr] = x[maxIdx];
                outY[ptr] = maxVal;
                ptr++;
            } else {
                outX[ptr] = x[maxIdx];
                outY[ptr] = maxVal;
                ptr++;
                outX[ptr] = x[minIdx];
                outY[ptr] = minVal;
                ptr++;
            }
        }

        // Last point always included
        if (ptr === 0 || outX[ptr - 1] !== x[len - 1]) { // Avoid duplicate if last bucket ended on last point
            outX[ptr] = x[len - 1];
            outY[ptr] = y[len - 1];
            ptr++;
        }

        return {
            x: outX.slice(0, ptr),
            y: outY.slice(0, ptr)
        };
    }
}
