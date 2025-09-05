// generate-csv.js
import fs from 'fs-extra';
import path from 'path';
import { fileURLToPath } from 'url';

// Get the directory name in ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, 'data');
const LATEST_DATA_PATH = path.join(DATA_DIR, 'latest.json');
const CSV_PATH = path.join(DATA_DIR, 'merchants.csv');

function generateCSV() {
  try {
    // Read the latest data
    const data = fs.readJsonSync(LATEST_DATA_PATH);
    const merchants = data.locations || [];
    
    if (merchants.length === 0) {
      console.log('No merchant data found. Run the scraper first with: npm run scrape');
      return;
    }
    
    // Create CSV header
    let csvContent = 'ID,Name,Address,PostalCode,Type,Latitude,Longitude\n';
    
    // Add each merchant to CSV
    merchants.forEach(merchant => {
      const row = [
        `"${merchant.id || ''}"`,
        `"${(merchant.name || '').replace(/"/g, '""')}"`,
        `"${(merchant.address || '').replace(/"/g, '""')}"`,
        `"${merchant.postalCode || ''}"`,
        `"${merchant.type || ''}"`,
        merchant.LAT || '',
        merchant.LON || ''
      ].join(',');
      
      csvContent += row + '\n';
    });
    
    // Write CSV file
    fs.writeFileSync(CSV_PATH, csvContent);
    console.log(`CSV file generated with ${merchants.length} merchants: ${CSV_PATH}`);
    
  } catch (error) {
    console.error('Error generating CSV:', error.message);
    if (error.code === 'ENOENT') {
      console.log('Please run the scraper first with: npm run scrape');
    }
  }
}

// Run CSV generation
generateCSV();