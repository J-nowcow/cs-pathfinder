(() => {
  const root = document.documentElement;
  if (root.dataset.homeRequestBridge) return;
  root.dataset.homeRequestBridge = 'ready';
  document.addEventListener('click', event => {
    const button = event.target.closest?.('[data-home-request]');
    if (!button || button.dataset.homeRequestReady) return;
    button.dataset.pendingRequest = 'true';
    button.setAttribute('aria-busy', 'true');
  });
})();
