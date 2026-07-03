/**
 * @file utils/analyzer.js
 * @description Central logic module for Cookie X-Ray. Contains the core algorithm to 
 * classify cookies (1st vs 3rd party), match them against the tracker database in O(1) time,
 * and calculate the final Privacy Score with detailed penalties. Shared by popup.js and background.js.
 */


export const FIRST_PARTY_TRACKER_SIGNATURES = [
  { prefix: '_ga', company: 'Google', category: 'Analytics' },
  { prefix: '_gid', company: 'Google', category: 'Analytics' },
  { prefix: '_gat', company: 'Google', category: 'Analytics' },
  { prefix: '_gcl', company: 'Google', category: 'Advertising' },
  { prefix: '_fbp', company: 'Facebook', category: 'Advertising' },
  { prefix: '_fbc', company: 'Facebook', category: 'Advertising' },
  { prefix: '_ttp', company: 'TikTok', category: 'Advertising' },
  { prefix: '_hjid', company: 'Hotjar', category: 'Analytics' },
  { prefix: '_clck', company: 'Microsoft Clarity', category: 'Analytics' },
  { prefix: '_uetsid', company: 'Bing Ads', category: 'Advertising' },
  { prefix: '_pin_unauth', company: 'Pinterest', category: 'Advertising' },
  { prefix: 'hubspotutk', company: 'HubSpot', category: 'Analytics' },
  { prefix: 'mp_', company: 'Mixpanel', category: 'Analytics' },
  { prefix: 'ajs_', company: 'Segment', category: 'Analytics' }
];

export function isTrackerCookie(cookie, currentDomain, trackerDatabase) {
  const rootDomain = currentDomain.split('.').slice(-2).join('.');
  const cDomain = cookie.domain.startsWith('.') ? cookie.domain.slice(1) : cookie.domain;

  if (cDomain === currentDomain || cDomain === rootDomain || currentDomain.endsWith(`.${cDomain}`)) {
    for (const sig of FIRST_PARTY_TRACKER_SIGNATURES) {
      if (cookie.name.startsWith(sig.prefix)) {
        return { domain: cookie.domain, company: sig.company, category: sig.category, purpose: `First-party tracker by ${sig.company}` };
      }
    }
  } else {
    const parts = cDomain.split('.');
    for (let i = 0; i < parts.length - 1; i++) {
      const subDomain = parts.slice(i).join('.');
      if (trackerDatabase && trackerDatabase[subDomain]) {
        return { domain: subDomain, ...trackerDatabase[subDomain] };
      }
    }
  }
  return null;
}

export function identifyCookie(cookie, trackerDatabase) {
  const cDomain = cookie.domain.startsWith('.') ? cookie.domain.slice(1) : cookie.domain;
  
  // 1. Check FIRST_PARTY_TRACKER_SIGNATURES
  for (const sig of FIRST_PARTY_TRACKER_SIGNATURES) {
    if (cookie.name.startsWith(sig.prefix)) {
      return { domain: cookie.domain, company: sig.company, category: sig.category, purpose: `Tracker by ${sig.company}` };
    }
  }
  
  // 2. Check trackerDatabase
  const parts = cDomain.split('.');
  for (let i = 0; i < parts.length - 1; i++) {
    const subDomain = parts.slice(i).join('.');
    if (trackerDatabase && trackerDatabase[subDomain]) {
      return { domain: subDomain, ...trackerDatabase[subDomain] };
    }
  }
  
  return null;
}

export function analyzeCookies(allCookies, currentDomain, trackerDatabase) {
  const firstParty = [];
  const thirdParty = [];
  const knownTrackers = [];
  const unknownThirdParty = [];
  let score = 100;
  const penalties = [];

  const ONE_YEAR_IN_SEC = 31536000;
  const now = Date.now() / 1000;

  const rootDomain = currentDomain.split('.').slice(-2).join('.');

  allCookies.forEach(cookie => {
    const cDomain = cookie.domain.startsWith('.') ? cookie.domain.slice(1) : cookie.domain;
    const isFirstParty = (cDomain === currentDomain || cDomain === rootDomain || currentDomain.endsWith(`.${cDomain}`));
    
    const trackerInfo = isTrackerCookie(cookie, currentDomain, trackerDatabase);

    if (isFirstParty) {
      if (trackerInfo) {
        knownTrackers.push({ ...trackerInfo, instance: cookie });
      } else {
        firstParty.push(cookie);
      }
    } else {
      thirdParty.push(cookie);
      if (trackerInfo) {
        knownTrackers.push({ ...trackerInfo, instance: cookie });
      } else {
        unknownThirdParty.push(cookie);
      }
    }
  });

  // Calculate score penalties
  if (thirdParty.length > 0) {
    const p = thirdParty.length * 2;
    score -= p;
    penalties.push({ desc: `${thirdParty.length} 3rd-party cookies`, pts: p });
  }

  if (knownTrackers.length > 0) {
    const p = knownTrackers.length * 5;
    score -= p;
    penalties.push({ desc: `${knownTrackers.length} known trackers`, pts: p });
  }

  const adTrackers = knownTrackers.filter(t => t.category === "Advertising");
  if (adTrackers.length > 0) {
    const p = adTrackers.length * 5;
    score -= p;
    penalties.push({ desc: `${adTrackers.length} ad trackers`, pts: p });
  }

  const longLived = allCookies.filter(c => c.expirationDate && (c.expirationDate - now > ONE_YEAR_IN_SEC));
  longLived.forEach(cookie => {
    console.log(cookie);
  })
  if (longLived.length > 0) {
    const p = longLived.length * 3;
    score -= p;
    penalties.push({ desc: `${longLived.length} long-lived cookies (> 1 year)`, pts: p });
  }

  if (score < 0) score = 0;

  return {
    firstParty,
    thirdParty,
    knownTrackers,
    unknownThirdParty,
    longLived,
    score,
    penalties
  };
}
