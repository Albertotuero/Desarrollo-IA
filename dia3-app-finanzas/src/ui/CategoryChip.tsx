import type { Category } from '../lib/types';
import { Icon } from './Icon';

/** Chip de categoría; sin categoría se muestra en gris. El icono y el texto evitan depender solo del color. */
export function CategoryChip({ category, review }: { category: Category | null | undefined; review?: boolean }) {
  if (!category) {
    return (
      <span className="chip chip-none">
        <Icon name="circle-dashed" size={14} />
        Sin categoría
      </span>
    );
  }
  return (
    <span className="chip" style={{ ['--c' as string]: category.color }}>
      <Icon name={category.icon} size={14} />
      {category.name}
      {review && <span className="chip-review" title="Revisar">?</span>}
    </span>
  );
}
