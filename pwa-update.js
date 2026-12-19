(() => {
  const version = document.querySelector('meta[name="toolmanager-version"]')?.content;
  const validVersion = value => typeof value === 'string' && /^[0-9]{4}\.[0-9]{2}\.[0-9]{2}\.[0-9]+$/.test(value);
  if (!validVersion(version) || !/^https?:$/.test(location.protocol)) return;
  const guards = new Set();
  const dirty = new Set();
  const UPDATE_KEY = 'tm-version';
  const base = new URL('./', document.baseURI);
  let latest = null, dismissed = null, checking = null, applying = false, settings;
  let feedback = '';
  const shellPrefix = 'toolmanager-pwa-shell-';
  const isMobile = () => window.ToolManagerBusinessStorage?.volatile ||
    matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  const visible = el => el.getClientRects().length > 0;
  const blockingInput = 'input:not([type="search"]):not([type="hidden"]):not([type="button"]):not([type="submit"]), textarea, select, [contenteditable="true"]';
  function changed(field) {
    if (field.type === 'file') return Boolean(field.files?.length);
    if (field.type === 'radio' || field.type === 'checkbox') return field.checked !== field.defaultChecked;
    if (field.tagName === 'SELECT') return true;
    if (field.isContentEditable) return true;
    return field.value !== field.defaultValue;
  }
  function busy() {
    if (window.MoldCloud?.hasPendingWork?.()) return true;
    for (const guard of guards) {
      try { if (guard()) return true; } catch { return true; }
    }
    if ([...document.querySelectorAll('dialog[open]:not(#tm-update-settings), .modal-backdrop.open, .auth-backdrop.open, .weekly-cell-form')].some(visible)) return true;
    // Include a prefilled chat draft even when re-rendered after the last input event.
    if (document.querySelector('#chatBody')?.value.trim() || document.querySelector('[data-chat-photo-draft]:not([hidden])')) return true;
    for (const field of dirty) {
      if (!field.isConnected || !changed(field)) dirty.delete(field);
      else return true;
    }
    return document.activeElement?.matches(blockingInput) &&
      Boolean(document.activeElement.closest('form, [contenteditable="true"]'));
  }
  function onEdit(event) {
    const field = event.target;
    if (!field.matches?.(blockingInput) || !field.closest('form, [contenteditable="true"]')) return;
    if (changed(field)) dirty.add(field);
    else dirty.delete(field);
    render();
  }
  for (const event of ['input', 'change']) document.addEventListener(event, onEdit, true);

  function element(tag, value) {
    const el = document.createElement(tag);
    if (value) el.textContent = value;
    return el;
  }
  function button(label, click) {
    const el = element('button', label);
    el.type = 'button';
    el.addEventListener('click', click);
    return el;
  }
  const banner = element('aside');
  banner.className = 'tm-update-banner';
  banner.hidden = true;
  banner.setAttribute('aria-label', 'Mise à jour de ToolManager');
  const announcement = element('p');
  announcement.setAttribute('role', 'status');
  const applyButton = button('Mettre à jour', apply);
  const laterButton = button('Plus tard', () => { dismissed = latest; render(); });
  banner.append(announcement, applyButton, laterButton);
  document.body.append(banner);

  function render() {
    const blocked = latest ? busy() : false;
    const show = Boolean(latest && latest !== dismissed && !blocked && !settings?.open && !document.hidden && isMobile());
    banner.hidden = !show;
    const message = feedback || (latest ? blocked
      ? 'Mise à jour disponible. Terminez ou annulez la saisie et attendez la synchronisation.'
      : `Version ${latest} disponible.`
      : 'Vous utilisez la dernière version vérifiée.');
    if (announcement.textContent !== message) announcement.textContent = message;
    applyButton.disabled = applying;
    if (settings) {
      const status = settings.querySelector('[data-tm-update-status]');
      if (status.textContent !== message) status.textContent = message;
      const update = settings.querySelector('[data-tm-update-apply]');
      update.hidden = !latest;
      update.disabled = applying || blocked;
    }
  }

  async function getFresh(url, read) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(url, {cache:'no-store', credentials:'same-origin', signal:controller.signal});
      if (!response.ok) throw new Error('deployment unavailable');
      return await read(response);
    } finally { clearTimeout(timeout); }
  }

  async function check() {
    if (checking) return checking;
    checking = (async () => {
      try {
        const url = new URL('pwa-version.json', base);
        url.searchParams.set('_', String(Date.now()));
        const remote = (await getFresh(url, response => response.json())).version;
        if (!validVersion(remote)) throw new Error('invalid version');
        latest = remote === version ? null : remote;
        feedback = '';
      } catch {
        feedback = 'Vérification indisponible. Réessayez lorsque la connexion est rétablie.';
      }
    })().finally(() => { checking = null; render(); });
    return checking;
  }

  async function cleanupShellCaches() {
    if (!('caches' in window)) return;
    try {
      const keys = await caches.keys();
      await Promise.all(keys.filter(key => key.startsWith(shellPrefix)).map(key => caches.delete(key)));
    } catch { /* No-store navigation still bypasses the HTTP cache. */ }
  }
  async function apply() {
    if (!latest || applying || busy()) { render(); return; }
    applying = true;
    const expected = latest;
    const destination = new URL(location.href);
    destination.searchParams.set(UPDATE_KEY, expected);
    // Verify that the deployment already serves matching HTML before leaving the current tab.
    try {
      const markup = await getFresh(destination, response => response.text());
      const deployed = new DOMParser().parseFromString(markup, 'text/html');
      if (deployed.querySelector('meta[name="toolmanager-version"]')?.content !== expected) throw new Error('HTML mismatch');
      if (busy() || latest !== expected) return;
      await cleanupShellCaches();
      if (busy() || latest !== expected) return;
      location.replace(destination.href);
    } catch {
      feedback = 'La nouvelle version n’est pas encore accessible. Réessayez dans un instant.';
    } finally { applying = false; render(); }
  }

  function openSettings() {
    if (!settings) {
      settings = element('dialog');
      settings.id = 'tm-update-settings';
      settings.setAttribute('aria-labelledby', 'tm-update-heading');
      const title = element('h2', 'Paramètres');
      title.id = 'tm-update-heading';
      const current = element('p', `Version actuelle : ${version}`);
      current.setAttribute('data-tm-current-version', version);
      const status = element('p');
      status.dataset.tmUpdateStatus = '';
      status.setAttribute('role', 'status');
      const update = button('Mettre à jour', apply);
      update.dataset.tmUpdateApply = '';
      settings.append(title, current, status, button('Vérifier les mises à jour', check), update, button('Fermer', () => settings.close()));
      settings.addEventListener('close', render);
      document.body.append(settings);
    }
    if (!settings.open) settings.showModal();
    render();
    check();
  }
  window.ToolManagerUpdate = {openSettings, addGuard: guard => guards.add(guard)};

  let lastCheck = 0;
  function onOpen() {
    if (!isMobile() || document.hidden) return;
    const now = Date.now();
    if (lastCheck && now - lastCheck < 1500) return;
    lastCheck = now;
    check();
  }
  window.addEventListener('pageshow', onOpen);
  window.addEventListener('focus', onOpen);
  window.addEventListener('online', onOpen);
  document.addEventListener('visibilitychange', () => { render(); onOpen(); });
  setInterval(() => { if (!document.hidden && (latest || settings?.open)) render(); }, 750);
  setInterval(onOpen, 5 * 60 * 1000);
  if (isMobile()) cleanupShellCaches();
  onOpen();
})();
