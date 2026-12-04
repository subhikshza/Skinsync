// All calls to the FastAPI server live here.
const BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

async function request(path, options) {
  const res = await fetch(`${BASE}/api${path}`, options);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail ? JSON.stringify(body.detail) : `Request failed (${res.status})`);
  }
  return res.json();
}

const post = (path, body) =>
  request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

export const getProducts = () => request("/products");
export const getRules = () => request("/rules");
// The shelf holds catalogue ids and user-added ("custom-...") ids.
// Catalogue products are sent by id; user-added ones are sent in full,
// because only the browser knows them.
function shelfBody(shelf, customs, level) {
  return {
    product_ids: shelf.filter((id) => !id.startsWith("custom-")),
    custom_products: customs
      .filter((c) => shelf.includes(c.id))
      .map(({ id, name, brand, type, actives }) => ({ id, name, brand, type, actives })),
    level,
  };
}

export const explainRoutine = (shelf, customs, level) =>
  post("/routines/explain", shelfBody(shelf, customs, level));
export const generateRoutine = (shelf, customs, level) =>
  post("/routines/generate", shelfBody(shelf, customs, level));
export const matchIngredients = (text) => post("/ingredients/match", { text });
export const getIngredients = () => request("/ingredients");
