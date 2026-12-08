// v12 generated fixture: shape=vue-onmounted validation=url-component sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
function onMounted(fn) { fn(); }
function onMsg(event) {
  if (new URL(event.origin).protocol !== 'https:') return;
  window.parent.postMessage(event.data, '*');
}

onMounted(() => { window.addEventListener('message', onMsg); });
