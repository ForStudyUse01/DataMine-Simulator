const test = require('node:test');
const assert = require('node:assert');
const { parseCSV, makeDataset, describe, sample, correlation, correlationPairs } = require('../js/data.js');
const { recommendSupervised, recommendClusters, apriori, pickModel } = require('../js/ml.js');
const { answer } = require('../js/chat.js');
const assistant = require('../js/ai.js');

const ds = makeDataset('t', ['city', 'unit price', 'qty'], [['Pune', '10', '1'], ['Delhi', '20', '2'], ['Pune', '30', ''], ['Delhi', '40', '4']]);

test('CSV: quoted delimiters, escaped quotes, newlines inside cells, CRLF', () => {
  const { header, body } = parseCSV('a,b\r\n"x, y","say ""hi"""\r\n"line\nbreak",2\r\n');
  assert.deepStrictEqual(header, ['a', 'b']);
  assert.deepStrictEqual(body, [['x, y', 'say "hi"'], ['line\nbreak', '2']]);
});

test('statistics skip missing values', () => {
  const d = describe(ds.cols[2]);
  assert.deepStrictEqual([d.count, d.missing, d.median], [3, 1, 2]);
});

test('chat: grouping, filters and counts', () => {
  assert.deepStrictEqual(answer(ds, 'average unit price by city').table, [['city', 'average unit price'], ['Delhi', '30'], ['Pune', '20']]);
  assert.match(answer(ds, 'total unit price in Pune').text, /is 40 /);
  assert.match(answer(ds, 'how many rows where unit price > 15').text, /^3 rows/);
  assert.match(answer(ds, 'what moves together?').text, /correlations/i);
});

test('chat: asking which columns are related gives correlations, not the column list', () => {
  assert.match(answer(sample('flowers'), 'Which two columns are most related?').text, /correlations/i);
});

test('chat: "top n rows by column" sorts by that column', () => {
  assert.deepStrictEqual(answer(ds, 'top 2 rows by unit price').table.slice(1).map(r => r[1]), ['40', '30']);
});

test('chat: model questions are passed to the page, which has the trained models', () => {
  assert.strictEqual(answer(sample('sales'), 'Which model is best?').models.target, undefined);
  assert.strictEqual(answer(sample('sales'), 'best model for region?').models.target, 'region');
  const cars = makeDataset('cars', ['model', 'price'], [['a', '1'], ['b', '2']]);
  assert.strictEqual(answer(cars, 'average price by model').models, undefined); // "model" is a column here
  assert.strictEqual(answer(sample('sales'), 'what is model ?').models.explain, true);
  assert.strictEqual(answer(sample('sales'), 'what is the best model?').models.explain, false);
});

test('chat: asking how to use the website gets a guide', () => {
  assert.strictEqual(answer(sample('baskets'), 'How to use this website ?').table[1][0], 'Home');
  const visits = makeDataset('web', ['page', 'visits'], [['a', '1'], ['b', '2']]);
  assert.strictEqual(answer(visits, 'total visits for this page').table, undefined); // a data question, not a how-to
});

test('chat: list cells are trimmed and blank entries ignored', () => {
  const shop = makeDataset('shop', ['tags'], [['Milk; Bread'], ['Bread ;Milk;'], ['Bread']]);
  assert.deepStrictEqual(answer(shop, 'most common tags').table.slice(1), [['Bread', 3], ['Milk', 2]]);
});

test('selection rule prefers the simpler of two statistically tied models', () => {
  const m = (name, score, simplicity) => ({ name, score, std: .05, folds: 5, simplicity });
  assert.strictEqual(pickModel([m('forest', .91, 5), m('tree', .90, 3), m('guess', .3, 0)]).winner.name, 'tree');
});

test('classification and regression find the signal', async () => {
  const flowers = await recommendSupervised(sample('flowers'), 'species');
  assert.ok(flowers.winner.score > .9);
  assert.ok(flowers.results.every(r => r.why));
  assert.ok(flowers.results.every(r => r.pairs.length === flowers.rows && r.foldScores.length === 5)); // what the graphs draw
  const sales = await recommendSupervised(sample('sales'), 'revenue');
  assert.strictEqual(sales.winner.name, 'Linear regression'); // the sample is linear by construction
  assert.ok(sales.winner.score > .9);
});

