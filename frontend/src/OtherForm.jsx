import { useEffect, useState } from "react";
import { matchIngredients } from "./api.js";

// "My product isn't here": paste the ingredient list, check what we found, add it.
// Plain matching on the server finds known ingredients (typos included).
// Nothing is added until the user confirms.
export default function OtherForm({ step, ingredients, onAdd, onClose }) {
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [text, setText] = useState("");
  const [found, setFound] = useState(null);        // null until "Find actives" is pressed
  const [chosen, setChosen] = useState([]);        // ingredient ids the user keeps
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const close = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  async function find(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { matches } = await matchIngredients(text);
      setFound(matches);
      setChosen(matches.map((m) => m.id));
    } catch {
      setError("Could not check the list. Is the server running?");
    } finally {
      setBusy(false);
    }
  }

  const nameOf = (id) => ingredients.find((i) => i.id === id)?.name || id;
  const missed = ingredients.filter((i) => !chosen.includes(i.id) && i.family !== "none");

  function toggle(id) {
    setChosen(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  }

  function add() {
    onAdd({
      name: name.trim(), brand: brand.trim(), actives: chosen,
      activeNames: chosen.map(nameOf),
    });
  }

  return (
    <div className="scrim" onClick={onClose}>
      <aside className="bag-panel other-panel" role="dialog" aria-modal="true"
        aria-label={`Add your own ${(step.single || step.label).toLowerCase()}`} onClick={(e) => e.stopPropagation()}>
        <div className="bag-head">
          <h2>Add your {(step.single || step.label).toLowerCase()}</h2>
          <button className="link" onClick={onClose}>Close</button>
        </div>

        {found === null ? (
          <form onSubmit={find} className="other-form">
            <label>
              Product name
              <input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Jamun Active Acne Serum" autoFocus />
            </label>
            <label>
              Brand <span className="muted">(optional)</span>
              <input maxLength={40} value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="e.g. Plix" />
            </label>
            <label>
              Ingredient list
              <textarea required maxLength={5000} rows={7} value={text} onChange={(e) => setText(e.target.value)}
                placeholder="Aqua, Glycerin, Niacinamide, Salicylic Acid, …" />
            </label>
            <p className="hint">Copy it from the brand's website or the product page, or type it from the box.</p>
            {error && <p className="error">{error}</p>}
            <button className="primary" disabled={busy || !name.trim() || !text.trim()}>
              {busy ? "Checking…" : "Find actives"}
            </button>
          </form>
        ) : (
          <div className="other-form">
            <p><strong>{name}</strong>{brand && ` by ${brand}`}</p>
            {found.length ? (
              <>
                <p>We found these tracked ingredients. Untick anything that's wrong and add any we missed. Other ingredients and incomplete lists are not checked.</p>
                <ul className="found">
                  {found.map((m) => (
                    <li key={m.id}>
                      <label>
                        <input type="checkbox" checked={chosen.includes(m.id)} onChange={() => toggle(m.id)} />
                        {m.name}
                        {!m.exact && <span className="muted"> (read as "{m.found_as}")</span>}
                      </label>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>We couldn't identify any tracked ingredients. This does not mean the product is gentle or compatible. Check the full list and add any tracked ingredients we missed below. If none are confirmed, it will remain on your shelf but won't be scheduled.</p>
            )}
            {chosen.filter((id) => !found.some((m) => m.id === id)).map((id) => (
              <p key={id} className="added-by-hand">
                Added by you: {nameOf(id)} <button className="remove" onClick={() => toggle(id)}>Remove</button>
              </p>
            ))}
            <label>
              Did we miss an active?
              <select value="" onChange={(e) => e.target.value && toggle(e.target.value)}>
                <option value="">Choose one to add</option>
                {missed.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>
            </label>
            <button className="primary" onClick={add}>Add to my shelf</button>
            <button className="link" onClick={() => setFound(null)}>Back to the list</button>
          </div>
        )}
      </aside>
    </div>
  );
}
