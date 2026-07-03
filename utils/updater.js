/**
 * @file utils/updater.js
 * @description Fetches the latest tracker list from Disconnect, parses it into
 * a flat O(1) lookup dictionary, and stores it in chrome.storage.local.
 */

const DISCONNECT_URL = 'https://raw.githubusercontent.com/disconnectme/disconnect-tracking-protection/master/services.json';

const ALLOWLIST = [
  // Authentication & Core Google APIs
  "google.com", "googleapis.com", "gstatic.com", "firebaseapp.com", "googleusercontent.com",
  // Social Logins & Essential Embeds
  "facebook.com", "apple.com", "github.com", "linkedin.com", "twitter.com", "x.com", "twimg.com", "microsoft.com",
  // CDNs & Infrastructure
  "amazon.com", "amazonaws.com", "cloudflare.com",
  // Payments (Crucial not to block)
  "stripe.com", "paypal.com",
  // Video Embeds
  "youtube.com", "vimeo.com"
];

export async function updateTrackerDatabase() {
  console.log("Fetching latest Disconnect Tracking Protection List...");
  try {
    const res = await fetch(DISCONNECT_URL);
    if (!res.ok) {
      throw new Error(`Failed to fetch: ${res.status} ${res.statusText}`);
    }
    const data = await res.json();
    const ourDB = {};

    const categories = data.categories;
    for (const [category, entities] of Object.entries(categories)) {
      for (const entityObj of entities) {
        for (const [companyName, companyData] of Object.entries(entityObj)) {
          for (const [website, domains] of Object.entries(companyData)) {
            for (const domain of domains) {
              if (domain && typeof domain === 'string' && domain.includes('.')) {
                // Ensure the category is consistent, falling back to 'Content' or 'Unknown'
                let safeCategory = category;
                if (category === "Disconnect") safeCategory = "Analytics";

                ourDB[domain] = {
                  company: companyName,
                  category: safeCategory,
                  purpose: `Third-party service provided by ${companyName}`
                };
              }
            }
          }
        }
      }
    }

    console.log(`Successfully parsed ${Object.keys(ourDB).length} trackers.`);

    // Save to storage
    await chrome.storage.local.set({
      trackers: ourDB,
      updatedAt: Date.now()
    });

    // Update rules just in case the DB changed
    await updateShieldRules();

    return ourDB;
  } catch (error) {
    console.warn("Could not fetch latest tracker database (network issue or blocked):", error.message);
    return null;
  }
}

export async function updateShieldRules() {
  try {
    const storageData = await chrome.storage.local.get(null);
    const shieldKeys = Object.keys(storageData)
      .filter(key => key.startsWith('shield_') && storageData[key] === true);

    const oldRules = await chrome.declarativeNetRequest.getDynamicRules();
    const oldRuleIds = oldRules.map(r => r.id);

    // If no domains are shielded, remove all rules and exit
    if (shieldKeys.length === 0) {
      await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: oldRuleIds,
        addRules: []
      });
      console.log("No shielded domains. All Network Blocking is DISABLED.");
      return;
    }

    // Map: target (Company/Domain/ALL) -> Set of initiatorDomains
    const targetToInitiators = {};

    shieldKeys.forEach(key => {
      // Format: shield_{initiator}_{target} or shield_{initiator}
      const rest = key.substring(7); // Remove 'shield_' prefix
      const firstUnderscore = rest.indexOf('_');
      
      if (firstUnderscore !== -1) {
        // New Granular Format: zinley.com_Google
        const initiator = rest.substring(0, firstUnderscore);
        const target = rest.substring(firstUnderscore + 1);
        
        if (!targetToInitiators[target]) targetToInitiators[target] = new Set();
        targetToInitiators[target].add(initiator);
      } else {
        // Backwards compatibility for old format: shield_zinley.com -> blocks ALL
        const initiator = rest;
        if (!targetToInitiators['ALL']) targetToInitiators['ALL'] = new Set();
        targetToInitiators['ALL'].add(initiator);
      }
    });

    const dbData = await chrome.storage.local.get('trackers');
    const ourDB = dbData.trackers || {};

    // Generate new rules targeted ONLY at shielded domains & specific trackers
    const dnrRules = [];
    let ruleId = 1;

    for (const domain of Object.keys(ourDB)) {
      // Do not block essential infrastructure
      if (ALLOWLIST.includes(domain)) continue;

      const company = ourDB[domain].company;
      const initiators = new Set();

      // Add domains that shielded EVERYTHING
      if (targetToInitiators['ALL']) targetToInitiators['ALL'].forEach(d => initiators.add(d));
      // Add domains that shielded this specific COMPANY
      if (company && targetToInitiators[company]) targetToInitiators[company].forEach(d => initiators.add(d));
      // Add domains that shielded this specific DOMAIN
      if (targetToInitiators[domain]) targetToInitiators[domain].forEach(d => initiators.add(d));

      if (initiators.size > 0) {
        dnrRules.push({
          id: ruleId++,
          priority: 1,
          action: { type: "block" },
          condition: {
            urlFilter: `||${domain}`,
            resourceTypes: ["script", "xmlhttprequest", "ping", "image", "sub_frame"],
            initiatorDomains: Array.from(initiators)
          }
        });
      }
    }

    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: oldRuleIds,
      addRules: dnrRules
    });

    console.log(`Granular Network Shield applied. ${dnrRules.length} precise tracking rules generated.`);
  } catch (err) {
    console.error("Failed to update Shield Rules", err);
  }
}
