// Taint fixture 19: storage-read source — LEAK (wildcard-send).
// Detectify gadget 3: the analytics storage iframe saved `last-url` on
// the error page; here it is read back and forwarded with '*'.
const lastUrl = localStorage.getItem('last-url');
window.parent.postMessage({ url: lastUrl }, '*');
