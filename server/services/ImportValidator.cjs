/* eslint-disable no-console */
const ExcelJS = require('exceljs');
const { getPool } = require('../db/pool.cjs');
const sql = require('mssql/msnodesqlv8');

/**
 * ImportValidator
 * Handles Excel file parsing, validation, and pricing type detection
 * 
 * Pricing Type Detection:
 * - S (Season): master_pricing_season_code present, no location_code
 * - D (Date-range): effective_date/expiration_date present, no location_code
 * - LS (Season+Location): master_pricing_season_code + location_code present
 * - LD (Date-range+Location): effective_date/expiration_date + location_code present
 */
class ImportValidator {
  // Expected column headers (19 columns total) - matches PMUT export format
  static REQUIRED_COLUMNS = [
    'PHC',
    'PHC Description',
    'Display Order',
    'Display Category',
    'Component',
    'Component Description',
    'Effective Date',
    'Expiration Date',
    'Master Season',
    'Season Code',
    'Season Description',
    'Location Code',
    'Location Description',
    'Price',
    'Active Indicator',
    'Price Allocation Indicator',
    'Discount Allocation Indicator',
    'Commission Allocation Indicator',
    'Pricing Type',
  ];

  // Map display column names to database field names for internal processing
  static COLUMN_MAPPING = {
    'PHC': 'product_header_code',
    'PHC Description': 'phc_description',
    'Display Order': 'display_order',
    'Display Category': 'display_category_code',
    'Component': 'product_component_code',
    'Component Description': 'component_description',
    'Effective Date': 'effective_date',
    'Expiration Date': 'expiration_date',
    'Master Season': 'master_pricing_season_code',
    'Season Code': 'season_code',
    'Season Description': 'season_description',
    'Location Code': 'location_code',
    'Location Description': 'location_description',
    'Price': 'price',
    'Active Indicator': 'active_indicator',
    'Price Allocation Indicator': 'price_allocation_indicator',
    'Discount Allocation Indicator': 'discount_allocation_indicator',
    'Commission Allocation Indicator': 'commission_allocation_indicator',
    'Pricing Type': 'pricing_type',
  };

