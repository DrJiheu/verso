# Performance Certification Matrix

Date: February 11, 2026

This defines how performance certification is tracked for release candidates.

## Source Of Truth

- Matrix file: `benchmarks/certification_matrix.json`
- Baseline stress report: `benchmarks/baseline.stress.json`
- Budget thresholds: `benchmarks/budgets.json`

## Tier Model

- `desktop-integrated`: integrated/mobile desktop-class GPUs.
- `desktop-discrete`: discrete desktop GPUs.

Each tier defines required metrics:

- `frameMs.p95` max
- `compileMs.p95` max
- `encodeMs.p95` max
- `fps.p50` min
- `interactivityLatencyMs.p95` max

## Entry Status

- `pending`: test run not yet recorded.
- `provisional`: initial measurement present; still requires confirmation.
- `certified`: validated for release gate.
- `retired`: no longer a supported target entry.

## Certification Workflow

1. Run benchmark mode on target machine: `/?bench=1`.
2. Save report under `benchmarks/certification/<entry-id>.json`.
3. Update `benchmarks/certification_matrix.json` entry:
   - set `report`
   - change `status` to `provisional` or `certified`
4. Validate budgets:
   - `npm run bench:check -- --report <report-path> --budgets benchmarks/budgets.json`
5. Run readiness check:
   - `npm run release:check`
   - strict release gate: `npm run release:check:v1`

## v1.0.0 Gate

Before `v1.0.0`, each declared tier must have at least one certified entry with a valid report file.
