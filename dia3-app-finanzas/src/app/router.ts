import { useEffect, useState } from 'react';

// Router mínimo por hash (#inicio). Sin dependencias; funciona como archivo y dentro de un iframe.

export type Route = 'inicio' | 'movimientos' | 'analisis' | 'prestamos' | 'formacion' | 'ajustes' | 'plan' | 'importar';

const ROUTES: Route[] = ['inicio', 'movimientos', 'analisis', 'prestamos', 'formacion', 'ajustes', 'plan', 'importar'];

function parse(): { route: Route; params: URLSearchParams } {
  const [path, query] = window.location.hash.replace(/^#\/?/, '').split('?');
  const route = (ROUTES as string[]).includes(path) ? (path as Route) : 'inicio';
  return { route, params: new URLSearchParams(query ?? '') };
}

export function useRoute() {
  const [r, setR] = useState(parse);
  useEffect(() => {
    const on = () => {
      setR(parse());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return r;
}

export const href = (route: Route, params?: Record<string, string>) =>
  `#${route}${params ? '?' + new URLSearchParams(params).toString() : ''}`;

export const navigate = (route: Route, params?: Record<string, string>) => {
  window.location.hash = href(route, params).slice(1);
};
