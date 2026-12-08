// v12 generated fixture: shape=svelte-onmount validation=none-no-origin sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
function onMount(fn) { fn(); }
function handleAuth(event) {
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
}

onMount(() => {
  window.addEventListener('message', handleAuth);
  return () => window.removeEventListener('message', handleAuth);
});
