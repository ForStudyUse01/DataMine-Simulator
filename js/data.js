// Parsing, profiling and sample data. A plain script in the page; require()-able in Node for the tests.
const sum = a => a.reduce((s, x) => s + x, 0);
const mean = a => sum(a) / a.length;
const std = (a, m = mean(a)) => Math.sqrt(sum(a.map(x => (x - m) ** 2)) / Math.max(1, a.length - 1));
const sorted = a => [...a].sort((x, y) => x - y);
const middle = a => sorted(a)[a.length >> 1]; // a value from the list, never the average of two
const quantile = (s, p) => { // `s` must already be sorted
  const i = (s.length - 1) * p, lo = Math.floor(i);
  return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo);
};
const present = a => a.filter(v => v !== null);
const complete = pair => pair[0] !== null && pair[1] !== null;
const distinct = a => new Set(present(a)).size;
const listItems = text => text.split(';').map(s => s.trim()).filter(Boolean); // "milk; bread" cells
const tally = a => [...a.reduce((m, v) => m.set(v, (m.get(v) || 0) + 1), new Map())].sort((x, y) => y[1] - x[1]);
// One formatter per style: toLocaleString with options builds a new one on every call, which was the slowest thing on the summary page.
const NUMBERS = [undefined, 3, 2].map(digits => new Intl.NumberFormat('en-US', digits && { maximumFractionDigits: digits }));
const fmt = n => n === null || n === undefined ? '–'
  : typeof n !== 'number' ? String(n)
  : NUMBERS[Number.isInteger(n) ? 0 : Math.abs(n) < 1 ? 1 : 2].format(n);
const pretty = name => name.replace(/(?<=\w)_(?=\w)/g, ' ').replace(/^./, c => c.toUpperCase());

