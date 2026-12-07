// Vue: onMounted registers, onUnmounted removes — not live after unmount.
function onMounted(fn) { fn(); }
function onUnmounted(fn) {}
function onMsg(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}
onMounted(() => { window.addEventListener('message', onMsg); });
onUnmounted(() => { window.removeEventListener('message', onMsg); });
