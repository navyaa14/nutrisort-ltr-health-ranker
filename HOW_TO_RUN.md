# ✅ How to Run NutriSort

## IMPORTANT — Extract this ZIP first
When you unzip this file, you get a folder called `nutrisort-ready`.
Open that folder in PowerShell directly.

## Steps

### 1. Open PowerShell inside the nutrisort-ready folder
Right-click inside the `nutrisort-ready` folder → "Open in Terminal"

OR in PowerShell:
```powershell
cd "C:\Users\ANSHU\Downloads\nutrisort-ready"
```

### 2. Verify you are in the right place
```powershell
dir
```
You should see: `package.json`, `src`, `vite.config.ts`, `index.html`

### 3. Install dependencies
```powershell
npm install
```

### 4. Start the app
```powershell
npm run dev
```

### 5. Open in browser
Go to: **http://localhost:5173**

---
## 🧠 ML pipeline (optional — pre-trained outputs are already included)

The repo already ships with a trained model and exported scores under
`models/` and `data/` (synced to `public/data/`), so the app works out of
the box. To regenerate everything from scratch:

```bash
cd nutrisort-ready-corrected
pip install -r ml/requirements.txt
python ml/generate_events.py          # synthetic engagement events (for the old-baseline comparison only)
python ml/build_relevance_labels.py   # curated relevance_labels.csv (LTR training data)
python ml/train_ranker.py             # trains the LTR ranker, exports ltr_health_scores.json
python ml/evaluate_ltr_ranker.py      # honest Rule vs Old Smart Rank vs LTR comparison
python ml/predict.py                  # quick CLI sanity-check of rankings
python -m unittest discover -s ml -p "test_*.py" -v
```

See `MODEL_CARD.md` for what the model does, what it doesn't do, and why
AUC isn't the headline metric.

---
## ⚠️ Common mistake
Do NOT run `npm install` in any parent folder.
Only run it inside `nutrisort-ready-corrected` where `package.json` exists.
