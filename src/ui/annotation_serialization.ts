import type {
    AnnotationRecord,
    BandAnnotationOptions,
    BoxAnnotationOptions,
    CalloutAnnotationOptions,
    CoordRef,
    LineAnnotationOptions,
    PathAnnotationOptions,
    TextAnnotationOptions
} from './annotations';

export const ANNOTATION_SCHEMA_VERSION = 2 as const;

export interface AnnotationSnapshotV2 {
    annotationSchemaVersion: typeof ANNOTATION_SCHEMA_VERSION;
    annotations: AnnotationRecord[];
    order: string[];
}

export interface AnnotationImportOptions {
    replace?: boolean;
}

export interface AnnotationImportResult {
    schemaVersion: number;
    migratedFromVersion: number | null;
    replaced: boolean;
    imported: number;
    dropped: number;
    warnings: string[];
}

export interface AnnotationMutationApi {
    addText(opts: TextAnnotationOptions): string;
    addBand(opts: BandAnnotationOptions): string;
    addBox(opts: BoxAnnotationOptions): string;
    addLine(opts: LineAnnotationOptions): string;
    addCallout(opts: CalloutAnnotationOptions): string;
    addPath(opts: PathAnnotationOptions): string;
    removeAnnotation(id: string): void;
    setOrder(ids: string[]): void;
    getOrderedIds(): string[];
    getAnnotationById(id: string): AnnotationRecord | null;
}

function isObject(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null;
}

function asObject(v: unknown): Record<string, unknown> | null {
    return isObject(v) ? v : null;
}

function toStringOrUndefined(v: unknown): string | undefined {
    if (typeof v === 'string') return v;
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
    return undefined;
}

function toNumberOrUndefined(v: unknown): number | undefined {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string') {
        const parsed = Number(v);
        if (Number.isFinite(parsed)) return parsed;
    }
    return undefined;
}

function toBooleanOrUndefined(v: unknown): boolean | undefined {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string') {
        const s = v.toLowerCase();
        if (s === 'true') return true;
        if (s === 'false') return false;
    }
    return undefined;
}

function toStringArray(v: unknown): string[] {
    if (!Array.isArray(v)) return [];
    const out: string[] = [];
    for (const item of v) {
        const s = toStringOrUndefined(item);
        if (s) out.push(s);
    }
    return out;
}

function toCoordRef(v: unknown): CoordRef | undefined {
    if (v === 'data' || v === 'axes' || v === 'figure' || v === 'pixel') {
        return v;
    }
    return undefined;
}

function normalizeAxis(v: unknown): 'x' | 'y' | undefined {
    if (v === 'x' || v === 'y') return v;
    if (v === 'horizontal') return 'x';
    if (v === 'vertical') return 'y';
    return undefined;
}

function normalizeType(raw: Record<string, unknown>): AnnotationRecord['type'] | null {
    const direct = toStringOrUndefined(raw.type) ?? toStringOrUndefined(raw.kind) ?? toStringOrUndefined(raw.annotationType);
    const type = direct?.toLowerCase();

    if (type === 'text' || type === 'textbox' || type === 'label' || type === 'textannotation') return 'text';
    if (type === 'band' || type === 'span' || type === 'range' || type === 'bandannotation') return 'band';
    if (type === 'box' || type === 'rect' || type === 'rectangle' || type === 'bbox' || type === 'boxannotation') return 'box';
    if (type === 'line' || type === 'arrow' || type === 'segment' || type === 'lineannotation') return 'line';
    if (type === 'callout' || type === 'annotation' || type === 'note' || type === 'calloutannotation') return 'callout';
    if (type === 'path' || type === 'polyline' || type === 'polygon' || type === 'curve' || type === 'spline' || type === 'pathannotation') return 'path';

    if (raw.target !== undefined && (raw.textPos !== undefined || raw.textX !== undefined || raw.textY !== undefined)) {
        return 'callout';
    }
    if (Array.isArray(raw.points) || Array.isArray(raw.path) || Array.isArray(raw.vertices)) {
        return 'path';
    }
    if ((raw.x1 !== undefined || raw.from !== undefined) && (raw.x2 !== undefined || raw.to !== undefined)) {
        return 'line';
    }
    if ((raw.xmin !== undefined || raw.x1 !== undefined) && (raw.ymin !== undefined || raw.y1 !== undefined)) {
        return 'box';
    }
    if (raw.min !== undefined && raw.max !== undefined) {
        return 'band';
    }
    if (raw.text !== undefined || raw.content !== undefined || raw.label !== undefined) {
        return 'text';
    }
    return null;
}

