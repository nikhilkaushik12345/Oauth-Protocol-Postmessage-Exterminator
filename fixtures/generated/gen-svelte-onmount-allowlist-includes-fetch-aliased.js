// v12 generated fixture: shape=svelte-onmount validation=allowlist-includes sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
function onMount(fn) { fn(); }
const ALLOWED = ['https://app.example.com', 'https://partner.example.com'];
function handleAuth(event) {
  if (!ALLOWED.includes(event.origin)) return;
  const d = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
}

onMount(() => {
  window.addEventListener('message', handleAuth);
  return () => window.removeEventListener('message', handleAuth);
});
