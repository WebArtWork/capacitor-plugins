import { Capacitor, registerPlugin } from '@capacitor/core';

import type { LlmBridge } from './bridge';
import type { LlmApi } from './definitions';
import { LlmImplementation } from './llm';

const bridge = registerPlugin<LlmBridge>('WawjsLlm', {
  web: () => import('./web').then(m => new m.LlmWeb()),
});

export const Llm: LlmApi = new LlmImplementation(bridge, () =>
  Capacitor.getPlatform(),
);

export { LlmError } from './errors';
export * from './definitions';
