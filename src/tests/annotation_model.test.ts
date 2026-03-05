import { Observable } from '../reactive/observable';
import { ArrowAnnotation } from '../scene/annotation_model';
import { AnnotationTool } from '../interaction/annotation_tool';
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

function defineAnnotationModelTests(): void {
describe('Annotation Model', () => {
    it('ArrowAnnotation.containsPoint should detect points near line segment', () => {
        const arrow = new ArrowAnnotation('a1', 0, 0, 100, 0);
        expect(arrow.containsPoint(50, 2, 5), 'Expected near-line point to hit');
        expect(!arrow.containsPoint(50, 20, 5), 'Expected far point to miss');
    });

    it('AnnotationTool create-arrow mode should create an arrow', () => {
        const annotations = new Observable<any[]>([]);
        const tool = new AnnotationTool(annotations as any);
        tool.setMode('create-arrow');
        const handled = tool.onMouseDown(10, 20);
        expect(handled, 'Expected create-arrow mousedown to be handled');
        expect(annotations.get().length === 1, 'Expected one annotation to be created');
        expect(annotations.get()[0].type === 'arrow', 'Expected created annotation type to be arrow');
    });
});
}

export function runAnnotationModelTests(): void {
    console.log('Annotation model tests');
    defineAnnotationModelTests();
}
