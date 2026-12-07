// TRAP: a server action forwards the code to a token endpoint without
// ever reading state — the code reaches a network sink unvalidated.
// (The fetch host is synthetic; no live call is made.)
export async function exchangeCode(formData) {
  'use server';
  const code = formData.get('code');
  await fetch('https://api.example.com/token', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
  return { ok: true };
}
