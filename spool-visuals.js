"use strict";
(function (root) {
  function spoolSvg(percent) {
    const known = [0, 25, 50, 75, 100].includes(percent);
    // Even the lowest estimate retains a few visible windings of filament.
    const radius = known ? 13 + percent * 0.12 : 0;
    const parts = [
      '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" aria-hidden="true" focusable="false">',
      '<circle cx="32" cy="33" r="30" fill="#111"/>',
      '<circle cx="32" cy="31" r="29" fill="#282827" stroke="#a6a6a0" stroke-width="2"/>',
      '<circle cx="32" cy="31" r="26" fill="#171717" stroke="#555550" stroke-width="1"/>'
    ];
    if (known) {
      parts.push('<circle cx="32" cy="31" r="' + radius + '" fill="currentColor"/>');
      for (const groove of [11, 14, 17, 20, 23]) {
        if (groove < radius) parts.push('<circle cx="32" cy="31" r="' + groove + '" fill="none" stroke="#171717" stroke-opacity=".28" stroke-width=".8"/>');
      }
      parts.push('<path d="M32 5v17M54.5 44l-14.7-8.5M9.5 44l14.7-8.5" fill="none" stroke="#a6a6a0" stroke-width="2" stroke-linecap="round"/>');
    } else if (!known) {
      parts.push('<circle cx="32" cy="32" r="20" fill="none" stroke="#969692" stroke-width="2" stroke-dasharray="3 4"/>');
    }
    parts.push('<circle cx="32" cy="31" r="8" fill="#383837" stroke="#b5b5ae" stroke-width="1.5"/>');
    if (known) parts.push('<circle cx="32" cy="31" r="3.5" fill="#111" stroke="#777770" stroke-width="1"/>');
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
