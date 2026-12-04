import { useEffect, useRef, useState } from "react";
import { generateRoutine, getProducts, getRules } from "./api.js";
import Bottle from "./Bottle.jsx";
import Results, { RulesPanel } from "./Results.jsx";
import { STEPS, STRENGTHS } from "./steps.js";

const SHELF_KEY = "skinsync.shelf";
const SKIP_KEY = "skinsync.skipped";
const MAX_SHELF = 15;

// Browser storage keeps the shelf across refreshes. It can be unavailable,
// so both reading and writing are wrapped.
function load(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) || [];
  } catch {
    return [];
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* the app still works without it */
  }
}

// Copies the picked bottle and flies it into the bag. Purely visual.
function flyToBag(from) {
  const bag = document.querySelector(".bag");
  if (!from || !bag || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const a = from.getBoundingClientRect();
  const b = bag.getBoundingClientRect();
  const ghost = from.cloneNode(true);
  ghost.classList.add("ghost");
  Object.assign(ghost.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
  document.body.appendChild(ghost);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + b.height / 2 - (a.top + a.height / 2);
  ghost.animate(
    [
      { transform: "translate(0, 0) scale(1)" },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 90}px) scale(0.8) rotate(-12deg)`, offset: 0.5 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.15) rotate(8deg)`, opacity: 0.3 },
    ],
    { duration: 750, easing: "ease-in-out" }
  ).onfinish = () => ghost.remove();
}

