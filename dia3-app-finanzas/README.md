# Finanzas personales

Web app responsive que reúne tu dinero en un solo sitio: arrastras los CSV de tu banco y la app limpia, deduplica y categoriza los movimientos, y te dice cuánto ganas, en qué gastas, cuánto ahorras, cómo van tus préstamos y cuánto puedes invertir en formación sin tocar tu colchón.

El PRD completo está en [`docs/PRD.md`](docs/PRD.md).

## Qué hace

- **Importar:** arrastra o elige el CSV de tu banco. Detecta solo el formato, guarda la plantilla por cuenta, ignora duplicados y categoriza en directo: tus reglas → diccionario de comercios → categoría del banco → Claude.
- **Inicio:** patrimonio neto, cuánto puedes invertir en formación, métricas del mes, 6 meses de ingresos y gastos, top de categorías, insights y próximos cargos.
- **Movimientos:** buscador, filtros, bandeja «Revisar», cambio de categoría con creación de reglas, selección múltiple y alta manual.
- **Análisis:** gastos por categoría, fijos y suscripciones; nóminas y pagas extra; ahorro mes a mes y dónde has ahorrado.
- **Préstamos:** cuadro de amortización con amortizaciones anticipadas, intereses ahorrados y simulador.
- **Formación:** cuánto puedes invertir sin tocar tu colchón, con el desglose del cálculo y tus objetivos.
- **Ajustes:** cuentas, categorías, reglas, plantillas, preferencias, clave de Claude y exportar a CSV.
- **⌘K / Ctrl+K:** ir a cualquier pantalla o buscar un movimiento.

## Cómo arrancarla

Necesitas [Node.js](https://nodejs.org) 20 o superior.

```bash
cd dia3-app-finanzas
npm install
npm run dev
```

Se abre en `http://localhost:5173`. Pulsa **Probar con datos de ejemplo** para verla con 6 meses de datos.

## Decisiones de esta versión

- **Solo local:** los datos viven en el navegador (IndexedDB). Sin servidor ni login: el onboarding sustituye al registro.
- **IA:** la capa 3 de categorización usa la API de Claude con tu propia clave, guardada solo en tu navegador. Solo se envían concepto e importe.
- **Stack ligero:** React + Vite, CSS propio con el sistema de diseño del PRD e iconos Lucide (`react-icons/lu`). Sin Tailwind, shadcn ni librería de gráficos: menos dependencias y los gráficos finos se dibujan en SVG.
- **Fondo de formación:** el remanente no gastado tiene un tope (por defecto 3 meses de presupuesto), configurable en Ajustes.
- **Amortizaciones anticipadas:** cuentan como Ahorro/Inversión, no como gasto, porque reducen deuda y tu patrimonio no cambia. Las cuotas sí van a Préstamos.
- **Mes en curso:** las métricas se comparan con el mismo tramo del mes anterior (del día 1 a hoy), para que a mitad de mes no salgan variaciones engañosas.

## Plan por fases

| Fase | Contenido | Estado |
| --- | --- | --- |
| 1 | Núcleo de lógica en `src/lib` (funciones puras + tests) | ✅ |
| 2 | App Vite + React: sistema de diseño claro/oscuro, navegación (sidebar / tab bar), persistencia local, onboarding, datos de ejemplo, Inicio básico y Ajustes básicos | ✅ |
| 3 | Importación CSV: arrastrar a cualquier pantalla, mapeo con plantilla por cuenta, vista previa, deduplicación, categorización en directo (reglas → diccionario → categoría del banco → Claude) y resumen | ✅ |
| 4 | Inicio completo (selector de mes, gráfico de 6 meses, top de categorías) y Movimientos (buscador, filtros, bandeja «Revisar», cambio de categoría con regla, nueva categoría, selección múltiple, alta manual) | ✅ |
| 5 | Préstamos (tarjetas, historial de amortizaciones anticipadas, detección en movimientos, cuadro, simulador) y Formación (cifra, «¿Cómo se calcula?», objetivos, histórico, ajustes en vivo) | ✅ |
| 6 | Análisis (gastos con donut, fijos/variables y suscripciones; nóminas con bruto/IRPF/SS; ahorro), Ajustes completos (cuentas, categorías, reglas, plantillas, exportar CSV) y buscador ⌘K | ✅ |

## Núcleo de lógica (`src/lib`)

| Módulo | Qué hace |
| --- | --- |
| `types.ts` | Modelo de datos (equivalente a las tablas del PRD, sin `user_id`). |
| `csv.ts` | Parser de CSV bancarios: separador, codificación, filas basura, mapeo automático, importes y fechas. |
| `normalize.ts` | Normalización, hash SHA-256 para deduplicar y limpieza del nombre del comercio. |
| `dictionary.ts` | Diccionario de comercios españoles → categoría. |
| `categorize.ts` | Capas locales (reglas, diccionario y categoría del banco), respuesta de la IA y sugerencia de reglas. |
| `bankcategory.ts` | Traduce la categoría que exportan algunos bancos (ING…) a las de la app. |
| `ai.ts` | Categorización con Claude por lotes de 40 (tool use), con errores claros sin romper la importación. |
| `detect.ts` | Transferencias internas, cargos recurrentes y nóminas (con pagas extra). |
| `loans.ts` | Sistema francés, cuadro con amortizaciones anticipadas (reducir plazo o cuota), estado actual y simulador. |
| `finance.ts` | Resúmenes, patrimonio, fondo de formación, insights deterministas y datos del dashboard. |
| `movements.ts` | Filtros y agrupación de movimientos, cambio de categoría, reglas, alta manual y nuevas categorías. |
| `pipeline.ts` | De filas del CSV a movimientos: hash, deduplicación, categorización y detecciones. |
| `demo.ts` | 6 meses de datos de ejemplo y CSV de ejemplo estilo banco español. |

## Accesibilidad

Contraste AA en claro y oscuro, foco visible con el color de acento, navegación por teclado (incluida la paleta ⌘K), áreas táctiles de 44 px, `aria-label` en controles con icono, y nada depende solo del color: los importes llevan signo y las variaciones, flecha. Respeta `prefers-reduced-motion`.

## Tests

```bash
npm install
npm test
```

Cubren formatos de BBVA, Revolut, ING (con un CSV anonimizado en `tests/fixtures`), cargo/abono, Latin-1, CSV sin cabecera, préstamos, categorización, la importación completa del CSV de ejemplo (≥ 85 % autocategorizado y sin duplicados al reimportar) y los cálculos del dashboard con los datos de ejemplo.
