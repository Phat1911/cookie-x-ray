# 🔍 Cookie X-Ray — Tool Summary

## What Is It?

A **free Chrome browser extension** that gives every internet user a clear, visual answer to one question:

> *"Who is tracking me on this website, and how bad is it?"*

---

## The Problem It Solves

Every website drops cookies on your browser. GDPR popups ask you to "Accept All" or "Manage Preferences," but:

- Nobody reads the cookie popup — they just click "Accept All"
- Even if you click "Manage," the categories are vague ("Performance Cookies", "Marketing Cookies")
- You have **zero visibility** into what's actually happening behind the scenes
- Existing browser cookie tools (like EditThisCookie) show raw technical data that normal people can't understand

**Cookie X-Ray replaces confusion with clarity.**

---

## The User Experience

### Step 1: Visit Any Website
You browse normally. The Cookie X-Ray icon sits in your toolbar showing a color-coded badge:

| Badge | Meaning |
|-------|---------|
| 🟢 `3` | 3 cookies, all safe (1st-party only) |
| 🟡 `12` | 12 cookies, some 3rd-party present |
| 🔴 `27` | 27 cookies, many known trackers detected |

### Step 2: Click the Icon → See the X-Ray Dashboard

A popup opens with a clean, visual dashboard:

```
┌─────────────────────────────────────────────┐
│  🔍 Cookie X-Ray         example.com        │
├─────────────────────────────────────────────┤
│                                             │
│  Privacy Score:  ██████░░░░  62/100         │
│                                             │
│  📊 Overview                                │
│  ├─ Total Cookies:       18                 │
│  ├─ 1st Party:           5  (safe)          │
│  ├─ 3rd Party:           13 (risky)         │
│  └─ Known Trackers:      7  (identified)    │
│                                             │
├─────────────────────────────────────────────┤
│  🔴 Known Trackers Found:                   │
│                                             │
│  ⬤ Google Analytics    │ _ga, _gid         │
│    Tracks: page views, user behavior        │
│    Expires: 2 years                         │
│                                             │
│  ⬤ Facebook Pixel      │ _fbp              │
│    Tracks: cross-site ad targeting          │
│    Expires: 90 days                         │
│                                             │
│  ⬤ Doubleclick (Google) │ IDE, test_cookie  │
│    Tracks: ad clicks, retargeting           │
│    Expires: 1 year                          │
│                                             │
├─────────────────────────────────────────────┤
│  🟢 1st Party Cookies (Safe):               │
│                                             │
│  ⬤ session_id  │ Login session │ 24 hours   │
│  ⬤ theme       │ Dark mode     │ 1 year     │
│  ⬤ lang        │ Language      │ 1 year     │
│                                             │
├─────────────────────────────────────────────┤
│  [ 🗑️ Delete All 3rd-Party ]               │
└─────────────────────────────────────────────┘
```

---

## Core Mechanism (How It Works Under the Hood)

The entire tool runs through **4 simple steps**, all happening locally in the browser with zero internet calls:

### Step 1 — Intercept: Read All Cookies

When you click the extension icon, it calls the Chrome Cookies API to get every cookie associated with the current tab's URL.

```
Chrome API: chrome.cookies.getAll({ url: activeTab.url })
     ↓
Returns: Array of cookie objects
     ↓
Each cookie has: { name, value, domain, path, expirationDate, httpOnly, secure, sameSite }
```

### Step 2 — Classify: 1st Party vs 3rd Party

Compare each cookie's domain against the current page's domain.

```
Page URL:       https://www.example.com
Cookie domain:  .example.com       → ✅ 1st Party (same domain)
Cookie domain:  .google-analytics.com  → 🔴 3rd Party (different domain)
Cookie domain:  .facebook.com      → 🔴 3rd Party (different domain)
```

The rule is simple:
```
IF cookie.domain contains pageDomain → 1st Party
ELSE → 3rd Party
```

### Step 3 — Identify: Match Against Known Tracker Database

