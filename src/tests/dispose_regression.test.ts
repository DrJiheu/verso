/**
 * Regression: No post-dispose observable access from delayed annotation updates.
 */

import { Axis } from '../scene/axis';
import { AnnotationManager } from '../ui/annotations';
import { recordTestFailure, recordTestSuccess } from './runtime';

function describe(name: string, fn: () => void): void {
    console.log(`\n?? ${name}`);
    fn();
}

function it(name: string, fn: () => void): void {
    try {
        fn();
        recordTestSuccess();
        console.log(`  ? ${name}`);
    } catch (e) {
        recordTestFailure();
        console.error(`  ? ${name}`);
        console.error(`     ${e}`);
    }
}

function expect(condition: boolean, message: string) {
    if (!condition) throw new Error(message);
}

function defineDisposeRegressionTests(): void {
describe('Dispose Regression', () => {
    it('should ignore delayed updates after dispose', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);

        const axis = new Axis();
        const annotations = new AnnotationManager(axis, container);

        const callbacks: Array<() => void> = [];
        const originalSetTimeout = window.setTimeout;

        (window as any).setTimeout = (cb: () => void) => {
            callbacks.push(cb);
            return 0 as any;
        };

        let threw = false;
        try {
            annotations.addText({ x: 0, y: 0, text: 'Test' });
            annotations.dispose();
            for (const cb of callbacks) {
                cb();
            }
        } catch {
            threw = true;
        } finally {
            (window as any).setTimeout = originalSetTimeout;
            container.remove();
        }

        expect(!threw, 'Delayed update threw after dispose');
    });
});
}

export function runDisposeRegressionTests(): void {
    console.log('Dispose Regression Tests');
    console.log('='.repeat(50));
    defineDisposeRegressionTests();
}
