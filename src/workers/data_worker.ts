/**
 * Data Worker
 *
 * Web Worker thread that handles heavy data processing off the main thread:
 * - CSV parsing
 * - KDE (kernel density estimation) computation
 * - Stack/accumulation computation
 *
 * Communication uses postMessage-based RPC with transferable ArrayBuffer results.
 */

export type WorkerRequestType = 'parseCsv' | 'computeDensity1D' | 'computeDensity2D' | 'computeStack';

export interface WorkerRequest {
    id: number;
    type: WorkerRequestType;
    payload: unknown;
}

export interface WorkerResponse {
    id: number;
    type: WorkerRequestType;
    result?: unknown;
    error?: string;
    /** ArrayBuffers to transfer (zero-copy). */
    transferables?: ArrayBuffer[];
}

// ---- Handlers ----

function handleParseCsv(payload: {
    text: string;
    delimiter?: string;
    hasHeader?: boolean;
}): { columns: string[]; data: Record<string, Float64Array> } {
    const delimiter = payload.delimiter ?? ',';
    const lines = payload.text.split(/\r?\n/).filter(l => l.trim().length > 0);
    if (lines.length === 0) return { columns: [], data: {} };

    const hasHeader = payload.hasHeader !== false;
    const headerLine = hasHeader ? lines[0] : null;
    const dataStartIdx = hasHeader ? 1 : 0;

    const columns = headerLine
        ? headerLine.split(delimiter).map(s => s.trim().replace(/^["']|["']$/g, ''))
        : Array.from({ length: lines[0].split(delimiter).length }, (_, i) => `col${i}`);

    const numRows = lines.length - dataStartIdx;
    const data: Record<string, Float64Array> = {};
    for (const col of columns) {
        data[col] = new Float64Array(numRows);
    }

    for (let r = 0; r < numRows; r++) {
        const cells = lines[r + dataStartIdx].split(delimiter);
        for (let c = 0; c < columns.length; c++) {
            const val = cells[c]?.trim();
            data[columns[c]][r] = val === undefined || val === '' ? NaN : Number(val);
        }
    }

    return { columns, data };
}

function handleComputeStack(payload: {
    series: Float64Array[];
}): { stacked: Float64Array[] } {
    const { series } = payload;
    if (series.length === 0) return { stacked: [] };

    const len = series[0].length;
    const stacked: Float64Array[] = [new Float64Array(series[0])];

    for (let s = 1; s < series.length; s++) {
        const prev = stacked[s - 1];
        const curr = new Float64Array(len);
        for (let i = 0; i < len; i++) {
            curr[i] = prev[i] + (series[s][i] || 0);
        }
        stacked.push(curr);
    }

    return { stacked };
}

// ---- Worker entry point ----

const handlers: Record<WorkerRequestType, (payload: any) => any> = {
    parseCsv: handleParseCsv,
    computeDensity1D: (p) => p, // placeholder — delegates to density.ts logic
    computeDensity2D: (p) => p, // placeholder — delegates to density.ts logic
    computeStack: handleComputeStack,
};

/**
 * Initialize the worker message handler.
 * Call this from the worker's top-level scope.
 */
export function initDataWorker(ctx: any = self): void {
    ctx.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
        const req = event.data;
        try {
            const handler = handlers[req.type];
            if (!handler) {
                throw new Error(`Unknown worker request type: ${req.type}`);
            }
            const result = handler(req.payload);

            // Collect transferable ArrayBuffers
            const transferables: ArrayBuffer[] = [];
            if (result && typeof result === 'object') {
                for (const value of Object.values(result)) {
                    if (value instanceof Float64Array || value instanceof Float32Array) {
                        transferables.push(value.buffer as ArrayBuffer);
                    } else if (Array.isArray(value)) {
                        for (const item of value) {
                            if (item instanceof Float64Array || item instanceof Float32Array) {
                                transferables.push(item.buffer as ArrayBuffer);
                            }
                        }
                    }
                }
            }

            const response: WorkerResponse = {
                id: req.id,
                type: req.type,
                result,
                transferables
            };
            (ctx as any).postMessage(response, transferables);
        } catch (err: any) {
            const response: WorkerResponse = {
                id: req.id,
                type: req.type,
                error: err?.message ?? String(err)
            };
            (ctx as any).postMessage(response);
        }
    });
}
