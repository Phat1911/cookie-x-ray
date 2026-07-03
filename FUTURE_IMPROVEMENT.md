## 1. Create a small Node.js script (e.g., scripts/fetch-trackers.js) that automatically downloads the open-source Disconnect Tracking Protection List, parses it, and converts thousands of trackers into our trackers.json format

## 2. Extract the core math into a separate file (e.g., utils/analyzer.js) and then use ES Modules to import that single function into both background.js and popup.js.

## 3. Improve checking cookies algorithm of utils/analyzer.js  from O(N*M) -> (NlogM) or O(N)  