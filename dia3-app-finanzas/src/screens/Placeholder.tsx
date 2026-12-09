import { Shell } from '../app/Shell';
import { href, type Route } from '../app/router';
import { Icon } from '../ui/Icon';

const INFO: Partial<Record<Route, { title: string; phase: number; text: string }>> = {
  importar: { title: 'Importar', phase: 3, text: 'Arrastrar CSV a cualquier pantalla, mapeo de columnas, vista previa y categorización en directo.' },
  movimientos: { title: 'Movimientos', phase: 4, text: 'Lista por días con buscador, filtros, edición en línea y bandeja «Revisar».' },
  prestamos: { title: 'Préstamos', phase: 5, text: 'Cuadro de amortización y simulador de amortización anticipada.' },
  formacion: { title: 'Formación', phase: 5, text: 'Cuánto puedes invertir este mes, con el desglose «¿Cómo se calcula?» y tus objetivos.' },
  analisis: { title: 'Análisis', phase: 6, text: 'Gastos por categoría, nóminas y ahorro.' },
};

export function Placeholder({ route }: { route: Route }) {
  const i = INFO[route] ?? { title: 'Próximamente', phase: 0, text: '' };
  return (
    <Shell route={route} title={i.title}>
      <div className="card empty fade-in">
        <h2>Llega en la fase {i.phase}</h2>
        <p>{i.text}</p>
      </div>
    </Shell>
  );
}

export function Plan() {
  return (
    <Shell route="plan" title="Plan">
      <div className="grid">
        <a className="card card-link row" href={href('prestamos')}>
          <span className="icon-circle" style={{ background: 'var(--fill)' }}><Icon name="landmark" size={18} /></span>
          <span style={{ flex: 1 }}><strong>Préstamos</strong><br /><span className="muted">Deuda, cuotas y amortización</span></span>
          <Icon name="chevron-right" className="muted" />
        </a>
        <a className="card card-link row" href={href('formacion')}>
          <span className="icon-circle" style={{ background: 'var(--fill)' }}><Icon name="graduation-cap" size={18} /></span>
          <span style={{ flex: 1 }}><strong>Formación</strong><br /><span className="muted">Cuánto puedes invertir en ti</span></span>
          <Icon name="chevron-right" className="muted" />
        </a>
      </div>
    </Shell>
  );
}
