import * as mupdf from './vendor/mupdf/mupdf.js';
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] || 11;
const point = (x, y, m) => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];
const center = char => [(char.rect[0] + char.rect[2]) / 2, (char.rect[1] + char.rect[3]) / 2];
const inside = (char, bounds) => { const [x, y] = center(char); return x >= bounds[0] - .5 && x <= bounds[2] + .5 && y >= bounds[1] - .5 && y <= bounds[3] + .5; };
function baselines(chars) {
  const rows = [];
  for (const char of [...chars].sort((a, b) => a.y - b.y || a.rect[0] - b.rect[0])) {
    let row = rows.at(-1);
    if (!row || Math.abs(row.y - char.y) > Math.max(1.5, char.rawSize * .22)) { row = { y: char.y, chars: [] }; rows.push(row); }
    row.chars.push(char);
  }
  for (const row of rows) row.chars.sort((a, b) => a.rect[0] - b.rect[0]);
  return rows;
}
function segments(row) {
  const result = [];
  for (const char of row.chars) {
    let last = result.at(-1);
    if (!last || char.rect[0] - last.right > Math.max(6, char.rawSize * .7)) { last = { left: char.rect[0], right: char.rect[2], chars: [] }; result.push(last); }
    last.right = Math.max(last.right, char.rect[2]); last.chars.push(char);
  }
  return result.filter(part => part.chars.some(char => char.c.trim()));
}
function vectorGrid(page) {
  const lines = []; let overflow = false;
  const add = (a, b) => {
    if (lines.length >= 4000) { overflow = true; return; }
    if (Math.abs(a[1] - b[1]) < .8 && Math.abs(a[0] - b[0]) >= 8) lines.push({ axis: 'h', at: (a[1] + b[1]) / 2, lo: Math.min(a[0], b[0]), hi: Math.max(a[0], b[0]) });
    else if (Math.abs(a[0] - b[0]) < .8 && Math.abs(a[1] - b[1]) >= 8) lines.push({ axis: 'v', at: (a[0] + b[0]) / 2, lo: Math.min(a[1], b[1]), hi: Math.max(a[1], b[1]) });
  };
  const stroke = (path, _stroke, matrix, _cs, _color, alpha) => {
    if (alpha <= .01 || overflow) return;
    let first = null, current = null;
    path.walk({ moveTo(x, y) { first = current = point(x, y, matrix); }, lineTo(x, y) { const next = point(x, y, matrix); if (current) add(current, next); current = next; }, curveTo(_a, _b, _c, _d, x, y) { current = point(x, y, matrix); }, closePath() { if (first && current) add(current, first); current = first; } });
  };
  const device = new mupdf.Device({ strokePath: stroke, fillPath(path, _evenOdd, matrix, _cs, _color, alpha) {
    if (alpha <= .01 || overflow) return;
    // PDF writers can fill many thin border rectangles in a single path.
    // Inspect each closed contour instead of the bounds of the entire path.
    let points = [], curved = false;
    const flush = () => {
      if (!curved && points.length >= 3) {
        const xs = points.map(p => p[0]), ys = points.map(p => p[1]), rect = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], w = rect[2] - rect[0], h = rect[3] - rect[1];
        if (h <= 2.5 && w >= 8) add([rect[0], (rect[1] + rect[3]) / 2], [rect[2], (rect[1] + rect[3]) / 2]);
        if (w <= 2.5 && h >= 8) add([(rect[0] + rect[2]) / 2, rect[1]], [(rect[0] + rect[2]) / 2, rect[3]]);
      }
      points = []; curved = false;
    };
    path.walk({ moveTo(x, y) { flush(); points.push(point(x, y, matrix)); }, lineTo(x, y) { if (points.length < 8) points.push(point(x, y, matrix)); else curved = true; }, curveTo() { curved = true; }, closePath: flush }); flush();
  } });
  try { page.runPageContents(device, mupdf.Matrix.identity); device.close(); } finally { device.destroy(); }
  if (overflow) return [];
  const merged = [];
  for (const line of lines.sort((a, b) => a.axis.localeCompare(b.axis) || a.at - b.at || a.lo - b.lo)) {
    const existing = merged.findLast(other => other.axis === line.axis && Math.abs(other.at - line.at) <= 1 && other.hi + 2 >= line.lo && other.lo - 2 <= line.hi);
    if (existing) { existing.lo = Math.min(existing.lo, line.lo); existing.hi = Math.max(existing.hi, line.hi); } else merged.push({ ...line });
  }
  const parent = merged.map((_, i) => i), find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
  const hs = merged.flatMap((line, i) => line.axis === 'h' ? [{ line, i }] : []), vs = merged.flatMap((line, i) => line.axis === 'v' ? [{ line, i }] : []);
  for (const h of hs) for (const v of vs) if (h.line.lo - 2 <= v.line.at && v.line.at <= h.line.hi + 2 && v.line.lo - 2 <= h.line.at && h.line.at <= v.line.hi + 2) parent[find(v.i)] = find(h.i);
  const groups = new Map(); merged.forEach((line, i) => { const root = find(i); if (!groups.has(root)) groups.set(root, []); groups.get(root).push(line); });
  return [...groups.values()];
}
const unique = values => values.sort((a, b) => a - b).filter((v, i, a) => !i || v - a[i - 1] > 1.5);
function ruledTables(page, chars) {
  const tables = [], regions = [];
  for (const lines of vectorGrid(page)) {
    const xs = unique(lines.filter(l => l.axis === 'v').map(l => l.at)), ys = unique(lines.filter(l => l.axis === 'h').map(l => l.at));
    const columns = xs.length - 1, rows = ys.length - 1;
    if (columns < 2 || rows < 2 || columns > 50 || rows > 1000 || columns * rows > 10000) continue;
    const bounds = [xs[0], ys[0], xs.at(-1), ys.at(-1)], selected = chars.filter(char => inside(char, bounds));
    if (!selected.some(char => char.c.trim())) continue;
    regions.push(bounds);
    const parent = Array.from({ length: rows * columns }, (_, i) => i), find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
    const join = (a, b) => { parent[find(b)] = find(a); };
    const covered = (axis, at, lo, hi) => {
      let length = 0, last = lo;
      for (const line of lines.filter(l => l.axis === axis && Math.abs(l.at - at) < 2).sort((a, b) => a.lo - b.lo)) { const start = Math.max(last, lo, line.lo), end = Math.min(hi, line.hi); if (end > start) { length += end - start; last = end; } }
      return length >= (hi - lo) * .8;
    };
    for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
      if (c + 1 < columns && !covered('v', xs[c + 1], ys[r], ys[r + 1])) join(r * columns + c, r * columns + c + 1);
      if (r + 1 < rows && !covered('h', ys[r + 1], xs[c], xs[c + 1])) join(r * columns + c, (r + 1) * columns + c);
    }
    const areas = new Map(); for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) { const key = find(r * columns + c); if (!areas.has(key)) areas.set(key, []); areas.get(key).push([r, c]); }
    const cells = []; let valid = true;
    for (const slots of areas.values()) {
      const r0 = Math.min(...slots.map(p => p[0])), c0 = Math.min(...slots.map(p => p[1])), r1 = Math.max(...slots.map(p => p[0])) + 1, c1 = Math.max(...slots.map(p => p[1])) + 1;
      if ((r1 - r0) * (c1 - c0) !== slots.length) { valid = false; break; }
      cells.push({ r: r0, c: c0, rowspan: r1 - r0, colspan: c1 - c0, bounds: [xs[c0], ys[r0], xs[c1], ys[r1]] });
    }
    if (!valid) continue;
    tables.push({ bounds, xs, ys, cells, ruled: true, chars: selected });
  }
  return { tables, regions };
}
function borderlessTables(chars) {
  const rows = baselines(chars).map(row => ({ ...row, parts: segments(row) })), tables = [];
  for (let i = 0; i < rows.length; i++) {
    const first = rows[i], size = median(first.chars.map(c => c.rawSize));
    if (first.parts.length < 2 || first.parts.length > 12) continue;
    let cuts = first.parts.slice(1).map((part, c) => [first.parts[c].right + 2, part.left - 2]).filter(([a, b]) => b - a >= Math.max(10, size * 1.2));
    if (cuts.length !== first.parts.length - 1) continue;
    const candidate = [first]; let anchors = 1;
    for (let j = i + 1; j < rows.length; j++) {
      const row = rows[j], previous = candidate.at(-1), gap = row.y - previous.y;
      if (gap > size * 3.5 || !row.parts.length) break;
      const free = [[-Infinity, row.parts[0].left - 2], ...row.parts.slice(1).map((part, c) => [row.parts[c].right + 2, part.left - 2]), [row.parts.at(-1).right + 2, Infinity]];
      const next = cuts.map(([a, b]) => free.map(([x, y]) => [Math.max(a, x), Math.min(b, y)]).filter(([x, y]) => y - x >= Math.max(8, size * .8)).sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[0]);
      if (next.some(c => !c) || row.parts.length === 1 && gap > size * 1.6) break;
      cuts = next; candidate.push(row); if (row.parts.length >= 2) anchors++;
    }
    if (anchors < (cuts.length >= 2 ? 2 : 3)) continue;
    // Do not consume a trailing one-column paragraph as a wrapped cell.
    while (candidate.at(-1).parts.length === 1) candidate.pop();
    if (candidate.every(row => row.parts.every(part => part.chars.map(char => char.c).join('').trim().length <= 3))) continue;
    const selected = candidate.flatMap(row => row.chars), left = Math.min(...selected.map(c => c.rect[0])), right = Math.max(...selected.map(c => c.rect[2]));
    const xs = [left, ...cuts.map(([a, b]) => b), Math.max(right + Math.max(10, size * 1.5), cuts.at(-1)[1] + Math.max(36, size * 4))];
    if (xs.some((x, k) => k && x - xs[k - 1] < Math.max(28, size * 2.5))) continue;
    // Close continuation baselines belong to the same logical row.
    const logical = [];
    for (const row of candidate) {
      const last = logical.at(-1);
      if (last && row.parts.length === 1 && row.y - last.at(-1).y <= size * 1.6) last.push(row); else logical.push([row]);
    }
    if (logical.length > 1000 || logical.length * (xs.length - 1) > 10000) continue;
    const ys = [Math.min(...selected.map(c => c.rect[1]))];
    logical.forEach((group, k) => ys.push(k + 1 < logical.length ? (Math.max(...group.flatMap(r => r.chars).map(c => c.rect[3])) + Math.min(...logical[k + 1].flatMap(r => r.chars).map(c => c.rect[1]))) / 2 : Math.max(...selected.map(c => c.rect[3]))));
    const cells = logical.flatMap((_group, r) => xs.slice(1).map((_, c) => ({ r, c, rowspan: 1, colspan: 1, bounds: [xs[c], ys[r], xs[c + 1], ys[r + 1]] })));
    tables.push({ bounds: [xs[0], ys[0], xs.at(-1), ys.at(-1)], xs, ys, cells, ruled: false, chars: selected });
    i += candidate.length - 1;
  }
  return tables;
}
export function detectDocxTables(page, textLines) {
  const chars = textLines.filter(line => line.horizontal).flatMap(line => line.chars), consumed = new Set();
  if (chars.length > 200000) return { tables: [], consumed };
  const { tables: ruled, regions } = ruledTables(page, chars), tables = [];
  for (const table of [...ruled, ...borderlessTables(chars.filter(char => !regions.some(bounds => inside(char, bounds))))]) {
    if (table.chars.some(char => consumed.has(char))) continue;
    const assignments = new Map(table.cells.map(cell => [cell, []]));
    const slots = Array.from({ length: table.ys.length - 1 }, () => []);
    for (const cell of table.cells) for (let r = cell.r; r < cell.r + cell.rowspan; r++) for (let c = cell.c; c < cell.c + cell.colspan; c++) slots[r][c] = cell;
    const locate = (positions, value) => { let lo = 0, hi = positions.length - 1; while (lo + 1 < hi) { const mid = (lo + hi) >> 1; if (positions[mid] <= value) lo = mid; else hi = mid; } return lo; };
    for (const char of table.chars) { const [x, y] = center(char), cell = slots[locate(table.ys, y)]?.[locate(table.xs, x)]; if (cell && inside(char, cell.bounds)) assignments.get(cell).push(char); }
    if ([...assignments.values()].flat().length !== table.chars.length) continue;
    for (const cell of table.cells) { cell.lines = baselines(assignments.get(cell)).map(row => row.chars); assignments.get(cell).forEach(char => consumed.add(char)); }
    tables.push(table);
  }
  return { tables, consumed };
}
