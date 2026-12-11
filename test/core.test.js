const test = require('node:test');
const assert = require('node:assert');
const { parseCSV, makeDataset, describe, sample } = require('../js/data.js');
const { recommendSupervised, recommendClusters, apriori, pickModel } = require('../js/ml.js');
const { answer } = require('../js/chat.js');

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
