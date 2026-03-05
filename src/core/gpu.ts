import { createLogger } from './log';
import { DeviceRecoveryCoordinator } from './device_recovery';

export interface GPUContextState {
    device: GPUDevice;
    adapter: GPUAdapter;
    context: GPUCanvasContext;
    format: GPUTextureFormat;
    recovery: DeviceRecoveryCoordinator;
}

const log = createLogger('WebGPU');

export async function initWebGPU(canvas: HTMLCanvasElement): Promise<GPUContextState> {
    if (!navigator.gpu) {
        throw new Error("WebGPU not supported in this browser.");
    }

    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
        throw new Error("No WebGPU adapter found.");
    }

    const device = await adapter.requestDevice();

    device.addEventListener('uncapturederror', (event) => {
        const e = event as GPUUncapturedErrorEvent;
        log.error('Uncaptured Error:', e.error.message);
    });

    const context = canvas.getContext("webgpu");

    if (!context) {
        throw new Error("Could not get WebGPU context.");
    }

    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({
        device,
        format,
        alphaMode: 'premultiplied',
    });

    // Set up device recovery coordinator
    const recovery = new DeviceRecoveryCoordinator(canvas);
    recovery.setDevice(device, format);

    return { device, adapter, context, format, recovery };
}
