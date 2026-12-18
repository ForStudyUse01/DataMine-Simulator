// Shared graphs, the Models tab and the pop-out column card.
// Uses helpers from app.js ($, esc, view, state ...), which exist by the time anything here runs.

// ---------- Graphs ----------

const series = i => `var(--s${i % 6 + 1})`; // the nth colour of the current theme
const legend = names => `<p class="legend">${names.map((n, i) => `<span><i style="background:${series(i)}"></i>${esc(n)}</span>`).join('')}</p>`;

// Sideways bars from [name, value] pairs.
const hbars = (list, text = fmt) => {
  const top = Math.max(...list.map(x => x[1]), 1e-9);
  return list.map(([label, n]) => `<div class="hbar"><span>${esc(label)}</span><i style="--v:${100 * n / top}%"></i><b>${esc(text(n))}</b></div>`).join('');
};

const histogramBars = d => {
  const top = Math.max(...d.bins.map(b => b.n));
  return `<div class="bars">${d.bins.map((b, i) => `<i style="--v:${100 * b.n / top}%;--i:${i}" title="${fmt(b.from)} to ${fmt(b.to)}: ${plural(b.n, 'row')}"></i>`).join('')}</div>
    <div class="range"><span>${fmt(d.min)}</span><span>${fmt(d.max)}</span></div>`;
};

// Charts inside an answer. `bars`: [label, value] pairs. `line`: the recent past, then the forecast with its likely range.
const shortNumber = n => fmt(Math.abs(n) >= 100 ? Math.round(n) : n);
function chartHtml(chart) {
  if (chart?.bars?.length) {
    const rows = chart.bars.slice(0, 12), top = Math.max(...rows.map(r => Math.abs(r[1])), 1e-9);
    const room = Math.min(12, Math.max(4.5, .62 * Math.max(...rows.map(r => String(r[0]).length))));
    return `<figure class="chart" style="--label:${room}rem">${chart.caption ? `<figcaption>${esc(chart.caption)}</figcaption>` : ''}${rows.map(([label, n]) =>
      `<div class="hbar${chart.mark !== undefined && String(label) === String(chart.mark) ? ' pick' : ''}"><span title="${esc(label)}">${esc(label)}</span><i style="--v:${Math.max(1, 100 * Math.abs(n) / top)}%"></i><b>${esc(chart.unit === '%' ? `${(Math.round(n * 10) / 10)}%` : shortNumber(n))}</b></div>`).join('')}</figure>`;
  }
  if (chart?.guess) return guessPlot(chart.guess);
  if (chart?.scatter) return scatterPlot(chart.scatter);
  return chart?.line ? forecastPlot(chart.line) : '';
}

// A new case among every row of the file: each dot is a row coloured by its answer, the big ring is the case being predicted.
function scatterPlot({ x, y, points, labels, you, pick, what }) {
  const xs = [...points.map(p => p[0]), you[0]], ys = [...points.map(p => p[1]), you[1]];
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const X = v => 60 + 520 * (v - x0) / ((x1 - x0) || 1), Y = v => 200 - 180 * (v - y0) / ((y1 - y0) || 1);
  const used = [...new Set(points.map(p => p[2]))].sort((a, b) => a - b).slice(0, 6);
  return `<figure class="chart"><svg class="plot scatter" viewBox="0 0 600 250" role="img" aria-label="Rows of your file by ${esc(x)} and ${esc(y)}, coloured by ${esc(what)}; the new case sits with ${esc(labels[pick] ?? '')}">
    <line x1="60" y1="205" x2="585" y2="205"/><line x1="60" y1="15" x2="60" y2="205"/>
    ${points.map(p => `<circle class="dot" cx="${X(p[0]).toFixed(1)}" cy="${Y(p[1]).toFixed(1)}" r="3.5" fill="var(--s${used.indexOf(p[2]) + 1 || 1})" fill-opacity=".6"/>`).join('')}
    <circle class="you" cx="${X(you[0])}" cy="${Y(you[1])}" r="10"><title>Your case: ${esc(x)} ${esc(shortNumber(you[0]))}, ${esc(y)} ${esc(shortNumber(you[1]))}</title></circle>
    <text x="320" y="238" text-anchor="middle">${esc(x)} (${esc(shortNumber(x0))} to ${esc(shortNumber(x1))})</text>
    <text x="14" y="110" text-anchor="middle" transform="rotate(-90 14 110)">${esc(y)} (${esc(shortNumber(y0))} to ${esc(shortNumber(y1))})</text>
  </svg>
  <p class="legend">${used.map((k, n) => `<span><i style="background:var(--s${n + 1})"></i>${esc(labels[k])}</span>`).join('')}<span><i class="ring"></i>Your case, which I put with ${esc(labels[pick] ?? '')}</span></p></figure>`;
}