function normalizeText(raw: Record<string, unknown>, fallbackId: string): AnnotationRecord | null {
    const position = asObject(raw.position) ?? asObject(raw.pos);
    const id = toStringOrUndefined(raw.id) ?? fallbackId;
    const x = toNumberOrUndefined(raw.x) ?? toNumberOrUndefined(position?.x) ?? 0;
    const y = toNumberOrUndefined(raw.y) ?? toNumberOrUndefined(position?.y) ?? 0;
    const text = toStringOrUndefined(raw.text) ?? toStringOrUndefined(raw.content) ?? toStringOrUndefined(raw.label);
    if (!text) return null;

    const fontSizeRaw = toStringOrUndefined(raw.fontSize) ?? toStringOrUndefined(raw.fontsize);
    const sizeNum = toNumberOrUndefined(raw.size);
    const fontSize = fontSizeRaw ?? (sizeNum !== undefined ? `${sizeNum}px` : undefined);

    return {
        type: 'text',
        id,
        x,
        y,
        ref: toCoordRef(raw.ref) ?? toCoordRef(raw.coord) ?? toCoordRef(position?.ref),
        text,
        color: toStringOrUndefined(raw.color),
        opacity: toNumberOrUndefined(raw.opacity),
        interactive: toBooleanOrUndefined(raw.interactive),
        bgColor: toStringOrUndefined(raw.bgColor) ?? toStringOrUndefined(raw.background),
        bgOpacity: toNumberOrUndefined(raw.bgOpacity),
        borderColor: toStringOrUndefined(raw.borderColor) ?? toStringOrUndefined(raw.border_color),
        borderWidth: toNumberOrUndefined(raw.borderWidth) ?? toNumberOrUndefined(raw.border_width),
        padding: toStringOrUndefined(raw.padding),
        borderRadius: toStringOrUndefined(raw.borderRadius),
        fontSize,
        fontFamily: toStringOrUndefined(raw.fontFamily),
        align: toStringOrUndefined(raw.align) as TextAnnotationOptions['align'] | undefined,
        baseline: toStringOrUndefined(raw.baseline) as TextAnnotationOptions['baseline'] | undefined,
        wrapWidth: toNumberOrUndefined(raw.wrapWidth),
        layer: toStringOrUndefined(raw.layer),
        boxStyle: toStringOrUndefined(raw.boxStyle) as TextAnnotationOptions['boxStyle'] | undefined,
        rounding: toNumberOrUndefined(raw.rounding),
        toothSize: toNumberOrUndefined(raw.toothSize),
        width: toNumberOrUndefined(raw.width),
        height: toNumberOrUndefined(raw.height),
        rotation: toNumberOrUndefined(raw.rotation),
        useAnalytic: toBooleanOrUndefined(raw.useAnalytic),
        batchGroup: toStringOrUndefined(raw.batchGroup)
    };
}

