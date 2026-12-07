// Nested origin + type guards, then a 5-hop dataflow to fetch.
function s4(p) { return fetch('/api/apply', { method: 'POST', body: JSON.stringify(p) }); }
function s3(p) { return s4(p); }
function s2(p) { return s3(p); }
function s1(p) { return s2(p); }
window.addEventListener('message', (event) => {
  if (event.origin === 'https://app.example.com') {
    if (event.data && event.data.type === 'auth') {
      s1(event.data);
    }
  }
});
