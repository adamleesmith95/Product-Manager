// server/routes/uploadTool.cjs
/* eslint-disable no-console */
const express = require('express');
const router = express.Router();
const { getPool } = require('../db/pool.cjs');
const sql = require('mssql/msnodesqlv8');
const ExcelJS = require('exceljs');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Temporary file storage for exports (in-memory map for now, could use disk)
const exportCache = new Map();

/**
 * POST /api/upload-tool/export
 * Generates an Excel export of product data for selected display categories
 *
 * Request body:
 * {
 *   displayCategoryCodes: ["string"],
 *   exportFormat: "xlsx",
 *   includeInactive: false,
 *   customFileName: "optional_filename" (without .xlsx extension)
 * }
 *
 * Response:
 * {
 *   success: true,
 *   fileName: "PMUT_Export_2026-11-26_094100.xlsx",
 *   recordCount: 1234,
 *   fileSizeBytes: 456789,
 *   generatedAt: "2026-11-26T09:41:00Z",
 *   downloadUrl: "/api/upload-tool/export/file/{fileId}",
 *   fileId: "abc123def456"
 * }
 */
router.post('/upload-tool/export', async (req, res) => {
  try {
    const {
      displayCategoryCodes = [],
      productHeaderCodes = [],
      productComponentCodes = [],
      masterSeasonCodes = [],
      activeState = 'active',
      exportFormat = 'xlsx',
      includeInactive = false,
      customFileName = null,
    } = req.body;

    // Validate input - at least one filter should be provided
    const hasAnyFilter =
      displayCategoryCodes.length > 0 ||
      productHeaderCodes.length > 0 ||
      productComponentCodes.length > 0 ||
      masterSeasonCodes.length > 0;

    if (!hasAnyFilter) {
      return res.status(400).json({
        error: 'Invalid request: at least one filter must be provided',
      });
    }

    if (exportFormat !== 'xlsx') {
      return res.status(400).json({
        error: `Unsupported export format: ${exportFormat}. Only 'xlsx' is supported.`,
      });
    }

    if (!['active', 'inactive', 'both'].includes(activeState)) {
      return res.status(400).json({
        error: 'Invalid activeState: must be "active", "inactive", or "both"',
      });
    }

    console.log(`[UPLOAD_TOOL] Starting export with filters:
      - Display Categories: ${displayCategoryCodes.join(', ') || 'none'}
      - PHC Codes: ${productHeaderCodes.length > 0 ? productHeaderCodes.join(', ') : 'none'}
      - Component Codes: ${productComponentCodes.length > 0 ? productComponentCodes.join(', ') : 'none'}
      - Master Seasons: ${masterSeasonCodes.length > 0 ? masterSeasonCodes.join(', ') : 'none'}
      - Active State: ${activeState}`);

    // Same data path as the original UploadTool: criteria go into the s_upload_*_temp
    // session tables, then sp_vri_upload_getproducts returns whole PHCs matching ANY
    // criterion (PHC / component / master season / display category).
    const pool = await getPool();
    const sessionId = crypto.randomUUID();
    const activeInd = activeState === 'active' ? 'Y' : activeState === 'inactive' ? 'N' : '';

    const addCriterion = (params) =>
      pool.request()
        .input('function_code', sql.Int, 2)
        .input('session_id', sql.VarChar(255), sessionId)
        .input('product_header_code', sql.VarChar(18), params.phc ?? '')
        .input('product_code', sql.VarChar(18), params.component ?? '')
        .input('MasterPricingSeasonCode', sql.Int, params.season ?? -1)
        .input('display_category_code', sql.Int, params.category ?? -1)
        .execute('sp_vri_upload_getproducts');

    const getPricing = async (pricingModel) => {
      const result = await pool.request()
        .input('function_code', sql.Int, 1)
        .input('session_id', sql.VarChar(255), sessionId)
        .input('pricing_model', sql.VarChar(18), pricingModel)
        .input('active_ind', sql.Char(1), activeInd)
        .execute('sp_vri_upload_getproducts');
      return result.recordset ?? [];
    };

    let rows = [];
    try {
      for (const code of productHeaderCodes) await addCriterion({ phc: String(code).trim() });
      for (const code of productComponentCodes) await addCriterion({ component: String(code).trim() });
      for (const code of masterSeasonCodes) await addCriterion({ season: parseInt(code, 10) });
      for (const code of displayCategoryCodes) await addCriterion({ category: parseInt(code, 10) });

      rows = [...(await getPricing('SEASON')), ...(await getPricing('DATERANGE'))];
    } finally {
      // function_code 3 removes this session's criteria rows
      await pool.request()
        .input('function_code', sql.Int, 3)
        .input('session_id', sql.VarChar(255), sessionId)
        .execute('sp_vri_upload_getproducts');
    }

    rows.sort(
      (a, b) =>
        a['Display Order'] - b['Display Order'] ||
        String(a.PHC).localeCompare(String(b.PHC)) ||
        String(a.Component).localeCompare(String(b.Component))
    );

    const productResult = { recordset: rows };
    const categoryResult = { recordset: [...new Set(rows.map((r) => r['Display Category']))] };

    console.log(`[UPLOAD_TOOL] productResult.recordset length: ${productResult.recordset.length}`);

    if (productResult.recordset.length === 0) {
      console.warn(`[UPLOAD_TOOL] No product records found for export`);
      return res.status(400).json({
        error: 'No product records found matching the specified filters',
      });
    }

    console.log(
      `[UPLOAD_TOOL] Retrieved ${categoryResult.recordset.length} categories and ${productResult.recordset.length} product records`
    );

    // Build Excel workbook with single Sheet1 containing all 19 columns
    console.log(`[UPLOAD_TOOL] Building Excel with single Sheet1`);

    // Create workbook using ExcelJS (proper XLSX support with native date handling)
    console.log(`[UPLOAD_TOOL] Building Excel workbook with ExcelJS`);
    
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Sheet1');

    const headers = [
      'PHC', 'PHC Description', 'Display Order', 'Display Category',
      'Component', 'Component Description', 'Effective Date', 'Expiration Date',
      'Master Season', 'Season Code', 'Season Description', 'Location Code',
      'Location Description', 'Price', 'Active Indicator', 'Price Allocation Indicator',
      'Discount Allocation Indicator', 'Commission Allocation Indicator', 'Pricing Type'
    ];

    // Add header row with MS Sans Serif 10pt normal (not bold)
    const headerRow = worksheet.addRow(headers);
    headerRow.eachCell((cell) => {
      cell.font = { name: 'MS Sans Serif', size: 10 };
      cell.alignment = { horizontal: 'left', vertical: 'center', wrapText: false };
    });

    // Add data rows with proper date formatting and MS Sans Serif 10pt normal
    const exportData = productResult.recordset.map(row => ({
      'PHC': row.PHC,
      'PHC Description': row['PHC Description'],
      'Display Order': row['Display Order'],
      'Display Category': row['Display Category'],
      'Component': row.Component,
      'Component Description': row['Component Description'],
      'Effective Date': row['Effective Date'],
      'Expiration Date': row['Expiration Date'],
      'Master Season': row['Master Season'],
      'Season Code': row['Season Code'],
      'Season Description': row['Season Description'],
      'Location Code': row['Location Code'],
      'Location Description': row['Location Description'],
      'Price': row.Price,
      'Active Indicator': row['Active Indicator'],
      'Price Allocation Indicator': row['Price Allocation Indicator'],
      'Discount Allocation Indicator': row['Discount Allocation Indicator'],
      'Commission Allocation Indicator': row['Commission Allocation Indicator'],
      'Pricing Type': row['Pricing Type'],
    }));

    exportData.forEach((rowData, idx) => {
      if (idx === 0) {
        console.log(`[UPLOAD_TOOL] First data row dates - Effective: ${rowData['Effective Date']}, Expiration: ${rowData['Expiration Date']}`);
      }

      const rowValues = headers.map((h, colIdx) => {
        let val = rowData[h];

        // Format date columns (indices 6 and 7: Effective Date, Expiration Date)
        if ((colIdx === 6 || colIdx === 7) && val) {
          let dateObj;

          if (typeof val === 'string') {
            // sp_vri_upload_getproducts returns dates as MM-DD-YYYY, or the text NULL when blank
            const dateParts = val.match(/^(\d{2})-(\d{2})-(\d{4})$/);
            if (dateParts) {
              const [, month, day, year] = dateParts;
              dateObj = new Date(Date.UTC(parseInt(year), parseInt(month) - 1, parseInt(day)));
            } else {
              return val;
            }
          } else if (val instanceof Date) {
            // SQL Server driver converted DATE to local timezone Date object
            const year = val.getFullYear();
            const month = val.getMonth() + 1;
            const day = val.getDate();
            dateObj = new Date(Date.UTC(year, month - 1, day));
          } else {
            return '';
          }

          return dateObj;
        }

        return val === null ? '' : val;
      });

      const dataRow = worksheet.addRow(rowValues);

      // Apply styling to data row - MS Sans Serif 10pt normal
      dataRow.eachCell((cell, colNumber) => {
        cell.font = { name: 'MS Sans Serif', size: 10 };
        cell.alignment = { horizontal: 'left', vertical: 'center', wrapText: false };

        // Format date columns with mm/dd/yyyy format
        if (colNumber === 7 || colNumber === 8) {
          cell.numFmt = 'mm/dd/yyyy';
        }
      });
    });

    // Set column widths
    const colWidths = [15, 25, 12, 20, 12, 25, 15, 15, 15, 12, 20, 12, 25, 12, 8, 8, 8, 8, 8];
    worksheet.columns = colWidths.map(w => ({ width: w }));

    // Generate metadata with production naming convention: MM_DD_YYYY_DataExport.xlsx
    // Or use custom filename if provided
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const year = now.getFullYear();
    const fileId = crypto.randomBytes(16).toString('hex');
    
    // Use custom filename if provided, otherwise use default format
    let fileName;
    if (customFileName && typeof customFileName === 'string' && customFileName.trim()) {
      // Sanitize custom filename: remove path separators and .xlsx if already included
      const sanitized = customFileName.trim().replace(/[/\\]/g, '_').replace(/\.xlsx$/i, '');
      fileName = `${sanitized}.xlsx`;
    } else {
      fileName = `${month}_${day}_${year}_DataExport.xlsx`;
    }
    
    const exportTimestamp = new Date().toISOString();

    // Write workbook to buffer
    let fileBuffer;
    try {
      fileBuffer = await workbook.xlsx.writeBuffer();
    } catch (err) {
      console.error(`[UPLOAD_TOOL] Error writing workbook to buffer: ${err.message}`);
      return res.status(500).json({
        error: 'Failed to generate Excel file',
        details: err.message,
      });
    }

    // Store in cache with TTL (5 minutes)
    exportCache.set(fileId, {
      buffer: fileBuffer,
      fileName,
      createdAt: Date.now(),
      ttl: 5 * 60 * 1000,
    });

    // Auto-cleanup after TTL
    setTimeout(() => {
      exportCache.delete(fileId);
      console.log(`[UPLOAD_TOOL] Cleaned up export file: ${fileId}`);
    }, 5 * 60 * 1000);

    console.log(`[UPLOAD_TOOL] Successfully generated export file: ${fileName} (${fileBuffer.length} bytes)`);

    res.json({
      success: true,
      fileName,
      recordCount: productResult.recordset.length,
      categoryCount: categoryResult.recordset.length,
      fileSizeBytes: fileBuffer.length,
      generatedAt: exportTimestamp,
      downloadUrl: `/api/upload-tool/export/file/${fileId}`,
      fileId,
    });
  } catch (err) {
    console.error(`[UPLOAD_TOOL] Export error:`, err);
    res.status(500).json({
      error: 'Export generation failed',
      detail: err.message,
    });
  }
});

