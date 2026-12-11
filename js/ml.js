// Real models, cross-validation and the recommender. No libraries.
if (typeof require !== 'undefined') Object.assign(globalThis, require('./data.js'));

const MAX_ROWS = 1500;         // supervised models train on at most this many rows
const MAX_CLUSTER_ROWS = 400;  // agglomerative needs a full distance matrix
const FOLDS = 5;

const argmax = a => a.reduce((best, x, i) => x > a[best] ? i : best, 0);
const dist2 = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return s; };
const range = n => Array.from({ length: n }, (_, i) => i);

function shuffle(a, rnd) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Numbers are median-imputed and standardised, categories one-hot encoded.
// Fitted on training rows only, so nothing leaks from the test fold.
// `meta` says which column each encoded number came from, so graphs can speak in real units.
function fitEncoder(features, rows) {
  const meta = [];
  const parts = features.map(col => {
    const known = present(rows.map(i => col.values[i]));
    if (col.type === 'number') {
      const fill = middle(known) ?? 0;
      const m = known.length ? mean(known) : 0, s = std(known.length ? known : [0], m) || 1;
      meta.push({ col, mean: m, std: s });
      return v => [((v === null || v === '' ? fill : Number(v)) - m) / s];
    }
    const top = tally(known).slice(0, 10).map(t => t[0]);
    meta.push(...top.map(value => ({ col, value })));
    return v => top.map(t => t === (v || top[0]) ? 1 : 0);
  });
  return Object.assign(values => parts.flatMap((encode, i) => encode(values[i])), { meta });
}

// Every learner takes (X, y, classes, settings) and returns x => prediction. classes = 0 means regression.
const baseline = (X, y, classes, { guess = 'average' } = {}) => {
  const answer = classes ? tally(y)[0][0] : guess === 'middle' ? middle(y) : mean(y);
  return () => answer;
};

const knn = (X, y, classes, { k = 5 } = {}) => {
  // The `count` closest rows, kept in order as they are found: far quicker than sorting every row.
  const nearest = (x, count = k) => {
    const rows = [], gaps = [];
    for (let i = 0; i < X.length; i++) {
      const gap = dist2(X[i], x), full = rows.length === count;
      if (full && gap >= gaps[count - 1]) continue;
      let at = full ? count - 1 : rows.length;
      for (; at > 0 && gaps[at - 1] > gap; at--) { gaps[at] = gaps[at - 1]; rows[at] = rows[at - 1]; }
      gaps[at] = gap;
      rows[at] = i;
    }
    return rows;
  };
  const predict = x => {
    const near = nearest(x).map(i => y[i]);
    return classes ? tally(near)[0][0] : mean(near);
  };
  return Object.assign(predict, { nearest });
};

const naiveBayes = (X, y, classes, { smoothing = .05 } = {}) => {
  const model = range(classes).map(c => {
    const rows = X.filter((_, i) => y[i] === c);
    const stats = X[0].map((_, j) => {
      const col = rows.map(r => r[j]);
      const m = col.length ? mean(col) : 0;
      return [m, (col.length ? std(col, m) ** 2 : 1) + smoothing];
    });
    return { prior: Math.log((rows.length + 1) / (X.length + classes)), stats };
  });
  const predict = x => argmax(model.map(({ prior, stats }) =>
    stats.reduce((s, [m, v], j) => s - (Math.log(v) + (x[j] - m) ** 2 / v) / 2, prior)));
  return Object.assign(predict, { stats: model.map(m => m.stats) });
};

