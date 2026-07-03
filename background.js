import { analyzeCookies, isTrackerCookie, identifyCookie } from './utils/analyzer.js';
import { updateTrackerDatabase } from './utils/updater.js';

// Expose globally for manual testing in the DevTools console
self.forceUpdate = updateTrackerDatabase;

// Keep tracker list in memory for the background worker
let trackerDatabase = null;

async function loadTrackers() {
  if (trackerDatabase) return trackerDatabase;
  
  try {
    // 1. Check local storage for updated trackers
    const storageData = await chrome.storage.local.get('trackers');
    if (storageData.trackers) {
      trackerDatabase = storageData.trackers;
      return trackerDatabase;
    }
    
    // 2. Fallback to bundled data if no local storage data
    const url = chrome.runtime.getURL('data/trackers.json');
    const res = await fetch(url);
    trackerDatabase = await res.json();
    
    // 3. Kick off an update in the background since we had to fallback
    updateTrackerDatabase();
    
    return trackerDatabase;
  } catch (err) {
    console.warn("Failed to load trackers in background (falling back to empty):", err.message);
    return {};
  }
}

// Set up Alarm for weekly updates
function setupUpdateAlarm() {
  chrome.alarms.get('updateTrackers', (alarm) => {
    if (!alarm) {
      // Create alarm to fire every 7 days (7 * 24 * 60 minutes)
      chrome.alarms.create('updateTrackers', { periodInMinutes: 7 * 24 * 60 });
    }
  });
}

chrome.runtime.onInstalled.addListener(() => {
  setupUpdateAlarm();
  updateTrackerDatabase(); // Initial fetch
});

chrome.runtime.onStartup.addListener(() => {
  setupUpdateAlarm();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'updateTrackers') {
    updateTrackerDatabase().then(updatedDB => {
      if (updatedDB) {
        trackerDatabase = updatedDB; // Update in-memory cache
      }
    });
  }
});

chrome.cookies.onChanged.addListener(async (changeInfo) => {
  // Ignore cookie removals to prevent infinite loops
  if (changeInfo.removed) return;
  
  const cookie = changeInfo.cookie;
  const cDomain = cookie.domain.startsWith('.') ? cookie.domain.slice(1) : cookie.domain;
  
  const db = await loadTrackers();
  const trackerInfo = identifyCookie(cookie, db);
  
  if (trackerInfo) {
    const rootDomain = cDomain.split('.').slice(-2).join('.');
    const targetNames = ['ALL', trackerInfo.company, trackerInfo.domain];
    
    // Fetch all shield keys to see if any shield applies to this cookie
    const storageData = await chrome.storage.local.get(null);
    const shieldKeys = Object.keys(storageData).filter(k => k.startsWith('shield_') && storageData[k] === true);
    
    let isShielded = false;
    for (const key of shieldKeys) {
       const rest = key.substring(7);
       const firstUnderscore = rest.indexOf('_');
       
       let initiator = rest;
       let target = 'ALL';
       if (firstUnderscore !== -1) {
         initiator = rest.substring(0, firstUnderscore);
         target = rest.substring(firstUnderscore + 1);
       }
       
       if (targetNames.includes(target)) {
         // Check if the initiator matches the cookie's domain
         if (initiator === cDomain || initiator === rootDomain || initiator.endsWith(`.${cDomain}`) || cDomain.endsWith(`.${initiator}`)) {
            isShielded = true;
            break;
         }
       }
    }

    if (isShielded) {
      console.log(`🛡️ Cookie Sniper activated: Auto-deleting ${cookie.name} from ${cDomain}`);
      
      const removeParams = {
        name: cookie.name,
        storeId: cookie.storeId
      };
      if (cookie.partitionKey) {
        removeParams.partitionKey = cookie.partitionKey;
      }
      
      // Attempt removal
      try {
        await chrome.cookies.remove({ ...removeParams, url: `https://${cDomain}${cookie.path}` });
        await chrome.cookies.remove({ ...removeParams, url: `http://${cDomain}${cookie.path}` });
      } catch(e) {
        console.error("Sniper failed:", e);
      }
    }
  }
});

// Listen to tab activation (switching tabs)
chrome.tabs.onActivated.addListener(activeInfo => {
  updateBadgeForTab(activeInfo.tabId);
});

// Listen to tab updates (page load)
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete') {
    updateBadgeForTab(tabId);
  }
});

async function updateBadgeForTab(tabId) {
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!tab.url || tab.url.startsWith('chrome://')) {
      chrome.action.setBadgeText({ text: "", tabId });
      return;
    }
    
    const db = await loadTrackers();
    const currentDomain = new URL(tab.url).hostname;
    
    const cookies = await chrome.cookies.getAll({ url: tab.url });
    
    const result = analyzeCookies(cookies, currentDomain, db);
    const score = result.score;
    
    // Update Badge
    let color = "#10b981"; // Green
    if (score < 40) color = "#ef4444"; // Red
    else if (score < 80) color = "#f59e0b"; // Yellow
    
    chrome.action.setBadgeBackgroundColor({ color, tabId });
    chrome.action.setBadgeText({ text: cookies.length.toString(), tabId });
    
  } catch (e) {
    // Ignore errors for tabs that were closed before the async function finished
    if (e && e.message && e.message.includes("No tab with id")) {
      return;
    }
    console.error("Error updating badge:", e);
  }
}
