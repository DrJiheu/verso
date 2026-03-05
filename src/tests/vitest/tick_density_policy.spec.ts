import { generateTicks, resolveTickDensityPolicy } from '../../scene/ticks';

describe('Tick density policy', () => {
    it('adapts density with viewport span', () => {
        const small = resolveTickDensityPolicy('linear', 180);
        const large = resolveTickDensityPolicy('linear', 1200);

        expect(small.targetPx).toBeGreaterThan(large.targetPx);
        expect(small.maxCount).toBeLessThanOrEqual(large.maxCount);
    });

    it('uses more conservative density on log scale', () => {
        const linear = resolveTickDensityPolicy('linear', 600);
        const log = resolveTickDensityPolicy('log', 600);

        expect(log.targetPx).toBeGreaterThan(linear.targetPx);
        expect(log.maxCount).toBeLessThanOrEqual(linear.maxCount);
    });

    it('applies adaptive defaults when tick options omit targetPx/min/max', () => {
        const tight = generateTicks(0, 100, { scale: 'linear', linearThresh: 1, pixelSpan: 180, includeZero: true });
        const roomy = generateTicks(0, 100, { scale: 'linear', linearThresh: 1, pixelSpan: 1200, includeZero: true });

        expect(tight.major.length).toBeLessThanOrEqual(roomy.major.length);
    });
});
