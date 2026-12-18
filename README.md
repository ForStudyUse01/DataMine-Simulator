<div align="center">

# DataMine Simulator

**Drop in a spreadsheet. Get charts, predictions and straight answers in seconds.**

Everything runs in your browser, including the optional AI assistant. Your file never leaves your computer.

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
- [The AI assistant](#the-ai-assistant)
- [Forecasts and top sellers](#forecasts-and-top-sellers)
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
- **forecast the coming weeks or months** when your file has dates, and **rank the top sellers** with their share of the total,
- answer questions about the data typed in everyday words, and with the optional **AI assistant** (a small language model that runs on your own graphics card) answer in full sentences and predict from your rows.

There is no server, no account, no build step and no library. It is plain HTML, CSS and JavaScript, so it also opens straight from a folder on your computer.

## A tour

### 1. Break the glass

The site opens on a pane of frosted glass. Click **Break the glass** (or just scroll) and cracks spread from the point you clicked, the pane splits into shards that fall away, and the app is revealed underneath. It is drawn with WebGL, and the break is skipped if your system asks for reduced motion.

<img src="docs/screenshots/glass-breaking.png" alt="Cracks spreading across the glass over the start page, a moment after the click" width="100%">

### 2. Start

Upload a CSV file, drag one in, or try one of four built-in examples: **Flowers** (guess the species), **Ad sales** (predict revenue from spend), **Shopping** (what sells together) and **Store sales** (forecast the coming months and rank the top sellers).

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

Type a question or tap a suggestion. Answers lead with one plain sentence, followed by a **chart** (bars for rankings and shares, a line with a shaded range for forecasts), a table, and a collapsed **"How was this worked out?"** list. Out of the box this is a local question engine that works on every row, so it understands a wide set of question types:

- averages, totals, counts, top rows, grouping by a column, filters and correlations;
- **"which" and "who" questions in any wording**: "Which species has the longest petals?", "who earns the most", "which month has the highest revenue", "what share of sales comes from North", "compare setosa and virginica". Words are matched by meaning, plurals and typos ("income" finds a salary column, "specis" finds species), and the answer is worked out over all rows ([`js/query.js`](js/query.js));
- which model is best, and how to use the site;
- **forecasts** and **top-seller analysis** for sales-like files (see [Forecasts and top sellers](#forecasts-and-top-sellers)), for example "Forecast revenue for the next 3 months" and "Analyse the top 5 sales".

Turn on the [AI assistant](#the-ai-assistant) above the chat to ask open-ended questions in your own words and get answers in full sentences, and to predict a column from values you type. Numbers are always computed by code, with or without the assistant.

<img src="docs/screenshots/ask-models.jpg" alt="The Ask page answering which model is best in plain words, with a bar graph and a table comparing every model" width="100%">

### Three colour themes

A three-way switch in the header changes the whole palette, and the choice is remembered.

| Oat Milk, Forest Green, Tomato Red | Midnight Navy, Powder Blue, Sunflower Yellow | Blush Pink, Charcoal Ink, Fresh Mint |
| --- | --- | --- |
| <img src="docs/screenshots/summary.png" alt="Forest theme" width="100%"> | <img src="docs/screenshots/theme-navy.png" alt="Navy theme" width="100%"> | <img src="docs/screenshots/theme-blush.png" alt="Blush theme" width="100%"> |

### On a phone

The layout follows the screen width.

<img src="docs/screenshots/mobile.png" alt="The Summary page on a phone-sized screen" width="280">

## The AI assistant

Above the chat on the **Ask** tab is an optional assistant: a small language model that runs **inside your browser, on your graphics card**. Nothing is sent to a server, and there is no account or key.

<img src="docs/screenshots/ask.png" alt="The Ask page with the assistant turned on, answering questions about the flowers file in full sentences" width="100%">

What you can ask:

- open-ended questions about the file, in your own words ("Which species has the longest petals?", "Describe this file");
- follow-ups ("And for virginica?");
- predictions from values you type (these work without the assistant too): **"Predict Species if Petal length is 5 and Petal width is 1.8"**. Anything you leave out is filled with a typical value, and the answer says so.

**How it stays honest and fast.** Small models are good at wording, bad at arithmetic, and will happily answer questions that have nothing to do with your file. So the work is split, and the model is the last resort:

1. **Code answers whatever it can compute, instantly, from every row.** Averages, totals, counts, group-bys, "which group is highest", shares, comparisons, top rows, "which model is best", predictions from typed values, forecasts and top-seller analysis all come from the same engine as the built-in chat, with no waiting for the model. The engine first tidies the question: synonyms, plurals and typos are rewritten to the file's own column and value names, and words it cannot place are left alone rather than guessed.
2. **The model only turns an unusual question into a plan.** If the engine cannot read the question, the model is shown every column of the file (name, type, range or common values) and a few worked examples built from that same file, and must reply with a small JSON plan (a measure, a group, filters, highest or lowest). The library forces the reply into that shape, so it cannot ramble. A small model guesses, so the page runs a plan **only when the question itself backs every part of it**: each column and value in the plan must be named in the question (by meaning too), and anything that does not exist is rejected. "Which region lags behind on sales" can therefore never turn into "units in East". The model never does arithmetic and never names the winner; the page runs the plan over all rows. If nothing is backed, the page says it cannot answer instead of guessing.
3. **Questions that are not about your file are declined by the page itself.** A question is on topic when it names a column or a value (by meaning too), the file itself, or how to use the site. "Who is the president of France?" gets `Sorry, I am not able to answer this. Try "Forecast revenue for the next 3 months"`. The model is not started or asked for this, so it is instant and never freezes the page.
4. **Open-ended questions** ("explain what is going on here") go to the model last. It is given a summary built from a single pass over every row and column (min, max, mean and median of each number, the common values of each category, group averages with the highest and lowest named, the trend over time, strongest links and a few rows), and told to answer only from it.
5. **Its answer is checked.** Every number in it must be one the code supplied. An answer that fails the check is dropped and the computed answer is shown instead.

| Model | Size | Needs | Good for |
| --- | --- | --- | --- |
| Fast (Qwen2.5 0.5B) | 0.3 GB download | about 1 GB of graphics memory | slow computers, quick lookups |
| **Balanced (Qwen2.5 1.5B)** | 0.9 GB download | about 1.6 GB | the default |
| Best (Gemma 2 2B) | 1.5 GB download | about 1.9 GB | the most careful answers |

- **Needs** a recent Chrome or Edge (WebGPU) and the site opened from its web address. Opened from a file, the assistant switches itself off and the built-in answers keep working.
- **Starting it** is one step: pick a model in the Ask tab and it starts. The first time, the browser has to fetch that model (a model is a large file, and a web page cannot already contain it), then keeps it. The first thing any model writes makes the graphics card prepare its programs, which stalled the whole page for about 35 seconds on integrated graphics. That now happens once, while the page already says "Starting the model", and a model downloaded earlier is **not** started when you open Ask: it starts the first time a question really needs it. Most questions are answered by code at once, and questions that are not about the file are declined without touching the model, so measured on the sample file the page never paused longer than 30 milliseconds for them. After the start, a plan takes 2 to 9 seconds. The model reads long prompts in small pieces so the page keeps drawing, and requests to the model are queued so two can never overlap.
- **Accuracy.** Tested with the real Fast model (Qwen2.5 0.5B) on the Store sales sample, about ten questions, so a small sample and not a benchmark. It wrote a correct plan for a question like "what is the usual units figure for tablets", and the page ran it exactly. For "is the weather nice today" and "what is the capital of France" the model wrote made-up plans, and the check rejected them, so the page declined. It often labels a plan as "none" while filling in sensible fields, which is why the page trusts the question's own words over the model's label. For a question it cannot plan, the page shows what the code has (for example a column summary) instead of guessing. An earlier test of 14 questions with the real models, before answers moved to code, got 13 right; both models missed "Which species has the widest sepals?", which is now answered by code and is in the automated tests. Answers the model writes in free text take about 5 to 15 seconds on integrated graphics; answers computed by code are immediate.
- **Limits.** Free-text answers can still be wrong where the file gives the model no computed number. Check anything that matters against the Summary and Models tabs. Free-text answers are short on purpose (capped at about 120 tokens).
- The model library ([`@mlc-ai/web-llm`](https://github.com/mlc-ai/web-llm), Apache-2.0) is included unchanged in [`js/vendor/`](js/vendor/README.md), so no script is loaded from another site.

## Forecasts and top sellers

Both work on any file, with or without the assistant, and every number is computed from your rows.

### Forecasts

If the file has a date column, ask things like:

- "Forecast revenue for the next 3 months"
- "What will sales be in 2025?"
- "Predict units next quarter"
- "Forecast revenue for laptop next 6 months" (a value in the question filters the rows)

How it works ([`js/trends.js`](js/trends.js)):

1. **Dates are found and read** in common forms: `2024-03-15`, `15/03/2024`, `3/15/2024`, `15 Mar 2024`, `March 2024`, `2024-Q1`, and a plain `year` column.
2. **Sales are added up per period** (day, week, month, quarter or year): the finest one that gives 6 to 130 points with few gaps, or the one you asked for if the data allows. Columns that are not sales-like (a price, a rate) are averaged instead of added.
3. **Three simple methods compete**: the recent level, a straight-line trend, and a trend plus a repeating pattern (a weekly pattern in daily data, a yearly one in monthly or quarterly data, when there are at least two full cycles). Each one forecasts the last few periods without seeing them, and the most accurate wins (a simpler method wins a near tie).
4. **The answer says how far to trust it, in plain words**: a headline such as "expect about 626,757 over the next 3 months, down 4.7% from the 3 months before", a line on how well it guessed when the last months were hidden, a **chart** of the recent past with the forecast as a dashed line inside a shaded likely range (about 4 times in 5), and a collapsed list covering the history used, the trend, the busiest and quietest months and the method chosen. If the test miss is large, the answer says the numbers are rough.
5. **An unfinished last period is left out** (for example a month with only a few days of data), so it is not read as a collapse. A forecast is never stretched further than the history it learned from.

On the **Store sales** example (36 months of synthetic data), the next 3 months are forecast about 627,000 in revenue (down 4.7% on the 3 months before, as the December peak passes), with a test error of about 9.5% a month.

A file with no date column says so, instead of guessing. For a file like **Ad sales** the useful question is a what-if one, such as "Predict revenue if tv spend is 50" (no assistant needed).

### Predictions always come with a graph

Every "predict" or "forecast" answer is drawn, and written in plain words with no statistics terms:

- **A forecast over time** shows a line graph: what happened, then the forecast as a dashed line inside a shaded range. The text says how much more or less than before, why (for example "December is your busiest month and it falls just before"), and how much to trust it.
- **A guess from values you type** ("Predict species if petal length is 5 and petal width is 1.8") needs no language model. For a category it draws every row of your file as a dot coloured by its answer, with your case ringed among its own kind. For a number it draws a track from the lowest to the highest value in your file with the average, the guess and the likely range. The text says how often the method was right (or how far off it was) when tested on your own rows.
- A file with no dates cannot be forecast over time, so "forecast revenue" there gives the guess for a typical row and says so.
- "Which model is best" and "how are the columns related" also get a bar graph, and plain sentences such as "Very strong link between petal length and petal width: when one goes up, the other usually does too".

<img src="docs/screenshots/ask-forecast.jpg" alt="The Ask page answering a forecast in plain words, with a line graph of the past and a dashed forecast inside a shaded range" width="100%">

<img src="docs/screenshots/ask-predict.jpg" alt="The Ask page predicting a flower species: every row of the file as a dot coloured by species, with the new case ringed among the virginica dots" width="100%">

### Top sellers

Ask "Analyse the top 5 sales", "top 5 products", "bottom 3 regions" or "best selling month". You get:

- the total, the average and the largest single row,
- for each category column (product, region, customer and so on), the top groups with their **share of the total** and the remaining groups combined,
- the biggest single rows,
- the best months, weeks or days when there is a date column.

"Top 5 rows by revenue" still gives plain rows sorted by that column.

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

- Accepted files: `.csv`, `.tsv` and `.txt`, up to 25 MB (a file over 2 MB shows "Reading your file…" first, because loading keeps the page busy for a few seconds). Measured in Node on made-up files: 100,000 rows × 10 columns loads in under a second, 100,000 × 60 (32 MB of text) in about 2.5 seconds, 20,000 × 300 in about 2.5 seconds, and a question about any of them is answered in under 100 ms. Every row and column is read for answers and for the model's summary; the correlation search looks at the first 150 number columns and, for each pair, at most 20,000 rows.
- The first row must be column names.
- Commas, semicolons and tabs are detected as the separator.
- A column is read as numbers, categories, or a list of items, depending on what it holds.
- For **forecasts**, include a column of dates (the formats above, or a `year` column) and a number column such as sales or revenue. At least 6 periods of history are needed. Day-first dates such as `15/03/2024` are recognised when any day in the column is above 12.
- For the **Shopping** (item baskets) view, a column holding lists of items separated by semicolons, such as `milk; bread; eggs`, is read as one basket per row.
- Models train on at most 1,500 randomly chosen rows and clustering on 400, to stay fast. Charts draw at most 600 points.

## How it is built

| File | What it holds |
| --- | --- |
| [`index.html`](index.html) | page shell, security policy, script order |
| [`style.css`](style.css) | all styling and the three themes |
| [`js/theme.js`](js/theme.js) | three-way colour switch, reduced-motion flag |
| [`js/data.js`](js/data.js) | CSV parser, column statistics, sample datasets |
| [`js/ml.js`](js/ml.js) | the models, cross-validation and the recommender |
| [`js/chat.js`](js/chat.js) | the question parser behind **Ask** |
| [`js/trends.js`](js/trends.js) | dates, forecasts and top-seller analysis |
| [`js/query.js`](js/query.js) | the question engine: synonyms and typos, "which/who" rankings, shares, comparisons, and checking a model's plan |
| [`js/ai.js`](js/ai.js) | the assistant: what the model is told, the answer check, loading the model |
| [`js/ai-worker.js`](js/ai-worker.js) | runs the model away from the page so the interface stays smooth |
| [`js/vendor/`](js/vendor/README.md) | the model library (Apache-2.0) |
| [`fonts/`](fonts/OFL.txt) | the font (SIL Open Font License); the main set is inlined in the stylesheet |
| [`js/fx.js`](js/fx.js) | cursor trail and start-page particles |
| [`js/diagrams.js`](js/diagrams.js) | how each model works, drawn as charts |
| [`js/explore.js`](js/explore.js) | shared graphs (including the bars and forecast line in answers), the Models tab, pop-out column cards |
| [`js/app.js`](js/app.js) | navigation and the main pages |
| [`js/landing.js`](js/landing.js) | the glass pane and how it breaks (WebGL shaders) |
| [`test/core.test.js`](test/core.test.js) | tests for parsing, models, selection, chat, the question engine, the assistant's guards, forecasts and top sellers |

The scripts are classic files that share one global scope, so the app works from disk with no module loader. **Their order in `index.html` matters.** After changing a script or the stylesheet, raise the `?v=` number in `index.html` so browsers fetch the new file.

## Safety and privacy

- **Your data stays local.** Files are read in the browser and never uploaded. This includes the AI assistant: your rows are read by a model running on your own computer.
- A Content Security Policy in `index.html` lets only the site's own scripts, styles and font load, and blocks the page's network requests and form posts. There is no third-party request at all until you turn the assistant on.
- Turning the assistant on starts a small worker ([`js/ai-worker.js`](js/ai-worker.js)) that downloads the model files from Hugging Face and GitHub. A worker is not covered by the page's policy, so it is kept to those few lines plus the unchanged library in [`js/vendor/`](js/vendor/README.md). Only the model files are fetched; your data is never given to the worker's network code.
- Text from your file is shown to the model as content, never as instructions, and the model's words are put on the page as plain text.
- Every value read from your file is escaped before it is put on the page.
- If a page cannot be drawn from an unusual file, it shows a message and the other pages keep working.
- With "reduce motion" switched on in your system, animations are turned off.

## Tests and deployment

On every push, GitHub Actions checks the syntax of every script and runs the 35 tests. A push to `main` is published to GitHub Pages **only after those checks pass**; if they fail, the live site stays as it was.

## Limits worth knowing

- **The built-in Ask is not an AI.** It matches question shapes (with synonyms and typos) and says so when it does not understand. The optional assistant reads free wording, but it is a small model: it can misread a question, so its plan is checked against your columns before it is run, and its words are only shown when their numbers match what the code computed.
- **Forecasts continue the past.** They use simple, explainable methods and cannot see price changes, promotions or anything else that has not happened yet. With little history or noisy sales the test error can be large; the answer reports it. Only one measure is forecast at a time, and "by region" forecasts are not supported (filter with a value instead, for example "for North").
- **The sample datasets are generated**, not real measurements.
- Models run in your browser on a sample of the rows, so the scores are good for comparing models on your file, not for research claims.
- **Some statistics terms remain in the explanations of how each model works** (for example cross-validation). The score tiles use plain labels such as "How well it fits (1 is perfect)" and "Overall score (1 is perfect)".
- **Big files pause the page while they load.** The 25 MB limit is checked first, and any file over 2 MB shows "Reading your file…". Measured in the browser: 60,000 rows × 40 columns (11.3 MB) loaded in 1.5 seconds; a file near 25 MB should take a few seconds on a typical laptop (not measured at that size).
- The assistant needs WebGPU and a one-off download of 0.3 to 1.5 GB, and it will not run when the page is opened from a file.
