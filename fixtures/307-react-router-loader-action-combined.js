// One route file with both a loader (GET callback: code/state from the
// URL) and an action (POST callback: code/state from formData).
export async function loader({ request }) {
  const params = new URL(request.url).searchParams;
  const code = params.get('code');
  const state = params.get('state');
  return { code, state };
}
export async function action({ request }) {
  const formData = await request.formData();
  const code = formData.get('code');
  const state = formData.get('state');
  return { code, state };
}
