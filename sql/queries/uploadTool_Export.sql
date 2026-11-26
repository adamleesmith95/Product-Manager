-- uploadTool_Export.sql
-- SQL queries for PMUT (Product Manager Upload Tool) export functionality
-- System Code: 181 | Function Code: 7786

-- Query 1: Fetch Display Categories with Product Count
-- This query retrieves all display categories and counts associated product headers
SELECT
  sdc.display_category_code,
  sdc.description AS category_description,
  sdc.display_order,
  sdg.display_group_code,
  sdg.description AS group_description,
  COUNT(DISTINCT sph.product_header_code) AS product_count,
  MAX(sph.last_update_ts) AS last_updated
FROM s_display_category sdc
LEFT JOIN s_display_group sdg ON sdc.display_group_code = sdg.display_group_code
LEFT JOIN s_product_header sph ON sph.display_category_code = sdc.display_category_code
WHERE sdc.display_category_code IN (@displayCategoryCodes)
  AND sdc.active_ind = 'Y'
GROUP BY sdc.display_category_code, sdc.description, sdc.display_order, 
         sdg.display_group_code, sdg.description
ORDER BY sdc.display_order, sdc.description;

-- Query 2: Fetch Product Headers with Component and Pricing Details
-- This query retrieves all product headers, components, and pricing for selected categories
-- Joins handle nullable relationships gracefully
SELECT
  sph.product_header_code,
  sph.description AS product_description,
  sph.display_category_code,
  sph.active_ind AS product_active,
  sph.last_update_ts AS product_updated,
  spc.product_component_code,
  spc.description AS component_description,
  spc.active_ind AS component_active,
  spr.price_range_code,
  spr.base_price,
  spr.active_ind AS price_range_active,
  sprl.location_code,
  sprl.location_price,
  sprl.active_ind AS location_price_active,
  sps.price_season_code,
  sps.description AS season_description,
  sps.start_date AS season_start,
  sps.end_date AS season_end,
  sps.active_ind AS season_active
FROM s_product_header sph
LEFT JOIN s_product_component spc 
  ON sph.product_header_code = spc.product_header_code
LEFT JOIN s_price_range spr 
  ON sph.product_header_code = spr.product_header_code
LEFT JOIN s_price_range_location sprl 
  ON spr.price_range_code = sprl.price_range_code
LEFT JOIN s_price_season sps 
  ON spr.price_season_code = sps.price_season_code
WHERE sph.display_category_code IN (@displayCategoryCodes)
  AND sph.active_ind = 'Y'
ORDER BY 
  sph.product_header_code, 
  spc.product_component_code, 
  spr.price_range_code,
  sprl.location_code;

-- Query 3: Validation Query - Check for Data Integrity Issues
-- This query identifies potential data quality issues before export
-- Returns counts of issues grouped by type
SELECT
  COUNT(*) AS issue_count,
  'missing_category' AS issue_type,
  'Product headers with no display category' AS issue_description
FROM s_product_header sph
WHERE sph.display_category_code IS NULL
  AND sph.product_header_code IN (
    SELECT DISTINCT product_header_code 
    FROM s_product_header 
    WHERE display_category_code IN (@displayCategoryCodes)
  )

UNION ALL

SELECT
  COUNT(*),
  'missing_pricing',
  'Product headers with no pricing data'
FROM s_product_header sph
WHERE sph.product_header_code NOT IN (
  SELECT DISTINCT product_header_code FROM s_price_range
)
  AND sph.display_category_code IN (@displayCategoryCodes)
  AND sph.active_ind = 'Y'

UNION ALL

SELECT
  COUNT(*),
  'orphaned_components',
  'Components referencing invalid product headers'
FROM s_product_component spc
WHERE spc.product_header_code NOT IN (
  SELECT product_header_code FROM s_product_header
)
  AND spc.product_header_code IN (
    SELECT spc2.product_header_code
    FROM s_product_component spc2
    JOIN s_product_header sph2 ON spc2.product_header_code = sph2.product_header_code
    WHERE sph2.display_category_code IN (@displayCategoryCodes)
  );

-- Query 4: Get Export Summary Statistics
-- This query provides metadata about the export (record counts, date ranges, etc.)
SELECT
  COUNT(DISTINCT sph.product_header_code) AS total_products,
  COUNT(DISTINCT spc.product_component_code) AS total_components,
  COUNT(DISTINCT spr.price_range_code) AS total_price_ranges,
  COUNT(DISTINCT CASE WHEN spr.price_range_code IS NOT NULL THEN sprl.location_code END) AS total_locations,
  COUNT(DISTINCT CASE WHEN sps.price_season_code IS NOT NULL THEN sps.price_season_code END) AS total_seasons,
  MIN(sps.start_date) AS earliest_season_start,
  MAX(sps.end_date) AS latest_season_end,
  MAX(sph.last_update_ts) AS last_product_update
FROM s_product_header sph
LEFT JOIN s_product_component spc ON sph.product_header_code = spc.product_header_code
LEFT JOIN s_price_range spr ON sph.product_header_code = spr.product_header_code
LEFT JOIN s_price_range_location sprl ON spr.price_range_code = sprl.price_range_code
LEFT JOIN s_price_season sps ON spr.price_season_code = sps.price_season_code
WHERE sph.display_category_code IN (@displayCategoryCodes)
  AND sph.active_ind = 'Y';
