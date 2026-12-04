// Simple original drawings, one shape per step. Colour comes from CSS.
const SHAPES = {
  cleanser: (
    <>
      <path className="body" d="M17 18h46l-6 78H23z" />
      <rect className="cap" x="25" y="97" width="30" height="16" rx="4" />
      <rect className="cap" x="17" y="12" width="46" height="7" rx="2" />
    </>
  ),
  toner: (
    <>
      <rect className="body" x="22" y="30" width="36" height="83" rx="8" />
      <rect className="cap" x="30" y="14" width="20" height="17" rx="3" />
    </>
  ),
  serum: (
    <>
      <rect className="body" x="18" y="55" width="44" height="58" rx="14" />
      <rect className="cap" x="29" y="40" width="22" height="16" rx="3" />
      <path className="cap" d="M33 40V20a7 7 0 0 1 14 0v20z" />
    </>
  ),
  treatment: (
    <>
      <rect className="body" x="20" y="52" width="40" height="61" rx="10" />
      <rect className="cap" x="30" y="34" width="20" height="19" rx="3" />
      <path className="cap" d="M36 34V22h20v6h-12v6z" />
    </>
  ),
  eye_cream: (
    <>
      <path className="body" d="M28 30h24l-3 64H31z" />
      <rect className="cap" x="32" y="95" width="16" height="18" rx="3" />
      <rect className="cap" x="28" y="25" width="24" height="6" rx="2" />
    </>
  ),
  moisturizer: (
    <>
      <rect className="body" x="8" y="70" width="64" height="43" rx="14" />
      <rect className="cap" x="11" y="54" width="58" height="17" rx="6" />
    </>
  ),
  sunscreen: (
    <>
      <path className="body" d="M22 22h36l5 70a8 8 0 0 1-8 9H25a8 8 0 0 1-8-9z" />
      <rect className="cap" x="27" y="101" width="26" height="12" rx="3" />
      <circle className="mark" cx="40" cy="58" r="10" />
    </>
  ),
};

export default function Bottle({ type }) {
  return (
    <svg className="bottle" viewBox="0 0 80 116" aria-hidden="true">
      {SHAPES[type] || SHAPES.toner}
    </svg>
  );
}
