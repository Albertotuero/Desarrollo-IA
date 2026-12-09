# PRD · App de finanzas personales

## 1. Resumen

Es una web app responsive (escritorio y móvil) que reúne todo el dinero personal en un solo sitio. Arrastras los CSV de tu banco y la app limpia, deduplica y categoriza los movimientos. A partir de ahí te enseña cuánto ganas (nóminas), en qué gastas, cuánto ahorras, cómo van tus préstamos y cuánto puedes invertir en formación sin poner en riesgo tu colchón. Tiene que ser sencilla, sobria, de estilo Apple, y entenderse en 5 segundos.

## 2. Problema

- Los movimientos están repartidos entre varios bancos con formatos de exportación distintos.
- Las apps bancarias no categorizan bien ni dan una visión global.
- La gente no sabe cuánto puede gastar en sí misma (formación) sin comprometer gastos fijos y deuda.
- Las hojas de cálculo funcionan, pero dan pereza y nadie las mantiene.

## 3. Objetivos

1. Pasar de un CSV a un dashboard útil en menos de 60 segundos.
2. Categorizar automáticamente al menos el 85 % de los movimientos (reglas + diccionario + IA).
3. Responder 5 preguntas de un vistazo: cuánto tengo, cuánto entra, cuánto sale y en qué, cuánto ahorro, cuánto puedo invertir en formación este mes.
4. Generar efecto wow en una demo en directo.

**No objetivos (MVP):** conexión bancaria automática (PSD2/open banking), inversiones o bolsa, multi-divisa, cuentas compartidas, app nativa, fiscalidad o declaración de la renta.

## 4. Usuario

- **Primario:** profesional de 25–55 años con nómina, 1–3 cuentas y algún préstamo, que quiere control sin complicarse.
- **Secundario (contexto de la práctica):** asistentes a una formación que ven cómo se construye y usa la app.

## 5. Funcionalidades

### F1. Autenticación y onboarding

- Registro e inicio de sesión con email y contraseña (Lovable Cloud Auth).
- Onboarding en 3 pasos:
  1. Nombre.
  2. Cuentas: nombre, banco, saldo actual y fecha.
  3. Preferencias: meses de colchón de emergencia (por defecto 3) y % del ahorro destinado a formación (por defecto 20 %).
- Botón destacado «Probar con datos de ejemplo», que carga 6 meses de datos realistas.
- **Criterio de aceptación:** un usuario nuevo llega al dashboard con datos en menos de 30 s.

### F2. Importación de CSV (funcionalidad estrella)

- Zona drag & drop global: se puede soltar un archivo en cualquier pantalla y aparece un overlay a pantalla completa. También hay botón «Importar».
- Parseo robusto:
  - Separador `;`, `,` o tabulador.
  - Codificación UTF-8 o Latin-1.
  - Decimal con coma y miles con punto.
  - Fechas `dd/mm/yyyy`, `dd-mm-yyyy` y `yyyy-mm-dd`.
  - Importe en una sola columna con signo o en dos columnas (cargo/abono).
  - Columna «Saldo» opcional.
  - Filas de cabecera basura al principio (habitual en bancos españoles).
- Mapeo de columnas con autodetección (fecha, concepto, importe, saldo). El usuario lo confirma una vez y se guarda como plantilla de esa cuenta.
- Vista previa de las 10 primeras filas, selección de la cuenta destino y resumen previo («142 movimientos · 3 duplicados se ignorarán»).
- Deduplicación por hash (cuenta + fecha + importe + concepto normalizado).
- Categorización animada en directo: barra de progreso y filas que pasan de «Sin categoría» a su categoría.
- Pantalla de resumen al terminar: ingresos, gastos, % categorizado y CTA «Revisar 7 movimientos dudosos».
- Si el CSV trae saldo, se actualiza el saldo de la cuenta con el del último movimiento.
- CSV de ejemplo descargable desde la propia app, para la demo.
- **Criterio de aceptación:** un CSV de BBVA, Santander, CaixaBank, ING o Revolut se importa sin editarlo a mano.

### F3. Categorización inteligente

Pipeline en 3 capas, en este orden:

