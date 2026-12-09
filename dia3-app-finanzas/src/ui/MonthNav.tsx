import { addMonthKey } from '../lib/dates';
import { formatMonthLong } from '../lib/format';
import { Icon } from './Icon';

export function MonthNav({ month, min, max, onChange }: { month: string; min: string; max: string; onChange: (m: string) => void }) {
  return (
    <div className="month-nav" role="group" aria-label="Mes">
      <button className="icon-btn" disabled={month <= min} onClick={() => onChange(addMonthKey(month, -1))} aria-label="Mes anterior">
        <Icon name="chevron-left" />
      </button>
      <strong aria-live="polite">{formatMonthLong(month).replace(/^./, (c) => c.toUpperCase())}</strong>
      <button className="icon-btn" disabled={month >= max} onClick={() => onChange(addMonthKey(month, 1))} aria-label="Mes siguiente">
        <Icon name="chevron-right" />
      </button>
    </div>
  );
}

/** Mes por defecto: el actual si tiene movimientos; si no, el último con datos. */
export function defaultMonth(dates: string[], today: string): string {
  const cur = today.slice(0, 7);
  if (dates.some((d) => d.startsWith(cur))) return cur;
  const last = dates.reduce((m, d) => (d > m ? d : m), '');
  return last ? last.slice(0, 7) : cur;
}
