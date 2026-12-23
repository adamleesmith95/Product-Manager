/* eslint-disable no-console */
const os = require('os');
const { v4: uuidv4 } = require('uuid');
const { getPool } = require('../db/pool.cjs');
const sql = require('mssql/msnodesqlv8');

// s_upload_process_flag: 0 = Unprocessed (staged, awaiting approval), 1 = Processing,
// 2 = Processed, 4 = Deleted (set by sp_upload_delete_pmut_batch).
const PROCESS_FLAG_STAGED = 0;

// Default the original UploadTool writes to approval_date on staged rows.
const APPROVAL_DATE_DEFAULT = new Date('1905-03-14');

// owner / operator_id columns and stored-procedure parameters are VARCHAR(16).
const OPERATOR_ID_MAX = 16;

// Max rows per INSERT: SQL Server allows 2100 parameters per request.
const ROWS_PER_INSERT = 90;

const toDate = (v) => {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  return v instanceof Date ? v : new Date(v);
};
const toText = (v) => (v === undefined || v === null ? '' : String(v).trim());
const toInt = (v) => {
  const t = toText(v);
  return t === '' || Number.isNaN(Number(t)) ? null : parseInt(t, 10);
};
const toIndicator = (v) => toText(v).charAt(0) || null;

// Staging-table column definitions. Names follow the actual s_upload_* tables,
// including their spelling quirks (discount_allocationInd, commision_allocation_ind).
const COMMON = (allocCols) => [
  { col: 'product_header_code', type: sql.VarChar, get: (r) => toText(r.product_header_code) },
  { col: 'product_header_description', type: sql.VarChar, get: (r) => toText(r.phc_description) },
  { col: 'display_order', type: sql.Int, get: (r) => toInt(r.display_order) },
  { col: 'display_category', type: sql.VarChar, get: (r) => toText(r.display_category_code) },
  { col: 'product_code', type: sql.VarChar, get: (r) => toText(r.product_component_code) },
  { col: 'product_description', type: sql.VarChar, get: (r) => toText(r.component_description) },
  { col: allocCols.price, type: sql.Char, get: (r) => toIndicator(r.price_allocation_indicator) },
  { col: allocCols.discount, type: sql.Char, get: (r) => toIndicator(r.discount_allocation_indicator) },
  { col: allocCols.commission, type: sql.Char, get: (r) => toIndicator(r.commission_allocation_indicator) },
  { col: 'price', type: sql.Decimal(19, 4), get: (r) => (toText(r.price) === '' ? null : Number(r.price)) },
  { col: 'product_header_active_ind', type: sql.Char, get: (r) => toIndicator(r.active_indicator) },
];

const STD_ALLOC = {
  price: 'price_allocation_ind',
  discount: 'discount_allocation_ind',
  commission: 'commission_allocation_ind',
};
const LOC_SEASON_ALLOC = {
  price: 'price_allocation_ind',
  discount: 'discount_allocationInd',
  commission: 'commision_allocation_ind',
};

const SEASON_COLS = [
  { col: 'master_season_description', type: sql.VarChar, get: (r) => toText(r.master_pricing_season_code) },
  { col: 'season_code', type: sql.Int, get: (r) => toInt(r.season_code) },
  { col: 'season_description', type: sql.VarChar, get: (r) => toText(r.season_description) },
];
const DATE_COLS = [
  { col: 'effective_date', type: sql.DateTime, get: (r) => toDate(r.effective_date) },
  { col: 'expiration_date', type: sql.DateTime, get: (r) => toDate(r.expiration_date) },
];
const LOCATION_COLS = [
  { col: 'location_code', type: sql.SmallInt, get: (r) => toInt(r.location_code) },
  { col: 'location_description', type: sql.VarChar, get: (r) => toText(r.location_description) },
];