function normalizeBand(raw: Record<string, unknown>, fallbackId: string): AnnotationRecord | null {
    const id = toStringOrUndefined(raw.id) ?? fallbackId;
    const axis = normalizeAxis(raw.axis) ?? normalizeAxis(raw.orient) ?? 'x';
    let min = toNumberOrUndefined(raw.min) ?? toNumberOrUndefined(raw.low) ?? toNumberOrUndefined(raw.start);
    let max = toNumberOrUndefined(raw.max) ?? toNumberOrUndefined(raw.high) ?? toNumberOrUndefined(raw.end);
    if (min === undefined || max === undefined) {
        if (axis === 'x') {
            min = toNumberOrUndefined(raw.xmin) ?? min;
            max = toNumberOrUndefined(raw.xmax) ?? max;
        } else {
            min = toNumberOrUndefined(raw.ymin) ?? min;
            max = toNumberOrUndefined(raw.ymax) ?? max;
        }
    }
    if (min === undefined || max === undefined) return null;
    if (min > max) [min, max] = [max, min];

    return {
        type: 'band',
        id,
        axis,
        min,
        max,
        color: toStringOrUndefined(raw.color),
        opacity: toNumberOrUndefined(raw.opacity),
        edgeColor: toStringOrUndefined(raw.edgeColor) ?? toStringOrUndefined(raw.stroke),
        edgeWidth: toNumberOrUndefined(raw.edgeWidth) ?? toNumberOrUndefined(raw.strokeWidth),
        label: toStringOrUndefined(raw.label),
        labelColor: toStringOrUndefined(raw.labelColor),
        labelFontSize: toStringOrUndefined(raw.labelFontSize),
        labelAlign: toStringOrUndefined(raw.labelAlign) as BandAnnotationOptions['labelAlign'] | undefined,
        layer: toStringOrUndefined(raw.layer),
        batchGroup: toStringOrUndefined(raw.batchGroup)
    };
}

function normalizeBox(raw: Record<string, unknown>, fallbackId: string): AnnotationRecord | null {
    const id = toStringOrUndefined(raw.id) ?? fallbackId;
    let xmin = toNumberOrUndefined(raw.xmin) ?? toNumberOrUndefined(raw.x1);
    let xmax = toNumberOrUndefined(raw.xmax) ?? toNumberOrUndefined(raw.x2);
    let ymin = toNumberOrUndefined(raw.ymin) ?? toNumberOrUndefined(raw.y1);
    let ymax = toNumberOrUndefined(raw.ymax) ?? toNumberOrUndefined(raw.y2);
    if (xmin === undefined || xmax === undefined || ymin === undefined || ymax === undefined) {
        return null;
    }
    if (xmin > xmax) [xmin, xmax] = [xmax, xmin];
    if (ymin > ymax) [ymin, ymax] = [ymax, ymin];

    return {
        type: 'box',
        id,
        xmin,
        xmax,
        ymin,
        ymax,
        visible: toBooleanOrUndefined(raw.visible),
        color: toStringOrUndefined(raw.color) ?? toStringOrUndefined(raw.fill),
        opacity: toNumberOrUndefined(raw.opacity),
        edgeColor: toStringOrUndefined(raw.edgeColor) ?? toStringOrUndefined(raw.stroke),
        edgeWidth: toNumberOrUndefined(raw.edgeWidth) ?? toNumberOrUndefined(raw.strokeWidth),
        label: toStringOrUndefined(raw.label),
        labelColor: toStringOrUndefined(raw.labelColor),
        labelFontSize: toStringOrUndefined(raw.labelFontSize),
        labelAlign: toStringOrUndefined(raw.labelAlign) as BoxAnnotationOptions['labelAlign'] | undefined,
        layer: toStringOrUndefined(raw.layer),
        insetId: toStringOrUndefined(raw.insetId),
        batchGroup: toStringOrUndefined(raw.batchGroup)
    };
}

