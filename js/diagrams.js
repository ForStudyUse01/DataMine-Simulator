// One set of graphs per model, drawn from what that model actually learned,
// plus the dropdowns that change either the model or the picture.
// Helpers from the other scripts (esc, fmt, plotXY ...) exist by the time anything here runs.
const Diagrams = (() => {
  // ---------- SVG pieces ----------
  const svg = (label, body) => `<svg class="plot" viewBox="0 0 600 350" role="img" aria-label="${esc(label)}">${body}</svg>`;
  const extent = values => values.reduce(([lo, hi], v) => [Math.min(lo, v), Math.max(hi, v)], [Infinity, -Infinity]);
  const scale = (lo, hi, from, to) => v => from + (to - from) * (v - lo) / (hi - lo || 1);
  const line = (x1, y1, x2, y2, extra = '') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${extra}/>`;
  const text = (x, y, value, anchor = 'middle') => `<text x="${x}" y="${y}" text-anchor="${anchor}">${esc(value)}</text>`;
  const short = (value, length) => String(value).length > length ? `${String(value).slice(0, length - 1)}…` : String(value);
  const note = words => `<p class="muted">${esc(words)}</p>`;

  // Upright bars: [name, value, highlighted].
  function uprights(label, bars, format = fmt) {
    const top = Math.max(...bars.map(b => b[1]), 1e-9), slot = 520 / bars.length;
    return svg(label, line(30, 300, 570, 300) + bars.map(([name, value, on = true], i) => {
      const height = 250 * Math.max(0, value) / top, x = 40 + i * slot;
      return `<rect class="${on ? 'solid' : 'faded'}" x="${x + slot * .15}" y="${300 - height}" width="${slot * .7}" height="${height}" rx="4"/>
        ${bars.length <= 8 ? text(x + slot / 2, 292 - height, format(value)) + text(x + slot / 2, 322, short(name, Math.floor(slot / 8))) : ''}`;
    }).join(''));
  }

  // How often each value occurs, with dashed markers: [value, words].
  function spread(label, values, marks) {
    const [lo, hi] = extent([...values, ...marks.map(m => m[0])]), bins = new Array(24).fill(0);
    for (const v of values) bins[Math.min(23, Math.floor(24 * (v - lo) / (hi - lo || 1)))]++;
    const X = scale(lo, hi, 40, 560), top = Math.max(...bins);
    return svg(label, bins.map((n, i) => `<rect class="faded" x="${41 + i * 520 / 24}" y="${300 - 230 * n / top}" width="${520 / 24 - 2}" height="${230 * n / top}" rx="3"/>`).join('')
      + marks.map(([v, words], i) => line(X(v), 34 + i * 24, X(v), 300, `class="${i ? 'second' : 'ideal'}"`)
        + text(X(v), 24 + i * 24, words, X(v) < 130 ? 'start' : X(v) > 470 ? 'end' : 'middle')).join('')
      + line(30, 300, 570, 300) + text(40, 322, fmt(lo), 'start') + text(560, 322, fmt(hi), 'end'));
  }

  // Bars either side of a middle line, for pushes up and down.
  function pushes(label, list) {
    const top = Math.max(...list.map(x => Math.abs(x[1])), 1e-9), gap = Math.min(44, 300 / list.length);
    return svg(label, line(380, 8, 380, 316) + list.map(([name, v], i) => {
      const width = 180 * Math.abs(v) / top, y = 14 + i * gap, height = Math.min(24, gap * .7);
      return `<rect class="${v < 0 ? 'down' : 'solid'}" x="${v < 0 ? 380 - width : 380}" y="${y}" width="${width}" height="${height}" rx="4"/>
        ${text(190, y + height / 2 + 4, short(name, 26), 'end')}`;
    }).join('') + text(370, 340, '◀ pushes down', 'end') + text(390, 340, 'pushes up ▶', 'start'));
  }

  // Nested { words, sub, tone, kids, edges } drawn as boxes, first box at the top.
  function boxes(label, root) {
    let leaves = 0, deepest = 1;
    const place = (node, depth) => {
      deepest = Math.max(deepest, depth);
      node.depth = depth;
      node.x = node.kids ? mean(node.kids.map(kid => place(kid, depth + 1).x)) : leaves++;
      return node;
    };
    place(root, 0);
    const slot = 600 / leaves, step = Math.min(96, 300 / deepest);
    const X = n => (n.x + .5) * slot, Y = n => 24 + n.depth * step;
    const draw = node => {
      const width = node.kids ? 150 : Math.min(150, slot - 8), tone = node.tone ?? 'var(--brand)';
      return (node.kids ?? []).map((kid, i) => line(X(node), Y(node) + 18, X(kid), Y(kid) - 18, 'class="branch"')
          + (node.edges ? text((X(node) + X(kid)) / 2, (Y(node) + Y(kid)) / 2 + 4, node.edges[i]) : '') + draw(kid)).join('')
        + `<g><title>${esc(node.words)}</title><rect x="${X(node) - width / 2}" y="${Y(node) - 18}" width="${width}" height="36" rx="9" style="fill:color-mix(in srgb, ${tone} ${node.kids ? 12 : 30}%, var(--card));stroke:${tone};stroke-width:2"/>
          ${text(X(node), Y(node) + (node.sub ? -2 : 5), short(node.words, Math.floor(width / 7)))}${node.sub ? text(X(node), Y(node) + 13, node.sub) : ''}</g>`;
    };
    return svg(label, draw(root));
  }

  // ---------- Reading what a model was trained on ----------
  const classesOf = report => report.task === 'classification' ? report.labels.length : 0;
  const answerText = (report, value) => report.task === 'classification' ? String(report.labels[value]) : fmt(value);
  const real = (input, z) => z * input.std + input.mean;
  const inputName = m => m.value === undefined ? pretty(m.col.name) : `${pretty(m.col.name)}: ${m.value}`;
  const column = (report, j) => report.X.map(r => r[j]);
  // The average row with one input moved to a real value `v`: what that column does on its own.
  const withInput = (report, input) => {
    const base = report.X[0].map((_, j) => mean(column(report, j)));
    return v => base.with(input.j, (v - input.mean) / input.std);
  };

  // How tied one input is to the answer: correlation for numbers, gap between category averages for labels.
  function pull(report, j) {
    const values = column(report, j), m = mean(values), total = sum(values.map(v => (v - m) ** 2)) || 1;
    if (report.task === 'regression') {
      const ym = mean(report.y);
      return sum(values.map((v, i) => (v - m) * (report.y[i] - ym))) ** 2 / (total * (sum(report.y.map(v => (v - ym) ** 2)) || 1));
    }
    return sum(report.labels.map((_, c) => {
      const own = values.filter((_, i) => report.y[i] === c);
      return own.length * (mean(own) - m) ** 2;
    })) / total;
  }
  // Number inputs, the most telling one first.
  const numberInputs = report => report.encode.meta.map((m, j) => ({ ...m, j })).filter(m => m.value === undefined)
    .map(m => ({ ...m, pull: pull(report, m.j) })).sort((a, b) => b.pull - a.pull);
  const inputNamed = (report, name) => numberInputs(report).find(m => m.col.name === name);

  // ---------- How each supervised model works ----------
  function oneAnswer({ report, model }) {
    const answer = model([]);
    if (report.task === 'regression') return spread('The one value it guesses', report.y, [[answer, `always guesses ${fmt(answer)}`]])
      + note('The bars show how often each real value occurs.');
    return uprights('Rows per category', report.labels.map((l, c) => [l, report.y.filter(v => v === c).length, c === answer]))
      + note(`It always answers ${report.labels[answer]}, the filled bar.`);
  }

  function fittedLine({ report, model, x }) {
    const input = inputNamed(report, x), at = withInput(report, input);
    const points = report.X.slice(0, 400).map((r, i) => [real(input, r[input.j]), report.y[i]]);
    const ends = extent(points.map(p => p[0])).map(v => [v, model(at(v))]);
    return plotXY(points, pretty(x), pretty(report.target), { include: ends,
      over: (X, Y) => `<polyline points="${ends.map(([a, b]) => `${X(a)},${Y(b)}`).join(' ')}"/>` })
      + note('The line is its guess as this column changes, with the other columns held at their average.');
  }

  function weights({ report, model, category }) {
    const w = report.task === 'regression' ? model.weights.slice(1) : model.weights[category];
    const list = report.encode.meta.map((m, j) => [inputName(m), w[j] * std(column(report, j))])
      .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 8);
    return pushes('How much each column pushes the answer', list)
      + note(report.task === 'regression' ? 'Longer bars matter more to the guess.' : `Longer bars matter more for choosing ${report.labels[category]}.`);
  }

  function chances({ report, model, x }) {
    const input = inputNamed(report, x), at = withInput(report, input);
    const [lo, hi] = extent(report.X.map(r => real(input, r[input.j])));
    const X = scale(lo, hi, 50, 580), Y = scale(0, 1, 300, 20);
    const steps = Array.from({ length: 61 }, (_, i) => {
      const v = lo + (hi - lo) * i / 60;
      return [v, model.probs(at(v))];
    });
    return svg('Chance of each category', line(50, 300, 580, 300) + line(50, 20, 50, 300)
      + report.labels.map((_, c) => `<polyline points="${steps.map(([v, p]) => `${X(v)},${Y(p[c])}`).join(' ')}" style="stroke:${series(c)}"/>`).join('')
      + text(44, 26, '100%', 'end') + text(44, 300, '0%', 'end') + text(50, 322, fmt(lo), 'start') + text(580, 322, fmt(hi), 'end') + text(315, 342, pretty(x)))
      + legend(report.labels.map(String));
  }

  function bells({ report, model, x }) {
    const input = inputNamed(report, x);
    const curves = model.stats.map(stats => ({ mid: real(input, stats[input.j][0]), width: Math.sqrt(stats[input.j][1]) * input.std }));
    const [lo, hi] = extent(curves.flatMap(c => [c.mid - 3 * c.width, c.mid + 3 * c.width]));
    const height = (c, v) => Math.exp(-(((v - c.mid) / c.width) ** 2) / 2) / c.width;
    const top = Math.max(...curves.map(c => height(c, c.mid))), X = scale(lo, hi, 30, 570), Y = scale(0, top, 300, 24);
    return svg('Typical values of each category', curves.map((c, i) => {
      const points = Array.from({ length: 81 }, (_, s) => lo + (hi - lo) * s / 80).map(v => `${X(v)},${Y(height(c, v))}`).join(' ');
      return `<polygon points="30,300 ${points} 570,300" style="fill:${series(i)};fill-opacity:.2;stroke:${series(i)};stroke-width:2"/>`;
    }).join('') + line(30, 300, 570, 300) + text(30, 322, fmt(lo), 'start') + text(570, 322, fmt(hi), 'end') + text(300, 342, pretty(x)))
      + legend(report.labels.map(String)) + note('Each hill shows where a category usually sits. A new row goes to the hill that is highest there.');
  }

  function questions(report, root) {
    const classes = classesOf(report);
    const build = (node, depth) => {
      if (node.value || depth >= 3) {
        const answer = readOut(node.value ?? node.guess, classes);
        return { words: answerText(report, answer), sub: `${node.n} rows`, tone: classes ? series(answer) : undefined };
      }
      const m = report.encode.meta[node.f], isLabel = m.value !== undefined;
      const [yes, no] = isLabel ? [node.right, node.left] : [node.left, node.right];
      return { words: isLabel ? `${pretty(m.col.name)} is ${m.value}?` : `${pretty(m.col.name)} ≤ ${fmt(real(m, node.at))}?`,
        edges: ['yes', 'no'], kids: [build(yes, depth + 1), build(no, depth + 1)] };
    };
    return boxes('The questions the tree asks', build(root, 0)) + note('Only the first three questions are shown.');
  }

  // Which columns the questions are about, weighted by how many rows reach each question.
  function reliance(report, trees) {
    const weight = new Map();
    const visit = node => {
      if (node.value) return;
      const name = report.encode.meta[node.f].col.name;
      weight.set(name, (weight.get(name) ?? 0) + node.n);
      visit(node.left);
      visit(node.right);
    };
    trees.forEach(visit);
    const total = sum([...weight.values()]) || 1;
    return hbars([...weight].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, n]) => [pretty(name), n / total]), percent)
      + note('Share of the questions each column gets.');
  }

  function votes({ report, model, row }) {
    const classes = classesOf(report), x = report.X[row];
    const each = model.trees.map(t => readOut(walk(t, x), classes));
    if (!classes) return spread('What each tree guesses', each, [[model(x), `average ${fmt(model(x))}`], [report.y[row], `real ${fmt(report.y[row])}`]])
      + note('Each tree guesses on its own. The forest answers with the average.');
    const columns = Math.max(10, Math.ceil(Math.sqrt(each.length * 2))), size = Math.min(48, 540 / columns);
    return svg('Votes of the trees', [...each].sort((a, b) => a - b).map((c, i) =>
      `<rect x="${30 + (i % columns) * size}" y="${30 + Math.floor(i / columns) * size}" width="${size - 6}" height="${size - 6}" rx="6" style="fill:${series(c)}"/>`).join(''))
      + legend(report.labels.map((l, c) => `${l}: ${each.filter(v => v === c).length} votes`))
      + note('One square per tree. The most votes wins.');
  }

  const neighbours = (report, model, row, k) => model.nearest(report.X[row], k + 1).filter(i => i !== row).slice(0, k);

  function neighbourMap({ report, model, x, y, row, k }) {
    const a = inputNamed(report, x), b = inputNamed(report, y), near = neighbours(report, model, row, k);
    const at = i => [real(a, report.X[i][a.j]), real(b, report.X[i][b.j]), classesOf(report) ? report.y[i] : 0];
    const others = report.X.slice(0, 400).map((_, i) => i).filter(i => i !== row && !near.includes(i));
    const points = [...others.map(i => [...at(i), 'dim']), ...near.map(at)];
    const here = at(row);
    return plotXY(points, pretty(x), pretty(y), { include: [here],
      under: (X, Y) => near.map(i => line(X(here[0]), Y(here[1]), X(at(i)[0]), Y(at(i)[1]), 'class="link"')).join(''),
      over: (X, Y) => `<circle class="target" cx="${X(here[0])}" cy="${Y(here[1])}" r="10"/>` })
      + note('The ring is the chosen row, joined to the rows it copies. Closeness uses every column, not only these two.');
  }

  function distances({ report, model, row, k }) {
    const list = neighbours(report, model, row, Math.max(25, k)).map(i => [Math.sqrt(dist2(report.X[i], report.X[row])), classesOf(report) ? report.y[i] : 0]);
    const X = scale(0, Math.max(...list.map(d => d[0]), 1e-9), 80, 570);
    return svg('Distance to the nearest rows', line(80, 175, 570, 175) + list.map(([d, c], i) =>
      `<circle cx="${X(d)}" cy="${175 + (i % 2 ? 1 : -1) * (18 + 9 * (i % 5))}" r="${i < k ? 9 : 5}" style="fill:${series(c)};opacity:${i < k ? 1 : .35}"/>`).join('')
      + `<circle class="target" cx="80" cy="175" r="10"/>` + text(80, 330, 'chosen row') + text(570, 330, 'further away', 'end'))
      + note('The large dots are the rows it copies.');
  }

  function copied({ report, model, row, k }) {
    const near = neighbours(report, model, row, k), classes = classesOf(report);
    const list = classes ? tally(near.map(i => report.y[i])).map(([c, n]) => [String(report.labels[c]), n])
      : near.map(i => [`Row ${report.sample[i] + 1}`, report.y[i]]);
    return hbars(list) + note(classes ? 'Count of each answer among the neighbours. The most common one wins.'
      : `It answers with the average of these: ${fmt(mean(near.map(i => report.y[i])))}.`);
  }

  // ---------- Clustering ----------
  const groups = run => Array.from({ length: run.k }, (_, i) => i);
  const groupNames = run => groups(run).map(g => `Group ${g + 1}`);
  const members = (report, run, g) => report.points.filter((_, i) => run.labels[i] === g);

  function groupPoints(report, run, x, y) {
    const [a, b] = [x, y].map(name => report.features.find(f => f.name === name));
    return report.points.map((row, i) => [a.values[row], b.values[row], run.labels[i]]).filter(complete);
  }
  const groupMap = ({ report, run, x, y }) => plotXY(groupPoints(report, run, x, y), pretty(x), pretty(y)) + legend(groupNames(run));

  function centres({ report, run, x, y }) {
    const points = groupPoints(report, run, x, y);
    const middle = groups(run).map(g => {
      const own = points.filter(p => p[2] === g);
      return [mean(own.map(p => p[0])), mean(own.map(p => p[1]))];
    });
    return plotXY(points, pretty(x), pretty(y), {
      under: (X, Y) => points.map(([a, b, g]) => line(X(middle[g][0]), Y(middle[g][1]), X(a), Y(b), `style="stroke:${series(g)};stroke-opacity:.35"`)).join(''),
      over: (X, Y) => middle.map(([a, b], g) => points.some(p => p[2] === g) ? `<circle class="target" cx="${X(a)}" cy="${Y(b)}" r="11" style="fill:${series(g)}"/>` : '').join('') })
      + legend(groupNames(run)) + note('Each row is joined to the centre of its group.');
  }

  function joins({ result, run }) {
    // The k-1 widest joins sit above the groups; keep opening branches for detail below them.
    const above = new Set(), open = [result.tree];
    const widest = () => open.filter(n => n.children).sort((a, b) => b.dist - a.dist)[0];
    const expand = node => open.splice(open.indexOf(node), 1, ...node.children);
    for (let i = 1; i < run.k; i++) {
      const node = widest();
      above.add(node);
      expand(node);
    }
    while (open.length < 14 && widest()) expand(widest());
    const leaves = new Set(open), Y = scale(0, result.tree.dist || 1, 290, 20);
    let slot = 0;
    const draw = node => {
      const tone = above.has(node) ? 'var(--muted)' : series(run.labels[node.first]);
      if (leaves.has(node)) {
        const x = 30 + slot++ * 540 / (open.length - 1 || 1);
        return { x, y: 296, out: `<circle cx="${x}" cy="296" r="7" style="fill:${tone}"/>${text(x, 320, node.size)}` };
      }
      const [a, b] = node.children.map(draw), y = Y(node.dist);
      return { x: (a.x + b.x) / 2, y, out: `${a.out}${b.out}<path d="M${a.x} ${a.y}V${y}H${b.x}V${b.y}" style="fill:none;stroke:${tone};stroke-width:2.5"/>` };
    };
    return svg('How rows were joined into groups', draw(result.tree).out + text(300, 344, 'rows in each branch'))
      + note('Read from the bottom. Rows are joined two groups at a time, and higher joins are less alike.');
  }

  function splits({ run }) {
    const root = { id: 0 }, byId = new Map([[0, root]]);
    for (const { from, to } of run.labels.splits) {
      const node = byId.get(from);
      node.kids = [{ id: from }, { id: to }];
      node.kids.forEach(kid => byId.set(kid.id, kid));
    }
    const name = node => {
      if (node.kids) {
        node.size = sum(node.kids.map(kid => name(kid).size));
        node.words = node === root ? 'All rows' : 'Split again';
      } else {
        node.size = run.labels.filter(l => l === node.id).length;
        node.words = `Group ${node.id + 1}`;
        node.tone = series(node.id);
      }
      node.sub = `${node.size} rows`;
      return node;
    };
    return boxes('How rows were split into groups', name(root)) + note('Read from the top. The loosest group is split in two each time.');
  }

  function profile({ report, run }) {
    return `<div class="scroll matrix"><table><tr><th>Average</th>${groupNames(run).map(name => `<th>${name}</th>`).join('')}</tr>
      ${report.features.map(col => {
        const averages = groups(run).map(g => mean(present(members(report, run, g).map(row => col.values[row]))));
        const [lo, hi] = extent(averages.filter(Number.isFinite));
        return `<tr><th>${esc(pretty(col.name))}</th>${averages.map(v =>
          `<td class="hit" style="--a:${Number.isFinite(v) ? .55 * (v - lo) / (hi - lo || 1) : 0}">${fmt(v)}</td>`).join('')}</tr>`;
      }).join('')}</table></div>` + note('Darker means a higher average than in the other groups.');
  }

  // ---------- Which graphs and settings each model offers ----------
  const choices = (values, label = String) => values.map(v => [v, label(v)]);
  const SETTINGS = {
    baseline: report => report.task === 'regression'
      ? [{ name: 'guess', label: 'Guess with', def: 'average', options: [['average', 'The average'], ['middle', 'The middle value']] }] : [],
    linear: () => [{ name: 'penalty', label: 'Keep weights small', def: .001, options: [[.001, 'Barely'], [1, 'A little'], [10, 'More'], [100, 'A lot']] }],
    logistic: () => [{ name: 'rounds', label: 'Training rounds', def: 150, options: choices([10, 40, 150, 400]) }],
    bayes: () => [{ name: 'smoothing', label: 'Widen the hills', def: .05, options: [[.001, 'Not at all'], [.05, 'A little'], [.5, 'More'], [2, 'A lot']] }],
    tree: () => [{ name: 'depth', label: 'Questions deep', def: 8, options: choices([1, 2, 3, 5, 8], v => `Up to ${v}`) }],
    knn: () => [{ name: 'k', label: 'Neighbours to copy', def: 5, options: choices([1, 3, 5, 9, 15, 25]) }],
    forest: () => [{ name: 'trees', label: 'Number of trees', def: 30, options: choices([5, 10, 30, 60]) }],
  };

  const view = (id, label, draw, needs = [], ok) => ({ id, label, draw, needs, ok });
  const hasColumn = c => Boolean(c.x), hasTwoColumns = c => Boolean(c.y);
  const HOW = {
    baseline: [view('guess', 'Its one answer', oneAnswer)],
    linear: [view('line', 'Its line through one column', fittedLine, ['x'], hasColumn), view('weights', 'How much each column pushes', weights)],
    logistic: [view('chances', 'Chance of each category', chances, ['x'], hasColumn), view('weights', 'How much each column pushes', weights, ['category'])],
    bayes: [view('hills', 'What each category looks like', bells, ['x'], hasColumn)],
    tree: [view('questions', 'The questions it asks', c => questions(c.report, c.model.trees[0])),
      view('reliance', 'Which columns it relies on', c => reliance(c.report, c.model.trees))],
    knn: [view('map', 'The rows it copies from', neighbourMap, ['x', 'y', 'row'], hasTwoColumns),
      view('distances', 'How close the nearest rows are', distances, ['row']), view('copied', 'What its neighbours answered', copied, ['row'])],
    forest: [view('votes', 'How its trees vote', votes, ['row']), view('reliance', 'Which columns it relies on', c => reliance(c.report, c.model.trees)),
      view('one', 'One of its trees', c => questions(c.report, c.model.trees[c.tree]), ['tree'])],
  };

  // The model's answers against the truth. The Predict tab shows the same picture.
  const outcome = (report, result) => report.task === 'regression' ? plotXY(result.pairs.slice(0, 400), 'Real', 'Guessed', { diagonal: true })
    : report.task === 'classification' ? confusion(result.pairs, report.labels)
    : groupMap({ report, run: result, x: report.features[0].name, y: report.features[1].name });

  const rounds = view('rounds', 'Score in each test round', c => hbars(c.result.foldScores.map((s, i) => [`Round ${i + 1}`, Math.max(0, s)]), n => n.toFixed(3))
    + note('The data is cut into 5 parts. Each round tests on the part the model did not see.'));
  const CHECKS = {
    regression: [
      view('actual', 'Guessed against real', c => outcome(c.report, c.result) + note('Dots on the dashed line are perfect guesses.')),
      view('misses', 'How big the misses are', c => spread('Misses', c.result.pairs.map(([a, g]) => g - a), [[0, 'no miss']]) + note('Guess minus real value. A tall, narrow shape near the line is good.')),
      rounds,
    ],
    classification: [
      view('actual', 'Confusion table', c => outcome(c.report, c.result) + note('Rows are the real answer, columns the guess.')),
      view('recall', 'Right answers per category', c => uprights('Right answers per category', c.report.labels.map((l, i) => {
        const own = c.result.pairs.filter(p => p[0] === i);
        return [l, own.filter(p => p[1] === i).length / (own.length || 1)];
      }), percent)),
      rounds,
    ],
  };

  const mapView = view('map', 'Groups on two columns', groupMap, ['x', 'y']);
  const GROUP_VIEWS = [view('profile', 'What each group looks like', profile),
    view('sizes', 'Rows in each group', ({ run }) => hbars(groupNames(run).map((name, g) => [name, run.labels.filter(l => l === g).length]))),
    view('curve', 'How clear each group count is', ({ result, run }) => curvePlot(result.runs.map(r => [r.k, r.score]), run.k)
      + note('Higher is clearer. The large dot is the count shown.'))];
  const CLUSTER_VIEWS = {
    kmeans: [view('centres', 'Rows around their centres', centres, ['x', 'y']), ...GROUP_VIEWS],
    agglomerative: [view('joins', 'How rows were joined', joins), mapView, ...GROUP_VIEWS],
    divisive: [view('splits', 'How rows were split', splits), mapView, ...GROUP_VIEWS],
  };

  // Option values are positions in the list, so numbers stay numbers when they are read back.
  const menu = ({ name, label, options, value }) => `<label>${label}<select name="${name}">${
    options.map(([v, words], i) => `<option value="${i}" ${v === value ? 'selected' : ''}>${esc(words)}</option>`).join('')}</select></label>`;
  const dropdowns = menus => ({
    values: Object.fromEntries(menus.map(m => [m.name, m.options.map(o => o[0])])),
    controls: menus.map(menu).join(''),
  });
  // Each setting with what the user picked, or its usual value.
  const choose = (specs, saved) => specs.map(s => ({ ...s, value: s.options.some(o => o[0] === saved[s.name]) ? saved[s.name] : s.def }));
  const valuesOf = settings => Object.fromEntries(settings.map(s => [s.name, s.value]));
  const graphMenu = (views, shown) => ({ name: 'view', label: 'Graph', options: views.map(v => [v.id, v.label]), value: shown.id });

  // The graph and dropdowns for one model. `saved` holds what the user picked; leave it out for the defaults.
  function draw(report, key, saved = {}) {
    const clustering = report.task === 'clustering';
    const found = clustering ? report.results.find(r => r.key === key) : null;
    const settings = choose(clustering
      ? [{ name: 'groups', label: 'Number of groups', def: found.k, options: choices(found.runs.map(r => r.k)) }]
      : SETTINGS[key](report), saved);
    const picked = valuesOf(settings), changed = valuesOf(settings.filter(s => s.value !== s.def));
    const names = (clustering ? report.features : numberInputs(report).map(m => m.col)).map(f => f.name);

    const c = { report, ...picked };
    c.x = names.includes(saved.x) ? saved.x : names[0];
    c.y = names.includes(saved.y) && saved.y !== c.x ? saved.y : names.find(n => n !== c.x);
    if (clustering) Object.assign(c, { result: found, run: found.runs.find(r => r.k === picked.groups) });
    else {
      c.row = saved.row < report.rows ? saved.row : 0;
      c.category = saved.category < report.labels.length ? saved.category : 0;
      c.tree = saved.tree < picked.trees ? saved.tree : 0;
      Object.defineProperties(c, { // trained only when a graph needs it
        result: { get: () => report.evaluate(key, changed) },
        model: { get: () => report.fit(key, changed) },
      });
    }

    let views = CLUSTER_VIEWS[key];
    if (!clustering) {
      const checks = CHECKS[report.task], own = HOW[key].filter(v => !v.ok || v.ok(c));
      views = own.length ? [...own, ...checks] : [checks[1], checks[0], ...checks.slice(2)];
    }
    const shown = views.find(v => v.id === saved.view) ?? views[0];

    const columns = names.map(n => [n, pretty(n)]);
    const extra = {
      x: () => ['Column across', columns],
      y: () => ['Column up', columns.filter(([n]) => n !== c.x)],
      row: () => ['Row to explain', Array.from({ length: Math.min(40, report.rows) }, (_, i) => [i, `Row ${report.sample[i] + 1}: ${answerText(report, report.y[i])}`])],
      category: () => ['Category', report.labels.map((l, i) => [i, String(l)])],
      tree: () => ['Tree number', Array.from({ length: picked.trees }, (_, i) => [i, `Tree ${i + 1}`])],
    };
    const needed = shown.needs.map(name => {
      const [label, options] = extra[name]();
      return { name, label, options, value: c[name] };
    });
    return {
      title: shown.label,
      graph: () => shown.draw(c),
      result: () => clustering ? c.run : c.result,
      changed: Object.keys(changed).length > 0,
      ...dropdowns([graphMenu(views, shown), ...settings, ...needed]),
    };
  }

  // ---------- Items bought together ----------
  function itemWeb(rules) {
    const items = [...new Set(rules.flatMap(r => [...r.from, r.to]))];
    const at = new Map(items.map((item, i) => {
      const angle = 2 * Math.PI * i / items.length - Math.PI / 2;
      return [item, [300 + 215 * Math.cos(angle), 175 + 135 * Math.sin(angle)]];
    }));
    const links = new Map();
    for (const r of rules) for (const from of r.from) {
      const id = JSON.stringify([from, r.to]);
      links.set(id, Math.max(links.get(id) ?? 0, r.confidence));
    }
    const arrows = [...links].map(([id, confidence]) => {
      const [from, to] = JSON.parse(id), [x1, y1] = at.get(from), [x2, y2] = at.get(to);
      const length = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / length, uy = (y2 - y1) / length;
      // shifted sideways so the two directions between a pair do not overlap
      const sx = -uy * 5, sy = ux * 5, tx = x2 - ux * 34 + sx, ty = y2 - uy * 34 + sy;
      return `<g><title>${esc(from)} then ${esc(to)}: ${percent(confidence)}</title>
        ${line(x1 + ux * 34 + sx, y1 + uy * 34 + sy, tx, ty, `style="stroke:var(--brand);stroke-opacity:.55;stroke-width:${1 + 4 * confidence}"`)}
        <polygon points="${tx + ux * 9},${ty + uy * 9} ${tx - uy * 6},${ty + ux * 6} ${tx + uy * 6},${ty - ux * 6}" style="fill:var(--mark)"/></g>`;
    }).join('');
    return svg('Which items lead to which', arrows + items.map((item, i) => {
      const [x, y] = at.get(item);
      return `<circle cx="${x}" cy="${y}" r="30" style="fill:color-mix(in srgb, ${series(i)} 28%, var(--card));stroke:${series(i)}"/><g>${text(x, y + 4, short(item, 10))}</g>`;
    }).join('')) + note('An arrow means buying the first item makes the second more likely. Thicker is more certain.');
  }

  // The same shape as draw(), for the one method that has no prediction.
  const SORTS = [['lift', 'Lift'], ['confidence', 'Confidence'], ['support', 'How common']];
  function rules(transactions, saved = {}) {
    const settings = choose([
      { name: 'support', label: 'Bought together in at least', def: .05, options: choices([.02, .05, .1, .2], v => `${percent(v)} of baskets`) },
      { name: 'confidence', label: 'Confidence at least', def: .5, options: choices([.3, .5, .7, .9], percent) },
    ], saved);
    const { support, confidence } = valuesOf(settings);
    const items = [...new Set(transactions.flat())].sort();
    const item = items.includes(saved.item) ? saved.item : '';
    const sort = SORTS.some(([id]) => id === saved.sort) ? saved.sort : 'lift';
    const found = apriori(transactions, support, confidence)
      .filter(r => !item || r.from.includes(item) || r.to === item).sort((a, b) => b[sort] - a[sort]);
    const title = r => `${r.from.join(' + ')} → ${r.to}`;
    const views = [
      view('web', 'Which items lead to which', () => itemWeb(found.slice(0, 20))),
      view('bars', 'Strongest rules', () => hbars(found.slice(0, 10).map(r => [title(r), r[sort]]), v => sort === 'lift' ? `${v.toFixed(2)}×` : percent(v))),
      view('dots', 'Common against certain', () => plotXY(found.map((r, i) => [r.support, r.confidence, i, '', title(r)]), 'Share of baskets', 'Confidence')
        + note('Each dot is a rule. Top right rules are both common and reliable.')),
      view('table', 'All rules as a table', () => table(['If they buy', 'They also buy', 'Share of baskets', 'Confidence', 'Lift'],
        found.map(r => [r.from.join(' + '), r.to, percent(r.support), percent(r.confidence), r.lift.toFixed(2)]))),
    ];
    const shown = views.find(v => v.id === saved.view) ?? views[0];
    return {
      title: shown.label,
      graph: () => found.length ? shown.draw() : note('No rule is this strong. Lower one of the two limits.'),
      found,
      ...dropdowns([graphMenu(views, shown), ...settings,
        { name: 'item', label: 'Item', options: [['', 'All items'], ...items.map(i => [i, i])], value: item },
        { name: 'sort', label: 'Order by', options: SORTS, value: sort }]),
    };
  }

  return { draw, rules, outcome };
})();