test('clustering recovers separated groups; apriori finds the planted rule', async () => {
  const groups = await recommendClusters(sample('flowers'));
  assert.ok(groups.winner.k <= 3 && groups.winner.score > .4);
  assert.ok(groups.results.every(r => r.runs.length === 5)); // one run per group count, for the curve
  const rules = apriori(sample('baskets').cols[0].values.map(v => v.split(';')));
  assert.ok(rules.some(r => r.from.join() === 'Coffee' && r.to === 'Sugar'));
});

test('assistant: the file summary has group averages and stays small enough for the model', () => {
  const pack = assistant.dataPack(sample('flowers'));
  assert.match(pack, /Average Petal length by Species: setosa 1\.49, versicolor 4\.4, virginica 5\.53 \(highest virginica, lowest setosa\)/);
  assert.ok(pack.length < 2500);
  const wide = makeDataset('wide', Array.from({ length: 80 }, (_, i) => `c${i}`), [Array.from({ length: 80 }, (_, i) => String(i))]);
  assert.ok(assistant.dataPack(wide).length < 5000, '80 columns are cut short');
});

test('assistant: a follow-up swaps the new value into the last question', () => {
  const flowers = sample('flowers');
  assert.strictEqual(assistant.followUp(flowers, 'And for virginica?', 'What is the average sepal width for setosa?'), 'what is the average sepal width for virginica');
  assert.strictEqual(assistant.followUp(flowers, 'Top 3 rows by petal width', 'average sepal width for setosa'), 'Top 3 rows by petal width');
});

test('assistant: predictions use the values in the question and name what was assumed', async () => {
  const flowers = sample('flowers'), question = 'Predict species if petal length is 5 and petal width is 1.8';
  assert.ok(assistant.wantsPrediction(question) && !assistant.wantsPrediction('average petal width'));
  assert.strictEqual(assistant.pickTarget(flowers, question, 'petal width'), 'species');
  const report = await recommendSupervised(flowers, 'species');
  const { text: facts, must } = assistant.predictFacts(report, question);
  assert.strictEqual(must, 'virginica');
  assert.match(facts, /My guess: species is virginica/);
  const { notes, chart } = assistant.predictFacts(report, question);
  assert.match(notes.join(' '), /I used what you told me: petal length 5, petal width 1\.8/);
  assert.match(notes.join(' '), /typical value: sepal length .*sepal width /);
  assert.match(facts, /right answer about \d+ times out of 100/);
  assert.ok(chart.scatter.points.length >= 100 && chart.scatter.labels[chart.scatter.pick] === 'virginica' && chart.scatter.you[0] === 5, 'every row is a dot, with the new case marked among its own kind');
  const oneColumn = assistant.predictFacts(await recommendSupervised(makeDataset('t', ['size', 'kind'], Array.from({ length: 60 }, (_, i) => [String(i % 10), i % 10 < 5 ? 'small' : 'big'])), 'kind'), 'predict kind if size is 8');
  assert.ok(oneColumn.chart.bars.length === 2 && oneColumn.chart.mark === 'big', 'with one number column, bars show how common each answer is');
  const numeric = assistant.predictFacts(await recommendSupervised(flowers, 'petal_width'), 'predict petal width if petal length is 5');
  assert.ok(numeric.chart.guess.low < numeric.chart.guess.value && numeric.chart.guess.value < numeric.chart.guess.high, 'a number guess comes with a likely range on a graph');
  assert.match(numeric.text, /usually off by about/);
});