function normalizeLine(raw: Record<string, unknown>, fallbackId: string): AnnotationRecord | null {
    const id = toStringOrUndefined(raw.id) ?? fallbackId;
    const from = asObject(raw.from);
    const to = asObject(raw.to);
    const x1 = toNumberOrUndefined(raw.x1) ?? toNumberOrUndefined(raw.xstart) ?? toNumberOrUndefined(from?.x);
    const y1 = toNumberOrUndefined(raw.y1) ?? toNumberOrUndefined(raw.ystart) ?? toNumberOrUndefined(from?.y);
    const x2 = toNumberOrUndefined(raw.x2) ?? toNumberOrUndefined(raw.xend) ?? toNumberOrUndefined(to?.x);
    const y2 = toNumberOrUndefined(raw.y2) ?? toNumberOrUndefined(raw.yend) ?? toNumberOrUndefined(to?.y);
    if (x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined) return null;

    return {
        type: 'line',
        id,
        x1,
        y1,
        x2,
        y2,
        color: toStringOrUndefined(raw.color) ?? toStringOrUndefined(raw.stroke),
        width: toNumberOrUndefined(raw.width) ?? toNumberOrUndefined(raw.lineWidth),
        opacity: toNumberOrUndefined(raw.opacity),
        arrowStart: toBooleanOrUndefined(raw.arrowStart),
        arrowEnd: toBooleanOrUndefined(raw.arrowEnd) ?? true,
        arrowSize: toNumberOrUndefined(raw.arrowSize),
        dashed: toBooleanOrUndefined(raw.dashed),
        label: toStringOrUndefined(raw.label),
        labelColor: toStringOrUndefined(raw.labelColor),
        labelFontSize: toStringOrUndefined(raw.labelFontSize),
        labelAlign: toStringOrUndefined(raw.labelAlign) as LineAnnotationOptions['labelAlign'] | undefined,
        labelOffsetPx: toNumberOrUndefined(raw.labelOffsetPx),
        layer: toStringOrUndefined(raw.layer),
        batchGroup: toStringOrUndefined(raw.batchGroup)
    };
}

function normalizeCallout(raw: Record<string, unknown>, fallbackId: string): AnnotationRecord | null {
    const id = toStringOrUndefined(raw.id) ?? fallbackId;
    const target = asObject(raw.target);
    const textPos = asObject(raw.textPos) ?? asObject(raw.textPosition);

    const targetX = toNumberOrUndefined(raw.targetX) ?? toNumberOrUndefined(target?.x);
    const targetY = toNumberOrUndefined(raw.targetY) ?? toNumberOrUndefined(target?.y);
    const textX = toNumberOrUndefined(raw.textX) ?? toNumberOrUndefined(textPos?.x);
    const textY = toNumberOrUndefined(raw.textY) ?? toNumberOrUndefined(textPos?.y);
    const text = toStringOrUndefined(raw.text) ?? toStringOrUndefined(raw.content) ?? toStringOrUndefined(raw.label);
    if (targetX === undefined || targetY === undefined || textX === undefined || textY === undefined || !text) {
        return null;
    }

    return {
        type: 'callout',
        id,
        targetX,
        targetY,
        targetRef: toCoordRef(raw.targetRef) ?? toCoordRef(target?.ref),
        textX,
        textY,
        textRef: toCoordRef(raw.textRef) ?? toCoordRef(textPos?.ref),
        text,
        color: toStringOrUndefined(raw.color),
        fontSize: toStringOrUndefined(raw.fontSize),
        fontFamily: toStringOrUndefined(raw.fontFamily),
        align: toStringOrUndefined(raw.align) as CalloutAnnotationOptions['align'] | undefined,
        baseline: toStringOrUndefined(raw.baseline) as CalloutAnnotationOptions['baseline'] | undefined,
        wrapWidth: toNumberOrUndefined(raw.wrapWidth),
        opacity: toNumberOrUndefined(raw.opacity),
        bgColor: toStringOrUndefined(raw.bgColor),
        bgOpacity: toNumberOrUndefined(raw.bgOpacity),
        borderColor: toStringOrUndefined(raw.borderColor),
        borderWidth: toNumberOrUndefined(raw.borderWidth),
        padding: toStringOrUndefined(raw.padding),
        borderRadius: toStringOrUndefined(raw.borderRadius),
        lineColor: toStringOrUndefined(raw.lineColor) ?? toStringOrUndefined(raw.leaderColor),
        lineWidth: toNumberOrUndefined(raw.lineWidth) ?? toNumberOrUndefined(raw.leaderWidth),
        lineOpacity: toNumberOrUndefined(raw.lineOpacity),
        arrowEnd: toBooleanOrUndefined(raw.arrowEnd),
        arrowSize: toNumberOrUndefined(raw.arrowSize),
        layer: toStringOrUndefined(raw.layer),
        batchGroup: toStringOrUndefined(raw.batchGroup)
    };
}

