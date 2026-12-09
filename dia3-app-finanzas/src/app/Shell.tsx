import type { ReactNode } from 'react';
import { href, type Route } from './router';
import { Icon } from '../ui/Icon';
import { useFinance } from './store';
import { openPalette } from './CommandPalette';

const DESKTOP: Array<{ route: Route; label: string; icon: string }> = [
  { route: 'inicio', label: 'Inicio', icon: 'house' },
  { route: 'movimientos', label: 'Movimientos', icon: 'list' },
  { route: 'analisis', label: 'Análisis', icon: 'chart-pie' },
  { route: 'prestamos', label: 'Préstamos', icon: 'landmark' },
  { route: 'formacion', label: 'Formación', icon: 'graduation-cap' },
  { route: 'ajustes', label: 'Ajustes', icon: 'settings' },
];

/** En móvil, "Plan" agrupa Préstamos y Formación. */
const planRoutes: Route[] = ['plan', 'prestamos', 'formacion'];

export function Shell({ route, title, actions, children }: { route: Route; title: string; actions?: ReactNode; children: ReactNode }) {
  const { state } = useFinance();
  const initial = (state.profile.displayName || '?').trim().charAt(0).toUpperCase();
  const current = (r: Route) => (r === route ? 'page' : undefined);

  return (
    <div className="app">
      <aside className="sidebar" aria-label="Navegación principal">
        <div className="brand">Finanzas personales</div>
        <button className="nav-search" onClick={openPalette}>
          <Icon name="search" size={18} />
          <span>Buscar</span>
          <kbd>⌘K</kbd>
        </button>
        <nav className="nav">
          {DESKTOP.map((i) => (
            <a key={i.route} className="nav-item" href={href(i.route)} aria-current={current(i.route)}>
              <Icon name={i.icon} />
              {i.label}
            </a>
          ))}
        </nav>
        <div className="sidebar-foot muted">
          Tus datos se guardan solo en este navegador.
        </div>
      </aside>

      <main className="main" id="contenido">
        <header className="topbar">
          <h1 className="page-title">{title}</h1>
          <div className="row">
            {actions}
            <a className="btn btn-primary desktop-only" href={href('importar')}>
              <Icon name="upload" size={18} />
              Importar
            </a>
            <a className="avatar mobile-only" href={href('ajustes')} aria-label="Ajustes">
              {initial}
            </a>
          </div>
        </header>
        {children}
      </main>

      <nav className="tabbar" aria-label="Navegación">
        <a className="tab" href={href('inicio')} aria-current={current('inicio')}>
          <Icon name="house" size={22} />
          Inicio
        </a>
        <a className="tab" href={href('movimientos')} aria-current={current('movimientos')}>
          <Icon name="list" size={22} />
          Movimientos
        </a>
        <a className="tab tab-import" href={href('importar')} aria-current={current('importar')} aria-label="Importar CSV">
          <span className="fab">
            <Icon name="plus" size={24} />
          </span>
        </a>
        <a className="tab" href={href('analisis')} aria-current={current('analisis')}>
          <Icon name="chart-pie" size={22} />
          Análisis
        </a>
        <a className="tab" href={href('plan')} aria-current={planRoutes.includes(route) ? 'page' : undefined}>
          <Icon name="grid" size={22} />
          Plan
        </a>
      </nav>
    </div>
  );
}
