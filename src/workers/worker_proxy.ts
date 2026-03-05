/**
 * Worker Proxy
 *
 * Main-thread proxy that wraps a Web Worker as a Promise-based API.
 * Each call gets a unique request ID, and the proxy resolves/rejects
 * the corresponding Promise when the worker responds.
 */

import type { WorkerRequest, WorkerRequestType, WorkerResponse } from './data_worker';

export interface WorkerProxyOptions {
    /** URL or module specifier to the worker script. */
    workerUrl?: string | URL;
    /** Existing Worker instance (alternative to workerUrl). */
    worker?: Worker;
    /** Timeout in ms for each request (default: 30_000). */
    timeout?: number;
}

/**
 * Promise-based proxy for the data worker.
 */
export class WorkerProxy {
    private worker: Worker;
    private nextId = 1;
    private pending = new Map<number, {
        resolve: (result: any) => void;
        reject: (error: Error) => void;
        timer?: ReturnType<typeof setTimeout>;
    }>();
    private timeout: number;
    private disposed = false;

    constructor(opts: WorkerProxyOptions) {
        if (opts.worker) {
            this.worker = opts.worker;
        } else if (opts.workerUrl) {
            this.worker = new Worker(opts.workerUrl, { type: 'module' });
        } else {
            throw new Error('WorkerProxy requires either workerUrl or worker');
        }
        this.timeout = opts.timeout ?? 30_000;

        this.worker.addEventListener('message', (event: MessageEvent<WorkerResponse>) => {
            const resp = event.data;
            const entry = this.pending.get(resp.id);
            if (!entry) return;

            this.pending.delete(resp.id);
            if (entry.timer) clearTimeout(entry.timer);

            if (resp.error) {
                entry.reject(new Error(resp.error));
            } else {
                entry.resolve(resp.result);
            }
        });

        this.worker.addEventListener('error', (event: ErrorEvent) => {
            // Reject all pending requests
            for (const [_id, entry] of this.pending) {
                if (entry.timer) clearTimeout(entry.timer);
                entry.reject(new Error(event.message || 'Worker error'));
            }
            this.pending.clear();
        });
    }

    /**
     * Send a request to the worker and return a Promise for the result.
     */
    request<T = unknown>(type: WorkerRequestType, payload: unknown, transferables?: Transferable[]): Promise<T> {
        if (this.disposed) {
            return Promise.reject(new Error('WorkerProxy is disposed'));
        }

        const id = this.nextId++;
        const msg: WorkerRequest = { id, type, payload };

        return new Promise<T>((resolve, reject) => {
            const timer = this.timeout > 0
                ? setTimeout(() => {
                    this.pending.delete(id);
                    reject(new Error(`Worker request ${type} timed out after ${this.timeout}ms`));
                }, this.timeout)
                : undefined;

            this.pending.set(id, { resolve, reject, timer });
            this.worker.postMessage(msg, transferables ?? []);
        });
    }

    /**
     * Parse CSV text in the worker.
     */
    parseCsv(text: string, opts?: { delimiter?: string; hasHeader?: boolean }) {
        return this.request<{ columns: string[]; data: Record<string, Float64Array> }>(
            'parseCsv',
            { text, ...opts }
        );
    }

    /**
     * Compute stacked series in the worker.
     */
    computeStack(series: Float64Array[]) {
        const transferables = series.map(s => s.buffer);
        return this.request<{ stacked: Float64Array[] }>(
            'computeStack',
            { series },
            transferables
        );
    }

    /**
     * Number of pending requests.
     */
    get pendingCount(): number {
        return this.pending.size;
    }

    /**
     * Terminate the worker and reject all pending requests.
     */
    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        for (const [, entry] of this.pending) {
            if (entry.timer) clearTimeout(entry.timer);
            entry.reject(new Error('WorkerProxy disposed'));
        }
        this.pending.clear();
        this.worker.terminate();
    }
}