// Where a predicted number sits among all the values in the file: a track from the lowest to the highest value,
// the average as a tick, the likely range around the guess as a band, and the guess itself as a dot.
function guessPlot({ name, value, low, high, min, max, mean }) {
  const span = max - min || 1, X = v => 30 + 540 * Math.min(1, Math.max(0, (v - min) / span));
  const lo = X(Math.max(min, low)), hi = X(Math.min(max, high)), at = X(value), mid = X(mean);
  const tag = (x, text, y, anchor = 'middle') => `<text x="${x}" y="${y}" text-anchor="${anchor}">${esc(text)}</text>`;
  return `<figure class="chart"><svg class="plot guess" viewBox="0 0 600 120" role="img" aria-label="${esc(name)}: the guess is ${esc(shortNumber(value))}, likely between ${esc(shortNumber(low))} and ${esc(shortNumber(high))}">
    <rect class="track" x="30" y="52" width="540" height="14" rx="7"/>
    <rect class="band" x="${lo}" y="48" width="${Math.max(6, hi - lo)}" height="22" rx="6"/>
    <line class="avg" x1="${mid}" y1="42" x2="${mid}" y2="76"/>
    <circle cx="${at}" cy="59" r="9"/>
    ${tag(30, shortNumber(min), 98, 'start')}${tag(570, shortNumber(max), 98, 'end')}
    ${tag(mid, `average ${shortNumber(mean)}`, 36)}${tag(at, `guess ${shortNumber(value)}`, 24)}
  </svg>
  <p class="legend"><span><i style="background:var(--mark)"></i>My guess</span><span><i class="soft-band"></i>Where the real answer probably is</span><span><i class="tick"></i>Average of your file</span><span>Left end = lowest value in your file, right end = highest</span></p></figure>`;
}

