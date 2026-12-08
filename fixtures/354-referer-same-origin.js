// v10 fixture 354: Referer, same-origin target (not a leak).
// The subresource URL is relative, so the Referer never leaves the
// origin.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
fetch('/ping');
void code;