const STAGING_DEFS = {
  S: { table: 's_upload_season_product_price', columns: [...COMMON(STD_ALLOC), ...SEASON_COLS] },
  D: { table: 's_upload_date_range_product_price', columns: [...COMMON(STD_ALLOC), ...DATE_COLS] },
  LS: {
    table: 's_upload_season_location_product_price',
    columns: [...COMMON(LOC_SEASON_ALLOC), ...SEASON_COLS, ...LOCATION_COLS],
  },
  LD: {
    table: 's_upload_date_range_location_product_price',
    columns: [...COMMON(STD_ALLOC), ...DATE_COLS, ...LOCATION_COLS],
  },
};

// Columns returned to the Staged Batches views, per type. The location-season table's
// misspelled allocation columns are aliased to the standard names.
const ALLOC = ['price_allocation_ind', 'discount_allocation_ind', 'commission_allocation_ind'];
const LOC_SEASON_ALLOC_SELECT = [
  'price_allocation_ind',
  'discount_allocationInd AS discount_allocation_ind',
  'commision_allocation_ind AS commission_allocation_ind',
];
const DETAIL_HEAD = ['product_header_code', 'product_header_description', 'display_order', 'display_category', 'product_code', 'product_description'];
const DETAIL_COLUMNS = {
  S: [...DETAIL_HEAD, 'master_season_description', 'season_code', 'season_description', 'price', 'product_header_active_ind', ...ALLOC],
  D: [...DETAIL_HEAD, 'effective_date', 'expiration_date', 'price', 'product_header_active_ind', ...ALLOC],
  LS: [...DETAIL_HEAD, 'master_season_description', 'season_code', 'season_description', 'location_code', 'location_description', 'price', 'product_header_active_ind', ...LOC_SEASON_ALLOC_SELECT],
  LD: [...DETAIL_HEAD, 'effective_date', 'expiration_date', 'location_code', 'location_description', 'price', 'product_header_active_ind', ...ALLOC],
};

/**
 * ImportProcessor
 * Stages import files and manages batches the same way the original UploadTool does:
 * rows go to the s_upload_* tables, batches are listed/approved/deleted through the
 * sp_upload_*_pmut_batch(es) stored procedures.
 */
class ImportProcessor {
  /**
   * Operator id logged as `owner` / `operator_id`: the Windows account running the
   * server (the original tool logs the Windows user), capped to the 16-char column.
   */
  static getOperatorId() {
    return os.userInfo().username.slice(0, OPERATOR_ID_MAX);
  }

  /**
   * Map pricing type to staging table name
   */
  static getTableName(type) {
    return STAGING_DEFS[type]?.table;
  }

  /**
   * Get display name for pricing type
   */
  static getTypeDisplayName(type) {
    const names = {
      'S': 'BY SEASON',
      'D': 'BY DATE-RANGE',
      'LS': 'BY SEASON+LOC',
      'LD': 'BY DATE+LOC',
    };
    return names[type];
  }

