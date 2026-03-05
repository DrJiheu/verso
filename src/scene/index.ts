/**
 * Scene Module - Export all scene graph components
 */

// Scene graph
export {
    SceneNode,
    type Rect,
    type NodeType,
    createSceneRoot,
    createAxisNode,
    createPlotNode,
    createOverlayNode,
    intersectRects,
    pointInRect,
    rectsOverlap
} from './scene_node';

// Scene compiler
export {
    SceneCompiler,
    type PlotCompiler,
    type PlotCompilerRegistry,
    type PlotCompileContext,
    createSceneCompiler
} from './scene_compiler';

// Axis model
export {
    AxisModel,
    type AxisLimits,
    type AxisScaling,
    type AxisViewport,
    type AxisMargins,
    type SecondaryAxisConfig,
    type AxisModelOptions,
    type DeepPartial,
    defaultSecondaryAxisConfig,
    deepClone,
    transformValue
} from './axis_model';

// Legacy exports
export { Axis, type AxisOptions } from './axis';
export { Figure } from './figure';

// Layer manager
export {
    LayerManager,
    type Layer,
    type LayerItem,
    type LayerConfig,
    DEFAULT_LAYERS,
    createLayerManager
} from './layer_manager';
