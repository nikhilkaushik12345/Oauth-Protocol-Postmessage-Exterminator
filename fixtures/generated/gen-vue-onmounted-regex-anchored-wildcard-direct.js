// v12 generated fixture: shape=vue-onmounted validation=regex-anchored sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
function onMounted(fn) { fn(); }
function onMsg(event) {
  if (!/^https:\/\/app\.example\.com$/.test(event.origin)) return;
  window.parent.postMessage(event.data, '*');
}

onMounted(() => { window.addEventListener('message', onMsg); });
