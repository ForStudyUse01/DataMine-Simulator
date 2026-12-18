# Vendored code

`web-llm.js` is `lib/index.js` from [`@mlc-ai/web-llm`](https://www.npmjs.com/package/@mlc-ai/web-llm) 0.2.89 (Apache-2.0, see `web-llm.LICENSE`), unchanged except that the source-map comment on its last line was removed.
It runs the language model of the Ask tab in the browser on the graphics card. It is only downloaded when someone turns the assistant on.

To update it: `npm pack @mlc-ai/web-llm@<version>`, unpack, copy `lib/index.js` over `web-llm.js`, remove the last line, and test the assistant.
