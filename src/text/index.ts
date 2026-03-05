/**
 * Text module - Canvas2D-based text rendering for WebGPU
 */

// Text Atlas exports
export { TextAtlas } from './text_atlas';
export type { TextEntry, TextStyle, GlyphInfo, TextMeasurement } from './text_atlas';
export { TEXT_WGSL } from './text_atlas';

// Text Compiler exports
export { TextCompiler } from './text_compiler';
export type { TextModel } from './text_compiler';
export { MsdfTextCompiler } from './msdf_text_compiler';

// MSDF types
export type { TextEntry as MsdfTextEntry, TextStyle as MsdfTextStyle, GlyphAtlas } from './types';

// GPU Labels exports
export { GPUAxisLabels } from './gpu-labels';
export type { GPUAxisLabelsOptions } from './gpu-labels';