function forecastPlot({ name, actual, ahead }) {
  const base = actual.length - 1, last = actual[base][1];
  const values = [...actual.map(a => a[1]), ...ahead.flatMap(p => [p[2], p[3]])];
  let lo = Math.min(...values), hi = Math.max(...values);
  const pad = (hi - lo || 1) * .1;
  lo = lo >= 0 && lo - pad < 0 ? 0 : lo - pad; hi += pad;
  const total = actual.length + ahead.length, X = i => 70 + 510 * i / Math.max(1, total - 1), Y = v => 205 - 180 * (v - lo) / (hi - lo);
  const history = actual.map((a, i) => `${X(i)},${Y(a[1])}`).join(' ');
  const path = [`${X(base)},${Y(last)}`, ...ahead.map((p, k) => `${X(base + 1 + k)},${Y(p[1])}`)].join(' ');
  const band = [`${X(base)},${Y(last)}`, ...ahead.map((p, k) => `${X(base + 1 + k)},${Y(p[3])}`), ...ahead.map((p, k) => `${X(base + 1 + k)},${Y(p[2])}`).reverse()].join(' ');
  return `<figure class="chart"><svg class="plot forecast" viewBox="0 0 600 262" role="img" aria-label="${esc(name)}: recent history, then the forecast with its likely range">
    <line x1="60" y1="215" x2="595" y2="215"/><line x1="60" y1="10" x2="60" y2="215"/>
    <polygon class="band" points="${band}"/>
    <line class="now" x1="${X(base)}" y1="10" x2="${X(base)}" y2="215"/>
    <polyline points="${history}"/><polyline class="ahead" points="${path}"/>
    ${ahead.map((p, k) => `<circle cx="${X(base + 1 + k)}" cy="${Y(p[1])}" r="4.5"><title>${esc(p[0])}: about ${esc(shortNumber(p[1]))} (${esc(shortNumber(p[2]))} to ${esc(shortNumber(p[3]))})</title></circle>`).join('')}
    <circle class="here" cx="${X(base)}" cy="${Y(last)}" r="4.5"><title>${esc(actual[base][0])}: ${esc(shortNumber(last))}</title></circle>
    <text x="54" y="${Y(hi) + 14}" text-anchor="end">${shortNumber(hi)}</text><text x="54" y="${Y(lo)}" text-anchor="end">${shortNumber(lo)}</text>
    <text x="60" y="236">${esc(actual[0][0])}</text><text x="${X(base)}" y="236" text-anchor="middle">now</text><text x="595" y="236" text-anchor="end">${esc(ahead.at(-1)[0])}</text>
    <text x="${X(base) - 6}" y="24" text-anchor="end">past</text><text x="${X(base) + 6}" y="24">forecast</text>
  </svg>
  <p class="legend"><span><i style="background:var(--brand)"></i>What happened</span><span><i style="background:var(--mark)"></i>Forecast</span><span><i class="soft-band"></i>Likely range (about 4 times in 5)</span></p></figure>`;
}

// A row of headline numbers. `live` ones fade in and count up as they scroll into view.
const statRow = (list, live) => `<div class="tiles">${list.map(([label, value]) =>
  `<div class="card${live ? ' reveal' : ''}"><b${live ? ` data-count="${value}"` : ''}>${fmt(value)}</b>${label}</div>`).join('')}</div>`;

// points: [x, y, group, class, tooltip]. Options: `diagonal` draws "guess equals truth" on equal axes,
// `under` and `over` add shapes behind or in front of the dots, `include` widens the axes.
function plotXY(points, xName, yName, { diagonal = false, under, over, include = [] } = {}) {
  const span = i => [...points, ...include].reduce(([lo, hi], p) => [Math.min(lo, p[i]), Math.max(hi, p[i])], [Infinity, -Infinity]);
  let [x0, x1] = span(0), [y0, y1] = span(1);
  if (diagonal) { x0 = y0 = Math.min(x0, y0); x1 = y1 = Math.max(x1, y1); }
  const X = v => 60 + 525 * (v - x0) / (x1 - x0 || 1), Y = v => 300 - 285 * (v - y0) / (y1 - y0 || 1);
  return `<svg class="plot" viewBox="0 0 600 350" role="img" aria-label="${esc(yName)} against ${esc(xName)}">
    <line x1="50" y1="312" x2="595" y2="312"/><line x1="50" y1="8" x2="50" y2="312"/>
    ${diagonal ? `<line class="ideal" x1="${X(x0)}" y1="${Y(x0)}" x2="${X(x1)}" y2="${Y(x1)}"/>` : ''}${under?.(X, Y) ?? ''}
    ${points.map(([x, y, group = 0, kind = '', tip]) => `<circle class="${kind}" cx="${X(x)}" cy="${Y(y)}" r="5.5" style="fill:${series(group)}"><title>${tip ? esc(tip) + ': ' : ''}${esc(xName)} ${fmt(x)}, ${esc(yName)} ${fmt(y)}</title></circle>`).join('')}
    ${over?.(X, Y) ?? ''}
    <text x="60" y="330">${fmt(x0)}</text><text x="585" y="330" text-anchor="end">${fmt(x1)}</text><text x="320" y="344" text-anchor="middle">${esc(xName)}</text>
    <text x="44" y="304" text-anchor="end">${fmt(y0)}</text><text x="44" y="22" text-anchor="end">${fmt(y1)}</text><text x="14" y="160" text-anchor="middle" transform="rotate(-90 14 160)">${esc(yName)}</text>
  </svg>`;
}

