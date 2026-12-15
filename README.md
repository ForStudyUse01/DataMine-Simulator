# DataMine Simulator

Load a CSV, read its statistics, compare machine learning models and ask questions about the data. Everything runs in the browser; no file is uploaded anywhere.

**Live site:** https://forstudyuse01.github.io/DataMine-Simulator/

## Run

Open `index.html`. There is no build step and nothing to install.

```
node --test test/core.test.js
```

## What it does

- **Summary**: row and column counts, highlights in plain words, a two-column chart and what moves together.
- **Columns**: one card per column. Clicking a card opens it with info tabs and several charts.
- **Predict**: trains every suitable model with 5-fold cross-validation, picks one and says why the others lost. The losing models are shown as a hand of cards; picking one opens its own chart (tree questions, nearest rows, vote counts and so on).
- **Models**: every model with its numbers and graphs. Dropdowns change the graph, the columns shown, the row explained and the model settings (neighbours, tree depth, number of trees, groups, rule limits).
- **Themes**: a three-way switch in the header (Oat Milk, Midnight Navy, Blush Pink). The choice is remembered.
- **Ask**: a local question parser for averages, totals, counts, top rows, grouping, filters and correlations. It is not a language model.

## Models

| Task | Compared |
| --- | --- |
| Classification | baseline, logistic regression, naive Bayes, decision tree, k-NN, random forest |
| Regression | baseline, linear regression, decision tree, k-NN, random forest |
| Clustering | k-means, agglomerative, divisive |
| Item baskets | Apriori |

**Selection rule**: among models within one standard error of the best cross-validated score (macro F1 or R²), the simplest wins. See `pickModel` in `js/ml.js`.

Supervised models train on at most 1,500 sampled rows and clustering on 400. The built-in sample datasets are generated, not real measurements.

## Files

| File | Contents |
| --- | --- |
| `js/data.js` | CSV parser, statistics, samples |
| `js/ml.js` | models, cross-validation, recommender |
| `js/chat.js` | question answering |
| `js/app.js` | interface |
| `js/diagrams.js` | how each model works, drawn; model dropdowns |
| `js/explore.js` | shared graphs, Models tab, pop-out column cards |
| `js/theme.js` | three-way colour switch |
| `js/fx.js` | cursor trail and start screen particles |
| `js/landing.js` | landing page: the pane of glass and how it breaks |

The scripts are plain files that share one global scope, so the app also opens straight from disk. Their order in `index.html` matters.

## Safety and reliability

- A Content Security Policy in `index.html` lets only the site's own scripts run and blocks their network requests and form posts. The one outside resource is the web font from Google Fonts.
- Every value read from your file is escaped before it is put on the page.
- Files over 10 MB are refused.
- If a page cannot be drawn from an unusual file, it says so and the other pages keep working.
- With "reduce motion" switched on in your system, animations are off.
- GitHub Actions checks the syntax of every script and runs the tests on each push. A push to `main` is published to GitHub Pages only after those checks pass (Pages source: GitHub Actions).
