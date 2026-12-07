// Fixture: cross-file multi-hop dataflow event.data -> step1 -> step2 -> fetch.
import { step1 } from './helpers.js';
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  step1(event.data);
});
