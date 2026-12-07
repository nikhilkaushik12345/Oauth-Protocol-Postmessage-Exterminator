// Svelte-style: listener forwards event.data into a store.
// The store is a data carrier, not a sink — the listener is still EXACT.
const messageStore = { set(v) { this.value = v; } };
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const out = event.data;
  messageStore.set(out);
});