1. Reglas del usuario («contiene X → categoría Y»).
2. Diccionario integrado de comercios españoles: Mercadona, Lidl, Carrefour, Netflix, Spotify, Repsol, Renfe, Endesa, Iberdrola, Movistar, Amazon, Udemy, Coursera, etc.
3. IA (Lovable AI) en lotes para el resto. Devuelve categoría, nombre de comercio limpio y confianza (0–1).

Además:

- Si la confianza es menor de 0,7, el movimiento va a una bandeja «Revisar».
- Al corregir una categoría se ofrece «¿Aplicar a todos los de "Mercadona" y crear regla?».
- Se detectan transferencias internas entre cuentas propias (mismo importe con signo contrario en ±2 días) y se excluyen de ingresos y gastos.

Categorías por defecto, editables (nombre, color, icono):

- **Gastos:** Vivienda, Suministros, Supermercado, Restaurantes, Transporte, Suscripciones, Salud, Ocio, Compras, Formación, Préstamos, Seguros, Impuestos y tasas, Otros.
- **Ingresos:** Nómina, Otros ingresos.
- **Especiales:** Transferencia interna, Ahorro/Inversión.

### F4. Movimientos

- Lista agrupada por día con buscador, filtros (cuenta, categoría, rango de fechas, ingreso o gasto, «Revisar») y totales del filtro.
- Edición en línea de la categoría. En móvil, al pulsar un movimiento se abre un bottom sheet.
- Alta manual de movimientos.
- Acciones masivas: recategorizar y eliminar.

### F5. Nóminas e ingresos

- Detección automática de nóminas: palabra clave NÓMINA/NOMINA/PAYROLL o ingreso recurrente mensual de un mismo pagador con importe ±15 %.
- Vista de nóminas con:
  - Último neto.
  - Media de 12 meses.
  - Variación respecto al mes anterior.
  - Gráfico de evolución.
  - Pagas extra detectadas.
- Campos opcionales por nómina: bruto, IRPF y Seguridad Social, introducidos a mano.

### F6. Gastos y costes

- Desglose mensual por categoría con barras horizontales, % del total y comparación con la media de 3 meses.
- Gastos fijos: detección de cargos recurrentes (mismo comercio, periodicidad ~mensual, importe ±10 %) con próxima fecha estimada. Incluye suscripciones y su total anual («Tus suscripciones te cuestan 384 €/año»).
- Distinción entre fijos y variables.

### F7. Ahorro

- Ahorro neto mensual = ingresos − gastos, sin contar transferencias internas.
- Tasa de ahorro = ahorro neto / ingresos.
- Gráfico de los últimos 6–12 meses, media y mejor mes.
- Categorías donde has gastado menos que tu media («Este mes has ahorrado 64 € en Restaurantes»).

### F8. Préstamos

Alta de préstamo con estos campos:

- Nombre y entidad.
- Capital inicial, TIN anual y plazo en meses.
- Fecha de inicio.
- Cuota (calculada, editable).
- Cuenta de cargo.
- Palabra clave para vincular los cargos.

Cálculo con sistema francés:

- `Cuota = P·i / (1 − (1+i)^−n)`, con `i = TIN/12`.
- Capital pendiente, intereses pagados y pendientes, fecha fin, % amortizado y tabla de amortización.

Otras funciones:

- Vinculación automática de los movimientos cuyo concepto contiene la palabra clave.
- Simulador de amortización anticipada: importe extra con dos opciones, reducir plazo o reducir cuota. Muestra el ahorro en intereses y la nueva fecha fin.
- Deuda total en el dashboard.

### F9. Fondo de formación

Fórmulas:

- **Colchón** = meses de colchón × media de gastos fijos mensuales (3 meses).
- **Comprometido hasta la próxima nómina** = gastos fijos y cuotas pendientes antes de la próxima nómina estimada.
- **Saldo libre** = saldo total − colchón − comprometido.
- **Presupuesto de formación del mes** = % configurado × media de ahorro neto de los últimos 3 meses (mínimo 0) + remanente acumulado de meses anteriores − gastado este mes en «Formación».
- **Disponible para formación** = min(presupuesto de formación, saldo libre), con mínimo 0.

En pantalla:

- Mensaje en lenguaje claro: «Este mes puedes invertir hasta 340 € en formación sin tocar tu colchón».
- Si es 0, el motivo («Tu saldo libre no cubre el colchón de 3 meses»).
- Lista de objetivos de formación (curso, precio, fecha deseada) con «alcanzable en N meses» y estado.
- Histórico de gasto en formación.

