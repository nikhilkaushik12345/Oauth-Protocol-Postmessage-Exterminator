// v12 generated fixture: shape=vue-onmounted validation=allowlist-includes sink=wildcard data=aliased
// Ground truth is the construction parameter, not a hand label.
function onMounted(fn) { fn(); }
const ALLOWED = ['https://app.example.com', 'https://partner.example.com'];
function onMsg(event) {
  if (!ALLOWED.includes(event.origin)) return;
  const d = event.data;
  window.parent.postMessage(d, '*');
}

onMounted(() => { window.addEventListener('message', onMsg); });
