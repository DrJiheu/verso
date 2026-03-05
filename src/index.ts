// UI
export { Toolbar } from './ui/toolbar';
export { Interaction } from './ui/interaction';
export { AxisLabels } from './ui/axis-labels';
export { AnnotationManager } from './ui/annotations';
export { Camera3DController } from './interaction/camera3d_controller';
export {
    ANNOTATION_SCHEMA_VERSION,
    migrateAnnotationSnapshot,
    exportAnnotationSnapshot,
    importAnnotationSnapshot,
    type AnnotationSnapshotV2,
    type AnnotationImportOptions,
    type AnnotationImportResult
} from './ui/annotation_serialization';
export {
    getAaMode,
    setAaMode,
    setMsaaCount,
    getRequestedMsaaCount,
    getPerformanceConfig,
    setPerformanceConfig,
    getDebugConfig,
    setDebugConfig,
    getRenderConfig,
    setRenderConfig,
    resolveDevicePixelRatio,
    snapDevicePixel,
    type PerformanceConfig,
    type DebugConfig,
    type RenderConfig
} from './core/config';
export { resourceTracker, formatBytes, type ResourceEntry, type ResourceSummary } from './core/resource_tracker';
export {
    setGlobalTheme,
    getGlobalTheme,
    onGlobalThemeChange,
    resolveTypography,
    listThemePresets,
    getThemePreset,
    setGlobalThemePreset
} from './core/theme';
export {
    CANONICAL_RENDER_ARCHITECTURE,
    LEGACY_MODEL_COMPILER_ENABLED,
    type RenderArchitecturePath
} from './core/architecture';
export { DeviceRecoveryCoordinator, type Restorable, type DeviceRecoveryEvent, type DeviceRecoveryListener } from './core/device_recovery';
export { getOrCreateShaderModule, clearShaderCache } from './core/shader_cache';

// Compute pipeline
export {
    dispatchCompute,
    dispatchAndReadback,
    readbackBuffer,
    createStorageBuffer,
    createOutputBuffer,
    createUniformBuffer,
    type ComputeDispatchOpts,
    type StorageBufferDesc,
    type UniformBufferDesc
} from './compute/compute_pipeline';
export { REDUCE_WGSL, finalizeReduction } from './compute/reduce';
export { DENSITY_SCATTER_WGSL, DENSITY_BLUR_H_WGSL, DENSITY_BLUR_V_WGSL } from './compute/density_kernel';
export { HEXBIN_COUNT_WGSL } from './compute/hexbin_kernel';

// Render graph
export { FrameGraph, type FramePass, type FramePassContext, type FrameResource } from './renderer/frame_graph';
export { TransientPool, type TransientTextureDesc } from './renderer/transient_pool';

// Animation transitions
export {
    Transition, TransitionManager, TransitionState,
    resolveEasing, lerpNumber, lerpFloat32Array, lerpColor,
    type TransitionOpts, type EasingName, type EasingFn, type Interpolator
} from './core/transitions';

// Coordinate transforms
export {
    CartesianTransform, PolarTransform, TernaryTransform,
    type CoordinateTransform, type GridLine
} from './scene/coordinate_transform';

// Plugin system
export {
    PluginRegistry,
    type ChartPlugin, type PluginContext, type PlotFactory, type RenderHook
} from './core/plugin';

// Accessibility
export {
    generateAxisLabel, generateChartSummary,
    KeyboardNavigator, createAccessibleOverlay,
    type KeyboardNavState
} from './ui/accessibility';