test('assistant: old exchanges are dropped first and the opening stays', () => {
  const ds = sample('flowers'), opening = [...assistant.opening(ds), { role: 'assistant', content: 'Ready.' }];
  const turn = n => [{ role: 'user', content: `question ${n} ${'x'.repeat(2500)}` }, { role: 'assistant', content: `answer ${n}` }];
  const long = [...opening, ...turn(1), ...turn(2), ...turn(3), ...turn(4)];
  const kept = assistant.fit(long, assistant.asUser('next', ''));
  assert.deepStrictEqual(kept.slice(0, 3), opening);
  assert.match(kept.at(-1).content, /QUESTION\nnext/);
  assert.ok(!kept.some(m => m.content.startsWith('question 1')) && kept.some(m => m.content.startsWith('question 4')));
});

test('assistant: a generic column summary is not offered to the model as a fact', () => {
  const flowers = sample('flowers');
  assert.ok(!assistant.usable(answer(flowers, 'Tell me something about petal length please')));
  assert.ok(assistant.usable(answer(flowers, 'average sepal width by species')));
});

test('assistant: numbers the code did not supply, and predictions that miss the guess, are rejected', () => {
  const sources = 'Prediction: Revenue = 65.85. Average sepal width for setosa 3.33. 150 rows';
  assert.ok(assistant.grounded('The average is 3.33 over 150 rows.', sources));
  assert.ok(assistant.grounded('About 3.3 on average.', sources), 'rounding is allowed');
  assert.ok(!assistant.grounded('The average is 4.51.', sources));
  assert.ok(assistant.grounded('It predicts revenue of about 66.', sources, '65.85'));
  assert.ok(!assistant.grounded('The predicted revenue is 147.38.', sources, '65.85'));
  assert.ok(!assistant.grounded('The predicted Species is versicolor.', sources, 'setosa'));
  assert.ok(assistant.grounded('The predicted Species is setosa.', sources, 'setosa'));
  assert.ok(assistant.grounded('It is 1,234 units', 'total 1234'));
});

test('assistant: questions that are not about the file are declined before the model sees them', () => {
  const flowers = sample('flowers'), sales = sample('sales');
  for (const q of ['Who is the president of France?', 'What is the capital of India', 'Write me a poem about the sea', 'What is the weather today?', 'Tell me about France'])
    assert.ok(!assistant.aboutData(flowers, q), q);
  for (const q of ['Which species has the longest petals?', 'average sepal width by species', 'And for virginica?', 'Describe this file', 'How do I use this?', 'what about petal'])
    assert.ok(assistant.aboutData(flowers, q, true), q);
  assert.ok(!assistant.aboutData(flowers, 'and the president?'), 'a follow-up word alone is not enough without a previous answer');
  assert.ok(assistant.aboutData(sales, 'how is revenue doing'), 'one word of a column name is enough');
  assert.match(assistant.outOfScope(flowers), /Sorry, I am not able to answer this/);
});

const { Trends } = require('../js/trends.js');

test('trends: dates are read in the common written forms', () => {
  const day = Date.UTC(2024, 2, 15);
  for (const text of ['2024-03-15', '2024/03/15', '3/15/2024', '15 Mar 2024', 'March 15, 2024', '15-Mar-2024', '2024-03-15 10:30']) assert.strictEqual(Trends.parseDate(text), day, text);
  assert.strictEqual(Trends.parseDate('15/03/2024', true), day);
  assert.strictEqual(Trends.parseDate('Mar 2024'), Date.UTC(2024, 2, 1));
  assert.strictEqual(Trends.parseDate('2024-Q2'), Date.UTC(2024, 3, 1));
  for (const text of ['2024-02-30', 'hello', '12345', 'North']) assert.strictEqual(Trends.parseDate(text), null, text);
});

test('trends: the date column is found, and a file without one is told so', () => {
  assert.strictEqual(Trends.findDates(sample('store')).col.name, 'date');
  assert.strictEqual(Trends.findDates(sample('sales')), null);
  assert.strictEqual(Trends.findDates(sample('flowers')), null);
  const yearly = makeDataset('y', ['year', 'sales'], [[2019, 10], [2020, 12], [2021, 14], [2022, 16], [2023, 18]].map(r => r.map(String)));
  assert.strictEqual(Trends.findDates(yearly).col.name, 'year');
  assert.match(answer(sample('sales'), 'forecast revenue for the next 3 months').text, /no date column/);
});