// Plain loops over reused arrays: this runs for every row, class and training round.
const logistic = (X, y, classes, { rounds = 150 } = {}) => {
  const width = X[0].length;
  const w = range(classes).map(() => new Array(width + 1).fill(0));
  const probs = (x, out = new Array(classes)) => {
    let top = -Infinity, total = 0;
    for (let c = 0; c < classes; c++) {
      let z = w[c][width]; // the bias sits after the weights
      for (let j = 0; j < width; j++) z += x[j] * w[c][j];
      out[c] = z;
      if (z > top) top = z;
    }
    for (let c = 0; c < classes; c++) total += out[c] = Math.exp(out[c] - top);
    for (let c = 0; c < classes; c++) out[c] /= total;
    return out;
  };
  const grad = range(classes).map(() => new Float64Array(width + 1)), out = new Array(classes);
  for (let epoch = 0; epoch < rounds; epoch++) {
    grad.forEach(g => g.fill(0));
    for (let i = 0; i < X.length; i++) {
      const x = X[i];
      probs(x, out);
      for (let c = 0; c < classes; c++) {
        const err = out[c] - (y[i] === c ? 1 : 0), g = grad[c];
        for (let j = 0; j < width; j++) g[j] += err * x[j];
        g[width] += err;
      }
    }
    for (let c = 0; c < classes; c++)
      for (let j = 0; j <= width; j++) w[c][j] -= .5 * (grad[c][j] / X.length + .001 * w[c][j]);
  }
  return Object.assign(x => argmax(probs(x)), { probs, weights: w });
};

