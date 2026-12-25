import { useEffect, useRef, useState } from "react";
import { generateRoutine, getIngredients, getProducts, getRules } from "./api.js";
import Bottle from "./Bottle.jsx";
import OtherForm from "./OtherForm.jsx";
import Results, { RulesPanel } from "./Results.jsx";
import { STEPS, STRENGTHS } from "./steps.js";

const SHELF_KEY = "skinsync.shelf";
const SKIP_KEY = "skinsync.skipped";
const CUSTOM_KEY = "skinsync.custom";
const MAX_SHELF = 15;

// Main pages: id, label, icon path.
const PAGES = [
  ["home", "Home", "M3 11 12 4l9 7v9h-6v-6H9v6H3z"],
  ["week", "My week", "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5"],
  ["how", "How it works", "M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01"],
];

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
  const [catalogue, setCatalogue] = useState([]);
  const [customs, setCustoms] = useState(() => load(CUSTOM_KEY));   // products the user added
  const [ingredients, setIngredients] = useState([]);
  const [otherFor, setOtherFor] = useState(null);                   // step whose "Other" form is open
  const [rules, setRules] = useState(null);
  const [shelf, setShelf] = useState(() => load(SHELF_KEY));
  const [skipped, setSkipped] = useState(() => load(SKIP_KEY));
  const [view, setView] = useState("home");     // "home", "week", "how" or a product type
  const [level, setLevel] = useState("beginner");
  const [routine, setRoutine] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [waking, setWaking] = useState(false);  // shown if the server is slow to answer
  const [toast, setToast] = useState("");
  const [brand, setBrand] = useState("all");
  const [bagOpen, setBagOpen] = useState(false);
  const timer = useRef(null);

  useEffect(() => {
    const slow = setTimeout(() => setWaking(true), 3000);
    Promise.all([getProducts(), getRules(), getIngredients()])
      .then(([p, r, ing]) => {
        setCatalogue(p);
        setRules(r);
        setIngredients(ing);
        // Drop saved ids that no longer exist (user-added ones live in the browser).
        setShelf((s) => s.filter((id) => id.startsWith("custom-") || p.some((x) => x.id === id)));
      })
      .catch(() => setError("Could not reach the SkinSync server. Please refresh in a minute."))
      .finally(() => { clearTimeout(slow); setWaking(false); });
  }, []);

  useEffect(() => save(SHELF_KEY, shelf), [shelf]);
  useEffect(() => save(SKIP_KEY, skipped), [skipped]);
  useEffect(() => save(CUSTOM_KEY, customs), [customs]);
  useEffect(() => {
    window.scrollTo(0, 0);                      // braces matter: an effect must not return a value
  }, [view]);
  useEffect(() => {
    if (!bagOpen) return;
    const close = (e) => e.key === "Escape" && setBagOpen(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [bagOpen]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  const products = [...catalogue, ...customs.map((c) => ({ ...c, price_inr: null, custom: true }))];
  const byId = Object.fromEntries(products.map((p) => [p.id, p]));
  const picks = (type) => shelf.map((id) => byId[id]).filter((p) => p && p.type === type);
  const isDone = (type) => picks(type).length > 0 || skipped.includes(type);
  const next = STEPS.find((s) => !isDone(s.type));

  function go(target) {
    clearTimeout(timer.current);                // cancel a pending auto-return
    timer.current = null;
    setError("");
    setBrand("all");
    setBagOpen(false);
    setOtherFor(null);
    setView(target);
  }

  function remove(id) {
    setRoutine(null);
    setShelf(shelf.filter((x) => x !== id));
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

  // "Other": the user pasted an ingredient list and confirmed the actives.
  function addCustom(step, { name, brand, actives, activeNames }) {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "product";
    const product = {
      id: `custom-${slug}-${Math.random().toString(36).slice(2, 6)}`,
      name, brand: brand || "Added by you", type: step.type, actives, activeNames,
    };
    setCustoms([...customs, product]);
    setOtherFor(null);
    pick(step, { ...product, price_inr: null, custom: true }, document.querySelector(".other .bottle"));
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
      setRoutine(await generateRoutine(shelf, customs, level));
      setView("week");
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  const step = STEPS.find((s) => s.type === view);
  const tab = step ? "home" : view;              // picking a product still counts as Home
  const completedSteps = STEPS.filter((s) => isDone(s.type)).length;

  return (
    <div className="app">
      <nav className="top" aria-label="Main">
        <button className="logo" onClick={() => go("home")}>SkinSync</button>
        <div className="tabs">
          {PAGES.map(([id, label, icon]) => (
            <button key={id} className={tab === id ? "tab on" : "tab"} aria-current={tab === id ? "page" : undefined}
              onClick={() => go(id)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>
              <span>{label}</span>
            </button>
          ))}
        </div>
        <button className="bag" onClick={() => setBagOpen(true)} aria-label={`Your shelf: ${shelf.length} products`}>
          <svg viewBox="0 0 24 24" aria-hidden="true">{/* a little vanity shelf: tube, jar, dropper */}<path d="M2.5 20.5h19M4.5 20.5V9.5h4v11M5.5 9.5V7h2v2.5M10.5 20.5v-5.5h5v5.5M10 15h6v-2h-6zM18 20.5v-6a1.25 1.25 0 0 1 2.5 0v6M19.25 13.25V10.5M18.4 10.5h1.7" /></svg>
          <span key={shelf.length} className="count">{shelf.length}</span>
        </button>
      </nav>

      <main className="page">
        {error && <p className="error" role="alert">{error}</p>}
        {waking && (
          <p className="waking" role="status">
            Waking up the server… free hosting naps when no one is using it, so the first visit can take up to a minute.
          </p>
        )}

        {view === "home" && (
          <>
            <header className="hero">
              <p className="eyebrow">YOUR ROUTINE, MADE SIMPLE</p>
              <h1>Build your glow, one step at a time</h1>
              <p>Tap each step and pick what you own. We plan your week and keep clashing products apart.</p>
              {next && (
                <button className="primary" onClick={() => go(next.type)}>
                  {next === STEPS[0] ? "Start with face wash" : `Next: ${next.label.toLowerCase()}`}
                </button>
              )}
            </header>

            <section className="routine-progress" aria-label={`${completedSteps} of ${STEPS.length} routine steps completed`}>
              <div className="progress-copy">
                <span>Routine progress</span>
                <strong>{completedSteps} / {STEPS.length} steps</strong>
              </div>
              <div className="progress-track" aria-hidden="true">
                <span style={{ width: `${(completedSteps / STEPS.length) * 100}%` }} />
              </div>
              <p>{next ? `Next up: ${next.label}` : "Your routine is ready to plan."}</p>
            </section>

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

          </>
        )}

        {step && (
          <section className="picker">
            <button className="link back-link" onClick={() => go("home")}><span aria-hidden="true">←</span> Back to my routine</button>
            <p className="picker-kicker">Step {STEPS.indexOf(step) + 1} of {STEPS.length}</p>
            <h1>Which {step.label.toLowerCase()} do you use?</h1>
            <p>
              {step.many ? `Tap every ${step.single || step.label.toLowerCase()} you own, then press Done.` : "Tap the one you own."}
            </p>
            <div className="picker-actions">
              <button className="chip" onClick={() => skip(step)}>{step.skip}</button>
              {step.many && picks(step.type).length > 0 && (
                <button className="primary" onClick={() => go("home")}>Done ({picks(step.type).length})</button>
              )}
            </div>
            {(() => {
              const brands = [...new Set(products.filter((p) => p.type === step.type).map((p) => p.brand))].sort();
              return brands.length > 1 && (
                <div className="brands" role="group" aria-label="Filter by brand">
                  {["all", ...brands].map((b) => (
                    <button key={b} className={brand === b ? "chip on" : "chip"} aria-pressed={brand === b}
                      onClick={() => setBrand(b)}>
                      {b === "all" ? "All brands" : b}
                    </button>
                  ))}
                </div>
              );
            })()}
            <div className="shelf-grid">
              {products.filter((p) => p.type === step.type && (brand === "all" || p.brand === brand)).map((p) => (
                <ProductCard key={p.id} product={p} picked={shelf.includes(p.id)}
                  onPick={(bottle) => pick(step, p, bottle)} />
              ))}
              <button className="product other" onClick={() => setOtherFor(step)}>
                <span className="art"><Bottle type={step.type} /></span>
                <span className="name">My {(step.single || step.label).toLowerCase()} isn't here</span>
                <span className="brand">Paste its ingredient list and we'll add it</span>
              </button>
            </div>
          </section>
        )}

        {view === "week" && (routine ? (
          <>
            <button className="link" onClick={() => go("home")}>Change my products</button>
            <Results routine={routine} shelf={shelf} customs={customs} level={level} />
          </>
        ) : (
          <section className="week-empty">
            <h1>Your week</h1>
            <p>{shelf.length
              ? "Your shelf is ready. Build your week to see it here."
              : "Pick your products on Home first, then build your week."}</p>
            {shelf.length > 0
              ? <button className="primary" disabled={loading} onClick={build}>{loading ? "Building your week…" : "Build my week"}</button>
              : <button className="primary" onClick={() => go("home")}>Go to Home</button>}
          </section>
        ))}

        {view === "how" && (
          <section className="how">
            <h1>How SkinSync works</h1>
            <ol className="how-steps">
              <li><strong>You pick what you own.</strong> One step at a time, or skip a step.</li>
              <li><strong>Fixed rules check every pair.</strong> Each rule links to its source below. No AI decides anything here.</li>
              <li><strong>We plan your week.</strong> Clashing products go on different days or times, and strong ones are limited for beginners.</li>
              <li><strong>AI only explains.</strong> Tap "Explain my week" for the plan in simple words.</li>
            </ol>
            {rules && <RulesPanel rules={rules} open />}
          </section>
        )}

        <footer>
          SkinSync is a planning aid based on general published guidance. It is not medical advice.
          Patch test new products and see a dermatologist for skin conditions.
        </footer>
      </main>

      {otherFor && (
        <OtherForm step={otherFor} ingredients={ingredients}
          onAdd={(data) => addCustom(otherFor, data)} onClose={() => setOtherFor(null)} />
      )}

      {bagOpen && (
        <div className="scrim" onClick={() => setBagOpen(false)}>
          <aside className="bag-panel" role="dialog" aria-modal="true" aria-label="Your shelf"
            onClick={(e) => e.stopPropagation()}>
            <div className="bag-head">
              <h2>Your shelf ({shelf.length})</h2>
              <button className="link" onClick={() => setBagOpen(false)} autoFocus>Close</button>
            </div>
            {!shelf.length && <p className="muted">Nothing yet. Pick products step by step on Home.</p>}
            {STEPS.map((s) => {
              const items = picks(s.type);
              if (!items.length && !skipped.includes(s.type)) return null;
              return (
                <div key={s.type} className="bag-group">
                  <h3>{s.label}</h3>
                  {items.length ? items.map((p) => (
                    <div key={p.id} className="bag-item">
                      <Bottle type={p.type} />
                      <span><span className="brand">{p.brand}</span>{p.name}</span>
                      <button className="remove" onClick={() => remove(p.id)} aria-label={`Remove ${p.name}`}>Remove</button>
                    </div>
                  )) : <p className="muted">Skipped</p>}
                </div>
              );
            })}
            {shelf.length > 0 && (
              <button className="primary" disabled={loading}
                onClick={() => { setBagOpen(false); build(); }}>
                {loading ? "Building your week…" : "Build my week"}
              </button>
            )}
          </aside>
        </div>
      )}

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
      {product.custom && product.activeNames?.length > 0 && (
        <span className="strengths">{product.activeNames.map((s) => <span key={s}>{s}</span>)}</span>
      )}
      {product.note?.includes("2026-12-24") && <span className="product-note">Formula checked on brand site; compare with your pack.</span>}
      <span className="price">{product.custom ? "Added by you" : product.price_inr == null ? "Price unavailable" : `₹${product.price_inr}`}</span>
      {picked && <span className="tick">On your shelf</span>}
    </button>
  );
}
