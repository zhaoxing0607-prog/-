(() => {
  const button = document.getElementById('headerBackBtn');
  if (!button || typeof render !== 'function') return;

  const detailTargets = {
    projectDetail: { view: 'projects', label: 'Retour aux projets de développement', clear: () => { selectedProjectId = null; } },
    partDetail: { view: 'parts', label: 'Retour au catalogue de pièces', clear: () => { selectedPartId = null; } },
    mouldDetail: { view: 'moulds', label: 'Retour au parc de moules', clear: () => { selectedMouldId = null; } },
    repairDetail: { view: 'repairs', label: 'Retour aux pannes et réparations', clear: () => { selectedRepairId = null; } },
    purchaseDetail: { view: 'purchases', label: 'Retour aux achats', clear: () => { selectedPurchaseId = null; } },
    machineDetail: { view: 'moulds', label: 'Retour aux machines', clear: () => { mouldPage = 'machines'; } }
  };
  const weeklyLinks = [
    ['data-part-link', 'partDetail'], ['data-mould-link', 'mouldDetail'],
    ['data-machine-detail', 'machineDetail'], ['data-repair-link', 'repairDetail'],
    ['data-purchase-link', 'purchaseDetail']
  ];
  const inlineBack = '[data-back-parts],[data-back-moulds],[data-back-machines],[data-back-repairs],[data-back-purchases]';
  let weeklyReturn = null;
  const hasWeeklyReturn = () => weeklyReturn?.destination === view;

  function updateHeaderBackButton() {
    const target = detailTargets[view];
    button.hidden = !target;
    document.body.classList.toggle('has-header-back', Boolean(target));
    if (!target) return;
    const label = hasWeeklyReturn() ? 'Retour au suivi hebdomadaire' : target.label;
    button.title = label;
    button.setAttribute('aria-label', label);
  }

  function goBack() {
    const target = detailTargets[view];
    if (!target) return;
    const source = hasWeeklyReturn() ? weeklyReturn : null;
    weeklyReturn = null;
    target.clear();
    view = source ? 'reports' : target.view;
    render();
    if (source) requestAnimationFrame(() => {
      if (view !== 'reports') return;
      const link = [...document.querySelectorAll(`#content [${source.attribute}]`)]
        .find(node => node.getAttribute(source.attribute) === source.id);
      link?.focus({preventScroll:true});
      window.scrollTo({top:source.top, left:source.left, behavior:'instant'});
    });
  }
  button.addEventListener('click', goBack);

  document.addEventListener('click', event => {
    // A real user click can perform a microtask checkpoint between capture
    // and bubble listeners. Keep the candidate until navigation is rendered.
    if (weeklyReturn?.pending) weeklyReturn = null;
    if (event.target.closest('.nav-item[data-view]')) { weeklyReturn = null; return; }
    if (hasWeeklyReturn() && event.target.closest(inlineBack)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      goBack();
      return;
    }
    for (const [attribute, destination] of weeklyLinks) {
      const link = event.target.closest(`#content button[${attribute}]`);
      if (!link) continue;
      if (view === 'reports') {
        weeklyReturn = {
          destination, attribute, id:link.getAttribute(attribute),
          top:window.scrollY, left:window.scrollX, pending:true
        };
      } else {
        weeklyReturn = null;
      }
      return;
    }
  }, true);
  window.addEventListener('toolmanager-logged-out', () => {
    weeklyReturn = null;
    updateHeaderBackButton();
  });

  const originalRender = render;
  render = function renderWithHeaderBack() {
    const result = originalRender.apply(this, arguments);
    if (hasWeeklyReturn() && weeklyReturn.pending) {
      weeklyReturn.pending = false;
      window.scrollTo({top:0, left:0, behavior:'instant'});
    } else if (weeklyReturn && !hasWeeklyReturn() && view !== 'reports') weeklyReturn = null;
    updateHeaderBackButton();
    return result;
  };

  updateHeaderBackButton();
})();