/**
 * GET /api/upload-tool/export/file/:fileId
 * Downloads the previously generated export file
 * File is deleted after download
 */
router.get('/upload-tool/export/file/:fileId', async (req, res) => {
  try {
    const { fileId } = req.params;

    if (!exportCache.has(fileId)) {
      console.warn(`[UPLOAD_TOOL] File not found: ${fileId}`);
      return res.status(404).json({
        error: 'Export file not found or has expired',
      });
    }

    const fileData = exportCache.get(fileId);

    if (Date.now() - fileData.createdAt > fileData.ttl) {
      exportCache.delete(fileId);
      console.warn(`[UPLOAD_TOOL] File expired: ${fileId}`);
      return res.status(410).json({
        error: 'Export file has expired. Please regenerate the export.',
      });
    }

    console.log(`[UPLOAD_TOOL] Downloading export file: ${fileData.fileName}`);

    // Send XLS file with proper headers
    // File is XLSX format but saved with .xls extension (Excel recognizes by content)
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${fileData.fileName}"`);
    res.setHeader('Content-Length', fileData.buffer.length);

    res.send(fileData.buffer);

    // Clean up after successful download
    exportCache.delete(fileId);
  } catch (err) {
    console.error(`[UPLOAD_TOOL] Download error:`, err);
    res.status(500).json({
      error: 'File download failed',
      detail: err.message,
    });
  }
});

