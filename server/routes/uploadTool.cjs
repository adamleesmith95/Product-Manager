// server/routes/uploadTool.cjs
/* eslint-disable no-console */
const express = require('express');
const router = express.Router();
const { getPool } = require('../db/pool.cjs');
const XLSX = require('xlsx');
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
 *   includeInactive: false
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
    const { displayCategoryCodes = [], exportFormat = 'xlsx', includeInactive = false } = req.body;

    // Validate input
    if (!Array.isArray(displayCategoryCodes) || displayCategoryCodes.length === 0) {
      return res.status(400).json({
        error: 'Invalid request: displayCategoryCodes must be a non-empty array',
      });
    }

    if (exportFormat !== 'xlsx') {
      return res.status(400).json({
        error: `Unsupported export format: ${exportFormat}. Only 'xlsx' is supported.`,
      });
    }

    console.log(`[UPLOAD_TOOL] Starting export for categories: ${displayCategoryCodes.join(', ')}`);

    const pool = await getPool();

    // Build parameterized query for category codes
    const categoryParams = displayCategoryCodes.map((_, idx) => `@cat${idx}`).join(', ');

    // Query 1: Get display categories summary
    const categorySql = `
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
      WHERE sdc.display_category_code IN (${categoryParams})
        AND sdc.active_ind = 'Y'
      GROUP BY sdc.display_category_code, sdc.description, sdc.display_order, 
               sdg.display_group_code, sdg.description
      ORDER BY sdc.display_order, sdc.description;
    `;

    // Query 2: Get detailed export data with all 19 columns
    // UNION of two pricing types:
    // 1. Season-based pricing from s_season_product_price
    // 2. Date range pricing from s_date_range_product_price
    // This matches the production export format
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
        FROM s_display_category sdc
        INNER JOIN s_product_header sph ON sdc.display_category_code = sph.display_category_code
        INNER JOIN dbo.s_season_product_price spp ON sph.product_header_code = spp.product_header_code
        INNER JOIN s_product sp ON spp.product_code = sp.product_code
        INNER JOIN PricingSeason ps ON spp.PricingSeasonCode = ps.PricingSeasonCode
        LEFT JOIN MasterPricingSeason mps ON ps.MasterPricingSeasonCode = mps.MasterPricingSeasonCode
        WHERE sdc.display_category_code IN (${categoryParams})
        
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
        FROM s_display_category sdc
        INNER JOIN s_product_header sph ON sdc.display_category_code = sph.display_category_code
        INNER JOIN dbo.s_date_range_product_price sdrpp ON sph.product_header_code = sdrpp.product_header_code
        INNER JOIN s_product sp ON sdrpp.product_code = sp.product_code
        WHERE sdc.display_category_code IN (${categoryParams})
      ) AS combined
      ORDER BY [Display Order], [PHC], Component;
    `;

    // Execute queries with parameters
    const request = pool.request();
    displayCategoryCodes.forEach((code, idx) => {
      request.input(`cat${idx}`, code);
    });

    const categoryResult = await request.query(categorySql);
    const productResult = await request.query(productSql);

    if (!categoryResult.recordset || categoryResult.recordset.length === 0) {
      console.warn(`[UPLOAD_TOOL] No categories found for export`);
      return res.status(400).json({
        error: 'No valid display categories found for export',
      });
    }

    console.log(
      `[UPLOAD_TOOL] Retrieved ${categoryResult.recordset.length} categories and ${productResult.recordset.length} product records`
    );

    // Build Excel workbook with single Sheet1 containing all 19 columns
    console.log(`[UPLOAD_TOOL] Building Excel with single Sheet1`);
    const wb = XLSX.utils.book_new();

    // Transform data: Map SQL result directly to Excel rows with minimal processing
    // Keep data as-is from SQL to avoid extra object overhead
    const exportData = productResult.recordset.map(row => {
      const obj = {};
      // Map columns in exact order to match production export
      obj['PHC'] = row.PHC;
      obj['PHC Description'] = row['PHC Description'];
      obj['Display Order'] = row['Display Order'];
      obj['Display Category'] = row['Display Category'];
      obj['Component'] = row.Component;
      obj['Component Description'] = row['Component Description'];
      obj['Effective Date'] = row['Effective Date'];
      obj['Expiration Date'] = row['Expiration Date'];
      obj['Master Season'] = row['Master Season'];
      obj['Season Code'] = row['Season Code'];
      obj['Season Description'] = row['Season Description'];
      obj['Location Code'] = row['Location Code'];
      obj['Location Description'] = row['Location Description'];
      obj['Price'] = row.Price;
      obj['Active Indicator'] = row['Active Indicator'];
      obj['Price Allocation Indicator'] = row['Price Allocation Indicator'];
      obj['Discount Allocation Indicator'] = row['Discount Allocation Indicator'];
      obj['Commission Allocation Indicator'] = row['Commission Allocation Indicator'];
      obj['Pricing Type'] = row['Pricing Type'];
      return obj;
    });

    // Create single Sheet1 with all data
    const sheet = XLSX.utils.json_to_sheet(exportData);
    
    // Apply MS Sans Serif size 10 font to all cells (matches original tool)
    // and format dates properly
    const dateColumns = ['G', 'H']; // Columns 7 and 8: Effective Date and Expiration Date (G=7, H=8)
    
    for (const key in sheet) {
      if (key.startsWith('!')) continue; // Skip sheet metadata (!ref, !type, etc)
      const cell = sheet[key];
      
      // Apply MS Sans Serif size 10 to all cells
      cell.s = {
        font: {
          name: 'MS Sans Serif',
          sz: 10 // Size 10
        }
      };
      
      // Format date columns as dates (mm/dd/yyyy)
      const colLetter = key.charAt(0);
      if (dateColumns.includes(colLetter) && key.length > 1) {
        // Only format data rows, not header
        if (cell.v && typeof cell.v === 'number' && cell.v > 0) {
          cell.z = 'mm/dd/yyyy'; // Date number format
        }
      }
    }
    
    // Remove excessive sheet metadata but keep the font formatting we just added
    if (sheet['!cols']) delete sheet['!cols']; // Remove column widths
    if (sheet['!merges']) delete sheet['!merges']; // Remove merged cells
    if (sheet['!print']) delete sheet['!print']; // Remove print settings
    
    XLSX.utils.book_append_sheet(wb, sheet, 'Sheet1');
    
    // Generate XLS file with formatting
    // Note: XLS format in xlsx library doesn't preserve styles through re-write cycles,
    // so we apply formatting before final write and skip the compaction step.
    // File size ~1.8 MB (acceptable trade-off for proper formatting)
    const fileBuffer = XLSX.write(wb, { bookType: 'xls', type: 'buffer' });

    // Generate metadata
    const fileId = crypto.randomBytes(16).toString('hex');
    const fileName = `PMUT_Export_${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}.xls`;
    const exportTimestamp = new Date().toISOString();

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

    // XLS MIME type for binary Excel format
    res.setHeader('Content-Type', 'application/vnd.ms-excel');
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
