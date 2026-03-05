import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

describe('phase25f visual matrix coverage', () => {
    it('registers phase25 scene handlers in visual regression scenes', async () => {
        const scenePath = join(ROOT, 'src', 'demo', 'visual_regression_scenes.ts');
        const text = await readFile(scenePath, 'utf8');
        expect(text).toContain("'phase25b'");
        expect(text).toContain("'phase25c'");
        expect(text).toContain("'phase25d'");
        expect(text).toContain("'phase25e'");
        expect(text).toContain('runPhase25BScene');
        expect(text).toContain('runPhase25CScene');
        expect(text).toContain('runPhase25DScene');
        expect(text).toContain('runPhase25EScene');
    });

    it('ships phase25 visual matrix entries in the visual regression runner', async () => {
        const runnerPath = join(ROOT, 'tools', 'visual', 'run-visual-regression.mjs');
        const text = await readFile(runnerPath, 'utf8');
        expect(text).toContain('phase25:');
        expect(text).toContain("scene=phase25b");
        expect(text).toContain("scene=phase25c");
        expect(text).toContain("scene=phase25d");
        expect(text).toContain("scene=phase25e");
        expect(text).toContain('const MATRIX');
    });
});
