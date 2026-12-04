// Extracted from hey8v0/ST-iPhonie @ e38c1b4d79f8b1a33cccd978aa31bc18c3823f17. See NOTICE.
// iPhone Safari (WebKit) drops IndexedDB connections, most often after the page sat in the background: the old
// connection then refuses every transaction ("Connection to Indexed Database server lost"). A fresh connection
// usually works again, so the stores reconnect once before giving up with this message.
export const LOST_MESSAGE = '浏览器断开了本地存储（iPhone 上页面在后台放久了常见），请刷新页面后再试';

/** Whether a failed transaction looks like a dropped connection rather than a full disk or a bad value. */
export function connectionLost(error) {
  if (!error) return false;
  if (['InvalidStateError', 'UnknownError', 'TransactionInactiveError'].includes(error.name)) return true;
  return /connection|closing|closed|server lost/i.test(String(error.message || ''));
}

/** What the browser really said, for whoever reads the report: a restart that does not help means it was not a lost connection after all. */
const rawError = error => error ? `${error.name || 'Error'}${error.message ? '：' + String(error.message).slice(0, 80) : ''}` : '';
export const lostError = cause => Object.assign(new Error(`${LOST_MESSAGE}。重启还这样的话，到「设置 → 自检」看是哪里出的问题${cause ? `（${rawError(cause)}）` : ''}`), {code: 'STORAGE_LOST', cause});
/** A moment before reconnecting: WebKit's storage process may be starting again. */
export const breath = () => new Promise(resolve => setTimeout(resolve, 150));

