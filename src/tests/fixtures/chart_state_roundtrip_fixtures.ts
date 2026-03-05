import { ANNOTATION_SCHEMA_VERSION, type AnnotationSnapshotV2 } from '../../ui/annotation_serialization';
import { CHART_STATE_SCHEMA_VERSION, type ChartStateSnapshotV1 } from '../../data/chart_state';

const annotationFixture: AnnotationSnapshotV2 = {
    annotationSchemaVersion: ANNOTATION_SCHEMA_VERSION,
    annotations: [
        {
            type: 'text',
            id: 'state-text',
            x: 12,
            y: 14,
            ref: 'data',
            text: 'State Fixture',
            color: '#111827'
        },
        {
            type: 'band',
            id: 'state-band',
            axis: 'x',
            min: 2,
            max: 8,
            color: '#60a5fa',
            opacity: 0.2
        }
    ],
    order: ['state-band', 'state-text']
};

export const chartStateFixtureV1: ChartStateSnapshotV1 = {
    chartStateSchemaVersion: CHART_STATE_SCHEMA_VERSION,
    axes: [
        {
            id: 'fixture-axis',
            viewport: { x: 0, y: 0, w: 1, h: 1 },
            margins: { left: 48, right: 16, top: 20, bottom: 36 },
            limits: { xmin: -5, xmax: 55, ymin: 10, ymax: 90 },
            secondaryLimits: { xmin: 0, xmax: 100, ymin: 0, ymax: 1 },
            xScale: 'linear',
            yScale: 'linear',
            xLinearThresh: 1,
            yLinearThresh: 1,
            secondaryX: {
                enabled: true,
                scale: 'linear',
                linearThresh: 1,
                label: 'top',
                mode: 'independent'
            },
            secondaryY: {
                enabled: false,
                scale: 'linear',
                linearThresh: 1,
                label: 'right',
                mode: 'independent'
            },
            title: 'Fixture Axis',
            xTitle: 'time',
            yTitle: 'value',
            xCategories: ['A', 'B', 'C'],
            yCategories: null,
            backgroundColor: [0.95, 0.97, 1, 1],
            backgroundVisible: true,
            theme: {
                xLabels: { format: 'eng' },
                yLabels: { format: 'si' }
            },
            annotations: annotationFixture
        }
    ]
};
