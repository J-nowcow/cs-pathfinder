// Home sections moved to the study desk. Only the original fragment identifiers opt in.
(() => {
  const shelves = new Set(['#purpose-pm', '#purpose-cs', '#purpose-certification']);
  function openBookmark() {
    if (location.pathname !== '/') return;
    const { hash, search } = location;
    const page = shelves.has(hash) ? '/learn/resources'
      : hash === '#home-cases-heading' ? '/learn/cases' : null;
    if (page) location.replace(page + search + hash);
  }
  openBookmark();
  window.addEventListener('hashchange', openBookmark);
})();