### F10. Dashboard (Inicio)

- Patrimonio neto (saldo de cuentas − deuda pendiente) en número grande con contador animado.
- 4 métricas del mes: ingresos, gastos, ahorro y tasa de ahorro, con variación frente al mes anterior.
- Tarjeta destacada «Disponible para formación».
- Flujo de los últimos 6 meses (barras de ingresos vs gastos).
- Top 5 categorías del mes.
- Próximos cargos (7 días).
- Saldo por cuenta.
- 3 insights deterministas, calculados por reglas y no generados por IA. Por ejemplo:
  - «Restaurantes +18 % vs tu media».
  - «Tu tasa de ahorro es la mejor en 6 meses».
  - «Netflix ha subido de 12,99 € a 13,99 €».
- Selector de mes.

### F11. Ajustes

- Cuentas (CRUD, saldo inicial).
- Categorías.
- Reglas.
- Plantillas de importación.
- Preferencias: colchón, % de formación y modo claro/oscuro/sistema.
- Exportar todos los movimientos a CSV.
- Borrar todos los datos.
- Cerrar sesión.

## 6. Modelo de datos (Lovable Cloud / Postgres)

Todas las tablas llevan `user_id uuid` con RLS `user_id = auth.uid()` en SELECT, INSERT, UPDATE y DELETE.

- **profiles:** id (= auth user), display_name, emergency_months int default 3, training_pct numeric default 0.20, theme text, onboarded bool, created_at.
- **accounts:** id, user_id, name, bank, initial_balance numeric(12,2), initial_balance_date date, current_balance numeric(12,2), color, import_mapping jsonb, archived bool.
- **categories:** id, user_id, name, kind (`'expense'|'income'|'transfer'|'saving'`), color, icon, is_fixed_default bool, sort_order.
- **transactions:** id, user_id, account_id, date, description_raw, merchant, amount numeric(12,2) (negativo = gasto), balance_after numeric null, category_id null, categorized_by (`'rule'|'dictionary'|'ai'|'user'|'none'`), confidence numeric null, needs_review bool, is_transfer bool, is_recurring bool, loan_id null, import_batch_id null, source (`'csv'|'manual'|'demo'`), hash text, notes, created_at. Clave única (user_id, hash). Índices en (user_id, date) y (user_id, category_id).
- **category_rules:** id, user_id, pattern text, match_type (`'contains'|'starts_with'|'equals'`), category_id, priority, created_at.
- **import_batches:** id, user_id, account_id, filename, rows_total, rows_imported, rows_duplicated, created_at.
- **loans:** id, user_id, name, lender, principal, tin numeric, term_months, start_date, monthly_payment, account_id, match_keyword, created_at.
- **payslips:** id, user_id, transaction_id, gross null, irpf null, social_security null, is_extra bool.
- **training_goals:** id, user_id, title, price, target_date null, status (`'planned'|'achieved'`), url null.

Edge Function `categorize-transactions`: recibe ids, envía a Lovable AI solo concepto, importe y lista de categorías, y devuelve JSON estructurado `{id, category, merchant, confidence}`. Procesa lotes de 40.

## 7. Navegación

- **Escritorio:** sidebar izquierda fija y estrecha con Inicio, Movimientos, Análisis, Préstamos, Formación y Ajustes. Importar es botón primario arriba. Comando ⌘K para buscar movimientos y navegar.
- **Móvil:** tab bar inferior con Inicio, Movimientos, Importar (central), Análisis y Plan (Préstamos + Formación). Las edits se hacen en bottom sheets y los detalles en pantallas con navegación «atrás».
- Análisis tiene 3 segmentos: Gastos · Ingresos y nóminas · Ahorro.

## 8. Diseño

- **Principios:** claridad, mucho aire, una cifra protagonista por pantalla, jerarquía tipográfica en lugar de decoración.
- **Tipografía:** stack del sistema (`-apple-system`, SF Pro) con Inter como fallback. Cifras con `tabular-nums`. Número héroe a 48–64 px con peso semibold y tracking negativo.
- **Color:**
  - Fondos `#F5F5F7` / tarjeta `#FFFFFF`; en oscuro `#000000` / `#1C1C1E`.
  - Texto `#1D1D1F`, secundario `#6E6E73`.
  - Acento único `#0071E3`.
  - Positivo `#248A3D`, negativo `#D70015`.
  - Categorías en una paleta apagada de 12 tonos.
