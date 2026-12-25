import { useState } from "react";
import { createPortal } from "react-dom";
import { explainRoutine } from "./api.js";
import Bottle from "./Bottle.jsx";
import { STEPS } from "./steps.js";

// "cleanser" -> "Face wash": people scan a routine by step, not by ingredient.
const STEP_NAME = Object.fromEntries(STEPS.map((s) => [s.type, s.single
  ? s.single[0].toUpperCase() + s.single.slice(1) : s.label]));
const stepName = (type) => STEP_NAME[type] || type;
const DAY_NAMES = { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday",
  Fri: "Friday", Sat: "Saturday", Sun: "Sunday" };
// JavaScript's getDay() is 0 = Sunday; the plan's week starts on Monday.
const todayIndex = () => (new Date().getDay() + 6) % 7;

// Plain-text week for WhatsApp or notes.
function weekAsText(days, warnings) {
  const line = (s, i) => `  ${i + 1}. ${stepName(s.type)}: ${s.brand} ${s.name}`;
  return ["My SkinSync week 💗", ...days.map((d) => [
    "", `${DAY_NAMES[d.day]}`,
    " Morning:", ...(d.am.length ? d.am.map(line) : ["  Nothing"]),
    " Night:", ...(d.pm.length ? d.pm.map(line) : ["  Nothing"]),
  ].join("\n")), ...(warnings.length ? ["", "Important notes:", ...warnings.map((w) => `- ${w}`)] : [])].join("\n");
}

export default function Results({ routine, shelf, customs, level }) {
  return (
    <>
      <h1 className="center">Your week</h1>
      <Warnings items={routine.warnings} duplicates={routine.duplicate_active_warnings || []} />
      <WeekGrid days={routine.days} plan={routine.plan} warnings={routine.warnings} />
      <PrintWeek days={routine.days} warnings={routine.warnings} />
      <Explain shelf={shelf} customs={customs} level={level} />
      <Plan plan={routine.plan} />
      <Conflicts conflicts={routine.conflicts} />
    </>
  );
}

function Warnings({ items, duplicates }) {
  const [expanded, setExpanded] = useState(false);
  if (!items.length) return null;
  const duplicateMessages = new Set(duplicates.map((item) => item.message));
  const otherWarnings = items.filter((item) => !duplicateMessages.has(item));
  const groups = new Map();
  duplicates.forEach((item) => item.ingredients.forEach((ingredient) => {
    if (!groups.has(ingredient)) groups.set(ingredient, []);
    groups.get(ingredient).push(item);
  }));
  const ingredients = [...groups.keys()];
  return (
    <section className="warnings" aria-label="Routine warnings">
      {otherWarnings.map((w) => <p key={w}>⚠ {w}</p>)}
      {duplicates.length > 0 && (
        <details className="duplicate-warnings" onToggle={(event) => setExpanded(event.currentTarget.open)}>
          <summary>
            <span className="duplicate-title">Repeated ingredients <span className="duplicate-count">{duplicates.length} product {duplicates.length === 1 ? "pair" : "pairs"}</span></span>
            <span className="duplicate-summary">{ingredients.slice(0, 3).join(", ")}{ingredients.length > 3 ? ` and ${ingredients.length - 3} more` : ""}</span>
            <span className="duplicate-toggle">{expanded ? "Hide details" : "View products & times"}</span>
          </summary>
          <div className="duplicate-content">
            <p className="duplicate-intro">Repeated ingredients aren't necessarily incompatible. Check product directions and concentrations.</p>
            {ingredients.map((ingredient) => <DuplicateGroup key={ingredient} ingredient={ingredient} items={groups.get(ingredient)} />)}
          </div>
        </details>
      )}
    </section>
  );
}

