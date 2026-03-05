import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        environment: 'jsdom',
        include: ['src/tests/vitest/**/*.spec.ts'],
        globals: true
    }
});