- **Formas:** radio de 16 px en tarjetas y 10 px en inputs, bordes de 1 px muy sutiles y sombras casi inexistentes.
- **Movimiento:** 200–300 ms ease-out, springs en sheets, contadores animados, gráficos que se dibujan al entrar y skeletons en lugar de spinners. Respeta `prefers-reduced-motion`.
- **Prohibido (anti AI-slop):**
  - Gradientes morados o índigo y texto con gradiente.
  - Glassmorphism decorativo y blobs.
  - Emojis como iconos.
  - Badges «✨ AI-powered».
  - Ilustraciones 3D genéricas.
  - Más de un color de acento.
  - Tarjetas idénticas en rejilla sin jerarquía.
  - Copys grandilocuentes.
- **Copy:** español de España, tuteo, frases cortas y concretas. Números en formato `1.234,56 €`.

## 9. Requisitos no funcionales

- **Seguridad:** RLS en todas las tablas, la IA solo recibe concepto e importe y no se guardan IBAN.
- **Rendimiento:** importar 2.000 filas en menos de 10 s (sin contar la IA) y dashboard en menos de 1 s con 5.000 movimientos.
- **Accesibilidad:** contraste AA, navegación por teclado, áreas táctiles de al menos 44 px y nada que dependa solo del color (también signos e iconos).
- **Responsive:** de 360 px a 1.440 px o más, sin scroll horizontal.
- Estados vacíos útiles en cada pantalla, con CTA para importar o cargar el ejemplo.

## 10. Métricas de éxito

- Tiempo hasta el primer dashboard con datos: menos de 60 s.
- % de movimientos auto-categorizados: al menos 85 %.
- % de correcciones que generan regla: más del 50 %.
- Demo: ningún bug visible durante el flujo importar → dashboard → préstamo → formación.

## 11. Riesgos y mitigación

- **Formatos CSV raros:** mapeo manual siempre disponible y plantillas guardadas.
- **IA lenta o con errores:** las capas 1–2 primero, la IA en segundo plano y la bandeja «Revisar».
- **Cálculos discutibles (formación):** mostrar siempre el desglose de la fórmula en un «¿Cómo se calcula?».
- **Prompt único demasiado ambicioso:** priorizar en este orden: auth → datos → importación → dashboard → resto.

## 12. Guion de demo (3 minutos)

1. Registro y onboarding, con «Datos de ejemplo» como alternativa.
2. Descargar el CSV de ejemplo y arrastrarlo: se ve la categorización en directo.
3. Dashboard: patrimonio animado e insights.
4. Corregir una categoría y crear la regla.
5. Préstamo: simular una amortización anticipada de 2.000 €.
6. Formación: «puedes invertir 340 € este mes».
7. Pasar a móvil y modo oscuro.

---

# Anexo · Prompt para Lovable

Construye una web app de finanzas personales en español (España), responsive (escritorio y móvil), con estética tipo Apple: sobria, clara, mucho espacio en blanco y una cifra protagonista por pantalla. Usa Lovable Cloud para base de datos, autenticación y Edge Functions, y Lovable AI para la categorización. Stack: React + TypeScript + Tailwind + shadcn/ui + Recharts + Framer Motion + PapaParse + lucide-react. Usa componentes de 21st.dev (Magic) donde aporten calidad: dropzone de archivos, número animado, tab bar inferior, command palette, segmented control, bottom sheet y stat cards. Adáptalos SIEMPRE a mi sistema de diseño (sin traer sus colores ni gradientes).

## SISTEMA DE DISEÑO (obligatorio)