// Rows are the real answer, columns the guess. A strong diagonal means a good model.
function confusion(pairs, labels) {
  const grid = labels.map(() => labels.map(() => 0));
  for (const [actual, guess] of pairs) grid[actual][guess]++;
  return `<div class="scroll matrix"><table><tr><th>Real / Guess</th>${labels.map(l => `<th>${esc(l)}</th>`).join('')}</tr>
    ${grid.map((row, i) => `<tr><th>${esc(labels[i])}</th>${row.map((n, j) => {
      const share = n / (sum(row) || 1);
      return `<td class="${i === j ? 'hit' : 'miss'}${share > .55 ? ' strong' : ''}" style="--a:${share}">${n}</td>`;
    }).join('')}</tr>`).join('')}</table></div>`;
}

// Separation score for every group count tried; the filled dot is the one kept.
function curvePlot(curve, chosen) {
  const top = Math.max(...curve.map(c => c[1]), .01);
  const X = k => 50 + (k - curve[0][0]) * 125, Y = v => 150 - 120 * Math.max(0, v) / top;
  return `<svg class="plot" viewBox="0 0 600 190" role="img" aria-label="Separation for each number of groups">
    <polyline points="${curve.map(([k, v]) => `${X(k)},${Y(v)}`).join(' ')}"/>
    ${curve.map(([k, v]) => `<circle cx="${X(k)}" cy="${Y(v)}" r="${k === chosen ? 9 : 5}" style="fill:var(--s${k === chosen ? 2 : 1})"/>
      <text x="${X(k)}" y="${Y(v) - 16}" text-anchor="middle">${v.toFixed(2)}</text>
      <text x="${X(k)}" y="180" text-anchor="middle">${k} groups</text>`).join('')}
  </svg>`;
}

const donut = list => {
  const total = sum(list.map(x => x[1]));
  let from = 0;
  const slices = list.map(([, n], i) => `${series(i)} ${from}% ${from += 100 * n / total}%`);
  return `<div class="donut" style="background:conic-gradient(${slices.join()})"></div>
    ${legend(list.map(([label, n]) => `${label} ${Math.round(100 * n / total)}%`))}`;
};

// Box from the lower to the upper quarter, a line at the middle value, whiskers to the ends.
const boxPlot = d => {
  const X = v => 30 + 540 * (v - d.min) / (d.max - d.min || 1);
  return `<svg class="plot box" viewBox="0 0 600 160" role="img" aria-label="Range of values">
    <line x1="${X(d.min)}" y1="70" x2="${X(d.max)}" y2="70"/>
    <line x1="${X(d.min)}" y1="48" x2="${X(d.min)}" y2="92"/><line x1="${X(d.max)}" y1="48" x2="${X(d.max)}" y2="92"/>
    <rect x="${X(d.q1)}" y="35" width="${Math.max(2, X(d.q3) - X(d.q1))}" height="70" rx="8"/>
    <line class="ideal" x1="${X(d.median)}" y1="35" x2="${X(d.median)}" y2="105"/>
    <text x="${X(d.min)}" y="135">${fmt(d.min)}</text><text x="${X(d.median)}" y="24" text-anchor="middle">middle ${fmt(d.median)}</text>
    <text x="${X(d.max)}" y="135" text-anchor="end">${fmt(d.max)}</text>
  </svg><p class="muted">Half of all rows fall inside the box, between ${fmt(d.q1)} and ${fmt(d.q3)}.</p>`;
};

// ---------- Models ----------

