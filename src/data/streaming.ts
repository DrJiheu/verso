import type { CsvTable } from './loaders';

export interface SeriesColumns {
    x: Float32Array;
    y: Float32Array;
}

export function seriesFromCsv(table: CsvTable, xColumn: string, yColumn: string): SeriesColumns {
    const x = table.columns[xColumn];
    const y = table.columns[yColumn];
    if (!x || !y) {
        throw new Error(`CSV table is missing required columns "${xColumn}" and/or "${yColumn}"`);
    }
    return { x, y };
}

export class StreamingSeries {
    private readonly capacity: number;
    private xBuffer: Float32Array;
    private yBuffer: Float32Array;
    private size = 0;
    private head = 0;

    constructor(capacity: number) {
        if (!Number.isInteger(capacity) || capacity <= 0) {
            throw new Error(`capacity must be a positive integer, got ${capacity}`);
        }
        this.capacity = capacity;
        this.xBuffer = new Float32Array(capacity);
        this.yBuffer = new Float32Array(capacity);
    }

    get length(): number {
        return this.size;
    }

    get maxLength(): number {
        return this.capacity;
    }

    clear(): void {
        this.size = 0;
        this.head = 0;
    }

    append(x: number, y: number): void {
        this.xBuffer[this.head] = x;
        this.yBuffer[this.head] = y;
        this.head = (this.head + 1) % this.capacity;
        if (this.size < this.capacity) {
            this.size += 1;
        }
    }

    appendBatch(xValues: ArrayLike<number>, yValues: ArrayLike<number>): void {
        const n = Math.min(xValues.length, yValues.length);
        for (let i = 0; i < n; i++) {
            this.append(xValues[i], yValues[i]);
        }
    }

    toArrays(): SeriesColumns {
        const outX = new Float32Array(this.size);
        const outY = new Float32Array(this.size);

        if (this.size === 0) {
            return { x: outX, y: outY };
        }

        const start = this.size === this.capacity ? this.head : 0;
        for (let i = 0; i < this.size; i++) {
            const src = (start + i) % this.capacity;
            outX[i] = this.xBuffer[src];
            outY[i] = this.yBuffer[src];
        }
        return { x: outX, y: outY };
    }

    syncToObservables(
        x: { set(value: Float32Array): void },
        y: { set(value: Float32Array): void }
    ): void {
        const arrays = this.toArrays();
        x.set(arrays.x);
        y.set(arrays.y);
    }
}