function DuplicateGroup({ ingredient, items }) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? items : items.slice(0, 5);
  return (
    <details className="duplicate-group">
      <summary><strong>{ingredient}</strong><span>{items.length} product {items.length === 1 ? "pair" : "pairs"}</span></summary>
      <div className="duplicate-group-content">
        {visible.map((item) => (
          <article className="duplicate-item" key={item.message}>
            <span className="duplicate-times">{item.overlaps.join(" · ")}</span>
            <ul>{item.products.map((product, index) => <li key={index}>{product}</li>)}</ul>
          </article>
        ))}
        {items.length > 5 && <button className="duplicate-more" onClick={() => setShowAll(!showAll)}>
          {showAll ? "Show fewer pairs" : `Show all ${items.length} pairs`}
        </button>}
      </div>
    </details>
  );
}

// One day at a time keeps the screen calm. Opens on today; dots mark busier days.
function WeekGrid({ days, plan, warnings }) {
  const [index, setIndex] = useState(todayIndex);
  const [copied, setCopied] = useState(false);
  const day = days[index] || days[0];
  const usual = Math.min(...days.map((d) => d.am.length + d.pm.length));
  // Products used only on some days get a small "Mon · Wed · Fri" tag.
  const someDays = Object.fromEntries(plan
    .filter((p) => p.days.length > 0 && p.days.length < 7)
    .map((p) => [p.product_id, p.days.join(" · ")]));

  async function copy() {
    try {
      await navigator.clipboard.writeText(weekAsText(days, warnings));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="week">
      <div className="week-tools">
        <button className="tool-btn" onClick={() => window.print()}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z" /></svg>
          Print / PDF
        </button>
        <button className="tool-btn" onClick={copy}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 9h11v11H9zM5 15H4V4h11v1" /></svg>
          {copied ? "Copied!" : "Copy for WhatsApp"}
        </button>
      </div>
      <div className="day-tabs" role="group" aria-label="Day of the week">
        {days.map((d, i) => (
          <button key={d.day} className={i === index ? "chip on" : "chip"} aria-pressed={i === index}
            onClick={() => setIndex(i)}>
            {i === todayIndex() ? "Today" : d.day}
            {d.am.length + d.pm.length > usual && <span className="dot" aria-label="has extra products" />}
          </button>
        ))}
      </div>
      <h2 className="day-name">{DAY_NAMES[day.day]}</h2>
      <div className="day">
        <Slot title="Morning" tone="am" steps={day.am} someDays={someDays} />
        <Slot title="Night" tone="pm" steps={day.pm} someDays={someDays} />
      </div>
      <p className="source">A dot means that day has an extra product. Apply in the order shown.</p>
    </section>
  );
}

function Slot({ title, tone, steps, someDays }) {
  return (
    <div className={`slot ${tone}`}>
      <h3>{title}</h3>
      {steps.length ? (
        <ol className="steps">
          {steps.map((s) => (
            <li key={s.product_id} className="step-row">
              <Bottle type={s.type} />
              <div>
                <p className="step-name">
                  {stepName(s.type)}
                  {someDays[s.product_id] && <span className="tag">{someDays[s.product_id]}</span>}
                </p>
                <p className="step-product"><span className="brand">{s.brand}</span> {s.name}</p>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted">Nothing</p>
      )}
    </div>
  );
}

// Only visible when printing: the whole week and its warnings.
function PrintWeek({ days, warnings }) {
  const cell = (steps) => steps.length
    ? <ol>{steps.map((s) => <li key={s.product_id}><strong>{stepName(s.type)}</strong> {s.brand} {s.name}</li>)}</ol>
    : "—";
  // Rendered straight into <body>, so print CSS can hide the whole app and keep only this.
  return createPortal(
    <section className="print-week" aria-hidden="true">
      <h1>My SkinSync week</h1>
      <table>
        <thead><tr><th>Day</th><th>Morning</th><th>Night</th></tr></thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}><th>{DAY_NAMES[d.day]}</th><td>{cell(d.am)}</td><td>{cell(d.pm)}</td></tr>
          ))}
        </tbody>
      </table>
      {warnings.length > 0 && <><h2>Important notes</h2><ul>{warnings.map((warning, i) => <li key={i}>{warning}</li>)}</ul></>}
      <p>Apply in the order listed. Sunscreen every morning. Made with SkinSync · not medical advice.</p>
    </section>,
    document.body,
  );
}

