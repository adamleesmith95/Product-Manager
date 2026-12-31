const ExcelJS = require('exceljs');

jest.mock('mssql/msnodesqlv8', () => ({}));
jest.mock('../../db/pool.cjs', () => ({ getPool: jest.fn() }));

const ImportValidator = require('../ImportValidator.cjs');

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

async function workbook(...rows) {
  const book = new ExcelJS.Workbook();
  book.addWorksheet('Sheet1').addRows(rows);
  return book.xlsx.writeBuffer();
}

test.each([
  ['S', { master_pricing_season_code: '1' }],
  ['D', { effective_date: '2026-01-01' }],
  ['LS', { master_pricing_season_code: '1', location_code: '5' }],
  ['LD', { expiration_date: '2026-01-01', location_code: '5' }],
  ['ERROR', { location_code: '5' }],
])('detects pricing type %s', (type, row) => {
  expect(ImportValidator.detectPricingType(row)).toBe(type);
});

test('reads the text NULL in an exported file as blank', async () => {
  const headers = ImportValidator.REQUIRED_COLUMNS;
  const file = await workbook(headers, headers.map((h) => (h === 'PHC' ? '100' : 'NULL')));
  const { rows } = await ImportValidator.parseExcelFile(file);
  expect(rows[0]).toMatchObject({ product_header_code: '100', location_code: null });
});

test('rejects a file with the wrong columns', async () => {
  const file = await workbook(['PHC', 'Price']);
  await expect(ImportValidator.parseExcelFile(file)).rejects.toThrow('Invalid column count');
});
