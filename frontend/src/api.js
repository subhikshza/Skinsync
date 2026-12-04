// All calls to the FastAPI server live here.
const BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

// Free hosting puts the server to sleep when nobody uses it; the first request
// after that can take up to a minute. Network errors and 502/503/504 mean
// "still waking up", so those are retried for about 90 seconds.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchWithWake(url, options) {
  const deadline = Date.now() + 90_000;
  for (;;) {
    try {
      const res = await fetch(url, options);
      if (![502, 503, 504].includes(res.status) || Date.now() > deadline) return res;
    } catch (err) {
      if (Date.now() > deadline) throw err;
    }
    await sleep(3000);
  }
}

async function request(path, options) {
  const res = await fetchWithWake(`${BASE}/api${path}`, options);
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
