// Letters and digits that look alike (l and 1, o and 0) are left out, so it can be read over the phone.
const LETTERS = 'abcdefghjkmnpqrstuvwxyz';
const DIGITS = '23456789';

/** Random characters; bytes that would favor some characters are thrown away. */
function pick(alphabet, count) {
  const limit = 256 - (256 % alphabet.length);
  let picked = '';
  while (picked.length < count) {
    for (const byte of crypto.getRandomValues(new Uint8Array(count * 2))) {
      if (byte < limit && picked.length < count) picked += alphabet[byte % alphabet.length];
    }
  }
  return picked;
}

/** A temporary password such as "kmtw-rhqe-4729", replaced at the first sign-in. */
export function temporaryPassword() {
  return `${pick(LETTERS, 4)}-${pick(LETTERS, 4)}-${pick(DIGITS, 4)}`;
}