const TASKS = { regression: 'Predicts a number', classification: 'Predicts a category', both: 'Predicts numbers or categories', clustering: 'Groups similar rows', patterns: 'Finds items bought together' };
const CATALOG = [
  ...Object.entries(MODELS).map(([key, m]) => ({ ...m, key, task: m.task ?? 'both' })),
  ...Object.entries(CLUSTERERS).map(([key, m]) => ({ ...m, key, task: 'clustering' })),
  { key: 'apriori', name: 'Apriori', task: 'patterns', about: 'Counts which items show up together much more often than chance.' },
];

// Columns a task can predict. `task` is regression, classification or both.
const targetsFor = task => state.ds.cols.filter(c => {
  if (c.type === 'items') return false;
  const unique = distinct(c.values);
  const fits = c.type === 'number' && unique > 10 ? task !== 'classification' : task !== 'regression' && unique > 1 && unique <= 20;
  return fits && featureColumns(state.ds, c.name).length > 0;
}).map(c => c.name);

// Why a model cannot run on this data; empty when it can.
function blocker({ task }) {
  const usable = task === 'patterns' ? firstOf('items')
    : task === 'clustering' ? featureColumns(state.ds).filter(c => c.type === 'number').length > 1
    : targetsFor(task).length;
  return usable ? '' : {
    patterns: 'It needs a column listing items bought together, separated by semicolons.',
    clustering: 'It needs at least two number columns.',
    regression: 'It needs a number column to predict.',
    classification: 'It needs a category column to predict.',
  }[task] ?? 'There is no column here that can be predicted.';
}

// Headline numbers for the model as it is currently set up.
function tiles(report, r) {
  const numbers = {
    regression: [['How well it fits (1 is perfect)', r.score], ['Typical miss', r.extra]],
    classification: [['Right answers', percent(r.extra)], ['Overall score (1 is perfect)', r.score]],
    clustering: [['Groups', r.k], ['How clearly groups separate (1 is best)', r.score]],
  }[report.task];
  if (r.ms !== undefined) numbers.push(['Time taken', `${fmt(Math.max(1, Math.round(r.ms)))} ms`]);
  return statRow(numbers);
}

// Why the model won or lost, or how changed settings compare with the recommended ones.
function verdict(report, key, panel) {
  const r = report.results.find(m => m.key === key);
  // only one model is ever called best: the winner for what you are predicting
  const target = report.task === 'clustering' ? '' : report.target;
  const tag = r.chosen && target === mainTarget() ? `<span class="tag win">Best ${target ? `for ${esc(pretty(target))}` : 'at grouping'}</span>` : '';
  if (!panel.changed) return `<p class="muted">${tag}${esc(r.why)}</p>`;
  const usual = report.task === 'regression' ? `was off by about ${fmt(r.extra)}` : `got ${percent(r.extra)} right`;
  return `<p class="muted"><span class="tag">Your settings</span>With the usual settings this model ${usual}.</p>`;
}

// Draws the dropdowns and the chosen graph into `box`, and redraws when a dropdown changes.
function lab(box, key, make, above, stale, first = '') {
  const saved = state.lab[key] ??= {};
  const panel = make(saved);
  box.innerHTML = `<div class="controls">${first}${panel.controls}</div>${above(panel)}<h4>${esc(panel.title)}</h4><div class="graph">${panel.graph()}</div>`;
  box.querySelector('.controls').onchange = async ({ target: { name, value } }) => {
    if (name === 'goal') return; // the "Predicting" dropdown is handled by showModel
    saved[name] = panel.values[name][value];
    box.querySelector('.graph').innerHTML = '<progress></progress><p class="muted">Working…</p>'; // retraining takes a moment
    await new Promise(resolve => setTimeout(resolve, 30));
    if (stale()) return;
    lab(box, key, make, above, stale, first);
    box.querySelector(`[name="${name}"]`)?.focus({ preventScroll: true });
  };
}

