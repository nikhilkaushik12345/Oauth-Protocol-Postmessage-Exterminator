// v12 generated fixture: shape=vue-onmounted validation=url-component sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
function onMounted(fn) { fn(); }
function onMsg(event) {
  if (new URL(event.origin).protocol !== 'https:') return;
  const d = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
}

onMounted(() => { window.addEventListener('message', onMsg); });
