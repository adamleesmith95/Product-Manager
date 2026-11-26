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

    // Query 2: Get product headers with pricing details
    const productSql = `
      SELECT
        sph.product_header_code,
        sph.description AS product_description,
        sph.display_category_code,
        sph.active_ind AS product_active,
        spc.product_component_code,
        spc.description AS component_description,
        spr.price_range_code,
        spr.base_price,
        sprl.location_code,
        sprl.location_price,
        sps.price_season_code,
        sps.description AS season_description
      FROM s_product_header sph
      LEFT JOIN s_product_component spc 
        ON sph.product_header_code = spc.product_header_code
      LEFT JOIN s_price_range spr 
        ON sph.product_header_code = spr.product_header_code
      LEFT JOIN s_price_range_location sprl 
        ON spr.price_range_code = sprl.price_range_code
      LEFT JOIN s_price_season sps 
        ON spr.price_season_code = sps.price_season_code
      WHERE sph.display_category_code IN (${categoryParams})
        AND sph.active_ind = 'Y'
      ORDER BY sph.product_header_code, spc.product_component_code, spr.price_range_code;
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

    // Build Excel workbook
    const wb = XLSX.utils.book_new();

    // Sheet 1: Category Summary
    const categorySheet = XLSX.utils.json_to_sheet(categoryResult.recordset);
    categorySheet['!cols'] = [
      { wch: 25 }, // display_category_code
      { wch: 40 }, // category_description
      { wch: 12 }, // display_order
      { wch: 25 }, // display_group_code
      { wch: 40 }, // group_description
      { wch: 15 }, // product_count
    ];
    XLSX.utils.book_append_sheet(wb, categorySheet, 'Categories');

    // Sheet 2: Product Headers & Pricing
    const productSheet = XLSX.utils.json_to_sheet(productResult.recordset);
    productSheet['!cols'] = [
      { wch: 25 }, // product_header_code
      { wch: 40 }, // product_description
      { wch: 25 }, // display_category_code
      { wch: 12 }, // product_active
      { wch: 25 }, // product_component_code
      { wch: 40 }, // component_description
      { wch: 25 }, // price_range_code
      { wch: 12 }, // base_price
      { wch: 25 }, // location_code
      { wch: 12 }, // location_price
      { wch: 25 }, // price_season_code
      { wch: 40 }, // season_description
    ];
    XLSX.utils.book_append_sheet(wb, productSheet, 'Products');

    // Sheet 3: Metadata
    const exportTimestamp = new Date().toISOString();
    const metadataSheet = XLSX.utils.json_to_sheet([
      {
        'Export Metadata': 'Value',
        'Generated At': exportTimestamp,
        'System Code': '181',
        'System Function': 'PMUT',
        'Display Categories': displayCategoryCodes.join('; '),
        'Total Categories': categoryResult.recordset.length,
        'Total Products': productResult.recordset.length,
      },
    ]);
    XLSX.utils.book_append_sheet(wb, metadataSheet, 'Metadata');

    // Generate file
    const fileId = crypto.randomBytes(16).toString('hex');
    const fileName = `PMUT_Export_${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}.xlsx`;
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