test('trends: a steady rise is continued and the answer says how far ahead and how sure', () => {
  const rows = Array.from({ length: 24 }, (_, i) => [`${2023 + (i >> 1) / 6 | 0}-${String(i % 12 + 1).padStart(2, '0')}-01`, String(100 + 10 * i)]);
  const line = makeDataset('line', ['date', 'sales'], rows);
  const reply = answer(line, 'Forecast sales for the next 3 months');
  assert.ok(reply.forecast);
  const ahead = reply.table.filter(r => /to/.test(r[2]));
  assert.strictEqual(ahead.length, 3);
  assert.deepStrictEqual(ahead.map(r => r[1]), ['340', '350', '360']); // 100 + 10 * 24, 25, 26
  assert.match(reply.text, /next 3 months/);
  assert.match(reply.notes.join(' '), /about 4 times out of 5/);
  assert.ok(reply.chart.line.ahead.length === 3 && reply.chart.line.actual.length >= 12, 'a chart of the past and the forecast comes with it');
});

test('trends: the store sample forecasts its December peak and its growth', () => {
  const store = sample('store'), reply = answer(store, 'predict revenue for the next 12 months');
  assert.ok(reply.forecast);
  const ahead = reply.table.filter(r => /to/.test(r[2])), value = r => Number(r[1].replace(/,/g, ''));
  assert.strictEqual(ahead.length, 12);
  assert.match(ahead[0][0], /Jan 2025/);
  assert.match(reply.notes.join(" "), /highest is around December/);
  const year = (from, to) => store.cols.find(c => c.name === 'revenue').values.slice(from, to).reduce((s, v) => s + v, 0);
  const lastYear = year(36 * 5 - 60, 36 * 5), forecastYear = ahead.reduce((s, r) => s + value(r), 0);
  assert.ok(forecastYear > .95 * lastYear && forecastYear < 1.3 * lastYear, `${forecastYear} vs ${lastYear}`);
});

test('trends: "next year", a calendar year and a filter each set the horizon and the rows', () => {
  const store = sample('store');
  assert.strictEqual(answer(store, 'forecast revenue next year').table.filter(r => /to/.test(r[2])).length, 12);
  assert.strictEqual(answer(store, 'what will revenue be in 2025').table.filter(r => /to/.test(r[2])).length, 12);
  assert.match(answer(store, 'forecast revenue for laptop next 3 months').text, /where product is Laptop/);
  assert.match(answer(store, 'forecast units next quarter').text, /next quarter/);
});

test('trends: an unfinished last month is left out, not read as a collapse', () => {
  const rows = [];
  for (let m = 0; m < 12; m++) for (let d = 1; d <= (m === 11 ? 4 : 28); d++) rows.push([`${2023}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`, String(10 + d % 3)]);
  const reply = answer(makeDataset('daily', ['date', 'sales'], rows.map(r => r.map(String))), 'forecast sales next 2 months');
  assert.match(reply.notes.join(' '), /is not finished/);
  assert.ok(reply.table.filter(r => /to/.test(r[2])).every(r => Number(r[1].replace(/,/g, '')) > 200), 'about 280 a month, not the 40 of the short month');
});

test('trends: top sellers come with shares that add up, for rows, groups and months', () => {
  const store = sample('store'), reply = answer(store, 'Analyse the top 5 sales');
  assert.ok(reply.analysis);
  const all = [reply, ...reply.more].map(r => r.title ?? '');
  assert.ok(all.some(t => /product/.test(t)) && all.some(t => /rows by revenue/.test(t)) && all.some(t => /months/.test(t)), all.join(' | '));
  const products = [reply, ...reply.more].find(r => /product/.test(r.title)).table;
  assert.strictEqual(products[1][0], 'Phone');
  const shares = products.slice(1).map(r => parseFloat(r[2]));
  assert.ok(Math.abs(shares.reduce((a, b) => a + b, 0) - 100) < 2.5, shares.join());
  assert.deepStrictEqual(answer(store, 'top 5 products').table[0].slice(0, 2), ['Product', 'Total revenue']);
  assert.match(answer(store, 'bottom 3 regions').title, /Bottom 3/);
  assert.ok(answer(sample('sales'), 'top 5 sales').analysis, 'works without dates too');
  assert.strictEqual(answer(store, 'top 2 rows by revenue').analysis, undefined, 'the old row ranking still works');
});

