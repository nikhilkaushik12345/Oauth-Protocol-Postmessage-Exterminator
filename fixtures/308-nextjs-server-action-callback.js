// Next.js server action: 'use server' function handling the callback —
// the code/state arrive in the submitted formData.
export async function handleCallback(formData) {
  'use server';
  const code = formData.get('code');
  const state = formData.get('state');
  return { code, state };
}