- **Fuente:** `font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", Inter, system-ui, sans-serif`. Todas las cifras con `font-variant-numeric: tabular-nums`.
- **Modo claro:** fondo `#F5F5F7`, tarjetas `#FFFFFF`, texto `#1D1D1F`, secundario `#6E6E73`, bordes `rgba(0,0,0,0.06)`.
- **Modo oscuro:** fondo `#000000`, tarjetas `#1C1C1E`, texto `#F5F5F7`, secundario `#98989D`, bordes `rgba(255,255,255,0.08)`. Selector claro/oscuro/sistema.
- **Un ÚNICO color de acento:** `#0071E3`. Positivo `#248A3D` (oscuro `#30D158`). Negativo `#D70015` (oscuro `#FF453A`).
- **Categorías:** paleta apagada de 12 tonos (azul pizarra, salvia, arena, terracota, malva, gris azulado, oliva, coral suave, teal, ocre, lavanda gris, piedra).
- **Radio** 16px en tarjetas, 10px en inputs y botones. Sombras casi nulas (como mucho `0 1px 2px rgba(0,0,0,0.04)`). Iconos lucide con stroke 1.5.
- **Jerarquía:** número héroe 56px semibold tracking -0.02em; títulos de sección 13px uppercase tracking 0.06em en color secundario; cuerpo 15px.
- **Movimiento:** transiciones 200–300ms ease-out; springs en sheets; contadores animados en cifras clave; gráficos que se dibujan al entrar; skeletons en vez de spinners; respeta `prefers-reduced-motion`.
- **PROHIBIDO:** gradientes morados o índigo, texto con gradiente, glassmorphism decorativo, blobs, emojis como iconos, badges "AI-powered" o "✨", ilustraciones 3D, más de un acento, rejillas de tarjetas iguales sin jerarquía, copys grandilocuentes, lorem ipsum.
- **Formato:** moneda "1.234,56 €" (Intl es-ES, EUR), fechas "12 nov", meses en español. Copy en tuteo, frases cortas y concretas.

## NAVEGACIÓN

- **Escritorio (≥1024px):** sidebar izquierda estrecha con el nombre "Finanzas personales" en texto, Inicio, Movimientos, Análisis, Préstamos, Formación y Ajustes; botón primario "Importar" arriba a la derecha; command palette ⌘K/Ctrl+K para navegar y buscar movimientos.
- **Móvil:** tab bar inferior con Inicio, Movimientos, Importar (botón central destacado), Análisis y Plan (contiene Préstamos y Formación). Ajustes desde el avatar arriba. Edición siempre en bottom sheets. Áreas táctiles ≥44px y safe-area inferior.
- Selector de mes global en la cabecera de Inicio y Análisis.

## BASE DE DATOS

Lovable Cloud, con RLS `user_id = auth.uid()` en TODAS las tablas para select/insert/update/delete.

- **profiles:** id (=auth.users.id), display_name, emergency_months int default 3, training_pct numeric default 0.20, theme text default 'system', onboarded bool default false, created_at.
- **accounts:** id, user_id, name, bank, initial_balance numeric(12,2), initial_balance_date date, current_balance numeric(12,2), color, import_mapping jsonb, archived bool default false.
- **categories:** id, user_id, name, kind (`'expense'|'income'|'transfer'|'saving'`), color, icon (nombre lucide), is_fixed_default bool, sort_order.
- **transactions:** id, user_id, account_id, date, description_raw, merchant, amount numeric(12,2) (negativo = gasto), balance_after numeric null, category_id null, categorized_by (`'rule'|'dictionary'|'ai'|'user'|'none'`), confidence numeric null, needs_review bool default false, is_transfer bool default false, is_recurring bool default false, loan_id null, import_batch_id null, source (`'csv'|'manual'|'demo'`), hash text, notes, created_at. UNIQUE(user_id, hash). Índices en (user_id, date) y (user_id, category_id).
- **category_rules:** id, user_id, pattern, match_type (`'contains'|'starts_with'|'equals'`), category_id, priority, created_at.
- **import_batches:** id, user_id, account_id, filename, rows_total, rows_imported, rows_duplicated, created_at.
- **loans:** id, user_id, name, lender, principal, tin numeric, term_months int, start_date, monthly_payment, account_id, match_keyword, created_at.
- **payslips:** id, user_id, transaction_id, gross null, irpf null, social_security null, is_extra bool.
- **training_goals:** id, user_id, title, price, target_date null, status (`'planned'|'achieved'`), url null.

Al registrarse se crean el profile y las categorías por defecto:

- **Gastos:** Vivienda, Suministros, Supermercado, Restaurantes, Transporte, Suscripciones, Salud, Ocio, Compras, Formación, Préstamos, Seguros, Impuestos y tasas, Otros.
- **Ingresos:** Nómina, Otros ingresos.
- **Especiales:** Transferencia interna (transfer), Ahorro/Inversión (saving).