  /**
   * Stage records to database
   * Groups rows by type, creates one batch per type, inserts into the staging tables
   * inside a single transaction.
   */
  static async stageRecords(rows, typeMap, userId) {
    console.log('[ImportProcessor] Starting record staging');
    const pool = await getPool();
    const batchIds = {};
    const recordsPerType = { S: 0, D: 0, LS: 0, LD: 0 };
    const stagingDetails = [];

    const rowsByType = { S: [], D: [], LS: [], LD: [] };
    rows.forEach((row, idx) => {
      const type = typeMap[idx];
      if (rowsByType[type]) rowsByType[type].push(row);
    });

    const transaction = new sql.Transaction(pool);
    await transaction.begin();

    try {
      const now = new Date();

      for (const [type, typeRows] of Object.entries(rowsByType)) {
        if (typeRows.length === 0) continue;

        const batchId = uuidv4();
        batchIds[type] = batchId;
        recordsPerType[type] = typeRows.length;

        const { table, columns } = STAGING_DEFS[type];
        const insertColumns = [
          ...columns.map((c) => c.col),
          'owner',
          'update_date',
          'batch_id',
          'process_flag',
          'approval_date',
          'approval_owner_id',
        ];

        console.log(`[ImportProcessor] Staging ${typeRows.length} records for type ${type} (batch: ${batchId}, owner: ${userId})`);

        for (let start = 0; start < typeRows.length; start += ROWS_PER_INSERT) {
          const chunk = typeRows.slice(start, start + ROWS_PER_INSERT);
          const req = new sql.Request(transaction);
          const valuesList = [];

          chunk.forEach((row, i) => {
            const p = `r${i}`;
            const placeholders = [];

            columns.forEach((c, ci) => {
              req.input(`${p}_${ci}`, c.type, c.get(row));
              placeholders.push(`@${p}_${ci}`);
            });

            req.input(`${p}_owner`, sql.VarChar(OPERATOR_ID_MAX), userId);
            req.input(`${p}_updated`, sql.DateTime, now);
            req.input(`${p}_batch`, sql.UniqueIdentifier, batchId);
            req.input(`${p}_flag`, sql.Int, PROCESS_FLAG_STAGED);
            req.input(`${p}_apprDate`, sql.DateTime, APPROVAL_DATE_DEFAULT);
            req.input(`${p}_apprOwner`, sql.VarChar, 'NONE');
            placeholders.push(
              `@${p}_owner`, `@${p}_updated`, `@${p}_batch`, `@${p}_flag`, `@${p}_apprDate`, `@${p}_apprOwner`
            );

            valuesList.push(`(${placeholders.join(', ')})`);
          });

          await req.query(`INSERT INTO ${table} (${insertColumns.join(', ')}) VALUES ${valuesList.join(', ')}`);
        }

        stagingDetails.push({ type, batchId, recordCount: typeRows.length, tableName: table });
      }

      await transaction.commit();
      console.log('[ImportProcessor] Record staging complete');
      return { batchIds, recordsPerType, stagingDetails };
    } catch (err) {
      await transaction.rollback();
      console.error('[ImportProcessor] Staging error:', err.message);
      throw new Error(`Failed to stage records: ${err.message}`);
    }
  }

  /**
   * Query all pending batches across all 4 tables
   */
  static async queryPendingBatches() {
    console.log('[ImportProcessor] Querying pending batches');
    const pool = await getPool();
    const allBatches = [];

    try {
      for (const type of Object.keys(STAGING_DEFS)) {
        const tableName = ImportProcessor.getTableName(type);
        const displayName = ImportProcessor.getTypeDisplayName(type);

        const result = await pool.request()
          .input('flag', sql.Int, PROCESS_FLAG_STAGED)
          .query(`
            SELECT
              batch_id,
              owner,
              update_date,
              process_flag,
              COUNT(*) AS record_count
            FROM ${tableName}
            WHERE process_flag = @flag
            GROUP BY batch_id, owner, update_date, process_flag
          `);

        result.recordset.forEach((row) => {
          allBatches.push({
            batchId: row.batch_id,
            owner: row.owner,
            updatedDate: row.update_date,
            type,
            typeDisplay: displayName,
            recordCount: row.record_count,
            processFlag: row.process_flag,
          });
        });
      }

      allBatches.sort((a, b) => new Date(b.updatedDate) - new Date(a.updatedDate));

      console.log(`[ImportProcessor] Found ${allBatches.length} pending batches`);
      return allBatches;
    } catch (err) {
      console.error('[ImportProcessor] Query batches error:', err.message);
      throw new Error(`Failed to query batches: ${err.message}`);
    }
  }