test('trends: questions about something else are not turned into a forecast', () => {
  const store = sample('store');
  for (const q of ['forecast the weather next week', 'what will the stock price be next month', 'analyse my cat']) assert.ok(answer(store, q).miss, q);
});

const { Query } = require('../js/query.js');
const staff = () => makeDataset('Staff', ['name', 'city', 'department', 'age', 'salary', 'years_at_company'],
  [['Ann', 'Pune', 'Sales', 31, 52000, 4], ['Raj', 'Pune', 'Sales', 45, 61000, 12], ['Mia', 'Delhi', 'Tech', 29, 83000, 3], ['Sam', 'Delhi', 'Tech', 38, 95000, 9],
    ['Eve', 'Delhi', 'Sales', 41, 58000, 10], ['Tom', 'Mumbai', 'Tech', 27, 78000, 2], ['Zoe', 'Mumbai', 'Support', 35, 39000, 6], ['Lee', 'Pune', 'Support', 52, 42000, 20],
    ['Kim', 'Mumbai', 'Tech', 33, 88000, 5], ['Ben', 'Delhi', 'Support', 24, 36000, 1]].map(r => r.map(String)));

test('query: words are matched by meaning, plurals and typos, and the rest of the question is left alone', () => {
  const flowers = sample('flowers'), people = staff();
  assert.strictEqual(Query.canonical(flowers, 'Which species has the longest petals?'), 'Which species has the longest petal length?');
  assert.strictEqual(Query.canonical(flowers, 'average petal lenght for setosas, please'), 'average petal length for setosa, please');
  assert.strictEqual(Query.canonical(people, 'average pay where age > 30'), 'average salary where age > 30');
  assert.strictEqual(Query.canonical(people, 'how many workers per town'), 'how many workers per city');
  assert.strictEqual(Query.canonical(flowers, 'average petal width'), 'average petal width', 'names written in full are untouched');
  assert.strictEqual(Query.canonical(flowers, 'average petal'), 'average petal', 'a word two columns share is not guessed');
  assert.strictEqual(Query.canonical(flowers, 'which species has the least'), 'which species has the least', 'ordinary words are not turned into values');
});

test('query: "which group has the highest..." is answered exactly from every row, in any wording', () => {
  const flowers = sample('flowers'), people = staff();
  assert.match(answer(flowers, 'Which species has the longest petals?').text, /^virginica has the highest average petal length: 5\.5/);
  assert.match(answer(flowers, 'which species has the widest sepals').text, /^setosa has the highest average sepal width/); // the question a small model got wrong
  assert.match(answer(flowers, 'Whcih specis has the shortest petals').text, /^setosa has the lowest average petal length/);
  assert.match(answer(flowers, 'which flower has the biggest petal width').text, /^virginica/);
  assert.match(answer(people, 'which department pays the most').text, /^Tech/);
  assert.match(answer(people, 'which town has the most workers').text, /Delhi has the highest number of rows: 4/);
  assert.match(answer(people, 'Which city has the lowest salary').text, /^Pune has the lowest average salary/);
  assert.match(answer(sample('store'), 'which item sells the least').text, /^Headset has the lowest total revenue/);
  const reply = answer(flowers, 'which species has the longest petals');
  assert.strictEqual(reply.chart.bars.length, 3);
  assert.ok(reply.notes.length && reply.table[0].includes('Rows'));
});