function rulesLab(box, stale) {
  const baskets = present(firstOf('items').values).map(listItems);
  lab(box, 'apriori', saved => Diagrams.rules(baskets, saved), ({ found }) => statRow([['Rules found', found.length],
    ['Strongest pattern (times more often)', found.length ? `${Math.max(...found.map(r => r.lift)).toFixed(1)}×` : '–'], ['Baskets', baskets.length]]), stale);
}

// The list is grouped, so each model needs only its name.
const MODEL_GROUPS = { Predicting: ['regression', 'classification', 'both'], Grouping: ['clustering'], 'Buying patterns': ['patterns'] };

// The list carries one "Best" label only: the model recommended for what you are predicting,
// meaning the column picked on Predict or under "Predicting" ('' is grouping).
const mainTarget = () => state.target ?? (state.report?.task === 'clustering' ? '' : targetsFor('both').at(-1));

async function markBest() {
  const ds = state.ds, target = mainTarget();
  if (target === undefined) return; // no column here can be predicted
  const report = await getReport(target).catch(() => null);
  if (!report || ds !== state.ds || target !== mainTarget()) return;
  view.querySelectorAll('.model').forEach(b => b.classList.toggle('best', b.dataset.model === report.winner.key));
}

const openModel = key => showModel(key).then(markBest);

function models() {
  const button = m => `<button type="button" class="model${blocker(m) ? ' off' : ''}" data-model="${m.key}" title="${TASKS[m.task]}">${m.name}</button>`;
  view.innerHTML = `${intro('Models', 'Every model in the toolbox. Click one to see its numbers and graphs on your data.')}
    <div class="lab">
      <div class="model-list">${Object.entries(MODEL_GROUPS).map(([title, tasks]) =>
        `<div class="model-group"><h4>${title}</h4>${CATALOG.filter(m => tasks.includes(m.task)).map(button).join('')}</div>`).join('')}</div>
      <div id="detail" class="card wide" aria-live="polite"></div>
    </div>
    ${nextButton('ask', 'Next: ask a question')}`;
  $('.model-list').onclick = event => {
    const clicked = event.target.closest('[data-model]');
    if (!clicked) return;
    openModel(clicked.dataset.model);
    // bring the numbers into view when the list sits above them, or they scrolled away
    const detail = $('#detail');
    if (innerWidth <= 760 || detail.getBoundingClientRect().top < 0) detail.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  };
  // open on a model that can answer that question, so the first panel agrees with the label
  const main = mainTarget(), usable = CATALOG.filter(m => m.key !== 'baseline' && !blocker(m));
  const answers = m => m.task === 'clustering' ? main === '' : m.task !== 'patterns' && targetsFor(m.task).includes(main);
  openModel(state.model ?? (usable.find(answers) ?? usable[0])?.key ?? 'baseline');
}

let turn = 0; // only the newest request may write into the panel

async function showModel(key) {
  const mine = ++turn, ds = state.ds, box = $('#detail'), stale = () => mine !== turn;
  const model = CATALOG.find(m => m.key === key), reason = blocker(model);
  state.model = key;
  view.querySelectorAll('.model').forEach(b => setCurrent(b, b.dataset.model === key && 'true'));

  const targets = reason || model.task === 'clustering' || model.task === 'patterns' ? [] : targetsFor(model.task);
  const target = targets.includes(state.target) ? state.target : targets.at(-1) ?? '';
  box.className = 'card wide in';
  // a model that cannot answer your question shows another column instead, so say that
  const main = mainTarget();
  const note = main && target && target !== main ? `<p class="muted highlight">It cannot predict ${esc(pretty(main))}, so this shows ${esc(pretty(target))}.</p>` : '';
  box.innerHTML = `<div class="model-head"><h3>${model.name}</h3><span class="tag">${TASKS[model.task]}</span></div>
    <p class="muted">${model.about}</p>${note}<div id="result"></div>`;
  const result = $('#result');
  if (reason) return result.innerHTML = `<p class="muted">Not usable on this data. ${reason}</p>`;
  if (model.task === 'patterns') return rulesLab(result, stale);

  // "Predicting" sits with the other dropdowns, and stays put while the models train.
  const goal = targets.length ? `<label>Predicting <select name="goal">${options(targets, target, pretty)}</select></label>` : '';
  const show = html => result.innerHTML = (goal && `<div class="controls">${goal}</div>`) + html;
  result.onchange = ({ target: { name, value } }) => {
    if (name !== 'goal') return;
    state.target = value;
    state.lab = {};
    openModel(key);
  };
  show('<progress></progress><p class="muted">Training the models…</p>');

  try {
    const report = await getReport(target, (done, label) => stale() || show(progress(done, label)));
    if (stale() || ds !== state.ds || !box.isConnected) return;
    lab(result, key, saved => Diagrams.draw(report, key, saved),
      panel => tiles(report, panel.result()) + verdict(report, key, panel), stale, goal);
  } catch (error) {
    if (!stale()) show(`<p role="alert">${esc(error.message)}</p>`);
  }
}

