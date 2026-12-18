// Exact answers over every row: understanding which column a question means (synonyms, typos, plurals), ranking
// and comparing groups, and running a query plan. Code does all the counting, so the answers are exact, and a
// language model (when it is on) only has to turn a question into a small plan, never to read or add up rows.
// A plain script in the page; require()-able in Node for the tests.
if (typeof require !== 'undefined') Object.assign(globalThis, require('./data.js'), require('./trends.js'));

const Query = (() => {
  const words = text => String(text).toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').split(/\s+/).filter(Boolean);

  // "petals" and "petal", "categories" and "category", "boxes" and "box" read the same.
  const stem = w => w.length > 3 && /ies$/.test(w) ? w.slice(0, -3) + 'y'
    : w.length > 4 && /(s|x|z|ch|sh)es$/.test(w) ? w.slice(0, -2)
    : w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w;

  // Words that mean the same thing in a spreadsheet. A word may sit in two groups ("income").
  const SAME = [
    'sale revenue turnover takings proceeds income earn earns earned earning earnings', 'salary wage pay pays paid paying income earn earns earned earning earnings compensation',
    'cost expense spend spending expenditure outlay', 'price cost rate charge fee', 'unit quantity qty volume piece',
    'profit margin gain', 'customer client buyer shopper consumer user patron', 'product item sku good article merchandise',
    'region area zone territory district', 'country nation', 'city town', 'date day time period', 'employee staff worker personnel',
    'category type kind class segment', 'salesperson rep representative agent seller', 'score grade mark rating',
    'length long longest longer short shortest shorter', 'width wide widest broad narrow narrowest thick thicker thickest thin thinner thinnest', 'height tall tallest taller',
    'weight heavy heaviest mass lightest', 'age old oldest older young youngest younger', 'price expensive priciest cheap cheapest costly',
    'speed fast fastest faster slow slowest slower',
  ].map(g => g.split(' ').map(stem));
  const groupsOf = new Map();
  SAME.forEach((group, i) => group.forEach(w => groupsOf.set(w, [...(groupsOf.get(w) ?? []), i])));

  // How a word of the question ranks: the biggest, or the smallest.
  const HIGH = new Set('highest largest biggest most maximum max top best greatest longest widest tallest heaviest oldest fastest priciest costliest thickest thicker strongest leading leads tops outperform outperforms more higher larger bigger longer taller older faster'.split(' '));
  const LOW = new Set('lowest smallest least minimum min worst shortest narrowest lightest youngest slowest cheapest thinnest thinner lags lag lagging behind weakest poorest struggling slowest fewest fewer lower smaller shorter younger slower'.split(' '));
  const PLAIN = new Set(('the a an of for in on at to by is are was were be been has have had with and or what which who whose whom how much many does do did can could you your i we me my our us it its this that these those there their from into than then '
    + 'average mean total sum count number show tell give list find compare versus per each every all any some about between across among when where why also please').split(' '));

  const KEYWORDS = 'which average highest lowest largest smallest biggest compare percentage forecast predict analyse analyze minimum maximum median missing total'.split(' ');

  // Edit distance of at most `limit`, counting a swap of two neighbours as one edit.
  function near(a, b, limit) {
    if (Math.abs(a.length - b.length) > limit) return false;
    if (a === b) return true;
    let prev = null, row = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) {
        next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (prev && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], prev[j - 2] + 1);
      }
      [prev, row] = [row, next];
    }
    return row[b.length] <= limit;
  }

  // How well a word of the question matches a word of a column name: 3 same word, 2 same meaning, 1 a typo; 0 no.
  function match(q, c) {
    if (q === c) return 3;
    if (groupsOf.has(q) && groupsOf.has(c) && groupsOf.get(q).some(g => groupsOf.get(c).includes(g))) return 2;
    const limit = c.length >= 9 ? 2 : c.length >= 5 ? 1 : 0;
    return limit && q.length >= 5 && !PLAIN.has(q) && !HIGH.has(q) && !LOW.has(q) && near(q, c, limit) ? 1 : 0;
  }

  // ---------- What a file contains, looked up once ----------

  const known = new WeakMap();
  function vocabulary(ds) {
    if (!known.has(ds)) {
      const cols = ds.cols.map(col => ({ col, tokens: words(col.name).map(stem) }));
      const values = [];
      for (const col of ds.cols) {
        if (col.type !== 'category' || distinct(col.values) > 200) continue;
        for (const value of new Set(present(col.values))) values.push({ col, value, tokens: words(value).map(stem) });
      }
      known.set(ds, { cols, values });
    }
    return known.get(ds);
  }

  // ---------- Which columns and values a question means ----------

  // Returns the question with synonyms, plurals and typos replaced by the file's own names, so the usual parsing works.
  function canonical(ds, question) {
    const { cols, values } = vocabulary(ds);
    const spans = [...String(question).matchAll(/[A-Za-z0-9]+/g)], raw = spans.map(m => m[0].toLowerCase());
    const stems = raw.map(stem), out = raw.slice(), used = Array(raw.length).fill(false);
    const at = (tokens, i) => tokens.every((t, k) => stems[i + k] === t);

    for (const { col, tokens } of [...cols].sort((a, b) => b.tokens.length - a.tokens.length)) // a name written out in full needs no help
      for (let i = 0; i + tokens.length <= raw.length; i++) if (tokens.length && at(tokens, i) && !used.slice(i, i + tokens.length).some(Boolean)) used.fill(true, i, i + tokens.length);

    const replaced = [];
    for (const { col, tokens } of [...cols].sort((a, b) => b.tokens.length - a.tokens.length)) {
      if (!tokens.length) continue;
      const hits = [];
      for (const t of tokens) {
        let best = null;
        for (let i = 0; i < raw.length; i++) {
          if (used[i] || hits.some(h => h.i === i) || PLAIN.has(raw[i])) continue;
          const strength = match(stems[i], t);
          if (strength && (!best || strength > best.strength)) best = { i, strength };
        }
        if (!best) break;
        hits.push(best);
      }
      if (hits.length !== tokens.length) continue; // every word of the name must be found, or "petals" would pick a column
      const spread = Math.max(...hits.map(h => h.i)) - Math.min(...hits.map(h => h.i));
      if (spread > tokens.length + 2) continue;
      replaced.push({ col, hits });
    }
    // two columns can claim one word ("petal" in petal length and petal width): that is ambiguous, so neither is guessed
    const claims = new Map();
    for (const r of replaced) for (const h of r.hits) claims.set(h.i, (claims.get(h.i) ?? 0) + 1);
    for (const { col, hits } of replaced) {
      if (hits.some(h => claims.get(h.i) > 1) || hits.some(h => used[h.i])) continue;
      const ranking = h => HIGH.has(raw[h.i]) || LOW.has(raw[h.i]); // "longest" says how to rank: keep it, and name the column next to it
      const anchor = hits.filter(h => !ranking(h)).map(h => h.i).sort((a, b) => a - b)[0] ?? Math.min(...hits.map(h => h.i));
      const name = col.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      hits.forEach(h => { out[h.i] = h.i === anchor ? (ranking(h) ? `${raw[h.i]} ${name}` : name) : ranking(h) ? raw[h.i] : ''; used[h.i] = true; });
    }

    for (let i = 0; i < raw.length; i++) { // a value typed loosely: "setosas", "virginca"
      if (used[i] || raw[i].length < 4 || PLAIN.has(raw[i]) || HIGH.has(raw[i]) || LOW.has(raw[i])) continue;
      const hit = values.find(v => v.tokens.length === 1 && v.tokens[0].length >= 4 && (stems[i] === v.tokens[0] || (raw[i].length >= 6 && near(stems[i], v.tokens[0], 1))));
      if (hit) { out[i] = words(hit.value).join(' '); used[i] = true; }
    }
    for (let i = 0; i < raw.length; i++) { // a question word typed badly: "whcih", "avrage"
      if (used[i] || out[i] !== raw[i] || raw[i].length < 5) continue;
      const fix = KEYWORDS.find(k => k !== raw[i] && near(raw[i], k, 1));
      if (fix && !cols.some(c => c.tokens.includes(stems[i])) && !values.some(v => v.tokens.includes(stems[i]))) out[i] = fix;
    }
    // only the words that changed are replaced; punctuation, numbers and the rest of the text stay as typed
    let text = '', done = 0;
    spans.forEach((m, i) => {
      if (out[i] === raw[i]) return;
      const before = question.slice(done, m.index);
      text += (out[i] === '' ? before.replace(/\s+$/, '') : before) + out[i];
      done = m.index + m[0].length;
    });
    return text + question.slice(done);
  }

  // Columns and values the question names, in the order it names them.
  function mentions(ds, question) {
    const q = canonical(ds, question), padded = ` ${words(q).join(' ')} `;
    const { cols, values } = vocabulary(ds);
    const found = [], taken = [];
    for (const { col } of [...cols].sort((a, b) => b.col.name.length - a.col.name.length)) {
      const name = words(col.name).join(' '), at = padded.search(new RegExp(` ${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:s|es)? `));
      if (name && at >= 0 && !taken.some(([a, b]) => at >= a && at < b)) { found.push({ col, at }); taken.push([at, at + name.length]); }
    }
    const picked = [];
    for (const { col, value } of values) {
      const text = words(value).join(' ');
      if (text.length < 2) continue;
      const at = padded.search(new RegExp(` ${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:s|es)? `));
      if (at >= 0 && !taken.some(([a, b]) => at >= a && at < b)) picked.push({ col, value, at });
    }
    return {
      q: words(q).join(' '),
      cols: found.sort((a, b) => a.at - b.at).map(f => f.col),
      values: picked.sort((a, b) => a.at - b.at),
    };
  }

  // ---------- Running a plan over every row ----------

  const AGG_WORDS = { mean: 'average', sum: 'total', min: 'lowest', max: 'highest', median: 'middle', count: 'number of rows', distinct: 'number of different values', std: 'spread', share: 'share' };
  const keepers = { '=': (v, w) => String(v).toLowerCase() === String(w).toLowerCase(), '!=': (v, w) => String(v).toLowerCase() !== String(w).toLowerCase(), '>': (v, w) => v > w, '>=': (v, w) => v >= w, '<': (v, w) => v < w, '<=': (v, w) => v <= w };

  const rowsWhere = (ds, filters = []) => {
    const out = [];
    for (let i = 0; i < ds.rows; i++) if (filters.every(f => f.col.values[i] !== null && keepers[f.op](f.col.values[i], f.value))) out.push(i);
    return out;
  };
  const scope = (filters = []) => filters.length ? ` where ${filters.map(f => `${f.col.name} ${f.op === '=' ? 'is' : f.op === '!=' ? 'is not' : f.op} ${f.value}`).join(' and ')}` : '';
  const SUMMABLE = /sale|revenue|amount|total|unit|quantit|qty|profit|income|order|spend|cost|sold|volume|turnover|earning|count/i;
  const summable = col => SUMMABLE.test(col.name);
  const clean = n => typeof n === 'number' && Math.abs(n) >= 100 ? fmt(Math.round(n)) : fmt(n);

  function reduce(agg, values) {
    if (agg === 'count') return values.length;
    if (!values.length) return null;
    if (agg === 'sum') return sum(values);
    if (agg === 'mean') return mean(values);
    if (agg === 'min') return values.reduce((a, b) => Math.min(a, b));
    if (agg === 'max') return values.reduce((a, b) => Math.max(a, b));
    if (agg === 'median') return quantile(sorted(values), .5);
    if (agg === 'std') return values.length > 1 ? std(values) : 0;
    return null;
  }

  // plan: { agg, measure, by, filters, order, limit }. Columns are column objects. Returns the page's usual reply, with a chart.
  function run(ds, plan) {
    const { agg = 'mean', measure = null, by = null, filters = [], order = 'desc', limit = 12 } = plan;
    const rows = rowsWhere(ds, filters), where = scope(filters), name = measure ? pretty(measure.name).toLowerCase() : 'rows';
    if (!rows.length) return { query: true, text: `No rows match${where}.` };

    if (!by) {
      if (agg === 'count') return { query: true, text: `${fmt(rows.length)} of ${fmt(ds.rows)} rows${where}.` };
      if (agg === 'share') {
        const total = measure ? sum(present(measure.values)) : ds.rows, part = measure ? sum(present(rows.map(i => measure.values[i]))) : rows.length;
        const share = total ? part / total : 0;
        return { query: true, text: measure ? `${(100 * share).toFixed(1)}% of all ${name} comes from rows${where}: ${clean(part)} of ${clean(total)}.` : `${(100 * share).toFixed(1)}% of rows${where}: ${fmt(rows.length)} of ${fmt(ds.rows)}.`,
          chart: { bars: [[`Rows${where}`, 100 * share], ['All other rows', 100 - 100 * share]], unit: '%' } };
      }
      const col = measure ?? ds.cols.find(c => c.type === 'number');
      const list = present(rows.map(i => col.values[i]));
      if (agg === 'distinct') return { query: true, text: `${fmt(new Set(list).size)} different ${pretty(col.name).toLowerCase()} values${where}.` };
      const value = reduce(agg, list);
      return { query: true, text: value === null ? `No ${name} values${where}.` : `The ${AGG_WORDS[agg]} ${name}${where} is ${clean(value)} (from ${fmt(list.length)} rows).` };
    }

    const groups = new Map();
    for (const i of rows) {
      const key = by.values[i], v = measure ? measure.values[i] : 1;
      if (key === null || v === null) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(v);
    }
    const useAgg = !measure ? 'count' : agg === 'count' || agg === 'distinct' ? 'count' : agg;
    let ranked = [...groups].map(([key, list]) => [key, reduce(useAgg, list), list.length, measure ? reduce('max', list) : null]).filter(r => r[1] !== null);
    ranked.sort((a, b) => order === 'asc' ? a[1] - b[1] : b[1] - a[1]);
    if (!ranked.length) return { query: true, text: `Nothing to compare${where}.` };
    const shown = ranked.slice(0, limit), label = measure ? `${AGG_WORDS[useAgg]} ${name}` : 'number of rows', unit = pretty(by.name).toLowerCase();
    const lead = ranked[0], end = ranked.at(-1), first = order === 'asc' ? 'lowest' : 'highest', second = order === 'asc' ? 'highest' : 'lowest';
    const text = ranked.length === 1 ? `Only one ${unit} value${where}: ${lead[0]} (${clean(lead[1])}).`
      : `${lead[0]} has the ${first} ${label}${where}: ${clean(lead[1])}. ${end[0]} has the ${second}: ${clean(end[1])}.`;
    const notes = [`I looked at all ${fmt(rows.length)} rows${where}. For each ${unit} I took the ${measure ? AGG_WORDS[useAgg] + ' of ' + name : 'number of rows'}, then sorted them.`];
    if (measure && useAgg === 'mean') notes.push(`"${first[0].toUpperCase() + first.slice(1)}" here means the biggest average. The single biggest value is in the last column, in case that is what you meant.`);
    return {
      query: true, text, notes,
      title: `${unit[0].toUpperCase() + unit.slice(1)} ranked by ${label}`,
      table: [[pretty(by.name), label[0].toUpperCase() + label.slice(1), ...(measure ? ['Rows', `Single ${first === 'highest' ? 'highest' : 'lowest'} value`] : [])],
        ...shown.map(([key, value, n, top]) => [key, clean(value), ...(measure ? [n, clean(order === 'asc' ? reduce('min', groups.get(key)) : top)] : [])])],
      chart: { bars: shown.map(([key, value]) => [String(key), value]) },
    };
  }

  // Whatever shape parse() or fromJSON() gave, run it.
  const execute = (ds, plan) => plan.compare ? runCompare(ds, plan) : plan.top ? runTop(ds, plan) : plan.period ? runPeriod(ds, plan) : run(ds, plan);

  // ---------- Questions that need no model: which group is highest, shares, comparisons ----------

  const direction = q => { const ws = words(q); return ws.some(w => LOW.has(w)) && !ws.some(w => HIGH.has(w)) ? 'asc' : 'desc'; };

  function pickGroup(ds, found, q) {
    const categories = found.cols.filter(c => c.type === 'category' || c.type === 'items');
    const after = /\b(?:which|what|who|whose)\s+(\w+)/.exec(q)?.[1];
    const named = categories.find(c => after && words(c.name).map(stem).includes(stem(after))) ?? categories[0];
    if (named) return named;
    // "which flower has...": a noun the file does not have, and the file has exactly one column of names: that is the one
    const only = ds.cols.filter(c => c.type === 'category' && distinct(c.values) >= 2 && distinct(c.values) <= 50 && c !== Trends.findDates(ds)?.col);
    return only.length === 1 && after && !PLAIN.has(after) && found.cols.some(c => c.type === 'number') ? only[0] : null;
  }

  function parse(ds, question) {
    const found = mentions(ds, question), q = found.q, ws = words(q);
    const numbers = found.cols.filter(c => c.type === 'number');
    const ranks = ws.some(w => HIGH.has(w) || LOW.has(w));
    const wants = /\b(which|who|whose|what)\b/.test(q);
    const by = pickGroup(ds, found, q);
    const time = Trends.findDates(ds);
    const measure = numbers.find(c => c !== time?.col) ?? null;
    const filters = found.values.filter(v => v.col !== by).map(v => ({ col: v.col, op: '=', value: v.value }));

    if (/\b(percent|percentage|share|proportion|fraction)\b/.test(q) && found.values.length)
      return { agg: 'share', measure, filters: found.values.map(v => ({ col: v.col, op: '=', value: v.value })) };

    if (/\b(compare|versus|vs|against|differ\w*|difference)\b/.test(q)) {
      const sameColumn = found.values.length >= 2 && found.values.every(v => v.col === found.values[0].col);
      if (sameColumn) return { compare: true, by: found.values[0].col, values: found.values.map(v => v.value), measures: numbers.slice(0, 4) };
    }

    const money = /\b(sell|sells|sold|selling|earn|earns|earned|made|make|makes|revenue|sales|spend|spent|profit|income|bring|brings)\b/.test(q);
    // a sales word with no column named means the file's sales-like column; if the file has none, nothing is guessed
    const guess = money || /\b(best|worst|busiest|quietest)\b/.test(q) ? Trends.pickMeasure(ds, [], time?.col) : null;
    const target = measure ?? (guess && /sale|revenue|amount|income|salary|wage|price|cost|profit|total|spend|pay|earn|turnover|value/i.test(guess.name) ? guess : null);
    const unit = /\b(month|quarter|year|week|day)s?\b/.exec(q)?.[1];
    const bestOf = /\b(best|worst|top|busiest|quietest|strongest|weakest)\b/.test(q) && guess && /sale|revenue|amount|income|salary|price|cost|profit|total|spend|earn|turnover|value/i.test(guess.name) ? guess : null;
    const periodMeasure = target ?? bestOf;
    if (wants && ranks && unit && time && periodMeasure && !(by && !found.values.some(v => v.col === by))) return { period: true, unit, measure: periodMeasure, order: direction(q), filters: found.values.map(v => ({ col: v.col, op: '=', value: v.value })) };

    const label = !by && target && /\bwho\b|\bwhich\s+(one|person|row|record|customer|employee|student|player|member)\b/.test(q) ? nameColumn(ds, time?.col) : null;
    if (wants && ranks && label) return { top: true, label, measure: target, order: direction(q) };

    // "how much did Laptops bring in for the North region altogether": one number for the rows the question names
    const howMuch = /\bhow (much|many)\b/.test(q) || /\b(total|altogether|overall|in all|combined|sum)\b/.test(q);
    const everyFilter = found.values.map(v => ({ col: v.col, op: '=', value: v.value }));
    const counted = /\bhow many\b/.test(q) && /\b(sell|sells|sold|selling|bought|ordered)\b/.test(q) ? ds.cols.find(c => c.type === 'number' && /unit|quantit|qty|volume|pieces|items/i.test(c.name)) : null;
    const sumOf = counted ?? target;
    if (howMuch && !ranks && sumOf && found.values.length && !(by && !found.values.some(v => v.col === by)) && !/\b(by|per|each|every|forecast|predict|next)\b/.test(q))
      return { agg: /\b(average|mean|typical)\b/.test(q) ? 'mean' : summable(sumOf) ? 'sum' : 'mean', measure: sumOf, filters: everyFilter };

    if (wants && ranks && by && !/\b(by|per|each|every)\b/.test(q)) {
      // no number named: sales words mean the sales column, and "most/least/common" ("which city has the most customers") means counting rows; anything else is not understood
      if (!target) return /\b(most|least|fewest|common|popular|frequent|many|few|often)\b/.test(q) ? { agg: 'count', measure: null, by, filters, order: direction(q), limit: 12 } : null;
      const average = /\b(average|mean|typical|per row)\b/.test(q), total = /\b(total|sum|altogether|sell|sells|sold|earn|earned|made|make|makes)\b/.test(q);
      const agg = !average && (total || summable(target)) && summable(target) ? 'sum' : 'mean';
      return { agg, measure: target, by, filters, order: direction(q), limit: 12 };
    }
    return null;
  }

  // The column that names each row (a person, a customer, an item): text with nearly one value per row, or a column called name.
  function nameColumn(ds, time) {
    const texts = ds.cols.filter(c => c !== time && (c.type === 'category' || c.type === 'text' || c.type === 'items'));
    return texts.find(c => /name|title|customer|employee|student|player|member|person/i.test(c.name))
      ?? texts.find(c => distinct(c.values) >= .8 * ds.rows) ?? null;
  }

  // "Who earns the most?": the single row at the top (or bottom), with the five nearest for context.
  function runTop(ds, plan) {
    const { label, measure, order } = plan, name = pretty(measure.name).toLowerCase();
    const rows = Array.from({ length: ds.rows }, (_, i) => i).filter(i => measure.values[i] !== null && label.values[i] !== null);
    rows.sort((a, b) => order === 'asc' ? measure.values[a] - measure.values[b] : measure.values[b] - measure.values[a]);
    const shown = rows.slice(0, 5), best = shown[0], word = order === 'asc' ? 'lowest' : 'highest';
    const tied = rows.filter(i => measure.values[i] === measure.values[best]);
    const columns = [label, measure, ...ds.cols.filter(c => c !== label && c !== measure)].slice(0, 5);
    return { query: true,
      text: tied.length > 1 ? `${tied.length} rows tie for the ${word} ${name}, ${clean(measure.values[best])}: ${tied.slice(0, 4).map(i => label.values[i]).join(', ')}${tied.length > 4 ? ' and more' : ''}.`
        : `${label.values[best]} has the ${word} ${name}: ${clean(measure.values[best])}.`,
      title: `${pretty(label.name)}: ${shown.length} ${word} by ${name}`,
      table: [columns.map(c => c.name), ...shown.map(i => columns.map(c => fmt(c.values[i])))],
      chart: { bars: shown.map(i => [String(label.values[i]), measure.values[i]]) },
      notes: [`I checked all ${fmt(rows.length)} rows and sorted them by ${name}.`] };
  }

  // "Which month had the highest revenue?": every row is placed in its month (or quarter, year, week, day) and added up.
  function runPeriod(ds, plan) {
    const { unit, measure, order, filters = [] } = plan, time = Trends.findDates(ds), name = pretty(measure.name).toLowerCase(), where = scope(filters);
    const adds = summable(measure), groups = new Map(), keep = new Set(rowsWhere(ds, filters));
    for (let i = 0; i < ds.rows; i++) {
      if (!keep.has(i)) continue;
      const t = time.times[i], v = measure.values[i];
      if (t === null || v === null) continue;
      const key = Trends.start(t, unit), g = groups.get(key) ?? { sum: 0, n: 0 };
      g.sum += v; g.n++; groups.set(key, g);
    }
    const ranked = [...groups].map(([key, g]) => [key, adds ? g.sum : g.sum / g.n, g.n]).sort((a, b) => order === 'asc' ? a[1] - b[1] : b[1] - a[1]);
    if (!ranked.length) return { query: true, text: `I found no dated rows with ${name}.` };
    const word = order === 'asc' ? 'lowest' : 'highest', how = adds ? 'total' : 'average', [lead, end] = [ranked[0], ranked.at(-1)];
    const shown = ranked.slice(0, 8);
    return { query: true,
      text: ranked.length === 1 ? `Only one ${unit}${where}: ${Trends.label(lead[0], unit)} (${clean(lead[1])}).` : `${Trends.label(lead[0], unit)} had the ${word} ${how} ${name}${where}: ${clean(lead[1])}. ${Trends.label(end[0], unit)} had the ${order === 'asc' ? 'highest' : 'lowest'}: ${clean(end[1])}.`,
      title: `${unit[0].toUpperCase() + unit.slice(1)}s ranked by ${how} ${name}`,
      table: [[unit[0].toUpperCase() + unit.slice(1), `${how[0].toUpperCase() + how.slice(1)} ${name}`, 'Rows'], ...shown.map(([key, v, n]) => [Trends.label(key, unit), clean(v), n])],
      chart: { bars: shown.map(([key, v]) => [Trends.label(key, unit), v]) },
      notes: [`I put all ${fmt(ds.rows)} rows into their ${unit}s using the ${pretty(time.col.name).toLowerCase()} column, ${adds ? 'added up' : 'averaged'} ${name} in each, then sorted them.`] };
  }

  function runCompare(ds, plan) {
    const { by, values, measures } = plan, time = Trends.findDates(ds)?.col;
    const shown = measures.length ? measures : ds.cols.filter(c => c.type === 'number' && c !== time).slice(0, 4);
    const rowsOf = value => rowsWhere(ds, [{ col: by, op: '=', value }]);
    const averages = values.map(v => { const rows = rowsOf(v); return { v, n: rows.length, m: shown.map(c => mean(present(rows.map(i => c.values[i])))) }; });
    const table = [[pretty(by.name), 'Rows', ...shown.map(c => `Average ${pretty(c.name).toLowerCase()}`)], ...averages.map(a => [a.v, a.n, ...a.m.map(clean)])];
    const [x, y] = averages;
    let text, chart;
    if (shown.length === 1) {
      const hi = x.m[0] >= y.m[0] ? x : y, lo = hi === x ? y : x, name = pretty(shown[0].name).toLowerCase();
      text = `${hi.v} has the higher average ${name}: ${clean(hi.m[0])} against ${clean(lo.m[0])} for ${lo.v}.`;
      chart = { bars: averages.map(a => [a.v, a.m[0]]) };
    } else {
      const gaps = shown.map((c, k) => ({ c, k, gap: Math.abs(x.m[k] - y.m[k]) / (Math.max(Math.abs(x.m[k]), Math.abs(y.m[k])) || 1) })).sort((a, b) => b.gap - a.gap);
      const xHigher = x.m.filter((m, k) => m > y.m[k]).length, top = gaps[0];
      text = `${x.v} is higher on ${xHigher} of ${shown.length} number columns and ${y.v} on ${shown.length - xHigher}. The biggest difference is in ${pretty(top.c.name).toLowerCase()}: ${clean(x.m[top.k])} for ${x.v} against ${clean(y.m[top.k])} for ${y.v}.`;
      chart = { bars: averages.map(a => [a.v, a.m[top.k]]), caption: `Average ${pretty(top.c.name).toLowerCase()}, where the two differ most` };
    }
    return { query: true, title: `${values.join(' and ')} side by side`, table, text, chart,
      notes: [`I split all ${fmt(ds.rows)} rows by ${pretty(by.name).toLowerCase()} and took the average of each number column for the values you named.`] };
  }

  // ---------- Turning a language model's plan into a safe one ----------

  const TASKS = new Set(['stat', 'rank', 'describe', 'none']);
  const AGGS = new Set(['mean', 'sum', 'min', 'max', 'median', 'count', 'distinct', 'std', 'share']);

  // Property order matters: a small model fills them in order, so the facts come first and its verdict ("task") last.
  const PLAN_SCHEMA = {
    type: 'object',
    properties: {
      measure: { type: 'string' },
      agg: { type: 'string', enum: ['mean', 'sum', 'min', 'max', 'median', 'count', 'distinct', 'std', 'share'] },
      by: { type: 'string' },
      filters: { type: 'array', items: { type: 'object', properties: { column: { type: 'string' }, op: { type: 'string', enum: ['=', '!=', '>', '>=', '<', '<='] }, value: { type: 'string' } }, required: ['column', 'op', 'value'] } },
      order: { type: 'string', enum: ['desc', 'asc'] },
      limit: { type: 'integer' },
      task: { type: 'string', enum: ['stat', 'rank', 'describe', 'none'] },
    },
    required: ['task'],
  };


  function columnNamed(ds, text) {
    if (!text) return null;
    const exact = ds.cols.find(c => c.name.toLowerCase() === String(text).toLowerCase() || words(c.name).join(' ') === words(text).join(' '));
    return exact ?? mentions(ds, text).cols[0] ?? null;
  }

  function valueNamed(col, text) {
    const t = String(text).trim();
    if (col.type === 'number') { const n = Number(t.replace(/,/g, '')); return Number.isFinite(n) ? n : null; }
    const all = [...new Set(present(col.values))], low = t.toLowerCase();
    return all.find(v => String(v).toLowerCase() === low) ?? all.find(v => stem(words(v).join(' ')) === stem(words(t).join(' '))) ?? all.find(v => words(t).join(' ').length >= 5 && near(words(v).join(' '), words(t).join(' '), 1)) ?? null;
  }

  // The model's JSON, checked against the file. Anything that does not fit (a column that is not there) returns null.
  function fromJSON(ds, raw) {
    let plan = raw;
    if (typeof raw === 'string') { try { plan = JSON.parse(raw); } catch { return null; } }
    if (!plan || typeof plan !== 'object' || !TASKS.has(plan.task)) return null;
    const loose = plan.task === 'none' || plan.task === 'describe'; // the fields of such a plan are only a hint
    const bad = () => loose ? { task: plan.task } : null;
    const agg = plan.agg ?? 'mean';
    if (!AGGS.has(agg)) return bad();
    const measure = plan.measure ? columnNamed(ds, plan.measure) : null, by = plan.by ? columnNamed(ds, plan.by) : null;
    if (plan.measure && !measure) return bad();
    if (plan.by && !by) return bad();
    if (measure && measure.type !== 'number' && !['count', 'distinct', 'share'].includes(agg)) return bad();
    if (!['count', 'share'].includes(agg) && !measure) return bad();
    const filters = [];
    for (const f of plan.filters ?? []) {
      const col = columnNamed(ds, f.column), value = col && valueNamed(col, f.value);
      if (!col || value === null || !keepers[f.op]) return bad();
      filters.push({ col, op: col.type === 'number' ? f.op : (f.op === '!=' ? '!=' : '='), value });
    }
    if (plan.task === 'rank' && !by) return bad();
    if (loose && !measure && !filters.length && !by) return { task: plan.task };
    return { task: plan.task, agg, measure, by, filters, order: plan.order === 'asc' ? 'asc' : 'desc', limit: Math.min(25, Math.max(1, Number(plan.limit) || 12)) };
  }

  // A small model guesses. A plan is only run when the question itself backs every part of it: each column and value
  // in the plan has to be named in the question (by meaning too), so "which region lags on sales" cannot become
  // "units in East". Returns the plan to run, or null.
  function accept(ds, question, plan) {
    if (!plan || !(plan.measure || plan.by || plan.filters?.length || plan.agg === 'count')) return null;
    // "for tablets" already picks the group, so a model that also groups by product adds nothing: drop the redundant group
    if (plan.by && (plan.filters ?? []).some(f => f.col === plan.by && f.op === '=') && plan.task !== 'rank') plan = { ...plan, by: null };
    const m = mentions(ds, question), said = new Set(m.cols), time = Trends.findDates(ds)?.col;
    const lone = ds.cols.filter(c => c.type === 'category' && distinct(c.values) >= 2 && distinct(c.values) <= 50 && c !== time);
    const money = /\b(sell|sells|sold|selling|earn|earns|earned|made|revenue|sales|spend|spent|profit|income|bring|brings|best|worst)\b/.test(words(question).join(' '));
    const guess = money ? Trends.pickMeasure(ds, [], time) : null;
    if (plan.measure && !said.has(plan.measure) && plan.measure !== guess) return null;
    if (plan.by && !said.has(plan.by) && !(lone.length === 1 && lone[0] === plan.by && /\b(which|what|who)\b/.test(question.toLowerCase()))) return null;
    for (const f of plan.filters ?? []) {
      const named = f.col.type === 'number' ? said.has(f.col) && String(question).includes(String(f.value)) : m.values.some(v => v.col === f.col && String(v.value) === String(f.value));
      if (!named) return null;
    }
    return plan;
  }

  // Every column, once, so a model knows what exists: name, type and a taste of the values. Wide files get shorter lines.
  function catalog(ds, budget = 6000) {
    const lines = [], per = ds.cols.length > 60 ? 40 : 110;
    for (const col of ds.cols) {
      const list = present(col.values), gaps = ds.rows - list.length;
      let detail;
      if (col.type === 'number') {
        let lo = Infinity, hi = -Infinity;
        for (const v of list) { if (v < lo) lo = v; if (v > hi) hi = v; }
        detail = list.length ? `number, ${fmt(lo)} to ${fmt(hi)}` : 'number, empty';
      } else {
        const top = tally(col.type === 'items' ? list.flatMap(listItems) : list);
        detail = `${col.type === 'items' ? 'list' : 'text'}, ${top.length} different: ${top.slice(0, 5).map(([v]) => String(v).slice(0, 18)).join(', ')}`;
      }
      lines.push(`- ${col.name} (${detail}${gaps ? `, ${gaps} missing` : ''})`.slice(0, per + col.name.length));
    }
    let used = 0;
    const full = lines.filter(l => (used += l.length + 1) <= budget), rest = lines.slice(full.length).map(l => l.slice(2, l.indexOf(' (')));
    if (!rest.length) return full.join('\n');
    // a very wide file: the rest are listed by name only, as many as fit, so the model still knows they exist
    let room = Math.min(2500, Math.max(600, budget / 2)), names = [];
    for (const n of rest) { if ((room -= n.length + 2) < 0) break; names.push(n); }
    return [...full, `- more columns (names only): ${names.join(', ')}${names.length < rest.length ? ` and ${rest.length - names.length} more` : ''}`].join('\n');
  }

  return { words, stem, near, canonical, mentions, parse, run, runCompare, runTop, runPeriod, execute, summable, fromJSON, accept, catalog, columnNamed, valueNamed, PLAN_SCHEMA, rowsWhere, direction, HIGH, LOW };
})();

if (typeof module !== 'undefined') module.exports = { Query };