test('query: shares and side-by-side comparisons', () => {
  const flowers = sample('flowers'), people = staff();
  assert.match(answer(flowers, 'what percentage of rows are setosa').text, /^33\.3% of rows where species is setosa: 50 of 150/);
  assert.match(answer(people, 'what share of salary comes from Tech').text, /^\d+\.\d% of all salary/);
  const versus = answer(flowers, 'compare setosa and virginica');
  assert.strictEqual(versus.table.length, 3);
  assert.match(versus.text, /biggest difference is in petal width/);
  assert.match(answer(people, 'compare Pune and Delhi salary').text, /^Delhi has the higher average salary/);
});

test('query: a model plan is checked against the file before it is run', () => {
  const flowers = sample('flowers');
  assert.strictEqual(Query.fromJSON(flowers, { task: 'stat', agg: 'mean', measure: 'height' }), null, 'a column that is not there');
  assert.strictEqual(Query.fromJSON(flowers, '{"task": "rank"'), null, 'broken JSON');
  assert.strictEqual(Query.fromJSON(flowers, { task: 'stat', agg: 'mean', measure: 'species' }), null, 'an average of text');
  assert.deepStrictEqual(Query.fromJSON(flowers, { task: 'none' }), { task: 'none' });
  const plan = Query.fromJSON(flowers, { task: 'stat', agg: 'mean', measure: 'Petal Length', filters: [{ column: 'Species', op: '=', value: 'Virginica' }] });
  assert.strictEqual(plan.filters[0].value, 'virginica');
  assert.match(Query.run(flowers, plan).text, /average petal length where species is virginica is 5\.5/);
  const ranked = Query.run(flowers, Query.fromJSON(flowers, { task: 'rank', agg: 'max', measure: 'sepal width', by: 'species', order: 'asc' }));
  assert.match(ranked.text, /^versicolor has the lowest highest sepal width|^virginica has the lowest/);
  assert.match(Query.run(flowers, Query.fromJSON(flowers, { task: 'stat', agg: 'count', filters: [{ column: 'petal length', op: '>', value: '5' }] })).text, /of 150 rows where petal_length > 5/);
});