Fijos por defecto: Vivienda, Suministros, Suscripciones, Préstamos, Seguros.

## AUTH Y ONBOARDING

- Email + contraseña. Pantalla de login minimalista: logo en texto, una frase ("Tu dinero, claro.") y el formulario. Nada más.
- Onboarding en 3 pasos con barra de progreso fina:
  1. tu nombre;
  2. tus cuentas (nombre, banco, saldo actual), puedes añadir varias;
  3. colchón de emergencia en meses (slider 0–12, por defecto 3) y % del ahorro para formación (slider 0–50 %, por defecto 20 %).
- En el paso 1, botón secundario muy visible: "Probar con datos de ejemplo".

Genera 6 meses de datos realistas con `source='demo'`:

- 2 cuentas: "BBVA Nómina" y "Revolut".
- Nómina de 2.450 € el día 28 y paga extra en junio y diciembre.
- Alquiler de 850 €.
- Luz/gas/teléfono variables.
- Supermercado semanal (Mercadona/Lidl).
- Restaurantes, gasolina Repsol, Renfe, Amazon.
- Netflix 13,99, Spotify 11,99, gimnasio 39.
- Un curso de Udemy.
- Préstamo de coche: 15.000 € al 5,9 % TIN a 60 meses, iniciado hace 14 meses, con sus cuotas.
- Transferencias internas entre cuentas.
- 1 objetivo de formación (Máster 1.200 €).

En Ajustes hay un botón "Borrar datos de ejemplo".

## IMPORTACIÓN CSV (la funcionalidad estrella, cuídala al máximo)

- Drag & drop GLOBAL: al arrastrar un archivo sobre cualquier pantalla aparece un overlay a pantalla completa con borde discontinuo animado y el texto "Suelta tu CSV". También botón "Importar" y la tab central en móvil (selector de archivo).
- Parseo robusto con PapaParse:
  - Autodetecta separador (`;` `,` tab) y codificación (UTF-8 o ISO-8859-1, reintentando si aparecen caracteres �).
  - Ignora filas basura antes de la cabecera real (busca la primera fila con algo parecido a fecha + importe).
  - Decimales con coma y miles con punto.
  - Fechas `dd/mm/yyyy`, `dd-mm-yyyy`, `yyyy-mm-dd`.
  - Importe en una columna con signo, o dos columnas cargo/abono.
  - Columna saldo opcional.
- Paso de mapeo: autodetecta columnas por nombre (fecha, f. valor, concepto, descripción, importe, cargo, abono, saldo) y muestra selects para corregir. Elige la cuenta destino. Guarda el mapeo en `accounts.import_mapping` para la próxima vez (si coincide, salta este paso).
- Vista previa de 10 filas ya interpretadas (fecha formateada, importe en color) y resumen: "142 movimientos · 3 duplicados se ignorarán".
- Deduplicación: `hash = sha256(account_id + fecha + importe + concepto normalizado en minúsculas, sin espacios dobles)`.
- Al confirmar: inserta, crea import_batch y lanza la categorización EN VIVO. Las filas aparecen en una lista que va actualizándose: el chip pasa de "Sin categoría" (gris) a su categoría con una transición suave, con barra de progreso y contador. Este momento debe sentirse mágico pero sobrio.
- Pantalla final: ingresos importados, gastos importados, % categorizado (número animado) y botones "Ver dashboard" y "Revisar N dudosos".
- Si hay columna saldo, actualiza `accounts.current_balance` con el saldo del movimiento más reciente.
- En la pantalla de importar y en estados vacíos: enlace "Descargar CSV de ejemplo". Genera en cliente un CSV estilo banco español (separador `;`, decimales con coma, cabecera con 2 líneas de basura, ~60 movimientos del último mes) para usarlo en demos.

## CATEGORIZACIÓN (en este orden)

