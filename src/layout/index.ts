/**
 * Layout module - Grid-based layout for figure elements
 */

export {
    GridLayout,
    createSingleAxisLayout,
    createSubplotGrid,
    createAxisWithColorbar,
    createAxisWithLegend,
    createDashboardLayout,
    createHeaderFooterLayout,
    createSidebarLayout,
    applyLayoutToViewport
} from './layout';

export type {
    Rect,
    Padding,
    Anchor,
    AnchorAlign,
    SizeSpec,
    GridCell,
    LayoutBlock,
    LayoutContext,
    GridLayoutOptions,
    AxisBlock,
    LegendBlock,
    ColorbarBlock,
    TitleBlock
} from './layout';

export {
    Legend,
    createLegend
} from './legend';

export type {
    LegendEntry,
    LegendStyle,
    LegendOptions
} from './legend';

export {
    Colorbar,
    createColorbar,
    generateColormapTexture,
    COLORMAPS
} from './colorbar';

export type {
    ColorbarOptions,
    ColorStop,
    ColorbarStyle
} from './colorbar';

export {
    buildLegendEntriesFromAxis,
    attachLegendToAxis,
    attachColorbarToPlot,
    attachGpuLegendToAxis,
    attachGpuColorbarToPlot
} from './plot_helpers';

export type {
    LegendAttachOptions,
    ColorbarAttachOptions,
    GpuLegendOptions,
    GpuColorbarOptions
} from './plot_helpers';

export { computeSubplotViewports } from './subplots';

export type {
    SubplotPadding,
    SubplotLayoutOptions,
    SubplotViewport
} from './subplots';
