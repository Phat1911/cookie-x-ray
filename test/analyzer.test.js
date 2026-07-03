/**
 * @file test/analyzer.test.js
 * @description Automated test suite for the analyzer.js logic.
 * Tests algorithmic correctness of 1st vs 3rd party classification,
 * tracker matching (O(1) logic), score calculations, and edge cases.
 */
import assert from 'assert';
import { analyzeCookies } from '../utils/analyzer.js';

// Mock Data
const trackerDB = {
  "facebook.com": { company: "Meta", category: "Advertising" },
  "doubleclick.net": { company: "Google", category: "Advertising" },
  "analytics.yahoo.com": { company: "Yahoo", category: "Analytics" }
};

// Test 1: First Party vs Third Party
function testPartyClassification() {
  const currentDomain = "www.example.com";
  const cookies = [
    { name: "c1", domain: ".example.com" }, // 1st party
    { name: "c2", domain: "www.example.com" }, // 1st party
    { name: "c3", domain: ".facebook.com" }, // 3rd party
    { name: "c4", domain: "api.somethingelse.com" } // 3rd party
  ];
  
  const result = analyzeCookies(cookies, currentDomain, trackerDB);
  
  assert.strictEqual(result.firstParty.length, 2, "Should identify 2 first-party cookies");
  assert.strictEqual(result.thirdParty.length, 2, "Should identify 2 third-party cookies");
  assert.strictEqual(result.firstParty[0].name, "c1");
  assert.strictEqual(result.thirdParty[0].name, "c3");
}

// Test 2: Tracker Identification (Subdomain matching)
function testTrackerMatching() {
  const currentDomain = "news.com";
  // Note: Chrome only returns cookies matching the current URL context
  const cookies = [
    { name: "t1", domain: "facebook.com" }, // Exact match
    { name: "t2", domain: ".doubleclick.net" }, // Starts with dot
    { name: "t3", domain: "pixel.facebook.com" }, // Subdomain of tracker
    { name: "t4", domain: "sub.analytics.yahoo.com" }, // Deep subdomain
    { name: "safe2", domain: "random-api.com" } // Unknown 3rd party
  ];
  
  const result = analyzeCookies(cookies, currentDomain, trackerDB);
  
  assert.strictEqual(result.knownTrackers.length, 4, "Should identify exactly 4 trackers");
  assert.strictEqual(result.unknownThirdParty.length, 1, "Should identify exactly 1 unknown 3rd party");
  
  // Verify deep subdomain matching
  const yahooTracker = result.knownTrackers.find(t => t.instance.name === "t4");
  assert.ok(yahooTracker, "Should match deep subdomains to base tracker domains");
  assert.strictEqual(yahooTracker.company, "Yahoo");
}

// Test 3: Score and Penalty Calculations
function testScoring() {
  const currentDomain = "shop.com";
  const now = Date.now() / 1000;
  
  const cookies = [
    { name: "1p", domain: "shop.com" }, // 1st party (no penalty)
    { name: "3p", domain: "cdn.com" }, // 3rd party (-2 pts)
    { name: "ad1", domain: "facebook.com" }, // Tracker (-5 pts) + Ad (-5 pts) + 3rd party (-2 pts)
    { name: "long", domain: "shop.com", expirationDate: now + 31536000 * 2 } // Long lived (-3 pts)
  ];
  
  // Base: 100
  // 3rd party: 2 cookies (cdn.com, facebook.com) -> 2 * -2 = -4
  // Trackers: 1 cookie (facebook.com) -> 1 * -5 = -5
  // Ad Trackers: 1 cookie (facebook.com) -> 1 * -5 = -5
  // Long-lived: 1 cookie -> 1 * -3 = -3
  // Total penalties = -17
  // Expected Score = 83
  
  const result = analyzeCookies(cookies, currentDomain, trackerDB);
  
  assert.strictEqual(result.score, 83, "Score calculation is incorrect");
  assert.strictEqual(result.penalties.length, 4, "Should have exactly 4 penalty categories");
}

// Test 4: Localhost Edge Case
function testLocalhostEdgeCase() {
  const currentDomain = "localhost";
  const cookies = [
    { name: "c1", domain: "localhost" }
  ];
  
  const result = analyzeCookies(cookies, currentDomain, trackerDB);
  assert.strictEqual(result.firstParty.length, 1, "Should handle localhost as 1st party without breaking O(1) tracker logic");
}

