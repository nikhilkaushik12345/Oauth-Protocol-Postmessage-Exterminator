// v12 generated fixture: shape=vue-onmounted validation=regex-anchored sink=wildcard data=aliased
// Ground truth is the construction parameter, not a hand label.
function onMounted(fn) { fn(); }
function onMsg(event) {
  if (!/^https:\/\/app\.example\.com$/.test(event.origin)) return;
  const d = event.data;
  window.parent.postMessage(d, '*');
}

onMounted(() => { window.addEventListener('message', onMsg); });