/**
 * GET /api/lookups/master-seasons
 * Returns all available master pricing seasons sorted by display order and description
 * Used for the dual-list selector in the advanced filter UI
 * StatusCode: 1 = Active, 2 = Inactive
 */
router.get('/lookups/master-seasons', async (_req, res) => {
  try {
    console.log('[UPLOAD_TOOL] Fetching master pricing seasons...');
    const pool = await getPool();

    const sql = `
      SELECT 
        MasterPricingSeasonCode AS id,
        DisplayOrder AS [order],
        Description
      FROM MasterPricingSeason
      WHERE StatusCode = 1
      ORDER BY DisplayOrder, Description
    `;

    const result = await pool.request().query(sql);
    const seasons = result.recordset.map((row) => ({
      id: String(row.id),
      order: row.order,
      description: row.Description,
    }));

    console.log(`[UPLOAD_TOOL] Fetched ${seasons.length} master pricing seasons`);
    res.json(seasons);
  } catch (err) {
    console.error('[UPLOAD_TOOL] Error fetching master seasons:', err);
    res.status(500).json({
      error: 'Failed to fetch master pricing seasons',
      detail: err.message,
    });
  }
});

// =====================================================
// IMPORT ROUTES
// =====================================================

const ImportValidator = require('../services/ImportValidator.cjs');
const ImportProcessor = require('../services/ImportProcessor.cjs');
const multer = require('multer');

