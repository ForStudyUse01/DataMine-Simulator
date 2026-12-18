// Sales questions about a file with dates: what happens next (a forecast) and what sells best (top-5 analysis).
// Everything is computed here, in code, from the uploaded rows. A plain script in the page; require()-able in Node for the tests.
if (typeof require !== 'undefined') Object.assign(globalThis, require('./data.js'));

const Trends = (() => {
  const DAY = 864e5;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const UNITS = ['day', 'week', 'month', 'quarter', 'year'];
  const UNIT_DAYS = { day: 1, week: 7, month: 30.44, quarter: 91.31, year: 365.25 };
  const ADJECTIVE = { day: 'daily', week: 'weekly', month: 'monthly', quarter: 'quarterly', year: 'yearly' };
  const SEASON = { day: 7, week: 0, month: 12, quarter: 4, year: 0 }; // periods in one repeating pattern (0: none)
  const AHEAD = { day: 7, week: 4, month: 3, quarter: 4, year: 2 };
  const MOST = { day: 60, week: 26, month: 24, quarter: 12, year: 5 };
  const NUMBER_WORDS = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };

  const words = text => String(text).toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').split(/\s+/).filter(Boolean);
  const num = n => typeof n === 'number' && Math.abs(n) >= 100 ? fmt(Math.round(n)) : fmt(n);
  const pct = share => `${(100 * share).toFixed(share < .1 ? 1 : 0)}%`;

  // ---------- Dates ----------

  const MONTH_TEXT = /^(?:(\d{1,2})(?:st|nd|rd|th)?[ \-\/]+)?([a-z]{3,9})\.?[ \-\/,]*(?:(\d{1,2})(?:st|nd|rd|th)?[ ,\-\/]+)?(\d{4})$/i;

  // Milliseconds (UTC) of a date written as 2024-03-15, 15/03/2024, 15 Mar 2024, March 2024 or 2024-Q1; null if it is not one.
  function parseDate(text, dayFirst = false) {
    const s = String(text).trim();
    let y, mo, d = 1, m;
    if ((m = /^(\d{4})[-\/.](\d{1,2})(?:[-\/.](\d{1,2}))?(?:[T ]\d.*)?$/.exec(s))) [y, mo, d] = [+m[1], +m[2], +(m[3] ?? 1)];
    else if ((m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4}|\d{2})(?: \d.*)?$/.exec(s))) {
      y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
      [mo, d] = dayFirst ? [+m[2], +m[1]] : [+m[1], +m[2]];
    } else if ((m = /^(\d{4}) ?-? ?q([1-4])$/i.exec(s))) [y, mo] = [+m[1], 3 * (+m[2] - 1) + 1];
    else if ((m = MONTH_TEXT.exec(s))) {
      mo = MONTHS.findIndex(name => name.toLowerCase() === m[2].slice(0, 3).toLowerCase()) + 1;
      y = +m[4];
      d = +(m[1] ?? m[3] ?? 1);
    } else return null;
    if (!(y >= 1900 && y <= 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
    const time = Date.UTC(y, mo - 1, d);
    return new Date(time).getUTCDate() === d ? time : null;
  }

  // The column that holds the dates (and each row's date), or null. A year column counts too.
  const located = new WeakMap();
  function findDates(ds) {
    if (!located.has(ds)) located.set(ds, locate(ds));
    return located.get(ds);
  }

  function locate(ds) {
    const found = [];
    for (const col of ds.cols) {
      const known = present(col.values);
      if (known.length < 3) continue;
      let times;
      if (col.type === 'number') {
        if (!/^(year|yr)$/i.test(col.name) || !known.every(v => Number.isInteger(v) && v >= 1900 && v <= 2100)) continue;
        times = col.values.map(v => v === null ? null : Date.UTC(v, 0, 1));
      } else if (col.type === 'category') {
        const dayFirst = known.some(v => +(/^(\d{1,2})[-\/.]\d{1,2}[-\/.]\d{2,4}/.exec(v)?.[1] ?? 0) > 12);
        times = col.values.map(v => v === null ? null : parseDate(v, dayFirst));
        if (present(times).length < .9 * known.length) continue;
      } else continue;
      if (new Set(present(times)).size >= 3) found.push({ col, times });
    }
    return found.find(f => /date|time|day|month|week|period|year/i.test(f.col.name)) ?? found[0] ?? null;
  }

  // ---------- Periods (day, week, month, quarter, year) ----------

  function start(t, unit) {
    const d = new Date(t), y = d.getUTCFullYear(), m = d.getUTCMonth(), day = Date.UTC(y, m, d.getUTCDate());
    return unit === 'day' ? day
      : unit === 'week' ? day - ((d.getUTCDay() + 6) % 7) * DAY // weeks begin on Monday
      : unit === 'month' ? Date.UTC(y, m, 1)
      : unit === 'quarter' ? Date.UTC(y, m - m % 3, 1)
      : Date.UTC(y, 0, 1);
  }

  function step(t, unit, k = 1) {
    const d = new Date(t), y = d.getUTCFullYear(), m = d.getUTCMonth();
    return unit === 'day' ? t + k * DAY : unit === 'week' ? t + 7 * k * DAY
      : unit === 'month' ? Date.UTC(y, m + k, 1) : unit === 'quarter' ? Date.UTC(y, m + 3 * k, 1) : Date.UTC(y + k, 0, 1);
  }

  function span(a, b, unit) { // periods from one start to another, both included
    const A = new Date(a), B = new Date(b), months = (B.getUTCFullYear() - A.getUTCFullYear()) * 12 + B.getUTCMonth() - A.getUTCMonth();
    return 1 + (unit === 'day' ? Math.round((b - a) / DAY) : unit === 'week' ? Math.round((b - a) / (7 * DAY))
      : unit === 'month' ? months : unit === 'quarter' ? Math.round(months / 3) : B.getUTCFullYear() - A.getUTCFullYear());
  }

  function label(t, unit) {
    const d = new Date(t), y = d.getUTCFullYear(), m = MONTHS[d.getUTCMonth()];
    return unit === 'year' ? `${y}` : unit === 'quarter' ? `Q${d.getUTCMonth() / 3 + 1} ${y}` : unit === 'month' ? `${m} ${y}`
      : unit === 'week' ? `Week of ${d.getUTCDate()} ${m} ${y}` : `${d.getUTCDate()} ${m} ${y}`;
  }

  // Finest period that gives 6 to 130 points with few gaps (or the one asked for, if the data allows).
  function pickUnit(times, rows, asked) {
    const known = rows.map(i => times[i]).filter(t => t !== null);
    if (known.length < 6) return null;
    const lo = known.reduce((a, b) => Math.min(a, b)), hi = known.reduce((a, b) => Math.max(a, b));
    const options = UNITS.map(unit => {
      const n = span(start(lo, unit), start(hi, unit), unit);
      return { unit, n, filled: new Set(known.map(t => start(t, unit))).size / n };
    });
    return options.find(o => o.unit === asked && o.n >= 8 && o.filled >= .5)
      ?? options.find(o => o.n >= 6 && o.n <= 130 && o.filled >= .7)
      ?? [...options].reverse().find(o => o.n >= 6) ?? null;
  }

  // One number per period. Sales-like columns add up; anything else (a price, a rate) is averaged.
  const SUMMED = /sale|revenue|amount|total|unit|quantit|qty|profit|income|order|spend|cost|sold|volume|turnover|earning|count/i;

  function series(times, col, rows, unit, summed) {
    const sums = new Map(), tally = new Map(), days = new Map();
    for (const i of rows) {
      const t = times[i], v = col.values[i];
      if (t === null || v === null) continue;
      const p = start(t, unit);
      sums.set(p, (sums.get(p) ?? 0) + v);
      tally.set(p, (tally.get(p) ?? 0) + 1);
      days.set(p, (days.get(p) ?? new Set()).add(t));
    }
    if (!sums.size) return null;
    const keys = [...sums.keys()], first = keys.reduce((a, b) => Math.min(a, b)), last = keys.reduce((a, b) => Math.max(a, b));
    let y = Array.from({ length: span(first, last, unit) }, (_, k) => {
      const p = step(first, unit, k);
      return sums.has(p) ? (summed ? sums.get(p) : sums.get(p) / tally.get(p)) : null;
    });
    if (summed) y = y.map(v => v ?? 0);
    else { // an average has no value for an empty period: carry the last one forward
      let prev = y.find(v => v !== null);
      y = y.map(v => prev = v ?? prev);
    }
    // the newest period is cut short when it has far fewer different dates than the others (data that stops early in a month)
    const counts = keys.sort((a, b) => a - b).map(p => days.get(p).size), usual = middle(counts.slice(0, -1));
    return { unit, first, last, y, n: y.length, partial: counts.length > 6 && unit !== 'day' && usual >= 2 && counts.at(-1) < .7 * usual };
  }

  // ---------- Models: the last level, a straight line, or a line plus a repeating pattern ----------

  function line(y) {
    const n = y.length, mid = (n - 1) / 2, avg = mean(y);
    const slope = sum(y.map((v, t) => (t - mid) * (v - avg))) / sum(y.map((_, t) => (t - mid) ** 2));
    return { slope, at: t => avg + slope * (t - mid) };
  }

  const FIT = {
    flat: y => { const level = mean(y.slice(-3)); return { at: () => level, params: 1 }; },
    trend: y => { const { slope, at } = line(y); return { at, params: 2, slope }; },
    season: (y, m) => {
      const { slope, at } = line(y), total = Array(m).fill(0), seen = Array(m).fill(0);
      y.forEach((v, t) => { total[t % m] += v - at(t); seen[t % m]++; });
      const raw = total.map((s, j) => s / seen[j]), shift = mean(raw), pattern = raw.map(x => x - shift);
      return { at: t => at(t) + pattern[t % m], params: 1 + m, slope, pattern };
    },
  };

  // Each model forecasts the last few periods without seeing them; the most accurate one wins (a simpler one on a near tie).
  function choose(y, m) {
    const n = y.length, patterned = m > 0 && n >= 2 * m + 2;
    let test = Math.min(12, Math.max(2, n >> 2));
    if (patterned) test = Math.max(2, Math.min(test, n - 2 * m));
    const train = y.slice(0, n - test);
    const scored = ['flat', 'trend', ...(patterned ? ['season'] : [])].map(kind => {
      const fit = FIT[kind](train, m);
      return { kind, mae: mean(Array.from({ length: test }, (_, k) => Math.abs(y[train.length + k] - fit.at(train.length + k)))) };
    });
    const best = scored.reduce((a, b) => b.mae < a.mae * .9 ? b : a);
    return { ...best, test };
  }

  function project(y, kind, m, ahead) {
    const fit = FIT[kind](y, m), n = y.length, floor = Math.min(...y) >= 0 ? 0 : -Infinity;
    const resid = Math.sqrt(sum(y.map((v, t) => (v - fit.at(t)) ** 2)) / Math.max(1, n - fit.params));
    return {
      fit,
      points: Array.from({ length: ahead }, (_, h) => {
        const mid = fit.at(n + h), wide = 1.28 * resid * Math.sqrt(1 + (h + 1) / n); // about 4 times in 5
        return { mid: Math.max(floor, mid), lo: Math.max(floor, mid - wide), hi: Math.max(floor, mid + wide) };
      }),
    };
  }

  const FULL = { Jan: 'January', Feb: 'February', Mar: 'March', Apr: 'April', Jun: 'June', Jul: 'July', Aug: 'August', Sep: 'September', Oct: 'October', Nov: 'November', Dec: 'December', Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };
  const spoken = t => FULL[t] ?? t;

  function seasonName(j, first, unit) {
    const d = new Date(first);
    return unit === 'month' ? MONTHS[(d.getUTCMonth() + j) % 12] : unit === 'quarter' ? `Q${(d.getUTCMonth() / 3 + j) % 4 + 1}`
      : unit === 'day' ? WEEKDAYS[(d.getUTCDay() + j) % 7] : null;
  }

  // ---------- Choosing the columns ----------

  const PREFERRED = [/sale/i, /revenue/i, /amount|total|income|turnover|earning/i, /profit/i, /unit|quantit|qty|order|sold|volume/i];

  // The number to forecast or rank: one the question names, else the most sales-like column, else the last number column.
  function pickMeasure(ds, named, avoid) {
    const numbers = ds.cols.filter(c => c.type === 'number' && c !== avoid && !/(^|_)(id|year|yr)$/i.test(c.name) && distinct(c.values) > 1);
    return named.find(c => numbers.includes(c)) ?? PREFERRED.map(re => numbers.find(c => re.test(c.name))).find(Boolean) ?? numbers.at(-1) ?? null;
  }

  const LABELLED = /product|item|sku|customer|client|region|country|state|city|store|shop|category|segment|channel|rep|salesperson|brand|dealer|branch|area|zone/i;

  // Columns worth ranking: short lists of names, not row IDs.
  function rankable(ds, avoid) {
    return ds.cols.filter(c => {
      const unique = distinct(c.values);
      return c.type === 'category' && c !== avoid && unique >= 2 && unique <= 50 && unique <= .5 * present(c.values).length;
    }).sort((a, b) => LABELLED.test(b.name) - LABELLED.test(a.name) || distinct(a.values) - distinct(b.values));
  }

  // ---------- What was asked ----------

  const FUTURE = /\b(forecast\w*|projection\w*|projected|outlook|future|upcoming|coming|going forward|trend\w*|growth|grow\w*|next\s+(?:\d+\s+|a\s+|one\s+|two\s+|three\s+|four\s+|five\s+|six\s+|seven\s+|eight\s+|nine\s+|ten\s+|eleven\s+|twelve\s+)?(?:day|week|month|quarter|year)s?|\d+\s+(?:day|week|month|quarter|year)s?\s+(?:ahead|from now|out|forward))\b/;
  const GUESS = /\b(predict\w*|estimate\w*|expect\w*|guess|will)\b/;
  const ANALYSE = /\banaly[sz]\w*|\bbreak ?down\b|\bperform(?:ers?|ing|ance)\b|\bbest[ -]?sell\w*|\btop[ -]?sell\w*|\bwhat (?:sells|sold)\b|\bsales (?:report|summary|overview)\b/;
  const RANKED = /\b(top|bottom|best|worst|highest|lowest|biggest|largest)\s+(?:(\d+)\s+)?([a-z]+)/;
  const LOWEST = /\b(bottom|worst|lowest|smallest|least)\b/;
  const SALES_WORDS = /^(sales?|sellers?|selling|orders?|performers?|earners?|deals?|transactions?|days?|weeks?|months?|quarters?|years?)$/;
  const NOT_ROWS = /^(rows?|records?|entries|by|of|in|for|values?|results?)$/;
  const FILLER = new Set(('the a an of for in on at to by will be is are was were would can could you your i we me my our us what whats which how much many tell show give please do does did going go forward ahead from now then it its this that these those and or with without about '
    + 'total overall expected expect predict prediction predictions predicted forecast forecasts forecasted forecasting estimate estimated projection projections projected outlook future upcoming coming next last following '
    + 'day days week weeks month months quarter quarters year years one two three four five six seven eight nine ten eleven twelve '
    + 'sales sale revenue income turnover profit orders order demand units unit sold earnings earning numbers number figures trend trends trending growth grow growing '
    + 'data dataset file csv spreadsheet table everything all whole my business store shop company '
    + 'analyse analyze analysis analysing analyzing top best worst bottom biggest largest highest lowest leading seller sellers selling performer performers performing performance breakdown break overview insight insights result results look looks like happen happens happening').split(' '));

  // Words in the question that are neither about sales nor about this file ("forecast the weather"): then it is not our question.
  function strangers(ds, q) {
    const known = new Set();
    for (const col of ds.cols) {
      words(col.name).forEach(w => known.add(w));
      if (col.type === 'category' && distinct(col.values) <= 50) present(col.values).forEach(v => words(v).forEach(w => known.add(w)));
    }
    return words(q).filter(w => w.length > 1 && !/\d/.test(w) && !FILLER.has(w) && !known.has(w) && !known.has(w.replace(/s$/, '')));
  }

  function ahead(q) {
    const hit = /\b(?:next|coming|following|upcoming)\s+(\d+|a|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)?\s*(day|week|month|quarter|year)s?\b/.exec(q)
      ?? /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(day|week|month|quarter|year)s?\s+(?:ahead|from now|out|forward)\b/.exec(q);
    return {
      n: hit ? Number(hit[1]) || NUMBER_WORDS[hit[1]] || 1 : 0,
      unit: hit?.[2],
      year: Number(/\b(20\d\d)\b/.exec(q)?.[1]) || 0,
    };
  }

  // ---------- Forecast ----------

  function forecast(ds, q, { cols, rows, scope }) {
    const time = findDates(ds);
    if (!time) {
      const nums = ds.cols.filter(c => c.type === 'number'), [input] = nums;
      return { forecast: true, nodate: true, text: `${ds.name} has no date column, so I cannot say what happens in the coming weeks or months. Add a column with dates (for example 2024-03-15) and ask again.`
        + (nums.length > 1 ? ` I can still predict from other values, for example "Predict ${nums.at(-1).name} if ${input.name} is ${fmt(middle(present(input.values)))}".` : '') };
    }
    const measure = pickMeasure(ds, cols, time.col);
    if (!measure) return { forecast: true, text: `${ds.name} has no number column to forecast.` };
    const ask = ahead(q), pick = pickUnit(time.times, rows, ask.unit);
    if (!pick) return { forecast: true, text: `I need at least 6 different periods of history to see a pattern over time${scope}, and found fewer.` };
    const { unit } = pick, summed = SUMMED.test(measure.name);
    const s = series(time.times, measure, rows, unit, summed);
    const y = s.partial ? s.y.slice(0, -1) : s.y, n = y.length;
    if (n < 6) return { forecast: true, text: `I need at least 6 periods of history to see a pattern over time${scope}, and found ${n}.` };

    let wanted = ask.n ? Math.round(ask.n * UNIT_DAYS[ask.unit] / UNIT_DAYS[unit]) : AHEAD[unit];
    const lastKept = step(s.first, unit, n - 1);
    if (!ask.n && ask.year && Date.UTC(ask.year, 11, 31) > lastKept) wanted = span(lastKept, start(Date.UTC(ask.year, 11, 31), unit), unit) - 1;
    const limit = Math.min(MOST[unit], n), count = Math.max(1, Math.min(wanted, limit));
    const m = SEASON[unit], { kind, mae, test } = choose(y, m);
    const { fit, points } = project(y, kind, m, count);
    const trend = FIT.trend(y), average = mean(y), rate = trend.slope / average;

    const name = pretty(measure.name), plural = (k, word) => `${k} ${word}${k === 1 ? '' : 's'}`;
    const total = sum(points.map(p => p.mid)), horizon = (count === 1 ? `next ${unit}` : `next ${plural(count, unit)}`) + (ask.n && ask.unit !== unit ? ` (about ${plural(ask.n, ask.unit)})` : '');
    const nextLabel = label(step(s.first, unit, n), unit), error = mae / Math.max(1e-9, Math.abs(average));
    // what the same stretch just before looked like, so the number means something
    const before = count <= n ? (summed ? sum(y.slice(-count)) : mean(y.slice(-count))) : null, now = summed ? total : mean(points.map(p => p.mid));
    const change = before ? (now - before) / Math.abs(before) : null;
    const lastSpan = count === 1 ? unit : `${count} ${unit}s`, up = change > 0;
    const versus = change === null ? '' : Math.abs(change) < .02 ? `. That is about the same as the ${lastSpan} before (${num(before)})` : `. That is ${pct(Math.abs(change))} ${up ? 'more' : 'less'} than the ${lastSpan} before (${num(before)})`;
    const headline = `${name}${scope} should be about ${num(now)}${summed ? '' : ' on average'} over the ${horizon}${versus}.`;
    // why it goes up or down: the busy season, or just the long-run direction
    let reason = '';
    if (kind === 'season' && change !== null && Math.abs(change) >= .02) {
      const m = fit.pattern.length, hi = fit.pattern.indexOf(Math.max(...fit.pattern)), peak = spoken(seasonName(hi, s.first, unit));
      const inPast = Array.from({ length: count }, (_, k) => (n - count + k) % m).includes(hi), inFuture = Array.from({ length: count }, (_, k) => (n + k) % m).includes(hi);
      if (peak && !up && inPast && !inFuture) reason = `The drop is mostly because ${peak} is your busiest ${unit} and it falls in the period just before, not in the one being predicted.`;
      else if (peak && up && inFuture && !inPast) reason = `The rise is mostly because ${peak} is your busiest ${unit} and it falls in the period being predicted.`;
    }
    if (!reason) reason = Math.abs(rate) < .01 ? `Your ${name.toLowerCase()} has been steady, so I expect it to stay about the same.` : `Your ${name.toLowerCase()} has been ${rate > 0 ? 'growing' : 'shrinking'} over time, and I expect that to continue.`;
    const trust = error < .1 ? 'Good' : error < .25 ? 'Fair' : 'Low';
    const confidence = `How much to trust it: ${trust}. I tested the method on ${plural(test, unit)} that I had hidden from it, and it was usually within about ${pct(error)} of what really happened.`;
    const pattern = kind === 'season' ? seasonPeaks(fit.pattern, s.first, unit) : '';
    const notes = [
      `I used ${plural(n, unit)} of your history, from ${label(s.first, unit)} to ${label(lastKept, unit)}${summed ? `, adding up everything in each ${unit}` : `, averaging each ${unit}`}.`,
      `Over that time, ${name.toLowerCase()} ${Math.abs(rate) < .01 ? 'stayed roughly flat' : `${rate > 0 ? 'rose' : 'fell'} by about ${num(Math.abs(trend.slope))} (${pct(Math.abs(rate))}) every ${unit}`}.${pattern ? ' ' + pattern : ''}`,
      `I tried three simple ways of looking ahead: keep the recent level, keep following the straight-line trend, or follow the trend and repeat the ups and downs of past years. I kept the one that guessed the hidden ${unit}s best: ${{ flat: 'the recent level', trend: 'the straight-line trend', season: 'the trend plus repeating ups and downs' }[kind]}.`,
      error > .3 ? 'It was often off by a lot in that test, so treat these numbers as a rough guide only. Your history is short or very bumpy.' : '',
      s.partial ? `The last ${unit} (${label(s.last, unit)}) is not finished, so I left it out. Otherwise it would look like a sudden drop.` : '',
      count < wanted ? `I only look ${plural(count, unit)} ahead, because guessing further than your history can support would not be reliable.` : '',
      'The shaded area on the graph shows where the real figure should land about 4 times out of 5. A forecast only continues what happened in the past. It cannot know about changes that have not happened yet, such as a new price or a sale.',
    ].filter(Boolean);

    const recent = y.slice(-3).map((v, k) => [label(step(s.first, unit, n - 3 + k), unit), num(v), 'actual']);
    const lookBack = Math.min(n, Math.max(12, count * 2));
    return {
      forecast: true,
      text: `${headline} ${reason} ${confidence}`,
      notes,
      title: `${name}: what happened, then the forecast`,
      table: [['Period', name, 'Range or kind'], ...recent, ...points.map((p, k) => [label(step(s.first, unit, n + k), unit), num(p.mid), `${num(p.lo)} to ${num(p.hi)}`])],
      chart: { line: { name, actual: y.slice(-lookBack).map((v, k) => [label(step(s.first, unit, n - lookBack + k), unit), v]), ahead: points.map((p, k) => [label(step(s.first, unit, n + k), unit), p.mid, p.lo, p.hi]) } },
    };
  }

  function seasonPeaks(pattern, first, unit) {
    const hi = pattern.indexOf(Math.max(...pattern)), lo = pattern.indexOf(Math.min(...pattern));
    return seasonName(hi, first, unit) ? `It also repeats a yearly pattern: the highest is around ${spoken(seasonName(hi, first, unit))} and the lowest around ${spoken(seasonName(lo, first, unit))}.` : '';
  }

  // ---------- Top sellers ----------

  function breakdown(ds, q, { cols, rows, scope }, lowest, count) {
    const time = findDates(ds), measure = pickMeasure(ds, cols, time?.col);
    if (!measure) return null;
    const summed = SUMMED.test(measure.name), name = pretty(measure.name), word = lowest ? 'Bottom' : 'Top';
    const asked = cols.filter(c => c.type === 'category' && c !== time?.col && distinct(c.values) >= 2);
    const groups = (asked.length ? asked : rankable(ds, time?.col)).slice(0, asked.length ? 3 : 2);
    const known = rows.filter(i => measure.values[i] !== null), values = known.map(i => measure.values[i]);
    if (!values.length) return { analysis: true, text: `No ${name} values to look at${scope}.` };
    const total = sum(values), best = values.reduce((a, b) => Math.max(a, b)), worst = values.reduce((a, b) => Math.min(a, b));
    const share = v => summed && total > 0 ? pct(v / total) : '–';
    const order = (a, b) => lowest ? a - b : b - a;
    const text = [summed ? `${name}${scope}: ${num(total)} in total over ${num(values.length)} rows (average ${num(total / values.length)} per row, largest single row ${num(best)}).`
      : `${name}${scope}: average ${num(mean(values))} over ${num(values.length)} rows (lowest ${num(worst)}, highest ${num(best)}).`];
    const tables = [];

    for (const col of groups) {
      const by = new Map();
      for (const i of known) {
        const key = col.values[i];
        if (key === null) continue;
        const e = by.get(key) ?? { sum: 0, n: 0 };
        e.sum += measure.values[i]; e.n++;
        by.set(key, e);
      }
      const value = e => summed ? e.sum : e.sum / e.n;
      const ranked = [...by].sort((a, b) => order(value(a[1]), value(b[1]))), top = ranked.slice(0, count), rest = ranked.slice(count);
      if (!top.length) continue;
      const head = [pretty(col.name), `${summed ? 'Total' : 'Average'} ${measure.name}`, 'Share of total', 'Rows'];
      const body = top.map(([key, e]) => [key, num(value(e)), share(e.sum), e.n]);
      if (rest.length && summed) body.push([`${rest.length} other${rest.length === 1 ? '' : 's'}`, num(sum(rest.map(r => r[1].sum))), share(sum(rest.map(r => r[1].sum))), sum(rest.map(r => r[1].n))]);
      const what = pretty(col.name).toLowerCase(), lead = top[0], end = top.at(-1);
      tables.push({ title: rest.length ? `${word} ${top.length} by ${what}: ${summed ? 'total' : 'average'} ${measure.name}` : `Every ${what} ranked: ${summed ? 'total' : 'average'} ${measure.name}`, table: [head, ...body], chart: { bars: top.map(([key, e]) => [String(key), value(e)]) } });
      text.push(!summed ? `${lowest ? 'Lowest' : 'Highest'} average ${name} by ${what}: ${lead[0]} (${num(value(lead[1]))}).`
        : rest.length ? `By ${what}, the ${lowest ? 'bottom' : 'top'} ${top.length} bring in ${pct(sum(top.map(t => t[1].sum)) / total)} of it, and ${lead[0]} is ${lowest ? 'lowest' : 'highest'} at ${num(value(lead[1]))} (${share(lead[1].sum)}).`
        : `By ${what}, ${lead[0]} is ${lowest ? 'lowest' : 'highest'} at ${num(value(lead[1]))} (${share(lead[1].sum)}) and ${end[0]} is ${lowest ? 'highest' : 'lowest'} at ${num(value(end[1]))} (${share(end[1].sum)}).`);
    }

    const shown = known.sort((a, b) => order(measure.values[a], measure.values[b])).slice(0, count);
    const fields = [time?.col, ...groups, ...ds.cols.filter(c => c.type !== 'items' && distinct(c.values) > 1)].filter(Boolean);
    const columns = [...new Set([...fields.filter(c => c !== measure).slice(0, 4), measure])];
    tables.push({ title: `${word} ${shown.length} rows by ${measure.name}`, table: [columns.map(c => c.name), ...shown.map(i => columns.map(c => fmt(c.values[i])))] });
    if (summed) text.push(`The ${lowest ? 'smallest' : 'biggest'} ${shown.length} single rows add up to ${share(sum(shown.map(i => measure.values[i])))} of the total.`);

    const pick = time && pickUnit(time.times, rows, undefined), s = pick && series(time.times, measure, rows, pick.unit, summed);
    if (s && s.n >= 6) {
      const periods = s.y.map((v, k) => [label(step(s.first, pick.unit, k), pick.unit), v]).sort((a, b) => order(a[1], b[1])).slice(0, count);
      tables.push({ title: `${lowest ? 'Weakest' : 'Best'} ${periods.length} ${pick.unit}s`, table: [['Period', `${summed ? 'Total' : 'Average'} ${measure.name}`, 'Share of total'], ...periods.map(([when, v]) => [when, num(v), share(v)])], chart: { bars: periods } });
      text.push(`${lowest ? 'Weakest' : 'Best'} ${pick.unit}: ${periods[0][0]} (${num(periods[0][1])}).`);
    }
    const [first, ...more] = tables, headline = text[1] ?? text[0];
    return { analysis: true, text: headline, notes: text.filter(t => t !== headline), title: first.title, table: first.table, chart: first.chart, more };
  }

  // ---------- The way in ----------

  // A reply when the question is about the future of the numbers or about the top sellers; null when it is something else.
  function reply(ds, question, context) {
    // the intent is read from the words as typed ("sales" must stay "sales"); the columns come from the tidied question
    const q = words(question).join(' '), typed = words(context.typed ?? question).join(' '), time = findDates(ds), { cols } = context;
    const hasNumbers = /\d/.test(typed.replace(/\b20\d\d\b/g, ''));
    const wantsForecast = FUTURE.test(typed) || (GUESS.test(typed) && !!time && !hasNumbers && !/\b(if|when|given|assuming)\b/.test(typed));
    const named = RANKED.exec(typed), word = named?.[3];
    const wantsTop = ANALYSE.test(typed) || (!!named && !NOT_ROWS.test(word) && (SALES_WORDS.test(word) || (named[2] && cols.some(c => c.type === 'category' && words(c.name).some(w => word.startsWith(w.slice(0, 4)))))));
    if (!wantsForecast && !wantsTop) return null;
    if (strangers(ds, q).length) return null;
    if (wantsTop && !(wantsForecast && /\b(forecast\w*|next|future|upcoming|coming)\b/.test(typed))) {
      return breakdown(ds, q, context, LOWEST.test(q), Math.min(25, Number(named?.[2]) || 5));
    }
    return forecast(ds, q, context);
  }

  // A few facts the language model can quote: what ranks first and where the numbers are heading.
  function facts(ds) {
    const time = findDates(ds), measure = pickMeasure(ds, [], time?.col);
    if (!measure) return [];
    const rows = Array.from({ length: ds.rows }, (_, i) => i), summed = SUMMED.test(measure.name), name = pretty(measure.name), lines = [];
    const [group] = summed ? rankable(ds, time?.col) : [];
    if (group) {
      const by = new Map();
      rows.forEach(i => group.values[i] !== null && measure.values[i] !== null && by.set(group.values[i], (by.get(group.values[i]) ?? 0) + measure.values[i]));
      const total = sum([...by.values()]), top = [...by].sort((a, b) => b[1] - a[1]).slice(0, 5);
      if (total > 0) lines.push(`Top ${top.length} ${pretty(group.name).toLowerCase()} by total ${name}: ${top.map(([k, v]) => `${String(k).slice(0, 24)} ${num(v)} (${pct(v / total)})`).join(', ')}`);
    }
    const pick = time && pickUnit(time.times, rows);
    const s = pick && series(time.times, measure, rows, pick.unit, summed);
    if (s && s.n >= 6) {
      const slope = FIT.trend(s.y).slope;
      lines.push(`${name} ${ADJECTIVE[pick.unit]} ${summed ? 'totals' : 'averages'} run from ${num(s.y[0])} in ${label(s.first, pick.unit)} to ${num(s.y.at(-1))} in ${label(s.last, pick.unit)}, changing by about ${num(slope)} per ${pick.unit} on average. The tool can forecast the next periods when asked.`);
    }
    return lines;
  }

  return { parseDate, findDates, pickMeasure, pickUnit, series, choose, reply, facts, label, start };
})();

if (typeof module !== 'undefined') module.exports = { Trends };
