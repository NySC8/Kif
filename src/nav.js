// src/nav.js
export const nav = { stack: [{ name: 'home', params: {} }], renderer: null };
export function cur() { return nav.stack[nav.stack.length - 1]; }
export function rerender() { if (nav.renderer) nav.renderer(); }
export function go(name, params) { nav.stack.push({ name, params: params || {} }); rerender(); }
export function tab(name) { nav.stack = [{ name, params: {} }]; rerender(); }
export function back() { if (nav.stack.length > 1) { nav.stack.pop(); rerender(); return true; } return false; }

export const env = { bio: false, bioReason: '', clip: null }; // set at boot: is fingerprint/face available on this device
