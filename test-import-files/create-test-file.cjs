const ExcelJS = require("exceljs");

const workbook = new ExcelJS.Workbook();
const worksheet = workbook.addWorksheet("Sheet1");

// 19-column headers matching PMUT export format - MUST match ImportValidator.REQUIRED_COLUMNS
const headers = [
  "PHC",
  "PHC Description",
  "Display Order",
  "Display Category",
  "Component",
  "Component Description",
  "Effective Date",
  "Expiration Date",
  "Master Season",
  "Season Code",
  "Season Description",
  "Location Code",
  "Location Description",
  "Price",
  "Active Indicator",
  "Price Allocation Indicator",
  "Discount Allocation Indicator",
  "Commission Allocation Indicator",
  "Pricing Type"
];

worksheet.addRow(headers);

// Add test row - Season type (S): has Master Season, no dates, no location
worksheet.addRow([
  "177638",           // PHC
  "TESTPHC",          // PHC Description
  "1",                // Display Order
  "7976",             // Display Category
  "76239",            // Component
  "TESTCOMP",         // Component Description
  "",                 // Effective Date (empty for Season type)
  "",                 // Expiration Date (empty for Season type)
  "251",              // Master Season
  "S251",             // Season Code
  "Test Season",      // Season Description
  "",                 // Location Code (empty for Season type)
  "",                 // Location Description
  "150.00",           // Price
  "Y",                // Active Indicator
  "Y",                // Price Allocation Indicator
  "Y",                // Discount Allocation Indicator
  "Y",                // Commission Allocation Indicator
  "S"                 // Pricing Type
]);

// Add another Season record
worksheet.addRow([
  "177638",
  "TESTPHC",
  "1",
  "7976",
  "76239",
  "TESTCOMP",
  "",
  "",
  "251",
  "S251",
  "Test Season",
  "",
  "",
  "180.00",
  "Y",
  "Y",
  "Y",
  "Y",
  "S"
]);

workbook.xlsx.writeFile("C:\\Dev\\Manage-Products\\test-import-files\\test-import-season.xlsx");
console.log("Test file created successfully");

