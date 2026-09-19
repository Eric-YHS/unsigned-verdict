import { loadConfig } from './config.mjs';
import { createApplication } from './http.mjs';
import { ModelNarrator, PreviewNarrator } from './narrator.mjs';
import { Store } from './store.mjs';
const config = loadConfig();
const store = new Store(config.databasePath);
const narrator = config.apiKey ? new ModelNarrator(config) : new PreviewNarrator();
const server = createApplication({ store, narrator, config });
server.listen(config.port, config.host, () => {
  console.log(`未签的判决 · http://${config.host}:${config.port} · ${narrator.mode === 'ai' ? 'AI 已配置（实际可用性以每轮响应为准）' : '无 AI 预览模式'}`);
});
let closing = false;
function close() {
  if (closing) return; closing = true;
  server.close(() => { store.close(); process.exit(0); });
  setTimeout(() => process.exit(1), 150000).unref();
}
process.on('SIGINT', close); process.on('SIGTERM', close);
