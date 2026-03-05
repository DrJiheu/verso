import { ScatterPlot } from '../plots/scatter';
import { LinePlot } from '../plots/lines';

export type SelectablePlot = ScatterPlot | LinePlot;

export type Bounds2D = {
    xmin: number;
    xmax: number;
    ymin: number;
    ymax: number;
};

export interface PlotSpatialIndexStats {
    rebuilds: number;
    queries: number;
    candidateChunks: number;
    candidatePoints: number;
}

type ChunkBounds = Bounds2D & {
    start: number;
    end: number;
};

type PlotEntry = {
    plot: SelectablePlot;
    xRef: Float32Array;
    yRef: Float32Array;
    len: number;
    stamp: number;
    chunks: ChunkBounds[];
    grid: Map<string, number[]>;
    dataBounds: Bounds2D | null;
    cellSizeX: number;
    cellSizeY: number;
    cellCountX: number;
    cellCountY: number;
};

const MIN_CELL_SIZE = 1e-9;

function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
}

function computeStamp(x: Float32Array, y: Float32Array, len: number): number {
    if (len <= 0) return 0;
    const probes = Math.min(8, len);
    let hash = len | 0;
    for (let i = 0; i < probes; i++) {
        const idx = Math.floor((i * (len - 1)) / Math.max(1, probes - 1));
        const xv = Number.isFinite(x[idx]) ? x[idx] : 0;
        const yv = Number.isFinite(y[idx]) ? y[idx] : 0;
        const mix = (Math.fround(xv * 1000) | 0) ^ ((Math.fround(yv * 1000) | 0) << 1);
        hash = (hash * 31 + mix) | 0;
    }
    return hash;
}

function chooseChunkSize(len: number): number {
    if (len >= 1_500_000) return 1024;
    if (len >= 300_000) return 512;
    return 256;
}

function makeCellKey(ix: number, iy: number): string {
    return `${ix},${iy}`;
}

function isFiniteBounds(bounds: Bounds2D): boolean {
    return Number.isFinite(bounds.xmin)
        && Number.isFinite(bounds.xmax)
        && Number.isFinite(bounds.ymin)
        && Number.isFinite(bounds.ymax)
        && bounds.xmin <= bounds.xmax
        && bounds.ymin <= bounds.ymax;
}

export class PlotSpatialIndex {
    private entries = new Map<string, PlotEntry>();
    private stats: PlotSpatialIndexStats = {
        rebuilds: 0,
        queries: 0,
        candidateChunks: 0,
        candidatePoints: 0
    };

    public sync(plots: SelectablePlot[]): void {
        const liveIds = new Set<string>();
        for (const plot of plots) {
            liveIds.add(plot.id);
            this.ensureEntry(plot);
        }

        for (const id of this.entries.keys()) {
            if (!liveIds.has(id)) this.entries.delete(id);
        }
    }

    public getStats(): PlotSpatialIndexStats {
        return { ...this.stats };
    }

    public forEachPointInBounds(
        plot: SelectablePlot,
        bounds: Bounds2D,
        visit: (index: number, x: number, y: number) => void
    ): void {
        this.stats.queries++;
        if (!isFiniteBounds(bounds)) return;

        const entry = this.ensureEntry(plot);
        if (!entry || entry.len === 0 || !entry.dataBounds || entry.chunks.length === 0) return;

        const chunkIds = this.collectCandidateChunks(entry, bounds);
        this.stats.candidateChunks += chunkIds.length;

        for (const chunkId of chunkIds) {
            const chunk = entry.chunks[chunkId];
            if (!chunk) continue;
            this.stats.candidatePoints += (chunk.end - chunk.start);

            for (let i = chunk.start; i < chunk.end; i++) {
                const x = entry.xRef[i];
                const y = entry.yRef[i];
                if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
                if (x < bounds.xmin || x > bounds.xmax || y < bounds.ymin || y > bounds.ymax) continue;
                visit(i, x, y);
            }
        }
    }

    private ensureEntry(plot: SelectablePlot): PlotEntry | null {
        const xRef = plot.x.get();
        const yRef = plot.y.get();
        const len = Math.min(xRef.length, yRef.length);
        const stamp = computeStamp(xRef, yRef, len);
        const prev = this.entries.get(plot.id);

        if (
            prev
            && prev.plot === plot
            && prev.xRef === xRef
            && prev.yRef === yRef
            && prev.len === len
            && prev.stamp === stamp
        ) {
            return prev;
        }

        const rebuilt = this.buildEntry(plot, xRef, yRef, len, stamp);
        this.entries.set(plot.id, rebuilt);
        this.stats.rebuilds++;
        return rebuilt;
    }

