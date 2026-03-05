import { Axis } from '../scene/axis';
import { lines, type LineOpts } from '../plots/lines';
import { band, type BandOpts } from '../plots/band';
import { scatter, type ScatterOpts } from '../plots/scatter';
import { heatmap, type HeatmapOpts } from '../plots/heatmap';
import { contour, type ContourOpts } from '../plots/contour';
import { contourf, type ContourfOpts } from '../plots/contourf';
import { surface2d, type Surface2DOpts } from '../plots/surface2d';
import { quiver, type QuiverOpts } from '../plots/quiver';
import { streamplot, type StreamplotOpts, StreamplotGroup } from '../plots/streamplot';
import {
    densityContourOverlay,
    vectorFieldOverlay,
    type DensityContourOverlayOpts,
    type VectorFieldOverlayOpts,
    DensityContourOverlayGroup,
    VectorFieldOverlayGroup
} from '../plots/analysis_overlays';
import { errorbars, type ErrorbarOpts } from '../plots/errorbars';
import { step, type StepOpts } from '../plots/step';
import { bars, type BarOpts } from '../plots/bar';
import { hist, type HistOpts } from '../plots/hist';
import { datashader, type DatashaderOpts } from '../plots/datashader';
import { image, type ImageOpts } from '../plots/image';
import { candlestick, type CandlestickOpts } from '../plots/candlestick';
import { stackedArea, type StackedAreaOpts, StackedAreaGroup } from '../plots/stacked_area';
import { hexbin, type HexbinOpts } from '../plots/hexbin';
import { voronoiplot, type VoronoiOpts, VoronoiPlotGroup } from '../plots/voronoi';
import { density1d, density2d, type Density1DOpts, type Density2DOpts, Density1DGroup, Density2DGroup } from '../plots/density';
import { boxplot, type BoxPlotOpts, BoxPlotGroup } from '../plots/boxplot';
import { violin, type ViolinOpts, ViolinGroup } from '../plots/violin';
import { rug, type RugOpts } from '../plots/rug';
import { beeswarmLite, strip, type BeeswarmLiteOpts, type StripOpts } from '../plots/strip';
import { scatter3d, type Scatter3DOpts } from '../plots/scatter3d';
import { line3d, type Line3DOpts } from '../plots/line3d';
import { mesh3d, type Mesh3DOpts } from '../plots/mesh3d';
import {
    meshInstances3d,
    buildMeshInstanceData,
    type MeshInstances3DOpts,
    type MeshInstances3DPlot
} from '../plots/mesh_instances3d';
import { surface3d, type Surface3DOpts } from '../plots/surface3d';
import { volume3d, type Volume3DOpts } from '../plots/volume3d';
import { isosurface3d, type IsoSurface3DOpts } from '../plots/isosurface3d';
import {
    pointMarker3d,
    segmentDistance3d,
    planeNote3d,
    type Vec3,
    type PointMarker3DOpts,
    type SegmentDistance3DOpts,
    type PlaneNote3DOpts,
    type PointMarker3DAnnotation,
    type SegmentDistance3DAnnotation,
    type PlaneNote3DAnnotation
} from '../plots/annotation3d';
import { Color } from '../core/color';
import type { GridTheme, LabelTheme, TickTheme } from '../core/theme';
import { Observable, isObservable, type Observable as ObsType } from '../reactive/observable';
import type { Camera3DOptions } from '../scene/camera3d';
import type { Axis3DBoxOptions } from '../plots/axis3d_box';

type NumericArray = Float32Array | number[];
type NumericInput = NumericArray | ObsType<NumericArray>;
type SampleArray = Float32Array | number[];
type ScalarFieldInput = Float32Array | ObsType<Float32Array>;
type ImageSourceInput = Uint8Array | Uint8ClampedArray | ImageData;
type ImageInput = ImageSourceInput | ObsType<ImageSourceInput>;

export class AxisBuilder {
    private axis: Axis;

    constructor(axis: Axis) {
        this.axis = axis;
    }

    /**
     * Get the underlying Axis instance.
     */
    public get instance(): Axis {
        return this.axis;
    }

    /**
     * Set X axis range.
     */
    public rangeX(min: number, max: number): this {
        this.axis.limits.xmin.set(min);
        this.axis.limits.xmax.set(max);
        return this;
    }

    /**
     * Set Y axis range.
     */
    public rangeY(min: number, max: number): this {
        this.axis.limits.ymin.set(min);
        this.axis.limits.ymax.set(max);
        return this;
    }

