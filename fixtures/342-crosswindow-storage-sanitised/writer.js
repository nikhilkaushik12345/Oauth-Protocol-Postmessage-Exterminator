// v10 fixture 342: storage round-trip TRAP (sanitised write).
// The code is redacted before storage, so no tainted write exists and
// no cross-file path starts here — even though the reader reads the
// same key back.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
function redact(value) { return '[redacted]'; }
localStorage.setItem('oauth-code', redact(code));
