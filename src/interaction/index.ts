/**
 * Interaction Utilities
 *
 * Re-exports from sub-modules extracted from the monolithic Interaction class.
 * These modules provide pure, testable functions for:
 * - Coordinate transforms and pan/zoom math
 * - Selection geometry (point-in-polygon, etc.)
 * - Snap-to-grid logic
 */

export {
    getPlotMetrics,
    buildTransformedRange,
    clientToNDC,
    clientToLocal,
    localToClient,
    dataToClientWithLimits,
    clientToDataWithLimits,
    applyPanByPixels,
    applyZoomByFactor,
    getPlotRelative,
    type PlotMetrics,
    type Limits2D,
    type Point2D,
    type TransformedRange
} from './coord_utils';

export {
    pointOnSegment,
    pointInPolygon,
    normalizeSelectionIndices,
    lockDelta,
    enforceFixedLength
} from './selection_math';

export {
    snapAxisValueToGrid,
    snapToGrid,
    type SnapOptions,
    DEFAULT_SNAP_OPTIONS
} from './snap_utils';
