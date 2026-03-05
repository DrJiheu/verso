import type { Axis } from '../scene/axis';
import { exportAnnotationSnapshot, importAnnotationSnapshot, type AnnotationSnapshotV2 } from '../ui/annotation_serialization';
import type { ScaleType } from '../scene/axis_model';
import { Color } from '../core/color';

export const CHART_STATE_SCHEMA_VERSION = 1 as const;

export interface AxisLimitSnapshot {
    xmin: number;
    xmax: number;
    ymin: number;
    ymax: number;
}

export interface AxisSecondarySnapshot {
    enabled: boolean;
    scale: ScaleType;
    linearThresh: number;
    label: string;
    mode: 'independent' | 'linked';
}

export interface AxisCamera3DSnapshot {
    enabled: boolean;
    projection: 'perspective' | 'orthographic';
    target: [number, number, number];
    yaw: number;
    pitch: number;
    distance: number;
    fovDeg: number;
    near: number;
    far: number;
    orthoSize: number;
    orbitSensitivity: number;
    zoomSensitivity: number;
    panSensitivity: number;
}

export interface Axis3DBoxSnapshot {
    visible: boolean;
    showSpines: boolean;
    showTicks: boolean;
    showLabels: boolean;
    xAxis: boolean;
    yAxis: boolean;
    zAxis: boolean;
    tickLengthScale: number;
    labelScale: number;
    zTitle: string;
    color: [number, number, number, number];
}

export interface AxisStateSnapshotV1 {
    id: string;
    viewport: { x: number; y: number; w: number; h: number };
    margins: { left: number; right: number; top: number; bottom: number };
    limits: AxisLimitSnapshot;
    secondaryLimits: AxisLimitSnapshot;
    xScale: ScaleType;
    yScale: ScaleType;
    xLinearThresh: number;
    yLinearThresh: number;
    secondaryX: AxisSecondarySnapshot;
    secondaryY: AxisSecondarySnapshot;
    title: string;
    xTitle: string;
    yTitle: string;
    xCategories: string[] | null;
    yCategories: string[] | null;
    backgroundColor: [number, number, number, number];
    backgroundVisible: boolean;
    camera3d?: AxisCamera3DSnapshot;
    axis3dBox?: Axis3DBoxSnapshot;
    theme: Record<string, unknown>;
    annotations: AnnotationSnapshotV2 | null;
}

export interface ChartStateSnapshotV1 {
    chartStateSchemaVersion: typeof CHART_STATE_SCHEMA_VERSION;
    axes: AxisStateSnapshotV1[];
}

export interface ImportChartStateOptions {
    replaceAnnotations?: boolean;
}

export interface ImportChartStateResult {
    schemaVersion: number;
    appliedAxes: number;
    skippedAxes: number;
    warnings: string[];
}

function deepClone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value));
}

function cloneColor(color: number[]): [number, number, number, number] {
    return [
        color[0] ?? 1,
        color[1] ?? 1,
        color[2] ?? 1,
        color[3] ?? 1
    ];
}

