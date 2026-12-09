import { useStore } from './app/store';
import { useRoute } from './app/router';
import { useTheme } from './app/theme';
import { Onboarding } from './screens/Onboarding';
import { Inicio } from './screens/Inicio';
import { Ajustes } from './screens/Ajustes';
import { Placeholder, Plan } from './screens/Placeholder';
import { Skeleton } from './ui/components';
import { ImportProvider } from './app/importContext';
import { Importar } from './screens/Importar';
import { Movimientos } from './screens/Movimientos';
import { Prestamos } from './screens/Prestamos';
import { Formacion } from './screens/Formacion';
import { Analisis } from './screens/Analisis';
import { CommandPalette } from './app/CommandPalette';

export function App() {
  const { state, ready } = useStore();
  const { route } = useRoute();
  useTheme(state?.profile.theme);

  if (!ready) {
    return (
      <div className="main" aria-busy="true" aria-label="Cargando">
        <Skeleton h={32} w={180} />
        <div style={{ height: 24 }} />
        <Skeleton h={140} />
      </div>
    );
  }
  if (!state?.profile.onboarded) return <Onboarding />;

  return (
    <ImportProvider enabled>
      <Screen route={route} />
      <CommandPalette />
    </ImportProvider>
  );
}

function Screen({ route }: { route: ReturnType<typeof useRoute>['route'] }) {
  switch (route) {
    case 'inicio':
      return <Inicio />;
    case 'importar':
      return <Importar />;
    case 'movimientos':
      return <Movimientos />;
    case 'prestamos':
      return <Prestamos />;
    case 'formacion':
      return <Formacion />;
    case 'analisis':
      return <Analisis />;
    case 'ajustes':
      return <Ajustes />;
    case 'plan':
      return <Plan />;
    default:
      return <Placeholder route={route} />;
  }
}
