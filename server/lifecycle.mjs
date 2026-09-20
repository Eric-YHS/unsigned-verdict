import { writeSync } from 'node:fs';

/** Signals drain healthy in-flight work; fatal exceptions do synchronous cleanup
 * and exit nonzero. Never continue serving after an uncaught exception.
 * The process supervisor (e.g. compose restart policy) owns restarting.
 */
export function installLifecycle({ server, store, shutdownTimeoutMs = 65000 }) {
  let closing = false, fatal = false, timer;
  function cleanup() { try { store.close(); } catch { /* Exit even if storage cleanup fails. */ } }
  function crash(kind) {
    if (fatal) process.exit(1);
    fatal = true; closing = true; server.draining = true;
    clearTimeout(timer);
    try { writeSync(2, `[fatal] ${kind}; shutting down for supervisor restart\n`); } catch { /* No raw error/transcript. */ }
    try { server.close(); server.closeAllConnections(); } catch { /* Best-effort synchronous cleanup. */ }
    cleanup(); process.exit(1);
  }
  function close() {
    if (closing) return;
    closing = true; server.draining = true;
    timer = setTimeout(() => {
      server.closeAllConnections(); cleanup(); process.exit(1);
    }, shutdownTimeoutMs);
    timer.unref();
    server.close(() => { clearTimeout(timer); cleanup(); process.exit(fatal ? 1 : 0); });
  }
  const exception = () => crash('uncaughtException');
  const rejection = () => crash('unhandledRejection');
  process.on('SIGINT', close); process.on('SIGTERM', close);
  process.on('uncaughtException', exception); process.on('unhandledRejection', rejection);
  return () => {
    clearTimeout(timer);
    process.off('SIGINT', close); process.off('SIGTERM', close);
    process.off('uncaughtException', exception); process.off('unhandledRejection', rejection);
  };
}
