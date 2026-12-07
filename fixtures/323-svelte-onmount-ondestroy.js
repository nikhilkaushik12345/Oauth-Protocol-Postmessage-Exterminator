// Svelte: onMount registers, onDestroy removes — not live after destroy.
function onMount(fn) { fn(); }
function onDestroy(fn) {}
function onMsg(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}
onMount(() => { window.addEventListener('message', onMsg); });
onDestroy(() => { window.removeEventListener('message', onMsg); });