export function exportAxisState(axis: Axis, options: { includeAnnotations?: boolean } = {}): AxisStateSnapshotV1 {
    const includeAnnotations = options.includeAnnotations !== false;
    const secondaryX = axis.secondaryX;
    const secondaryY = axis.secondaryY;
    const cam3d = axis.camera3D;
    const axis3dBox = axis.get3DAxisBoxOptions();
    return {
        id: axis.id,
        viewport: { ...axis.viewport },
        margins: { ...axis.margins },
        limits: axis.model.getCurrentLimits(),
        secondaryLimits: axis.model.getSecondaryLimits(),
        xScale: axis.xScale,
        yScale: axis.yScale,
        xLinearThresh: axis.xLinearThresh,
        yLinearThresh: axis.yLinearThresh,
        secondaryX: {
            enabled: secondaryX.enabled,
            scale: secondaryX.scale,
            linearThresh: secondaryX.linearThresh,
            label: secondaryX.label,
            mode: secondaryX.mode
        },
        secondaryY: {
            enabled: secondaryY.enabled,
            scale: secondaryY.scale,
            linearThresh: secondaryY.linearThresh,
            label: secondaryY.label,
            mode: secondaryY.mode
        },
        title: axis.title,
        xTitle: axis.xTitle,
        yTitle: axis.yTitle,
        xCategories: axis.model.xCategories ? [...axis.model.xCategories] : null,
        yCategories: axis.model.yCategories ? [...axis.model.yCategories] : null,
        backgroundColor: cloneColor(axis.backgroundColor),
        backgroundVisible: axis.backgroundVisible,
        camera3d: cam3d ? {
            enabled: true,
            projection: cam3d.projection,
            target: [...cam3d.target] as [number, number, number],
            yaw: cam3d.yaw,
            pitch: cam3d.pitch,
            distance: cam3d.distance,
            fovDeg: cam3d.fovDeg,
            near: cam3d.near,
            far: cam3d.far,
            orthoSize: cam3d.orthoSize,
            orbitSensitivity: cam3d.orbitSensitivity,
            zoomSensitivity: cam3d.zoomSensitivity,
            panSensitivity: cam3d.panSensitivity
        } : {
            enabled: false,
            projection: 'perspective',
            target: [0, 0, 0],
            yaw: 0,
            pitch: 0,
            distance: 1,
            fovDeg: 45,
            near: 0.01,
            far: 1000,
            orthoSize: 1,
            orbitSensitivity: 0.005,
            zoomSensitivity: 0.0018,
            panSensitivity: 1
        },
        axis3dBox: {
            visible: axis3dBox.visible,
            showSpines: axis3dBox.showSpines,
            showTicks: axis3dBox.showTicks,
            showLabels: axis3dBox.showLabels,
            xAxis: axis3dBox.xAxis,
            yAxis: axis3dBox.yAxis,
            zAxis: axis3dBox.zAxis,
            tickLengthScale: axis3dBox.tickLengthScale,
            labelScale: axis3dBox.labelScale,
            zTitle: axis3dBox.zTitle,
            color: cloneColor(Color.parse(axis3dBox.color as any).toArray())
        },
        theme: deepClone(axis.theme as unknown as Record<string, unknown>),
        annotations: includeAnnotations && axis.annotations ? exportAnnotationSnapshot(axis.annotations) : null
    };
}

export function exportChartState(axes: readonly Axis[], options: { includeAnnotations?: boolean } = {}): ChartStateSnapshotV1 {
    return {
        chartStateSchemaVersion: CHART_STATE_SCHEMA_VERSION,
        axes: axes.map((axis) => exportAxisState(axis, options))
    };
}

