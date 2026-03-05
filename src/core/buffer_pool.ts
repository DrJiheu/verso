


import { createDebugBuffer } from './gpu_debug';

/**
 * A wrapper around GPUBuffer that handles smart resizing to reduce allocation churn.
 */
export class GrowableBuffer {
    private static pendingByDevice = new WeakMap<GPUDevice, { buffers: GPUBuffer[]; flushing: boolean }>();

    private buffer: GPUBuffer | null = null;
    private capacity: number = 0; // Bytes
    private size: number = 0; // Bytes currently populated with valid data
    private usage: GPUBufferUsageFlags;
    private label: string;
    private lastDevice: GPUDevice | null = null;

    constructor(usage: GPUBufferUsageFlags, label: string = 'GrowableBuffer') {
        this.usage = usage;
        this.label = label;
    }

    /**
     * Ensures the buffer has at least the specified capacity.
     * If the current capacity is sufficient, does nothing.
     * If not, creates a new buffer with 1.5x the required size (or a minimum).
     */
    public ensureCapacity(device: GPUDevice, requiredBytes: number): void {
        this.lastDevice = device;
        if (this.buffer && this.capacity >= requiredBytes) {
            return;
        }

        // Destroy old buffer if it exists
        if (this.buffer) {
            // Defer destruction until GPU is done with submitted work.
            GrowableBuffer.retire(device, this.buffer);
        }

        // Double capacity on each growth to guarantee O(log n) reallocations.
        // Also enforce a minimum size (e.g., 64 bytes)
        const newCapacity = Math.max(requiredBytes, this.capacity * 2, 64);

        // Align to 4 bytes just in case (though usually requiredBytes is aligned)
        const alignedCapacity = (newCapacity + 3) & ~3;

        this.buffer = createDebugBuffer(device, {
            label: this.label,
            size: alignedCapacity,
            usage: this.usage | GPUBufferUsage.COPY_DST, // Always allow updates
            mappedAtCreation: false, // We'll use writeBuffer mostly
        }, this.label);

        this.capacity = alignedCapacity;
        // console.debug(`[${this.label}] Resized to ${this.capacity} bytes (Req: ${requiredBytes})`);
    }

    /**
     * Writes data to the buffer, resizing if necessary.
     */
    public write(device: GPUDevice, data: ArrayBufferView | ArrayBuffer, offset: number = 0): void {
        this.lastDevice = device;
        const bytes = data.byteLength;
        const required = offset + bytes;

        this.ensureCapacity(device, required);
        if (offset === 0) {
            this.size = required;
        } else {
            this.size = Math.max(this.size, required);
        }

        if (!this.buffer) return; // Should not happen after ensureCapacity

        device.queue.writeBuffer(this.buffer, offset, data as any);
    }

    public getBuffer(): GPUBuffer | null {
        return this.buffer;
    }

    public getSize(): number {
        return this.size;
    }

    public getCapacity(): number {
        return this.capacity;
    }

    public destroy(): void {
        if (this.buffer) {
            if (this.lastDevice) {
                GrowableBuffer.retire(this.lastDevice, this.buffer);
            } else {
                this.buffer.destroy();
            }
            this.buffer = null;
        }
        this.capacity = 0;
        this.size = 0;
    }

    private static retire(device: GPUDevice, buffer: GPUBuffer): void {
        let state = this.pendingByDevice.get(device);
        if (!state) {
            state = { buffers: [], flushing: false };
            this.pendingByDevice.set(device, state);
        }
        state.buffers.push(buffer);
    }

    static flush(device: GPUDevice): void {
        const state = this.pendingByDevice.get(device);
        if (!state || state.buffers.length === 0 || state.flushing) return;

        const buffers = state.buffers.slice();
        state.buffers.length = 0;
        state.flushing = true;

        device.queue.onSubmittedWorkDone()
            .then(() => {
                for (const buf of buffers) {
                    try {
                        buf.destroy();
                    } catch {
                        // Ignore
                    }
                }
            })
            .finally(() => {
                state.flushing = false;
                if (state.buffers.length > 0) {
                    GrowableBuffer.flush(device);
                }
            });
    }
}