// WebWorker offloading
export { WorkerProxy, type WorkerProxyOptions } from './workers/worker_proxy';
export { type WorkerRequest, type WorkerResponse, type WorkerRequestType } from './workers/data_worker';
export { type AxisTheme, type TypographyTheme, type ThemePresetName } from './core/theme';
// Data loaders
export { loadCsv, parseCsv, type CsvParseOptions, type CsvTable } from './data/loaders';
export { StreamingSeries, seriesFromCsv } from './data/streaming';
export type { SeriesColumns } from './data/streaming';
export {
    windowedAggregateSeries,
    resampleSeriesStride,
    type WindowedAggregateOptions,
    type WindowedAggregateResult,
    type WindowAggregateMode,
    type WindowAlign,
    type StrideResampleOptions
} from './data/resampling';
export {
    mapTableColumns,
    validateTableSchema,
    tableToSeries,
    type TableInput,
    type TableSchema,
    type TableSchemaColumn,
    type TableColumnType,
    type TableMapOptions,
    type MappedTableResult,
    type TableValidationResult,
    type TableToSeriesOptions
} from './data/table_adapter';
export {
    CHART_STATE_SCHEMA_VERSION,
    exportAxisState,
    exportChartState,
    importAxisState,
    importChartState,
    type AxisLimitSnapshot,
    type AxisSecondarySnapshot,
    type Axis3DBoxSnapshot,
    type AxisStateSnapshotV1,
    type ChartStateSnapshotV1,
    type ImportChartStateOptions,
    type ImportChartStateResult
} from './data/chart_state';
// Fluent API
export { Chart } from './chart';
export type { SubplotCreateOptions, SuperTitleOptions, SubplotTitleFormatter, Theme3DPresetName, DiagnosticsOverlayOptions, DiagnosticReferenceBand } from './chart';
export { AxisBuilder } from './builder/axis_builder';
export { AnimationController, type AnimationOptions, type AnimationFrameInfo, type RecordOptions } from './core/animation';
// Plots
export { heatmap, type HeatmapOpts } from './plots/heatmap';
export { contour, type ContourOpts } from './plots/contour';
export { contourf, type ContourfOpts } from './plots/contourf';
export { surface2d, type Surface2DOpts } from './plots/surface2d';
export { quiver, type QuiverOpts } from './plots/quiver';
export { streamplot, type StreamplotOpts, StreamplotGroup } from './plots/streamplot';
export { buildStreamlines, type StreamlinePath } from './plots/streamplot';
export {
    densityContourOverlay,
    vectorFieldOverlay,
    buildVectorGrid,
    DensityContourOverlayGroup,
    VectorFieldOverlayGroup,
    type DensityContourOverlayOpts,
    type VectorFieldOverlayOpts,
    type VectorGridData
} from './plots/analysis_overlays';
export { errorbars, type ErrorbarOpts } from './plots/errorbars';
export { step, type StepOpts } from './plots/step';
export { bars, type BarOpts } from './plots/bar';
export { hist, type HistOpts } from './plots/hist';
export { datashader, type DatashaderOpts } from './plots/datashader';
export { image, type ImageOpts } from './plots/image';
export { band, fillBetween, fillBetweenX, type BandOpts } from './plots/band';
export { candlestick, type CandlestickOpts, type CandlestickGeometry, buildCandlestickGeometry } from './plots/candlestick';
export { stackedArea, type StackedAreaOpts, StackedAreaGroup, computeStackedSeries, type StackedAreaSeries } from './plots/stacked_area';
export { hexbin, type HexbinOpts, HexbinPlot, computeHexbinBins, type HexbinBin, type HexbinComputeResult } from './plots/hexbin';
export { voronoiplot, VoronoiPlotGroup, computeVoronoiCells, type VoronoiOpts, type VoronoiCell, type VoronoiComputeOpts } from './plots/voronoi';
export {
    density1d,
    density2d,
    Density1DGroup,
    Density2DGroup,
    computeDensity1DProfile,
    computeDensity2DGrid,
    type Density1DOpts,
    type Density2DOpts,
    type Density1DProfile,
    type Density2DGrid,
    type Density1DComputeOpts,
    type Density2DGridOpts
} from './plots/density';
export { boxplot, BoxPlotGroup, summarizeBoxSamples, summarizeBoxSeries, type BoxPlotOpts, type BoxSummary } from './plots/boxplot';
export { violin, ViolinGroup, computeViolinProfile, type ViolinOpts, type ViolinProfile } from './plots/violin';
export { rug, RugPlot, buildRugSegments, type RugOpts, type RugBuildOptions } from './plots/rug';
export { strip, beeswarmLite, buildStripPositions, buildBeeswarmLitePositions, type StripOpts, type StripBuildOptions, type StripBuildResult, type BeeswarmLiteOpts, type BeeswarmLiteBuildOptions } from './plots/strip';
export { createTooltipFormatter, formatTooltipTemplate, type TooltipTemplateName, type TooltipTemplateOptions } from './plots/tooltip';
export {
    getPlotOpts,
    normalizeCommonPlotOpts,
    resolveInspectorLabel,
    resolvePlotLabel,
    resolvePlotZOrder,
    isPlotInspectable,
    type PlotCommonOpts,
    type PlotInspectorContext
} from './plots/common_opts';
export { plotRegistry, type PlotRegistry, type PlotRegistryEntry } from './plots/registry';
export { type ColormapName } from './plots/colormap';
export { scatter3d, type Scatter3DOpts, Scatter3DPlot } from './plots/scatter3d';
export { line3d, type Line3DOpts, Line3DPlot } from './plots/line3d';
export { mesh3d, type Mesh3DOpts, Mesh3DPlot, computeVertexNormals, buildWireframeIndices } from './plots/mesh3d';
export {
    meshInstances3d,
    buildMeshInstanceData,
    type MeshInstances3DOpts,
    MeshInstances3DPlot
} from './plots/mesh_instances3d';
export { surface3d, type Surface3DOpts, buildSurface3DGeometry } from './plots/surface3d';
export { volume3d, type Volume3DOpts, type VolumeRenderMode, type VolumeSliceAxis, type VolumeClipBox, Volume3DPlot, buildVolumePointCloud } from './plots/volume3d';
export { isosurface3d, type IsoSurface3DOpts, IsoSurface3DPlot, buildIsoSurfaceVoxelGeometry } from './plots/isosurface3d';
export {
    pointMarker3d,
    segmentDistance3d,
    planeNote3d,
    distance3D,
    PointMarker3DAnnotation,
    SegmentDistance3DAnnotation,
    PlaneNote3DAnnotation,
    type Vec3,
    type PointMarker3DOpts,
    type SegmentDistance3DOpts,
    type PlaneNote3DOpts
} from './plots/annotation3d';
export {
    defaultAxis3DBoxOptions,
    resolveAxis3DAnchorFrame,
    getAxis3DCorners,
    type Axis3DBoxOptions,
    type Axis3DBounds,
    type Axis3DAnchorFrame
} from './plots/axis3d_box';
export { Camera3D, type Camera3DOptions, type CameraProjection } from './scene/camera3d';
// Layout helpers
export {
    buildLegendEntriesFromAxis,
    attachLegendToAxis,
    attachColorbarToPlot,
    attachGpuLegendToAxis,
    attachGpuColorbarToPlot
} from './layout/plot_helpers';
export type { LegendAttachOptions, ColorbarAttachOptions, GpuLegendOptions, GpuColorbarOptions } from './layout/plot_helpers';
export { computeSubplotViewports } from './layout/subplots';
export type { SubplotLayoutOptions, SubplotViewport, SubplotPadding } from './layout/subplots';
