"use strict";
(function (root) {
  function spoolSvg(percent) {
    const known = [0, 25, 50, 75, 100].includes(percent);
    const radius = known ? 9 + percent * 0.15 : 0;
    const parts = [
      '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" aria-hidden="true" focusable="false">',
      '<circle cx="32" cy="32" r="28" fill="#202020" stroke="#969692" stroke-width="2.5"/>',
      '<path d="M32 32V5M32 32l23.4 13.5M32 32 8.6 45.5" fill="none" stroke="#777770" stroke-width="2.5"/>'
    ];
    if (known && percent > 0) {
      parts.push('<circle cx="32" cy="32" r="' + radius + '" fill="currentColor"/>');
      for (const groove of [12, 16, 20]) {
        if (groove < radius) parts.push('<circle cx="32" cy="32" r="' + groove + '" fill="none" stroke="#202020" stroke-opacity=".35" stroke-width="1.2"/>');
      }
    } else if (!known) {
      parts.push('<circle cx="32" cy="32" r="20" fill="none" stroke="#969692" stroke-width="2" stroke-dasharray="3 4"/>');
    }
    parts.push('<circle cx="32" cy="32" r="9" fill="#202020" stroke="#b5b5ae" stroke-width="2"/>');
    if (known) parts.push('<circle cx="32" cy="32" r="3" fill="#b5b5ae"/>');
    else parts.push('<text x="32" y="36" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" font-weight="700" fill="#e3e3dc">?</text>');
    return parts.join("") + "</svg>";
  }

  function emptySlotSvg() {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><circle cx="32" cy="32" r="26" fill="none" stroke="#777" stroke-width="2" stroke-dasharray="4 5"/><path d="M24 32h16M32 24v16" stroke="#777" stroke-width="2" stroke-linecap="round"/></svg>';
  }

  const api = { spoolSvg, emptySlotSvg };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SpoolVisuals = api;
})(globalThis);
