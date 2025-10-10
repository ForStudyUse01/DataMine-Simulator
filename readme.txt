DataMine Simulator - Single Page Web App (HTML/CSS/JS)

Overview
- DataMine Simulator is a self-contained, single-page educational web application for simulating core Data Mining & Warehousing tasks: data upload/preview, algorithm demos, comparison dashboards, prediction, and recommendations.
- No frameworks or build tools are required; the app runs locally in any modern browser. Charts are rendered using Chart.js.

How to Run
1) Open index.html directly in a modern browser (Chrome/Edge/Firefox). No server required.
2) Optional: If local file access blocks fonts on some browsers, run any static server (e.g., Python: python -m http.server) and open http://localhost:8000.

UI Structure
- Header: Title and top navigation.
- Responsive Sidebar: Hamburger button toggles a left sidebar with anchor links.
- Sections:
  - Upload (upload-section): CSV upload, preview, and summary stats.
  - Algorithms (algorithm-section): Simulation cards with charts/outputs.
  - Dashboard (dashboard-section): Comparison charts of score and runtime.
  - Predict (predict-section): Dynamic form and simulated predictions.
  - Challenges (challenges-section): Sample datasets and quick tasks.

Design System
- Modern layout using Flexbox and CSS Grid.
- Light/Dark themes via CSS variables; toggle persists in localStorage.
- Poppins/Inter fonts via Google Fonts, card UI, shadows, transitions.
- Mobile responsive with media queries and a collapsing sidebar.

Data Upload & Preview
- Accepts CSV/TSV. For Excel .xlsx, a server-side or library parser would be required; this app intentionally uses plain JS only.
- Preview: First 10 rows rendered in a sticky-header table.
- Summary Statistics: Per-column mean, median, and missing counts (numeric-only stats when applicable).

Algorithms (Simulations)
Note: To keep the app lightweight, algorithms are simulated with deterministic/randomized logic approximating behavior instead of full training.
1) K-Means Clustering
   - Idea: Partition data into k clusters minimizing within-cluster sum of squares (WCSS).
   - Simulation: Random centroids/assignments and inertia-based score proxy; scatter plot rendered with Chart.js.
2) Agglomerative Clustering
   - Idea: Bottom-up hierarchical clustering, successively merging nearest clusters.
   - Simulation: Cluster-count-and-depth-based score and runtime proxy.
3) Divisive Clustering
   - Idea: Top-down hierarchical clustering, splitting clusters until stopping criteria.
   - Simulation: Split-count-based score/runtime proxy.
4) Decision Tree Classifier
   - Idea: Greedy splits using impurity measures (Gini/Entropy) producing an interpretable tree.
   - Simulation: Depth-based score/runtime proxy.
5) Random Forest
   - Idea: Ensemble of trees trained on bootstrap samples with feature randomness; averages votes to reduce variance.
   - Simulation: Fixed tree count with randomized score within a realistic range.
6) Linear Regression
   - Idea: Fit linear relationship y = β0 + β1 x1 + ... by minimizing squared error.
   - Simulation: Static coefficients and a randomized R²-like score.
7) Apriori (Association Rules)
   - Idea: Mine frequent itemsets by support threshold; derive rules with confidence/lift.
   - Simulation: Item frequency from transactions, simple frequent items, and adjacent-pair rules with simulated confidence.

Comparison Dashboard
- Two bar charts (Score %, Runtime ms) are generated from the latest results of each algorithm card.
- Charts update after each algorithm run or via the Refresh button.

Predictive Analytics (Predict Section)
- Dynamic Form: Built from the uploaded dataset’s column headers.
- Algorithm Used: A simple linear prediction heuristic (baseline) is used for demonstration:
  - Predicted value = 0.5 * sum(numeric inputs) + 1.2
  - This acts like a mini linear model proxy for quick, offline feedback.
- Rationale: Full model training (e.g., gradient descent) is out-of-scope for a no-library demo. The baseline is clear, fast, and reproducible.

Recommendation System
- Based on Apriori simulation or basic co-occurrence from sample baskets.
- UI shows rules in a table: Rule, Support, Confidence. Example: "Milk ⇒ Bread".

Sample Datasets (Built-in)
- Iris: 6 sample rows with sepal/petal measurements and species.
- Sales: Simple ad spend vs revenue for regression demos.
- Market Basket: Single-column CSV with semicolon-separated items per transaction.
Use the buttons: "Use Iris Sample", "Use Sales Sample", "Use Basket Sample" or load them from Challenges cards.

Export & Download Features
- Processed CSV: Exports the current in-memory dataset as CSV.
- Dashboard PNGs: Exports Score and Runtime charts as PNG files.
- Logs TXT: Exports a textual run log (data loads, algorithm runs, predictions).

Accessibility
- Semantic HTML sections and labels.
- Keyboard: ESC closes the sidebar; buttons include ARIA attributes and state sync.
- Color contrast ensured for both light and dark themes.

Offline Behavior
- Fully static assets; works offline after first load of CDN fonts/chart (or if cached by the browser). For guaranteed offline, download Chart.js locally and update index.html script src.

Files
- index.html: Markup for layout, sections, controls.
- styles.css: Theme variables, responsive grid, cards, animations, hamburger.
- script.js: Parsing, summary, algorithm simulations, charts, prediction, recommendations, downloads.
- readme.txt: This documentation.

Limitations & Notes
- CSV parser is minimal; complex quoting/escaping may need a robust parser.
- Algorithms are educational simulations, not exact implementations.
- Numeric stats ignore non-numeric values silently.

Extending the App
- Add real parsers (e.g., Papaparse) and ML libs (e.g., TensorFlow.js) if libraries are allowed.
- Replace simulations with actual implementations and parameter controls.
- Add persistence (IndexedDB) for datasets and results.