export default function App() {
  const [products, setProducts] = useState([]);
  const [rules, setRules] = useState(null);
  const [shelf, setShelf] = useState(() => load(SHELF_KEY));
  const [skipped, setSkipped] = useState(() => load(SKIP_KEY));
  const [view, setView] = useState("home");     // "home", "result" or a product type
  const [level, setLevel] = useState("beginner");
  const [routine, setRoutine] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const timer = useRef(null);

  useEffect(() => {
    Promise.all([getProducts(), getRules()])
      .then(([p, r]) => {
        setProducts(p);
        setRules(r);
        // Drop saved ids that no longer exist in the catalogue.
        setShelf((s) => s.filter((id) => p.some((x) => x.id === id)));
      })
      .catch(() => setError("Could not reach the SkinSync server. Is the backend running?"));
  }, []);

  useEffect(() => save(SHELF_KEY, shelf), [shelf]);
  useEffect(() => save(SKIP_KEY, skipped), [skipped]);
  useEffect(() => {
    window.scrollTo(0, 0);                      // braces matter: an effect must not return a value
  }, [view]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  const byId = Object.fromEntries(products.map((p) => [p.id, p]));
  const picks = (type) => shelf.map((id) => byId[id]).filter((p) => p && p.type === type);
  const isDone = (type) => picks(type).length > 0 || skipped.includes(type);
  const next = STEPS.find((s) => !isDone(s.type));

  function go(target) {
    clearTimeout(timer.current);                // cancel a pending auto-return
    timer.current = null;
    setError("");
    setView(target);
  }

  function pick(step, product, bottle) {
    if (timer.current) return;                  // ignore taps while returning home
    setRoutine(null);
    const has = shelf.includes(product.id);

    if (has && step.many) {                     // tap again to remove a serum
      setShelf(shelf.filter((id) => id !== product.id));
      return;
    }
    // One product per step, except serums where several can be added.
    const kept = step.many ? shelf : shelf.filter((id) => byId[id]?.type !== step.type);
    if (!has && kept.length >= MAX_SHELF) {
      setToast(`Your shelf holds ${MAX_SHELF} products. Remove one first.`);
      return;
    }
    setShelf(has && !step.many ? shelf : [...kept, product.id]);
    setSkipped(skipped.filter((t) => t !== step.type));
    setToast(`Added ${product.brand} to your shelf`);
    flyToBag(bottle);
    if (!step.many) {
      timer.current = setTimeout(() => go("home"), 850);
    }
  }

  function skip(step) {
    setRoutine(null);
    setShelf(shelf.filter((id) => byId[id]?.type !== step.type));
    setSkipped([...skipped.filter((t) => t !== step.type), step.type]);
    go("home");
  }

  function startOver() {
    setShelf([]);
    setSkipped([]);
    setRoutine(null);
    go("home");
  }

  async function build() {
    setLoading(true);
    setError("");
    try {
      setRoutine(await generateRoutine(shelf, level));
      setView("result");
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  const step = STEPS.find((s) => s.type === view);

  return (
    <div className="app">
      <nav className="top">
        <button className="logo" onClick={() => go("home")}>SkinSync</button>
        <button className="bag" onClick={() => go("home")} aria-label={`Your shelf: ${shelf.length} products`}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l-1 13H6zM9 9V6a3 3 0 0 1 6 0v3" /></svg>
          <span key={shelf.length} className="count">{shelf.length}</span>
        </button>
      </nav>

      <main className="page">
        {error && <p className="error" role="alert">{error}</p>}

        {view === "home" && (
          <>
            <header className="hero">
              <h1>Build your glow, one step at a time</h1>
              <p>Tap each step and pick what you own. We plan your week and keep clashing products apart.</p>
              {next && (
                <button className="primary" onClick={() => go(next.type)}>
                  {next === STEPS[0] ? "Start with face wash" : `Next: ${next.label.toLowerCase()}`}
                </button>
              )}
            </header>

            <ol className="vanity" aria-label="Your routine">
              {STEPS.map((s) => {
                const chosen = picks(s.type);
                const state = chosen.length ? "filled" : skipped.includes(s.type) ? "skipped" : "empty";
                return (
                  <li key={s.type}>
                    <button className={`stand ${state}${next === s ? " next" : ""}`} onClick={() => go(s.type)}>
                      <Bottle type={s.type} />
                      <span className="ledge" />
                      <strong>{s.label}</strong>
                      <span className="pick">
                        {chosen.length
                          ? chosen.map((p) => `${p.brand} ${p.name}`).join(", ")
                          : state === "skipped" ? "Skipped" : "Tap to choose"}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>

            {shelf.length > 0 && (
              <section className="finish">
                <div className="level" role="group" aria-label="Experience with actives">
                  {[["beginner", "I'm new to actives"], ["regular", "I'm used to actives"]].map(([value, text]) => (
                    <button key={value} className={level === value ? "chip on" : "chip"} aria-pressed={level === value}
                      onClick={() => { setLevel(value); setRoutine(null); }}>
                      {text}
                    </button>
                  ))}
                </div>
                <button className="primary" disabled={loading} onClick={build}>
                  {loading ? "Building your week…" : "Build my week"}
                </button>
                <button className="link" onClick={startOver}>Start over</button>
              </section>
            )}

            {rules && <RulesPanel rules={rules} />}
          </>
        )}

        {step && (
          <section className="picker">
            <button className="link" onClick={() => go("home")}>Back to my routine</button>
            <h1>Which {step.label.toLowerCase()} do you use?</h1>
            <p>
              {step.many ? "Tap every serum you own, then press Done." : "Tap the one you own."}
            </p>
            <div className="picker-actions">
              <button className="chip" onClick={() => skip(step)}>{step.skip}</button>
              {step.many && picks(step.type).length > 0 && (
                <button className="primary" onClick={() => go("home")}>Done ({picks(step.type).length})</button>
              )}
            </div>
            <div className="shelf-grid">
              {products.filter((p) => p.type === step.type).map((p) => (
                <ProductCard key={p.id} product={p} picked={shelf.includes(p.id)}
                  onPick={(bottle) => pick(step, p, bottle)} />
              ))}
            </div>
          </section>
        )}

        {view === "result" && routine && (
          <>
            <button className="link" onClick={() => go("home")}>Change my products</button>
            <Results routine={routine} shelf={shelf} level={level} />
          </>
        )}

        <footer>
          SkinSync is a planning aid based on general published guidance. It is not medical advice.
          Patch test new products and see a dermatologist for skin conditions.
        </footer>
      </main>

      <div className={toast ? "toast show" : "toast"} role="status">{toast}</div>
    </div>
  );
}

function ProductCard({ product, picked, onPick }) {
  const strengths = STRENGTHS[product.id] || [];
  return (
    <button className={picked ? "product picked" : "product"} aria-pressed={picked}
      onClick={(e) => onPick(e.currentTarget.querySelector(".bottle"))}>
      <span className="art"><Bottle type={product.type} /></span>
      <span className="brand">{product.brand}</span>
      <span className="name">{product.name}</span>
      {strengths.length > 0 && (
        <span className="strengths">{strengths.map((s) => <span key={s}>{s}</span>)}</span>
      )}
      <span className="price">₹{product.price_inr}</span>
      {picked && <span className="tick">On your shelf</span>}
    </button>
  );
}
