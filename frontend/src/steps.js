// The routine in layering order. Each step maps to a product "type" in products.json.
export const STEPS = [
  { type: "cleanser", label: "Face wash", plural: "face washes", skip: "I don't use a face wash" },
  { type: "toner", label: "Toner", plural: "toners", skip: "No toner for me" },
  { type: "serum", label: "Serum", plural: "serums", skip: "No serum for me", many: true },
  { type: "eye_cream", label: "Eye cream", plural: "eye creams", skip: "No eye cream" },
  { type: "moisturizer", label: "Moisturiser", plural: "moisturisers", skip: "No moisturiser for me" },
  { type: "sunscreen", label: "Sunscreen", plural: "sunscreens", skip: "No sunscreen yet" },
];

// Strengths exactly as printed in each product's name. Products not listed
// here do not state a percentage, so the card shows none (we never guess one).
export const STRENGTHS = {
  "minimalist-retinol-03-serum": ["0.3% retinol"],
  "minimalist-salicylic-lha-2-cleanser": ["2% salicylic + LHA"],
  "minimalist-niacinamide-10-serum": ["10% niacinamide"],
  "minimalist-vitamin-c-10-serum": ["10% vitamin C"],
  "minimalist-salicylic-acid-2-serum": ["2% salicylic acid"],
  "minimalist-glycolic-acid-8-toner": ["8% glycolic acid"],
  "minimalist-vitamin-b5-10-moisturizer": ["10% vitamin B5"],
  "minimalist-b12-oat-gentle-cleanser": ["6.5% oat extract"],
  "deconstruct-vitamin-c-10-serum": ["10% vitamin C", "0.5% ferulic acid"],
  "deconstruct-retinol-peptide-serum": ["0.2% retinol", "1% peptide"],
  "deconstruct-glycolic-acid-7-toner": ["7% glycolic acid"],
  "deconstruct-oil-control-serum": ["3% niacinamide", "2% salicylic acid"],
  "deconstruct-oil-free-moisturizer": ["3% NMF", "0.2% panthenol"],
  "dermaco-niacinamide-10-serum": ["10% niacinamide", "2% zinc PCA"],
  "dermaco-sali-cinamide-face-wash": ["2% salicylic acid"],
  "dermaco-benzoyl-peroxide-face-wash": ["2.5% benzoyl peroxide"],
  "dermaco-vitamin-c-15-serum": ["15% vitamin C"],
  "dermaco-hyaluronic-sunscreen-gel": ["1% hyaluronic acid"],
  "ordinary-niacinamide-10-zinc-1": ["10% niacinamide", "1% zinc"],
  "ordinary-glycolic-acid-7-toner": ["7% glycolic acid"],
  "dermdoc-4-niacinamide-uv-spf50": ["4% niacinamide", "SPF 50"],
  "minimalist-alpha-arbutin-2-serum": ["2% alpha arbutin"],
  "minimalist-vitamin-k-retinal-eye-cream": ["0.1% retinal", "3% caffeine"],
  "wishcare-213-nmf-water-gel": ["2% niacinamide", "1% zinc PCA", "3% NMF"],
};
