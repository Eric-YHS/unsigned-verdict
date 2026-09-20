import { loadConfig } from './config.mjs';
import { createApplication } from './http.mjs';
import { ModelNarrator, PreviewNarrator } from './narrator.mjs';
import { Store } from './store.mjs';
import { installLifecycle } from './lifecycle.mjs';
const config = loadConfig();
const store = new Store(config.databasePath);
const narrator = config.apiKey ? new ModelNarrator(config) : new PreviewNarrator();
const server = createApplication({ store, narrator, config });
installLifecycle({ server, store, shutdownTimeoutMs: 30000 + config.actionTimeoutMs + 5000 });
server.listen(config.port, config.host, () => {
  console.log(`未签的判决 · http://${config.host}:${config.port} · ${narrator.mode === 'ai' ? 'AI 已配置（实际可用性以每轮响应为准）' : '无 AI 预览模式'}`);
});
