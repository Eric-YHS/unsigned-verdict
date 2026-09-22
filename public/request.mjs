/** Browser transport failures have no status: the caller must retain the same
 * idempotency envelope. Never present browser/provider exception messages. */
export function transportFailure(cause) {
  const timedOut = ['AbortError', 'TimeoutError'].includes(cause?.name);
  const error = new Error(timedOut
    ? '连接超时，暂未收到完整回应。行动可能已记录；请重试同一行动，避免重复提交。'
    : '暂时无法连接游戏服务。请检查网络后重试同一行动；草稿已保留。');
  error.code = timedOut ? 'TRANSPORT_TIMEOUT' : 'NETWORK_UNAVAILABLE';
  return error;
}
export async function requestJson(url, options = {}, fetchImpl = globalThis.fetch) {
  let response;
  try { response = await fetchImpl(url, options); }
  catch (cause) { throw transportFailure(cause); }
  let data;
  try { data = await response.json(); }
  catch (cause) {
    if (['AbortError', 'TimeoutError'].includes(cause?.name)) throw transportFailure(cause);
    const error = new Error('服务器没有返回完整响应。请重试同一行动；草稿已保留。');
    error.code = 'INCOMPLETE_RESPONSE';
    throw error;
  }
  if (!response.ok) {
    const error = new Error(typeof data?.error === 'string' ? data.error : '请求暂未完成。');
    error.status = response.status;
    error.code = data?.code;
    throw error;
  }
  return data;
}
