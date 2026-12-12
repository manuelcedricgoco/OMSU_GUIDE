import { configure } from '@testing-library/react';

// The usual wait of one second is too short for a busy computer, such as a CI machine: with every
// test file running at once, the first test of a file can wait seconds for the pages it opens to load.
configure({ asyncUtilTimeout: 10000 });

// Tests of code that runs outside a page, such as the service worker, run without a browser.
if (typeof window !== 'undefined') {
  // jsdom does not scroll, and says so each time a page asks.
  window.scrollTo = () => {};

  // jsdom draws no dialogs. This is enough of one to see when it is open.
  HTMLDialogElement.prototype.showModal ??= function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function close() {
    this.open = false;
  };
}