The extension ships with a **local JSON file** of known tracking domains, sourced from free, open-source tracker lists maintained by the privacy community.

```
Local tracker database (bundled with extension):
{
  "google-analytics.com": {
    "company": "Google",
    "category": "Analytics",
    "purpose": "Tracks page views and user behavior",
    "cookies": ["_ga", "_gid", "_gat"]
  },
  "facebook.com": {
    "company": "Meta",
    "category": "Advertising",
    "purpose": "Cross-site ad targeting and retargeting",
    "cookies": ["_fbp", "fr"]
  },
  "doubleclick.net": {
    "company": "Google",
    "category": "Advertising",
    "purpose": "Ad serving and click tracking",
    "cookies": ["IDE", "test_cookie"]
  }
  // ... hundreds more entries
}
```

For each 3rd-party cookie, the extension checks:
```
IF cookie.domain is found in tracker database
  → Show tracker name, company, purpose, and category
ELSE
  → Show as "Unknown 3rd Party" (still flagged as risky)
```

**Free data sources for this database:**
- [Disconnect Tracking Protection List](https://github.com/nickstenning/disconnect-tracking-protection) (open-source)
- [EasyPrivacy List](https://easylist.to/) (open-source)
- [DuckDuckGo Tracker Radar](https://github.com/nickstenning/disconnect-tracking-protection) (open-source)

### Step 4 — Score: Calculate Privacy Score

A simple formula that produces a 0–100 score:

```
Privacy Score = 100 - penalties

Penalties:
  - Each 3rd-party cookie:         -2 points
  - Each known tracker:            -5 points
  - Each cookie lasting > 1 year:  -3 points (long-lived = more invasive)
  - Each advertising tracker:      -5 extra points

Minimum score: 0
Maximum score: 100
```

Example:
```
example.com:
  18 total cookies
  13 third-party cookies   → 13 × 2 = -26
  7 known trackers         → 7 × 5  = -35
  3 cookies > 1 year       → 3 × 3  = -9
  2 ad trackers            → 2 × 5  = -10

  Score = 100 - 26 - 35 - 9 - 10 = 20/100 🔴 Very Poor
```

---

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────┐
│                    USER'S BROWSER                       │
│                                                         │
│  ┌──────────┐    ┌──────────────────────────────────┐   │
│  │ Any      │    │ Cookie X-Ray Extension            │   │
│  │ Website  │    │                                    │   │
│  │          │    │  ┌─────────┐   ┌───────────────┐  │   │
│  │ Drops    │───▶│  │ Step 1  │──▶│ Step 2        │  │   │
│  │ Cookies  │    │  │ READ    │   │ CLASSIFY      │  │   │
│  │          │    │  │ cookies │   │ 1st vs 3rd    │  │   │
│  └──────────┘    │  └─────────┘   └───────┬───────┘  │   │
│                  │                        │          │   │
│                  │                        ▼          │   │
│                  │  ┌───────────────┐  ┌──────────┐  │   │
│                  │  │ tracker-      │  │ Step 3   │  │   │
│                  │  │ list.json     │─▶│ IDENTIFY │  │   │
│                  │  │ (local file)  │  │ trackers │  │   │
│                  │  └───────────────┘  └────┬─────┘  │   │
│                  │                          │        │   │
│                  │                          ▼        │   │
│                  │                    ┌──────────┐   │   │
│                  │                    │ Step 4   │   │   │
│                  │                    │ SCORE    │   │   │
│                  │                    │ privacy  │   │   │
│                  │                    └────┬─────┘   │   │
│                  │                         │        │   │
│                  │                         ▼        │   │
│                  │                  ┌────────────┐   │   │
│                  │                  │ popup.html │   │   │
│                  │                  │ DASHBOARD  │   │   │
│                  │                  └────────────┘   │   │
│                  └──────────────────────────────────┘   │
│                                                         │
│              🔒 Everything runs locally.                │
│              🚫 Zero data sent to any server.           │
└─────────────────────────────────────────────────────────┘
```

---

## Key Selling Points

| Feature | Why Users Care |
|---|---|
| **Zero cloud / zero data collection** | The privacy tool itself doesn't track you (unlike some ironic competitors) |
| **Visual, not technical** | Normal people can understand it, not just developers |
| **Passive** | Works automatically on every site, no manual scanning |
| **Educational** | Explains *what* each tracker does, not just that it exists |
| **Actionable** | One-click delete of all 3rd-party cookies per site |
| **Free forever** | No backend = no hosting costs = no reason to ever charge |

# 🔒 Cookie X-Ray — Security, CI/CD & Docker

---

## Part 1: Security — YES, This Matters A Lot

Cookie X-Ray is a **privacy/security tool**. If the tool itself has security flaws, it would be embarrassing and dangerous. Here's everything you need to care about:

### 1.1 — Permission Minimization (Principle of Least Privilege)

Chrome reviews your extension's permissions before publishing. **Request only what you need.**

```json
// manifest.json

// ✅ GOOD — Minimal permissions
{
  "permissions": ["cookies", "activeTab", "storage"],
  "host_permissions": ["<all_urls>"]
}

// ❌ BAD — Over-requesting permissions
{
  "permissions": [
    "cookies", "activeTab", "storage",
    "tabs",          // ← Not needed (activeTab is enough)
    "webRequest",    // ← Not needed for v1
    "history",       // ← Not needed
    "bookmarks"      // ← Definitely not needed
  ]
}
```

| Permission | Do We Need It? | Why / Why Not |
|---|---|---|
| `cookies` | ✅ Yes | Core feature — reading cookies |
| `activeTab` | ✅ Yes | To get the current tab's URL |
| `storage` | ✅ Yes | To save user settings locally |
| `<all_urls>` | ✅ Yes | To read cookies from any site |
| `tabs` | ❌ No | `activeTab` is more restrictive and sufficient |
| `webRequest` | ❌ No | We don't need to intercept network requests |
| `history` | ❌ No | We don't touch browsing history |

> [!IMPORTANT]
> Chrome Web Store reviewers **will reject** your extension if you request permissions you don't use. Less permissions = faster approval + more user trust.

### 1.2 — Content Security Policy (CSP)

Chrome extensions have a built-in CSP. You should make it **as strict as possible**:

```json
// manifest.json
{
  "content_security_policy": {
    "extension_pages": "script-src 'self'; object-src 'none'; style-src 'self'"
  }
}
```

| Rule | What It Does |
|---|---|
| `script-src 'self'` | Only run JavaScript from your own extension files. Blocks any injected scripts. |
| `object-src 'none'` | Block Flash, Java applets, and other plugins (attack vectors). |
| `style-src 'self'` | Only load CSS from your own files. No external stylesheets. |

> [!CAUTION]
> **NEVER use `'unsafe-inline'` or `'unsafe-eval'`** in a security extension. These allow inline scripts and `eval()`, which are the #1 XSS attack vector.

### 1.3 — XSS Prevention (Critical)

Your popup displays cookie **names and values** from websites. A malicious website could set a cookie like:

```
name: <img src=x onerror="alert('hacked')">
value: <script>steal(document.cookie)</script>
```

If you render this directly into your popup HTML, **you've just been XSSed by a cookie.**

```javascript
// ❌ DANGEROUS — Never do this
document.getElementById('cookie-list').innerHTML = cookie.name;

// ✅ SAFE — Always use textContent
document.getElementById('cookie-list').textContent = cookie.name;

// ✅ SAFE — Or sanitize if you need HTML structure
function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
```

| Method | Safe? | Why |
|---|---|---|
| `element.innerHTML = data` | 🔴 **NO** | Parses HTML, executes scripts |
| `element.textContent = data` | 🟢 **YES** | Treats everything as plain text |
| `document.createElement()` | 🟢 **YES** | Build DOM nodes programmatically |

> [!WARNING]
> This is the **#1 security risk** in Cookie X-Ray. Every piece of cookie data displayed in the popup must be escaped or set via `textContent`. Never use `innerHTML` with untrusted data.

### 1.4 — Data Handling & Privacy

Since this is a **privacy tool**, you must be extremely careful with user data:

```
┌─────────────────────────────────────────────────┐
│              Data Handling Rules                 │
├─────────────────────────────────────────────────┤
│ ✅ Cookie data stays in the browser             │
│ ✅ No data is ever sent to any external server  │
│ ✅ No analytics/tracking in the extension itself│
│ ✅ User settings stored only in chrome.storage  │
│ ✅ No remote scripts loaded                     │
│ ❌ NEVER log cookie values to console in prod   │
│ ❌ NEVER send cookie data over the network      │
│ ❌ NEVER include Google Analytics in your tool   │
└─────────────────────────────────────────────────┘
```

> [!CAUTION]
> If your privacy tool secretly sends data to a server, and someone discovers it, your reputation is **permanently destroyed**. Zero tolerance on this.

### 1.5 — Supply Chain Security

Since we use **zero npm dependencies**, the attack surface is tiny. But still:

| Risk | Mitigation |
|---|---|
| Malicious tracker list update | Pin a specific version of the tracker list. Review diffs before updating. |
| Compromised GitHub account | Enable 2FA on your GitHub. Sign your commits. |
| Chrome Web Store account hijack | Enable 2FA on your Google Developer account. |
| Malicious contributor PR | Review all PRs manually. Never auto-merge. |

### 1.6 — Chrome Web Store Security Review

Before publishing, Chrome will review your extension. To pass:

| Requirement | How to Comply |
|---|---|
| Clear privacy policy | Write a simple `PRIVACY.md`: "We collect zero data. Everything runs locally." |
| Justified permissions | Every permission in manifest.json must be explained |
| No obfuscated code | Don't minify or bundle. Ship readable source. |
| Single purpose | The extension does one thing: show cookie information |

---

## Part 2: CI/CD — Useful, But Keep It Simple

### Do You Need CI/CD?

For **v1.0**, CI/CD is optional. You can manually zip and upload to Chrome Web Store.  
For **v1.1+**, a simple GitHub Actions pipeline saves time and prevents mistakes.

### Recommended: Lightweight GitHub Actions Pipeline

```yaml
# .github/workflows/ci.yml
name: Cookie X-Ray CI

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  lint-and-test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      # Lint JavaScript
      - name: Lint with ESLint
        run: |
          npm install -g eslint
          eslint popup.js background.js

      # Validate manifest.json
      - name: Validate manifest
        run: |
          node -e "
            const m = require('./manifest.json');
            if (m.manifest_version !== 3) throw 'Must be MV3';
            if (!m.permissions.includes('cookies')) throw 'Missing cookies permission';
            console.log('✅ manifest.json is valid');
          "

      # Check for security anti-patterns
      - name: Security check
        run: |
          echo "Checking for dangerous patterns..."
          if grep -rn 'innerHTML\s*=' popup.js background.js; then
            echo "❌ FAIL: Found innerHTML usage. Use textContent instead."
            exit 1
          fi
          if grep -rn 'eval(' popup.js background.js; then
            echo "❌ FAIL: Found eval() usage. This is a security risk."
            exit 1
          fi
          if grep -rn 'unsafe-inline' manifest.json; then
            echo "❌ FAIL: Found unsafe-inline in CSP."
            exit 1
          fi
          echo "✅ No dangerous patterns found."

  # Build the extension zip for release
  package:
    runs-on: ubuntu-latest
    needs: lint-and-test
    if: github.ref == 'refs/heads/main'
    steps:
      - uses: actions/checkout@v4

      - name: Create extension ZIP
        run: |
          mkdir -p dist
          zip -r dist/cookie-xray-${{ github.sha }}.zip \
            manifest.json popup.html popup.css popup.js \
            background.js data/ icons/ \
            -x ".*" "node_modules/*" ".github/*" "tests/*"

      - name: Upload artifact
        uses: actions/upload-artifact@v4
        with:
          name: cookie-xray-extension
          path: dist/*.zip
```

### What This Pipeline Does

```
Every Push / PR to main:
│
├── 1. Lint ──────────── ESLint checks code quality
├── 2. Validate ──────── Checks manifest.json is correct
├── 3. Security Scan ─── Grep for innerHTML, eval(), unsafe-inline
│
└── 4. Package (main only)
    └── Creates a .zip file ready to upload to Chrome Web Store
```

### What You Do NOT Need (Overkill)

| CI/CD Feature | Needed? | Why |
|---|---|---|
| ESLint + basic validation | ✅ Yes | Catches bugs and security issues |
| Auto-zip packaging | ✅ Yes | Saves manual work |
| Security grep scan | ✅ Yes | Prevents XSS from slipping in |
| Unit tests (Jest) | 🟡 Nice to have | Test the scoring logic and classifier |
| E2E browser tests (Puppeteer) | ❌ Overkill for v1 | Complex to set up, low ROI initially |
| Auto-publish to Chrome Web Store | ❌ Overkill for v1 | Manual upload is fine for early versions |
| SonarQube / advanced SAST | ❌ Overkill | The grep security scan is enough |
| Semantic versioning bot | ❌ Overkill | Just bump version manually |

### Recommended Testing (Simple & Free)

```javascript
// tests/scoring.test.js — test with Node.js assert (no library needed)
const assert = require('assert');
const { calculateScore } = require('../popup.js');

// Test: site with no 3rd party cookies = perfect score
assert.strictEqual(
  calculateScore({ thirdParty: 0, trackers: 0, longLived: 0, adTrackers: 0 }),
  100
);

// Test: heavily tracked site = low score
assert.ok(
  calculateScore({ thirdParty: 15, trackers: 8, longLived: 5, adTrackers: 4 }) < 30
);

console.log('✅ All tests passed');
```

Run with: `node tests/scoring.test.js` — no Jest, no npm, no setup.

---

## Part 3: Docker — NO, You Don't Need It

### Honest Answer

**Docker is completely unnecessary for this project.** Here's why:

```
Docker is for:                      Cookie X-Ray is:
├── Running backend servers         ├── No backend server
├── Database containers             ├── No database
├── Microservices architecture      ├── Single extension, no services
├── Consistent dev environments     ├── Just HTML/CSS/JS, runs everywhere
├── Deploying to cloud              ├── Deployed to Chrome Web Store
└── Complex multi-service apps      └── 7 files, zero dependencies
```

| Question | Answer |
|---|---|
| Is there a server to containerize? | No |
| Is there a database to containerize? | No |
| Are there dependencies that differ between OSes? | No |
| Would Docker improve development speed? | No, it would add complexity |
| Would Docker improve deployment? | No, you upload a .zip to Chrome Web Store |

### The One Exception

Docker *could* be useful later if you add **automated E2E testing** with a headless browser:

```dockerfile
# Only useful for CI testing, NOT for development
FROM node:20-alpine
RUN npx puppeteer browsers install chrome
COPY . /app
WORKDIR /app
CMD ["node", "tests/e2e.js"]
```

But this is a **v2.0+ concern**, not v1.0.

---

## Summary — What to Do for v1.0

| Topic | Verdict | Action |
|---|---|---|
| **Security** | 🔴 Critical | Follow all rules above from day 1. Especially XSS prevention. |
| **CI/CD** | 🟡 Nice to have | Set up a simple GitHub Actions pipeline (lint + security grep + zip) |
| **Docker** | 🟢 Skip it | Not needed. Don't add complexity that adds zero value. |

### Priority Order

```
1. 🔒 Security  ← Do this FIRST. Build secure from day 1.
2. 📦 CI/CD     ← Set up after v1.0 works. Takes 30 minutes.
3. 🐳 Docker    ← Skip entirely unless you add E2E tests later.
```
