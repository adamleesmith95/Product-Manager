const mockConnect = jest.fn(() => Promise.resolve({}));
const mockConnectionPool = jest.fn(() => ({ connect: mockConnect }));
jest.mock('mssql/msnodesqlv8', () => ({ ConnectionPool: mockConnectionPool }));

const { getPool } = require('../pool.cjs');

test('passes the request timeout where the msnodesqlv8 driver reads it', async () => {
  await getPool();
  expect(mockConnectionPool.mock.calls[0][0].requestTimeout).toBe(60000);
});
