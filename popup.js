import { DOM } from './utils/security.js';
import { isTrackerCookie, analyzeCookies, FIRST_PARTY_TRACKER_SIGNATURES } from './utils/analyzer.js';
import { updateShieldRules } from './utils/updater.js';

// State
let allCookies = [];
let firstParty = [];
let thirdParty = [];
let knownTrackers = [];
let unknownThirdParty = [];
let currentUrl = '';
let currentDomain = '';
let trackerDatabase = {};
let score = 100;
let penalties = [];

const TOOLTIPS = {
  "Analytics": "Tracks page views, clicks, and how you use the site.",
  "Advertising": "Used to serve targeted ads across the web.",
  "Retargeting": "Follows you to show ads for products you viewed.",
  "Identity": "Links your devices and browsers to a single profile."
};

function getActiveShields(storageAll, currentDomain, rootDomain) {
  const domainShieldKeys = Object.keys(storageAll).filter(k => 
    k.startsWith(`shield_${currentDomain}_`) || 
    k.startsWith(`shield_${rootDomain}_`)
  );
  
  const shields = new Set();
  domainShieldKeys.forEach(k => {
    if (storageAll[k] === true) {
      const rest = k.substring(7); // remove 'shield_'
      const firstUnderscore = rest.indexOf('_');
      if (firstUnderscore !== -1) {
        shields.add(rest.substring(firstUnderscore + 1));
      } else {
        shields.add('ALL');
      }
    }
  });
  return shields;
}

// Initialization
document.addEventListener('DOMContentLoaded', async () => {
  try {
    // 1. Load tracker database
    const storageData = await chrome.storage.local.get('trackers');
    if (storageData.trackers) {
      trackerDatabase = storageData.trackers;
    } else {
      const res = await fetch(chrome.runtime.getURL('data/trackers.json'));
      trackerDatabase = await res.json();
    }

    // 2. Get current tab
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tabs[0] || !tabs[0].url) {
      document.getElementById('current-domain').textContent = "Not a webpage";
      return;
    }
    
    currentUrl = tabs[0].url;
    currentDomain = new URL(currentUrl).hostname;
    document.getElementById('current-domain').textContent = currentDomain;

    // 3. Get all cookies for this URL
    allCookies = await chrome.cookies.getAll({ url: currentUrl });
    
    // 4. Process and Score using extracted logic
    const result = analyzeCookies(allCookies, currentDomain, trackerDatabase);
    firstParty = result.firstParty;
    thirdParty = result.thirdParty;
    knownTrackers = result.knownTrackers;
    unknownThirdParty = result.unknownThirdParty;
    score = result.score;
    penalties = result.penalties;
    
    // 5. Check Shield Status
    const storageAll = await chrome.storage.local.get(null);
    const rootDomain = currentDomain.split('.').slice(-2).join('.');
    
    const activeShields = getActiveShields(storageAll, currentDomain, rootDomain);
    
    renderUI(activeShields);
    
    // 6. Setup Event Listeners
    setupListeners();

  } catch (error) {
    console.error("Cookie X-Ray Error:", error);
    document.getElementById('score-label').textContent = "Error";
  }
});



// Render UI Safely (XSS Prevention via DOM utility)
function renderUI(activeShields = new Set()) {
  // Update Stats
  document.getElementById('stat-total').textContent = allCookies.length;
  document.getElementById('stat-first').textContent = firstParty.length;
  document.getElementById('stat-third').textContent = thirdParty.length;
  document.getElementById('stat-trackers').textContent = knownTrackers.length;

  // Update Score Ring
  const circle = document.getElementById('score-circle');
  const text = document.getElementById('score-text');
  const label = document.getElementById('score-label');
  
  circle.setAttribute('stroke-dasharray', `${score}, 100`);
  text.textContent = score;
  
  // Color Logic
  let colorClass = 'color-green';
  let labelText = 'Excellent';
  
  if (score < 40) {
    colorClass = 'color-red';
    labelText = 'Poor';
  } else if (score < 80) {
    colorClass = 'color-yellow';
    labelText = 'Fair';
  }
  
  circle.className.baseVal = `circle ${colorClass}`;
  text.className.baseVal = `percentage ${colorClass}`;
  label.className = colorClass;
  label.textContent = labelText;

  // Render Lists
  renderPenalties();
  renderTrackerList(activeShields);
  renderThirdPartyList(activeShields);
  renderFirstPartyList();
}

