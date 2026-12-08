// v10 fixture 362: minified server action — role found by directive.
// Anonymous, but the function-level 'use server' directive plus a
// formData.get('code') is a server action whatever it is called.
export default async function (formData) {
  'use server';
  const code = formData.get('code');
  return { code };
}
