// v12 generated fixture: shape=svelte-onmount validation=none-no-origin sink=wildcard data=aliased
// Ground truth is the construction parameter, not a hand label.
function onMount(fn) { fn(); }
function handleAuth(event) {
  const d = event.data;
  window.parent.postMessage(d, '*');
}

onMount(() => {
  window.addEventListener('message', handleAuth);
  return () => window.removeEventListener('message', handleAuth);
});