1. Reglas del usuario (category_rules por prioridad).
2. Diccionario integrado de comercios en un archivo TS. Ejemplos:
   - mercadona, lidl, carrefour, dia, aldi, eroski, consum → Supermercado
   - netflix, spotify, hbo, disney, amazon prime, icloud, youtube premium, chatgpt → Suscripciones
   - repsol, cepsa, bp, galp, renfe, cabify, uber, bolt, metro, emt, parking → Transporte
   - endesa, iberdrola, naturgy, holaluz, movistar, vodafone, orange, digi, aguas → Suministros
   - udemy, coursera, platzi, domestika, linkedin learning → Formación
   - amazon, zara, el corte ingles, decathlon, ikea → Compras
   - glovo, just eat, uber eats, restaurante, bar, cafe → Restaurantes
   - farmacia, clinica, dentista, sanitas, adeslas → Salud
   - mapfre, axa, mutua, allianz, seguro → Seguros
   - aeat, hacienda, ayuntamiento, dgt → Impuestos y tasas
   - nomina, nómina, payroll → Nómina
   - alquiler, comunidad, hipoteca → Vivienda

   Limpia también el nombre del comercio (sin códigos, fechas ni "COMPRA TARJ.").
3. Lo que quede: Edge Function "categorize-transactions" que llama a Lovable AI (google/gemini-2.5-flash) en lotes de 40, enviando SOLO id, concepto e importe más la lista de categorías del usuario, y devolviendo JSON estructurado (tool calling) `{id, category_name, merchant, confidence}`. Si `confidence < 0.7` → `needs_review = true`. Maneja errores 429/402 mostrando un toast claro sin romper la importación.

Además:

- **Transferencias internas:** mismo importe con signo opuesto en cuentas distintas del usuario en ±2 días, o concepto con "traspaso"/"transferencia a cuenta propia" → `is_transfer = true` y categoría Transferencia interna. Se excluyen de ingresos y gastos.
- Al cambiar la categoría de un movimiento a mano, muestra un sheet: "¿Aplicar a los 12 movimientos de "Mercadona" y crear una regla?" [Solo este] [Aplicar y crear regla].
- **Recurrentes:** mismo merchant, ≥3 apariciones con intervalo de 25–35 días e importe ±10 % → `is_recurring = true`. Calcula la próxima fecha estimada.

## PANTALLAS

### INICIO

- Arriba, "Patrimonio neto" (suma de saldos − capital pendiente de préstamos) en número héroe con contador animado y debajo la variación del mes en pequeño.
- Fila de 4 métricas del mes seleccionado: Ingresos, Gastos, Ahorro y Tasa de ahorro, cada una con flecha y % frente al mes anterior.
- Tarjeta destacada "Disponible para formación" con la cifra grande, una barra fina de progreso y la frase: "Puedes invertir hasta X € este mes sin tocar tu colchón". Enlaza a Formación.
- Gráfico de barras de 6 meses: ingresos vs gastos (barras finas, sin rejilla pesada, tooltip limpio).
- Top 5 categorías del mes como barras horizontales con color de categoría, importe y %.
- Próximos cargos (7 días) desde los recurrentes y cuotas de préstamo.
- Saldo por cuenta.
- 3 insights DETERMINISTAS calculados por reglas (no IA), en una lista sobria con icono. Ejemplos:
  - Una categoría ±15 % frente a la media de 3 meses.
  - La mejor tasa de ahorro en 6 meses.
  - Una suscripción que ha subido de precio.
  - Un gasto inusual > 2x la media de su categoría.
- Estado vacío: ilustración NO; un texto, el botón Importar y "Probar con datos de ejemplo".

### MOVIMIENTOS

- Lista agrupada por día (cabecera con fecha y total del día) con buscador, filtros en chips (cuenta, categoría, fechas, ingresos/gastos, "Revisar") y total del filtro.
- Cada fila muestra icono de categoría en círculo de color suave, merchant, categoría en gris e importe alineado a la derecha (verde si positivo).
- Cambio de categoría en línea (popover en escritorio, sheet en móvil). Selección múltiple para recategorizar o borrar. Botón "+" para alta manual.
- Pestaña o filtro "Revisar" con badge numérico.

### ANÁLISIS (segmented control: Gastos · Ingresos y nóminas · Ahorro)

- **Gastos:**
  - Donut fino o barras por categoría.
  - Comparativa con la media de 3 meses.
  - Toggle fijos/variables.
  - Sección "Gastos fijos y suscripciones" con próxima fecha y "Tus suscripciones te cuestan X €/año".
