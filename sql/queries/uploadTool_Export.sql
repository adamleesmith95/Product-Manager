-- uploadTool_Export.sql
-- SQL queries for PMUT (Product Manager Upload Tool) export functionality
-- System Code: 181 | Function Code: 7786

-- Query 1: Fetch Display Categories with Product Count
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

-- Query 2: Fetch Product Headers with Location and Pricing Details
SELECT
  sph.product_header_code,
  sph.description AS product_description,
  sph.display_category_code,
  sdc.description AS display_category_name,
  sph.active_ind AS product_active,
  sph.last_update_ts AS product_updated,
  sphl.location_code,
  sphl.base_price,
  sphl.seasonal_price_ind,
  sphl.active_ind AS location_price_active,
  sphl.last_update_ts AS location_updated
FROM s_product_header sph
LEFT JOIN s_display_category sdc ON sph.display_category_code = sdc.display_category_code
LEFT JOIN s_product_header_location sphl ON sph.product_header_code = sphl.product_header_code
WHERE sph.display_category_code IN (@displayCategoryCodes)
  AND sph.active_ind = 'Y'
ORDER BY 
  sph.display_category_code,
  sph.product_header_code, 
  sphl.location_code;

-- Query 3: Validation Query - Check for Data Integrity Issues
SELECT
  COUNT(*) AS issue_count,
  'missing_location_prices' AS issue_type,
  'Product headers with no location pricing' AS issue_description
FROM s_product_header sph
LEFT JOIN s_product_header_location sphl ON sph.product_header_code = sphl.product_header_code
WHERE sphl.product_header_code IS NULL
  AND sph.display_category_code IN (@displayCategoryCodes)
  AND sph.active_ind = 'Y';

-- Query 4: Get Export Summary Statistics
SELECT
  COUNT(DISTINCT sph.product_header_code) AS total_products,
  COUNT(DISTINCT CASE WHEN sphl.location_code IS NOT NULL THEN sphl.location_code END) AS total_locations,
  COUNT(DISTINCT sphl.product_header_code) AS products_with_pricing,
  MIN(sph.last_update_ts) AS earliest_product_update,
  MAX(sph.last_update_ts) AS latest_product_update
FROM s_product_header sph
LEFT JOIN s_product_header_location sphl ON sph.product_header_code = sphl.product_header_code
WHERE sph.display_category_code IN (@displayCategoryCodes)
  AND sph.active_ind = 'Y';
