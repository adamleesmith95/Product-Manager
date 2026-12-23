// Read-only accounting lookups for the Manage Products for Sale Accounting tab.
const express = require('express');
const sql = require('mssql/msnodesqlv8');
const { getPool } = require('../../db/pool.cjs');

const router = express.Router();

const PREFIXES = [
  'earned',
  'unearned',
  'override_discount_earned',
  'override_discount_unearned',
  'override_commission_earned',
  'override_commission_unearned',
];
const SEGMENT_COLUMNS = PREFIXES.flatMap((p) => [1, 2, 3, 4].map((n) => `h.${p}_segment${n}`)).join(',\n        ');

/** GET /api/products/:phc/accounting */
router.get('/products/:phc/accounting', async (req, res, next) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('phc', sql.VarChar(18), req.params.phc)
      .query(`
        SELECT
          h.sale_location_code,
          ISNULL(s.description, '') AS sale_location,
          h.product_code,
          ISNULL(p.description, '') AS product,
          h.revenue_location_code,
          ISNULL(r.description, '') AS revenue_location,
          ${SEGMENT_COLUMNS},
          h.operator_id,
          CONVERT(varchar(10), h.update_date, 101) AS update_date
        FROM dbo.s_product_header_location h
        LEFT JOIN dbo.s_location s ON s.location_code = h.sale_location_code
        LEFT JOIN dbo.s_product p ON p.product_code = h.product_code
        LEFT JOIN dbo.s_location r ON r.location_code = h.revenue_location_code
        WHERE h.product_header_code = @phc
        ORDER BY s.display_order, p.display_order
      `);
    res.json({ rows: result.recordset });
  } catch (err) {
    next(err);
  }
});

/** GET /api/products/:phc/revenue-locations — sp_s_ProcProductHeader function 35, in the PHC's currency */
router.get('/products/:phc/revenue-locations', async (req, res, next) => {
  try {
    const pool = await getPool();
    const header = await pool.request()
      .input('phc', sql.VarChar(18), req.params.phc)
      .query('SELECT CurrencyCode FROM dbo.s_product_header WHERE product_header_code = @phc');
    const currency = header.recordset[0]?.CurrencyCode || -1;

    const result = await pool.request()
      .input('Function_Code', sql.SmallInt, 35)
      .input('CurrencyCode', sql.SmallInt, currency)
      .execute('sp_s_ProcProductHeader');
    res.json({
      rows: result.recordset.map((r) => ({ code: r.revenue_location_code, description: r.Description })),
    });
  } catch (err) {
    next(err);
  }
});

/** GET /api/accounting/defaults — sp_s_ProcProductHeader function 57 */
router.get('/accounting/defaults', async (req, res, next) => {
  try {
    const revenueLocationCode = Number(req.query.revenueLocationCode);
    const productCode = String(req.query.productCode ?? '');
    if (!Number.isInteger(revenueLocationCode) || !productCode) {
      return res.status(400).json({ error: 'revenueLocationCode and productCode are required' });
    }
    const pool = await getPool();
    const result = await pool.request()
      .input('Function_Code', sql.SmallInt, 57)
      .input('Product_Code', sql.VarChar(18), productCode)
      .input('Revenue_Location_Code', sql.SmallInt, revenueLocationCode)
      .execute('sp_s_ProcProductHeader');
    const row = result.recordset[0] ?? {};
    const pick = (prefix) => [1, 2, 3, 4].map((n) => row[`${prefix}${n}`] ?? '');
    res.json({ earned: pick('Default_Earned_Segment'), unearned: pick('Default_UnEarned_Segment') });
  } catch (err) {
    next(err);
  }
});

/** POST /api/accounting/validate — read-only check through sp_pos_validateaccount */
router.post('/accounting/validate', async (req, res, next) => {
  try {
    const { entries } = req.body;
    const valid =
      Array.isArray(entries) &&
      entries.length <= 10 &&
      entries.every((e) => Array.isArray(e.segments) && e.segments.length === 4);
    if (!valid) return res.status(400).json({ error: 'entries must be a list of 4-segment accounts' });

    const pool = await getPool();
    const invalid = [];
    for (const entry of entries) {
      const request = pool.request().input('function_code', sql.SmallInt, 1);
      entry.segments.forEach((value, i) => request.input(`segment${i + 1}`, sql.VarChar(16), String(value ?? '')));
      const result = await request.execute('sp_pos_validateaccount');
      if (result.recordset[0]?.code !== 0) invalid.push(String(entry.label ?? ''));
    }
    res.json({ invalid });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
