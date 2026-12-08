// v12 generated fixture: shape=svelte-onmount validation=exact-literal sink=wildcard data=aliased
// Ground truth is the construction parameter, not a hand label.
function onMount(fn) { fn(); }
function handleAuth(event) {
  if (event.origin !== 'https://app.example.com') return;
  const d = event.data;
  window.parent.postMessage(d, '*');
}

onMount(() => {
  window.addEventListener('message', handleAuth);
  return () => window.removeEventListener('message', handleAuth);
});
