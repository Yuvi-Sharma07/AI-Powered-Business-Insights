import { Check } from 'lucide-react';

// Signature: an accountant's red margin tick beside flagged figures.
export default function Tick({ label }) {
  return (
    <span className="tick" role="img" aria-label={label} title={label}>
      <Check />
    </span>
  );
}
