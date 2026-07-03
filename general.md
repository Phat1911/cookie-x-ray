# Cookie X-Ray: Project Overview & Developer Guide

Welcome to **Cookie X-Ray**, an advanced Chrome Extension designed to analyze, intercept, and manage tracking cookies across the web. This document serves as the comprehensive guide to understanding the project's architecture, its core features, and instructions on how to install it locally.

---

## 1. Project Structure Tree

```text
cookie-extension/
├── manifest.json           # Extension configuration and permissions
├── background.js           # Background service worker (The "Cookie Sniper")
├── popup.html              # UI layout for the extension popup
├── popup.css               # Styling for the UI (glassmorphism & modern design)
├── popup.js                # Core UI logic, state management, and user interactions
├── data/
│   ├── rules.json          # Declarative Net Request (DNR) fallback ruleset
│   └── trackers.json       # Third-party tracker signature database
├── icons/                  # Application icons
├── utils/
│   ├── analyzer.js         # Logic for identifying and scoring cookies
│   ├── security.js         # Utilities for safely rendering HTML (preventing XSS)
│   └── updater.js          # Logic for updating tracker database and DNR shields
├── scripts/                # Utility scripts (if any)
└── test/                   # Testing environment files
```

---

## 2. File Descriptions

### Core Extension Files
* **`manifest.json`**: The heart of the extension. It defines permissions (like `cookies`, `declarativeNetRequest`, `storage`), registers the background worker, and links the popup interface. We use Manifest V3.
* **`background.js`**: The invisible engine that runs in the background. It listens to browser events (like cookies being created) and houses the "Cookie Sniper" logic to aggressively delete cookies from shielded trackers.
* **`popup.html`**: The structural backbone of the user interface. It defines the layout using standard HTML5 but keeps it clean and semantic.
* **`popup.css`**: Provides the visual aesthetics. We heavily utilize CSS variables, flexbox, and modern design trends (like glassmorphism and smooth transitions) to make the UI feel premium.
* **`popup.js`**: The main controller for the UI. It dynamically fetches the current tab's cookies, triggers the analysis, manages the Shield/Backup state, and handles all button clicks (like Delete and Restore).

### Utility Modules (`/utils`)
* **`analyzer.js`**: Contains the mathematical logic for calculating the "Privacy Score" and the `isTrackerCookie` / `identifyCookie` functions. It compares browser cookies against our known first-party and third-party signatures to categorize them.
* **`security.js`**: A tiny but critical module. It provides a `DOM.create` helper that safely builds HTML elements using `document.createElement()`, strictly preventing Cross-Site Scripting (XSS) attacks.
* **`updater.js`**: Manages the dynamic blocking rules using Chrome's `declarativeNetRequest` API. It transforms user choices (like deleting a tracker) into actual network-level firewalls.

### Data Storage (`/data`)
* **`trackers.json`**: A static JSON database containing known third-party tracking domains (e.g., Google Analytics, Facebook Pixel) and their categories.

---

## 3. Core Features & Workflows

### Feature 1: Cookie Analysis & Privacy Scoring
* **How users execute it:** The user simply clicks the extension icon in their Chrome toolbar while browsing any webpage.
* **When it fires:** It fires immediately upon the popup opening (`DOMContentLoaded`).
* **How the codebase completes it:** 
  1. `popup.js` uses `chrome.cookies.getAll({ url: currentUrl })` to fetch all cookies for the current tab.
  2. It passes this array to `analyzeCookies()` in `analyzer.js`.
  3. The analyzer checks each cookie against `FIRST_PARTY_TRACKER_SIGNATURES` and `trackerDatabase`.
  4. It calculates penalties based on tracking behavior and long-lived expirations to generate a final Privacy Score (0-100).
* **Why we apply this way:** Fetching cookies live from the browser ensures 100% accuracy of the current state, preventing duplicate counts or stale data.

### Feature 2: Tracker Deletion & DNR Network Shield
* **How users execute it:** The user clicks the red "Trash" icon next to a specific tracker (or "Delete 3rd-Party" for all).
* **When it fires:** Triggers the `deleteCookies()` function in `popup.js`.
* **How the codebase completes it:**
  1. The targeted cookies are serialized and backed up to `chrome.storage.local`.
  2. A "Shield Flag" (e.g., `shield_example.com_Facebook: true`) is saved in storage.
  3. `updater.js` generates a dynamic `declarativeNetRequest` rule to block all future network requests to the tracker's domain.
  4. Finally, `chrome.cookies.remove()` actively deletes the existing cookies from the browser.