    /**
     * Add a Line plot to the axis.
     */
    public addLine(x: NumericInput, y: NumericInput, opts?: LineOpts): this {
        lines(this.axis, x, y, opts);
        return this;
    }

    /**
     * Add a Band plot to the axis.
     */
    public addBand(x: NumericInput, y1: NumericInput, y2: NumericInput, opts?: BandOpts): this {
        band(this.axis, x, y1, y2, opts);
        return this;
    }

    /**
     * Add a Scatter plot to the axis.
     */
    public addScatter(x: NumericInput, y: NumericInput, opts?: ScatterOpts): this {
        scatter(this.axis, x, y, opts);
        return this;
    }

    /**
     * Add a Heatmap plot to the axis.
     */
    public addHeatmap(values: ScalarFieldInput, opts: HeatmapOpts): this {
        heatmap(this.axis, values, opts);
        return this;
    }

    /**
     * Add a Contour plot to the axis.
     */
    public addContour(values: ScalarFieldInput, opts: ContourOpts): this {
        contour(this.axis, values, opts);
        return this;
    }

    /**
     * Add a Contourf plot to the axis.
     */
    public addContourf(values: ScalarFieldInput, opts: ContourfOpts): this {
        contourf(this.axis, values, opts);
        return this;
    }

    /**
     * Add a Surface2D plot to the axis.
     */
    public addSurface2D(values: ScalarFieldInput, opts: Surface2DOpts): this {
        surface2d(this.axis, values, opts);
        return this;
    }

    /**
     * Add a Quiver plot to the axis.
     */
    public addQuiver(x: NumericInput, y: NumericInput, u: NumericInput, v: NumericInput, opts?: QuiverOpts): this {
        quiver(this.axis, x, y, u, v, opts);
        return this;
    }

    /**
     * Add a Streamplot to the axis (returns StreamplotGroup).
     */
    public addStreamplot(u: Float32Array, v: Float32Array, opts: StreamplotOpts): StreamplotGroup {
        return streamplot(this.axis, u, v, opts);
    }

    /**
     * Add combined density+contour overlay workflow.
     */
    public addDensityContourOverlay(x: NumericArray, y: NumericArray, opts: DensityContourOverlayOpts): DensityContourOverlayGroup {
        return densityContourOverlay(this.axis, x, y, opts);
    }

    /**
     * Add combined vector-field overlay workflow (streamplot + quiver).
     */
    public addVectorFieldOverlay(u: Float32Array, v: Float32Array, opts: VectorFieldOverlayOpts): VectorFieldOverlayGroup {
        return vectorFieldOverlay(this.axis, u, v, opts);
    }

    /**
     * Add Errorbars to the axis.
     */
    public addErrorbars(x: NumericInput, y: NumericInput, opts?: ErrorbarOpts): this {
        errorbars(this.axis, x, y, opts);
        return this;
    }

    /**
     * Add a Step plot to the axis.
     */
    public addStep(x: NumericInput, y: NumericInput, opts?: StepOpts): this {
        step(this.axis, x, y, opts);
        return this;
    }

    /**
     * Add a Bar plot to the axis.
     */
    public addBars(x: NumericInput, y: NumericInput, opts?: BarOpts): this {
        bars(this.axis, x, y, opts);
        return this;
    }

    /**
     * Add a Histogram to the axis.
     */
    public addHist(values: Float32Array, opts?: HistOpts): this {
        hist(this.axis, values, opts);
        return this;
    }

    /**
     * Add a Datashader plot to the axis.
     */
    public addDatashader(x: ScalarFieldInput, y: ScalarFieldInput, opts: DatashaderOpts): this {
        datashader(this.axis, x, y, opts);
        return this;
    }

    /**
     * Add an Image plot to the axis.
     */
    public addImage(values: ImageInput, opts: ImageOpts): this {
        image(this.axis, values, opts);
        return this;
    }

    /**
     * Add an OHLC/candlestick plot to the axis.
     */
    public addCandlestick(
        x: NumericInput,
        open: NumericInput,
        high: NumericInput,
        low: NumericInput,
        close: NumericInput,
        opts?: CandlestickOpts
    ): this {
        candlestick(this.axis, x, open, high, low, close, opts);
        return this;
    }

    /**
     * Add stacked area series (returns StackedAreaGroup for lifecycle control).
     */
    public addStackedArea(x: NumericInput, ys: NumericInput[], opts?: StackedAreaOpts): StackedAreaGroup {
        return stackedArea(this.axis, x, ys, opts);
    }

