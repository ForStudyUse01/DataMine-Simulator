const test = require('node:test');
const assert = require('node:assert');
const { parseCSV, makeDataset, describe, sample } = require('../js/data.js');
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
  assert.match(facts, /Species = virginica/);
  assert.match(facts, /Petal length = 5, Petal width = 1\.8/);
  assert.match(facts, /typical value was used for: Sepal length = .*Sepal width = /);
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
  assert.ok(!assistant.usable(answer(flowers, 'Which species has the longest petals?')));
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
  assert.match(assistant.outOfScope(flowers), /not something I can find in/);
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
  assert.match(reply.text, /about 4 times in 5/);
});

test('trends: the store sample forecasts its December peak and its growth', () => {
  const store = sample('store'), reply = answer(store, 'predict revenue for the next 12 months');
  assert.ok(reply.forecast);
  const ahead = reply.table.filter(r => /to/.test(r[2])), value = r => Number(r[1].replace(/,/g, ''));
  assert.strictEqual(ahead.length, 12);
  assert.match(ahead[0][0], /Jan 2025/);
  assert.match(reply.text, /highest around Dec/);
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
  assert.match(reply.text, /looks unfinished/);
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
