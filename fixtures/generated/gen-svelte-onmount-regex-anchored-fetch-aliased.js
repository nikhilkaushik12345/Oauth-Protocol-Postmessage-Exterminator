// v12 generated fixture: shape=svelte-onmount validation=regex-anchored sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
function onMount(fn) { fn(); }
function handleAuth(event) {
  if (!/^https:\/\/app\.example\.com$/.test(event.origin)) return;
  const d = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
}

onMount(() => {
  window.addEventListener('message', handleAuth);
  return () => window.removeEventListener('message', handleAuth);
});
