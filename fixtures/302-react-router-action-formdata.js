// React Router action: the callback arrives as a POST; the action reads
// the code/state out of the submitted formData.
export async function action({ request }) {
  const formData = await request.formData();
  const code = formData.get('code');
  const state = formData.get('state');
  return { code, state };
}
