// Taint fixture 03: NO origin check, code used in same-origin exchange —
// LEAK at receipt (unguarded-listener-receipt). The fetch itself is
// same-origin and is not a leak; the receipt is.
window.addEventListener('message', (event) => {
  const code = event.data.code;
  fetch('/token', { method: 'POST', body: JSON.stringify({ code: code }) });
});
