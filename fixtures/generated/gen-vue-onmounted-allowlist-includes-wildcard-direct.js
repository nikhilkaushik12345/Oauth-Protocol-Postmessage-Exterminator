// v12 generated fixture: shape=vue-onmounted validation=allowlist-includes sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
function onMounted(fn) { fn(); }
const ALLOWED = ['https://app.example.com', 'https://partner.example.com'];
function onMsg(event) {
  if (!ALLOWED.includes(event.origin)) return;
  window.parent.postMessage(event.data, '*');
}

onMounted(() => { window.addEventListener('message', onMsg); });