    /**
     * Add a hexbin density plot to the axis.
     */
    public addHexbin(x: NumericInput, y: NumericInput, opts?: HexbinOpts): this {
        hexbin(this.axis, x, y, opts);
        return this;
    }

    /**
     * Add a Voronoi tessellation plot group.
     */
    public addVoronoiPlot(x: NumericArray, y: NumericArray, opts?: VoronoiOpts): VoronoiPlotGroup {
        return voronoiplot(this.axis, x, y, opts);
    }

    /**
     * Add a 1D density curve (+ optional fill).
     */
    public addDensity1D(values: NumericArray, opts?: Density1DOpts): Density1DGroup {
        return density1d(this.axis, values, opts);
    }

    /**
     * Add a 2D density grid (heatmap + optional contours).
     */
    public addDensity2D(x: NumericArray, y: NumericArray, opts: Density2DOpts): Density2DGroup {
        return density2d(this.axis, x, y, opts);
    }

    /**
     * Add a box plot group.
     */
    public addBoxPlot(x: NumericArray, samples: SampleArray[], opts?: BoxPlotOpts): BoxPlotGroup {
        return boxplot(this.axis, x, samples, opts);
    }

    /**
     * Add a violin plot group.
     */
    public addViolin(x: NumericArray, samples: SampleArray[], opts?: ViolinOpts): ViolinGroup {
        return violin(this.axis, x, samples, opts);
    }

    /**
     * Add a rug plot (distribution tick marks) to the axis.
     */
    public addRug(values: Float32Array | Observable<Float32Array>, opts?: RugOpts): this {
        rug(this.axis, values, opts);
        return this;
    }

    /**
     * Add a strip plot (jittered distribution points by category center).
     */
    public addStrip(centers: NumericArray, samples: SampleArray[], opts?: StripOpts): this {
        strip(this.axis, centers, samples, opts);
        return this;
    }

    /**
     * Add a beeswarm-lite plot (collision-aware category jitter).
     */
    public addBeeswarmLite(centers: NumericArray, samples: SampleArray[], opts?: BeeswarmLiteOpts): this {
        beeswarmLite(this.axis, centers, samples, opts);
        return this;
    }

    /**
     * Enable 3D camera mode on this axis.
     */
    public enable3D(options?: Camera3DOptions): this {
        this.axis.enable3D(options);
        return this;
    }

    /**
     * Configure 3D axis box/spines/ticks/labels visibility and styling.
     */
    public axisBox3D(options: Partial<Axis3DBoxOptions>): this {
        this.axis.set3DAxisBoxOptions(options);
        return this;
    }

    /**
     * Add a 3D scatter plot.
     */
    public addScatter3D(x: NumericInput, y: NumericInput, z: NumericInput, opts?: Scatter3DOpts): this {
        scatter3d(this.axis, x, y, z, opts);
        return this;
    }

    /**
     * Add a 3D line plot.
     */
    public addLine3D(x: NumericInput, y: NumericInput, z: NumericInput, opts?: Line3DOpts): this {
        line3d(this.axis, x, y, z, opts);
        return this;
    }

    /**
     * Add a 3D triangle mesh plot.
     */
    public addMesh3D(vertices: Float32Array | Observable<Float32Array>, indices: Uint32Array | Observable<Uint32Array>, opts?: Mesh3DOpts): this {
        mesh3d(this.axis, vertices, indices, opts);
        return this;
    }

    /**
     * Add a 3D triangle mesh plot (alias for addMesh3D).
     */
    public addMesh(vertices: Float32Array | Observable<Float32Array>, indices: Uint32Array | Observable<Uint32Array>, opts?: Mesh3DOpts): this {
        return this.addMesh3D(vertices, indices, opts);
    }

    /**
     * Add repeated 3D mesh instances.
     * `instances` is packed as `[tx, ty, tz, scale]` per instance.
     */
    public addMeshInstances3D(
        vertices: Float32Array | Observable<Float32Array>,
        indices: Uint32Array | Observable<Uint32Array>,
        instances: Float32Array | Observable<Float32Array>,
        opts?: MeshInstances3DOpts
    ): MeshInstances3DPlot {
        return meshInstances3d(this.axis, vertices, indices, instances, opts);
    }

