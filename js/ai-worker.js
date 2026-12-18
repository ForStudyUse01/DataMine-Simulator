// Runs the language model away from the page, so the interface stays smooth while it writes.
import { WebWorkerMLCEngineHandler } from './vendor/web-llm.js';

const handler = new WebWorkerMLCEngineHandler();
self.onmessage = message => handler.onmessage(message);
