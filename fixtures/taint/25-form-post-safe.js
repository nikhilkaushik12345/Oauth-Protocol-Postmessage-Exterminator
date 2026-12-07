// Taint fixture 25: SAFE — form_post delivery.
// response_mode=form_post: the IdP POSTs the code in a form body; the
// page reads it from a hidden field, so the credential never enters the
// URL and no URL source exists. The exchange is same-origin.
const code = document.getElementById('code-field').value;
fetch('/token', { method: 'POST', body: JSON.stringify({ code: code }) });
