export type RenderArchitecturePath =
    | 'draw-packet-compilable'
    | 'plot-model-compiler-legacy';

/**
 * Canonical rendering path for runtime features and new development.
 */
export const CANONICAL_RENDER_ARCHITECTURE: RenderArchitecturePath = 'draw-packet-compilable';

/**
 * Legacy model+compiler scene path is retained only for compatibility shims.
 * It is not allowed for new feature work.
 */
export const LEGACY_MODEL_COMPILER_ENABLED = false;
