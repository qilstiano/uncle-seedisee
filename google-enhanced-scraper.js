// ai-enhanced-google-scraper.js
import fs from 'fs-extra';
import path from 'path';
import { fileURLToPath } from 'url';
import { JSDOM } from 'jsdom';
import fetch from 'node-fetch';
import { setTimeout } from 'timers/promises';

// Get the directory name in ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, 'data');
const LATEST_DATA_PATH = path.join(DATA_DIR, 'latest.json');
const ENHANCED_CSV_PATH = path.join(DATA_DIR, 'enhanced_merchants.csv');

// Ensure data directory exists
fs.ensureDirSync(DATA_DIR);

// User agents to rotate to avoid blocking
const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:89.0) Gecko/20100101 Firefox/89.0',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/14.1.1 Safari/605.1.15'
];

// Function to get a random user agent
function getRandomUserAgent() {
  return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
}

// Function to simulate human-like delays
function randomDelay(min = 2000, max = 5000) {
  const delay = Math.floor(Math.random() * (max - min + 1)) + min;
  console.log(`Waiting ${delay}ms before next request...`);
  return setTimeout(delay);
}

// AI-powered query optimization
function optimizeSearchQuery(merchant) {
  let name = merchant.name;
  let address = merchant.address;
  
  // Remove content in parentheses (often location details that aren't part of the business name)
  let optimizedName = name.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  
  // Remove special characters and symbols at the beginning
  optimizedName = optimizedName.replace(/^[^a-zA-Z0-9]+/, '').trim();
  
  // Extract potential keywords (remove common prefixes/suffixes)
  const words = optimizedName.split(/\s+/);
  
  // Identify and keep the most meaningful words (business name parts)
  const stopWords = new Set(['the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by']);
  const meaningfulWords = words.filter(word => 
    word.length > 2 && !stopWords.has(word.toLowerCase())
  );
  
  // If we have meaningful words, use them; otherwise fall back to the cleaned name
  if (meaningfulWords.length > 0) {
    optimizedName = meaningfulWords.join(' ');
  }
  
  // Extract postal code from address for more precise searching
  let postalCode = '';
  const postalMatch = address.match(/(\d{6})/);
  if (postalMatch) {
    postalCode = postalMatch[1];
  }
  
  // Generate multiple search query variations to increase chances of success
  const queryVariations = [];
  
  // Variation 1: Optimized name + postal code
  if (postalCode) {
    queryVariations.push(`"${optimizedName}" Singapore ${postalCode}`);
  }
  
  // Variation 2: Optimized name + area from address
  const areaMatch = address.match(/(\b\w+\s\w+\b)(?=\s*S\d)/);
  if (areaMatch) {
    queryVariations.push(`"${optimizedName}" ${areaMatch[1]} Singapore`);
  }
  
  // Variation 3: Original name without parentheses + Singapore
  const noParentheses = name.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  queryVariations.push(`"${noParentheses}" Singapore`);
  
  // Variation 4: Just the optimized name + Singapore
  queryVariations.push(`"${optimizedName}" Singapore`);
  
  // Variation 5: If address contains a street name, use it
  const streetMatch = address.match(/(\d+\s+\w+\s+\w+)/);
  if (streetMatch) {
    queryVariations.push(`"${optimizedName}" ${streetMatch[1]} Singapore`);
  }
  
  console.log(`Optimized queries for "${name}":`, queryVariations);
  return queryVariations;
}

