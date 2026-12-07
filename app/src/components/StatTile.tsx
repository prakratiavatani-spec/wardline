// A summary number: tiny label with a coloured tick, then a big light numeral.
export function StatTile({ label, value, unit, tick, hint }: {
  label: string; value: string | number; unit?: string; tick: string; hint?: string
}) {
  return (
    <div className="card p-5">
      <span className="tick-label" style={{ ['--tick' as string]: tick }}>{label}</span>
      <div className="mt-3 flex items-baseline gap-1.5">
        <span className="numeral whitespace-nowrap text-[34px] sm:text-[44px]">{value}</span>
        {unit && <span className="text-sm text-ink-3">{unit}</span>}
      </div>
      {hint && <p className="mt-2 text-xs text-ink-3">{hint}</p>}
    </div>
  )
}