const upload = multer({ storage: multer.memoryStorage() });

/**
 * POST /api/upload-tool/import/validate
 * Validates an Excel import file and returns validation results
 *
 * Request: multipart/form-data with 'file' field
 * Response: validation results with errors/warnings
 */
router.post('/upload-tool/import/validate', upload.single('file'), async (req, res) => {
  try {
    console.log('[UPLOAD_TOOL_IMPORT] Validating file');

    if (!req.file) {
      return res.status(400).json({
        error: 'No file provided',
      });
    }

    if (!req.file.originalname.toLowerCase().endsWith('.xlsx')) {
      return res.status(400).json({
        error: 'Invalid file format: only .xlsx files are supported',
      });
    }

    const validationResult = await ImportValidator.validateFile(req.file.buffer);

    console.log(`[UPLOAD_TOOL_IMPORT] Validation complete: valid=${validationResult.valid}`);

    res.json({
      success: true,
      ...validationResult,
    });
  } catch (err) {
    console.error('[UPLOAD_TOOL_IMPORT] Validation error:', err.message);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

/**
 * POST /api/upload-tool/import/preview
 * Returns preview of the file's records (first 1000 rows) and the columns that contain data
 *
 * Request: multipart/form-data with 'file' field
 * Response: preview data with type breakdown
 */
router.post('/upload-tool/import/preview', upload.single('file'), async (req, res) => {
  try {
    console.log('[UPLOAD_TOOL_IMPORT] Generating preview');

    if (!req.file) {
      return res.status(400).json({
        error: 'No file provided',
      });
    }

    const { rows } = await ImportValidator.parseExcelFile(req.file.buffer);

    // Type detection for preview
    const typeMap = {};
    const typeBreakdown = { S: 0, D: 0, LS: 0, LD: 0 };

    rows.forEach((row, idx) => {
      const type = ImportValidator.detectPricingType(row);
      if (type !== 'ERROR') {
        typeMap[idx] = type;
        typeBreakdown[type]++;
      }
    });

    const isBlank = (v) => v === undefined || v === null || String(v).trim() === '';

    // Only columns that actually carry data in the file, labelled as in the file header.
    const columns = ImportValidator.REQUIRED_COLUMNS
      .map((label) => ({ key: ImportValidator.COLUMN_MAPPING[label], label }))
      .filter(({ key }) => rows.some((row) => !isBlank(row[key])));

    const columnLabels = Object.fromEntries(
      ImportValidator.REQUIRED_COLUMNS.map((label) => [ImportValidator.COLUMN_MAPPING[label], label])
    );

    const formatValue = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v);
    const preview = rows.slice(0, 1000).map((row) =>
      Object.fromEntries(columns.map(({ key }) => [key, formatValue(row[key])]))
    );

    res.json({
      success: true,
      recordCount: rows.length,
      typeBreakdown,
      columns,
      columnLabels,
      preview,
    });
  } catch (err) {
    console.error('[UPLOAD_TOOL_IMPORT] Preview error:', err.message);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

/**
 * POST /api/upload-tool/import/stage
 * Stages validated records to database in separate batches per type
 *
 * Request body:
 * {
 *   file: FormData (multipart upload),
 *   typeMap: { "0": "S", "50": "D", ... }
 * }
 *
 * Response:
 * {
 *   success: true,
 *   batchIds: { "S": "uuid", "D": "uuid", ... },
 *   recordsPerType: { "S": 50, "D": 30, ... },
 *   stagingDetails: [ ... ]
 * }
 */
router.post('/upload-tool/import/stage', upload.single('file'), async (req, res) => {
  try {
    console.log('[UPLOAD_TOOL_IMPORT] Staging records');

    if (!req.file) {
      return res.status(400).json({
        error: 'No file provided',
      });
    }

    // Parse typeMap from request body or recalculate
    const { rows } = await ImportValidator.parseExcelFile(req.file.buffer);

    const typeMap = {};
    rows.forEach((row, idx) => {
      typeMap[idx] = ImportValidator.detectPricingType(row);
    });

    // Filter out ERROR types
    const validRows = rows.filter((_, idx) => typeMap[idx] !== 'ERROR');
    const validTypeMap = {};
    validRows.forEach((row, idx) => {
      const originalIdx = rows.indexOf(row);
      validTypeMap[originalIdx] = typeMap[originalIdx];
    });

    // Owner logged on the staged rows: the Windows account, like the original UploadTool
    const userId = ImportProcessor.getOperatorId();

    // Stage records
    const { batchIds, recordsPerType, stagingDetails } = await ImportProcessor.stageRecords(
      rows,
      typeMap,
      userId
    );

    console.log('[UPLOAD_TOOL_IMPORT] Records staged successfully');

    res.json({
      success: true,
      batchIds,
      recordsPerType,
      stagingDetails,
    });
  } catch (err) {
    console.error('[UPLOAD_TOOL_IMPORT] Staging error:', err.message);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

/**
 * GET /api/upload-tool/import/batches
 * Retrieves all pending batches across all 4 tables
 *
 * Response:
 * {
 *   success: true,
 *   batches: [ { batchId, owner, updatedDate, type, typeDisplay, recordCount }, ... ]
 * }
 */
router.get('/upload-tool/import/batches', async (_req, res) => {
  try {
    console.log('[UPLOAD_TOOL_IMPORT] Fetching pending batches');

    const batches = await ImportProcessor.queryPendingBatches();

    res.json({
      success: true,
      batches,
    });
  } catch (err) {
    console.error('[UPLOAD_TOOL_IMPORT] Fetch batches error:', err.message);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

/**
 * GET /api/upload-tool/import/batch/:batchId
 * Retrieves detail rows for a specific batch
 *
 * Query params:
 * - type: 'S', 'D', 'LS', or 'LD'
 *
 * Response:
 * {
 *   success: true,
 *   batchId,
 *   type,
 *   recordCount,
 *   rows: [ ... ]
 * }
 */
router.get('/upload-tool/import/batch/:batchId', async (req, res) => {
  try {
    const { batchId } = req.params;
    const { type } = req.query;

    if (!type || !['S', 'D', 'LS', 'LD'].includes(type)) {
      return res.status(400).json({
        error: 'Invalid or missing type parameter (must be S, D, LS, or LD)',
      });
    }

    console.log(`[UPLOAD_TOOL_IMPORT] Fetching detail rows for batch ${batchId} (type: ${type})`);

    const rows = await ImportProcessor.getDetailRows(batchId, type);

    res.json({
      success: true,
      batchId,
      type,
      recordCount: rows.length,
      rows,
    });
  } catch (err) {
    console.error('[UPLOAD_TOOL_IMPORT] Fetch detail rows error:', err.message);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

/**
 * DELETE /api/upload-tool/import/batch/:batchId
 * Deletes a staged batch (sp_upload_delete_pmut_batch marks it process_flag = 4)
 */
router.delete('/upload-tool/import/batch/:batchId', async (req, res) => {
  try {
    const { batchId } = req.params;

    if (!/^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$/.test(batchId)) {
      return res.status(400).json({ error: 'Invalid batch id' });
    }

    await ImportProcessor.deleteBatch(batchId, ImportProcessor.getOperatorId());

    res.json({ success: true, batchId });
  } catch (err) {
    console.error('[UPLOAD_TOOL_IMPORT] Delete batch error:', err.message);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

/**
 * POST /api/upload-tool/import/approve
 * Approves one or more batches (promotes to production)
 *
 * Request body:
 * {
 *   batchRequests: [
 *     { batchId: "uuid", type: "S" },
 *     { batchId: "uuid", type: "D" }
 *   ]
 * }
 *
 * Response:
 * {
 *   success: true,
 *   approvedBatches: [ { batchId, type, typeDisplay, recordsCopied }, ... ]
 * }
 */
router.post('/upload-tool/import/approve', async (req, res) => {
  try {
    const { batchRequests } = req.body;

    if (!Array.isArray(batchRequests) || batchRequests.length === 0) {
      return res.status(400).json({
        error: 'Invalid request: batchRequests must be a non-empty array',
      });
    }

    // Validate each request
    for (const request of batchRequests) {
      if (!request.batchId || !['S', 'D', 'LS', 'LD'].includes(request.type)) {
        return res.status(400).json({
          error: 'Invalid batch request: each must have batchId and valid type (S, D, LS, LD)',
        });
      }
    }

    const userId = ImportProcessor.getOperatorId();

    console.log(`[UPLOAD_TOOL_IMPORT] Approving ${batchRequests.length} batches`);

    const results = await ImportProcessor.approveBatches(batchRequests, userId);

    // Check if all succeeded
    const allSuccess = results.every(r => r.success);

    if (!allSuccess) {
      console.warn('[UPLOAD_TOOL_IMPORT] Some batches failed approval');
    }

    res.json({
      success: allSuccess,
      approvedBatches: results,
    });
  } catch (err) {
    console.error('[UPLOAD_TOOL_IMPORT] Approval error:', err.message);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

/**
 * GET /api/upload-tool/health
 * Simple health check for the upload tool service
 */
router.get('/upload-tool/health', (_req, res) => {
  res.json({
    status: 'healthy',
    service: 'PMUT Upload Tool',
    systemCode: 181,
    systemFunction: 7786,
  });
});

module.exports = router;