// Test 5: Broken Point - Dotless 3rd Party Domains
// Audit finding: If a cookie domain has no dots (e.g. "intranet"), parts.length is 1, and parts.length - 1 is 0.
// The O(1) loop won't execute, so it won't be checked against the trackerDB.
// We assert its current behavior so it acts as a regression test if fixed in the future.
function testDotlessDomains() {
  const currentDomain = "example.com";
  const cookies = [
    { name: "c1", domain: "intranet" }
  ];
  const db = { "intranet": { company: "LocalCorp", category: "Analytics" } };
  
  const result = analyzeCookies(cookies, currentDomain, db);
  
  assert.strictEqual(result.unknownThirdParty.length, 1, "Dotless domains bypass the optimized tracker matching currently");
}

// ============================================================================
// Tests 6-9: Adversarial tests added by Principal QA audit (Claude Opus)
// Gemini's original 5 tests are preserved above, untouched.
// ============================================================================

// Test 6: TLD Collision — Multi-part TLDs like .co.uk, .com.br, .org.au
// BUG FOUND: rootDomain = currentDomain.split('.').slice(-2).join('.')
// For "bbc.co.uk" this produces "co.uk", meaning ANY cookie from ANY .co.uk
// domain (e.g., ".evil.co.uk") would be falsely classified as 1st party.
// This is a serious false-negative: trackers on shared TLDs escape detection.
function testTLDCollision() {
  const currentDomain = "bbc.co.uk";
  const cookies = [
    { name: "legit", domain: ".bbc.co.uk" },      // True 1st party
    { name: "evil",  domain: ".malware.co.uk" },   // Should be 3rd party!
    { name: "other", domain: ".news.co.uk" }       // Should be 3rd party!
  ];

  const result = analyzeCookies(cookies, currentDomain, {});

  assert.strictEqual(
    result.firstParty.length, 1,
    "TLD BUG REGRESSION: Only .bbc.co.uk should be 1st party"
  );
  assert.strictEqual(
    result.thirdParty.length, 2,
    "The other two domains should be correctly classified as 3rd party"
  );
}

// Test 7: Score Floor Saturation — Massive tracker input
// With 20 ad trackers: 3rd-party penalty = 20*2=40, tracker penalty = 20*5=100,
// ad penalty = 20*5=100 → raw score = 100 - 240 = -140.
// Verifies score is clamped to 0 (not negative), and penalties array is consistent.
function testScoreFloorSaturation() {
  const massiveDB = {};
  const cookies = [];
  for (let i = 0; i < 20; i++) {
    const domain = `tracker${i}.ad.net`;
    massiveDB[domain] = { company: `AdCo${i}`, category: "Advertising" };
    cookies.push({ name: `t${i}`, domain });
  }

  const result = analyzeCookies(cookies, "safe-site.com", massiveDB);

  assert.strictEqual(result.score, 0, "Score must be clamped to 0, never negative");
  assert.ok(result.penalties.length >= 3, "Should have at least 3 penalty categories (3rd-party, trackers, ad-trackers)");

  // Verify the raw penalty math is internally consistent
  const totalPenaltyPts = result.penalties.reduce((sum, p) => sum + p.pts, 0);
  assert.ok(totalPenaltyPts > 100, "Raw penalty total should exceed 100 to prove clamping works");
}

// Test 8: Poisoned Input — null, undefined, and empty arrays
// analyzeCookies is called by both popup.js and background.js. If the Chrome
// cookies API returns null/undefined (e.g., on chrome:// pages), it must not crash.
function testPoisonedInputs() {
  // Empty array — should return perfect score with no crashes
  const emptyResult = analyzeCookies([], "example.com", {});
  assert.strictEqual(emptyResult.score, 100, "Empty cookie array should yield perfect score");
  assert.strictEqual(emptyResult.firstParty.length, 0);
  assert.strictEqual(emptyResult.thirdParty.length, 0);
  assert.strictEqual(emptyResult.penalties.length, 0);

  // null allCookies — should throw TypeError (documenting current behavior)
  assert.throws(
    () => analyzeCookies(null, "example.com", {}),
    TypeError,
    "null input should throw TypeError (allCookies.forEach is not a function)"
  );

  // undefined trackerDatabase — tracker lookup should throw when accessing keys
  assert.throws(
    () => analyzeCookies([{ name: "x", domain: "evil.com" }], "safe.com", undefined),
    TypeError,
    "undefined trackerDatabase should throw when bracket-accessing keys"
  );
}

// Test 9: Cookie with missing or malformed domain field
// In rare edge cases, a cookie object might have domain=undefined or domain=""
// (e.g., from a corrupted browser profile or a mocked API).
// Line 23: cookie.domain.startsWith('.') will throw on undefined.
function testMalformedCookieDomain() {
  const currentDomain = "example.com";

  // undefined domain — should throw TypeError
  assert.throws(
    () => analyzeCookies([{ name: "bad", domain: undefined }], currentDomain, {}),
    TypeError,
    "Cookie with undefined domain should throw TypeError on .startsWith()"
  );

  // empty string domain — should not crash ('' doesn't start with '.', won't match anything)
  const emptyDomainResult = analyzeCookies(
    [{ name: "empty", domain: "" }],
    currentDomain,
    {}
  );
  assert.strictEqual(emptyDomainResult.thirdParty.length, 1, "Empty-string domain should be classified as 3rd party");
}

