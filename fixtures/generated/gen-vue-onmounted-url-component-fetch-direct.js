// v12 generated fixture: shape=vue-onmounted validation=url-component sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
function onMounted(fn) { fn(); }
function onMsg(event) {
  if (new URL(event.origin).protocol !== 'https:') return;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
}

onMounted(() => { window.addEventListener('message', onMsg); });