function seeded(seed) { // mulberry32: same samples and same CV folds on every run
  return () => {
    let t = (seed += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function parseCSV(text) {
  text = text.replace(/^\uFEFF/, '');
  const head = text.split('\n', 1)[0];
  const delim = ['\t', ';'].reduce((best, d) => head.split(d).length > head.split(best).length ? d : best, ',');
  const rows = [];
  let row = [], cell = '', quoted = false;
  const endCell = () => { row.push(cell.trim()); cell = ''; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === delim) endCell();
    else if (c === '\n') { endCell(); rows.push(row); row = []; }
    else cell += c;
  }
  endCell();
  rows.push(row);
  const [header, ...body] = rows.filter(r => r.some(v => v !== ''));
  if (!header || !body.length) throw new Error('The file needs a header row and at least one data row.');
  return { header, body };
}

const MISSING = /^(|na|n\/a|nan|null|none|\?)$/i;

// Column-oriented: every consumer (stats, models, chat) reads whole columns.
function makeDataset(name, header, body) {
  const seen = new Set();
  const cols = header.map((h, i) => {
    let label = h || `column_${i + 1}`;
    while (seen.has(label)) label += '_2';
    seen.add(label);
    const raw = body.map(r => MISSING.test(r[i] ?? '') ? null : String(r[i]));
    const known = present(raw);
    const numeric = known.length > 0 && known.every(v => Number.isFinite(Number(v)));
    const items = !numeric && known.filter(v => v.includes(';')).length > known.length / 2;
    return {
      name: label,
      type: numeric ? 'number' : items ? 'items' : 'category',
      values: numeric ? raw.map(v => v === null ? null : Number(v)) : raw,
    };
  });
  return { name, rows: body.length, cols };
}

function histogram(s) { // `s` sorted: equal bins from the lowest value to the highest
  const min = s[0], max = s.at(-1);
  const n = min === max ? 1 : Math.min(20, Math.ceil(Math.log2(s.length)) + 1), width = (max - min) / n || 1;
  const bins = Array.from({ length: n }, (_, i) => ({ from: min + i * width, to: min + (i + 1) * width, n: 0 }));
  for (const x of s) bins[Math.min(n - 1, Math.floor((x - min) / width))].n++;
  return bins;
}

function describe(col) {
  const known = present(col.values), top = tally(known);
  const out = { count: known.length, missing: col.values.length - known.length, unique: top.length, top };
  if (col.type !== 'number' || !known.length) return out;
  const s = sorted(known), m = mean(s), sd = std(s, m);
  const q1 = quantile(s, .25), q3 = quantile(s, .75), reach = 1.5 * (q3 - q1);
  return Object.assign(out, {
    mean: m, std: sd, min: s[0], q1, median: quantile(s, .5), q3, max: s.at(-1),
    skew: sd ? sum(s.map(x => ((x - m) / sd) ** 3)) / s.length : 0,
    outliers: s.filter(x => x < q1 - reach || x > q3 + reach).length,
    bins: histogram(s),
  });
}

// Pearson over rows where both values exist, in one pass with no copies. Past 20,000 rows every nth row is used, so a huge file stays quick.
function correlation(a, b, limit = 20000) {
  const n = a.values.length, stride = Math.max(1, Math.ceil(n / limit));
  let count = 0, shiftX = 0, shiftY = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < n; i += stride) {
    const rawX = a.values[i], rawY = b.values[i];
    if (rawX === null || rawY === null) continue;
    if (!count) { shiftX = rawX; shiftY = rawY; } // measuring from the first pair keeps the sums accurate
    const x = rawX - shiftX, y = rawY - shiftY;
    count++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
  }
  if (count < 3) return null;
  const vx = sxx - sx * sx / count, vy = syy - sy * sy / count;
  if (vx <= 1e-12 * (sxx + 1e-300) || vy <= 1e-12 * (syy + 1e-300)) return null;
  return Math.max(-1, Math.min(1, (sxy - sx * sy / count) / Math.sqrt(vx * vy)));
}

const MOST_NUMBER_COLUMNS = 150; // 150 columns is 11,000 pairs; more would freeze the page for no gain

function correlationPairs(ds) {
  const nums = ds.cols.filter(c => c.type === 'number').slice(0, MOST_NUMBER_COLUMNS);
  return nums.flatMap((a, i) => nums.slice(i + 1).map(b => ({ a: a.name, b: b.name, r: correlation(a, b) })))
    .filter(p => p.r !== null)
    .sort((x, y) => Math.abs(y.r) - Math.abs(x.r));
}

const duplicateRows = ds => ds.rows - new Set(
  Array.from({ length: ds.rows }, (_, i) => JSON.stringify(ds.cols.map(c => c.values[i])))).size;

// Findings in everyday words, most useful first.
function insights(ds) {
  const found = [];
  const [pair] = correlationPairs(ds);
  if (pair && Math.abs(pair.r) >= .5) found.push(pair.r > 0
    ? `${pretty(pair.a)} and ${pretty(pair.b)} go up together.`
    : `When ${pretty(pair.a)} goes up, ${pretty(pair.b)} tends to go down.`);
  for (const col of ds.cols) {
    const d = describe(col), name = pretty(col.name);
    if (d.missing) found.push(`${name} is empty in ${d.missing} of ${ds.rows} rows.`);
    if (d.unique === 1) found.push(`${name} is the same in every row.`);
    if (d.outliers) found.push(`${name} has ${d.outliers} unusually high or low value${d.outliers > 1 ? 's' : ''}.`);
    if (Math.abs(d.skew) > 1) found.push(d.skew > 0
      ? `Most values of ${name} are low, with a few very high ones.`
      : `Most values of ${name} are high, with a few very low ones.`);
    if (col.type === 'category' && d.unique > 1 && d.unique <= 10 && d.top[0][1] > d.count * .7)
      found.push(`${Math.round(100 * d.top[0][1] / d.count)}% of rows have "${d.top[0][0]}" as ${name}.`);
  }
  const dupes = duplicateRows(ds); // repeated baskets are normal, not a data problem
  if (dupes && ds.cols.some(c => c.type !== 'items')) found.push(`${dupes} row${dupes > 1 ? 's are copies' : ' is a copy'} of an earlier row.`);
  return found.length ? found : ['Your data looks clean: nothing is empty and nothing stands out as unusual.'];
}

// Samples are generated, not real measurements.
function sample(key) {
  const rnd = seeded(7);
  const gauss = (m, s) => m + s * Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const f = (x, d = 1) => x.toFixed(d);
  const rows = (n, make) => Array.from({ length: n }, (_, i) => make(i));
  if (key === 'flowers') {
    const kinds = [['setosa', 5, 3.4, 1.5, .25], ['versicolor', 5.9, 2.8, 4.3, 1.3], ['virginica', 6.6, 3, 5.5, 2]];
    return makeDataset('Flowers (synthetic)', ['sepal_length', 'sepal_width', 'petal_length', 'petal_width', 'species'],
      rows(150, i => {
        const [name, sl, sw, pl, pw] = kinds[i % 3];
        return [f(gauss(sl, .4)), f(gauss(sw, .3)), f(gauss(pl, .4)), f(Math.max(.1, gauss(pw, .2))), name];
      }));
  }
  if (key === 'sales') {
    return makeDataset('Ad sales (synthetic)', ['region', 'tv_spend', 'radio_spend', 'social_spend', 'revenue'],
      rows(120, i => {
        const region = ['North', 'South', 'East', 'West'][Math.floor(rnd() * 4)];
        const tv = 10 + rnd() * 90, radio = 5 + rnd() * 45, social = 2 + rnd() * 28;
        const revenue = 20 + 1.4 * tv + .9 * radio + 2.1 * social + gauss(0, 9);
        return [region, f(tv), i % 29 === 5 ? '' : f(radio), f(social), f(revenue)];
      }));
  }
  if (key === 'store') { // three years of monthly sales that grow, with a December peak
    const stock = [['Laptop', 900, 40], ['Phone', 600, 70], ['Tablet', 350, 35], ['Headset', 90, 120], ['Camera', 450, 25]];
    return makeDataset('Store sales (synthetic)', ['date', 'region', 'product', 'units', 'revenue'],
      rows(36 * stock.length, i => {
        const month = Math.floor(i / stock.length), [product, price, base] = stock[i % stock.length];
        const units = Math.round(base * (1 + .018 * month) * (1 + .25 * Math.cos(2 * Math.PI * (month % 12 - 11) / 12)) * (.9 + .2 * rnd()));
        const date = `${2022 + Math.floor(month / 12)}-${String(month % 12 + 1).padStart(2, '0')}-01`;
        return [date, ['North', 'South', 'East', 'West'][Math.floor(rnd() * 4)], product, String(units), f(units * price * (.96 + .08 * rnd()), 0)];
      }));
  }
  const shelf = ['Milk', 'Bread', 'Butter', 'Eggs', 'Coffee', 'Sugar', 'Apples'];
  return makeDataset('Shop baskets (synthetic)', ['basket'], rows(200, () => {
    const basket = new Set(shelf.filter(() => rnd() < .22));
    if (basket.has('Bread') && rnd() < .7) basket.add('Butter');
    if (basket.has('Coffee') && rnd() < .65) basket.add('Sugar');
    if (basket.size < 2) basket.add('Milk').add('Bread');
    return [[...basket].join(';')];
  }));
}

if (typeof module !== 'undefined') {
  module.exports = { sum, mean, std, sorted, middle, quantile, present, complete, distinct, listItems, tally, fmt, pretty,
    seeded, parseCSV, makeDataset, describe, correlation, correlationPairs, duplicateRows, insights, sample };
}
