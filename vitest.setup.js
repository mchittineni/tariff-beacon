// Tests must never reach a supplier. A test that needs a response replaces this function.
globalThis.fetch = (input) =>
  Promise.reject(new Error(`Tests cannot use the network: ${String(input?.url ?? input)}`));
