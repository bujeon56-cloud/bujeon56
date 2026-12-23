const retryKey = 'bujeon:route-recovery';

export function isRouteAssetError(error) {
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|Loading chunk .* failed/i.test(error?.message || '');
}

async function updateWorker(worker) {
  if (!worker?.controller) return;
  let timer;
  let resolveChange;
  const changed = new Promise(resolve => { resolveChange = resolve; });
  worker.addEventListener('controllerchange', resolveChange);
  try {
    const update = async () => {
      const registration = await worker.getRegistration();
      if (!registration) return;
      await registration.update();
      if (registration.installing || registration.waiting) await changed;
    };
    await Promise.race([update(), changed, new Promise(resolve => { timer=setTimeout(resolve,8000); })]);
  } finally {
    clearTimeout(timer);
    worker.removeEventListener('controllerchange', resolveChange);
  }
}

// Only recover automatically on startup/login. Other pages may contain unsaved input.
export async function recoverRoute(error, from, browser = window) {
  if (!isRouteAssetError(error)) return false;
  const message = '화면 파일을 불러올 수 없습니다. 인터넷 연결을 확인하고 새로고침해 주세요.';
  const report = () => browser.dispatchEvent(new CustomEvent('bujeon-error',{detail:message}));
  if ((from.matched.length && from.name !== 'Login') || browser.navigator.onLine === false) {
    report();
    return false;
  }
  try {
    const last = Number(browser.sessionStorage.getItem(retryKey));
    if (Date.now() - last < 60000) {
      report();
      return false;
    }
    browser.sessionStorage.setItem(retryKey,String(Date.now()));
  } catch {
    report();
    return false;
  }
  await updateWorker(browser.navigator.serviceWorker).catch(()=>{});
  browser.location.reload();
  return true;
}
