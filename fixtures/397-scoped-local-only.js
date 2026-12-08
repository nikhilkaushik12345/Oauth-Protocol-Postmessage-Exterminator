// v14 scoped taint NEGATIVE: the code never leaves its scope — it is
// only compared locally and no sink ever receives it. The scoped trace
// is CONTAINED: taint present, zero cross-scope hops.
window.addEventListener('message', (event) => {
  const code = event.data.code;
  if (code && code.length > 10) {
    document.getElementById('status').textContent = 'code received';
  }
});
