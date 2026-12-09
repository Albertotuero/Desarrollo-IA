import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeCsv, applyMapping, parseAmount, parseDate, latestBalance } from '../src/lib/csv';

const enc = (s: string) => new TextEncoder().encode(s);
const parse = (s: string | Uint8Array) => {
  const a = analyzeCsv(typeof s === 'string' ? enc(s) : s);
  assert.ok(a.mapping, 'debe detectar el mapeo');
  return { a, ...applyMapping(a.rows, a.dataStart, a.mapping!) };
};

test('parseAmount: formatos españoles e internacionales', () => {
  assert.equal(parseAmount('1.234,56'), 1234.56);
  assert.equal(parseAmount('-12,30'), -12.3);
  assert.equal(parseAmount('-12.30'), -12.3);
  assert.equal(parseAmount('1,234.56'), 1234.56);
  assert.equal(parseAmount('12,30-'), -12.3);
  assert.equal(parseAmount('(12,30)'), -12.3);
  assert.equal(parseAmount('1.234'), 1234);
  assert.equal(parseAmount('-1.234.567,89 €'), -1234567.89);
  assert.equal(parseAmount('+2.450,00'), 2450);
  assert.equal(parseAmount('EUR'), null);
  assert.equal(parseAmount('abc'), null);
});

test('parseDate: dd/mm/yyyy, dd-mm-yyyy, yyyy-mm-dd, con hora', () => {
  assert.equal(parseDate('09/12/2026'), '2026-12-09');
  assert.equal(parseDate('9-1-2026'), '2026-01-09');
  assert.equal(parseDate('2026-12-09'), '2026-12-09');
  assert.equal(parseDate('2026-12-09 14:31:02'), '2026-12-09');
  assert.equal(parseDate('09.12.26'), '2026-12-09');
  assert.equal(parseDate('31/02/2026'), null);
  assert.equal(parseDate('Concepto'), null);
});

test('BBVA: basura al principio, ";" y columnas extra', () => {
  const csv = [
    ';Últimos movimientos;;;;;;;',
    ';Cuenta: Cuenta Online;;;;;;;',
    ';;;;;;;;',
    'F.Valor;Fecha;Concepto;Movimiento;Importe;Divisa;Disponible;Divisa;Observaciones',
    '05/12/2026;05/12/2026;Mercadona;Pago con tarjeta;-45,30;EUR;1.954,70;EUR;',
    '04/12/2026;04/12/2026;Nómina Acme;Transferencia recibida;2.000,00;EUR;2.000,00;EUR;',
  ].join('\n');
  const { a, rows } = parse(csv);
  assert.equal(a.delimiter, ';');
  assert.equal(a.headers[2], 'Concepto');
  assert.equal(a.headers[a.mapping!.description], 'Concepto');
  assert.equal(a.headers[a.mapping!.amount!], 'Importe');
  assert.equal(a.headers[a.mapping!.balance!], 'Disponible');
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { line: rows[0].line, date: '2026-12-05', description: 'Mercadona', amount: -45.3, balance: 1954.7, bankCategory: null });
  assert.deepEqual(latestBalance(rows), { date: '2026-12-05', balance: 1954.7 });
});

test('Revolut: "," con decimales con punto y orden ascendente', () => {
  const csv = [
    'Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance',
    'CARD_PAYMENT,Current,2026-12-01 10:00:00,2026-12-02 09:00:00,Glovo,-23.50,0.00,EUR,COMPLETED,176.50',
    'TOPUP,Current,2026-12-02 11:00:00,2026-12-02 11:00:01,Top-up by *1234,300.00,0.00,EUR,COMPLETED,476.50',
  ].join('\n');
  const { a, rows } = parse(csv);
  assert.equal(a.delimiter, ',');
  assert.equal(a.headers[a.mapping!.date], 'Completed Date');
  assert.equal(rows[0].amount, -23.5);
  assert.equal(rows[1].amount, 300);
  assert.deepEqual(latestBalance(rows), { date: '2026-12-02', balance: 476.5 });
});

