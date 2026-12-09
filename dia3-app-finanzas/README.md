# Finanzas personales

Web app responsive que reúne tu dinero en un solo sitio: arrastras los CSV de tu banco y la app limpia, deduplica y categoriza los movimientos, y te dice cuánto ganas, en qué gastas, cuánto ahorras, cómo van tus préstamos y cuánto puedes invertir en formación sin tocar tu colchón.

El PRD completo está en [`docs/PRD.md`](docs/PRD.md).

## Decisiones de esta versión

- **Solo local:** los datos viven en el navegador (IndexedDB). Sin servidor ni login.
- **IA:** la capa 3 de categorización usa la API de Claude con tu propia clave, guardada solo en tu navegador. Solo se envían concepto e importe.

## Plan por fases

| Fase | Contenido | Estado |
| --- | --- | --- |
| 1 | Núcleo de lógica en `src/lib` (funciones puras + tests) | ✅ |
| 2 | Proyecto Vite + React + Tailwind + shadcn/ui, sistema de diseño, persistencia local, onboarding y datos de ejemplo | ⏳ |
| 3 | Importación CSV (drag & drop global, mapeo, vista previa, categorización en vivo) | |
| 4 | Inicio y Movimientos | |
| 5 | Préstamos y Formación | |
| 6 | Análisis y Ajustes | |
| 7 | Categorización con Claude, accesibilidad y pulido | |

## Núcleo de lógica (`src/lib`)

| Módulo | Qué hace |
| --- | --- |
| `types.ts` | Modelo de datos (equivalente a las tablas del PRD, sin `user_id`). |
| `csv.ts` | Parser de CSV bancarios: separador, codificación, filas basura, mapeo automático, importes y fechas. |
| `normalize.ts` | Normalización, hash SHA-256 para deduplicar y limpieza del nombre del comercio. |
| `dictionary.ts` | Diccionario de comercios españoles → categoría. |
| `categorize.ts` | Capas 1–2 (reglas y diccionario), respuesta de la IA y sugerencia de reglas. |
| `detect.ts` | Transferencias internas, cargos recurrentes y nóminas (con pagas extra). |
| `loans.ts` | Sistema francés, cuadro de amortización y simulador de amortización anticipada. |
| `finance.ts` | Resúmenes, patrimonio, fondo de formación, insights deterministas y datos del dashboard. |
| `pipeline.ts` | De filas del CSV a movimientos: hash, deduplicación, categorización y detecciones. |
| `demo.ts` | 6 meses de datos de ejemplo y CSV de ejemplo estilo banco español. |

## Tests

```bash
npm install
npm test
```

Cubren formatos de BBVA, Revolut, ING, cargo/abono, Latin-1, CSV sin cabecera, préstamos, categorización, la importación completa del CSV de ejemplo (≥ 85 % autocategorizado y sin duplicados al reimportar) y los cálculos del dashboard con los datos de ejemplo.
