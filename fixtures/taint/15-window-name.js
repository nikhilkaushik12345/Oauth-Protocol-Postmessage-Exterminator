// Taint fixture 15: window.name carrier — LEAK (window-name-leak).
// Detectify gadget 2a / Reddit #1567186: the RP writes the current URL
// (query + fragment) into window.name, where any same-origin window can
// read it after navigation.
const url = window.location.href;
window.name = JSON.stringify({ url: url });
