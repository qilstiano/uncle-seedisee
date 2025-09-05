// scrape.js
import fs from 'fs-extra';
import path from 'path';
import { fileURLToPath } from 'url';

// Get the directory name in ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_URL = 'https://prd-tmp.cdn.gowhere.gov.sg/assets/cdcvouchersgowhere/data.gzip?v=2';
const DATA_DIR = path.join(__dirname, 'data');
const LATEST_DATA_PATH = path.join(DATA_DIR, 'latest.json');
const README_PATH = path.join(__dirname, 'README.md');

// Ensure data directory exists
fs.ensureDirSync(DATA_DIR);

// Initialize README if it doesn't exist
if (!fs.existsSync(README_PATH)) {
  fs.writeFileSync(README_PATH, `# CDC Vouchers Merchant Data\n\n<!-- CHANGELOG_ENTRIES -->\n`);
  console.log('Created README.md file');
}

async function scrapeData() {
  try {
    console.log('Fetching data from:', DATA_URL);
    
    // Fetch the data
    const response = await fetch(DATA_URL);
    
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    // Parse the JSON data directly
    const data = await response.json();
    console.log(`Successfully fetched data with ${data.locations?.length || 0} locations`);

    // Extract the locations array from the response
    const { locations: newLocations, lastUpdated } = data;

    // Get the last updated date from latest.json if it exists
    let oldLocations = [];
    let previousLastUpdated = null;
    
    try {
      const latestData = fs.readJsonSync(LATEST_DATA_PATH);
      oldLocations = latestData.locations || [];
      previousLastUpdated = latestData.lastUpdated;
      console.log(`Loaded previous data with ${oldLocations.length} locations`);
    } catch (error) {
      console.log('No previous data found, starting fresh');
    }

    if (previousLastUpdated === lastUpdated) {
      console.log('Same date as latest data, no changes to process.');
      return { data, changes: null };
    }

    const date = new Date(lastUpdated);
    date.setUTCHours(date.getUTCHours() + 8); // Convert to SGT
    const isoDate = date.toISOString().split('T')[0];

    // Process changes
    const changes = await processChanges({
      oldLocations,
      newLocations,
      date: isoDate,
    });

    // Update latest data
    fs.writeJsonSync(LATEST_DATA_PATH, data, { spaces: 2 });
    console.log('Data saved to latest.json');

    return { data, changes };
  } catch (error) {
    console.error('Error scraping data:', error);
    process.exit(1);
  }
}

async function processChanges({ oldLocations, newLocations, date }) {
  // If no previous data exists, just note that we're starting fresh
  if (oldLocations.length === 0) {
    console.log('No previous data found. Saving current data as baseline.');
    return {
      added: newLocations,
      removed: [],
      changed: [],
      date
    };
  }

  // Create maps for easier comparison
  const oldMap = new Map();
  const newMap = new Map();

  oldLocations.forEach((item) => oldMap.set(item.id, item));
  newLocations.forEach((item) => newMap.set(item.id, item));

  // Find added, removed, and changed items
  const added = [];
  const removed = [];
  const changed = [];

  // Find added and changed items
  for (const [id, newItem] of newMap.entries()) {
    if (!oldMap.has(id)) {
      added.push(newItem);
    } else {
      const oldItem = oldMap.get(id);
      // Compare specific fields to detect changes (case-insensitive for text fields)
      const hasChanged =
        (oldItem.name || '').toLowerCase() !==
          (newItem.name || '').toLowerCase() ||
        (oldItem.address || '').toLowerCase() !==
          (newItem.address || '').toLowerCase() ||
        oldItem.LAT !== newItem.LAT ||
        oldItem.LON !== newItem.LON;

      if (hasChanged) {
        changed.push({
          old: oldItem,
          new: newItem,
        });
      }
    }
  }

  // Find removed items
  for (const [id, oldItem] of oldMap.entries()) {
    if (!newMap.has(id)) {
      removed.push(oldItem);
    }
  }

  // Only update README if there are changes
  if (added.length > 0 || removed.length > 0 || changed.length > 0) {
    const oldCount = oldLocations.length;
    const newCount = newLocations.length;
    
    updateReadme({
      date,
      added,
      removed,
      changed,
      oldCount,
      newCount,
    });
    
    console.log(
      `Changes detected: ${added.length} added, ${removed.length} removed, ${changed.length} changed`,
    );
  } else {
    console.log('No changes detected');
  }

  return {
    added,
    removed,
    changed,
    date
  };
}

