/**
 * Security Utilities for Cookie X-Ray
 *
 * This file contains helper functions to safely interact with the DOM.
 * CRITICAL SECURITY RULE: NEVER use .innerHTML anywhere in this extension.
 * Always use document.createElement() and .textContent to prevent XSS.
 */

/**
 * @file utils/security.js
 * @description Provides a safe DOM manipulation utility to prevent Cross-Site Scripting (XSS).
 * Chrome Extension Manifest V3 enforces strict Content Security Policies. We use this utility
 * to safely construct HTML elements rather than using potentially dangerous innerHTML.
 */
export const DOM = {
  /**
   * Creates an HTML element safely.
   * @param {string} tag - The HTML tag name (e.g., 'div', 'span').
   * @param {Object} attributes - Optional attributes (e.g., { class: 'btn', id: 'myBtn' }).
   * @param {string|Array<HTMLElement>} content - Text content or array of child elements.
   * @returns {HTMLElement} The constructed element.
   */
  create(tag, attributes = {}, content = null) {
    const el = document.createElement(tag);

    // Safely apply attributes
    for (const [key, value] of Object.entries(attributes)) {
      if (key === 'className') {
        el.className = value;
      } else {
        el.setAttribute(key, value);
      }
    }

    // Safely append content
    if (content !== null) {
      if (Array.isArray(content)) {
        content.forEach(child => {
          if (child instanceof HTMLElement) {
            el.appendChild(child);
          } else {
            // Fallback for strings mixed in array
            el.appendChild(document.createTextNode(String(child)));
          }
        });
      } else if (content instanceof HTMLElement) {
        el.appendChild(content);
      } else {
        // This is safe: textContent automatically escapes HTML tags
        el.textContent = String(content);
      }
    }

    return el;
  },

  /**
   * Clears all children from an element safely.
   * @param {HTMLElement} element
   */
  clear(element) {
    while (element.firstChild) {
      element.removeChild(element.firstChild);
    }
  }
};