const linear = (X, y, classes, { penalty = .001 } = {}) => { // ridge via normal equations
  const A = X.map(r => [1, ...r]), n = A[0].length;
  const M = range(n).map(i => [
    ...range(n).map(j => sum(A.map(r => r[i] * r[j])) + (i === j && i ? penalty : 0)),
    sum(A.map((r, k) => r[i] * y[k])),
  ]);
  for (let c = 0; c < n; c++) { // Gauss-Jordan with partial pivoting
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const pivot = M[c][c] || 1e-12;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / pivot;
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const w = M.map((row, i) => row[n] / (row[i] || 1e-12));
  return Object.assign(x => x.reduce((s, v, j) => s + v * w[j + 1], w[0]), { weights: w });
};

// Each column's values as their rank, so rows can be put in order with a plain number sort.
const rankColumns = X => X[0].map((_, f) => {
  const values = X.map(row => row[f]);
  const rank = new Map();
  Float64Array.from(new Set(values)).sort().forEach((v, i) => rank.set(v, i));
  return Int32Array.from(values, v => rank.get(v));
});

// One CART for both tasks: Gini on classes is squared error on one-hot targets,
// so each split just maximises the sum of (target total)^2 / n on both sides.
function growTree(X, T, rows, depth, mtry, rnd, maxDepth = 8, ranks = rankColumns(X)) {
  const width = T[0].length, total = new Array(width).fill(0), count = rows.length;
  for (const i of rows) for (let k = 0; k < width; k++) total[k] += T[i][k];
  const leaf = { value: total.map(v => v / count), n: count };
  if (depth >= maxDepth || count < 4) return leaf;

  let best = null, bestScore = sum(total.map(v => v * v)) / count + 1e-9;
  const all = range(X[0].length);
  const columns = mtry < all.length ? shuffle(all, rnd).slice(0, mtry) : all;
  // nothing left to separate (checked after the shuffle, so the random sequence stays the same)
  if (width > 1 && total.includes(count)) return leaf;

  const keys = new Int32Array(count);
  for (const f of columns) {
    const rank = ranks[f];
    let first = rank[rows[0]], mixed = false;
    for (let k = 0; k < count; k++) {
      keys[k] = rank[rows[k]] * count + k; // value first, then original position
      if (rank[rows[k]] !== first) mixed = true;
    }
    if (!mixed) continue;
    keys.sort();
    const left = new Array(width).fill(0);
    for (let n = 1; n < count; n++) {
      const before = rows[keys[n - 1] % count], after = rows[keys[n] % count];
      for (let k = 0; k < width; k++) left[k] += T[before][k];
      if (n < 2 || n > count - 2 || rank[before] === rank[after]) continue;
      let l = 0, r = 0;
      for (let k = 0; k < width; k++) {
        l += left[k] ** 2;
        r += (total[k] - left[k]) ** 2;
      }
      const score = l / n + r / (count - n);
      if (score > bestScore) {
        bestScore = score;
        best = { f, at: (X[before][f] + X[after][f]) / 2 };
      }
    }
  }
  if (!best) return leaf;
  const side = keep => growTree(X, T, rows.filter(keep), depth + 1, mtry, rnd, maxDepth, ranks);
  return {
    ...best,
    n: count,
    guess: leaf.value,
    left: side(i => X[i][best.f] <= best.at),
    right: side(i => X[i][best.f] > best.at),
  };
}
const walk = (node, x) => node.value || walk(x[node.f] <= node.at ? node.left : node.right, x);
const targets = (y, classes) => y.map(v => classes ? range(classes).map(c => c === v ? 1 : 0) : [v]);
const readOut = (value, classes) => classes ? argmax(value) : value[0];

const tree = (X, y, classes, { depth = 8 } = {}) => {
  const root = growTree(X, targets(y, classes), range(X.length), 0, Infinity, undefined, depth);
  return Object.assign(x => readOut(walk(root, x), classes), { trees: [root] });
};

const forest = (X, y, classes, { trees: count = 30 } = {}) => {
  const rnd = seeded(11), T = targets(y, classes), p = X[0].length;
  const mtry = Math.max(1, Math.round(classes ? Math.sqrt(p) : p / 3));
  const ranks = rankColumns(X); // shared by all the trees
  const trees = range(count).map(() => growTree(X, T, range(X.length).map(() => Math.floor(rnd() * X.length)), 0, mtry, rnd, 8, ranks));
  const predict = x => {
    const votes = trees.map(t => walk(t, x));
    return readOut(votes[0].map((_, k) => mean(votes.map(v => v[k]))), classes);
  };
  return Object.assign(predict, { trees });
};

// One entry per model. simplicity: lower wins a tie. strength, weakness: the usual reason it wins or loses.
const MODELS = {
  baseline: { name: 'Plain guess', simplicity: 0, fit: baseline,
    about: 'Always answers with the most common or average value. A real model has to beat it.',
    strength: 'None of the columns helped, so a plain guess does as well as any model.',
    weakness: 'it ignores every input and always gives the same answer.' },
  linear: { name: 'Linear regression', simplicity: 1, fit: linear, task: 'regression',
    about: 'Gives each column a weight and adds them up to get a number.',
    strength: 'The answer rises and falls steadily with your columns, which a simple formula captures well.',
    weakness: 'it can only follow straight-line patterns.' },
  logistic: { name: 'Logistic regression', simplicity: 1, fit: logistic, task: 'classification',
    about: 'Draws straight dividing lines between the categories.',
    strength: 'A simple dividing line separates the groups well, and it is easy to explain.',
    weakness: 'it can only split groups with straight lines.' },
  bayes: { name: 'Naive Bayes', simplicity: 2, fit: naiveBayes, task: 'classification',
    about: 'Learns what a typical row of each category looks like and picks the closest match.',
    strength: 'Each group has its own typical values, so comparing a row with those is enough.',
    weakness: 'it assumes the inputs have nothing to do with each other.' },
  tree: { name: 'Decision tree', simplicity: 3, fit: tree,
    about: 'Asks a chain of yes or no questions about your columns.',
    strength: 'A few yes or no questions are enough, so you can follow every prediction.',
    weakness: 'a single tree changes a lot when the data changes a little.' },
  knn: { name: 'Nearest neighbours', simplicity: 4, fit: knn,
    about: 'Finds the most similar rows and copies their answer.',
    strength: 'Rows that look alike tend to have the same answer.',
    weakness: 'unhelpful columns confuse its idea of which rows are alike.' },
  forest: { name: 'Random forest', simplicity: 5, fit: forest,
    about: 'Lets many different decision trees vote.',
    strength: 'The pattern has twists that many small decision trees voting together can pick up.',
    weakness: 'it usually needs more rows to do well.' },
};

function score(actual, predicted, classes) {
  if (!classes) {
    const m = mean(actual);
    const sse = sum(actual.map((y, i) => (y - predicted[i]) ** 2));
    const rmse = Math.sqrt(sse / actual.length);
    return { score: 1 - sse / (sum(actual.map(y => (y - m) ** 2)) || 1), rmse };
  }
  const f1 = tally(actual).map(([c]) => {
    const tp = actual.filter((y, i) => y === c && predicted[i] === c).length;
    return 2 * tp / (actual.filter(y => y === c).length + predicted.filter(p => p === c).length || 1);
  });
  return { score: mean(f1), accuracy: actual.filter((y, i) => y === predicted[i]).length / actual.length };
}

// The selection rule (one-standard-error): among models within one standard error
// of the top score, recommend the simplest.
function pickModel(results) {
  const best = results.reduce((a, b) => b.score > a.score ? b : a);
  const floor = best.score - best.std / Math.sqrt(best.folds);
  const winner = results.filter(r => r.score >= floor).sort((a, b) => a.simplicity - b.simplicity)[0];
  return { winner, best, floor };
}

function explain(results) {
  const { winner, best, floor } = pickModel(results);
  for (const r of results) {
    const { strength, weakness } = MODELS[r.key];
    r.chosen = r === winner;
    r.tied = !r.chosen && (r.score >= floor || winner.score - r.score < .0005); // too close to call
    r.why = r.chosen ? `${strength} ${r === best ? 'It also did best in testing.' : `${best.name} did a tiny bit better, but not enough to matter, so the simpler model wins.`}`
      : r === best ? `Scored a tiny bit higher than ${winner.name}, but not enough to matter, and it is more complicated.`
      : r.tied ? `Did about as well, but is more complicated than ${winner.name}.`
      : `Did worse in testing. A likely reason: ${weakness}`;
  }
  return winner;
}

const tick = () => new Promise(resolve => setTimeout(resolve));

// Builds something once per model and settings, then hands back the same one.
const once = make => {
  const made = new Map();
  return (key, settings = {}) => {
    const id = key + JSON.stringify(settings);
    if (!made.has(id)) made.set(id, make(key, settings));
    return made.get(id);
  };
};

// Columns worth feeding a model: skips the target, item lists, constants and ID-like text.
const featureColumns = (ds, targetName) => ds.cols.filter(c => {
  const unique = distinct(c.values);
  return c.name !== targetName && c.type !== 'items' && unique > 1 && (c.type === 'number' || unique <= 20);
});

async function recommendSupervised(ds, targetName, onProgress = () => {}) {
  const target = ds.cols.find(c => c.name === targetName);
  const features = featureColumns(ds, targetName);
  if (!features.length) throw new Error('No usable input columns for this target.');
  const rows = shuffle(range(ds.rows).filter(i => target.values[i] !== null), seeded(3)).slice(0, MAX_ROWS);
  const labels = tally(rows.map(i => target.values[i])).map(t => t[0]);
  const regression = target.type === 'number' && labels.length > 10;
  const classes = regression ? 0 : labels.length;
  if (rows.length < 10) throw new Error('At least 10 rows with a target value are needed.');
  if (classes === 1) throw new Error(`${targetName} has only one value.`);
  if (classes > 20) throw new Error(`${targetName} has ${classes} different values. Pick a column with 20 or fewer, or a numeric one.`);

  const yOf = i => regression ? target.values[i] : labels.indexOf(target.values[i]);
  const raw = i => features.map(c => c.values[i]);
  // Stratified folds: deal rows of each class round-robin.
  const order = classes ? [...rows].sort((a, b) => yOf(a) - yOf(b)) : rows;
  const folds = range(FOLDS).map(k => {
    const test = order.filter((_, n) => n % FOLDS === k), held = new Set(test);
    const train = rows.filter(i => !held.has(i)), encode = fitEncoder(features, train);
    const encoded = list => list.map(i => encode(raw(i)));
    return { test, X: encoded(train), y: train.map(yOf), Xt: encoded(test) };
  });

  const task = regression ? 'regression' : 'classification';
  const keys = Object.keys(MODELS).filter(k => !MODELS[k].task || MODELS[k].task === task);
  // Cross-validated result of one model with the given settings.
  const evaluate = once((key, settings) => {
    const { name, simplicity, fit } = MODELS[key], start = performance.now();
    const pairs = []; // [real, guessed] for every row, each guessed by a model that never saw it
    const scores = folds.map(({ test, X, y, Xt }) => {
      const actual = test.map(yOf), guesses = Xt.map(fit(X, y, classes, settings));
      actual.forEach((a, i) => pairs.push([a, guesses[i]]));
      return score(actual, guesses, classes);
    });
    const avg = k => mean(scores.map(s => s[k]));
    return {
      key, name, simplicity, folds: FOLDS,
      score: avg('score'), std: std(scores.map(s => s.score)),
      extra: regression ? avg('rmse') : avg('accuracy'), ms: performance.now() - start,
      pairs, foldScores: scores.map(s => s.score),
    };
  });

  const results = [];
  for (const key of keys) {
    onProgress(results.length / keys.length, MODELS[key].name);
    await tick();
    results.push(evaluate(key));
  }
  const winner = explain(results);

  // The same model trained on every sampled row: used to predict and to draw how it works.
  const encode = fitEncoder(features, rows), X = rows.map(i => encode(raw(i))), y = rows.map(yOf);
  const fit = once((key, settings) => MODELS[key].fit(X, y, classes, settings));
  fit(winner.key);
  onProgress(1, 'Done');
  return {
    task, target: targetName, labels, features, rows: rows.length,
    sample: rows, encode, X, y, fit, evaluate,
    results: results.sort((a, b) => b.score - a.score), winner,
    predict: values => {
      const out = fit(winner.key)(encode(values));
      return regression ? out : labels[out];
    },
  };
}

// ---------- Clustering ----------

const centroid = pts => pts[0].map((_, j) => mean(pts.map(p => p[j])));

function kmeans(X, k, rnd = seeded(5)) {
  let best = null;
  for (let run = 0; run < 5; run++) {
    const centers = [X[Math.floor(rnd() * X.length)]];
    while (centers.length < k) { // k-means++ seeding
      const d = X.map(p => Math.min(...centers.map(c => dist2(p, c))));
      let pick = rnd() * sum(d), i = 0;
      while (i < X.length - 1 && (pick -= d[i]) > 0) i++;
      centers.push(X[i]);
    }
    let labels = [];
    for (let iter = 0; iter < 50; iter++) {
      const next = X.map(p => argmax(centers.map(c => -dist2(p, c))));
      if (next.every((l, i) => l === labels[i])) break;
      labels = next;
      centers.forEach((_, c) => {
        const members = X.filter((_, i) => labels[i] === c);
        if (members.length) centers[c] = centroid(members);
      });
    }
    const inertia = sum(X.map((p, i) => dist2(p, centers[labels[i]])));
    if (!best || inertia < best.inertia) best = { labels, inertia };
  }
  return best.labels;
}

// Average linkage. One merge pass yields the labels for every requested k.
function agglomerative(X, ks) {
  const n = X.length, D = X.map(a => X.map(b => Math.sqrt(dist2(a, b))));
  const groups = new Map(range(n).map(i => [i, [i]]));
  const out = {};
  const nodes = range(n).map(i => ({ size: 1, first: i })); // the merge tree
  while (groups.size > 1) {
    let a, b, closest = Infinity;
    for (const i of groups.keys()) for (const j of groups.keys())
      if (i < j && D[i][j] < closest) { closest = D[i][j]; a = i; b = j; }
    const na = groups.get(a).length, nb = groups.get(b).length;
    for (const k of groups.keys()) D[a][k] = D[k][a] = (na * D[a][k] + nb * D[b][k]) / (na + nb);
    groups.get(a).push(...groups.get(b));
    groups.delete(b);
    nodes[a] = { dist: closest, size: na + nb, first: a, children: [nodes[a], nodes[b]] };
    if (ks.includes(groups.size)) {
      const labels = new Array(n);
      [...groups.values()].forEach((members, c) => members.forEach(i => labels[i] = c));
      out[groups.size] = labels;
    }
  }
  out.root = nodes[[...groups.keys()][0]];
  return out;
}

function divisive(X, k) { // bisecting k-means: keep splitting the loosest cluster
  const labels = new Array(X.length).fill(0), splits = [];
  for (let next = 1; next < k; next++) {
    const spread = range(next).map(c => {
      const pts = X.filter((_, i) => labels[i] === c);
      if (pts.length < 2) return -1;
      const mid = centroid(pts);
      return sum(pts.map(p => dist2(p, mid)));
    });
    const from = argmax(spread), rows = range(X.length).filter(i => labels[i] === from);
    splits.push({ from, to: next });
    kmeans(rows.map(i => X[i]), 2).forEach((half, n) => { if (half) labels[rows[n]] = next; });
  }
  return Object.assign(labels, { splits });
}

function silhouette(X, labels) {
  const groups = tally(labels).map(t => t[0]);
  if (groups.length < 2) return -1;
  return mean(X.map((p, i) => {
    const d = new Map(groups.map(g => [g, []]));
    X.forEach((q, j) => { if (i !== j) d.get(labels[j]).push(Math.sqrt(dist2(p, q))); });
    const own = d.get(labels[i]);
    if (!own.length) return 0;
    const a = mean(own), b = Math.min(...groups.filter(g => g !== labels[i]).map(g => mean(d.get(g))));
    return (b - a) / Math.max(a, b);
  }));
}

const CLUSTERERS = {
  kmeans: { name: 'K-means', weakness: 'it expects round groups of similar size',
    about: 'Moves group centres around until every row sits with its nearest one.' },
  agglomerative: { name: 'Agglomerative', weakness: 'it never undoes an early merge',
    about: 'Starts with every row alone and keeps joining the two closest groups.' },
  divisive: { name: 'Divisive', weakness: 'it never repairs an early split',
    about: 'Starts with one big group and keeps splitting the loosest one.' },
};

async function recommendClusters(ds, onProgress = () => {}) {
  const features = featureColumns(ds).filter(c => c.type === 'number');
  if (features.length < 2) throw new Error('Clustering needs at least two numeric columns.');
  const rows = shuffle(range(ds.rows), seeded(3)).slice(0, MAX_CLUSTER_ROWS);
  if (rows.length < 10) throw new Error('At least 10 rows are needed.');
  const encode = fitEncoder(features, rows);
  const X = rows.map(i => encode(features.map(c => c.values[i])));
  const ks = [2, 3, 4, 5, 6], results = [];
  for (const [key, { name }] of Object.entries(CLUSTERERS)) {
    onProgress(results.length / 3, name);
    await tick();
    const start = performance.now();
    const merged = key === 'agglomerative' ? agglomerative(X, ks) : null;
    const runs = ks.map(k => {
      const labels = merged ? merged[k] : key === 'kmeans' ? kmeans(X, k) : divisive(X, k);
      return { k, labels, score: silhouette(X, labels) };
    });
    results.push({ key, name, ...runs.reduce((a, b) => b.score > a.score ? b : a), runs, tree: merged?.root, ms: performance.now() - start });
  }
  results.sort((a, b) => b.score - a.score);
  const [winner] = results;
  const strength = winner.score > .5 ? 'The groups are clearly separate.'
    : winner.score > .25 ? 'The groups overlap a little.' : 'The groups are blurry, so treat them with caution.';
  for (const r of results) {
    r.chosen = r === winner;
    r.why = r.chosen ? `It made the clearest groups. ${strength}`
      : winner.score - r.score < .0005 ? `Made groups just as clear as ${winner.name}, so switching gains nothing.`
      : `Its groups were less clear. A likely reason: ${CLUSTERERS[r.key].weakness}.`;
  }
  onProgress(1, 'Done');
  return { task: 'clustering', features, results, winner, points: rows, rows: rows.length };
}

// ---------- Association rules (Apriori) ----------

function apriori(transactions, minSupport = .05, minConfidence = .5) {
  const baskets = transactions.map(t => new Set(t));
  const support = items => baskets.filter(b => items.every(i => b.has(i))).length / baskets.length;
  const known = new Map();
  let level = [...new Set(transactions.flat())].sort().map(i => [i]);
  for (let size = 1; size <= 3 && level.length; size++) {
    level = level.filter(set => {
      const s = support(set);
      if (s >= minSupport) known.set(set.join('\u0001'), { set, s });
      return s >= minSupport;
    });
    // Join sets sharing a prefix, then prune any with an infrequent subset.
    level = level.flatMap(a => level
      .filter(b => a.slice(0, -1).join() === b.slice(0, -1).join() && a.at(-1) < b.at(-1))
      .map(b => [...a, b.at(-1)]))
      .filter(set => set.every((_, i) => known.has(set.filter((_, j) => j !== i).join('\u0001'))));
  }
  const rules = [];
  for (const { set, s } of known.values()) {
    if (set.length < 2) continue;
    for (const to of set) {
      const from = set.filter(i => i !== to);
      const confidence = s / known.get(from.join('\u0001')).s;
      const lift = confidence / known.get(to).s;
      if (confidence >= minConfidence && lift > 1) rules.push({ from, to, support: s, confidence, lift });
    }
  }
  return rules.sort((a, b) => b.lift - a.lift);
}

if (typeof module !== 'undefined') module.exports = { recommendSupervised, recommendClusters, apriori, pickModel };