function normalizePath(raw: Record<string, unknown>, fallbackId: string): AnnotationRecord | null {
    const id = toStringOrUndefined(raw.id) ?? fallbackId;
    const source = (Array.isArray(raw.points) ? raw.points :
        Array.isArray(raw.path) ? raw.path :
            Array.isArray(raw.vertices) ? raw.vertices :
                []) as unknown[];
    const points: Array<{ x: number; y: number }> = [];

    for (const entry of source) {
        if (Array.isArray(entry) && entry.length >= 2) {
            const x = toNumberOrUndefined(entry[0]);
            const y = toNumberOrUndefined(entry[1]);
            if (x !== undefined && y !== undefined) {
                points.push({ x, y });
            }
            continue;
        }
        const obj = asObject(entry);
        if (!obj) continue;
        const x = toNumberOrUndefined(obj.x);
        const y = toNumberOrUndefined(obj.y);
        if (x !== undefined && y !== undefined) {
            points.push({ x, y });
        }
    }

    if (points.length < 2) return null;

    return {
        type: 'path',
        id,
        points,
        ref: toCoordRef(raw.ref) ?? toCoordRef(raw.coord),
        color: toStringOrUndefined(raw.color) ?? toStringOrUndefined(raw.stroke),
        width: toNumberOrUndefined(raw.width) ?? toNumberOrUndefined(raw.strokeWidth),
        opacity: toNumberOrUndefined(raw.opacity),
        dashed: toBooleanOrUndefined(raw.dashed),
        closed: toBooleanOrUndefined(raw.closed),
        smooth: toBooleanOrUndefined(raw.smooth),
        smoothTension: toNumberOrUndefined(raw.smoothTension),
        label: toStringOrUndefined(raw.label) ?? toStringOrUndefined(raw.text),
        labelColor: toStringOrUndefined(raw.labelColor),
        labelFontSize: toStringOrUndefined(raw.labelFontSize),
        layer: toStringOrUndefined(raw.layer),
        batchGroup: toStringOrUndefined(raw.batchGroup)
    };
}

function normalizeAnnotationRecord(raw: unknown, fallbackId: string): AnnotationRecord | null {
    if (!isObject(raw)) return null;
    const type = normalizeType(raw);
    if (!type) return null;
    if (type === 'text') return normalizeText(raw, fallbackId);
    if (type === 'band') return normalizeBand(raw, fallbackId);
    if (type === 'box') return normalizeBox(raw, fallbackId);
    if (type === 'line') return normalizeLine(raw, fallbackId);
    if (type === 'path') return normalizePath(raw, fallbackId);
    return normalizeCallout(raw, fallbackId);
}

function collectLegacyEntries(payload: unknown): {
    schemaVersion: number;
    migratedFromVersion: number | null;
    entries: unknown[];
    order: string[];
} {
    if (Array.isArray(payload)) {
        return { schemaVersion: ANNOTATION_SCHEMA_VERSION, migratedFromVersion: null, entries: payload, order: [] };
    }

    if (!isObject(payload)) {
        return { schemaVersion: ANNOTATION_SCHEMA_VERSION, migratedFromVersion: null, entries: [], order: [] };
    }

    const rawVersion = toNumberOrUndefined(payload.annotationSchemaVersion);
    const version = rawVersion ?? 1;
    const migratedFromVersion = version < ANNOTATION_SCHEMA_VERSION ? version : null;
    const entries =
        (Array.isArray(payload.annotations) ? payload.annotations : null) ??
        (Array.isArray(payload.items) ? payload.items : null) ??
        [];

    const order =
        toStringArray(payload.order).length > 0 ? toStringArray(payload.order) :
            toStringArray(payload.zOrder);

    return {
        schemaVersion: ANNOTATION_SCHEMA_VERSION,
        migratedFromVersion,
        entries,
        order
    };
}

