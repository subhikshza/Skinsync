# SkinSync

SkinSync helps people organise skincare products they already own into a seven-day morning and evening routine. It checks a limited set of ingredient interactions, spaces products using documented rules, and explains the resulting schedule. The catalogue focuses on products sold in India.

SkinSync is a planning aid, not medical advice. Its checks do not establish that a product or combination is safe for a particular person.

## Features

- A catalogue of 154 products, including 146 from Indian brands, with product sources; the data lives in `data/products.json`.
- Seven conflict rules and four timing rules, with sources in `data/rules.json`. Beginner and regular settings affect the frequency of some actives.
- A step-by-step shelf builder and a seven-day AM/PM plan, including reasons, warnings and links to rule sources.
- Custom products: paste an ingredient list, review the matches, and confirm or add tracked ingredients. Checks cover only confirmed, tracked ingredients. A custom product with none confirmed stays on the shelf but is not scheduled.
- Grouped warnings when products in the same routine contain the same tracked active. A repeated ingredient is not automatically an incompatibility and is flagged rather than automatically separated.
- Print/PDF and plain-text copy of the weekly schedule and its warnings, plus an optional AI explanation with a non-AI fallback.

The catalogue records selected tracked ingredients, not necessarily a complete formula. Formulations and prices can change; check the actual packaging. The scheduler uses a greedy algorithm and does not guarantee an optimal plan. It does not assess skin type, allergies, medical conditions or every possible interaction.

## Run locally

Requirements: Python 3.12, Node.js and npm. From the repository root, run the backend and frontend in separate terminals:

```powershell
# Terminal 1: API
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload
```

```powershell
# Terminal 2: web app
cd frontend
npm ci
npm run dev
```

Open the URL Vite prints, normally [http://localhost:5173](http://localhost:5173). The API defaults to `http://localhost:8000`; its interactive documentation is at [http://localhost:8000/docs](http://localhost:8000/docs). To use a different API address, copy `frontend/.env.example` to `frontend/.env` and set `VITE_API_URL` before starting or building the frontend.

The server loads the JSON catalogue at startup. Restart the API after editing a data file. The shelf, skipped steps and custom products are saved in browser local storage, not in an account; they do not automatically follow the user to another browser or device.

## Optional AI explanation

Copy `backend/.env.example` to `backend/.env` and set `GEMINI_API_KEY`. `GEMINI_MODEL` is optional. Without a key, or when the AI request fails, the app returns a standard explanation. The rule engine creates the plan; the model is used to explain it. When AI is enabled, plan facts are sent to the configured Gemini service. Keep `.env` private and out of version control.

## Checks

```powershell
cd backend
python -m pytest -q
```

```powershell
cd frontend
npm run build
```

The backend tests cover the matcher, scheduling, API and explanation fallback. The frontend build checks compilation; it is not a substitute for browser, accessibility or domain review.

## Deployment and documentation

`render.yaml` describes a Render API service and static frontend. Configure `ALLOWED_ORIGINS` on the API to the deployed frontend origin and set `VITE_API_URL` to the API's actual URL at frontend build time. The example value in the blueprint is deployment-specific; verify it before deploying. A sleeping API may take time to start.

- [Architecture](docs/ARCHITECTURE.md) describes the original design; consult the code for the current implementation.
- [Phase 1 research](docs/PHASE1_RESEARCH.md) is historical research rather than a current competitive benchmark.
- The API exposes health, product, ingredient, rule, conflict, routine generation and explanation endpoints; see `/docs` for request and response schemas.
