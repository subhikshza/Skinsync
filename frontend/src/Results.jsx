import { useState } from "react";
import { explainRoutine } from "./api.js";

export default function Results({ routine, shelf, customs, level }) {
  return (
    <>
      <h1 className="center">Your week</h1>
      <Warnings items={routine.warnings} />
      <WeekGrid days={routine.days} />
      <Explain shelf={shelf} customs={customs} level={level} />
      <Plan plan={routine.plan} />
      <Conflicts conflicts={routine.conflicts} />
    </>
  );
}

function Warnings({ items }) {
  if (!items.length) return null;
  return (
    <section className="warnings" role="status">
      {items.map((w) => <p key={w}>⚠ {w}</p>)}
    </section>
  );
}

// One day at a time keeps the screen calm. Dots mark nights that differ.
function WeekGrid({ days }) {
  const [index, setIndex] = useState(0);
  const day = days[index] || days[0];
  const usual = Math.min(...days.map((d) => d.am.length + d.pm.length));

  return (
    <section>
      <div className="day-tabs" role="group" aria-label="Day of the week">
        {days.map((d, i) => (
          <button key={d.day} className={i === index ? "chip on" : "chip"} aria-pressed={i === index}
            onClick={() => setIndex(i)}>
            {d.day}
            {d.am.length + d.pm.length > usual && <span className="dot" aria-label="has extra products" />}
          </button>
        ))}
      </div>
      <div className="day">
        <Slot title="Morning" tone="am" steps={day.am} />
        <Slot title="Night" tone="pm" steps={day.pm} />
      </div>
      <p className="source">A dot means that day has an extra product.</p>
    </section>
  );
}

function Slot({ title, tone, steps }) {
  return (
    <div className={`slot ${tone}`}>
      <h3>{title}</h3>
      {steps.length ? (
        <ol>
          {steps.map((s) => (
            <li key={s.product_id} className={`step ${s.type}`}>
              <span className="brand">{s.brand}</span> {s.name}
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted">Nothing</p>
      )}
    </div>
  );
}

// A1: asks the server for a simple-words explanation of the plan on screen.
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

  return (
    <section className="explain">
      <button className="secondary" onClick={ask} disabled={busy}>
        {busy ? "Explaining…" : "Explain my week in simple words"}
      </button>
      {failed && <p className="error">Could not get an explanation. Try again.</p>}
      {result && (
        <div className="explanation">
          <p>{result.explanation}</p>
          <p className="source">
            {result.source === "ai"
              ? "Written by AI from the plan above. The plan itself comes from fixed rules, not AI."
              : "Standard explanation (AI is not available right now)."}
          </p>
        </div>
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
      {!conflicts.length && <p className="muted">None. These products can be used together.</p>}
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