    private buildEntry(
        plot: SelectablePlot,
        xRef: Float32Array,
        yRef: Float32Array,
        len: number,
        stamp: number
    ): PlotEntry {
        const chunks: ChunkBounds[] = [];
        const grid = new Map<string, number[]>();
        let dataBounds: Bounds2D | null = null;

        if (len > 0) {
            const chunkSize = chooseChunkSize(len);
            let globalMinX = Infinity;
            let globalMaxX = -Infinity;
            let globalMinY = Infinity;
            let globalMaxY = -Infinity;

            for (let start = 0; start < len; start += chunkSize) {
                const end = Math.min(len, start + chunkSize);
                let minX = Infinity;
                let maxX = -Infinity;
                let minY = Infinity;
                let maxY = -Infinity;

                for (let i = start; i < end; i++) {
                    const x = xRef[i];
                    const y = yRef[i];
                    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }

                if (!Number.isFinite(minX) || !Number.isFinite(maxX) || !Number.isFinite(minY) || !Number.isFinite(maxY)) {
                    continue;
                }

                chunks.push({ start, end, xmin: minX, xmax: maxX, ymin: minY, ymax: maxY });
                if (minX < globalMinX) globalMinX = minX;
                if (maxX > globalMaxX) globalMaxX = maxX;
                if (minY < globalMinY) globalMinY = minY;
                if (maxY > globalMaxY) globalMaxY = maxY;
            }

            if (chunks.length > 0) {
                dataBounds = {
                    xmin: globalMinX,
                    xmax: globalMaxX,
                    ymin: globalMinY,
                    ymax: globalMaxY
                };
            }
        }

        let cellCountX = 1;
        let cellCountY = 1;
        let cellSizeX = MIN_CELL_SIZE;
        let cellSizeY = MIN_CELL_SIZE;

        if (dataBounds && chunks.length > 0) {
            const approxCells = clamp(Math.ceil(Math.sqrt(chunks.length) * 1.5), 8, 160);
            cellCountX = approxCells;
            cellCountY = approxCells;
            cellSizeX = Math.max(MIN_CELL_SIZE, (dataBounds.xmax - dataBounds.xmin) / cellCountX);
            cellSizeY = Math.max(MIN_CELL_SIZE, (dataBounds.ymax - dataBounds.ymin) / cellCountY);

            for (let chunkId = 0; chunkId < chunks.length; chunkId++) {
                const chunk = chunks[chunkId];
                const ix0 = clamp(Math.floor((chunk.xmin - dataBounds.xmin) / cellSizeX), 0, cellCountX - 1);
                const ix1 = clamp(Math.floor((chunk.xmax - dataBounds.xmin) / cellSizeX), 0, cellCountX - 1);
                const iy0 = clamp(Math.floor((chunk.ymin - dataBounds.ymin) / cellSizeY), 0, cellCountY - 1);
                const iy1 = clamp(Math.floor((chunk.ymax - dataBounds.ymin) / cellSizeY), 0, cellCountY - 1);

                for (let iy = iy0; iy <= iy1; iy++) {
                    for (let ix = ix0; ix <= ix1; ix++) {
                        const key = makeCellKey(ix, iy);
                        const bucket = grid.get(key);
                        if (bucket) bucket.push(chunkId);
                        else grid.set(key, [chunkId]);
                    }
                }
            }
        }

        return {
            plot,
            xRef,
            yRef,
            len,
            stamp,
            chunks,
            grid,
            dataBounds,
            cellSizeX,
            cellSizeY,
            cellCountX,
            cellCountY
        };
    }

    private collectCandidateChunks(entry: PlotEntry, bounds: Bounds2D): number[] {
        if (entry.chunks.length === 0 || !entry.dataBounds) return [];
        if (entry.grid.size === 0) {
            const all = Array.from({ length: entry.chunks.length }, (_v, i) => i);
            return all;
        }

        const db = entry.dataBounds;
        const bx0 = Math.max(bounds.xmin, db.xmin);
        const bx1 = Math.min(bounds.xmax, db.xmax);
        const by0 = Math.max(bounds.ymin, db.ymin);
        const by1 = Math.min(bounds.ymax, db.ymax);
        if (bx0 > bx1 || by0 > by1) return [];

        const ix0 = clamp(Math.floor((bx0 - db.xmin) / entry.cellSizeX), 0, entry.cellCountX - 1);
        const ix1 = clamp(Math.floor((bx1 - db.xmin) / entry.cellSizeX), 0, entry.cellCountX - 1);
        const iy0 = clamp(Math.floor((by0 - db.ymin) / entry.cellSizeY), 0, entry.cellCountY - 1);
        const iy1 = clamp(Math.floor((by1 - db.ymin) / entry.cellSizeY), 0, entry.cellCountY - 1);

        const ids = new Set<number>();
        for (let iy = iy0; iy <= iy1; iy++) {
            for (let ix = ix0; ix <= ix1; ix++) {
                const bucket = entry.grid.get(makeCellKey(ix, iy));
                if (!bucket) continue;
                for (const id of bucket) ids.add(id);
            }
        }

        return Array.from(ids).sort((a, b) => a - b);
    }
}
