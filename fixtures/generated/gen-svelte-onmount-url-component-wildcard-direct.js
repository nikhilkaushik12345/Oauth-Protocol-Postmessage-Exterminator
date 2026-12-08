// v12 generated fixture: shape=svelte-onmount validation=url-component sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
function onMount(fn) { fn(); }
function handleAuth(event) {
  if (new URL(event.origin).protocol !== 'https:') return;
  window.parent.postMessage(event.data, '*');
}

onMount(() => {
  window.addEventListener('message', handleAuth);
  return () => window.removeEventListener('message', handleAuth);
});