  /**
   * Get detail rows for a specific batch
   */
  static async getDetailRows(batchId, type) {
    console.log(`[ImportProcessor] Fetching detail rows for batch ${batchId} (type: ${type})`);
    const pool = await getPool();

    try {
      const tableName = ImportProcessor.getTableName(type);
      const selectColumns = DETAIL_COLUMNS[type].join(', ');

      const result = await pool.request()
        .input('batchId', sql.UniqueIdentifier, batchId)
        .query(`
          SELECT ${selectColumns}
          FROM ${tableName}
          WHERE batch_id = @batchId
          ORDER BY product_header_code, product_code
        `);

      console.log(`[ImportProcessor] Retrieved ${result.recordset.length} detail rows`);
      return result.recordset;
    } catch (err) {
      console.error('[ImportProcessor] Get detail rows error:', err.message);
      throw new Error(`Failed to get detail rows: ${err.message}`);
    }
  }

  /**
   * Delete a staged batch: sp_upload_delete_pmut_batch marks the batch process_flag = 4
   * in all four staging tables, so it no longer appears as pending.
   */
  static async deleteBatch(batchId, userId) {
    console.log(`[ImportProcessor] Deleting batch ${batchId} (owner: ${userId})`);
    const pool = await getPool();

    try {
      await pool.request()
        .input('owner', sql.VarChar(OPERATOR_ID_MAX), userId)
        .input('batch_id', sql.UniqueIdentifier, batchId)
        .execute('sp_upload_delete_pmut_batch');
    } catch (err) {
      console.error('[ImportProcessor] Delete batch error:', err.message);
      throw new Error(`Failed to delete batch: ${err.message}`);
    }
  }

  /**
   * Approve a batch via sp_upload_approve_pmut_batches, which moves the staged rows into
   * the system pricing tables and removes them from staging.
   */
  static async approveBatch(batchId, type, userId) {
    console.log(`[ImportProcessor] Approving batch ${batchId} (type: ${type}, operator: ${userId})`);
    const pool = await getPool();
    const stagingTable = ImportProcessor.getTableName(type);

    const countRows = async (flags) => {
      const result = await pool.request()
        .input('batchId', sql.UniqueIdentifier, batchId)
        .query(`SELECT COUNT(*) AS n FROM ${stagingTable} WHERE batch_id = @batchId AND process_flag IN (${flags})`);
      return result.recordset[0].n;
    };

    try {
      const recordsCopied = await countRows('0');
      if (recordsCopied === 0) throw new Error('Batch has no pending records');

      await pool.request()
        .input('id', sql.UniqueIdentifier, batchId)
        .input('operator_id', sql.VarChar(OPERATOR_ID_MAX), userId)
        .execute('sp_upload_approve_pmut_batches');

      // The procedure reports failures with severity-10 RAISERROR (no exception), so
      // confirm the rows actually left the pending/processing state.
      const stuck = await countRows('0, 1');
      if (stuck > 0) {
        throw new Error('sp_upload_approve_pmut_batches did not process the batch; it was rolled back');
      }

      return { recordsCopied, approvalDate: new Date() };
    } catch (err) {
      console.error('[ImportProcessor] Approval error:', err.message);
      throw new Error(`Failed to approve batch: ${err.message}`);
    }
  }

  /**
   * Approve multiple batches
   */
  static async approveBatches(batchRequests, userId) {
    console.log(`[ImportProcessor] Approving ${batchRequests.length} batches`);
    const results = [];

    for (const request of batchRequests) {
      try {
        const result = await ImportProcessor.approveBatch(request.batchId, request.type, userId);
        results.push({
          batchId: request.batchId,
          type: request.type,
          typeDisplay: ImportProcessor.getTypeDisplayName(request.type),
          success: true,
          recordsCopied: result.recordsCopied,
        });
      } catch (err) {
        console.error(`[ImportProcessor] Error approving batch ${request.batchId}:`, err.message);
        results.push({
          batchId: request.batchId,
          type: request.type,
          typeDisplay: ImportProcessor.getTypeDisplayName(request.type),
          success: false,
          error: err.message,
        });
      }
    }

    return results;
  }
}

module.exports = ImportProcessor;