function renderPenalties() {
  const container = document.getElementById('penalty-list');
  const section = document.getElementById('penalty-section');
  DOM.clear(container);
  
  if (penalties.length === 0) {
    section.style.display = 'none';
    return;
  }
  
  section.style.display = 'block';
  
  penalties.forEach(p => {
    const descEl = DOM.create('div', { class: 'cookie-domain' }, p.desc);
    const ptsEl = DOM.create('div', { class: 'cookie-meta' }, [
      DOM.create('span', { class: 'tag tag-red' }, `-${p.pts} pts`)
    ]);
    const item = DOM.create('div', { class: 'cookie-item' }, [descEl, ptsEl]);
    container.appendChild(item);
  });
}

function renderTrackerList(activeShields) {
  const container = document.getElementById('tracker-list');
  DOM.clear(container);
  
  // Group by company
  const grouped = {};
  knownTrackers.forEach(t => {
    if (!grouped[t.company]) grouped[t.company] = [];
    grouped[t.company].push(t);
  });
  
  // Inject shielded companies even if they have 0 cookies
  activeShields.forEach(target => {
    if (target !== 'ALL' && !grouped[target]) {
      let isCompany = false;
      
      // Quick check if target is a known third-party company
      for (const tracker of Object.values(trackerDatabase)) {
        if (tracker.company === target) {
          isCompany = true;
          break;
        }
      }
      
      // Quick check if target is a known first-party company
      if (!isCompany) {
        for (const sig of FIRST_PARTY_TRACKER_SIGNATURES) {
          if (sig.company === target) {
            isCompany = true;
            break;
          }
        }
      }
      
      if (isCompany) {
        grouped[target] = [];
      }
    }
  });

  const companies = Object.keys(grouped);
  
  if (companies.length === 0) {
    if (activeShields.has('ALL') || activeShields.size > 0) {
      container.appendChild(DOM.create('div', { class: 'empty-state color-green' }, "🛡️ Shield Active. 0 Trackers found."));
    } else {
      container.appendChild(DOM.create('div', { class: 'empty-state' }, "No known trackers found. Awesome!"));
    }
    return;
  }
  
  for (const company of companies) {
    const trackers = grouped[company];
    
    let category = "Unknown";
    let purpose = "Shielded";
    if (trackers.length > 0) {
      category = trackers[0].category;
      purpose = trackers[0].purpose;
    } else {
      let found = false;
      // Check third-party DB
      for (const t of Object.values(trackerDatabase)) {
        if (t.company === company) {
          category = t.category;
          purpose = t.purpose || `Tracker by ${company}`;
          found = true;
          break;
        }
      }
      // Check first-party DB if not found
      if (!found) {
        for (const sig of FIRST_PARTY_TRACKER_SIGNATURES) {
          if (sig.company === company) {
            category = sig.category;
            purpose = `First-party tracker by ${sig.company}`;
            break;
          }
        }
      }
    }
    
    const infoIcon = DOM.create('span', { class: 'tooltip-icon', 'data-tooltip': TOOLTIPS[category] || purpose }, "?");
    
    const domainEl = DOM.create('div', { class: 'cookie-domain' }, [company, " ", infoIcon]);
    const metaEl = DOM.create('div', { class: 'cookie-meta' }, [
      DOM.create('span', { class: 'tag tag-red' }, category),
      `${trackers.length} cookie(s)`
    ]);
    
    const infoContainer = DOM.create('div', { class: 'cookie-info' }, [domainEl, metaEl]);
    
    let actionBtn;
    if (activeShields.has('ALL') || activeShields.has(company)) {
      actionBtn = createRestoreButton(() => restoreCookies(company));
    } else {
      actionBtn = createDeleteButton(() => deleteCookies(trackers.map(t => t.instance), company));
    }
    
    const item = DOM.create('div', { class: 'cookie-item' }, [infoContainer, actionBtn]);
    container.appendChild(item);
  }
}