  /**
   * Parse Excel file and extract headers/rows
   */
  static async parseExcelFile(buffer) {
    console.log('[ImportValidator] Parsing Excel file');
    try {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer);
      
      const worksheet = workbook.worksheets[0];
      if (!worksheet) {
        throw new Error('No worksheets found in Excel file');
      }

      console.log(`[ImportValidator] Found ${worksheet.rowCount} rows in worksheet`);

      // Extract headers from first row
      const headerRow = worksheet.getRow(1);
      const headers = [];
      headerRow.eachCell((cell) => {
        headers.push(cell.value ? String(cell.value).trim() : '');
      });

      console.log(`[ImportValidator] Extracted ${headers.length} headers`);

      // Validate column count
      if (headers.length !== ImportValidator.REQUIRED_COLUMNS.length) {
        throw new Error(
          `Invalid column count: expected ${ImportValidator.REQUIRED_COLUMNS.length}, got ${headers.length}`
        );
      }

      // Validate header names (case-insensitive comparison)
      const headerLower = headers.map(h => h.toLowerCase());
      const requiredLower = ImportValidator.REQUIRED_COLUMNS.map(h => h.toLowerCase());
      
      for (let i = 0; i < requiredLower.length; i++) {
        if (headerLower[i] !== requiredLower[i]) {
          throw new Error(
            `Column ${i + 1} mismatch: expected "${ImportValidator.REQUIRED_COLUMNS[i]}", got "${headers[i]}"`
          );
        }
      }

      // Extract data rows (skip header row)
      const rows = [];
      worksheet.eachRow((row, rowIndex) => {
        if (rowIndex === 1) return; // Skip header

        const rowData = {};
        row.eachCell((cell, colIndex) => {
          const displayColumnName = ImportValidator.REQUIRED_COLUMNS[colIndex - 1];
          const dbColumnName = ImportValidator.COLUMN_MAPPING[displayColumnName];
          // The original export writes the literal text NULL for blank cells.
          const isNullText = typeof cell.value === 'string' && cell.value.trim().toUpperCase() === 'NULL';
          rowData[dbColumnName] = isNullText ? null : cell.value;
        });
        rows.push(rowData);
      });

      console.log(`[ImportValidator] Successfully parsed ${rows.length} data rows`);
      return { headers, rows };
    } catch (err) {
      console.error('[ImportValidator] Parse error:', err.message);
      throw new Error(`Failed to parse Excel file: ${err.message}`);
    }
  }

  /**
   * Detect pricing type for a single row
   * Returns: 'S', 'D', 'LS', 'LD', or 'ERROR'
   */
  static detectPricingType(row) {
    const hasEffectiveDate = row.effective_date && String(row.effective_date).trim();
    const hasExpirationDate = row.expiration_date && String(row.expiration_date).trim();
    const hasSeason = row.master_pricing_season_code && String(row.master_pricing_season_code).trim();
    const hasLocation = row.location_code && String(row.location_code).trim();

    const hasDates = hasEffectiveDate || hasExpirationDate;

    // Date-range + Location
    if (hasDates && hasLocation) {
      return 'LD';
    }

    // Date-range only
    if (hasDates && !hasLocation) {
      return 'D';
    }

    // Season + Location
    if (hasSeason && hasLocation) {
      return 'LS';
    }

    // Season only
    if (hasSeason && !hasLocation) {
      return 'S';
    }

    // No type indicators
    return 'ERROR';
  }

  /**
   * Validate a single row
   * Returns array of validation errors (empty = valid)
   */
  static async validateRow(row, rowIndex, type) {
    const errors = [];

    // Validate required fields
    if (!row.product_header_code || !String(row.product_header_code).trim()) {
      errors.push({
        rowIndex,
        column: 'product_header_code',
        message: 'Product Header Code (PHC) is required',
      });
    }

    if (!row.product_component_code || !String(row.product_component_code).trim()) {
      errors.push({
        rowIndex,
        column: 'product_component_code',
        message: 'Product Component Code is required',
      });
    }

    // Type-specific validation
    if (type === 'S' || type === 'LS') {
      if (!row.master_pricing_season_code || !String(row.master_pricing_season_code).trim()) {
        errors.push({
          rowIndex,
          column: 'master_pricing_season_code',
          message: 'Master Pricing Season is required for Season pricing types',
        });
      }
    }

    if (type === 'D' || type === 'LD') {
      if (!row.effective_date || !String(row.effective_date).trim()) {
        errors.push({
          rowIndex,
          column: 'effective_date',
          message: 'Effective Date is required for Date-range pricing types',
        });
      }
      if (!row.expiration_date || !String(row.expiration_date).trim()) {
        errors.push({
          rowIndex,
          column: 'expiration_date',
          message: 'Expiration Date is required for Date-range pricing types',
        });
      }
    }

    if (type === 'LS' || type === 'LD') {
      if (!row.location_code || !String(row.location_code).trim()) {
        errors.push({
          rowIndex,
          column: 'location_code',
          message: 'Location Code is required for Location-based pricing types',
        });
      }
    }

    // Validate pricing fields - in PMUT export format, we have a single "Price" column
    if (!row.price || !String(row.price).trim()) {
      errors.push({
        rowIndex,
        column: 'Price',
        message: 'Price is required',
      });
    }

    // Validate date format if present
    if (row.effective_date) {
      const dateVal = String(row.effective_date).trim();
      if (dateVal && isNaN(Date.parse(dateVal))) {
        errors.push({
          rowIndex,
          column: 'effective_date',
          message: `Invalid date format: "${dateVal}"`,
        });
      }
    }

    if (row.expiration_date) {
      const dateVal = String(row.expiration_date).trim();
      if (dateVal && isNaN(Date.parse(dateVal))) {
        errors.push({
          rowIndex,
          column: 'expiration_date',
          message: `Invalid date format: "${dateVal}"`,
        });
      }
    }

    return errors;
  }

  /**
   * Validate row against database (entity existence checks)
   * Returns array of validation errors
   */
  static async validateAgainstDatabase(row, rowIndex) {
    const errors = [];
    const pool = await getPool();

    try {
      // Validate PHC exists
      const phcCode = String(row.product_header_code).trim();
      const phcResult = await pool.request()
        .input('phcCode', sql.NVarChar, phcCode)
        .query('SELECT 1 FROM s_product_header WHERE product_header_code = @phcCode');

      if (phcResult.recordset.length === 0) {
        errors.push({
          rowIndex,
          column: 'product_header_code',
          message: `Product Header Code "${phcCode}" not found in database`,
        });
      } else {
        // Validate Component exists for this PHC
        const componentCode = String(row.product_component_code).trim();
        const compResult = await pool.request()
          .input('componentCode', sql.NVarChar, componentCode)
          .query(`
            SELECT 1 FROM s_product
            WHERE product_code = @componentCode
          `);

        if (compResult.recordset.length === 0) {
          errors.push({
            rowIndex,
            column: 'product_component_code',
            message: `Component "${componentCode}" not found in database`,
          });
        }
      }

      // Validate Season if present
      if (row.master_pricing_season_code) {
        const seasonCode = String(row.master_pricing_season_code).trim();
        if (seasonCode) {
          // The export's "Master Season" column holds the Description, so accept a
          // description, a bare numeric code, or a trailing "(code)".
          const codeMatch = seasonCode.match(/^(\d+)$|\((\d+)\)\s*$/);
          const parsedCode = codeMatch ? parseInt(codeMatch[1] || codeMatch[2], 10) : null;
          const seasonResult = await pool.request()
            .input('seasonDesc', sql.NVarChar, seasonCode)
            .input('seasonCode', sql.Int, parsedCode)
            .query(`
              SELECT 1 FROM dbo.MasterPricingSeason
              WHERE Description = @seasonDesc OR MasterPricingSeasonCode = @seasonCode
            `);

          if (seasonResult.recordset.length === 0) {
            errors.push({
              rowIndex,
              column: 'master_pricing_season_code',
              message: `Master Pricing Season "${seasonCode}" not found in database`,
            });
          }
        }
      }

      // Validate Location if present
      if (row.location_code) {
        const locationCode = String(row.location_code).trim();
        if (locationCode) {
          const locResult = await pool.request()
            .input('locationCode', sql.NVarChar, locationCode)
            .query('SELECT 1 FROM s_location WHERE location_code = @locationCode');

          if (locResult.recordset.length === 0) {
            errors.push({
              rowIndex,
              column: 'location_code',
              message: `Location "${locationCode}" not found in database`,
            });
          }
        }
      }
    } catch (err) {
      console.error('[ImportValidator] Database validation error:', err.message);
      errors.push({
        rowIndex,
        column: 'database',
        message: `Database validation error: ${err.message}`,
      });
    }

    return errors;
  }

  /**
   * Validate date ranges and detect gaps
   * Returns array of validation warnings
   */
  static async validateDateRanges(rows, type) {
    const warnings = [];

    if (type !== 'D' && type !== 'LD') {
      return warnings; // Date range validation only for date-based types
    }

    // Group rows by PHC + Component
    const groupedByPhcComponent = {};
    rows.forEach((row, idx) => {
      if (!row.effective_date || !row.expiration_date) return;

      const phcCode = String(row.product_header_code).trim();
      const componentCode = String(row.product_component_code).trim();
      const key = `${phcCode}|${componentCode}|${String(row.location_code ?? '').trim()}`;

      if (!groupedByPhcComponent[key]) {
        groupedByPhcComponent[key] = [];
      }
      groupedByPhcComponent[key].push({ ...row, originalIndex: idx });
    });

    // Check each PHC+Component group for gaps and overlaps
    for (const [key, groupRows] of Object.entries(groupedByPhcComponent)) {
      if (groupRows.length < 2) continue; // Need at least 2 rows to check gaps

      try {
        // Sort by effective date
        groupRows.sort((a, b) => {
          const dateA = new Date(a.effective_date);
          const dateB = new Date(b.effective_date);
          return dateA - dateB;
        });

        // Check for gaps (warnings only)
        for (let i = 0; i < groupRows.length - 1; i++) {
          const current = groupRows[i];
          const next = groupRows[i + 1];

          const currentExp = new Date(current.expiration_date);
          const nextEff = new Date(next.effective_date);

          // Gap exists if next effective date is after current expiration date
          if (nextEff > currentExp) {
            const daysDiff = Math.ceil((nextEff - currentExp) / (1000 * 60 * 60 * 24));
            warnings.push({
              rowIndex: next.originalIndex,
              column: 'effective_date',
              message: `Date gap detected in product ${key.split('|')[0]}: gap of ${daysDiff} days from ${current.expiration_date} to ${next.effective_date}`,
              severity: 'warning',
            });
          }

          // Check for overlaps (errors, not warnings)
          if (nextEff <= currentExp) {
            // This is an overlap - but treating as warning to be consistent with requirements
            warnings.push({
              rowIndex: next.originalIndex,
              column: 'effective_date',
              message: `Overlapping date range detected in product ${key.split('|')[0]}: ${next.effective_date} overlaps with previous range ending ${current.expiration_date}`,
              severity: 'warning',
            });
          }
        }
      } catch (err) {
        console.warn('[ImportValidator] Date range validation error:', err.message);
      }
    }

    return warnings;
  }

  /**
   * Main validation orchestration
   * Returns complete validation result
   */
  static async validateFile(buffer) {
    console.log('[ImportValidator] Starting file validation');
    const result = {
      valid: true,
      errorCount: 0,
      warningCount: 0,
      recordCount: 0,
      typeBreakdown: { S: 0, D: 0, LS: 0, LD: 0 },
      errors: [],
      warnings: [],
      typeMap: {}, // Maps row index to type
    };

    try {
      // Step 1: Parse file
      const { rows } = await ImportValidator.parseExcelFile(buffer);
      result.recordCount = rows.length;

      if (rows.length === 0) {
        result.valid = false;
        result.errors.push({
          rowIndex: 0,
          column: 'file',
          message: 'No data rows found in file (must have at least 1 data row)',
        });
        result.errorCount = 1;
        return result;
      }

      // Step 2: Type detection + basic validation for each row
      const rowsByType = { S: [], D: [], LS: [], LD: [] };

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const type = ImportValidator.detectPricingType(row);

        if (type === 'ERROR') {
          result.errors.push({
            rowIndex: i + 2, // +2 because row 1 is header, row index 0 is first data row
            column: 'pricing type',
            message: 'Could not determine pricing type: must have either Season code or Date range (Effective/Expiration dates)',
          });
          result.errorCount++;
          result.valid = false;
          continue;
        }

        result.typeMap[i] = type;
        result.typeBreakdown[type]++;
        rowsByType[type].push({ ...row, originalRowIndex: i });

        // Validate required fields for this type
        const typeErrors = await ImportValidator.validateRow(row, i + 2, type);
        result.errors.push(...typeErrors);
        result.errorCount += typeErrors.length;
      }

      if (result.errorCount > 0) {
        result.valid = false;
      }

      // Step 3: Database validation (only for rows that passed type detection)
      console.log('[ImportValidator] Running database validation');
      for (let i = 0; i < rows.length; i++) {
        if (result.typeMap[i]) {
          const dbErrors = await ImportValidator.validateAgainstDatabase(rows[i], i + 2);
          result.errors.push(...dbErrors);
          result.errorCount += dbErrors.length;
        }
      }

      if (result.errorCount > 0) {
        result.valid = false;
      }

      // Step 4: Date range validation (only for date-based types)
      console.log('[ImportValidator] Running date range validation');
      for (const [type, typeRows] of Object.entries(rowsByType)) {
        if (type === 'D' || type === 'LD') {
          const dateWarnings = await ImportValidator.validateDateRanges(typeRows, type);
          result.warnings.push(...dateWarnings);
          result.warningCount += dateWarnings.length;
        }
      }

      console.log(`[ImportValidator] Validation complete: valid=${result.valid}, errors=${result.errorCount}, warnings=${result.warningCount}`);
      return result;
    } catch (err) {
      console.error('[ImportValidator] Validation error:', err.message);
      result.valid = false;
      result.errors.push({
        rowIndex: 0,
        column: 'file',
        message: `Validation error: ${err.message}`,
      });
      result.errorCount++;
      return result;
    }
  }
}

module.exports = ImportValidator;
