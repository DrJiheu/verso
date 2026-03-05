/**
 * Test Runner - Runs all test suites
 */

import { runObservableTests } from './observable.test';
import { runLayoutTests } from './layout.test';
import { runTickLodTests } from './ticks_lod.test';
import { runDisposeRegressionTests } from './dispose_regression.test';
import { runUniformLayoutTests } from './uniform_layout.test';
import { runDataLoaderTests } from './data_loaders.test';
import { runAnnotationModelTests } from './annotation_model.test';
import { runInteractionPhaseDTests } from './interaction_phase_d.test';
import { runAnnotationHitIndexTests } from './annotation_hit_index.test';
import { runAnnotationSerializationTests } from './annotation_serialization.test';
import { getTestStats, resetTestStats } from './runtime';

export function runAllTests(): { passed: number; failed: number } {
    resetTestStats();
    console.log('WebGPU Chart Test Suite');
    console.log('='.repeat(50));
    console.log(`Started at: ${new Date().toISOString()}\n`);

    runObservableTests();
    runLayoutTests();
    runTickLodTests();
    runDisposeRegressionTests();
    runUniformLayoutTests();
    runDataLoaderTests();
    runAnnotationModelTests();
    runInteractionPhaseDTests();
    runAnnotationHitIndexTests();
    runAnnotationSerializationTests();

    const stats = getTestStats();
    console.log('\n' + '='.repeat(50));
    if (stats.failed > 0) {
        console.error(`Test suites completed with failures: ${stats.failed} failed, ${stats.passed} passed.`);
        throw new Error(`Test run failed: ${stats.failed} failed`);
    }

    console.log(`All tests passed: ${stats.passed} passed, ${stats.failed} failed.`);
    return stats;
}