// ---------- Pop-out column card ----------

const ICONS = {
  // one small picture per model, for the cards on the Predict tab
  baseline: '<path d="M3 13h18M7 7h.01M12 18h.01M17 8h.01"/>',
  linear: '<path d="M4 19L20 5M6 13h.01M11 17h.01M13 8h.01M18 12h.01"/>',
  logistic: '<path d="M3 19c11 0 7-14 18-14"/>',
  bayes: '<path d="M3 18c5 0 5-12 9-12s4 12 9 12M3 21h18"/>',
  tree: '<circle cx="12" cy="5" r="2.2"/><circle cx="6" cy="19" r="2.2"/><circle cx="18" cy="19" r="2.2"/><path d="M11 7l-4 10M13 7l4 10"/>',
  knn: '<circle cx="12" cy="12" r="2.4"/><circle cx="5" cy="6" r="1.6"/><circle cx="19" cy="8" r="1.6"/><circle cx="7" cy="19" r="1.6"/><path d="M10 10.4L6.3 7.2M14.2 11l3.4-2.1M10.6 14l-2.5 3.7"/>',
  forest: '<path d="M7 3l-4 9h8zM7 12v8M17 7l-4 8h8zM17 15v5"/>',
  kmeans: '<circle cx="7" cy="8" r="3.5"/><circle cx="17" cy="9" r="3.5"/><circle cx="11" cy="17" r="3.5"/>',
  agglomerative: '<path d="M4 20v-6h6v6M14 20V11h6v9M7 14V5h10v6"/>',
  divisive: '<path d="M12 3v6M5 21v-6h14v6M12 9v6"/>',
  info: '<path d="M12 3l9 9-9 9-9-9z"/>',
  numbers: '<path d="M9 4L7 20M17 4l-2 16M4 9h16M3 15h16"/>',
  links: '<circle cx="6" cy="17" r="3"/><circle cx="18" cy="7" r="3"/><path d="M8 15l8-6"/>',
  bars: '<path d="M5 20v-7M12 20V4M19 20v-11"/>',
  box: '<path d="M3 12h4M17 12h4M3 8v8M21 8v8M7 7h10v10H7z"/>',
  dots: '<path d="M5 18h.01M9 12h.01M13 15h.01M16 7h.01M20 10h.01M7 7h.01"/>',
  donut: '<circle cx="12" cy="12" r="8"/><path d="M12 4v8l6 5"/>',
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

// Radio inputs drive which panel shows (see style.css), so switching needs no script.
const tabs = (group, items) => items.map(([name, glyph], i) =>
  `<input type="radio" name="${group}" id="${group}${i}" ${i ? '' : 'checked'}><label for="${group}${i}">${icon(glyph)}<span>${name}</span></label>`).join('');

function openColumn(index, from) {
  const col = state.ds.cols[index], d = describe(col), list = entries(col), name = pretty(col.name);
  const number = col.type === 'number' && d.count > 0;
  const facts = number
    ? [['Average', d.mean], ['Middle value', d.median], ['Lowest', d.min], ['Highest', d.max], ['Lower quarter ends at', d.q1], ['Upper quarter starts at', d.q3], ['Typical spread (±)', d.std], ['Unusual values', d.outliers], ['Empty', d.missing]]
    : [['Filled rows', d.count], ['Different values', list.length], ['Empty', d.missing]];

  const rowDots = () => plotXY(col.values.map((v, row) => [row + 1, v]).filter(complete).slice(0, 600), 'Row', name);
  const charts = number
    ? [['Spread', 'bars', histogramBars(d)], ['Range', 'box', boxPlot(d)], ['Row by row', 'dots', rowDots()]]
    : list.length ? [['Counts', 'bars', hbars(list.slice(0, 10))], ['Share', 'donut', donut(list.slice(0, 6))]] : [];

  // What this column is connected to: other numbers, or the average of a number per value.
  const measure = firstOf('number');
  const related = number
    ? correlationPairs(state.ds).filter(p => p.a === col.name || p.b === col.name).slice(0, 5)
        .map(p => [pretty(p.a === col.name ? p.b : p.a), Math.abs(p.r)])
    : measure && col.type === 'category'
      ? list.slice(0, 8).map(([value]) => [value, mean(present(measure.values.filter((_, i) => col.values[i] === value))) || 0])
      : [];
  const relatedTitle = number ? 'Moves together with (1 is strongest)' : `Average ${measure ? pretty(measure.name) : ''} for each value`;

  const panels = [
    ['About', 'info', `<p>${esc(describeColumn(col, d, list))}</p>
      <dl><dt>Type</dt><dd>${KINDS[col.type]}</dd><dt>Filled rows</dt><dd>${fmt(d.count)}</dd><dt>Empty</dt><dd>${fmt(d.missing)}</dd></dl>`],
    ['Numbers', 'numbers', `<dl>${facts.map(([label, v]) => `<dt>${label}</dt><dd>${fmt(v)}</dd>`).join('')}</dl>`],
    ...(related.length ? [['Links', 'links', `<p>${esc(relatedTitle)}</p>${hbars(related)}`]] : []),
  ];
  const [headline, caption] = number ? [fmt(d.median), 'middle value']
    : list.length ? [list[0][0], 'most common'] : ['–', 'empty'];

  const dialog = $('#profile'), trail = $('#trail'); // held first: the trail may still be inside the card
  dialog.innerHTML = `<div class="profile in">
    <button type="button" class="close" aria-label="Close">×</button>
    <div class="side">
      <div class="icons">${tabs('info', panels)}</div>
      <div class="panel">${panels.map((p, i) => `<section data-panel="${i}">${p[2]}</section>`).join('')}</div>
    </div>
    <div class="stage">
      <h2>${esc(name)}</h2>
      <div class="frame">
        <div class="headline"><b>${esc(headline)}</b><span>${caption}</span></div>
        ${charts.map((c, i) => `<section data-chart="${i}">${c[2]}</section>`).join('') || '<p>Nothing to draw.</p>'}
      </div>
    </div>
    <div class="thumbs">${tabs('chart', charts)}</div>
  </div>`;
  dialog.showModal();
  dialog.focus(); // so no button starts with a focus ring; Tab still reaches them
  dialog.append(trail); // a modal dialog covers the page, so the cursor trail moves inside it

  if (reduced) return;
  const to = dialog.getBoundingClientRect(), start = from.getBoundingClientRect();
  const dx = start.x + start.width / 2 - to.x - to.width / 2, dy = start.y + start.height / 2 - to.y - to.height / 2;
  dialog.animate([{ translate: `${dx}px ${dy}px`, scale: .4, opacity: 0 }, { translate: '0 0', scale: 1, opacity: 1 }],
    { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
}
