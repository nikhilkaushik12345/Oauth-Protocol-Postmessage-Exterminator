// v12 generated fixture: shape=svelte-onmount validation=allowlist-includes sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
function onMount(fn) { fn(); }
const ALLOWED = ['https://app.example.com', 'https://partner.example.com'];
function handleAuth(event) {
  if (!ALLOWED.includes(event.origin)) return;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(event.data) });
}

onMount(() => {
  window.addEventListener('message', handleAuth);
  return () => window.removeEventListener('message', handleAuth);
});
