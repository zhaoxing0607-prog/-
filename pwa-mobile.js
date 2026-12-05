(() => {
  const narrow = matchMedia('(max-width: 720px), (max-width: 960px) and (max-height: 520px) and (pointer: coarse)');
  const desktopNav = document.querySelector('#nav');
  const root = document.querySelector('#content');
  const auth = document.querySelector('#authBackdrop');
  const targets = [
    ['dashboard', '⌂', 'Accueil', 'Tableau de bord et tâches personnelles'],
    ['messages', '◫', 'Chat', 'Conversations'],
    ['reports', '▤', 'Actions', 'Suivi hebdomadaire et planning des actions'],
    ['parts', '⚙', 'Pièces', 'Catalogue de pièces'],
    ['moulds', '⬡', 'Moules', 'Parc de moules']
  ];
  const quickViews = new Set(targets.map(([view]) => view));
  const desktopButton = view => [...desktopNav.querySelectorAll('button[data-view]')].find(button => button.dataset.view === view);
  const make = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const button = (label, className, action) => {
    const node = make('button', label, className);
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
  };
  const nav = make('nav', '', 'tm-mobile-nav');
  nav.setAttribute('aria-label', 'Navigation mobile');
  const menu = make('section', '', 'tm-mobile-menu');
  menu.id = 'tm-mobile-menu';
  menu.setAttribute('aria-label', 'Autres raccourcis');
  menu.hidden = true;
  const closeMenu = () => { menu.hidden = true; more.setAttribute('aria-expanded', 'false'); };
  const shortcuts = new Map(targets.map(([view, symbol, label, title]) => {
    const item = button('', '', () => { closeMenu(); desktopButton(view)?.click(); });
    item.setAttribute('aria-label', title);
    const icon = make('span', symbol, 'tm-mobile-icon');
    icon.setAttribute('aria-hidden', 'true');
    item.append(icon, make('span', label));
    nav.append(item);
    return [view, item];
  }));
  const more = button('', '', () => {
    if (!menu.hidden) { closeMenu(); return; }
    rebuildMenu();
    menu.hidden = false;
    more.setAttribute('aria-expanded', 'true');
  });
  const moreIcon = make('span', '⋯', 'tm-mobile-icon');
  moreIcon.setAttribute('aria-hidden', 'true');
  more.append(moreIcon, make('span', 'Plus'));
  more.setAttribute('aria-controls', menu.id);
  more.setAttribute('aria-expanded', 'false');
  nav.append(more);
  document.body.append(menu, nav);
  document.documentElement.classList.add('tm-mobile-ready');
  document.addEventListener('click', event => {
    if (!menu.hidden && !menu.contains(event.target) && !nav.contains(event.target)) closeMenu();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !menu.hidden) { closeMenu(); more.focus(); }
  });

  let installPrompt = null;
  const standalone = () => navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  window.addEventListener('beforeinstallprompt', event => {
    if (!narrow.matches && !window.ToolManagerBusinessStorage?.volatile) return;
    event.preventDefault();
    installPrompt = event;
  });
  window.addEventListener('appinstalled', () => { installPrompt = null; closeMenu(); });
  const installHelp = () => {
    const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
    return apple
      ? 'Dans Safari : Partager → Sur l’écran d’accueil → Ajouter. Activez « Ouvrir comme app web » si l’option est proposée.'
      : 'Dans Chrome : menu ⋮ → Installer l’application ou Ajouter à l’écran d’accueil.';
  };
  function rebuildMenu() {
    menu.replaceChildren(make('h2', 'Plus'));
    const identity = [document.querySelector('#profileName').textContent, document.querySelector('#profileRole').textContent].filter(Boolean).join(' · ');
    if (identity) menu.append(make('small', identity));
    const search = document.querySelector('#globalSearch');
    menu.append(button('Rechercher', '', () => {
      closeMenu();
      document.documentElement.classList.add('tm-mobile-search-open');
      search.focus();
    }));
    for (const original of desktopNav.querySelectorAll('button[data-view]')) {
      if (original.hidden || original.style.display === 'none' || original.getAttribute('aria-hidden') === 'true' || quickViews.has(original.dataset.view)) continue;
      const label = original.getAttribute('aria-label') || [...original.childNodes]
        .filter(node => node.nodeType === Node.TEXT_NODE || node.tagName !== 'I')
        .map(node => node.textContent).join('').trim();
      const item = button(label, '', () => { closeMenu(); original.click(); });
      if (original.classList.contains('active')) item.setAttribute('aria-current', 'page');
      menu.append(item);
    }
    const notices = document.querySelector('.header-actions .icon-btn');
    if (notices) menu.append(button('Notifications', '', () => { closeMenu(); notices.click(); }));
    if (window.ToolManagerUpdate) menu.append(button('Paramètres', '', () => { closeMenu(); window.ToolManagerUpdate.openSettings(); }));
    if (!standalone()) menu.append(button('Installer ToolManager', '', async event => {
      if (installPrompt) {
        const prompt = installPrompt;
        installPrompt = null;
        try { await prompt.prompt(); closeMenu(); return; } catch { /* Show manual instructions. */ }
      }
      const help = make('p', location.protocol === 'file:' ? 'Ouvrez le site ToolManager en HTTPS pour l’installer.' : installHelp(), 'tm-mobile-install-help');
      help.setAttribute('role', 'status');
      menu.querySelector('.tm-mobile-install-help')?.remove();
      event.target.after(help);
    }));
    menu.append(button('Se déconnecter', '', () => { closeMenu(); document.querySelector('#logoutBtn').click(); }));
  }
  document.querySelector('#globalSearch').addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      document.documentElement.classList.remove('tm-mobile-search-open');
      if (narrow.matches) more.focus();
    }
  });

  // The originals remain responsible for routing and permission checks.
  function syncNav() {
    const active = desktopNav.querySelector('.active[data-view]')?.dataset.view || '';
    document.documentElement.dataset.tmView = active;
    for (const [view, item] of shortcuts) {
      const original = desktopButton(view);
      item.hidden = !original || original.hidden || original.style.display === 'none';
      if (view === active) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    }
    more.toggleAttribute('data-current', !!active && !quickViews.has(active));
    const locked = auth.classList.contains('open');
    nav.toggleAttribute('inert', locked);
    if (locked) closeMenu();
    schedule();
  }

  const cameraFields = '#repairPhotosInput, #projectLogPhotoInput, .achat-attachment-input, [data-weekly-photo-input]';
  window.ToolManagerUpdate?.addGuard(() => Boolean(document.querySelector('.tm-camera-button:disabled')));
  const processed = new WeakSet();
  const maxBytes = 3 * 1024 * 1024;
  async function cameraFile(file) {
    if (file.size && file.size <= maxBytes && ['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return file;
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      let scale = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      for (let attempt = 0; attempt < 4; attempt++, scale *= .7) {
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .82));
        if (blob?.size && blob.size <= maxBytes) return new File([blob], 'photo-' + Date.now() + '.jpg', {type:'image/jpeg'});
      }
      throw new Error('Image trop volumineuse.');
    } finally { URL.revokeObjectURL(url); }
  }
  function enableCamera(original) {
    if (processed.has(original) || original.disabled) return;
    processed.add(original);
    const camera = make('input');
    camera.type = 'file';
    camera.accept = 'image/*';
    camera.setAttribute('capture', 'environment');
    camera.hidden = true;
    const photo = button('Prendre une photo', 'tm-camera-button', () => {
      if (original.disabled || original.previousElementSibling?.matches('[data-weekly-add-photos]:disabled')) return;
      feedback.textContent = '';
      camera.click();
    });
    const feedback = make('span', '', 'tm-camera-feedback');
    feedback.setAttribute('role', 'status');
    const group = make('div', '', 'tm-camera-control');
    group.append(camera, photo, feedback);
    original.after(group);
    camera.addEventListener('change', async () => {
      const selected = camera.files?.[0];
      camera.value = '';
      if (!selected) return;
      photo.disabled = true;
      try {
        const file = await cameraFile(selected);
        if (!original.isConnected || original.disabled || original.previousElementSibling?.matches('[data-weekly-add-photos]:disabled')) return;
        const files = new DataTransfer();
        files.items.add(file);
        original.files = files.files;
        original.dispatchEvent(new Event('change', {bubbles:true}));
      } catch {
        feedback.textContent = 'Photo non importée. Utilisez le sélecteur de fichiers avec une image JPG, PNG ou WebP.';
      } finally { photo.disabled = false; }
    });
  }

  function decorateTables() {
    if (!['reports', 'projects', 'repairs', 'purchases'].includes(document.documentElement.dataset.tmView)) return;
    for (const table of root.querySelectorAll('.table-wrap > table:not(.weekly-meeting-table, .weekly-subject-table)')) {
      const headings = [...table.querySelectorAll(':scope > thead > tr:first-child > th')];
      const rows = [...table.querySelectorAll(':scope > tbody > tr')];
      if (!headings.length || !rows.length || rows.some(row => row.cells.length !== headings.length ||
        [...row.cells].some(cell => cell.colSpan !== 1 || cell.rowSpan !== 1))) continue;
      table.classList.add('tm-mobile-card-table');
      table.setAttribute('role', 'table');
      for (const section of [table.tHead, ...table.tBodies]) section?.setAttribute('role', 'rowgroup');
      for (const row of table.rows) {
        row.setAttribute('role', 'row');
        [...row.cells].forEach((cell, index) => {
          cell.setAttribute('role', cell.tagName === 'TH' ? 'columnheader' : 'cell');
          if (cell.tagName !== 'TH') cell.dataset.tmColumn = headings[index]?.textContent.trim() || '';
        });
      }
    }
  }
  let scheduled = false;
  function schedule() {
    if (scheduled || !narrow.matches) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      if (!narrow.matches) return;
      decorateTables();
      document.querySelectorAll(cameraFields).forEach(enableCamera);
    });
  }
  new MutationObserver(syncNav).observe(desktopNav, {subtree:true, childList:true, attributes:true, attributeFilter:['class', 'hidden', 'style']});
  new MutationObserver(syncNav).observe(auth, {attributes:true, attributeFilter:['class']});
  new MutationObserver(schedule).observe(document.body, {subtree:true, childList:true});
  narrow.addEventListener('change', () => { closeMenu(); syncNav(); });
  syncNav();

  if ('serviceWorker' in navigator && isSecureContext && /^https?:$/.test(location.protocol) && window.ToolManagerBusinessStorage?.volatile) {
    try {
      const backend = new URL(window.MOLDFLOW_CONFIG.supabaseUrl).origin;
      const worker = new URL('pwa-network.js', location.href);
      worker.searchParams.set('backend', backend);
      navigator.serviceWorker.register(worker, {updateViaCache:'none'}).catch(() => { /* HTTP headers still require revalidation. */ });
    } catch { /* The local demo has no cloud origin. */ }
  }
})();
