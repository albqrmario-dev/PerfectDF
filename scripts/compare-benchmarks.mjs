import { readFile } from 'node:fs/promises';
const [beforePath, afterPath] = process.argv.slice(2);
if (!beforePath || !afterPath) throw new Error('Uso: node scripts/compare-benchmarks.mjs antes.json depois.json');
const before = JSON.parse(await readFile(beforePath, 'utf8')), after = JSON.parse(await readFile(afterPath, 'utf8'));
if (JSON.stringify(before.environment) !== JSON.stringify(after.environment)) console.warn('Ambientes diferentes: os tempos não são diretamente comparáveis.');
console.table(after.summary.map(sample => {
  const previous = before.summary.find(item => item.fixture === sample.fixture && item.operation === sample.operation);
  return { fixture: sample.fixture, operation: sample.operation, beforeMs: previous?.medianMs, afterMs: sample.medianMs,
    changePercent: previous?.medianMs ? Number((100 * (sample.medianMs / previous.medianMs - 1)).toFixed(1)) : null };
}));