// Function to scrape Google for business information with multiple query attempts
async function scrapeGoogleForBusiness(merchant) {
  console.log(`Searching Google for: ${merchant.name}`);
  
  const queryVariations = optimizeSearchQuery(merchant);
  let bestResult = {
    rating: null,
    reviews: null,
    category: null,
    hours: null,
    phone: null,
    website: null,
    thumbnail: null,
    mapsUrl: null
  };
  
  // Try each query variation until we find a good result
  for (const query of queryVariations) {
    try {
      console.log(`Trying query: ${query}`);
      const googleSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(query)}&gl=sg`;
      
      // Fetch Google search results with random user agent
      const response = await fetch(googleSearchUrl, {
        headers: {
          'User-Agent': getRandomUserAgent(),
          'Accept-Language': 'en-US,en;q=0.9',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
          'Referer': 'https://www.google.com/',
          'Cache-Control': 'no-cache',
          'Pragma': 'no-cache'
        }
      });
      
      if (!response.ok) {
        console.log(`HTTP error for query "${query}": ${response.status}`);
        continue;
      }
      
      const html = await response.text();
      const dom = new JSDOM(html);
      const document = dom.window.document;
      
      // Try multiple strategies to extract data
      const googleData = extractGoogleData(document);
      
      // If we found a rating, this is a good result
      if (googleData.rating) {
        console.log(`Success with query: ${query}`);
        bestResult = { ...bestResult, ...googleData };
        break;
      }
      
      // Otherwise, keep the best result so far
      if (googleData.reviews || googleData.website || googleData.phone) {
        bestResult = { ...bestResult, ...googleData };
      }
      
      // Wait a bit before next query attempt
      await setTimeout(1000);
      
    } catch (error) {
      console.error(`Error with query "${query}":`, error.message);
      continue;
    }
  }
  
  if (bestResult.rating || bestResult.reviews) {
    console.log(`Found for ${merchant.name}: Rating ${bestResult.rating}, Reviews ${bestResult.reviews}`);
  } else {
    console.log(`No Google data found for ${merchant.name} after ${queryVariations.length} attempts`);
  }
  
  return bestResult;
}

// Function to extract data from Google search results
function extractGoogleData(document) {
  const googleData = {
    rating: null,
    reviews: null,
    category: null,
    hours: null,
    phone: null,
    website: null,
    thumbnail: null,
    mapsUrl: null
  };
  
  // Try multiple selectors for different Google search result layouts
  
  // Strategy 1: Look for knowledge panel (main result)
  const knowledgePanel = document.querySelector('.kp-header') || 
                        document.querySelector('.xpdopen') ||
                        document.querySelector('.ifM9O') ||
                        document.querySelector('.V1sLAb');
  
  if (knowledgePanel) {
    // Extract rating
    const ratingElement = knowledgePanel.querySelector('.Aq14fc') || 
                         knowledgePanel.querySelector('.r0bn4c.rQMQod') ||
                         knowledgePanel.querySelector('.fG8Fp.uo4vr') ||
                         knowledgePanel.querySelector('.z3HNkc');
    if (ratingElement) {
      googleData.rating = parseFloat(ratingElement.textContent);
    }
    
    // Extract number of reviews
    const reviewsElement = knowledgePanel.querySelector('.z5jxId') || 
                          knowledgePanel.querySelector('.r0bn4c.rQMQod + span') ||
                          knowledgePanel.querySelector('.hqzQac') ||
                          knowledgePanel.querySelector('.z3HNkc + span');
    if (reviewsElement) {
      const reviewsText = reviewsElement.textContent.replace(/[^\d]/g, '');
      googleData.reviews = parseInt(reviewsText) || null;
    }
    
    // Extract category
    const categoryElement = knowledgePanel.querySelector('.YhemCb') || 
                           knowledgePanel.querySelector('.hqzQac') ||
                           knowledgePanel.querySelector('.8Cb3Xc') ||
                           knowledgePanel.querySelector('.GevTTc');
    if (categoryElement) {
      googleData.category = categoryElement.textContent.trim();
    }
    
    // Extract hours
    const hoursElement = knowledgePanel.querySelector('[data-attrid="kc:/collection/knowledge_panels/hours:hours"]') ||
                        knowledgePanel.querySelector('.WgFkxc') ||
                        document.querySelector('div:contains("Hours")');
    if (hoursElement) {
      googleData.hours = hoursElement.textContent.trim();
    }
    
    // Extract phone
    const phoneElement = knowledgePanel.querySelector('[data-attrid="kc:/collection/knowledge_panels/phone:phone"]') ||
                        knowledgePanel.querySelector('.LrzXr.zdqRlf.kno-fv') ||
                        document.querySelector('span:contains("Phone") + span');
    if (phoneElement) {
      googleData.phone = phoneElement.textContent.trim();
    }
    
    // Extract website
    const websiteElement = knowledgePanel.querySelector('[data-attrid="kc:/collection/knowledge_panels/website:website"] a') ||
                          knowledgePanel.querySelector('.ab_button') ||
                          knowledgePanel.querySelector('a[href^="http"]');
    if (websiteElement) {
      googleData.website = websiteElement.href;
    }
    
    // Try to find thumbnail image
    const imgElement = knowledgePanel.querySelector('img');
    if (imgElement && imgElement.src) {
      googleData.thumbnail = imgElement.src;
    }
  }
  
  // Strategy 2: Look for local results section
  const localResults = document.querySelector('.VkpGBb') || 
                      document.querySelector('.XqFnDf') ||
                      document.querySelector('.rlfl__tls');
  
  if (localResults && !googleData.rating) {
    const ratingElement = localResults.querySelector('.r0bn4c.rQMQod') ||
                         localResults.querySelector('.z3HNkc');
    if (ratingElement) {
      googleData.rating = parseFloat(ratingElement.textContent);
    }
    
    const reviewsElement = localResults.querySelector('.r0bn4c.rQMQod + span') ||
                          localResults.querySelector('.z3HNkc + span');
    if (reviewsElement) {
      const reviewsText = reviewsElement.textContent.replace(/[^\d]/g, '');
      googleData.reviews = parseInt(reviewsText) || null;
    }
  }
  
  // Strategy 3: Look for maps link
  const mapsLink = document.querySelector('a[href*="maps.google"]') || 
                  document.querySelector('a[href*="google.com/maps"]');
  
  if (mapsLink) {
    googleData.mapsUrl = mapsLink.href;
  }
  
  return googleData;
}

// Function to enhance merchant data with Google information
async function enhanceMerchantData(merchants) {
  const enhancedMerchants = [];
  
  for (let i = 0; i < merchants.length; i++) {
    const merchant = merchants[i];
    console.log(`\nProcessing ${i + 1}/${merchants.length}: ${merchant.name}`);
    
    try {
      const googleData = await scrapeGoogleForBusiness(merchant);
      
      enhancedMerchants.push({
        id: merchant.id,
        name: merchant.name,
        address: merchant.address,
        postalCode: merchant.postalCode,
        type: merchant.type,
        LAT: merchant.LAT,
        LON: merchant.LON,
        googleRating: googleData.rating,
        googleReviews: googleData.reviews,
        googleCategory: googleData.category,
        googleHours: googleData.hours,
        googlePhone: googleData.phone,
        googleWebsite: googleData.website,
        googleThumbnail: googleData.thumbnail,
        googleMapsUrl: googleData.mapsUrl,
        lastUpdated: new Date().toISOString().split('T')[0]
      });
      
      // Add delay to avoid being blocked
      if (i < merchants.length - 1) {
        await randomDelay(3000, 7000); // 3-7 second delay between requests
      }
      
      // Save progress every 5 merchants
      if (i % 5 === 0 && i > 0) {
        await saveEnhancedData(enhancedMerchants);
      }
    } catch (error) {
      console.error(`Failed to enhance ${merchant.name}:`, error);
      enhancedMerchants.push({
        id: merchant.id,
        name: merchant.name,
        address: merchant.address,
        postalCode: merchant.postalCode,
        type: merchant.type,
        LAT: merchant.LAT,
        LON: merchant.LON,
        googleRating: null,
        googleReviews: null,
        googleCategory: null,
        googleHours: null,
        googlePhone: null,
        googleWebsite: null,
        googleThumbnail: null,
        googleMapsUrl: null,
        error: error.message,
        lastUpdated: new Date().toISOString().split('T')[0]
      });
    }
  }
  
  return enhancedMerchants;
}

// Function to save enhanced data to CSV
async function saveEnhancedData(enhancedMerchants) {
  try {
    // Create CSV content
    let csvContent = 'ID,Name,Address,PostalCode,Type,Latitude,Longitude,GoogleRating,GoogleReviews,GoogleCategory,GoogleHours,GooglePhone,GoogleWebsite,GoogleThumbnail,GoogleMapsUrl,LastUpdated\n';
    
    enhancedMerchants.forEach(merchant => {
      const row = [
        `"${merchant.id || ''}"`,
        `"${(merchant.name || '').replace(/"/g, '""')}"`,
        `"${(merchant.address || '').replace(/"/g, '""')}"`,
        `"${merchant.postalCode || ''}"`,
        `"${merchant.type || ''}"`,
        merchant.LAT || '',
        merchant.LON || '',
        merchant.googleRating || '',
        merchant.googleReviews || '',
        `"${(merchant.googleCategory || '').replace(/"/g, '""')}"`,
        `"${(merchant.googleHours || '').replace(/"/g, '""')}"`,
        `"${(merchant.googlePhone || '').replace(/"/g, '""')}"`,
        `"${(merchant.googleWebsite || '').replace(/"/g, '""')}"`,
        `"${(merchant.googleThumbnail || '').replace(/"/g, '""')}"`,
        `"${(merchant.googleMapsUrl || '').replace(/"/g, '""')}"`,
        `"${merchant.lastUpdated}"`
      ].join(',');
      
      csvContent += row + '\n';
    });
    
    fs.writeFileSync(ENHANCED_CSV_PATH, csvContent);
    console.log(`\nSaved ${enhancedMerchants.length} enhanced merchants to CSV`);
  } catch (error) {
    console.error('Error saving enhanced data:', error);
  }
}

async function enhanceExistingData() {
  try {
    // Read the existing data
    const data = fs.readJsonSync(LATEST_DATA_PATH);
    const merchants = data.locations || [];
    
    if (merchants.length === 0) {
      console.log('No merchant data found. Please run the scraper first.');
      return;
    }
    
    console.log(`Enhancing ${merchants.length} merchants with Google data...`);
    
    // Enhance with Google data (limit to first 10 for testing, remove slice for full dataset)
    const enhancedData = await enhanceMerchantData(merchants.slice(0, 1000));
    
    // Save final enhanced data
    await saveEnhancedData(enhancedData);
    
    console.log('\nData enhancement completed successfully!');
    console.log(`Enhanced data saved to: ${ENHANCED_CSV_PATH}`);
    
  } catch (error) {
    console.error('Error in enhanceExistingData:', error);
    if (error.code === 'ENOENT') {
      console.log('Please run the scraper first with: npm run scrape');
    }
  }
}

// Run the enhancement
enhanceExistingData();