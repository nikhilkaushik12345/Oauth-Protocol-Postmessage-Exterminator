// v12 generated fixture: shape=vue-onmounted validation=allowlist-includes sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
function onMounted(fn) { fn(); }
const ALLOWED = ['https://app.example.com', 'https://partner.example.com'];
function onMsg(event) {
  if (!ALLOWED.includes(event.origin)) return;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
}

onMounted(() => { window.addEventListener('message', onMsg); });
