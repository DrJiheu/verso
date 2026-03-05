export const legacyUnversionedFixture: unknown = {
    annotations: [
        {
            kind: 'textbox',
            id: 'legacy-text',
            position: { x: 12.5, y: 33.25, ref: 'data' },
            content: 'Legacy text',
            fontsize: '14px',
            background: '#fff8c0',
            border_width: 2
        },
        {
            kind: 'span',
            id: 'legacy-band',
            orient: 'x',
            low: 2,
            high: 8,
            color: 'rgba(0, 160, 255, 0.2)',
            stroke: '#0088cc',
            strokeWidth: 1
        },
        {
            kind: 'rect',
            id: 'legacy-box',
            x1: 5,
            y1: 10,
            x2: 18,
            y2: 24,
            fill: 'rgba(10, 20, 30, 0.2)',
            stroke: '#102030',
            strokeWidth: 3
        },
        {
            kind: 'arrow',
            id: 'legacy-line',
            from: { x: 1, y: 2 },
            to: { x: 9, y: 15 },
            stroke: '#cc0000',
            lineWidth: 4,
            arrowEnd: true
        }
    ],
    order: ['legacy-band', 'legacy-text', 'legacy-line', 'legacy-box']
};

export const legacyV1Fixture: unknown = {
    annotationSchemaVersion: 1,
    items: [
        {
            type: 'callout',
            id: 'legacy-callout',
            target: { x: 20, y: 30, ref: 'data' },
            textPos: { x: 0.7, y: 0.85, ref: 'axes' },
            content: 'Legacy callout',
            leaderColor: '#334455',
            leaderWidth: 2
        },
        {
            type: 'text',
            id: 'legacy-v1-text',
            x: 0.2,
            y: 0.1,
            ref: 'axes',
            text: 'v1 text'
        }
    ],
    zOrder: ['legacy-v1-text', 'legacy-callout']
};
