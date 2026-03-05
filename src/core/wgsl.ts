import { createLogger } from './log';

const wgslLog = createLogger('WGSL');
const pipelineLog = createLogger('Pipeline');

export function logShaderCompilationInfo(module: GPUShaderModule, label: string): void {
    module.getCompilationInfo()
        .then((info) => {
            if (!info.messages || info.messages.length === 0) return;
            const errors = info.messages.filter((m) => m.type === 'error');
            const warns = info.messages.filter((m) => m.type === 'warning');
            if (errors.length === 0 && warns.length === 0) return;

            wgslLog.warn(`${label} - ${errors.length} error(s), ${warns.length} warning(s)`);
            for (const m of info.messages) {
                const loc = m.lineNum !== undefined
                    ? `:${m.lineNum}:${m.linePos ?? 0}`
                    : '';
                const text = `${m.type.toUpperCase()}${loc} ${m.message}`;
                if (m.type === 'error') wgslLog.error(text);
                else if (m.type === 'warning') wgslLog.warn(text);
                else wgslLog.info(text);
            }
        })
        .catch((err) => {
            wgslLog.warn(`${label} - failed to get compilation info`, err);
        });
}

export function logPipelineError(device: GPUDevice, label: string): void {
    device.popErrorScope().then((err) => {
        if (!err) return;
        pipelineLog.error(`${label} - ${err.message}`);
    }).catch((e) => {
        pipelineLog.warn(`${label} - failed to read error scope`, e);
    });
}
