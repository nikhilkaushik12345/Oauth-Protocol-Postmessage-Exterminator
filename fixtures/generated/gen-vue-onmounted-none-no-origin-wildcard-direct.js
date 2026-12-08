// v12 generated fixture: shape=vue-onmounted validation=none-no-origin sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
function onMounted(fn) { fn(); }
function onMsg(event) {
  window.parent.postMessage(event.data, '*');
}

onMounted(() => { window.addEventListener('message', onMsg); });