    /**
     * Add repeated 3D mesh instances from center positions (+ optional scales).
     */
    public addMeshInstancesFromPositions3D(
        vertices: Float32Array | Observable<Float32Array>,
        indices: Uint32Array | Observable<Uint32Array>,
        positions: Float32Array | Observable<Float32Array>,
        scales?: Float32Array | Observable<Float32Array>,
        opts?: MeshInstances3DOpts
    ): MeshInstances3DPlot {
        const posObs = (isObservable(positions) ? positions : new Observable(positions)) as Observable<Float32Array>;
        const scaleObs = scales
            ? ((isObservable(scales) ? scales : new Observable(scales)) as Observable<Float32Array>)
            : null;
        const packed = new Observable<Float32Array>(buildMeshInstanceData(posObs.get(), scaleObs?.get() ?? null));
        const recompute = () => {
            packed.set(buildMeshInstanceData(posObs.get(), scaleObs?.get() ?? null));
        };
        posObs.subscribe(recompute);
        scaleObs?.subscribe(recompute);
        return meshInstances3d(this.axis, vertices, indices, packed, opts);
    }

    /**
     * Add a 3D surface plot from gridded scalar values.
     */
    public addSurface3D(values: Float32Array | Observable<Float32Array>, opts: Surface3DOpts): this {
        surface3d(this.axis, values, opts);
        return this;
    }

    /**
     * Add a 3D volume point-cloud rendering (maxip/mean/slice modes).
     */
    public addVolume(values: Float32Array | Observable<Float32Array>, opts: Volume3DOpts): this {
        volume3d(this.axis, values, opts);
        return this;
    }

    /**
     * Add a 3D isosurface extraction plot.
     */
    public addIsoSurface(values: Float32Array | Observable<Float32Array>, opts: IsoSurface3DOpts): this {
        isosurface3d(this.axis, values, opts);
        return this;
    }

    /**
     * Add a 3D point-marker measurement primitive.
     */
    public addPointMarker3D(point: Vec3, opts?: PointMarker3DOpts): PointMarker3DAnnotation {
        return pointMarker3d(this.axis, point, opts);
    }

    /**
     * Add a 3D segment-distance measurement primitive.
     */
    public addSegmentDistance3D(a: Vec3, b: Vec3, opts?: SegmentDistance3DOpts): SegmentDistance3DAnnotation {
        return segmentDistance3d(this.axis, a, b, opts);
    }

    /**
     * Add a 3D plane-note measurement primitive.
     */
    public addPlaneNote3D(origin: Vec3, u: Vec3, v: Vec3, opts?: PlaneNote3DOpts): PlaneNote3DAnnotation {
        return planeNote3d(this.axis, origin, u, v, opts);
    }

    /**
     * Set axis title (Placeholder for annotation integration).
     */
    public title(text: string): this {
        this.axis.title = text;
        this.axis.onRequestRender?.();
        return this;
    }

    /**
     * Set X axis label.
     */
    public xLabel(text: string): this {
        this.axis.xTitle = text;
        this.axis.onRequestRender?.();
        return this;
    }

    /**
     * Set Y axis label.
     */
    public yLabel(text: string): this {
        this.axis.yTitle = text;
        this.axis.onRequestRender?.();
        return this;
    }

    /**
     * Configure axis theme colors.
     */
    public theme(opts: { background?: string | Color, grid?: string | Color }): this {
        if (opts.background) {
            this.axis.backgroundColor = opts.background;
        }
        if (opts.grid) {
            this.axis.theme.grid.major.color = Color.parse(opts.grid).toCSS();
            this.axis.model.styleVersion.set(this.axis.styleVersion.get() + 1);
        }
        return this;
    }

    /**
     * Configure axis labels.
     */
    public labels(opts: Partial<LabelTheme>, axis: 'x' | 'y' | 'both' = 'both'): this {
        const theme: { labels?: Partial<LabelTheme>; xLabels?: Partial<LabelTheme>; yLabels?: Partial<LabelTheme> } = {};
        if (axis === 'x' || axis === 'both') theme.xLabels = opts;
        if (axis === 'y' || axis === 'both') theme.yLabels = opts;
        if (axis === 'both') theme.labels = opts;
        this.axis.setOpts({ theme });
        return this;
    }

    /**
     * Set categorical labels for an axis.
     */
    public categories(axis: 'x' | 'y', categories: string[], options?: { setLimits?: boolean; padding?: number }): this {
        this.axis.setCategories(axis, categories, options);
        return this;
    }

    /**
     * Configure tick styling.
     */
    public ticks(opts: { major?: Partial<TickTheme>; minor?: Partial<TickTheme> }): this {
        this.axis.setOpts({ theme: { ticks: opts } });
        return this;
    }

    /**
     * Configure grid styling.
     */
    public grid(opts: { major?: Partial<GridTheme>; minor?: Partial<GridTheme> }): this {
        this.axis.setOpts({ theme: { grid: opts } });
        return this;
    }
}
