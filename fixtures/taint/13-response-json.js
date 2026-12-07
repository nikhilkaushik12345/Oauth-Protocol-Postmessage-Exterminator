// Taint fixture 13: token-response JSON source, wildcard send —
// LEAK (wildcard-send). Tests .json() field-read sources.
async function exchange(code) {
  const res = await fetch('/token', { method: 'POST', body: JSON.stringify({ code: code }) });
  const data = await res.json();
  const token = data.access_token;
  window.parent.postMessage({ token: token }, '*');
}