// Test 10: Duplicate Cookie Inflation
// If Chrome returns the same tracker cookie twice (e.g., from path "/" and "/api"),
// analyzer.js counts each copy as a separate tracker hit, inflating penalties.
// No deduplication exists. We document the current (inflated) behavior here.
function testDuplicateCookieInflation() {
  const currentDomain = "mysite.com";
  const db = { "facebook.com": { company: "Meta", category: "Advertising" } };

  // Same tracker domain, different paths — Chrome can return both
  const cookies = [
    { name: "fr", domain: ".facebook.com", path: "/" },
    { name: "fr", domain: ".facebook.com", path: "/api" }
  ];

  const result = analyzeCookies(cookies, currentDomain, db);

  // CURRENT BEHAVIOR: both copies counted separately
  assert.strictEqual(result.knownTrackers.length, 2, "Duplicates are currently counted individually (no dedup)");

  // Penalty math: 2 third-party (-4) + 2 trackers (-10) + 2 ad trackers (-10) = -24
  // Score = 100 - 24 = 76
  assert.strictEqual(result.score, 76, "Duplicate cookies inflate the penalty (76 instead of ideal 88)");

  // Both tracker entries reference the same company
  const companies = result.knownTrackers.map(t => t.company);
  assert.deepStrictEqual(companies, ["Meta", "Meta"], "Same company appears twice in tracker list");
}

// Test 11: First-Party Tracker Signature Detection
function testFirstPartyTrackerSignature() {
  const currentDomain = "graphdut.vercel.app";
  const db = { "doubleclick.net": { company: "Google", category: "Advertising" } };

  const cookies = [
    { name: "_ga", domain: ".graphdut.vercel.app" }, // Google Analytics 1st-party
    { name: "_fbp", domain: "graphdut.vercel.app" }, // Facebook Pixel 1st-party
    { name: "session_id", domain: "graphdut.vercel.app" } // Normal safe 1st-party
  ];

  const result = analyzeCookies(cookies, currentDomain, db);

  assert.strictEqual(result.firstParty.length, 1, "Only 'session_id' should be a safe 1st party");
  assert.strictEqual(result.firstParty[0].name, "session_id");

  assert.strictEqual(result.knownTrackers.length, 2, "Should identify 2 first-party trackers based on name signatures");
  
  const gaTracker = result.knownTrackers.find(t => t.instance.name === "_ga");
  assert.ok(gaTracker, "_ga should be identified as a known tracker");
  assert.strictEqual(gaTracker.company, "Google");
  assert.strictEqual(gaTracker.category, "Analytics");

  const fbpTracker = result.knownTrackers.find(t => t.instance.name === "_fbp");
  assert.ok(fbpTracker, "_fbp should be identified as a known tracker");
  assert.strictEqual(fbpTracker.company, "Facebook");
  assert.strictEqual(fbpTracker.category, "Advertising");
}

// Run all tests (original 5 + new 5 + 1st-party signature)
try {
  console.log("Running Cookie X-Ray Analyzer Tests...\n");

  console.log("  [Gemini Tests]");
  testPartyClassification();    console.log("  ✓ Test 1: Party Classification");
  testTrackerMatching();        console.log("  ✓ Test 2: Tracker Matching");
  testScoring();                console.log("  ✓ Test 3: Scoring");
  testLocalhostEdgeCase();      console.log("  ✓ Test 4: Localhost Edge Case");
  testDotlessDomains();         console.log("  ✓ Test 5: Dotless Domains");

  console.log("\n  [Principal QA Adversarial Tests]");
  testTLDCollision();           console.log("  ✓ Test 6: TLD Collision (.co.uk)");
  testScoreFloorSaturation();   console.log("  ✓ Test 7: Score Floor Saturation");
  testPoisonedInputs();         console.log("  ✓ Test 8: Poisoned Inputs");
  testMalformedCookieDomain();  console.log("  ✓ Test 9: Malformed Cookie Domain");
  testDuplicateCookieInflation(); console.log("  ✓ Test 10: Duplicate Cookie Inflation");
  testFirstPartyTrackerSignature(); console.log("  ✓ Test 11: 1st-Party Tracker Signatures");

  console.log("\n✅ All 11 tests passed successfully!");
} catch (error) {
  console.error("\n❌ Test failed:", error.message);
  process.exit(1);
}