const COORDS_DECIMAL_PLACES = 5;
function updateReadme({ date, added, removed, changed, oldCount, newCount }) {
  // Don't do anything if there are no changes
  if (added.length === 0 && removed.length === 0 && changed.length === 0) {
    return;
  }

  let readmeContent = fs.readFileSync(README_PATH, 'utf8');

  // Create the changelog entry
  let changelogEntry = `<details open><summary>\n\n## ${date}\n\n</summary>\n\n`;
  if (oldCount !== newCount) {
    changelogEntry += `Total locations: ${oldCount.toLocaleString()} → ${newCount.toLocaleString()}\n\n`;
  }

  if (added.length > 0) {
    changelogEntry += `- <details><summary>Added (${added.length})</summary>\n\n`;
    changelogEntry += `  | Name | Address | Coordinates |\n  |---|---|---|\n`;
    added.forEach((item) => {
      changelogEntry += `  | ${item.name} | ${item.address} | ${
        item.LAT && item.LON
          ? `<span title="${item.LAT},${item.LON}">${item.LAT.toFixed(
              COORDS_DECIMAL_PLACES,
            )}, ${item.LON.toFixed(COORDS_DECIMAL_PLACES)}</span>`
          : 'N/A'
      } |\n`;
    });
    changelogEntry += '\n  </details>\n\n';
  }

  if (removed.length > 0) {
    changelogEntry += `- <details><summary>Removed (${removed.length})</summary>\n\n`;
    changelogEntry += `  | Name | Address | Coordinates |\n  |---|---|---|\n`;
    removed.forEach((item) => {
      changelogEntry += `  | ${item.name} | ${item.address} | ${
        item.LAT && item.LON
          ? `<span title="${item.LAT},${item.LON}">${item.LAT.toFixed(
              COORDS_DECIMAL_PLACES,
            )}, ${item.LON.toFixed(COORDS_DECIMAL_PLACES)}</span>`
          : 'N/A'
      } |\n`;
    });
    changelogEntry += '\n  </details>\n\n';
  }

  if (changed.length > 0) {
    changelogEntry += `- <details><summary>Changed (${changed.length})</summary>\n\n`;
    changelogEntry += `  | Name | Address | Coordinates |\n  |---|---|---|\n`;
    changed.forEach((change) => {
      changelogEntry += `  | ${
        change.old.name !== change.new.name
          ? `<del>${change.old.name}</del><br>`
          : ''
      }${change.new.name} | ${
        change.old.address !== change.new.address
          ? `<del>${change.old.address}</del><br>`
          : ''
      }${change.new.address} | ${
        change.old.LAT && change.old.LON
          ? change.old.LAT !== change.new.LAT ||
            change.old.LON !== change.new.LON
            ? `<del title="${change.old.LAT},${
                change.old.LON
              }">${change.old.LAT.toFixed(
                COORDS_DECIMAL_PLACES,
              )}, ${change.old.LON.toFixed(COORDS_DECIMAL_PLACES)}</del><br>`
            : ''
          : 'N/A<br>'
      }${
        change.new.LAT && change.new.LON
          ? `<span title="${change.new.LAT},${
              change.new.LON
            }">${change.new.LAT.toFixed(
              COORDS_DECIMAL_PLACES,
            )}, ${change.new.LON.toFixed(COORDS_DECIMAL_PLACES)}</span>`
          : 'N/A'
      } |\n`;
    });
    changelogEntry += '\n  </details>\n\n';
  }

  // Close the main details tag
  changelogEntry += '</details>';

  // Find the placeholder comment to insert the new changelog
  const placeholderPos = readmeContent.indexOf('<!-- CHANGELOG_ENTRIES -->');

  if (placeholderPos !== -1) {
    // Insert the new changelog entry after the placeholder
    readmeContent = [
      readmeContent.slice(
        0,
        placeholderPos + '<!-- CHANGELOG_ENTRIES -->'.length,
      ),
      '\n\n',
      changelogEntry,
      readmeContent.slice(placeholderPos + '<!-- CHANGELOG_ENTRIES -->'.length),
    ].join('');
  } else {
    // Fallback to the old method if placeholder is not found
    const headerEndPos = readmeContent.indexOf('\n\n') + 2;
    readmeContent = [
      readmeContent.slice(0, headerEndPos),
      changelogEntry,
      readmeContent.slice(headerEndPos),
    ].join('');
  }

  // Write the updated content back to README.md
  fs.writeFileSync(README_PATH, readmeContent);

  console.log(`README.md updated with changes for ${date}`);
}

// Run the scraper
scrapeData().then((result) => {
  if (result.data) {
    console.log('Scraping completed successfully!');
    console.log(`Found ${result.data.locations.length} merchants`);
  }
});