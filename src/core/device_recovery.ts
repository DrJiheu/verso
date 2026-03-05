/**
 * Device Recovery Module
 *
 * Provides automatic WebGPU device-lost recovery. When the GPU device is lost
 * (due to driver crash, GPU hang, tab backgrounding, etc.), this module
 * re-requests the adapter and device, reconfigures the canvas, and notifies
 * all registered Restorable objects to re-create their GPU resources.
 */

import { createLogger } from './log';
import { clearShaderCache } from './shader_cache';

const log = createLogger('DeviceRecovery');

/**
 * Interface for objects that can re-create their GPU resources after device loss.
 * Implementors should release stale references in `onDeviceLost()` and
 * re-create resources in `onDeviceRestored()`.
 */
export interface Restorable {
    /** Called immediately when device loss is detected. Release stale GPU references. */
    onDeviceLost(): void;
    /** Called after a new device has been acquired. Re-create GPU resources. */
    onDeviceRestored(device: GPUDevice): void;
}

export type DeviceRecoveryEvent = 'devicelost' | 'devicerestored';
export type DeviceRecoveryListener = (device?: GPUDevice) => void;

/**
 * Coordinates WebGPU device-lost recovery across all registered resource holders.
 *
 * Usage:
 * ```ts
 * const recovery = new DeviceRecoveryCoordinator(canvas);
 * recovery.register(myRenderer);
 * recovery.register(myTextRenderer);
 * ```
 */
export class DeviceRecoveryCoordinator {
    private canvas: HTMLCanvasElement;
    private restorables: Set<Restorable> = new Set();
    private listeners: Map<DeviceRecoveryEvent, Set<DeviceRecoveryListener>> = new Map();
    private recovering = false;
    private device: GPUDevice | null = null;
    private format: GPUTextureFormat | null = null;

    constructor(canvas: HTMLCanvasElement) {
        this.canvas = canvas;
    }

    /** Set the current device (called during initial setup). */
    setDevice(device: GPUDevice, format: GPUTextureFormat): void {
        this.device = device;
        this.format = format;
        this.watchDeviceLoss(device);
    }

    /** Register a Restorable to be notified on device loss/recovery. */
    register(restorable: Restorable): void {
        this.restorables.add(restorable);
    }

    /** Unregister a Restorable. */
    unregister(restorable: Restorable): void {
        this.restorables.delete(restorable);
    }

    /** Listen for recovery events. */
    on(event: DeviceRecoveryEvent, listener: DeviceRecoveryListener): () => void {
        if (!this.listeners.has(event)) {
            this.listeners.set(event, new Set());
        }
        this.listeners.get(event)!.add(listener);
        return () => this.listeners.get(event)?.delete(listener);
    }

    /** Get the current device (may be null during recovery). */
    getDevice(): GPUDevice | null {
        return this.device;
    }

    /** Get the current preferred format. */
    getFormat(): GPUTextureFormat | null {
        return this.format;
    }

    /** Whether a recovery is currently in progress. */
    isRecovering(): boolean {
        return this.recovering;
    }

    private watchDeviceLoss(device: GPUDevice): void {
        device.lost.then((info) => {
            log.error(`Device Lost: ${info.message} (Reason: ${info.reason})`);

            if (info.reason === 'destroyed') {
                // Intentional destruction (e.g., dispose). Don't recover.
                return;
            }

            this.handleDeviceLost();
        });
    }

    private async handleDeviceLost(): Promise<void> {
        if (this.recovering) return;
        this.recovering = true;
        this.device = null;

        log.info('Starting device recovery...');

        // Step 1: Notify all restorables that device is lost
        for (const r of this.restorables) {
            try {
                r.onDeviceLost();
            } catch (e) {
                log.error('Error in onDeviceLost:', e);
            }
        }
        this.emit('devicelost');

        // Step 2: Attempt to re-acquire adapter + device
        try {
            if (!navigator.gpu) {
                throw new Error('WebGPU not available for recovery');
            }

            const adapter = await navigator.gpu.requestAdapter();
            if (!adapter) {
                throw new Error('No adapter available for recovery');
            }

            const newDevice = await adapter.requestDevice();

            newDevice.addEventListener('uncapturederror', (event) => {
                const e = event as GPUUncapturedErrorEvent;
                log.error('Uncaptured Error (recovered device):', e.error.message);
            });

            // Step 3: Reconfigure canvas
            const context = this.canvas.getContext('webgpu');
            if (!context) {
                throw new Error('Could not get WebGPU context for recovery');
            }

            const format = navigator.gpu.getPreferredCanvasFormat();
            context.configure({
                device: newDevice,
                format,
                alphaMode: 'premultiplied',
            });

            // Step 4: Clear stale caches
            if (this.device) {
                clearShaderCache(this.device);
            }

            this.device = newDevice;
            this.format = format;

            // Step 5: Watch for future loss on new device
            this.watchDeviceLoss(newDevice);

            // Step 6: Notify all restorables to re-create resources
            for (const r of this.restorables) {
                try {
                    r.onDeviceRestored(newDevice);
                } catch (e) {
                    log.error('Error in onDeviceRestored:', e);
                }
            }

            this.recovering = false;
            this.emit('devicerestored', newDevice);
            log.info('Device recovery complete.');
        } catch (e) {
            this.recovering = false;
            log.error('Device recovery failed:', e);
            // Emit lost event again so UI can show permanent error
            this.emit('devicelost');
        }
    }

    private emit(event: DeviceRecoveryEvent, device?: GPUDevice): void {
        const listeners = this.listeners.get(event);
        if (!listeners) return;
        for (const listener of listeners) {
            try {
                listener(device);
            } catch (e) {
                log.error(`Error in ${event} listener:`, e);
            }
        }
    }

    dispose(): void {
        this.restorables.clear();
        this.listeners.clear();
        this.device = null;
        this.format = null;
    }
}