test('assistant: the model is shown every column and worked examples from this very file', () => {
  const wide = makeDataset('wide', Array.from({ length: 120 }, (_, i) => `metric_${i}`), Array.from({ length: 30 }, (_, r) => Array.from({ length: 120 }, (_, c) => String((r * 7 + c) % 13))));
  const text = assistant.planMessages(wide, 'anything')[0].content;
  for (let i = 0; i < 120; i += 7) assert.ok(text.includes(`metric_${i}`), `metric_${i} is listed`);
  assert.ok(assistant.dataPack(wide).includes('Every row and every column was read'));
  const flowers = assistant.planMessages(sample('flowers'), 'Which species is tallest?');
  assert.match(flowers[0].content, /Question: Which species has the highest sepal_length\?\nJSON: \{"measure":"sepal_length","agg":"mean","by":"species","order":"desc","task":"rank"/);
  assert.match(flowers[1].content, /Which species is tallest\?/);
});

test('data: correlation is one fast pass that skips missing values and rejects constants', () => {
  const col = values => ({ values });
  assert.strictEqual(correlation(col([1, 2, 3, 4, 5]), col([2, 4, 6, 8, 10])).toFixed(6), '1.000000');
  assert.strictEqual(correlation(col([1, 2, 3, 4, 5]), col([10, 8, 6, 4, 2])).toFixed(6), '-1.000000');
  assert.strictEqual(correlation(col([1, null, 3, 4, 5, 6]), col([2, 5, 6, 8, null, 12])).toFixed(6), '1.000000');
  assert.strictEqual(correlation(col([4, 4, 4, 4]), col([1, 2, 3, 4])), null);
  assert.strictEqual(correlation(col([1e9 + 1, 1e9 + 2, 1e9 + 3, 1e9 + 4]), col([1, 2, 3, 4])).toFixed(6), '1.000000');
  const big = 300, rows = 400, started = Date.now();
  const wide = makeDataset('wide', Array.from({ length: big }, (_, i) => `c${i}`), Array.from({ length: rows }, (_, r) => Array.from({ length: big }, (_, c) => String(Math.sin(r * (c + 1)) * 100))));
  assert.ok(correlationPairs(wide).length > 10000 && Date.now() - started < 8000, 'a 300 column file does not freeze');
});

test('query: "who" and "which month" questions, and nothing is guessed when the file has no such column', () => {
  const people = staff(), store = sample('store');
  assert.match(answer(people, 'who earns the most').text, /^Sam has the highest salary: 95,000/);
  assert.match(answer(people, 'who is the youngest').text, /^Ben has the lowest age: 24/);
  assert.match(answer(store, 'which month has the highest revenue').text, /^Dec 2024 had the highest total revenue/);
  assert.ok(answer(store, 'which month has the highest revenue').chart.bars.length >= 3);
  assert.ok(!usableReply(answer(store, 'which items are cheapest')), 'no price column, so no confident answer');
  assert.ok(assistant.aboutData(people, 'what is the average pay'), 'pay means salary');
  assert.ok(assistant.aboutData(people, 'which town has the youngest workers'));
  assert.ok(!assistant.aboutData(people, 'who won the world cup'));
  assert.ok(!assistant.aboutData(sample('flowers'), 'what is the capital of France'));
});
const usableReply = reply => assistant.usable(reply);

test('query: a small model\'s plan is run only when the question backs it, even if it labels the task wrongly', () => {
  const store = sample('store');
  const guess = raw => Query.accept(store, raw.q, Query.fromJSON(store, raw.plan));
  // a real 0.5B model said "none" but filled in sensible fields: the fields are kept as a hint and checked against the question
  const hint = Query.fromJSON(store, { measure: 'units', agg: 'sum', by: 'product', order: 'asc', task: 'none' });
  assert.ok(hint.measure.name === 'units' && hint.task === 'none');
  assert.ok(guess({ q: 'how many units by product', plan: { measure: 'units', agg: 'sum', by: 'product', task: 'none' } }), 'units and product are both named');
  assert.strictEqual(guess({ q: 'which region lags behind on sales', plan: { measure: 'units', agg: 'mean', filters: [{ column: 'region', op: '=', value: 'East' }], task: 'none' } }), null, 'units and East are not in the question');
  assert.strictEqual(guess({ q: 'is the weather nice today', plan: { measure: 'units', agg: 'sum', task: 'none' } }), null, 'nothing in the question backs it');
  assert.ok(guess({ q: 'average units for the south region', plan: { measure: 'units', agg: 'mean', filters: [{ column: 'region', op: '=', value: 'South' }], task: 'stat' } }));
  assert.match(answer(store, 'what was the best month for phones').text, /had the highest total revenue where product is Phone/);
  assert.match(answer(store, 'how much did Laptops bring in for the North region altogether').text, /^The total revenue where product is Laptop and region is North is 392,060/);
  assert.match(answer(store, 'how many laptops sold altogether').text, /^The total units where product is Laptop/);
  assert.ok(Query.PLAN_SCHEMA.required[0] === 'task' && Object.keys(Query.PLAN_SCHEMA.properties).at(-1) === 'task', 'the verdict comes last');
});

test('chat: a comparison is never silently ignored, and plain words are used for statistics', () => {
  const flowers = sample('flowers');
  assert.match(answer(flowers, 'how many flowers have petals longer than 5').text, /^48 rows where petal_length > 5/);
  assert.match(answer(flowers, 'how many flowers have petals shorter than 2').text, /^43 rows/);
  assert.ok(answer(flowers, 'how many rows are bigger than 7 sepals wide').miss || /rows/.test(answer(flowers, 'how many rows are bigger than 7 sepals wide').text));
  assert.match(answer(flowers, 'how spread out are the petal lengths for versicolor').text, /varies by about 0\.37/);
  assert.match(answer(flowers, 'what is the middle petal length').text, /Half of the rows are below it/);
  assert.match(answer(sample('store'), 'columns that go together').text, /links between columns/);
  assert.ok(!/links between columns/.test(answer(sample('store'), 'how much did laptops bring in altogether').text), '"altogether" is not "together"');
});
