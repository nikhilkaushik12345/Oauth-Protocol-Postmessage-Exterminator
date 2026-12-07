// Vue onMounted: handler defined as a const, registered on mount.
function onMounted(fn) { fn(); }
function onMsg(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}

onMounted(() => { window.addEventListener('message', onMsg); });