- **Ingresos y nóminas:**
  - Nómina detectada (concepto con nómina/payroll o ingreso mensual recurrente del mismo pagador ±15 %).
  - Último neto, media de 12 meses y variación.
  - Gráfico de línea de evolución con las pagas extra marcadas.
  - Al tocar una nómina se pueden añadir bruto, IRPF y SS opcionales (tabla payslips).
- **Ahorro:**
  - Ahorro neto mensual y tasa de 6–12 meses.
  - Media y mejor mes.
  - "Dónde has ahorrado": categorías por debajo de su media con el importe ahorrado.

### PRÉSTAMOS

- Tarjeta por préstamo: anillo de progreso con el % amortizado, capital pendiente grande, cuota, TIN, fecha fin e intereses pagados y pendientes.
- Alta y edición en sheet con campos: nombre, entidad, capital, TIN %, plazo en meses, fecha de inicio, cuenta y palabra clave de cargo. La cuota se calcula automáticamente con el sistema francés: `cuota = P·i/(1−(1+i)^−n)`, `i = TIN/12/100`; editable.
- Detalle con tabla de amortización (mes, cuota, intereses, capital, pendiente), resaltando el mes actual, y lista de cargos vinculados (transacciones cuyo concepto contiene match_keyword → loan_id y categoría Préstamos).
- SIMULADOR de amortización anticipada: input de importe extra + segmented "Reducir plazo / Reducir cuota". Muestra en vivo, con números animados, el ahorro en intereses, la nueva fecha fin o la nueva cuota, y los meses ahorrados.
- Deuda total arriba.

### FORMACIÓN

Cálculo (con un desplegable "¿Cómo se calcula?" que muestra cada término con su valor):

- `gastos_fijos_medios` = media mensual de 3 meses de categorías fijas + cuotas de préstamos
- `colchón` = emergency_months × gastos_fijos_medios
- `comprometido` = cargos recurrentes y cuotas previstos antes de la próxima nómina estimada
- `saldo_libre` = saldo total de cuentas − colchón − comprometido
- `presupuesto` = training_pct × max(0, media de ahorro neto de 3 meses) + remanente no gastado de meses anteriores (desde el primer mes con datos) − gastado este mes en "Formación"
- `disponible` = max(0, min(presupuesto, saldo_libre))

En pantalla:

- Cifra héroe "Disponible este mes" y frase explicativa. Si es 0, explica el motivo en lenguaje claro (p. ej. "Tu saldo libre aún no cubre 3 meses de colchón").
- Objetivos de formación (título, precio, fecha opcional, url): progreso y "alcanzable en N meses" (precio / presupuesto mensual medio); marcar como conseguido.
- Histórico de gasto en Formación por mes.
- Sliders rápidos de colchón y % que recalculan en vivo.

### AJUSTES

- Perfil.
- Cuentas (CRUD, saldo inicial y fecha, color, archivar).
- Categorías (nombre, color, icono, fijo sí/no).
- Reglas (lista editable con su contador de coincidencias).
- Plantillas de importación.
- Preferencias (colchón, % formación, tema).
- Exportar movimientos a CSV.
- Borrar datos de ejemplo / borrar todos los datos (con confirmación).
- Cerrar sesión.

## LÓGICA GENERAL

- Ingresos y gastos excluyen siempre `is_transfer = true`.
- Saldo de cuenta = `current_balance` si viene de CSV con saldo; si no, `initial_balance` + suma de movimientos posteriores a `initial_balance_date`.
- Todos los cálculos en un módulo `lib/finance.ts` con funciones puras y tipadas.
- Datos con React Query, actualizaciones optimistas y toasts discretos (sonner) en la parte inferior.

## CALIDAD

- Responsive impecable de 360px a 1440px+, sin scroll horizontal. En escritorio, contenido con max-width ~1200px y rejilla de 12 columnas donde la tarjeta héroe ocupa más que el resto (jerarquía, no rejilla uniforme).
- Accesibilidad: contraste AA, foco visible con el acento, aria-labels y nada que dependa solo del color (usa signos + y −).
- Estados de carga con skeletons, estados vacíos con una frase útil y una acción, y errores en lenguaje humano.
- Prioridad si debes simplificar: auth → modelo de datos + RLS → datos de ejemplo → importación CSV + categorización → Inicio → Movimientos → Préstamos → Formación → Análisis → Ajustes. Todo debe funcionar de extremo a extremo; mejor menos adornos que algo roto.
