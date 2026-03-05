import { Axis } from '../scene/axis';
import { AnnotationManager } from '../ui/annotations';
import { ANNOTATION_SCHEMA_VERSION, migrateAnnotationSnapshot } from '../ui/annotation_serialization';
import { legacyUnversionedFixture, legacyV1Fixture } from './fixtures/annotation_migration_fixtures';
import { recordTestFailure, recordTestSuccess } from './runtime';

function describe(name: string, fn: () => void): void {
    console.log(`\n[${name}]`);
    fn();
}

function it(name: string, fn: () => void): void {
    try {
        fn();
        recordTestSuccess();
        console.log(`  OK ${name}`);
    } catch (e) {
        recordTestFailure();
        console.error(`  FAIL ${name}`);
        console.error(`    ${e}`);
    }
}

function expect(condition: boolean, message: string): void {
    if (!condition) throw new Error(message);
}

type Env = {
    container: HTMLDivElement;
    axis: Axis;
    annotations: AnnotationManager;
    cleanup: () => void;
};

function createEnv(): Env {
    const rect = new DOMRect(0, 0, 800, 600);
    const container = document.createElement('div');
    container.style.position = 'relative';
    container.style.width = '800px';
    container.style.height = '600px';
    (container as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect = () => rect;
    document.body.appendChild(container);

    const axis = new Axis();
    axis.setOpts({
        viewport: { x: 0, y: 0, w: 1, h: 1 },
        margins: { left: 0, right: 0, top: 0, bottom: 0 }
    });
    axis.limits.xmin.set(0);
    axis.limits.xmax.set(100);
    axis.limits.ymin.set(0);
    axis.limits.ymax.set(100);

    const annotations = new AnnotationManager(axis, container);
    axis.annotations = annotations;

    return {
        container,
        axis,
        annotations,
        cleanup: () => {
            annotations.dispose();
            container.remove();
        }
    };
}

function defineAnnotationSerializationTests(): void {
    describe('Annotation Serialization/Migration', () => {
        it('should export schema v2 snapshot with deterministic order', () => {
            const env = createEnv();
            try {
                const textId = env.annotations.addText({ x: 10, y: 20, text: 'A' });
                const boxId = env.annotations.addBox({ xmin: 1, xmax: 2, ymin: 3, ymax: 4 });
                const lineId = env.annotations.addLine({ x1: 0, y1: 0, x2: 5, y2: 6 });
                env.annotations.setOrder([lineId, textId, boxId]);

                const snapshot = env.annotations.exportSnapshot();
                expect(snapshot.annotationSchemaVersion === ANNOTATION_SCHEMA_VERSION, 'Unexpected schema version');
                expect(snapshot.annotations.length === 3, 'Expected 3 exported annotations');
                expect(snapshot.order[0] === lineId && snapshot.order[1] === textId && snapshot.order[2] === boxId, 'Unexpected exported order');
            } finally {
                env.cleanup();
            }
        });

        it('should import unversioned legacy payload through migration', () => {
            const env = createEnv();
            try {
                const result = env.annotations.importSnapshot(legacyUnversionedFixture);
                expect(result.schemaVersion === ANNOTATION_SCHEMA_VERSION, 'Unexpected imported schema version');
                expect(result.imported === 4, 'Expected 4 imported migrated annotations');
                expect(result.dropped === 0, 'Expected no dropped migrated annotations');

                const text = env.annotations.getAnnotationById('legacy-text');
                expect(text?.type === 'text', 'Expected migrated text annotation');
                if (text?.type === 'text') {
                    expect(text.text === 'Legacy text', 'Expected migrated text content');
                    expect(text.borderWidth === 2, 'Expected migrated text border width');
                }

                const line = env.annotations.getAnnotationById('legacy-line');
                expect(line?.type === 'line', 'Expected migrated line annotation');
                if (line?.type === 'line') {
                    expect(line.arrowEnd === true, 'Expected migrated line arrowEnd');
                    expect(line.width === 4, 'Expected migrated line width');
                }
            } finally {
                env.cleanup();
            }
        });

        it('should import schema v1 payload and preserve z-order migration', () => {
            const env = createEnv();
            try {
                const result = env.annotations.importSnapshot(legacyV1Fixture);
                expect(result.migratedFromVersion === 1, 'Expected v1 migration marker');
                expect(result.imported === 2, 'Expected 2 imported v1 annotations');

                const order = env.annotations.getOrderedIds();
                expect(order.length === 2, 'Expected 2 ordered ids after import');
                expect(order[0] === 'legacy-v1-text', 'Expected migrated v1 z-order first id');
                expect(order[1] === 'legacy-callout', 'Expected migrated v1 z-order second id');

                const callout = env.annotations.getAnnotationById('legacy-callout');
                expect(callout?.type === 'callout', 'Expected migrated callout');
                if (callout?.type === 'callout') {
                    expect(callout.lineColor === '#334455', 'Expected migrated callout lineColor');
                    expect(callout.lineWidth === 2, 'Expected migrated callout lineWidth');
                }
            } finally {
                env.cleanup();
            }
        });

        it('should merge without replacing and skip duplicate ids', () => {
            const env = createEnv();
            try {
                env.annotations.addText({ id: 'legacy-v1-text', x: 1, y: 1, text: 'existing' });
                const result = env.annotations.importSnapshot(legacyV1Fixture, { replace: false });
                expect(result.replaced === false, 'Expected merge mode');
                expect(result.imported === 1, 'Expected one imported item due to duplicate skip');
                expect(result.dropped >= 1, 'Expected dropped duplicate item');

                const text = env.annotations.getAnnotationById('legacy-v1-text');
                expect(text?.type === 'text', 'Expected existing text annotation');
                if (text?.type === 'text') {
                    expect(text.text === 'existing', 'Expected existing annotation to remain unchanged');
                }
            } finally {
                env.cleanup();
            }
        });

        it('should expose migration helper for fixtures', () => {
            const migrated = migrateAnnotationSnapshot(legacyUnversionedFixture);
            expect(migrated.snapshot.annotationSchemaVersion === ANNOTATION_SCHEMA_VERSION, 'Expected migrated snapshot schema');
            expect(migrated.snapshot.annotations.length === 4, 'Expected migrated fixture annotation count');
        });
    });
}

export function runAnnotationSerializationTests(): void {
    console.log('Annotation Serialization Tests');
    defineAnnotationSerializationTests();
}
