// Datos de ejemplo realistas (6 meses) y CSV de ejemplo estilo banco español.

import type { Account, FinanceState, ISODate, Loan, Profile, Transaction, TrainingGoal } from './types';
import { addDays, addMonths, daysInMonth, monthOf, parseISO, toISO } from './dates';
import { defaultCategories, ACCOUNT_COLORS } from './defaults';
import { categorizeLocal } from './categorize';
import { frenchPayment, amortizationSchedule } from './loans';
import { applyDetections } from './pipeline';
import { sha256Hex } from './normalize';

/** Generador pseudoaleatorio con semilla (mulberry32) para que la demo sea siempre igual. */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export async function buildDemoState(today: ISODate, profile?: Partial<Profile>): Promise<FinanceState> {
  const rand = rng(20261209);
  const between = (a: number, b: number) => r2(a + rand() * (b - a));
  const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];

  const categories = defaultCategories();
  const start = addMonths(today, -6).slice(0, 8) + '01'; // día 1 de hace 6 meses
  const now = new Date().toISOString();

  const bbva: Account = {
    id: 'demo-bbva', name: 'BBVA Nómina', bank: 'BBVA', initialBalance: 11500, initialBalanceDate: addDays(start, -1),
    currentBalance: null, currentBalanceDate: null, color: ACCOUNT_COLORS[0], importMapping: null, archived: false,
  };
  const revolut: Account = {
    id: 'demo-revolut', name: 'Revolut', bank: 'Revolut', initialBalance: 180, initialBalanceDate: addDays(start, -1),
    currentBalance: null, currentBalanceDate: null, color: ACCOUNT_COLORS[1], importMapping: null, archived: false,
  };

  const loanStart = (() => {
    const { y, m } = parseISO(addMonths(today, -14));
    return toISO(y, m, 5);
  })();
  const loan: Loan = {
    id: 'demo-loan-coche', name: 'Préstamo coche', lender: 'BBVA', principal: 15000, tin: 5.9, termMonths: 60,
    startDate: loanStart, monthlyPayment: frenchPayment(15000, 5.9, 60), prepayments: [], accountId: bbva.id, matchKeyword: 'PRESTAMO COCHE', createdAt: now,
  };

  const raw: Array<{ acc: Account; date: ISODate; desc: string; amount: number }> = [];
  const add = (acc: Account, date: ISODate, desc: string, amount: number) => {
    if (date >= start && date <= today) raw.push({ acc, date, desc, amount: r2(amount) });
  };
  const card = 'COMPRA TARJ. 5402XXXX7731';

  // Recorre mes a mes desde el inicio.
  for (let k = 0; k <= 6; k++) {
    const { y, m } = parseISO(addMonths(start, k));
    const dim = daysInMonth(y, m);
    const d = (day: number) => toISO(y, m, Math.min(day, dim));

    // Ingresos
    add(bbva, d(28), 'TRANSFERENCIA RECIBIDA NOMINA ACME SOLUCIONES SL', 2450);
    if (m === 6 || m === 12) add(bbva, d(20), 'TRANSFERENCIA RECIBIDA NOMINA PAGA EXTRA ACME SOLUCIONES SL', 2450);

    // Fijos (BBVA)
    add(bbva, d(1), 'RECIBO ALQUILER VIVIENDA C/ URIA 12', -850);
    add(bbva, d(5), 'ADEUDO PRESTAMO COCHE 0182-4471', -loan.monthlyPayment); // se sustituye abajo por el cuadro
    add(bbva, d(8), 'RECIBO ENDESA ENERGIA XXI', -between(38, 72));
    add(bbva, d(12), 'RECIBO NATURGY IBERIA GAS', -(m >= 10 || m <= 3 ? between(48, 70) : between(14, 22)));
    add(bbva, d(14), 'RECIBO MOVISTAR FIBRA Y MOVIL', -45.9);
    add(bbva, d(10), 'RECIBO MAPFRE SEGURO HOGAR', -18.5);
    add(bbva, d(2), 'BASIC FIT SPAIN CUOTA MENSUAL', -39);
    add(bbva, d(3), `${card} NETFLIX.COM`, monthOf(d(3)) === monthOf(today) ? -13.99 : -12.99);
    add(bbva, d(6), `${card} SPOTIFY P2B3C4`, -11.99);

    // Traspaso a Revolut
    add(bbva, d(2), 'TRASPASO A CUENTA PROPIA REVOLUT', -300);
    add(revolut, d(2), 'Top-up by BBVA', 300);

    // Supermercado semanal
    for (let w = 0; w < 5; w++) {
      const day = 1 + w * 7 + Math.floor(rand() * 3);
      if (day > dim) break;
      add(bbva, d(day), `${card} ${pick(['MERCADONA OVIEDO', 'LIDL SUPERMERCADOS OVIEDO', 'MERCADONA GIJON'])}`, -between(48, 96));
    }

    // Transporte
    add(bbva, d(9), `${card} REPSOL E.S. LA CORREDORIA`, -between(52, 66));
    add(bbva, d(23), `${card} REPSOL E.S. LUGONES`, -between(50, 64));
    if (rand() > 0.3) add(revolut, d(16), 'Renfe Viajeros', -between(18, 42));

    // Restaurantes y compras (Revolut)
    const meals = 4 + Math.floor(rand() * 3);
    for (let i = 0; i < meals; i++) {
      add(revolut, d(3 + Math.floor(rand() * 25)), pick(['Glovo', 'Bar El Paraguas', 'Sidrería Tierra Astur', 'Cafe Dindurra', 'Telepizza', 'Restaurante La Mallorquina']), -between(9, 38));
    }
    add(revolut, d(11 + Math.floor(rand() * 10)), 'Amazon.es', -between(15, 70));
    if (rand() > 0.5) add(revolut, d(25), 'Amazon.es', -between(12, 45));
    if (rand() > 0.4) add(bbva, d(19), `${card} FARMACIA LDA. GARCIA`, -between(8, 26));
    if (rand() > 0.5) add(revolut, d(21), 'Cinesa Los Prados', -between(14, 24));
  }

  // Un curso de Udemy hace ~3 meses.
  add(bbva, addMonths(today, -3), `${card} UDEMY ONLINE COURSES`, -14.99);
  // Gasto inusual este mes para el insight.
  add(revolut, addDays(today, -2), 'Restaurante Casa Gerardo', -126.4);
  // Dos movimientos dudosos para la bandeja "Revisar".
  add(bbva, addDays(today, -4), 'BIZUM ENVIADO A MARTA REGALO CUMPLE', -25);
  add(bbva, addMonths(today, -1), 'PAGO EN TPV 44718 COMERCIAL NORTE', -32.5);

  // Las cuotas del préstamo salen del cuadro de amortización (importe exacto).
  const schedule = amortizationSchedule(loan);
  const loanRows = raw.filter((x) => x.desc.startsWith('ADEUDO PRESTAMO COCHE'));
  for (const lr of loanRows) {
    const row = schedule.find((r) => monthOf(r.date) === monthOf(lr.date));
    if (row) {
      lr.date = row.date;
      lr.amount = -row.payment;
    }
  }

  const transactions: Transaction[] = [];
  let i = 0;
  for (const x of raw.sort((a, b) => a.date.localeCompare(b.date))) {
    const t: Transaction = {
      id: `demo-tx-${++i}`,
      accountId: x.acc.id,
      date: x.date,
      descriptionRaw: x.desc,
      bankCategory: null,
      merchant: '',
      amount: x.amount,
      balanceAfter: null,
      categoryId: null,
      categorizedBy: 'none',
      confidence: null,
      needsReview: false,
      isTransfer: false,
      isRecurring: false,
      loanId: null,
      importBatchId: null,
      source: 'demo',
      hash: await sha256Hex(`demo|${i}|${x.date}|${x.amount}|${x.desc}`),
      notes: null,
      createdAt: now,
    };
    const c = categorizeLocal(t, [], categories);
    Object.assign(t, c);
    if (c.categorizedBy === 'none') {
      // Simula la respuesta de la IA con baja confianza → "Revisar".
      t.categoryId = 'cat-otros';
      t.categorizedBy = 'ai';
      t.confidence = 0.55;
      t.needsReview = true;
    }
    transactions.push(t);
  }

  const goals: TrainingGoal[] = [
    { id: 'demo-goal-master', title: 'Máster en Data Science', price: 1200, targetDate: addMonths(today, 6), status: 'planned', url: null },
  ];

  const state: FinanceState = {
    profile: {
      displayName: 'Alex', emergencyMonths: 3, trainingPct: 0.2, trainingCarryMonths: 3, theme: 'system', onboarded: true,
      anthropicApiKey: null, createdAt: now, ...profile,
    },
    accounts: [bbva, revolut],
    categories,
    transactions,
    rules: [],
    importBatches: [],
    loans: [loan],
    payslips: [],
    goals,
  };
  applyDetections(state);
  return state;
}