function renderThirdPartyList(activeShields) {
  const container = document.getElementById('third-party-list');
  DOM.clear(container);
  
  // Group by domain
  const grouped = {};
  unknownThirdParty.forEach(c => {
    if (!grouped[c.domain]) grouped[c.domain] = [];
    grouped[c.domain].push(c);
  });
  
  // Inject shielded domains
  activeShields.forEach(target => {
    if (target !== 'ALL' && target.includes('.') && !grouped[target]) {
      let isCompany = false;
      for (const t of Object.values(trackerDatabase)) {
        if (t.company === target) {
          isCompany = true; break;
        }
      }
      if (!isCompany) grouped[target] = [];
    }
  });
  
  const domains = Object.keys(grouped);
  if (domains.length === 0) {
    container.appendChild(DOM.create('div', { class: 'empty-state' }, "No other 3rd-party cookies."));
    return;
  }
  
  for (const domain of domains) {
    const cookies = grouped[domain];
    const domainEl = DOM.create('div', { class: 'cookie-domain' }, domain);
    const metaEl = DOM.create('div', { class: 'cookie-meta' }, [
      DOM.create('span', { class: 'tag tag-yellow' }, "Unknown"),
      `${cookies.length} cookie(s)`
    ]);
    
    const infoContainer = DOM.create('div', { class: 'cookie-info' }, [domainEl, metaEl]);
    
    let actionBtn;
    if (activeShields.has('ALL') || activeShields.has(domain)) {
      actionBtn = createRestoreButton(() => restoreCookies(domain));
    } else {
      actionBtn = createDeleteButton(() => deleteCookies(cookies, domain));
    }
    
    const item = DOM.create('div', { class: 'cookie-item' }, [infoContainer, actionBtn]);
    container.appendChild(item);
  }
}

function renderFirstPartyList() {
  const container = document.getElementById('first-party-list');
  DOM.clear(container);
  
  if (firstParty.length === 0) {
    container.appendChild(DOM.create('div', { class: 'empty-state' }, "No cookies found."));
    return;
  }
  
  const countMsg = DOM.create('div', { class: 'empty-state' }, `${firstParty.length} safe cookies. (List collapsed)`);
  container.appendChild(countMsg);
}

// Helpers
function createDeleteButton(onClick) {
  // SVG Trash Icon
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "14");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  
  const path1 = document.createElementNS(svgNS, "path");
  path1.setAttribute("d", "M3 6h18");
  const path2 = document.createElementNS(svgNS, "path");
  path2.setAttribute("d", "M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6");
  const path3 = document.createElementNS(svgNS, "path");
  path3.setAttribute("d", "M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2");
  
  svg.appendChild(path1);
  svg.appendChild(path2);
  svg.appendChild(path3);
  
  const btn = DOM.create('button', { class: 'btn-delete-single', title: 'Delete cookies from this domain' });
  btn.appendChild(svg);
  btn.addEventListener('click', async (e) => {
    btn.disabled = true;
    btn.style.opacity = '0.5';
    await onClick();
  });
  
  return btn;
}

function createRestoreButton(onClick) {
  // SVG Restore Icon (Undo Arrow)
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "14");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "#3b82f6");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  
  const path1 = document.createElementNS(svgNS, "path");
  path1.setAttribute("d", "M3 7v6h6");
  const path2 = document.createElementNS(svgNS, "path");
  path2.setAttribute("d", "M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13");
  
  svg.appendChild(path1);
  svg.appendChild(path2);
  
  const btn = DOM.create('button', { class: 'btn-restore-single', title: 'Restore cookies and Unshield' });
  btn.appendChild(svg);
  btn.addEventListener('click', async (e) => {
    btn.disabled = true;
    btn.style.opacity = '0.5';
    await onClick();
  });
  
  return btn;
}

async function deleteCookies(cookiesToDelete, targetName = 'ALL') {
  if (targetName && currentDomain) {
    const shieldKey = `shield_${currentDomain}_${targetName}`;
    const backupKey = `backup_${currentDomain}_${targetName}`;
    
    // Backup cookies to storage and set shield
    await chrome.storage.local.set({ 
      [shieldKey]: true,
      [backupKey]: cookiesToDelete
    });
    
    await updateShieldRules(); // Immediately activate network blocking for this site
  }

  for (const cookie of cookiesToDelete) {
    const cleanDomain = cookie.domain.startsWith('.') ? cookie.domain.slice(1) : cookie.domain;
    
    // Create base remove parameters
    const removeParams = {
      name: cookie.name,
      storeId: cookie.storeId
    };

    // Handle modern Partitioned Cookies (CHIPS)
    if (cookie.partitionKey) {
      removeParams.partitionKey = cookie.partitionKey;
    }

    try {
      // Try deleting on HTTPS
      await chrome.cookies.remove({ ...removeParams, url: `https://${cleanDomain}${cookie.path}` });
      // Try deleting on HTTP just in case
      await chrome.cookies.remove({ ...removeParams, url: `http://${cleanDomain}${cookie.path}` });
      // Also try deleting using the current page's URL if it's a 1st party cookie
      if (currentUrl) {
         await chrome.cookies.remove({ ...removeParams, url: currentUrl });
      }
    } catch(e) {
      console.error("Failed to delete cookie:", cookie.name, e);
    }
  }
  
  // Update state perfectly from browser to avoid duplicates
  allCookies = await chrome.cookies.getAll({ url: currentUrl });
  
  // Re-run analysis on remaining cookies
  const result = analyzeCookies(allCookies, currentDomain, trackerDatabase);
  firstParty = result.firstParty;
  thirdParty = result.thirdParty;
  knownTrackers = result.knownTrackers;
  unknownThirdParty = result.unknownThirdParty;
  score = result.score;
  penalties = result.penalties;
  
  // Re-fetch shield state to ensure UI reflects the newly added shield
  const storageAll = await chrome.storage.local.get(null);
  const rootDomain = currentDomain.split('.').slice(-2).join('.');
  const activeShields = getActiveShields(storageAll, currentDomain, rootDomain);
  
  // Re-render UI with updated stats and shields
  renderUI(activeShields);
}

