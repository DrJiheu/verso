import type { Axis } from '../scene/axis';
import type { PlotKind } from './models/plot_model';
import { lines, type LineOpts } from './lines';
import { scatter, type ScatterOpts } from './scatter';
import { heatmap, type HeatmapOpts } from './heatmap';
import { contour, type ContourOpts } from './contour';
import { contourf, type ContourfOpts } from './contourf';
import { surface2d, type Surface2DOpts } from './surface2d';
import { quiver, type QuiverOpts } from './quiver';
import { errorbars, type ErrorbarOpts } from './errorbars';
import { step, type StepOpts } from './step';
import { datashader, type DatashaderOpts } from './datashader';
import { image, type ImageOpts } from './image';
import { band, type BandOpts } from './band';
import { bars, type BarOpts } from './bar';
import { hist, type HistOpts } from './hist';
import { candlestick, type CandlestickOpts } from './candlestick';
import { stackedArea, type StackedAreaOpts } from './stacked_area';
import { hexbin, type HexbinOpts } from './hexbin';
import { voronoiplot, type VoronoiOpts } from './voronoi';
import { density1d, density2d, type Density1DOpts, type Density2DOpts } from './density';
import { boxplot, type BoxPlotOpts } from './boxplot';
import { violin, type ViolinOpts } from './violin';
import { rug, type RugOpts } from './rug';
import { beeswarmLite, strip, type BeeswarmLiteOpts, type StripOpts } from './strip';
import { scatter3d, type Scatter3DOpts } from './scatter3d';
import { line3d, type Line3DOpts } from './line3d';
import { mesh3d, type Mesh3DOpts } from './mesh3d';
import { meshInstances3d, type MeshInstances3DOpts } from './mesh_instances3d';
import { surface3d, type Surface3DOpts } from './surface3d';
import { volume3d, type Volume3DOpts } from './volume3d';
import { isosurface3d, type IsoSurface3DOpts } from './isosurface3d';
import type { Observable } from '../reactive/observable';

type NumericArray = Float32Array | number[];
type NumericInput = NumericArray | Observable<NumericArray>;
type ScalarFieldInput = Float32Array | Observable<Float32Array>;
type IndexFieldInput = Uint32Array | Observable<Uint32Array>;
type InstanceFieldInput = Float32Array | Observable<Float32Array>;
type ImageSourceInput = Uint8Array | Uint8ClampedArray | ImageData;
type ImageInput = ImageSourceInput | Observable<ImageSourceInput>;
type NumericSeriesInput = NumericArray | Observable<NumericArray>;
type SampleArray = Float32Array | number[];
type PlotFactory = (...args: never[]) => unknown;

export interface PlotRegistryEntry<TFactory extends PlotFactory = PlotFactory> {
    kind: PlotKind;
    name: string;
    factory: TFactory;
}