// A1: asks the server for a simple-words explanation of the plan on screen.
// Shown as a short summary, a few points and a "heads up" box, not one long paragraph.
function Explain({ shelf, customs, level }) {
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function ask() {
    setBusy(true);
    setFailed(false);
    try {
      setResult(await explainRoutine(shelf, customs, level));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const s = result?.sections || (result && { summary: result.explanation, points: [], heads_up: [] });

  return (
    <section className="explain">
      {!result && (
        <button className="secondary" onClick={ask} disabled={busy}>
          {busy ? "Reading your week…" : "Explain my week in simple words"}
        </button>
      )}
      {failed && <p className="error">Could not get an explanation. Try again.</p>}
      {s && (
        <article className="explain-card">
          <p className="explain-eyebrow">Your week, simply</p>
          <p className="explain-summary">{s.summary}</p>
          {s.points.length > 0 && (
            <ul className="explain-points">
              {s.points.map((p) => <li key={p}>{p}</li>)}
            </ul>
          )}
          {s.heads_up.length > 0 && (
            <div className="heads-up">
              <p className="heads-up-title">Heads up</p>
              <ul>{s.heads_up.map((h) => <li key={h}>{h}</li>)}</ul>
            </div>
          )}
          <p className="source">
            {result.source === "ai"
              ? "Written by AI from your plan. The plan itself comes from fixed rules, not AI."
              : "Standard explanation, written from your plan."}
          </p>
        </article>
      )}
    </section>
  );
}

function Plan({ plan }) {
  return (
    <details>
      <summary>Why each product is where it is</summary>
      <table>
        <thead>
          <tr><th>Product</th><th>When</th><th>Why</th></tr>
        </thead>
        <tbody>
          {plan.map((p) => (
            <tr key={p.product_id}>
              <td>{p.name}</td>
              <td>{p.slots.join(" + ") || "Not used"}{p.days.length === 7 ? ", daily" : p.days.length ? `, ${p.days.join(" ")}` : ""}</td>
              <td>{p.reasons.join(". ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

function Conflicts({ conflicts }) {
  return (
    <details>
      <summary>Conflicts found ({conflicts.length})</summary>
      {!conflicts.length && <p className="muted">No conflicts found by the rules checked. This does not guarantee compatibility.</p>}
      {conflicts.map((c) => (
        <article key={c.rule_id + c.product_a + c.product_b} className={`conflict ${c.severity}`}>
          <h3>
            <span className="badge">{c.type === "myth" ? "myth" : c.severity}</span>
            {c.product_a_name} + {c.product_b_name}
          </h3>
          <p>{c.explanation}</p>
          {c.resolved_how && <p><strong>What SkinSync did:</strong> {c.resolved_how}</p>}
          <p className="source">
            Rule {c.rule_id} · Source:{" "}
            <a href={c.source_url} target="_blank" rel="noreferrer">{c.source_title}</a>
          </p>
        </article>
      ))}
    </details>
  );
}

export function RulesPanel({ rules, open = false }) {
  return (
    <details className="rules" open={open}>
      <summary>How SkinSync decides (all {rules.conflicts.length + rules.timing.length} rules and their sources)</summary>
      <table>
        <thead>
          <tr><th>Rule</th><th>Applies to</th><th>What it says</th><th>Source</th></tr>
        </thead>
        <tbody>
          {rules.conflicts.map((r) => (
            <tr key={r.id}>
              <td>{r.id}</td>
              <td>{r.family_a.replace("_", " ")} + {r.family_b.replace("_", " ")}</td>
              <td>{r.explanation}</td>
              <td><a href={r.source_url} target="_blank" rel="noreferrer">{r.source_title}</a></td>
            </tr>
          ))}
          {rules.timing.map((r) => (
            <tr key={r.id}>
              <td>{r.id}</td>
              <td>{r.family.replace("_", " ")}</td>
              <td>{r.explanation}</td>
              <td><a href={r.source_url} target="_blank" rel="noreferrer">{r.source_title}</a></td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