async function restoreCookies(targetName) {
  const rootDomain = currentDomain.split('.').slice(-2).join('.');
  
  const shieldKey = `shield_${currentDomain}_${targetName}`;
  const rootShieldKey = `shield_${rootDomain}_${targetName}`;
  
  const backupKey = `backup_${currentDomain}_${targetName}`;
  const rootBackupKey = `backup_${rootDomain}_${targetName}`;
  
  const storageData = await chrome.storage.local.get([backupKey, rootBackupKey]);
  const backedUpCookies = storageData[backupKey] || storageData[rootBackupKey] || [];
  
  // 1. Unshield first to prevent Sniper friendly fire
  await chrome.storage.local.remove([shieldKey, rootShieldKey, backupKey, rootBackupKey]);
  await updateShieldRules(); // Update DNR to unblock network
  
  // 2. Restore cookies securely
  for (const cookie of backedUpCookies) {
    const cleanDomain = cookie.domain.startsWith('.') ? cookie.domain.slice(1) : cookie.domain;
    
    const setDetails = {
      url: `https://${cleanDomain}${cookie.path}`, 
      name: cookie.name,
      value: cookie.value,
      path: cookie.path
    };
    
    if (!cookie.hostOnly && cookie.domain) setDetails.domain = cookie.domain;
    if (cookie.secure !== undefined) setDetails.secure = cookie.secure;
    if (cookie.httpOnly !== undefined) setDetails.httpOnly = cookie.httpOnly;
    if (!cookie.session && cookie.expirationDate !== undefined) setDetails.expirationDate = cookie.expirationDate;
    if (cookie.storeId !== undefined) setDetails.storeId = cookie.storeId;
    
    // Safely handle sameSite
    if (['no_restriction', 'lax', 'strict'].includes(cookie.sameSite)) {
      setDetails.sameSite = cookie.sameSite;
      if (cookie.sameSite === 'no_restriction') {
         setDetails.secure = true; // Chrome strictly requires secure=true for sameSite=none
      }
    }
    
    // Ignore partitionKey as it can cause API invocation errors in some contexts
    
    try {
      await chrome.cookies.set(setDetails);
    } catch(e) {
      console.error("Failed to restore cookie:", cookie.name, e);
    }
  }
  
  // 3. Update in-memory state perfectly from browser
  allCookies = await chrome.cookies.getAll({ url: currentUrl });
  
  const result = analyzeCookies(allCookies, currentDomain, trackerDatabase);
  firstParty = result.firstParty;
  thirdParty = result.thirdParty;
  knownTrackers = result.knownTrackers;
  unknownThirdParty = result.unknownThirdParty;
  score = result.score;
  penalties = result.penalties;
  
  // Re-fetch shield state
  const storageAll = await chrome.storage.local.get(null);
  const activeShields = getActiveShields(storageAll, currentDomain, rootDomain);
  
  renderUI(activeShields);
}

function setupListeners() {
  document.getElementById('btn-delete-all').addEventListener('click', () => {
    if (confirm("Delete ALL 3rd-party cookies for this site?")) {
      deleteCookies(thirdParty);
    }
  });

  document.getElementById('btn-copy-report').addEventListener('click', () => {
    const report = `🔍 Cookie X-Ray Report for ${currentDomain}
Privacy Score: ${score}/100
Total Cookies: ${allCookies.length}
1st Party (Safe): ${firstParty.length}
3rd Party: ${thirdParty.length}
Known Trackers: ${knownTrackers.length}`;
    
    navigator.clipboard.writeText(report).then(() => {
      const btn = document.getElementById('btn-copy-report');
      const originalHtml = btn.innerHTML; // It's safe here as we strictly define it
      btn.textContent = "Copied!";
      setTimeout(() => {
        btn.innerHTML = originalHtml;
      }, 2000);
    });
  });
}
