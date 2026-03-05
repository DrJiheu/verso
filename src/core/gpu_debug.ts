import { getDebugConfig } from './config';
import { resourceTracker } from './resource_tracker';
import { createLogger } from './log';

const log = createLogger('WebGPU');

function formatLabel(prefix: string, label?: string): string {
    const clean = label && label.length > 0 ? label : 'unlabeled';
    return `${prefix} ${clean}`;
}

function applyLabel<T extends { label?: string }>(desc: T, label?: string): T {
    const debug = getDebugConfig();
    if (!debug.labels) return desc;
    if (!label || desc.label) return desc;
    return { ...desc, label };
}

function withValidationScope<T>(device: GPUDevice, label: string, fn: () => T): T {
    const debug = getDebugConfig();
    if (!debug.validation) return fn();

    device.pushErrorScope('validation');
    const result = fn();
    device.popErrorScope()
        .then((err) => {
            if (!err) return;
            log.error(`${label} - ${err.message}`);
        })
        .catch((e) => {
            log.warn(`${label} - failed to read error scope`, e);
        });
    return result;
}

export function createDebugBuffer(device: GPUDevice, desc: GPUBufferDescriptor, label?: string): GPUBuffer {
    const finalDesc = applyLabel(desc, label);
    const scopeLabel = formatLabel('Buffer', label ?? finalDesc.label);
    return withValidationScope(device, scopeLabel, () => {
        const buffer = device.createBuffer(finalDesc);
        resourceTracker.trackBuffer(buffer, finalDesc, label ?? finalDesc.label);
        return buffer;
    });
}

export function createDebugBindGroupLayout(
    device: GPUDevice,
    desc: GPUBindGroupLayoutDescriptor,
    label?: string
): GPUBindGroupLayout {
    const finalDesc = applyLabel(desc, label);
    const scopeLabel = formatLabel('BindGroupLayout', label ?? finalDesc.label);
    return withValidationScope(device, scopeLabel, () => device.createBindGroupLayout(finalDesc));
}

export function createDebugBindGroup(
    device: GPUDevice,
    desc: GPUBindGroupDescriptor,
    label?: string
): GPUBindGroup {
    const finalDesc = applyLabel(desc, label);
    const scopeLabel = formatLabel('BindGroup', label ?? finalDesc.label);
    return withValidationScope(device, scopeLabel, () => {
        const bindGroup = device.createBindGroup(finalDesc);
        resourceTracker.trackBindGroup();
        return bindGroup;
    });
}

export function createDebugRenderPipeline(
    device: GPUDevice,
    desc: GPURenderPipelineDescriptor,
    label?: string
): GPURenderPipeline {
    const finalDesc = applyLabel(desc, label);
    const scopeLabel = formatLabel('RenderPipeline', label ?? finalDesc.label);
    return withValidationScope(device, scopeLabel, () => {
        const pipeline = device.createRenderPipeline(finalDesc);
        resourceTracker.trackPipeline();
        return pipeline;
    });
}

export function createDebugTexture(
    device: GPUDevice,
    desc: GPUTextureDescriptor,
    label?: string
): GPUTexture {
    const finalDesc = applyLabel(desc, label);
    const scopeLabel = formatLabel('Texture', label ?? finalDesc.label);
    return withValidationScope(device, scopeLabel, () => {
        const texture = device.createTexture(finalDesc);
        resourceTracker.trackTexture(texture, finalDesc, label ?? finalDesc.label);
        return texture;
    });
}

export function createDebugSampler(
    device: GPUDevice,
    desc: GPUSamplerDescriptor,
    label?: string
): GPUSampler {
    const finalDesc = applyLabel(desc, label);
    const scopeLabel = formatLabel('Sampler', label ?? finalDesc.label);
    return withValidationScope(device, scopeLabel, () => {
        const sampler = device.createSampler(finalDesc);
        resourceTracker.trackSampler();
        return sampler;
    });
}

export function createDebugShaderModule(
    device: GPUDevice,
    desc: GPUShaderModuleDescriptor,
    label?: string
): GPUShaderModule {
    const finalDesc = applyLabel(desc, label);
    const scopeLabel = formatLabel('ShaderModule', label ?? finalDesc.label);
    return withValidationScope(device, scopeLabel, () => {
        const module = device.createShaderModule(finalDesc);
        resourceTracker.trackShaderModule();
        return module;
    });
}
