export interface TestStats {
    passed: number;
    failed: number;
}

const stats: TestStats = {
    passed: 0,
    failed: 0
};

export function resetTestStats(): void {
    stats.passed = 0;
    stats.failed = 0;
}

export function recordTestSuccess(): void {
    stats.passed += 1;
}

export function recordTestFailure(): void {
    stats.failed += 1;
}

export function getTestStats(): TestStats {
    return { ...stats };
}