export function importAxisState(
    axis: Axis,
    snapshot: AxisStateSnapshotV1,
    options: ImportChartStateOptions = {}
): ImportChartStateResult {
    const warnings: string[] = [];
    axis.setOpts({
        viewport: { ...snapshot.viewport },
        margins: { ...snapshot.margins },
        xScale: snapshot.xScale,
        yScale: snapshot.yScale,
        xLinearThresh: snapshot.xLinearThresh,
        yLinearThresh: snapshot.yLinearThresh,
        secondaryX: { ...snapshot.secondaryX },
        secondaryY: { ...snapshot.secondaryY },
        theme: deepClone(snapshot.theme)
    });

    axis.title = snapshot.title;
    axis.xTitle = snapshot.xTitle;
    axis.yTitle = snapshot.yTitle;
    axis.backgroundColor = snapshot.backgroundColor;
    axis.backgroundVisible = snapshot.backgroundVisible;
    axis.model.xCategories = snapshot.xCategories ? [...snapshot.xCategories] : null;
    axis.model.yCategories = snapshot.yCategories ? [...snapshot.yCategories] : null;

    if (snapshot.camera3d?.enabled) {
        axis.enable3D({
            projection: snapshot.camera3d.projection,
            target: [...snapshot.camera3d.target] as [number, number, number],
            yaw: snapshot.camera3d.yaw,
            pitch: snapshot.camera3d.pitch,
            distance: snapshot.camera3d.distance,
            fovDeg: snapshot.camera3d.fovDeg,
            near: snapshot.camera3d.near,
            far: snapshot.camera3d.far,
            orthoSize: snapshot.camera3d.orthoSize,
            orbitSensitivity: snapshot.camera3d.orbitSensitivity,
            zoomSensitivity: snapshot.camera3d.zoomSensitivity,
            panSensitivity: snapshot.camera3d.panSensitivity
        });
    } else {
        axis.disable3D();
    }

    if (snapshot.axis3dBox) {
        axis.set3DAxisBoxOptions({
            visible: snapshot.axis3dBox.visible,
            showSpines: snapshot.axis3dBox.showSpines,
            showTicks: snapshot.axis3dBox.showTicks,
            showLabels: snapshot.axis3dBox.showLabels,
            xAxis: snapshot.axis3dBox.xAxis,
            yAxis: snapshot.axis3dBox.yAxis,
            zAxis: snapshot.axis3dBox.zAxis,
            tickLengthScale: snapshot.axis3dBox.tickLengthScale,
            labelScale: snapshot.axis3dBox.labelScale,
            zTitle: snapshot.axis3dBox.zTitle,
            color: snapshot.axis3dBox.color
        });
    }

    axis.limits.xmin.set(snapshot.limits.xmin);
    axis.limits.xmax.set(snapshot.limits.xmax);
    axis.limits.ymin.set(snapshot.limits.ymin);
    axis.limits.ymax.set(snapshot.limits.ymax);

    axis.secondaryLimits.xmin.set(snapshot.secondaryLimits.xmin);
    axis.secondaryLimits.xmax.set(snapshot.secondaryLimits.xmax);
    axis.secondaryLimits.ymin.set(snapshot.secondaryLimits.ymin);
    axis.secondaryLimits.ymax.set(snapshot.secondaryLimits.ymax);

    if (snapshot.annotations && axis.annotations) {
        importAnnotationSnapshot(axis.annotations, snapshot.annotations, {
            replace: options.replaceAnnotations !== false
        });
    } else if (snapshot.annotations && !axis.annotations) {
        warnings.push(`Axis "${axis.id}" has no annotation manager; annotations were skipped`);
    }

    return {
        schemaVersion: CHART_STATE_SCHEMA_VERSION,
        appliedAxes: 1,
        skippedAxes: 0,
        warnings
    };
}

export function importChartState(
    axes: readonly Axis[],
    payload: ChartStateSnapshotV1,
    options: ImportChartStateOptions = {}
): ImportChartStateResult {
    const warnings: string[] = [];
    if (!payload || payload.chartStateSchemaVersion !== CHART_STATE_SCHEMA_VERSION || !Array.isArray(payload.axes)) {
        return {
            schemaVersion: CHART_STATE_SCHEMA_VERSION,
            appliedAxes: 0,
            skippedAxes: axes.length,
            warnings: ['Invalid chart state payload']
        };
    }

    const applyCount = Math.min(axes.length, payload.axes.length);
    for (let i = 0; i < applyCount; i++) {
        const result = importAxisState(axes[i], payload.axes[i], options);
        warnings.push(...result.warnings);
    }

    if (axes.length > payload.axes.length) {
        warnings.push(`Skipped ${axes.length - payload.axes.length} extra target axes`);
    }
    if (payload.axes.length > axes.length) {
        warnings.push(`Ignored ${payload.axes.length - axes.length} source axes with no target`);
    }

    return {
        schemaVersion: CHART_STATE_SCHEMA_VERSION,
        appliedAxes: applyCount,
        skippedAxes: Math.max(0, axes.length - applyCount),
        warnings
    };
}