export const plotRegistry = {
    lines: {
        kind: 'lines',
        name: 'Lines',
        factory: (axis: Axis, x: NumericInput, y: NumericInput, opts?: LineOpts) => lines(axis, x, y, opts)
    },
    scatter: {
        kind: 'scatter',
        name: 'Scatter',
        factory: (axis: Axis, x: NumericInput, y: NumericInput, opts?: ScatterOpts) => scatter(axis, x, y, opts)
    },
    heatmap: {
        kind: 'heatmap',
        name: 'Heatmap',
        factory: (axis: Axis, values: ScalarFieldInput, opts: HeatmapOpts) => heatmap(axis, values, opts)
    },
    contour: {
        kind: 'contour',
        name: 'Contour',
        factory: (axis: Axis, values: ScalarFieldInput, opts: ContourOpts) => contour(axis, values, opts)
    },
    contourf: {
        kind: 'contourf',
        name: 'Contourf',
        factory: (axis: Axis, values: ScalarFieldInput, opts: ContourfOpts) => contourf(axis, values, opts)
    },
    band: {
        kind: 'band',
        name: 'Band',
        factory: (axis: Axis, x: NumericInput, y1: NumericInput, y2: NumericInput, opts?: BandOpts) => band(axis, x, y1, y2, opts)
    },
    bars: {
        kind: 'bars',
        name: 'Bars',
        factory: (axis: Axis, x: NumericInput, y: NumericInput, opts?: BarOpts) => bars(axis, x, y, opts)
    },
    hist: {
        kind: 'hist',
        name: 'Histogram',
        factory: (axis: Axis, values: Float32Array, opts?: HistOpts) => hist(axis, values, opts)
    },
    datashader: {
        kind: 'datashader',
        name: 'Datashader',
        factory: (axis: Axis, x: ScalarFieldInput, y: ScalarFieldInput, opts: DatashaderOpts) => datashader(axis, x, y, opts)
    },
    surface2d: {
        kind: 'surface2d',
        name: 'Surface2D',
        factory: (axis: Axis, values: ScalarFieldInput, opts: Surface2DOpts) => surface2d(axis, values, opts)
    },
    quiver: {
        kind: 'quiver',
        name: 'Quiver',
        factory: (axis: Axis, x: NumericInput, y: NumericInput, u: NumericInput, v: NumericInput, opts?: QuiverOpts) => quiver(axis, x, y, u, v, opts)
    },
    errorbars: {
        kind: 'errorbars',
        name: 'Errorbars',
        factory: (axis: Axis, x: NumericInput, y: NumericInput, opts?: ErrorbarOpts) => errorbars(axis, x, y, opts)
    },
    step: {
        kind: 'step',
        name: 'Step',
        factory: (axis: Axis, x: Float32Array, y: Float32Array, opts?: StepOpts) => step(axis, x, y, opts)
    },
    image: {
        kind: 'image',
        name: 'Image',
        factory: (axis: Axis, values: ImageInput, opts: ImageOpts) => image(axis, values, opts)
    },
    candlestick: {
        kind: 'candlestick',
        name: 'Candlestick',
        factory: (axis: Axis, x: NumericInput, open: NumericInput, high: NumericInput, low: NumericInput, close: NumericInput, opts?: CandlestickOpts) =>
            candlestick(axis, x, open, high, low, close, opts)
    },
    stackedArea: {
        kind: 'stackedArea',
        name: 'StackedArea',
        factory: (axis: Axis, x: NumericInput, ys: NumericSeriesInput[], opts?: StackedAreaOpts) => stackedArea(axis, x, ys, opts)
    },
    hexbin: {
        kind: 'hexbin',
        name: 'Hexbin',
        factory: (axis: Axis, x: NumericInput, y: NumericInput, opts?: HexbinOpts) => hexbin(axis, x, y, opts)
    },
    voronoiplot: {
        kind: 'voronoiplot',
        name: 'VoronoiPlot',
        factory: (axis: Axis, x: NumericArray, y: NumericArray, opts?: VoronoiOpts) => voronoiplot(axis, x, y, opts)
    },
    density1d: {
        kind: 'density1d',
        name: 'Density1D',
        factory: (axis: Axis, values: NumericArray, opts?: Density1DOpts) => density1d(axis, values, opts)
    },
    density2d: {
        kind: 'density2d',
        name: 'Density2D',
        factory: (axis: Axis, x: NumericArray, y: NumericArray, opts: Density2DOpts) => density2d(axis, x, y, opts)
    },
    boxplot: {
        kind: 'boxplot',
        name: 'BoxPlot',
        factory: (axis: Axis, x: NumericArray, samples: SampleArray[], opts?: BoxPlotOpts) => boxplot(axis, x, samples, opts)
    },
    violin: {
        kind: 'violin',
        name: 'Violin',
        factory: (axis: Axis, x: NumericArray, samples: SampleArray[], opts?: ViolinOpts) => violin(axis, x, samples, opts)
    },
    rug: {
        kind: 'rug',
        name: 'Rug',
        factory: (axis: Axis, values: Float32Array | Observable<Float32Array>, opts?: RugOpts) => rug(axis, values, opts)
    },
    strip: {
        kind: 'strip',
        name: 'Strip',
        factory: (axis: Axis, centers: NumericArray, samples: SampleArray[], opts?: StripOpts) => strip(axis, centers, samples, opts)
    },
    beeswarmLite: {
        kind: 'beeswarmLite',
        name: 'BeeswarmLite',
        factory: (axis: Axis, centers: NumericArray, samples: SampleArray[], opts?: BeeswarmLiteOpts) => beeswarmLite(axis, centers, samples, opts)
    },
    scatter3d: {
        kind: 'scatter3d',
        name: 'Scatter3D',
        factory: (axis: Axis, x: NumericInput, y: NumericInput, z: NumericInput, opts?: Scatter3DOpts) => scatter3d(axis, x, y, z, opts)
    },
    line3d: {
        kind: 'line3d',
        name: 'Line3D',
        factory: (axis: Axis, x: NumericInput, y: NumericInput, z: NumericInput, opts?: Line3DOpts) => line3d(axis, x, y, z, opts)
    },
    mesh3d: {
        kind: 'mesh3d',
        name: 'Mesh3D',
        factory: (axis: Axis, vertices: ScalarFieldInput, indices: IndexFieldInput, opts?: Mesh3DOpts) => mesh3d(axis, vertices, indices, opts)
    },
    meshinstances3d: {
        kind: 'meshinstances3d',
        name: 'MeshInstances3D',
        factory: (axis: Axis, vertices: ScalarFieldInput, indices: IndexFieldInput, instances: InstanceFieldInput, opts?: MeshInstances3DOpts) =>
            meshInstances3d(axis, vertices, indices, instances, opts)
    },
    surface3d: {
        kind: 'surface3d',
        name: 'Surface3D',
        factory: (axis: Axis, values: ScalarFieldInput, opts: Surface3DOpts) => surface3d(axis, values, opts)
    },
    volume3d: {
        kind: 'volume3d',
        name: 'Volume3D',
        factory: (axis: Axis, values: ScalarFieldInput, opts: Volume3DOpts) => volume3d(axis, values, opts)
    },
    isosurface3d: {
        kind: 'isosurface3d',
        name: 'IsoSurface3D',
        factory: (axis: Axis, values: ScalarFieldInput, opts: IsoSurface3DOpts) => isosurface3d(axis, values, opts)
    }
} satisfies Record<string, PlotRegistryEntry>;

export type PlotRegistry = typeof plotRegistry;
