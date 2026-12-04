interface BadgeProps {
  label: string;
  color?: 'emerald' | 'sky' | 'amber' | 'rose' | 'slate';
}

const colorMap: Record<string, string> = {
  emerald: 'bg-primary-50 text-primary-700 border-primary-100',
  sky:     'bg-sky-50 text-sky-700 border-sky-100',
  amber:   'bg-amber-50 text-amber-700 border-amber-100',
  rose:    'bg-rose-50 text-rose-600 border-rose-100',
  slate:   'bg-slate-100 text-slate-600 border-slate-200',
};

const posMap: Record<string, { label: string; color: string }> = {
  noun:       { label: 'n.',   color: 'emerald' },
  verb:       { label: 'v.',   color: 'sky' },
  adjective:  { label: 'adj.', color: 'amber' },
  adverb:     { label: 'adv.', color: 'amber' },
  phrase:     { label: 'phr.', color: 'slate' },
};

export function PosBadge({ pos }: { pos?: string | null }) {
  if (!pos) return null;
  const cfg = posMap[pos.toLowerCase()] ?? { label: pos, color: 'slate' };
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-semibold border ${colorMap[cfg.color]} tabular`}>
      {cfg.label}
    </span>
  );
}

export function Badge({ label, color = 'slate' }: BadgeProps) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${colorMap[color]}`}>
      {label}
    </span>
  );
}
