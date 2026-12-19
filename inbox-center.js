(() => {
  const cloud = window.MoldCloud;
  const PAGE_SIZE = 50;
  const escape = value => String(value ?? '').replace(/[&<>'"]/g, char => ({
    '&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'
  }[char]));
  const formatDate = new Intl.DateTimeFormat('fr-FR', {dateStyle:'short', timeStyle:'short'});
  const date = value => value ? formatDate.format(new Date(value)) : '';
  const me = () => cloud?.getUserId();
  const narrowChat = matchMedia('(max-width: 720px), (max-width: 960px) and (max-height: 520px) and (pointer: coarse)');
  const isActive = () => view === 'messages' && Boolean(userId && userId === me()) && Boolean(content.querySelector('.chat-layout'));
  let userId, selected, members = [], summaries = [], stream, summaryTimer, refreshThread = false, live = false, batchRead = null;
  let generation = 0, selection = 0, hasOlder = false, historyLoading = false, olderLoading = false, sending = false;
  let summaryRequest = 0, readWatermark = 0, initialLoad = false;
  const messages = new Map(), drafts = new Map(), attachmentDrafts = new Map(), photoUrls = new Map();
  window.ToolManagerUpdate?.addGuard(() => sending || attachmentDrafts.size > 0 || [...drafts.values()].some(draft => draft.trim()));
  const attachmentHelp = 'Pièce jointe · 10 Mo maximum';
  const hiddenContactNames = new Set(['anne coustal', 'bruno', 'julien denize', 'patrick fauconnier']);
  const isHiddenContact = name => hiddenContactNames.has(String(name ?? '').normalize('NFD')
    .replace(/\p{Diacritic}/gu, '').trim().replace(/\s+/g, ' ').toLowerCase());

  function closeMailbox() {
    generation++;
    stream?.();
    stream = null;
    live = false;
    clearTimeout(summaryTimer);
    summaryTimer = null;
    refreshThread = false;
    initialLoad = false;
  }

  function reset() {
    closeMailbox();
    userId = me();
    selected = null;
    members = [];
    summaries = [];
    messages.clear();
    drafts.clear();
    attachmentDrafts.clear();
    photoUrls.clear();
    batchRead = null;
    sending = false;
    readWatermark = 0;
    initialLoad = false;
    if (view === 'messages' && content.querySelector('.chat-layout')) content.replaceChildren();
  }

  function setText(selector, text) {
    const node = content.querySelector(selector);
    if (node) node.textContent = text;
  }

  function contacts() {
    const hiddenIds = new Set(members.filter(member => isHiddenContact(member.display_name)).map(member => member.user_id));
    const byId = new Map(members.filter(member => member.user_id !== userId && !hiddenIds.has(member.user_id))
      .map(member => [member.user_id, {id:member.user_id, name:member.display_name || 'Collègue', active:true}]));
    for (const summary of summaries) {
      if (summary.peer_id === userId || hiddenIds.has(summary.peer_id) ||
        (!byId.has(summary.peer_id) && isHiddenContact(summary.peer_name))) continue;
      const peer = byId.get(summary.peer_id) || {id:summary.peer_id, name:summary.peer_name || 'Collègue', active:false};
      byId.set(peer.id, {...peer, last:summary.last_message_at, unread:Number(summary.unread_count) || 0});
    }
    return [...byId.values()].sort((a,b) => (b.last || '').localeCompare(a.last || '') || a.name.localeCompare(b.name, 'fr'));
  }

  function renderContacts() {
    const list = content.querySelector('[data-chat-contacts]');
    if (!list) return;
    const focusId = document.activeElement?.dataset.chatPeer;
    const peers = contacts();
    list.innerHTML = peers.map(peer => `<button type="button" class="chat-peer" data-chat-peer="${escape(peer.id)}" aria-pressed="${peer.id === selected}">
      <span class="message-avatar" aria-hidden="true">${escape(peer.name.slice(0,2).toUpperCase())}</span>
      <span class="chat-peer-name">${escape(peer.name)}</span>${peer.unread ? `<span class="mail-unread-count">${peer.unread}<span class="chat-sr"> non lu(s)</span></span>` : ''}
    </button>`).join('') || '<p class="sub">Aucun collègue disponible.</p>';
    if (focusId) [...list.querySelectorAll('[data-chat-peer]')].find(button => button.dataset.chatPeer === focusId)?.focus();
    const peer = peers.find(item => item.id === selected);
    const form = content.querySelector('#chatForm');
    if (peer && form) {
      setText('[data-chat-name]', peer.name);
      form.hidden = !peer.active;
    }
  }

  function connectionStatus() {
    setText('[data-chat-connection]', live ? 'En direct' : 'Actualisation automatique');
  }

  function renderThread() {
    const peer = contacts().find(item => item.id === selected);
    const thread = content.querySelector('[data-chat-thread]');
    if (!thread) return;
    thread.closest('.chat-layout').dataset.chatPane = peer ? 'thread' : 'contacts';
    if (!peer) {
      thread.innerHTML = '<p class="empty">Choisissez un collègue pour ouvrir une conversation.</p>';
      return;
    }
    thread.innerHTML = `<div class="chat-thread-head"><button type="button" class="chat-mobile-back secondary" data-chat-back aria-label="Retour aux contacts">← Retour</button><h3 data-chat-name>${escape(peer.name)}</h3><span>Conversation privée</span></div>
      <button type="button" class="link-btn chat-older" data-chat-older hidden>Charger les messages précédents</button>
      <div class="chat-history" data-chat-history role="log" aria-label="Messages de la conversation" aria-live="polite" tabindex="0"></div>
      <p class="message-error" data-chat-error role="alert"></p>
      <form id="chatForm"${peer.active ? '' : ' hidden'}>
        <div class="chat-photo-draft" data-chat-photo-draft hidden><span data-chat-photo-name></span><button type="button" class="link-btn" data-chat-clear-photo>Retirer la pièce jointe</button></div>
        <input type="file" data-chat-photo-input hidden>
        <button type="button" class="secondary chat-photo-pick" data-chat-pick-photo aria-label="Joindre un fichier" title="${attachmentHelp}">📎</button>
        <label class="chat-sr" for="chatBody">Votre message</label><textarea id="chatBody" name="body" maxlength="2000" rows="2" placeholder="Écrivez un message…" title="Entrée pour envoyer · Maj + Entrée pour revenir à la ligne">${escape(drafts.get(peer.id) || '')}</textarea>
        <button type="submit" class="primary"${sending ? ' disabled' : ''}>${sending ? 'Envoi…' : 'Envoyer'}</button>
        <small class="chat-file-help">${attachmentHelp}</small>
      </form>`;
    renderAttachmentDraft();
    renderHistory('bottom');
  }

  function renderAttachmentDraft() {
    const state = content.querySelector('[data-chat-photo-draft]');
    if (!state) return;
    const file = attachmentDrafts.get(selected);
    state.hidden = !file;
    setText('[data-chat-photo-name]', file ? `${file.name} · ${file.size >= 1048576 ? (file.size / 1048576).toFixed(1) + ' Mo' : Math.ceil(file.size / 1024) + ' Ko'}` : '');
  }

  function photoUrl(path) {
    const cached = photoUrls.get(path);
    if (cached && cached.until > Date.now()) return cached.promise;
    const promise = cloud.chatPhotoUrl(path).then(url => {
      if (!url) throw new Error('Photo indisponible.');
      return url;
    }).catch(error => {
      if (photoUrls.get(path)?.promise === promise) photoUrls.delete(path);
      throw error;
    });
    photoUrls.set(path, {promise, until:Date.now()+240000});
    return promise;
  }

  function loadThumbnail(button) {
    const message = messages.get(button.dataset.chatOpenPhoto);
    if (!message?.photo_path) return;
    const state = button.querySelector('span'), img = button.querySelector('img');
    const unavailable = () => {
      if (!button.isConnected) return;
      img.hidden = true;
      state.hidden = false;
      state.textContent = 'Photo indisponible · Réessayer';
    };
    img.onload = () => {
      img.hidden = false;
      state.hidden = true;
    };
    img.onerror = unavailable;
    photoUrl(message.photo_path).then(url => {
      if (button.isConnected && isActive()) img.src = url;
    }).catch(unavailable);
  }

  async function openPhoto(button) {
    const message = messages.get(button.dataset.chatOpenPhoto), version = generation, peer = selected;
    if (!message?.photo_path || content.querySelector('[data-chat-photo-preview]')) return;
    try {
      const url = await photoUrl(message.photo_path);
      if (!isActive() || generation !== version || selected !== peer || content.querySelector('[data-chat-photo-preview]')) return;
      const dialog = document.createElement('dialog');
      dialog.className = 'chat-photo-preview';
      dialog.dataset.chatPhotoPreview = '';
      dialog.setAttribute('aria-label','Photo de la conversation');
      dialog.innerHTML = '<form method="dialog"><button type="submit" class="secondary">Fermer</button></form><img alt="Photo de la conversation">';
      dialog.querySelector('img').src = url;
      dialog.addEventListener('close', () => { dialog.remove(); if (button.isConnected) button.focus(); }, {once:true});
      content.append(dialog);
      dialog.showModal();
    } catch { if (isActive() && generation === version && selected === peer) toast('Photo indisponible. Réessayez.'); }
  }

  async function downloadAttachment(button) {
    const message = messages.get(button.dataset.chatDownload);
    if (!message?.attachment_path || button.disabled) return;
    const version = generation, peer = selected;
    button.disabled = true;
    try {
      const url = await cloud.chatFileUrl(message.attachment_path, message.attachment_name || 'Document');
      if (!url) throw new Error('Pièce jointe indisponible.');
      if (!isActive() || generation !== version || selected !== peer) return;
      const link = document.createElement('a');
      link.href = url;
      link.rel = 'noreferrer';
      link.download = message.attachment_name || 'Document';
      document.body.append(link);
      link.click();
      link.remove();
    } catch { if (isActive() && generation === version && selected === peer) toast('Pièce jointe indisponible. Réessayez.'); }
    finally { button.disabled = false; }
  }

  function renderHistory(position = 'keep') {
    const log = content.querySelector('[data-chat-history]');
    if (!log) return;
    const {scrollHeight, scrollTop, clientHeight} = log;
    const bottom = scrollHeight - scrollTop - clientHeight < 60;
    const rows = [...messages.values()].sort((a,b) => Number(a.id) - Number(b.id));
    log.innerHTML = rows.map(message => `<article class="chat-bubble${message.sender_id === userId ? ' sent' : ''}">
      ${message.photo_path ? `<button class="chat-photo-thumb" type="button" data-chat-open-photo="${escape(message.id)}" aria-label="Agrandir la photo"><img alt="" hidden><span>Chargement de la photo…</span></button>` : ''}
      ${message.attachment_path ? `<button class="secondary chat-file-download" type="button" data-chat-download="${escape(message.id)}" aria-label="Télécharger ${escape(message.attachment_name || 'le document')}">↓ ${escape(message.attachment_name || 'Télécharger le document')}</button>` : ''}
      ${message.body ? `<p>${escape(message.body)}</p>` : ''}<time datetime="${escape(message.created_at)}">${escape(date(message.created_at))}</time>
      ${message.sender_id === userId && message.read_at ? '<span class="chat-read"> · Lu</span>' : ''}
      ${message.reference_label ? `<span class="chat-reference">${escape(message.reference_label)}</span>` : ''}
    </article>`).join('') || `<p class="empty">${historyLoading ? 'Chargement…' : 'Aucun message dans cette conversation.'}</p>`;
    if (position === 'prepend') log.scrollTop = scrollTop + log.scrollHeight - scrollHeight;
    else if (bottom || position === 'bottom') log.scrollTop = log.scrollHeight;
    else log.scrollTop = scrollTop;
    const older = content.querySelector('[data-chat-older]');
    older.hidden = !hasOlder;
    older.disabled = olderLoading;
    log.querySelectorAll('[data-chat-open-photo]').forEach(loadThumbnail);
  }

  function merge(rows) {
    let changed = false;
    for (const row of rows) {
      const peer = row.sender_id === userId ? row.recipient_id : row.recipient_id === userId ? row.sender_id : null;
      if (!peer || peer !== selected) continue;
      const key = String(row.id), previous = messages.get(key);
      if (previous?.read_at && !row.read_at) row.read_at = previous.read_at;
      if (!previous || previous.read_at !== row.read_at) {
        messages.set(key, row);
        changed = true;
      }
    }
    return changed;
  }

  async function loadSummary(withDirectory = false) {
    const version = generation, requestId = ++summaryRequest;
    try {
      const [next, directory] = await Promise.all([cloud.listChatConversations(), withDirectory ? cloud.listActiveMembers() : null]);
      if (!isActive() || version !== generation || requestId !== summaryRequest) return;
      if (directory) members = directory;
      summaries = next || [];
      setText('[data-chat-sync-error]', '');
      renderContacts();
    } catch (error) {
      if (isActive() && version === generation && requestId === summaryRequest) setText('[data-chat-sync-error]', error.message || 'Impossible de charger les conversations.');
    }
  }

  function scheduleSummary(includeThread = false) {
    refreshThread ||= includeThread;
    if (!summaryTimer) summaryTimer = setTimeout(() => {
      summaryTimer = null;
      const needsHistory = refreshThread;
      refreshThread = false;
      if (!isActive()) return;
      if (initialLoad) scheduleSummary(needsHistory);
      else {
        void loadSummary(!members.length);
        if (needsHistory) void loadHistory();
      }
    }, 200);
  }

  async function markRead() {
    if (!isActive() || document.hidden || !selected || historyLoading || batchRead) return;
    const through = Math.max(0, ...[...messages.values()].filter(row => row.recipient_id === userId && !row.read_at).map(row => Number(row.id)));
    if (through <= readWatermark) return;
    const request = {version:generation, peer:selected, selection};
    batchRead = request;
    try {
      await cloud.markChatRead(request.peer, through);
      if (request.version === generation && request.selection === selection) readWatermark = through;
      if (isActive() && request.version === generation) scheduleSummary();
    } catch { /* Retry on the next catch-up. */ }
    finally {
      if (batchRead === request) {
        batchRead = null;
        if (isActive() && (request.selection !== selection || readWatermark === through)) void markRead();
      }
    }
  }

  async function loadHistory(mode = 'latest') {
    const version = generation, peer = selected, requestSelection = selection;
    const current = () => isActive() && version === generation && requestSelection === selection;
    if (!peer || (mode !== 'initial' && historyLoading) || (mode === 'older' && (!hasOlder || olderLoading))) return;
    const before = mode === 'older' ? Math.min(...[...messages.keys()].map(Number)) : undefined;
    if (mode === 'older') { olderLoading = true; content.querySelector('[data-chat-older]').disabled = true; }
    try {
      const rows = await cloud.listChatHistory(peer, {before});
      if (!current()) return;
      if (mode !== 'latest' || !messages.size) hasOlder = rows.length === PAGE_SIZE;
      const changed = merge(rows);
      if (mode === 'initial') historyLoading = false;
      if (changed || mode !== 'latest') renderHistory(mode === 'initial' ? 'bottom' : mode === 'older' ? 'prepend' : 'keep');
      void markRead();
    } catch (error) {
      if (current()) {
        if (mode === 'initial') { historyLoading = false; renderHistory(); }
        setText('[data-chat-sync-error]', error.message || 'Impossible de charger les messages.');
      }
    } finally {
      if (mode === 'older' && current()) {
        olderLoading = false;
        content.querySelector('[data-chat-older]').disabled = false;
      }
    }
  }

  function connect() {
    if (stream || !isActive()) return;
    const version = generation;
    try {
      stream = cloud.subscribeChat?.(() => {
        if (!isActive() || version !== generation) return;
        scheduleSummary(true);
      }, status => {
        if (!isActive() || version !== generation) return;
        live = status === 'SUBSCRIBED';
        connectionStatus();
        if (live) { scheduleSummary(); void loadHistory(); }
      });
    } catch { connectionStatus(); }
  }

  function catchUp() {
    if (view === 'messages' && me() !== userId) { showMailbox(); return; }
    if (!isActive() || document.hidden) return;
    connect();
    if (!initialLoad) void loadSummary(true);
    void loadHistory();
  }

  function showMailbox() {
    if (view !== 'messages') return;
    if (userId !== me()) reset();
    $('#pageTitle').textContent = 'Conversations';
    $('#pageDesc').textContent = 'Échangez en privé avec vos collègues';
    document.querySelectorAll('.nav-item').forEach(button => button.classList.toggle('active', button.dataset.view === 'messages'));
    applyRoleUi();
    $('#mainAddBtn').hidden = true;
    if (!userId) {
      content.innerHTML = '<section class="card"><p class="empty">Connectez-vous pour accéder aux conversations.</p></section>';
      return;
    }
    if (content.querySelector('.chat-layout')) return;
    if (narrowChat.matches && selected) selectPeer(null);
    content.innerHTML = `<div class="chat-layout card"><aside class="chat-sidebar" aria-label="Collègues">
      <div class="chat-sidebar-head"><h3>Collègues</h3><span data-chat-connection></span></div>
      <p class="message-error" data-chat-sync-error role="status"></p><div class="chat-contacts" data-chat-contacts></div></aside>
      <section class="chat-thread" data-chat-thread aria-label="Conversation"></section></div>`;
    renderContacts();
    renderThread();
    connectionStatus();
    const version = generation;
    initialLoad = true;
    void loadSummary(true).finally(() => { if (version === generation) initialLoad = false; });
    if (selected) {
      historyLoading = !messages.size;
      if (historyLoading) void loadHistory('initial');
      else void loadHistory();
    }
    connect();
  }

  window.showMailbox = showMailbox;
  window.openMailbox = showMailbox;
  window.closeMailbox = closeMailbox;

  function selectPeer(peer) {
    selected = peer;
    selection++;
    messages.clear();
    historyLoading = Boolean(peer);
    hasOlder = olderLoading = false;
    readWatermark = 0;
  }

  function backToContacts() {
    const previous = selected;
    if (!previous) return;
    selectPeer(null);
    renderContacts();
    renderThread();
    [...content.querySelectorAll('[data-chat-peer]')].find(button => button.dataset.chatPeer === previous)?.focus();
  }

  content.addEventListener('click', event => {
    if (!isActive()) return;
    if (event.target.closest('[data-chat-back]')) { backToContacts(); return; }
    const photo = event.target.closest('[data-chat-open-photo]');
    if (photo) { void openPhoto(photo); return; }
    const attachment = event.target.closest('[data-chat-download]');
    if (attachment) { void downloadAttachment(attachment); return; }
    if (event.target.closest('[data-chat-pick-photo]')) { content.querySelector('[data-chat-photo-input]')?.click(); return; }
    if (selected && event.target.closest('[data-chat-clear-photo]')) {
      attachmentDrafts.delete(selected);
      setText('[data-chat-error]', '');
      renderAttachmentDraft();
      content.querySelector('[data-chat-pick-photo]')?.focus();
      return;
    }
    const peer = event.target.closest('[data-chat-peer]')?.dataset.chatPeer;
    if (peer && peer !== selected) {
      selectPeer(peer);
      renderContacts();
      renderThread();
      if (narrowChat.matches) content.querySelector('[data-chat-back]')?.focus({preventScroll:true});
      void loadHistory('initial');
    } else if (event.target.closest('[data-chat-older]')) void loadHistory('older');
  });

  content.addEventListener('input', event => {
    if (isActive() && selected && event.target.id === 'chatBody') drafts.set(selected, event.target.value);
  });

  content.addEventListener('keydown', event => {
    if (event.target.id !== 'chatBody' || event.key !== 'Enter' || event.defaultPrevented ||
      event.shiftKey || event.ctrlKey || event.altKey || event.metaKey ||
      event.isComposing || event.keyCode === 229 || !isActive()) return;
    event.preventDefault();
    if (!event.repeat && !sending) event.target.form.requestSubmit();
  });

  content.addEventListener('change', event => {
    if (!isActive() || !selected || !event.target.matches('[data-chat-photo-input]')) return;
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    if (!cloud.chatFileType(file)) {
      setText('[data-chat-error]', file.size ? 'Fichier trop volumineux · 10 Mo maximum.' : 'Le fichier est vide.');
      return;
    }
    setText('[data-chat-error]', '');
    attachmentDrafts.set(selected,file);
    renderAttachmentDraft();
  });

  content.addEventListener('submit', async event => {
    const form = event.target;
    if (form.id !== 'chatForm') return;
    event.preventDefault();
    const peer = contacts().find(item => item.id === selected);
    const input = form.elements.body, original = input.value, body = original.trim();
    const file = attachmentDrafts.get(peer?.id);
    if (!isActive() || !peer?.active || (!body && !file) || sending) return;
    const sender = userId;
    const button = form.querySelector('[type=submit]');
    sending = button.disabled = true;
    button.textContent = 'Envoi…';
    setText('[data-chat-error]', '');
    let photoPath, attachment;
    try {
      const type = cloud.chatFileType(file);
      if (type === 'photo') photoPath = await cloud.uploadChatPhoto(peer.id,file);
      if (type === 'document') attachment = await cloud.uploadChatFile(peer.id,file);
      if (sender !== userId || sender !== me()) return;
      const row = await cloud.sendMessage({recipientId:peer.id, recipientName:peer.name, body, photoPath, attachment});
      if (sender !== userId || sender !== me()) return;
      if (drafts.get(peer.id) === original) drafts.delete(peer.id);
      if (attachmentDrafts.get(peer.id) === file) attachmentDrafts.delete(peer.id);
      if (isActive()) {
        if (selected === peer.id) {
          const currentInput = content.querySelector('#chatBody');
          if (currentInput?.value === original) currentInput.value = '';
          renderAttachmentDraft();
          if (row && merge([row])) renderHistory('bottom');
          currentInput?.focus();
        }
        scheduleSummary();
      }
    } catch (error) {
      if (photoPath && sender === me()) void cloud.discardChatPhoto(photoPath).catch(() => {});
      if (attachment && sender === me()) void cloud.discardChatFile(attachment.path).catch(() => {});
      if (isActive() && sender === userId && selected === peer.id) setText('[data-chat-error]', error.message || 'Envoi impossible.');
      else if (sender === userId && sender === me()) toast('Message non envoyé.');
    } finally {
      if (sender === userId && sender === me()) {
        sending = false;
        const activeButton = content.querySelector('#chatForm [type=submit]');
        if (activeButton) { activeButton.disabled = false; activeButton.textContent = 'Envoyer'; }
      }
    }
  });

  window.addEventListener('toolmanager-role-ready', () => { if (view === 'messages') { showMailbox(); catchUp(); } });
  window.addEventListener('toolmanager-logged-out', () => { reset(); if (view === 'messages') showMailbox(); });
  document.addEventListener('visibilitychange', catchUp);
  window.addEventListener('online', catchUp);
  setInterval(catchUp, 20000);
})();
