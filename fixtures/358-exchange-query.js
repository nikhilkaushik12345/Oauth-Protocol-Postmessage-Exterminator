// v10 fixture 358: token exchange — code in the POST URL query.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
fetch('/token?code=' + code, { method: 'POST' });
