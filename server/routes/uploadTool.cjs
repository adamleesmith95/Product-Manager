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
    // Using available tables: s_product_header, s_product_header_location, s_display_category, s_product
    const productSql = `
      SELECT
        sph.product_header_code AS PHC,
        sph.description AS [PHC Description],
        ISNULL(sph.display_order, 0) AS [Display Order],
        ISNULL(sdc.description, 'N/A') AS [Display Category],
        ISNULL(sp.product_code, '') AS Component,
        ISNULL(sp.description, '') AS [Component Description],
        NULL AS [Effective Date],
        NULL AS [Expiration Date],
        NULL AS [Master Season],
        NULL AS [Season Code],
        NULL AS [Season Description],
        ISNULL(sphl.location_code, 'NULL') AS [Location Code],
        ISNULL(sl.description, 'NULL') AS [Location Description],
        ISNULL(CAST(sphl.base_price AS VARCHAR(20)), '0.00') AS Price,
        ISNULL(sph.active_ind, 'N') AS [Active Indicator],
        'Y' AS [Price Allocation Indicator],
        'Y' AS [Discount Allocation Indicator],
        'Y' AS [Commission Allocation Indicator],
        'S' AS [Pricing Type]
      FROM s_product_header sph
      LEFT JOIN s_display_category sdc ON sph.display_category_code = sdc.display_category_code
      LEFT JOIN s_product_header_location sphl ON sph.product_header_code = sphl.product_header_code
      LEFT JOIN dbo.s_location sl ON sphl.location_code = sl.location_code
      LEFT JOIN s_product sp ON 1=0
      WHERE sph.display_category_code IN (${categoryParams})
      ORDER BY sph.display_order, sph.product_header_code, sphl.location_code;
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

    // Transform data: Ensure NULL strings are converted to empty cells and format properly
    const exportData = productResult.recordset.map(row => ({
      'PHC': row.PHC,
      'PHC Description': row['PHC Description'],
      'Display Order': row['Display Order'],
      'Display Category': row['Display Category'],
      'Component': row.Component,
      'Component Description': row['Component Description'],
      'Effective Date': row['Effective Date'] === 'NULL' ? null : row['Effective Date'],
      'Expiration Date': row['Expiration Date'] === 'NULL' ? null : row['Expiration Date'],
      'Master Season': row['Master Season'] === 'NULL' ? null : row['Master Season'],
      'Season Code': row['Season Code'] === 'NULL' ? null : row['Season Code'],
      'Season Description': row['Season Description'] === 'NULL' ? null : row['Season Description'],
      'Location Code': row['Location Code'] === 'NULL' ? null : row['Location Code'],
      'Location Description': row['Location Description'] === 'NULL' ? null : row['Location Description'],
      'Price': row.Price,
      'Active Indicator': row['Active Indicator'],
      'Price Allocation Indicator': row['Price Allocation Indicator'],
      'Discount Allocation Indicator': row['Discount Allocation Indicator'],
      'Commission Allocation Indicator': row['Commission Allocation Indicator'],
      'Pricing Type': row['Pricing Type'],
    }));

    // Create single Sheet1 with all data
    const sheet = XLSX.utils.json_to_sheet(exportData);
    sheet['!cols'] = [
      { wch: 12 }, // PHC
      { wch: 25 }, // PHC Description
      { wch: 12 }, // Display Order
      { wch: 25 }, // Display Category
      { wch: 12 }, // Component
      { wch: 25 }, // Component Description
      { wch: 12 }, // Effective Date
      { wch: 12 }, // Expiration Date
      { wch: 25 }, // Master Season
      { wch: 12 }, // Season Code
      { wch: 25 }, // Season Description
      { wch: 12 }, // Location Code
      { wch: 25 }, // Location Description
      { wch: 12 }, // Price
      { wch: 12 }, // Active Indicator
      { wch: 18 }, // Price Allocation Indicator
      { wch: 20 }, // Discount Allocation Indicator
      { wch: 22 }, // Commission Allocation Indicator
      { wch: 12 }, // Pricing Type
    ];
    
    XLSX.utils.book_append_sheet(wb, sheet, 'Sheet1');

    // Generate file
    const fileId = crypto.randomBytes(16).toString('hex');
    const fileName = `PMUT_Export_${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}.xlsx`;
    const exportTimestamp = new Date().toISOString();
    const fileBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'buffer' });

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

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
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