test('Cargo/abono en dos columnas y Latin-1', () => {
  const text = 'Fecha;Descripción;Cargo;Abono;Saldo\n01/12/2026;Recibo Endesa;54,20;;1.000,00\n02/12/2026;Devolución Amazon;;19,99;1.019,99\n';
  // Codifica en Latin-1 a mano.
  const bytes = Uint8Array.from([...text].map((c) => c.charCodeAt(0)));
  const { a, rows } = parse(bytes);
  assert.equal(a.encoding, 'latin-1');
  assert.equal(a.headers[1], 'Descripción');
  assert.equal(rows[0].amount, -54.2);
  assert.equal(rows[1].amount, 19.99);
});

test('ING: solo F. VALOR, importes con (€) y tabulador', () => {
  const csv = 'Número de cuenta:\tES00\nTitular:\tAlberto\n\nF. VALOR\tCATEGORÍA\tSUBCATEGORÍA\tDESCRIPCIÓN\tCOMENTARIO\tIMPORTE (€)\tSALDO (€)\n03/12/2026\tAlimentación\tSupermercado\tLidl Oviedo\t\t-32,10\t2.500,00\n';
  const { a, rows } = parse(csv);
  assert.equal(a.delimiter, '\t');
  assert.equal(a.headers[a.mapping!.description], 'DESCRIPCIÓN');
  assert.equal(rows[0].date, '2026-12-03');
  assert.equal(rows[0].amount, -32.1);
  assert.equal(rows[0].balance, 2500);
});

test('Sin cabecera: detecta columnas por contenido', () => {
  const csv = '05/12/2026;COMPRA MERCADONA;-45,30\n06/12/2026;RECIBO MOVISTAR;-38,00\n';
  const { rows } = parse(csv);
  assert.equal(rows.length, 2);
  assert.equal(rows[1].description, 'RECIBO MOVISTAR');
});

test('Comillas con separador dentro y pie de totales', () => {
  const csv = 'Fecha,Concepto,Importe\n01/12/2026,"Amazon, Inc.","-1.234,50"\nTotal,,"-1.234,50"\n';
  const { rows, errors } = parse(csv);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].description, 'Amazon, Inc.');
  assert.equal(rows[0].amount, -1234.5);
  assert.equal(errors.length, 0);
});

test('ING real (anonimizado): formato inglés, categoría del banco y saldo', async () => {
  const fs = await import('node:fs');
  const { categorizeLocal } = await import('../src/lib/categorize');
  const { defaultCategories } = await import('../src/lib/defaults');
  const { rows, a } = parse(new Uint8Array(fs.readFileSync(new URL('./fixtures/ing-ejemplo.csv', import.meta.url))));
  assert.equal(a.delimiter, ',');
  assert.equal(a.headerIndex, 3);
  assert.equal(rows.length, 15);
  assert.equal(rows.find((r) => r.description.startsWith('Nomina'))!.amount, 2850);
  assert.equal(rows.find((r) => r.description.startsWith('Amortización'))!.amount, -1000);
  assert.equal(rows[0].bankCategory, 'Educación y salud › Deporte y gimnasio');
  assert.deepEqual(latestBalance(rows), { date: '2026-11-30', balance: 2105.01 });
  const cats = defaultCategories();
  const res = rows.map((r) => categorizeLocal({ descriptionRaw: r.description, amount: r.amount, bankCategory: r.bankCategory }, [], cats));
  const auto = res.filter((r) => r.categorizedBy !== 'none').length;
  assert.ok(auto / rows.length >= 0.85, `auto ${auto}/${rows.length}`);
  const byDesc = (d: string) => res[rows.findIndex((r) => r.description.includes(d))];
  assert.equal(byDesc('CARREF').categoryId, 'cat-supermercado');
  assert.equal(byDesc('CARREF').merchant, 'Carrefour');
  assert.equal(byDesc('Traspaso emitido').categoryId, 'cat-transferencia-interna');
  assert.equal(byDesc('cuota de préstamo').categoryId, 'cat-prestamos');
  assert.equal(byDesc('PANADERIA').merchant, 'Panaderia la Espiga');
  assert.equal(byDesc('C.P. EJEMPLO').categoryId, 'cat-vivienda');
});
