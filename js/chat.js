// Answers questions about the loaded dataset. Runs locally: nothing is sent anywhere.
if (typeof require !== 'undefined') Object.assign(globalThis, require('./data.js'), require('./trends.js'));

const norm = s => String(s).toLowerCase().replace(/[_?!,'"]+/g, ' ').replace(/\s+/g, ' ').trim();
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = s => new RegExp(`(?<![\\w.])${escapeRe(s)}(?:s|es)?(?![\\w.])`);

const AGGREGATES = [
  [/\b(average|mean|avg)\b/, 'average', mean],
  [/\bmedian\b/, 'median', a => quantile(sorted(a), .5)],
  [/\b(sum|total)\b/, 'total', sum],
  [/\b(max|maximum|highest|largest|biggest)\b/, 'maximum', a => a.reduce((x, y) => Math.max(x, y))],
  [/\b(min|minimum|lowest|smallest)\b/, 'minimum', a => a.reduce((x, y) => Math.min(x, y))],
  [/\b(std|standard deviation|spread)\b/, 'standard deviation', std],
];

const OPERATORS = [
  ['>=', (a, b) => a >= b, '>=|at least'],
  ['<=', (a, b) => a <= b, '<=|at most'],
  ['>', (a, b) => a > b, '>|above|over|greater than|more than'],
  ['<', (a, b) => a < b, '<|below|under|less than'],
  ['=', (a, b) => a === b, '=|is|equals|equal to'],
];

// Longest names first, so "unit price" wins over "price".
function findColumns(ds, q) {
  const found = [];
  let rest = q;
  for (const col of [...ds.cols].sort((a, b) => b.name.length - a.name.length)) {
    const match = wordRe(norm(col.name)).exec(rest);
    if (!match) continue;
    found.push({ col, at: match.index });
    rest = rest.slice(0, match.index) + ' '.repeat(match[0].length) + rest.slice(match.index + match[0].length);
  }
  return found.sort((a, b) => a.at - b.at).map(f => f.col);
}

function findFilters(ds, q, cols) {
  const filters = [];
  for (const col of cols) {
    for (const [sign, test, words] of OPERATORS) {
      const m = new RegExp(`${escapeRe(norm(col.name))}s?\\s*(?:is |are )?(?:${words})\\s*(-?\\d+(?:\\.\\d+)?${col.type === 'number' ? '' : '|[\\w-]+'})`).exec(q);
      if (!m) continue;
      const value = col.type === 'number' ? Number(m[1]) : m[1];
      filters.push({ col, label: `${col.name} ${sign} ${value}`, keep: v => v !== null && test(col.type === 'number' ? v : norm(v), value) });
      break;
    }
  }
  // A bare category value is a filter too: "average revenue in north".
  for (const col of ds.cols.filter(c => c.type === 'category' && !filters.some(f => f.col === c))) {
    const values = [...new Set(present(col.values))];
    if (values.length > 50) continue;
    const hits = values.filter(v => norm(v).length > 1 && wordRe(norm(v)).test(q));
    if (hits.length) filters.push({ col, label: `${col.name} is ${hits.join(' or ')}`, keep: v => hits.includes(v) });
  }
  return filters;
}

function answer(ds, question) {
  const q = norm(question);
  const cols = findColumns(ds, q);
  const filters = findFilters(ds, q, cols);
  const rows = Array.from({ length: ds.rows }, (_, i) => i).filter(i => filters.every(f => f.keep(f.col.values[i])));
  const scope = filters.length ? ` where ${filters.map(f => f.label).join(' and ')}` : '';
  const pick = col => present(rows.map(i => col.values[i]));
  const group = /\b(?:by|per|for each|each|across)\s+(.+)$/.exec(q);
  const groupCol = group && findColumns(ds, group[1]).find(c => c.type !== 'items');
  const numeric = cols.filter(c => c.type === 'number' && c !== groupCol);
  const agg = AGGREGATES.find(a => a[0].test(q));

  if (/^(hi|hello|hey)\b/.test(q))
    return { text: 'Ask which model is best, or for an average, total, median, min or max, a count, the top rows, missing values or correlations. Add "by <column>" to group, or "where <column> > 10" to filter.' };

  // Questions about models are answered by the page, which has the models (see modelReply in app.js).
  if (/\b(model|algorithm|predictor|regression|bayes|decision tree|random forest|neighbou?rs?|knn|k[ -]?means|agglomerative|divisive|apriori|plain guess)s?\b/.test(q) && !cols.some(c => /model|algorithm/i.test(c.name))) {
    // "what is a model?" wants it explained; only comparing words ask for the ranking
    const explain = /\bhow (does|to use)\b/.test(q) || !/\b(best|which|recommend\w*|suggest\w*|use|should|compare\w*|win\w*|better|good|accurate|accuracy|score\w*|rank\w*|top|why|not)\b/.test(q);
    return { models: { q, explain, target: /\b(group|cluster)/.test(q) ? '' : cols.find(c => c.type !== 'items')?.name } };
  }

  // What happens next, and what sells best: forecasts and top-5 breakdowns, computed from the rows (see trends.js).
  const sales = Trends.reply(ds, question, { cols, rows, scope });
  if (sales) return sales;

  // "How do I use this website?" Only when no column is named, so data about pages or apps still works.
  if (!cols.length && /^help\b|what can (you|i)|\b(website|web site|app|simulator|datamine)\b|\bhow (to|do i|can i) (use|start|begin)\b|\bhow does (this|it) work\b|\b(guide|tutorial|instructions|getting started)\b|\bwhere (do|should) i (start|begin)\b|\b(this|the) (site|page|tool)\b/.test(q))
    return {
      text: 'Follow the tabs from left to right. Your file never leaves your computer.',
      table: [['Where', 'What to do there'],
        ['Home', 'Upload a CSV file, or pick an example'],
        ['Summary', 'Read the highlights and compare two columns'],
        ['Columns', 'Click a card to see one column up close'],
        ['Predict', 'Choose what to predict and find the best model'],
        ['Models', 'Try each model and see its graphs'],
        ['Ask', 'Type a question, or tap a suggestion']],
    };

  if (/\b(columns|fields|variables|features)\b/.test(q) && !/\b(missing|correlat|relat|together|affect|depend)/.test(q))
    return { text: `${ds.cols.length} columns.`, table: [['Column', 'Type'], ...ds.cols.map(c => [c.name, c.type])] };

  if (/\b(missing|null|empty|blank)\b/.test(q)) {
    const gaps = (cols.length ? cols : ds.cols).map(c => [c.name, describe(c).missing]).filter(r => r[1]);
    return gaps.length ? { text: 'Missing values:', table: [['Column', 'Missing'], ...gaps] } : { text: 'No missing values.' };
  }

  if (/\bduplicate/.test(q)) return { text: `${duplicateRows(ds)} duplicate rows.` };

  if (/correlat|relationship|related|together|affects?\b|depends?\b/.test(q)) {
    if (numeric.length >= 2) {
      const r = correlation(numeric[0], numeric[1]);
      return { text: r === null ? 'Not enough varying data to measure that.' : `Correlation between ${numeric[0].name} and ${numeric[1].name}: r = ${r.toFixed(3)}.` };
    }
    const pairs = correlationPairs(ds).filter(p => !numeric.length || p.a === numeric[0].name || p.b === numeric[0].name);
    return pairs.length
      ? { text: 'Strongest correlations:', table: [['Column', 'With', 'r'], ...pairs.slice(0, 5).map(p => [p.a, p.b, p.r.toFixed(3)])] }
      : { text: 'There are no two numeric columns to compare.' };
  }

  const top = /\b(top|bottom|first)\s+(\d+)/.exec(q);
  if (top) {
    const col = cols.filter(c => c.type === 'number').at(-1); // "top 5 by x" means sort, not group
    const order = [...rows];
    if (col && top[1] !== 'first') order.sort((a, b) => ((col.values[b] ?? -Infinity) - (col.values[a] ?? -Infinity)) * (top[1] === 'top' ? 1 : -1));
    const shown = order.slice(0, Math.min(25, Number(top[2])));
    return {
      text: `${top[1][0].toUpperCase() + top[1].slice(1)} ${shown.length} rows${col && top[1] !== 'first' ? ` by ${col.name}` : ''}${scope}:`,
      table: [ds.cols.map(c => c.name), ...shown.map(i => ds.cols.map(c => fmt(c.values[i])))],
    };
  }

  if (/\b(unique|distinct|different|categories|most common|frequent|values|distribution)\b/.test(q) && cols.length) {
    const col = cols[0];
    const values = col.type === 'items' ? pick(col).flatMap(listItems) : pick(col);
    const counted = tally(values);
    return { text: `${col.name} has ${counted.length} distinct values${scope}.`, table: [['Value', 'Rows'], ...counted.slice(0, 10).map(([v, n]) => [fmt(v), n])] };
  }

  const grouped = (col, label, reduce) => {
    const groups = new Map();
    for (const i of rows) {
      const key = groupCol.values[i] ?? '(missing)';
      if (!groups.has(key)) groups.set(key, []);
      if (!col) groups.get(key).push(i);
      else if (col.values[i] !== null) groups.get(key).push(col.values[i]);
    }
    const result = [...groups].filter(g => g[1].length).map(([k, v]) => [k, reduce(v)]).sort((a, b) => b[1] - a[1]);
    return { text: `${label} by ${groupCol.name}${scope}:`, table: [[groupCol.name, label], ...result.slice(0, 25).map(([k, v]) => [fmt(k), fmt(v)])] };
  };

  if (/\b(how many|count|number of)\b/.test(q)) {
    if (groupCol) return grouped(null, 'rows', v => v.length);
    return { text: `${fmt(rows.length)} rows${scope}.` };
  }

  if (agg) {
    const col = numeric[0];
    if (!col) return { text: `Name a numeric column: ${ds.cols.filter(c => c.type === 'number').map(c => c.name).join(', ') || 'this dataset has none'}.` };
    const [, label, reduce] = agg;
    if (groupCol) return grouped(col, `${label} ${col.name}`, reduce);
    const values = pick(col);
    return { text: values.length ? `The ${label} ${col.name}${scope} is ${fmt(reduce(values))} (${values.length} rows).` : `No rows match${scope}.` };
  }

  if (/\b(summary|summarize|summarise|describe|overview|insights?|tell me about)\b/.test(q) && !cols.length)
    return { text: `${ds.name}: ${fmt(ds.rows)} rows and ${ds.cols.length} columns. ${insights(ds).slice(0, 4).join(' ')}` };

  if (cols.length) {
    const col = cols[0], d = describe({ ...col, values: rows.map(i => col.values[i]) });
    const facts = col.type === 'number'
      ? [['count', d.count], ['mean', d.mean], ['median', d.median], ['min', d.min], ['max', d.max], ['std', d.std]]
      : [['count', d.count], ['distinct', d.unique], ['most common', d.top[0]?.[0] ?? '–']];
    return { generic: true, text: `${col.name}${scope}:`, table: [['Statistic', 'Value'], ...facts.map(([k, v]) => [k, fmt(v)])] };
  }

  if (filters.length) return { text: `${fmt(rows.length)} rows${scope}.` };
  return { miss: true, text: `I could not match that to this dataset. Try asking "${suggestions(ds)[0]}" or "How do I use this?"` };
}

function suggestions(ds) {
  const num = ds.cols.filter(c => c.type === 'number');
  const cat = ds.cols.find(c => c.type !== 'number');
  const last = num.at(-1);
  const dated = Trends.findDates(ds), measure = Trends.pickMeasure(ds, [], dated?.col);
  return [
    dated && measure && `Forecast ${measure.name} for the next 3 months`,
    dated && measure && `Analyse the top 5 sales`,
    ds.cols.filter(c => c.type !== 'items').length > 1 && 'Which model is best?',
    last && cat && cat.type === 'category' && `Average ${last.name} by ${cat.name}`,
    last && `Top 5 rows by ${last.name}`,
    num.length > 1 && 'What moves together?',
    cat && `Most common ${cat.name}`,
    'How many rows?',
    'Any missing values?',
  ].filter(Boolean).slice(0, 4).concat('How do I use this?');
}

if (typeof module !== 'undefined') module.exports = { answer, suggestions, norm, wordRe, escapeRe, findColumns };
