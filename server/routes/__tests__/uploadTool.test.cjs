const express = require('express');
const request = require('supertest');

// The database layer is mocked, so nothing is read, staged or approved for real.
jest.mock('mssql/msnodesqlv8', () => ({}));
jest.mock('../../db/pool.cjs', () => ({ getPool: jest.fn() }));
jest.mock('../../services/ImportProcessor.cjs', () => ({
  getOperatorId: () => 'tester',
  approveBatches: jest.fn(),
  deleteBatch: jest.fn(),
}));

const { getPool } = require('../../db/pool.cjs');
const ImportProcessor = require('../../services/ImportProcessor.cjs');
const app = express();
app.use(express.json());
app.use('/api', require('../uploadTool.cjs'));

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

test('export needs at least one filter', async () => {
  const res = await request(app).post('/api/upload-tool/export').send({});
  expect(res.status).toBe(400);
  expect(getPool).not.toHaveBeenCalled();
});

test.each(['validate', 'preview', 'stage'])('import %s needs a file', async (step) => {
  const res = await request(app).post(`/api/upload-tool/import/${step}`);
  expect(res.status).toBe(400);
  expect(res.body.error).toBe('No file provided');
});

test('import validate only accepts .xlsx', async () => {
  const res = await request(app)
    .post('/api/upload-tool/import/validate')
    .attach('file', Buffer.from('a,b'), 'prices.csv');
  expect(res.status).toBe(400);
});

test.each([
  ['no batches', []],
  ['an unknown type', [{ batchId: '1', type: 'X' }]],
])('approve rejects %s', async (_name, batchRequests) => {
  const res = await request(app).post('/api/upload-tool/import/approve').send({ batchRequests });
  expect(res.status).toBe(400);
  expect(ImportProcessor.approveBatches).not.toHaveBeenCalled();
});

test('approve reports failure when any batch fails', async () => {
  ImportProcessor.approveBatches.mockResolvedValue([{ success: true }, { success: false }]);
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  const res = await request(app)
    .post('/api/upload-tool/import/approve')
    .send({ batchRequests: [{ batchId: '1', type: 'S' }, { batchId: '2', type: 'D' }] });
  expect(res.body.success).toBe(false);
});

test('delete rejects a batch id that is not a GUID', async () => {
  const res = await request(app).delete('/api/upload-tool/import/batch/123');
  expect(res.status).toBe(400);
  expect(ImportProcessor.deleteBatch).not.toHaveBeenCalled();
});
