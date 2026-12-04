// server/routes/uploadTool.cjs
/* eslint-disable no-console */
const express = require('express');
const router = express.Router();
const { getPool } = require('../db/pool.cjs');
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

    const pool = await getPool();

    // Build parameterized query filters - all will be used with OR logic
    let categoryParams = '';
    let phcParams = '';
    let componentParams = '';
    let seasonParams = '';

    if (displayCategoryCodes.length > 0) {
      categoryParams = displayCategoryCodes.map((_, idx) => `@cat${idx}`).join(', ');
    }
    
    if (productHeaderCodes.length > 0) {
      phcParams = productHeaderCodes.map((_, idx) => `@phc${idx}`).join(', ');
    }
    
    if (productComponentCodes.length > 0) {
      componentParams = productComponentCodes.map((_, idx) => `@comp${idx}`).join(', ');
    }
    
    if (masterSeasonCodes.length > 0) {
      seasonParams = masterSeasonCodes.map((_, idx) => `@season${idx}`).join(', ');
    }

    // Build the WHERE clause with OR logic
    // If a filter is provided, include results matching that filter
    // If multiple filters are provided, OR them together
    let categoryFilterClause = '';
    let phcFilterClause = '';
    let componentFilterClause = '';
    let seasonFilterClause = '';

    if (displayCategoryCodes.length > 0) {
      categoryFilterClause = `sdc.display_category_code IN (${categoryParams})`;
    }

    if (productHeaderCodes.length > 0) {
      phcFilterClause = `sph.product_header_code IN (${phcParams})`;
    }

    if (productComponentCodes.length > 0) {
      componentFilterClause = `sp.product_code IN (${componentParams})`;
    }

    if (masterSeasonCodes.length > 0) {
      seasonFilterClause = `mps.MasterPricingSeasonCode IN (${seasonParams})`;
    }

    // Add active state filter
    let activeStateClause = '';
    if (activeState === 'active') {
      activeStateClause = '\n        AND sph.active_ind = \'Y\'';
    } else if (activeState === 'inactive') {
      activeStateClause = '\n        AND sph.active_ind = \'N\'';
    }
    // For 'both', no active_ind filter

    // Query 1: Get display categories summary (only for selected categories)
    let categorySql = '';
    if (displayCategoryCodes.length > 0) {
      const categoryParams2 = displayCategoryCodes.map((_, idx) => `@cat${idx}`).join(', ');
      categorySql = `
        SELECT
          sdc.display_category_code,
          sdc.description AS category_description,
          sdc.display_order,
          sdg.display_group_code,
          sdg.description AS group_description,
          COUNT(DISTINCT sph.product_header_code) AS product_count
        FROM s_display_category sdc
        LEFT JOIN s_display_group sdg ON sdc.display_group_code = sdg.display_group_code
        LEFT JOIN s_product_header sph ON sph.display_category_code = sdc.display_category_code
        WHERE sdc.display_category_code IN (${categoryParams2})
          AND sdc.active_ind = 'Y'
        GROUP BY sdc.display_category_code, sdc.description, sdc.display_order, 
                 sdg.display_group_code, sdg.description
        ORDER BY sdc.display_order, sdc.description;
      `;
    } else {
      // If no categories specified, return empty set for category summary
      categorySql = `SELECT TOP 0 
        display_category_code = NULL,
        category_description = NULL,
        display_order = NULL,
        display_group_code = NULL,
        description = NULL,
        product_count = NULL;`;
    }

    // Query 2: Get detailed export data with all 19 columns
    // UNION of two pricing types with OR-based filtering
    // Build the WHERE clause dynamically, referencing the actual columns
    
    // Build filter conditions array
    let filterConditions = [];
    if (categoryParams) {
      filterConditions.push(`sph.display_category_code IN (${categoryParams})`);
    }
    if (phcParams) {
      filterConditions.push(`sph.product_header_code IN (${phcParams})`);
    }
    if (componentParams) {
      filterConditions.push(`sp.product_code IN (${componentParams})`);
    }
    if (seasonParams) {
      filterConditions.push(`mps.MasterPricingSeasonCode IN (${seasonParams})`);
    }
    
    // Build WHERE clause with OR logic for all filters, then AND for active state
    let seasonBaseWhereClause = '';
    let dateRangeWhereClause = '';
    
    if (filterConditions.length > 0) {
      const orConditions = filterConditions.join(' OR ');
      seasonBaseWhereClause = `WHERE (${orConditions})${activeStateClause}`;
      
      // For date range, exclude the season condition since it doesn't apply
      let dateRangeConditions = [];
      if (categoryParams) {
        dateRangeConditions.push(`sph.display_category_code IN (${categoryParams})`);
      }
      if (phcParams) {
        dateRangeConditions.push(`sph.product_header_code IN (${phcParams})`);
      }
      if (componentParams) {
        dateRangeConditions.push(`sp.product_code IN (${componentParams})`);
      }
      
      if (dateRangeConditions.length > 0) {
        const orConditions2 = dateRangeConditions.join(' OR ');
        dateRangeWhereClause = `WHERE (${orConditions2})${activeStateClause}`;
      } else {
        dateRangeWhereClause = `WHERE 1=1${activeStateClause}`;
      }
    } else {
      seasonBaseWhereClause = `WHERE 1=1${activeStateClause}`;
      dateRangeWhereClause = `WHERE 1=1${activeStateClause}`;
    }

    console.log(`[UPLOAD_TOOL] seasonBaseWhereClause: ${seasonBaseWhereClause}`);
    console.log(`[UPLOAD_TOOL] dateRangeWhereClause: ${dateRangeWhereClause}`);

    const productSql = `
      SELECT * FROM (
        -- Season-based pricing
        SELECT
          sph.product_header_code AS PHC,
          sph.description AS [PHC Description],
          sph.display_order AS [Display Order],
          sdc.description AS [Display Category],
          sp.product_code AS Component,
          sp.description AS [Component Description],
          NULL AS [Effective Date],
          NULL AS [Expiration Date],
          mps.Description AS [Master Season],
          ps.PricingSeasonCode AS [Season Code],
          ps.Description AS [Season Description],
          NULL AS [Location Code],
          NULL AS [Location Description],
          ISNULL(CAST(spp.price AS VARCHAR(20)), '0.00') AS Price,
          sph.active_ind AS [Active Indicator],
          spp.price_allocation_ind AS [Price Allocation Indicator],
          spp.discount_allocation_ind AS [Discount Allocation Indicator],
          spp.commission_allocation_ind AS [Commission Allocation Indicator],
          'S' AS [Pricing Type]
        FROM dbo.s_season_product_price spp
        INNER JOIN s_product_header sph ON spp.product_header_code = sph.product_header_code
        INNER JOIN s_product sp ON spp.product_code = sp.product_code
        INNER JOIN PricingSeason ps ON spp.PricingSeasonCode = ps.PricingSeasonCode
        LEFT JOIN MasterPricingSeason mps ON ps.MasterPricingSeasonCode = mps.MasterPricingSeasonCode
        LEFT JOIN s_display_category sdc ON sph.display_category_code = sdc.display_category_code
        ${seasonBaseWhereClause}
        
        UNION ALL
        
        -- Date range pricing
        SELECT
          sph.product_header_code AS PHC,
          sph.description AS [PHC Description],
          sph.display_order AS [Display Order],
          sdc.description AS [Display Category],
          sp.product_code AS Component,
          sp.description AS [Component Description],
          CONVERT(DATE, sdrpp.effective_date) AS [Effective Date],
          CONVERT(DATE, sdrpp.expiration_date) AS [Expiration Date],
          NULL AS [Master Season],
          NULL AS [Season Code],
          NULL AS [Season Description],
          NULL AS [Location Code],
          NULL AS [Location Description],
          ISNULL(CAST(sdrpp.price AS VARCHAR(20)), '0.00') AS Price,
          sph.active_ind AS [Active Indicator],
          sdrpp.price_allocation_ind AS [Price Allocation Indicator],
          sdrpp.discount_allocation_ind AS [Discount Allocation Indicator],
          sdrpp.commission_allocation_ind AS [Commission Allocation Indicator],
          'D' AS [Pricing Type]
        FROM dbo.s_date_range_product_price sdrpp
        INNER JOIN s_product_header sph ON sdrpp.product_header_code = sph.product_header_code
        INNER JOIN s_product sp ON sdrpp.product_code = sp.product_code
        LEFT JOIN s_display_category sdc ON sph.display_category_code = sdc.display_category_code
        ${dateRangeWhereClause}
        
        UNION ALL
        
        -- Season + Location pricing
        SELECT
          sph.product_header_code AS PHC,
          sph.description AS [PHC Description],
          sph.display_order AS [Display Order],
          sdc.description AS [Display Category],
          sp.product_code AS Component,
          sp.description AS [Component Description],
          NULL AS [Effective Date],
          NULL AS [Expiration Date],
          mps.Description AS [Master Season],
          ps.PricingSeasonCode AS [Season Code],
          ps.Description AS [Season Description],
          sl.location_code AS [Location Code],
          sl.description AS [Location Description],
          ISNULL(CAST(sslpp.price AS VARCHAR(20)), '0.00') AS Price,
          sph.active_ind AS [Active Indicator],
          sslpp.price_allocation_ind AS [Price Allocation Indicator],
          sslpp.discount_allocation_ind AS [Discount Allocation Indicator],
          sslpp.commission_allocation_ind AS [Commission Allocation Indicator],
          'LS' AS [Pricing Type]
        FROM dbo.s_season_location_product_price sslpp
        INNER JOIN s_product_header sph ON sslpp.product_header_code = sph.product_header_code
        INNER JOIN s_product sp ON sslpp.product_code = sp.product_code
        INNER JOIN PricingSeason ps ON sslpp.PricingSeasonCode = ps.PricingSeasonCode
        LEFT JOIN MasterPricingSeason mps ON ps.MasterPricingSeasonCode = mps.MasterPricingSeasonCode
        LEFT JOIN s_display_category sdc ON sph.display_category_code = sdc.display_category_code
        LEFT JOIN s_location sl ON sslpp.sale_location_code = sl.location_code
        ${seasonBaseWhereClause}
        
        UNION ALL
        
        -- Date range + Location pricing
        SELECT
          sph.product_header_code AS PHC,
          sph.description AS [PHC Description],
          sph.display_order AS [Display Order],
          sdc.description AS [Display Category],
          sp.product_code AS Component,
          sp.description AS [Component Description],
          CONVERT(DATE, sdrlpp.effective_date) AS [Effective Date],
          CONVERT(DATE, sdrlpp.expiration_date) AS [Expiration Date],
          NULL AS [Master Season],
          NULL AS [Season Code],
          NULL AS [Season Description],
          sl.location_code AS [Location Code],
          sl.description AS [Location Description],
          ISNULL(CAST(sdrlpp.price AS VARCHAR(20)), '0.00') AS Price,
          sph.active_ind AS [Active Indicator],
          sdrlpp.price_allocation_ind AS [Price Allocation Indicator],
          sdrlpp.discount_allocation_ind AS [Discount Allocation Indicator],
          sdrlpp.commission_allocation_ind AS [Commission Allocation Indicator],
          'LD' AS [Pricing Type]
        FROM dbo.s_date_range_location_product_price sdrlpp
        INNER JOIN s_product_header sph ON sdrlpp.product_header_code = sph.product_header_code
        INNER JOIN s_product sp ON sdrlpp.product_code = sp.product_code
        LEFT JOIN s_display_category sdc ON sph.display_category_code = sdc.display_category_code
        LEFT JOIN s_location sl ON sdrlpp.sale_location_code = sl.location_code
        ${dateRangeWhereClause}
      ) AS combined
      ORDER BY [Display Order], [PHC], Component;
    `;

    // Execute queries with parameters
    const request = pool.request();
    displayCategoryCodes.forEach((code, idx) => {
      request.input(`cat${idx}`, code);
    });
    productHeaderCodes.forEach((code, idx) => {
      request.input(`phc${idx}`, code);
    });
    productComponentCodes.forEach((code, idx) => {
      request.input(`comp${idx}`, code);
    });
    masterSeasonCodes.forEach((code, idx) => {
      request.input(`season${idx}`, code);
    });

    console.log(`[UPLOAD_TOOL] Executing productSql:\n${productSql}`);
    
    const categoryResult = await request.query(categorySql);
    const productResult = await request.query(productSql);

    console.log(`[UPLOAD_TOOL] productResult.recordset length: ${productResult.recordset?.length || 0}`);

    if (!productResult.recordset || productResult.recordset.length === 0) {
      console.warn(`[UPLOAD_TOOL] No product records found for export`);
      return res.status(400).json({
        error: 'No product records found matching the specified filters',
      });
    }

    console.log(
      `[UPLOAD_TOOL] Retrieved ${categoryResult.recordset?.length || 0} categories and ${productResult.recordset.length} product records`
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
            // Parse SQL Server DATE format (YYYY-MM-DD)
            const dateParts = val.match(/(\d{4})-(\d{2})-(\d{2})/);
            if (dateParts) {
              const [, year, month, day] = dateParts;
              dateObj = new Date(Date.UTC(parseInt(year), parseInt(month) - 1, parseInt(day)));
            } else {
              return '';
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
 * Returns preview of validated records (first 100 rows)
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

    // Get first 100 rows
    const preview = rows.slice(0, 100);

    res.json({
      success: true,
      recordCount: rows.length,
      typeBreakdown,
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

    // Get user from request (will need auth middleware)
    const userId = req.user?.username || req.headers['x-user-id'] || 'system';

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

    // Get user from request
    const userId = req.user?.username || req.headers['x-user-id'] || 'system';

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
