# 🍪 Cookie X-Ray — Concepts & Tech Stack

---

## Part 1: Understanding Cookies

### What Is a Cookie?

A cookie is a **tiny text file** that a website saves on your browser. It's just a key-value pair like this:

```
name=session_id    value=abc123xyz    domain=.example.com    expires=2026-12-31
```

That's it. It's not a program, it's not a virus — it's literally a small piece of text.

### Why Do Cookies Exist?

The internet is **stateless** — every time you visit a page, the server has no memory of who you are. Cookies solve this by letting the server leave a "note" on your browser.

| Use Case | Cookie Example | Purpose |
|---|---|---|
| Stay logged in | `session_id=abc123` | So you don't have to log in on every page |
| Remember preferences | `theme=dark` | So the site remembers you like dark mode |
| Shopping cart | `cart=item1,item2` | So your cart isn't empty when you refresh |
| **Tracking you** | `_ga=GA1.2.12345` | So Google knows every page you visited |

The first 3 are useful. The last one is the problem Cookie X-Ray solves.

### What Does a Cookie Actually Contain?

When Chrome stores a cookie, it has these fields:

```javascript
{
  "name": "_ga",                          // The cookie's name
  "value": "GA1.2.1234567890.1624000000", // The stored data
  "domain": ".google-analytics.com",      // WHO created this cookie
  "path": "/",                            // Which pages can read it
  "expirationDate": 1750000000,           // When it expires (Unix timestamp)
  "httpOnly": false,                      // Can JavaScript access it?
  "secure": true,                         // Only sent over HTTPS?
  "sameSite": "none"                      // Can it be sent cross-site?
}
```

---

## Part 2: Cookie Domain

### What Is a Cookie Domain?

The `domain` field tells you **who owns the cookie** — which website created it and can read it.

```
Cookie domain: .example.com
```

This means: "This cookie was created by example.com, and any subdomain like `blog.example.com` or `shop.example.com` can also read it."

### 1st Party vs 3rd Party — The Key Concept

This is the most important concept in Cookie X-Ray:

```
You are visiting:  https://www.shopee.vn
```

| Cookie Domain | Type | Why? |
|---|---|---|
| `.shopee.vn` | ✅ **1st Party** | Same as the site you're on. Shopee set this cookie for their own use. |
| `.google-analytics.com` | 🔴 **3rd Party** | Different domain! Google set this cookie while you were on Shopee. |
| `.facebook.com` | 🔴 **3rd Party** | Facebook set this cookie while you were on Shopee. |
| `.doubleclick.net` | 🔴 **3rd Party** | Google's ad network set this cookie. |

### How Do 3rd Party Cookies Get There?

When you visit `shopee.vn`, the page loads resources from other domains:

```html
<!-- Shopee's HTML page -->

<!-- This loads Google Analytics JavaScript -->
<script src="https://www.google-analytics.com/analytics.js"></script>

<!-- This loads Facebook's tracking pixel -->
<img src="https://www.facebook.com/tr?id=123&ev=PageView" />

<!-- This loads an ad from Google's ad network -->
<iframe src="https://doubleclick.net/ad?id=456"></iframe>
```

Each of these external scripts/images/iframes can set their OWN cookies on your browser. You visited Shopee, but now Google, Facebook, and Doubleclick all have cookies on your machine.

### Why Is This Bad?

Because `google-analytics.com` cookies are on **millions of websites**. So Google can track:

```
Monday:     User visited shopee.vn          (cookie: _ga=USER_123)
Monday:     User visited tiki.vn            (cookie: _ga=USER_123)  ← same cookie!
Tuesday:    User visited vnexpress.net      (cookie: _ga=USER_123)  ← same cookie!
Wednesday:  User visited lazada.vn          (cookie: _ga=USER_123)  ← still you!
```

Same cookie, same user ID, across different websites. **That's cross-site tracking.**

---

## Part 3: Known Tracking Domains

### What Is a "Known Tracking Domain"?

A tracking domain is a domain that exists **primarily to track users** across websites. The privacy community maintains open-source lists of these domains.

### Real Examples of Known Trackers

| Domain | Company | What It Does |
|---|---|---|
| `google-analytics.com` | Google | Tracks page views, clicks, user behavior |
| `doubleclick.net` | Google | Serves targeted ads, tracks ad clicks |
| `facebook.com` / `facebook.net` | Meta | Tracks you across sites with the FB pixel |
| `hotjar.com` | Hotjar | Records your mouse movements and clicks |
| `mixpanel.com` | Mixpanel | Tracks product usage events |
| `segment.com` | Twilio | Collects user data and sends to other tools |
| `criteo.com` | Criteo | Retargeting ads (shows you ads for stuff you looked at) |
| `adnxs.com` | Microsoft/Xandr | Programmatic advertising |
| `tiktok.com` | ByteDance | TikTok pixel, cross-site ad tracking |
| `twitter.com` / `t.co` | X (Twitter) | Conversion tracking for ads |

### Where Do We Get This List?

These are **free, open-source, community-maintained** lists:

| Source | Maintained By | Format | URL |
|---|---|---|---|
| **Disconnect List** | Disconnect.me | JSON | [GitHub](https://github.com/nickstenning/disconnect-tracking-protection) |
| **DuckDuckGo Tracker Radar** | DuckDuckGo | JSON | [GitHub](https://github.com/nickstenning/disconnect-tracking-protection) |
| **EasyPrivacy** | EasyList community | Text filter list | [easylist.to](https://easylist.to/) |

For Cookie X-Ray, we will bundle a **simplified JSON version** of these lists directly into the extension:

```json
{
  "trackers": {
    "google-analytics.com": {
      "company": "Google",
      "category": "analytics",
      "purpose": "Tracks page views, sessions, and user behavior",
      "risk": "medium",
      "commonCookies": ["_ga", "_gid", "_gat"]
    },
    "doubleclick.net": {
      "company": "Google",
      "category": "advertising",
      "purpose": "Serves targeted ads and tracks ad clicks",
      "risk": "high",
      "commonCookies": ["IDE", "test_cookie", "DSID"]
    },
    "facebook.net": {
      "company": "Meta",
      "category": "advertising",
      "purpose": "Cross-site user tracking for ad targeting",
      "risk": "high",
      "commonCookies": ["_fbp", "fr", "tr"]
    }
  }
}
```

---

## Part 4: Tech Stack

### Overview

```
┌──────────────────────────────────────────────────┐
│              Cookie X-Ray Extension              │
├──────────────────────────────────────────────────┤
│  Language:     JavaScript (vanilla, no framework)│
│  Styling:      CSS (vanilla, no Tailwind)        │
│  APIs:         Chrome Extension APIs             │
│  Libraries:    None needed (zero dependencies)   │
│  Backend:      None (100% client-side)           │
│  Database:     None (or IndexedDB for history)   │
│  Cost:         $0                                │
└──────────────────────────────────────────────────┘
```

### File Structure

```
cookie-xray/
│
├── manifest.json          ← Extension config (permissions, icons, popup)
├── popup.html             ← Dashboard UI layout
├── popup.css              ← Dashboard styling
├── popup.js               ← Main logic (read, classify, identify, score)
├── background.js          ← Runs in background (updates badge icon)
├── data/
│   └── trackers.json      ← Known tracker database (bundled locally)
└── icons/
    ├── icon-16.png        ← Toolbar icon (16x16)
    ├── icon-48.png        ← Extension page icon (48x48)
    └── icon-128.png       ← Chrome Web Store icon (128x128)
```

### What Each File Does

#### `manifest.json` — The Extension's ID Card
Tells Chrome what your extension is, what permissions it needs, and what files to load.

```json
{
  "manifest_version": 3,
  "name": "Cookie X-Ray",
  "version": "1.0.0",
  "description": "See who is tracking you on every website",
  "permissions": ["cookies", "activeTab", "storage"],
  "host_permissions": ["<all_urls>"],
  "action": {
    "default_popup": "popup.html",
    "default_icon": "icons/icon-48.png"
  },
  "background": {
    "service_worker": "background.js"
  }
}
```

| Permission | Why We Need It |
|---|---|
| `cookies` | To read all cookies for the current site |
| `activeTab` | To know which website the user is currently visiting |
| `storage` | To save user preferences (optional, for settings) |
| `<all_urls>` | To read cookies from any website the user visits |

#### `popup.html` + `popup.css` — The Visual Dashboard
Standard HTML + CSS. This is the popup that appears when the user clicks the extension icon. No framework needed — just vanilla HTML.

#### `popup.js` — The Brain
This is where the 4-step mechanism lives:

```
Read cookies → Classify (1st/3rd party) → Identify trackers → Calculate score → Render UI
```

Uses these Chrome APIs:
| API | Purpose |
|---|---|
| `chrome.cookies.getAll()` | Get all cookies for a URL |
| `chrome.tabs.query()` | Get the current tab's URL |
| `chrome.action.setBadgeText()` | Set the badge number on the icon |
| `chrome.action.setBadgeBackgroundColor()` | Set badge color (green/yellow/red) |
| `chrome.storage.local` | Save settings or history locally |

#### `background.js` — The Watcher
A service worker that runs in the background. Every time you navigate to a new page, it:
1. Reads the cookies for that page
2. Counts them
3. Updates the badge icon with the count and color

#### `data/trackers.json` — The Knowledge Base
A local JSON file bundled with the extension containing known tracker domains, their companies, categories, and purposes. Sourced from free open-source lists.

### What You Do NOT Need

| Thing | Why Not |
|---|---|
| React / Vue / Angular | Overkill. The popup is a single page with simple UI |
| Node.js / npm | No build step needed. Raw HTML/CSS/JS works directly |
| A backend server | Everything runs in the browser |
| A database (PostgreSQL, MongoDB) | Chrome's local storage or IndexedDB is enough |
| Any paid API | All data is bundled locally |
| Webpack / Vite | No bundling needed for a simple extension |

### Development Tools (All Free)

| Tool | Purpose |
|---|---|
| **VS Code** | Code editor |
| **Chrome browser** | Load and test the extension via `chrome://extensions` |
| **Chrome DevTools** | Debug the popup (right-click popup → Inspect) |
| **Git + GitHub** | Version control and publishing source code |
| **Chrome Web Store** | Publish the extension ($5 one-time fee) |

### How to Test Locally (Zero Setup)

```
1. Open Chrome → go to chrome://extensions
2. Enable "Developer mode" (toggle in top right)
3. Click "Load unpacked"
4. Select your cookie-xray/ folder
5. Done! The extension is now live in your browser.
```

No compiling, no building, no installing packages. Just save a file, refresh the extension, and test.