* **Why we apply this way:** Simply deleting a cookie isn't enough, because trackers will recreate them instantly. By placing a dynamic network shield (DNR) *before* deleting the cookie, we cut off the tracker's ability to communicate with its server.

### Feature 3: Tracker Restoration
* **How users execute it:** The user clicks the blue "Restore" (Undo) arrow next to a previously deleted tracker.
* **When it fires:** Triggers the `restoreCookies()` function in `popup.js`.
* **How the codebase completes it:**
  1. The backup is retrieved from `chrome.storage.local`, and the Shield flag is deleted.
  2. `updater.js` removes the DNR network rule, allowing traffic to flow again.
  3. The extension iterates through the backup array and uses `chrome.cookies.set()` to recreate the cookies. (We deliberately strip strict parameters like `partitionKey` and enforce `secure: true` to prevent Chrome's security engine from silently rejecting the restoration).
  4. The UI is re-rendered by fetching the live state again.
* **Why we apply this way:** Restoring must be exact. By saving a raw JSON backup of the cookie object, we ensure that when the user changes their mind, the website's functionality is perfectly restored without breaking their session.

### Feature 4: "Cookie Sniper" (Background Auto-Deletion)
* **How users execute it:** The user does nothing. It runs automatically in the background.
* **When it fires:** Whenever a website uses *inline JavaScript* to forcefully recreate a tracker cookie that the user previously shielded.
* **How the codebase completes it:**
  1. The `chrome.cookies.onChanged` listener in `background.js` detects the birth of a new cookie.
  2. It uses `identifyCookie()` (from `analyzer.js`) to check if it belongs to a known tracker.
  3. It intelligently scans `chrome.storage.local` to see if the user has an active shield against that tracker on the matching domain.
  4. If a match is found, the Sniper instantly executes `chrome.cookies.remove()`, killing the cookie milliseconds after it was created.
* **Why we apply this way:** DNR (Network Shields) can only block HTTP network requests. First-party trackers (like `_fbp` or `_ga`) often use inline scripts directly on the HTML page to set cookies, completely bypassing network blockers. The Cookie Sniper acts as the ultimate fallback defense to ensure user consent is respected.

---

## 4. Installation & Usage Guide

If you have cloned this repository to your local machine, follow these steps to install and run the extension in Google Chrome:

### Prerequisites
* Google Chrome Browser
* Git (to clone the repository)

### Installation Steps
1. **Clone the Repository:**
   Open your terminal and clone the project to a folder on your computer.
   ```bash
   git clone <repository_url>
   cd cookie-extension
   ```

2. **Open Chrome Extensions Page:**
   Open Google Chrome and type `chrome://extensions/` into the URL address bar and hit Enter.

3. **Enable Developer Mode:**
   In the top right corner of the Extensions page, toggle the switch that says **"Developer mode"** to the ON position.

4. **Load the Extension:**
   * Click the **"Load unpacked"** button that appears in the top left corner.
   * A file browser window will open. Navigate to the folder where you cloned the repository (the folder containing the `manifest.json` file).
   * Select the folder and click "Select Folder".

5. **Pin the Extension (Optional but recommended):**
   * Click the puzzle piece icon in the top right of your Chrome toolbar.
   * Find "Cookie X-Ray" in the list and click the "Pin" icon next to it so it stays visible.

### Usage Instructions
1. **Analyze:** Navigate to any website (e.g., `https://www.theverge.com` or `https://www.studocu.vn`). Click the Cookie X-Ray icon in your toolbar. You will see a detailed breakdown of your Privacy Score and all trackers currently watching you.
2. **Shield:** Find a tracker in the "Known Trackers" list and click the red Trash icon. Watch your Privacy Score increase immediately.
3. **Verify:** Reload the webpage and open the extension again. The tracker will still be shielded, and its cookie count will remain at 0, proving the DNR shield and Cookie Sniper are working.
4. **Restore:** If you break a website and need to revert, click the blue Restore arrow next to the tracker. The cookie will instantly return, and the network shield will be lifted.
