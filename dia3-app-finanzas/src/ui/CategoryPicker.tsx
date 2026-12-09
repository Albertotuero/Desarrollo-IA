import { useState } from 'react';
import type { Category, CategoryKind } from '../lib/types';
import { Icon } from './Icon';
import { Segmented } from './components';

const GROUPS: Array<{ kind: CategoryKind[]; title: string }> = [
  { kind: ['expense'], title: 'Gastos' },
  { kind: ['income'], title: 'Ingresos' },
  { kind: ['transfer', 'saving'], title: 'Especiales' },
];

/** Rejilla de categorías con opción de crear una nueva. */
export function CategoryPicker({ categories, value, onPick, onCreate, preferIncome }: {
  categories: Category[];
  value: string | null;
  onPick: (id: string) => void;
  onCreate: (name: string, kind: CategoryKind) => void;
  preferIncome?: boolean;
}) {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<CategoryKind>(preferIncome ? 'income' : 'expense');
  const groups = preferIncome ? [GROUPS[1], GROUPS[0], GROUPS[2]] : GROUPS;

  return (
    <div>
      {groups.map((g) => (
        <div key={g.title} style={{ marginBottom: 12 }}>
          <div className="label" style={{ marginBottom: 6 }}>{g.title}</div>
          <div className="cat-grid">
            {categories
              .filter((c) => g.kind.includes(c.kind))
              .sort((a, b) => a.sortOrder - b.sortOrder)
              .map((c) => (
                <button key={c.id} type="button" className="cat-option" aria-pressed={c.id === value} onClick={() => onPick(c.id)}>
                  <span className="icon-circle" style={{ background: `color-mix(in srgb, ${c.color} 16%, transparent)`, color: c.color, width: 28, height: 28 }}>
                    <Icon name={c.icon} size={15} />
                  </span>
                  <span className="ellipsis">{c.name}</span>
                  {c.id === value && <Icon name="check" size={16} className="cat-check" />}
                </button>
              ))}
          </div>
        </div>
      ))}
      {creating ? (
        <form
          className="new-cat"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) onCreate(name.trim(), kind);
          }}
        >
          <input className="input" autoFocus placeholder="Nombre de la categoría" aria-label="Nombre de la nueva categoría" value={name} onChange={(e) => setName(e.target.value)} />
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <Segmented<CategoryKind>
              label="Tipo"
              value={kind}
              onChange={setKind}
              options={[
                { value: 'expense', label: 'Gasto' },
                { value: 'income', label: 'Ingreso' },
                { value: 'saving', label: 'Ahorro' },
              ]}
            />
            <button className="btn btn-primary btn-sm" disabled={!name.trim()}>Crear y usar</button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCreating(true)}>
          <Icon name="plus" size={16} /> Nueva categoría
        </button>
      )}
    </div>
  );
}