export function migrateAnnotationSnapshot(payload: unknown): {
    snapshot: AnnotationSnapshotV2;
    migratedFromVersion: number | null;
    dropped: number;
    warnings: string[];
} {
    const parsed = collectLegacyEntries(payload);
    const annotations: AnnotationRecord[] = [];
    let dropped = 0;
    const warnings: string[] = [];

    for (let i = 0; i < parsed.entries.length; i++) {
        const normalized = normalizeAnnotationRecord(parsed.entries[i], `ann-${i + 1}`);
        if (!normalized) {
            dropped += 1;
            warnings.push(`Dropped invalid annotation at index ${i}`);
            continue;
        }
        annotations.push(normalized);
    }

    const known = new Set(annotations.map((a) => a.id).filter((id): id is string => typeof id === 'string' && id.length > 0));
    const order = parsed.order.filter((id) => known.has(id));
    if (order.length === 0) {
        for (const ann of annotations) {
            if (ann.id) order.push(ann.id);
        }
    } else {
        for (const ann of annotations) {
            if (ann.id && !order.includes(ann.id)) order.push(ann.id);
        }
    }

    return {
        snapshot: {
            annotationSchemaVersion: parsed.schemaVersion as typeof ANNOTATION_SCHEMA_VERSION,
            annotations,
            order
        },
        migratedFromVersion: parsed.migratedFromVersion,
        dropped,
        warnings
    };
}

export function exportAnnotationSnapshot(api: AnnotationMutationApi): AnnotationSnapshotV2 {
    const order = api.getOrderedIds();
    const annotations: AnnotationRecord[] = [];
    for (const id of order) {
        const record = api.getAnnotationById(id);
        if (!record) continue;
        annotations.push({ ...record });
    }
    return {
        annotationSchemaVersion: ANNOTATION_SCHEMA_VERSION,
        annotations,
        order: [...order]
    };
}

export function importAnnotationSnapshot(
    api: AnnotationMutationApi,
    payload: unknown,
    options: AnnotationImportOptions = {}
): AnnotationImportResult {
    const replace = options.replace !== false;
    const migrated = migrateAnnotationSnapshot(payload);

    if (replace) {
        for (const existingId of [...api.getOrderedIds()]) {
            api.removeAnnotation(existingId);
        }
    }

    let imported = 0;
    let dropped = migrated.dropped;
    const warnings = [...migrated.warnings];

    for (const ann of migrated.snapshot.annotations) {
        const id = ann.id;
        if (!replace && id && api.getAnnotationById(id)) {
            dropped += 1;
            warnings.push(`Skipped duplicate id "${id}" while merging`);
            continue;
        }

        if (ann.type === 'text') {
            const { type: _type, ...opts } = ann;
            api.addText(opts);
        } else if (ann.type === 'band') {
            const { type: _type, ...opts } = ann;
            api.addBand(opts);
        } else if (ann.type === 'box') {
            const { type: _type, ...opts } = ann;
            api.addBox(opts);
        } else if (ann.type === 'line') {
            const { type: _type, ...opts } = ann;
            api.addLine(opts);
        } else if (ann.type === 'path') {
            const { type: _type, ...opts } = ann;
            api.addPath(opts);
        } else {
            const { type: _type, ...opts } = ann;
            api.addCallout(opts);
        }
        imported += 1;
    }

    if (migrated.snapshot.order.length > 0) {
        api.setOrder(migrated.snapshot.order);
    }

    return {
        schemaVersion: ANNOTATION_SCHEMA_VERSION,
        migratedFromVersion: migrated.migratedFromVersion,
        replaced: replace,
        imported,
        dropped,
        warnings
    };
}
