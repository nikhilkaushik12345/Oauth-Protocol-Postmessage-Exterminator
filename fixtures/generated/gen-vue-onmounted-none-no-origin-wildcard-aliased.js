// v12 generated fixture: shape=vue-onmounted validation=none-no-origin sink=wildcard data=aliased
// Ground truth is the construction parameter, not a hand label.
function onMounted(fn) { fn(); }
function onMsg(event) {
  const d = event.data;
  window.parent.postMessage(d, '*');
}

onMounted(() => { window.addEventListener('message', onMsg); });
