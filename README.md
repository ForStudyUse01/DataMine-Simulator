<div align="center">

# DataMine Simulator

**Drop in a spreadsheet. Get charts, predictions and straight answers in seconds.**

Everything runs in your browser. Your file never leaves your computer.

[![Test and deploy](https://github.com/ForStudyUse01/DataMine-Simulator/actions/workflows/test.yml/badge.svg)](https://github.com/ForStudyUse01/DataMine-Simulator/actions/workflows/test.yml)
![No build step](https://img.shields.io/badge/build-none-2f4d3d)
![No dependencies](https://img.shields.io/badge/dependencies-0-e5533d)
![Privacy](https://img.shields.io/badge/your%20data-stays%20on%20your%20computer-2f4d3d)

### [Open the live site](https://forstudyuse01.github.io/DataMine-Simulator/)

<img src="docs/screenshots/landing.png" alt="The landing page: a pane of frosted glass with the headline See what your data is hiding and a Break the glass button" width="100%">

</div>

---

## Contents

- [What it is](#what-it-is)
- [A tour](#a-tour)
- [How the best model is chosen](#how-the-best-model-is-chosen)
- [Models](#models)
- [Run it yourself](#run-it-yourself)
- [Using your own data](#using-your-own-data)
- [How it is built](#how-it-is-built)
- [Safety and privacy](#safety-and-privacy)
- [Tests and deployment](#tests-and-deployment)
- [Limits worth knowing](#limits-worth-knowing)

## What it is

DataMine Simulator is a small data-mining workbench for people who are not data scientists. Load a CSV file and it will:

- describe the data in plain words and draw the charts that matter,
- try several machine learning models on it, keep the best one and **explain why the others lost**,
- let you try the model by typing in new values,
- answer questions about the data typed in everyday words.

There is no server, no account, no build step and no library. It is plain HTML, CSS and JavaScript, so it also opens straight from a folder on your computer.

## A tour

### 1. Break the glass

The site opens on a pane of frosted glass. Click **Break the glass** (or just scroll) and cracks spread from the point you clicked, the pane splits into shards that fall away, and the app is revealed underneath. It is drawn with WebGL, and the break is skipped if your system asks for reduced motion.

<img src="docs/screenshots/glass-breaking.png" alt="Cracks spreading across the glass over the start page, a moment after the click" width="100%">

### 2. Start

Upload a CSV file, drag one in, or try one of three built-in examples: **Flowers** (guess the species), **Ad sales** (forecast revenue) and **Shopping** (what sells together).

<img src="docs/screenshots/start.png" alt="The start page with an upload box and three example datasets" width="100%">

### 3. Summary

Row and column counts, highlights in plain words (what moves together, what looks unusual), a chart that compares any two columns, and a view of the first 20 rows.

<img src="docs/screenshots/summary.png" alt="The Summary page showing counts, highlights, a scatter plot coloured by species and a bar list of correlations" width="100%">

### 4. Columns

One card per column, each with a small chart. Open a card for details: what the typical value is, the spread, the range and a row-by-row view.

<img src="docs/screenshots/columns.png" alt="A grid of column cards, one per column of the dataset" width="100%">

<img src="docs/screenshots/column-card.png" alt="An open column card with a histogram, the middle value in a red badge and tabs for spread, range and row by row" width="100%">

### 5. Predict

Choose what you want to predict. Every suitable model is trained and tested, and the page tells you:

- which model won and how often it is right,
- a chart of how it works on your data,
- what it guessed for each real answer,
- a **Try it** form where you change values and press Predict,
- **Why not the other models?** as a fan of cards. Each card gives its score and the reason it lost. Pick one to see its own chart.

<img src="docs/screenshots/predict.png" alt="The Predict page: a 99 percent score ring, a curve chart, a table of guesses, a try-it form and a fan of cards for the models that lost" width="100%">

### 6. Models

Every model in one place, with its numbers and graphs on your data. Dropdowns change the graph, the columns used, the row explained and the model settings (neighbours, tree depth, number of trees, number of groups, rule limits). The best model carries a **BEST** tag.

<img src="docs/screenshots/models.png" alt="The Models page showing a decision tree drawn as yes and no questions, with its score and speed" width="100%">

### 7. Ask

Type a question or tap a suggestion. Answers come with tables where that helps. This is a local question parser, not a language model, so it understands a fixed set of question types: averages, totals, counts, top rows, grouping by a column, filters, correlations, which model is best and how to use the site.

<img src="docs/screenshots/ask.png" alt="The Ask page answering which model is best, with a table comparing every model" width="100%">

### Three colour themes

A three-way switch in the header changes the whole palette, and the choice is remembered.

| Oat Milk, Forest Green, Tomato Red | Midnight Navy, Powder Blue, Sunflower Yellow | Blush Pink, Charcoal Ink, Fresh Mint |
| --- | --- | --- |
| <img src="docs/screenshots/summary.png" alt="Forest theme" width="100%"> | <img src="docs/screenshots/theme-navy.png" alt="Navy theme" width="100%"> | <img src="docs/screenshots/theme-blush.png" alt="Blush theme" width="100%"> |

### On a phone

The layout follows the screen width.

<img src="docs/screenshots/mobile.png" alt="The Summary page on a phone-sized screen" width="280">

## How the best model is chosen

Every model is scored with **5-fold cross-validation**: the rows are split into five parts, each part is held back in turn and used to test a model trained on the other four. The score is macro F1 for categories and R² for numbers.

The highest score does not automatically win. **Among all models within one standard error of the best score, the simplest one wins.** A model that is only a hair better is probably fitting noise, and a simple model is easier to explain.

That is why logistic regression and linear regression win on the built-in examples. It is the rule working as intended, not a fixed answer:

- **Ad sales** revenue is generated by a straight-line formula, so linear regression scores 0.954 and the nearest rival 0.820.
- **Flowers**: Naive Bayes scores 0.993 and logistic regression 0.987. That gap is inside one standard error, so the simpler model is kept.
- On curved patterns other models win. In tests on made-up data, a decision tree wins a checkerboard pattern and nearest neighbours win a ring and a wave (0.947, where linear regression scores 0.076).

The code is `pickModel` in [`js/ml.js`](js/ml.js). Random sampling and cross-validation folds are seeded, so the same file always gives the same result.

## Models

| Task | Compared |
| --- | --- |
| Classification | plain guess, logistic regression, naive Bayes, decision tree, nearest neighbours, random forest |
| Regression | plain guess, linear regression, decision tree, nearest neighbours, random forest |
| Grouping (clustering) | k-means, agglomerative, divisive |
| Buying patterns | Apriori |

All of them are written from scratch in [`js/ml.js`](js/ml.js), with no library.

## Run it yourself

There is nothing to install.

**Option 1:** open `index.html` in a browser.

**Option 2:** serve the folder, for example:

```
python -m http.server 5179
```

then open <http://127.0.0.1:5179/>.

Run the tests (Node 18 or newer):

```
node --test test/core.test.js
```

## Using your own data

- Accepted files: `.csv`, `.tsv` and `.txt`, up to 10 MB.
- The first row must be column names.
- Commas, semicolons and tabs are detected as the separator.
- A column is read as numbers, categories, or a list of items, depending on what it holds.
- For the **Shopping** (item baskets) view, a column holding lists of items separated by semicolons, such as `milk; bread; eggs`, is read as one basket per row.
- Models train on at most 1,500 randomly chosen rows and clustering on 400, to stay fast.

## How it is built

| File | What it holds |
| --- | --- |
| [`index.html`](index.html) | page shell, security policy, script order |
| [`style.css`](style.css) | all styling and the three themes |
| [`js/theme.js`](js/theme.js) | three-way colour switch, reduced-motion flag |
| [`js/data.js`](js/data.js) | CSV parser, column statistics, sample datasets |
| [`js/ml.js`](js/ml.js) | the models, cross-validation and the recommender |
| [`js/chat.js`](js/chat.js) | the question parser behind **Ask** |
| [`js/fx.js`](js/fx.js) | cursor trail and start-page particles |
| [`js/diagrams.js`](js/diagrams.js) | how each model works, drawn as charts |
| [`js/explore.js`](js/explore.js) | shared graphs, the Models tab, pop-out column cards |
| [`js/app.js`](js/app.js) | navigation and the main pages |
| [`js/landing.js`](js/landing.js) | the glass pane and how it breaks (WebGL shaders) |
| [`test/core.test.js`](test/core.test.js) | tests for parsing, models, selection and chat |

The scripts are classic files that share one global scope, so the app works from disk with no module loader. **Their order in `index.html` matters.** After changing a script or the stylesheet, raise the `?v=` number in `index.html` so browsers fetch the new file.

## Safety and privacy

- **Your data stays local.** Files are read in the browser and never uploaded.
- A Content Security Policy in `index.html` lets only the site's own scripts run and blocks their network requests and form posts. The one outside resource is the web font from Google Fonts.
- Every value read from your file is escaped before it is put on the page.
- If a page cannot be drawn from an unusual file, it shows a message and the other pages keep working.
- With "reduce motion" switched on in your system, animations are turned off.

## Tests and deployment

On every push, GitHub Actions checks the syntax of every script and runs the 10 tests. A push to `main` is published to GitHub Pages **only after those checks pass**; if they fail, the live site stays as it was.

## Limits worth knowing

- **Ask is not an AI.** It matches a fixed set of question shapes and says so when it does not understand.
- **The sample datasets are generated**, not real measurements.
- Models run in your browser on a sample of the rows, so the scores are good for comparing models on your file, not for research claims.
- The page loads one font from Google Fonts; offline it falls back to the system font.
