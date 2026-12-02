(() => {
  const cloud = window.MoldCloud;
  const PAGE_SIZE = 50;
  const escape = value => String(value ?? '').replace(/[&<>'"]/g, char => ({
    '&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'
  }[char]));
  const formatDate = new Intl.DateTimeFormat('fr-FR', {dateStyle:'short', timeStyle:'short'});
  const date = value => value ? formatDate.format(new Date(value)) : '';
  const me = () => cloud?.getUserId();
  const isActive = () => view === 'messages' && Boolean(userId && userId === me()) && Boolean(content.querySelector('.chat-layout'));
  let userId, selected, members = [], summaries = [], stream, summaryTimer, refreshThread = false, live = false, batchRead = null;
  let generation = 0, selection = 0, hasOlder = false, historyLoading = false, olderLoading = false, sending = false;
  let summaryRequest = 0, readWatermark = 0, initialLoad = false;
  const messages = new Map(), drafts = new Map();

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
    const byId = new Map(members.filter(member => member.user_id !== userId)
      .map(member => [member.user_id, {id:member.user_id, name:member.display_name || 'Collègue', active:true}]));
    for (const summary of summaries) {
      if (summary.peer_id === userId) continue;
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
    if (!peer) {
      thread.innerHTML = '<p class="empty">Choisissez un collègue pour ouvrir une conversation.</p>';
      return;
    }
    thread.innerHTML = `<div class="chat-thread-head"><h3 data-chat-name>${escape(peer.name)}</h3><span>Conversation privée</span></div>
      <button type="button" class="link-btn chat-older" data-chat-older hidden>Charger les messages précédents</button>
      <div class="chat-history" data-chat-history role="log" aria-label="Messages de la conversation" aria-live="polite" tabindex="0"></div>
      <p class="message-error" data-chat-error role="alert"></p>
      <form id="chatForm"${peer.active ? '' : ' hidden'}><label class="chat-sr" for="chatBody">Votre message</label><textarea id="chatBody" name="body" maxlength="2000" rows="2" required placeholder="Écrivez un message…">${escape(drafts.get(peer.id) || '')}</textarea>
      <button type="submit" class="primary"${sending ? ' disabled' : ''}>Envoyer</button></form>`;
    renderHistory('bottom');
  }

  function renderHistory(position = 'keep') {
    const log = content.querySelector('[data-chat-history]');
    if (!log) return;
    const {scrollHeight, scrollTop, clientHeight} = log;
    const bottom = scrollHeight - scrollTop - clientHeight < 60;
    const rows = [...messages.values()].sort((a,b) => Number(a.id) - Number(b.id));
    log.innerHTML = rows.map(message => `<article class="chat-bubble${message.sender_id === userId ? ' sent' : ''}">
      <p>${escape(message.body)}</p><time datetime="${escape(message.created_at)}">${escape(date(message.created_at))}</time>
      ${message.sender_id === userId && message.read_at ? '<span class="chat-read"> · Lu</span>' : ''}
      ${message.reference_label ? `<span class="chat-reference">${escape(message.reference_label)}</span>` : ''}
    </article>`).join('') || `<p class="empty">${historyLoading ? 'Chargement…' : 'Aucun message dans cette conversation.'}</p>`;
    if (position === 'prepend') log.scrollTop = scrollTop + log.scrollHeight - scrollHeight;
    else if (bottom || position === 'bottom') log.scrollTop = log.scrollHeight;
    else log.scrollTop = scrollTop;
    const older = content.querySelector('[data-chat-older]');
    older.hidden = !hasOlder;
    older.disabled = olderLoading;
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

  content.addEventListener('click', event => {
    if (!isActive()) return;
    const peer = event.target.closest('[data-chat-peer]')?.dataset.chatPeer;
    if (peer && peer !== selected) {
      selected = peer;
      selection++;
      messages.clear();
      historyLoading = true;
      hasOlder = olderLoading = false;
      readWatermark = 0;
      renderContacts();
      renderThread();
      void loadHistory('initial');
    } else if (event.target.closest('[data-chat-older]')) void loadHistory('older');
  });

  content.addEventListener('input', event => {
    if (isActive() && selected && event.target.id === 'chatBody') drafts.set(selected, event.target.value);
  });

  content.addEventListener('submit', async event => {
    const form = event.target;
    if (form.id !== 'chatForm') return;
    event.preventDefault();
    const peer = contacts().find(item => item.id === selected);
    const input = form.elements.body, original = input.value, body = original.trim();
    if (!isActive() || !peer?.active || !body || sending) return;
    const sender = userId;
    const button = form.querySelector('button');
    sending = button.disabled = true;
    setText('[data-chat-error]', '');
    try {
      const row = await cloud.sendMessage({recipientId:peer.id, recipientName:peer.name, body});
      if (sender !== userId || sender !== me()) return;
      if (drafts.get(peer.id) === original) drafts.delete(peer.id);
      if (isActive()) {
        if (selected === peer.id) {
          const currentInput = content.querySelector('#chatBody');
          if (currentInput?.value === original) currentInput.value = '';
          if (row && merge([row])) renderHistory('bottom');
          currentInput?.focus();
        }
        scheduleSummary();
      }
    } catch (error) {
      if (isActive() && sender === userId && selected === peer.id) setText('[data-chat-error]', error.message || 'Envoi impossible.');
      else if (sender === userId && sender === me()) toast('Message non envoyé.');
    } finally {
      if (sender === userId && sender === me()) {
        sending = false;
        const activeButton = content.querySelector('#chatForm button');
        if (activeButton) activeButton.disabled = false;
      }
    }
  });

  window.addEventListener('toolmanager-role-ready', () => { if (view === 'messages') { showMailbox(); catchUp(); } });
  window.addEventListener('toolmanager-logged-out', () => { reset(); if (view === 'messages') showMailbox(); });
  document.addEventListener('visibilitychange', catchUp);
  window.addEventListener('online', catchUp);
  setInterval(catchUp, 20000);
})();