/**
 * CSV de ejemplo estilo banco español: separador ";", decimales con coma, 2 líneas de basura
 * antes de la cabecera y unos 60 movimientos del último mes, del más reciente al más antiguo.
 */
export function sampleCsv(today: ISODate): string {
  const rand = rng(7);
  const between = (a: number, b: number) => r2(a + rand() * (b - a));
  const from = addDays(addMonths(today, -1), 1);
  const rows: Array<[ISODate, string, number]> = [];
  const push = (date: ISODate, desc: string, amt: number) => {
    if (date >= from && date <= today) rows.push([date, desc, r2(amt)]);
  };
  const card = 'COMPRA TARJ. 4940XXXX2210';
  for (let k = 0; k <= 1; k++) {
    const { y, m } = parseISO(addMonths(from, k));
    const d = (day: number) => toISO(y, m, Math.min(day, daysInMonth(y, m)));
    push(d(28), 'TRANSF. NOMINA RECIBIDA GLOBEX IBERICA SA', 2180);
    push(d(1), 'RECIBO ALQUILER PISO', -780);
    push(d(5), 'RECIBO IBERDROLA CLIENTES', -between(40, 70));
    push(d(7), 'RECIBO VODAFONE ESPANA', -38);
    push(d(4), `${card} SPOTIFY`, -11.99);
    push(d(9), `${card} DISNEY PLUS`, -9.99);
    push(d(15), 'RECIBO MUTUA MADRILEÑA SEGURO COCHE', -42.3);
  }
  const shops = [
    ['MERCADONA', 35, 90], ['LIDL', 20, 60], ['CARREFOUR EXPRESS', 8, 25], ['DIA', 6, 18],
    ['CEPSA ESTACION', 40, 65], ['GLOVO', 14, 32], ['BAR LA ESQUINA', 3, 12], ['AMAZON EU', 10, 60],
    ['ZARA', 25, 80], ['RENFE VIAJEROS', 12, 45], ['FARMACIA CENTRAL', 5, 25], ['DECATHLON', 15, 70],
    ['CAFETERIA LA PLAZA', 2.5, 7], ['PARKING CENTRO', 2, 9], ['UBER', 6, 18],
  ] as const;
  while (rows.length < 60) {
    const [name, a, b] = shops[Math.floor(rand() * shops.length)];
    push(addDays(from, Math.floor(rand() * 31)), `${card} ${name}`, -between(a, b));
  }
  push(addDays(today, -6), 'BIZUM RECIBIDO DE PABLO CENA', 18);
  push(addDays(today, -12), 'TRANSFERENCIA A CUENTA PROPIA AHORRO', -200);

  rows.sort((a, b) => b[0].localeCompare(a[0]));
  // Saldo corriente (de más antiguo a más reciente).
  let bal = 1850;
  const withBal = [...rows].reverse().map(([date, desc, amt]) => {
    bal = r2(bal + amt);
    return [date, desc, amt, bal] as const;
  }).reverse();

  const es = (n: number) => n.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  const lines = [
    `Movimientos de la cuenta;;;;`,
    `Fecha de exportación: ${dmy(today)};;;;`,
    `Fecha;Fecha valor;Concepto;Importe;Saldo`,
    ...withBal.map(([date, desc, amt, b]) => `${dmy(date)};${dmy(date)};${desc};${es(amt)};${es(b)}`),
  ];
  return lines.join('\r\n') + '\r\n';
}
