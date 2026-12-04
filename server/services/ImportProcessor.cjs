/* eslint-disable no-console */
const { v4: uuidv4 } = require('uuid');
const { getPool } = require('../db/pool.cjs');
const sql = require('mssql/msnodesqlv8');

/**
 * ImportProcessor
 * Handles staging records, managing batches, and approval/promotion workflow
 */
class ImportProcessor {
  /**
   * Map pricing type to staging table name
   */
  static getTableName(type) {
    const tableMap = {
      'S': 's_upload_season_product_price',
      'D': 's_upload_date_range_product_price',
      'LS': 's_upload_season_location_product_price',
      'LD': 's_upload_date_range_location_product_price',
    };
    return tableMap[type];
  }

  /**
   * Map pricing type to production table name
   */
  static getProductionTableName(type) {
    const tableMap = {
      'S': 's_season_product_price',
      'D': 's_date_range_product_price',
      'LS': 's_season_location_product_price',
      'LD': 's_date_range_location_product_price',
    };
    return tableMap[type];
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
   * Groups rows by type, creates batch per type, inserts to staging tables
   */
  static async stageRecords(rows, typeMap, userId) {
    console.log('[ImportProcessor] Starting record staging');
    const pool = await getPool();
    const batchIds = {};
    const recordsPerType = { S: 0, D: 0, LS: 0, LD: 0 };
    const stagingDetails = [];

    try {
      // Group rows by type
      const rowsByType = { S: [], D: [], LS: [], LD: [] };
      rows.forEach((row, idx) => {
        const type = typeMap[idx];
        if (type) {
          rowsByType[type].push(row);
        }
      });

      // For each type that has records, create a batch and insert
      for (const [type, typeRows] of Object.entries(rowsByType)) {
        if (typeRows.length === 0) continue;

        const batchId = uuidv4();
        batchIds[type] = batchId;
        recordsPerType[type] = typeRows.length;

        console.log(`[ImportProcessor] Staging ${typeRows.length} records for type ${type} (batch: ${batchId})`);

        const tableName = ImportProcessor.getTableName(type);
        const now = new Date();

        // Build INSERT statement with parameterized values
        const req = pool.request();
        let query = `INSERT INTO ${tableName} (
          batch_id,
          owner,
          created_date,
          updated_date,
          updated_owner_id,
          approval_date,
          approval_owner_id,
          process_flag,
          change_flag,
          product_header_code,
          product_component_code,
          effective_date,
          expiration_date,
          master_pricing_season_code,
          location_code,
          cost_amount,
          cost_per_unit,
          list_price,
          list_price_per_unit,
          wholesale_price,
          wholesale_price_per_unit,
          retail_price,
          retail_price_per_unit,
          discount_price,
          discount_price_per_unit,
          margin_percent,
          active_indicator,
          comments
        ) VALUES `;

        const valuesList = [];
        typeRows.forEach((row, rowIdx) => {
          const paramPrefix = `${type}_${rowIdx}`;

          req.input(`${paramPrefix}_batchId`, sql.UniqueIdentifier, batchId);
          req.input(`${paramPrefix}_owner`, sql.NVarChar, userId);
          req.input(`${paramPrefix}_createdDate`, sql.DateTime, now);
          req.input(`${paramPrefix}_updatedDate`, sql.DateTime, now);
          req.input(`${paramPrefix}_updatedOwnerId`, sql.NVarChar, userId);
          req.input(`${paramPrefix}_approvalDate`, sql.DateTime, new Date('1900-01-01'));
          req.input(`${paramPrefix}_approvalOwnerId`, sql.NVarChar, 'NONE');
          req.input(`${paramPrefix}_processFlag`, sql.Int, 1); // Pending
          req.input(`${paramPrefix}_changeFlag`, sql.Int, 1);
          req.input(`${paramPrefix}_phc`, sql.NVarChar, String(row.product_header_code).trim());
          req.input(`${paramPrefix}_component`, sql.NVarChar, String(row.product_component_code).trim());
          req.input(`${paramPrefix}_effDate`, sql.DateTime, row.effective_date || null);
          req.input(`${paramPrefix}_expDate`, sql.DateTime, row.expiration_date || null);
          req.input(`${paramPrefix}_season`, sql.NVarChar, String(row.master_pricing_season_code || '').trim());
          req.input(`${paramPrefix}_location`, sql.NVarChar, String(row.location_code || '').trim());
          req.input(`${paramPrefix}_costAmt`, sql.Decimal(19, 4), row.cost_amount || null);
          req.input(`${paramPrefix}_costUnit`, sql.Decimal(19, 4), row.cost_per_unit || null);
          req.input(`${paramPrefix}_listPrice`, sql.Decimal(19, 4), row.list_price || null);
          req.input(`${paramPrefix}_listUnit`, sql.Decimal(19, 4), row.list_price_per_unit || null);
          req.input(`${paramPrefix}_wholePrice`, sql.Decimal(19, 4), row.wholesale_price || null);
          req.input(`${paramPrefix}_wholeUnit`, sql.Decimal(19, 4), row.wholesale_price_per_unit || null);
          req.input(`${paramPrefix}_retailPrice`, sql.Decimal(19, 4), row.retail_price || null);
          req.input(`${paramPrefix}_retailUnit`, sql.Decimal(19, 4), row.retail_price_per_unit || null);
          req.input(`${paramPrefix}_discPrice`, sql.Decimal(19, 4), row.discount_price || null);
          req.input(`${paramPrefix}_discUnit`, sql.Decimal(19, 4), row.discount_price_per_unit || null);
          req.input(`${paramPrefix}_margin`, sql.Decimal(5, 2), row.margin_percent || null);
          req.input(`${paramPrefix}_active`, sql.NVarChar, String(row.active_indicator || 'N').trim());
          req.input(`${paramPrefix}_comments`, sql.NVarChar, String(row.comments || '').trim());

          valuesList.push(`(
            @${paramPrefix}_batchId,
            @${paramPrefix}_owner,
            @${paramPrefix}_createdDate,
            @${paramPrefix}_updatedDate,
            @${paramPrefix}_updatedOwnerId,
            @${paramPrefix}_approvalDate,
            @${paramPrefix}_approvalOwnerId,
            @${paramPrefix}_processFlag,
            @${paramPrefix}_changeFlag,
            @${paramPrefix}_phc,
            @${paramPrefix}_component,
            @${paramPrefix}_effDate,
            @${paramPrefix}_expDate,
            @${paramPrefix}_season,
            @${paramPrefix}_location,
            @${paramPrefix}_costAmt,
            @${paramPrefix}_costUnit,
            @${paramPrefix}_listPrice,
            @${paramPrefix}_listUnit,
            @${paramPrefix}_wholePrice,
            @${paramPrefix}_wholeUnit,
            @${paramPrefix}_retailPrice,
            @${paramPrefix}_retailUnit,
            @${paramPrefix}_discPrice,
            @${paramPrefix}_discUnit,
            @${paramPrefix}_margin,
            @${paramPrefix}_active,
            @${paramPrefix}_comments
          )`);
        });

        query += valuesList.join(', ');

        const result = await req.query(query);
        console.log(`[ImportProcessor] Inserted ${result.rowsAffected[0] || 0} rows for type ${type}`);

        stagingDetails.push({
          type,
          batchId,
          recordCount: typeRows.length,
          tableName,
        });
      }

      console.log('[ImportProcessor] Record staging complete');
      return { batchIds, recordsPerType, stagingDetails };
    } catch (err) {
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
      const types = ['S', 'D', 'LS', 'LD'];

      for (const type of types) {
        const tableName = ImportProcessor.getTableName(type);
        const displayName = ImportProcessor.getTypeDisplayName(type);

        const result = await pool.request()
          .query(`
            SELECT 
              batch_id,
              owner,
              updated_date,
              process_flag,
              COUNT(*) as record_count
            FROM ${tableName}
            WHERE process_flag = 1
            GROUP BY batch_id, owner, updated_date, process_flag
            ORDER BY updated_date DESC
          `);

        result.recordset.forEach(row => {
          allBatches.push({
            batchId: row.batch_id,
            owner: row.owner,
            updatedDate: row.updated_date,
            type,
            typeDisplay: displayName,
            recordCount: row.record_count,
            processFlag: row.process_flag,
          });
        });
      }

      // Sort by date descending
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

      const result = await pool.request()
        .input('batchId', sql.UniqueIdentifier, batchId)
        .query(`
          SELECT 
            batch_id,
            owner,
            created_date,
            updated_date,
            updated_owner_id,
            approval_date,
            approval_owner_id,
            process_flag,
            product_header_code,
            product_component_code,
            effective_date,
            expiration_date,
            master_pricing_season_code,
            location_code,
            cost_amount,
            cost_per_unit,
            list_price,
            list_price_per_unit,
            wholesale_price,
            wholesale_price_per_unit,
            retail_price,
            retail_price_per_unit,
            discount_price,
            discount_price_per_unit,
            margin_percent,
            active_indicator,
            comments
          FROM ${tableName}
          WHERE batch_id = @batchId
          ORDER BY product_header_code, product_component_code
        `);

      console.log(`[ImportProcessor] Retrieved ${result.recordset.length} detail rows`);
      return result.recordset;
    } catch (err) {
      console.error('[ImportProcessor] Get detail rows error:', err.message);
      throw new Error(`Failed to get detail rows: ${err.message}`);
    }
  }

  /**
   * Approve a batch (promote to production, delete from staging)
   */
  static async approveBatch(batchId, type, userId) {
    console.log(`[ImportProcessor] Approving batch ${batchId} (type: ${type})`);
    const pool = await getPool();
    const stagingTable = ImportProcessor.getTableName(type);
    const productionTable = ImportProcessor.getProductionTableName(type);

    try {
      // Get current date/time
      const approvalDate = new Date();

      // 1. Copy from staging to production
      console.log(`[ImportProcessor] Copying records from ${stagingTable} to ${productionTable}`);
      const copyResult = await pool.request()
        .input('batchId', sql.UniqueIdentifier, batchId)
        .query(`
          INSERT INTO ${productionTable} (
            product_header_code,
            product_component_code,
            effective_date,
            expiration_date,
            master_pricing_season_code,
            location_code,
            cost_amount,
            cost_per_unit,
            list_price,
            list_price_per_unit,
            wholesale_price,
            wholesale_price_per_unit,
            retail_price,
            retail_price_per_unit,
            discount_price,
            discount_price_per_unit,
            margin_percent,
            active_indicator,
            comments
          )
          SELECT 
            product_header_code,
            product_component_code,
            effective_date,
            expiration_date,
            master_pricing_season_code,
            location_code,
            cost_amount,
            cost_per_unit,
            list_price,
            list_price_per_unit,
            wholesale_price,
            wholesale_price_per_unit,
            retail_price,
            retail_price_per_unit,
            discount_price,
            discount_price_per_unit,
            margin_percent,
            active_indicator,
            comments
          FROM ${stagingTable}
          WHERE batch_id = @batchId AND process_flag = 1
        `);

      const recordsCopied = copyResult.rowsAffected[0] || 0;
      console.log(`[ImportProcessor] Copied ${recordsCopied} records to production`);

      // 2. Update staging records to mark as approved
      console.log(`[ImportProcessor] Marking batch as approved in ${stagingTable}`);
      await pool.request()
        .input('batchId', sql.UniqueIdentifier, batchId)
        .input('approvalDate', sql.DateTime, approvalDate)
        .input('approvalOwnerId', sql.NVarChar, userId)
        .query(`
          UPDATE ${stagingTable}
          SET process_flag = 2,
              approval_date = @approvalDate,
              approval_owner_id = @approvalOwnerId
          WHERE batch_id = @batchId
        `);

      // 3. Delete approved records from staging
      console.log(`[ImportProcessor] Deleting approved records from ${stagingTable}`);
      const deleteResult = await pool.request()
        .input('batchId', sql.UniqueIdentifier, batchId)
        .query(`
          DELETE FROM ${stagingTable}
          WHERE batch_id = @batchId AND process_flag = 2
        `);

      const recordsDeleted = deleteResult.rowsAffected[0] || 0;
      console.log(`[ImportProcessor] Deleted ${recordsDeleted} records from staging`);

      return {
        recordsCopied,
        recordsDeleted,
        approvalDate,
      };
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
