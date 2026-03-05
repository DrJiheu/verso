import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const out = {
    report: 'benchmarks/baseline.stress.json',
    budgets: 'benchmarks/budgets.json'
  };

  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--report' && i + 1 < argv.length) {
      out.report = argv[++i];
      continue;
    }
    if (arg === '--budgets' && i + 1 < argv.length) {
      out.budgets = argv[++i];
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }

  return out;
}

function readJson(filePath) {
  const absPath = path.resolve(filePath);
  if (!fs.existsSync(absPath)) {
    throw new Error(`Missing file: ${absPath}`);
  }
  const text = fs.readFileSync(absPath, 'utf8');
  return JSON.parse(text);
}

function asNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`Invalid numeric metric: ${label}`);
  }
  return value;
}

function resultLine(ok, name, actual, target, op) {
  const verdict = ok ? 'PASS' : 'FAIL';
  return `${verdict} ${name}: ${actual.toFixed(3)} ${op} ${target.toFixed(3)}`;
}

function main() {
  const args = parseArgs(process.argv);
  const report = readJson(args.report);
  const budgets = readJson(args.budgets);

  const scenario = report?.config?.scenario;
  if (typeof scenario !== 'string' || scenario.length === 0) {
    throw new Error('Report is missing config.scenario');
  }

  const scenarioBudget = budgets?.[scenario];
  if (!scenarioBudget || typeof scenarioBudget !== 'object') {
    throw new Error(`Missing budget for scenario "${scenario}"`);
  }

  const checks = [];
  const metrics = report?.metrics ?? {};

  if (scenarioBudget.frameMsP95Max !== undefined) {
    checks.push({
      name: 'frameMs.p95',
      actual: asNumber(metrics?.frameMs?.p95, 'metrics.frameMs.p95'),
      target: asNumber(scenarioBudget.frameMsP95Max, 'budgets.frameMsP95Max'),
      op: '<='
    });
  }
  if (scenarioBudget.compileMsP95Max !== undefined) {
    checks.push({
      name: 'compileMs.p95',
      actual: asNumber(metrics?.compileMs?.p95, 'metrics.compileMs.p95'),
      target: asNumber(scenarioBudget.compileMsP95Max, 'budgets.compileMsP95Max'),
      op: '<='
    });
  }
  if (scenarioBudget.encodeMsP95Max !== undefined) {
    checks.push({
      name: 'encodeMs.p95',
      actual: asNumber(metrics?.encodeMs?.p95, 'metrics.encodeMs.p95'),
      target: asNumber(scenarioBudget.encodeMsP95Max, 'budgets.encodeMsP95Max'),
      op: '<='
    });
  }
  if (scenarioBudget.fpsP50Min !== undefined) {
    checks.push({
      name: 'fps.p50',
      actual: asNumber(metrics?.fps?.p50, 'metrics.fps.p50'),
      target: asNumber(scenarioBudget.fpsP50Min, 'budgets.fpsP50Min'),
      op: '>='
    });
  }
  if (scenarioBudget.interactivityLatencyMsP95Max !== undefined) {
    checks.push({
      name: 'interactivityLatencyMs.p95',
      actual: asNumber(metrics?.interactivityLatencyMs?.p95, 'metrics.interactivityLatencyMs.p95'),
      target: asNumber(scenarioBudget.interactivityLatencyMsP95Max, 'budgets.interactivityLatencyMsP95Max'),
      op: '<='
    });
  }
  if (scenarioBudget.liveGpuBytesMax !== undefined) {
    checks.push({
      name: 'liveGpuBytes',
      actual: asNumber(metrics?.liveGpuBytes, 'metrics.liveGpuBytes'),
      target: asNumber(scenarioBudget.liveGpuBytesMax, 'budgets.liveGpuBytesMax'),
      op: '<='
    });
  }
  if (scenarioBudget.jsHeapUsedBytesMax !== undefined && metrics?.jsHeapUsedBytes !== null) {
    checks.push({
      name: 'jsHeapUsedBytes',
      actual: asNumber(metrics?.jsHeapUsedBytes, 'metrics.jsHeapUsedBytes'),
      target: asNumber(scenarioBudget.jsHeapUsedBytesMax, 'budgets.jsHeapUsedBytesMax'),
      op: '<='
    });
  }

  if (checks.length === 0) {
    throw new Error(`No checks configured for scenario "${scenario}"`);
  }

  let failures = 0;
  for (const check of checks) {
    const ok = check.op === '<='
      ? check.actual <= check.target
      : check.actual >= check.target;
    console.log(resultLine(ok, check.name, check.actual, check.target, check.op));
    if (!ok) failures += 1;
  }

  console.log(`Scenario: ${scenario}`);
  console.log(`Report: ${path.resolve(args.report)}`);
  console.log(`Budgets: ${path.resolve(args.budgets)}`);

  if (failures > 0) {
    throw new Error(`Performance budget check failed (${failures} violation${failures > 1 ? 's' : ''}).`);
  }
}

main();
