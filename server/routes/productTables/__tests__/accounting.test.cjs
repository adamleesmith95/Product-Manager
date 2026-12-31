const express = require('express');
const request = require('supertest');

// No database connection is ever opened.
jest.mock('mssql/msnodesqlv8', () => ({ VarChar: () => 'VarChar', SmallInt: 'SmallInt' }));
jest.mock('../../../db/pool.cjs', () => ({ getPool: jest.fn() }));

const { getPool } = require('../../../db/pool.cjs');
const app = express();
app.use(express.json());
app.use('/api', require('../accounting.cjs'));

const account = (label) => ({ label, segments: ['1', '2', '3', ''] });

beforeEach(() => getPool.mockReset());

test('defaults needs both a revenue location and a product', async () => {
  const res = await request(app).get('/api/accounting/defaults?productCode=A');
  expect(res.status).toBe(400);
  expect(getPool).not.toHaveBeenCalled();
});

test.each([
  ['not a list', 'x'],
  ['wrong segment count', [{ segments: ['1'] }]],
  ['more than 10 accounts', Array(11).fill(account('Earned'))],
])('validate rejects entries that are %s', async (_name, entries) => {
  const res = await request(app).post('/api/accounting/validate').send({ entries });
  expect(res.status).toBe(400);
  expect(getPool).not.toHaveBeenCalled();
});

test('validate returns the labels of the accounts the procedure rejects', async () => {
  const execute = jest
    .fn()
    .mockResolvedValueOnce({ recordset: [{ code: 0 }] })
    .mockResolvedValueOnce({ recordset: [{ code: 1 }] });
  const sqlRequest = { input: () => sqlRequest, execute };
  getPool.mockResolvedValue({ request: () => sqlRequest });

  const res = await request(app)
    .post('/api/accounting/validate')
    .send({ entries: [account('Earned'), account('Unearned')] });

  expect(res.body).toEqual({ invalid: ['Unearned'] });
});
