// Next.js route handler: GET reads the code off the request URL and
// redirects with it in the query string.
export async function GET(request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  return Response.redirect('/done?code=' + code + '&state=' + state);
}
