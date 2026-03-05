import type { PlotCommonOpts } from './common_opts';

declare module './band' {
    interface BandOpts extends PlotCommonOpts { }
}

declare module './bar' {
    interface BarOpts extends PlotCommonOpts { }
}

declare module './boxplot' {
    interface BoxPlotOpts extends PlotCommonOpts { }
}

declare module './candlestick' {
    interface CandlestickOpts extends PlotCommonOpts { }
}

declare module './contour' {
    interface ContourOpts extends PlotCommonOpts { }
}

declare module './contourf' {
    interface ContourfOpts extends PlotCommonOpts { }
}

declare module './datashader' {
    interface DatashaderOpts extends PlotCommonOpts { }
}

declare module './density' {
    interface Density1DOpts extends PlotCommonOpts { }
    interface Density2DOpts extends PlotCommonOpts { }
}

declare module './errorbars' {
    interface ErrorbarOpts extends PlotCommonOpts { }
}

declare module './heatmap' {
    interface HeatmapOpts extends PlotCommonOpts { }
}

declare module './hexbin' {
    interface HexbinOpts extends PlotCommonOpts { }
}

declare module './hist' {
    interface HistOpts extends PlotCommonOpts { }
}

declare module './image' {
    interface ImageOpts extends PlotCommonOpts { }
}

declare module './isosurface3d' {
    interface IsoSurface3DOpts extends PlotCommonOpts { }
}

declare module './line3d' {
    interface Line3DOpts extends PlotCommonOpts { }
}

declare module './lines' {
    interface LineOpts extends PlotCommonOpts { }
}

declare module './mesh3d' {
    interface Mesh3DOpts extends PlotCommonOpts { }
}

declare module './mesh_instances3d' {
    interface MeshInstances3DOpts extends PlotCommonOpts { }
}

declare module './quiver' {
    interface QuiverOpts extends PlotCommonOpts { }
}

declare module './rug' {
    interface RugOpts extends PlotCommonOpts { }
}

declare module './scatter' {
    interface ScatterOpts extends PlotCommonOpts { }
}

declare module './scatter3d' {
    interface Scatter3DOpts extends PlotCommonOpts { }
}

declare module './stacked_area' {
    interface StackedAreaOpts extends PlotCommonOpts { }
}

declare module './streamplot' {
    interface StreamplotOpts extends PlotCommonOpts { }
}

declare module './strip' {
    interface StripOpts extends PlotCommonOpts { }
    interface BeeswarmLiteOpts extends PlotCommonOpts { }
}

declare module './surface2d' {
    interface Surface2DOpts extends PlotCommonOpts { }
}

declare module './surface3d' {
    interface Surface3DOpts extends PlotCommonOpts { }
}

declare module './violin' {
    interface ViolinOpts extends PlotCommonOpts { }
}

declare module './volume3d' {
    interface Volume3DOpts extends PlotCommonOpts { }
}

declare module './voronoi' {
    interface VoronoiOpts extends PlotCommonOpts { }
}

export {};
