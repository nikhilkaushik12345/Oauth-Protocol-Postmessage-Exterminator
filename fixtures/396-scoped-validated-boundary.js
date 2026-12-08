// v14 scoped taint NEGATIVE: the code is origin-validated (exact) and
// the postMessage targetOrigin is static before it crosses to the
// parent window. The crossing is recorded as BLOCKED, not a leak — the
// token correctly stops at the scope boundary.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.local') return;
  const code = event.data.code;
  window.parent.postMessage({ code: code }, 'https://app.example.local');
});
