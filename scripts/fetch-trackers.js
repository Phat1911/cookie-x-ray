/**
 * @file scripts/fetch-trackers.js
 * @description A standalone Node.js utility script used to populate our tracking database.
 * It downloads the open-source Disconnect Tracking Protection list, parses their highly-nested 
 * JSON structure, and flattens it into our efficient data/trackers.json format.
 * Usage: node scripts/fetch-trackers.js
 */
const fs = require('fs');
const path = require('path');
const https = require('https');

const DISCONNECT_URL = 'https://raw.githubusercontent.com/disconnectme/disconnect-tracking-protection/master/services.json';
const OUTPUT_FILE = path.join(__dirname, '../data/trackers.json');

console.log("Fetching Disconnect Tracking Protection List...");

https.get(DISCONNECT_URL, (res) => {
  let body = '';
  res.on('data', chunk => body += chunk);
  res.on('end', () => {
    try {
      const data = JSON.parse(body);
      const ourDB = {};
      
      const categories = data.categories;
      for (const [category, entities] of Object.entries(categories)) {
        // Disconnect has an array of objects: { "EntityName": { "http://url/": ["domain1", "domain2"] } }
        for (const entityObj of entities) {
          for (const [companyName, companyData] of Object.entries(entityObj)) {
            for (const [website, domains] of Object.entries(companyData)) {
              for (const domain of domains) {
                if (domain && typeof domain === 'string' && domain.includes('.')) {
                  ourDB[domain] = {
                    company: companyName,
                    category: category === "Advertising" ? "Advertising" : (category === "Analytics" ? "Analytics" : category),
                    purpose: `Third-party service provided by ${companyName}`
                  };
                }
              }
            }
          }
        }
      }
      
      // Ensure the output directory exists
      const outDir = path.dirname(OUTPUT_FILE);
      if (!fs.existsSync(outDir)) {
        fs.mkdirSync(outDir, { recursive: true });
      }

      fs.writeFileSync(OUTPUT_FILE, JSON.stringify(ourDB, null, 2));
      console.log(`Successfully extracted ${Object.keys(ourDB).length} trackers to trackers.json`);
      
    } catch (e) {
      console.error("Failed to parse Disconnect JSON:", e);
    }
  });
}).on('error', (e) => {
  console.error("Failed to fetch Disconnect list:", e);
});
