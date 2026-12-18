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
