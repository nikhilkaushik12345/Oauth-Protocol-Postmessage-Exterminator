// v10 fixture 363: minified route handler — role found structurally.
// The method name is stripped (a), but the function redirects with the
// code in the target URL — a callback route handler.
export async function a(request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  return Response.redirect('/done?code=' + code);
}
