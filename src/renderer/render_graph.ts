import type { RenderPlan } from './draw_packet';

export interface RenderSchedule {
    runMain: boolean;
    runOverlay: boolean;
    runPicking: boolean;
    runPost: boolean;
    needsDepth: boolean;
    needsIntermediate: boolean;
}

export function buildRenderSchedule(plan: RenderPlan, options: {
    enablePicking: boolean;
}): RenderSchedule {
    const hasMain = plan.main.length > 0;
    const hasOverlay = plan.overlay.length > 0;
    const hasPicking = options.enablePicking && !!plan.picking && plan.picking.length > 0;

    return {
        runMain: hasMain,
        runOverlay: hasOverlay,
        runPicking: hasPicking,
        runPost: hasMain || hasOverlay,
        needsDepth: hasMain,
        needsIntermediate: hasMain || hasOverlay
    };
}
