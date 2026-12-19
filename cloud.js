window.MoldCloud = (() => {
  const $ = selector => document.querySelector(selector);
  const config = window.MOLDFLOW_CONFIG || {};
  const enabled = Boolean(config.supabaseUrl && config.supabaseKey);
  const workspaceKey = config.workspaceKey || 'expedit';
  const sessionKey = 'toolmanagerSession';
  const legacySessionKey = 'moldflowSession';
  const modifiedKey = 'mouldOpsDataFrModifiedAt';
  const businessStorage = window.ToolManagerBusinessStorage || localStorage;
  const volatileBusiness = businessStorage.volatile === true;
  let session = JSON.parse(localStorage.getItem(sessionKey) || localStorage.getItem(legacySessionKey) || 'null');
  let member = null;
  let pushTimer = null;
  let cloudRevision = null, pendingWrite = null, activeWrite = null, syncConflict = false;
  const writerId = Array.from(crypto.getRandomValues(new Uint8Array(12)), n => n.toString(16).padStart(2, '0')).join('');
  let sessionRefresh = null;
  let pendingMutations = 0;

  const auth = $('#authBackdrop');
  const error = $('#authError');
  const status = $('#syncStatus');
  const recoveryButton = document.createElement('button');
  recoveryButton.type = 'button';
  recoveryButton.className = 'sync-status error';
  recoveryButton.style.bottom = '92px';
  recoveryButton.textContent = 'Exporter les modifications locales';
  recoveryButton.hidden = true;
  status.after(recoveryButton);
  const signupButton = $('#signupBtn');
  const localButton = $('#localModeBtn');
  const setStatus = (text, state = '') => {
    status.textContent = text;
    status.className = `sync-status ${state}`;
  };
  const authHeaders = () => ({
    'Content-Type': 'application/json',
    apikey: config.supabaseKey,
    Authorization: `Bearer ${session?.access_token || config.supabaseKey}`
  });

  async function trackMutation(task) {
    pendingMutations++;
    try { return await task(); } finally { pendingMutations--; }
  }

  function rawRequest(path, options = {}) {
    if (/^(GET|HEAD)$/i.test(options.method || 'GET')) return networkRequest(path, options);
    return trackMutation(() => networkRequest(path, options));
  }

  async function networkRequest(path, options) {
    const response = await fetch(config.supabaseUrl + path, {
      ...options,
      ...(volatileBusiness ? { cache: 'no-store' } : {}),
      headers: { ...authHeaders(), ...(options.headers || {}) }
    });
    const text = await response.text();
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = text; }
    if (!response.ok) {
      const requestError = new Error(body?.msg || body?.message || body?.error_description || 'Erreur réseau');
      requestError.status = response.status;
      requestError.code = body?.code;
      throw requestError;
    }
    return body;
  }

  function storeSession(nextSession) {
    session = nextSession;
    localStorage.setItem(sessionKey, JSON.stringify(session));
    localStorage.removeItem(legacySessionKey);
  }

  function refreshSession() {
    if (!sessionRefresh) sessionRefresh = performSessionRefresh().finally(() => { sessionRefresh = null; });
    return sessionRefresh;
  }

  async function performSessionRefresh() {
    if (!session?.refresh_token) return false;
    const previous = session;
    try {
      const refreshed = await rawRequest('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        body: JSON.stringify({ refresh_token: previous.refresh_token })
      });
      if (session !== previous) return false;
      storeSession(refreshed);
      return true;
    } catch {
      if (session !== previous) return false;
      session = null;
      member = null;
      localStorage.removeItem(sessionKey);
      return false;
    }
  }

  async function request(path, options = {}, retry = true) {
    try {
      return await rawRequest(path, options);
    } catch (requestError) {
      if (retry && requestError.status === 401 && await refreshSession()) {
        return request(path, options, false);
      }
      throw requestError;
    }
  }

  async function loadMember() {
    if (!session?.user?.id) return null;
    const rows = await request(`/rest/v1/toolmanager_members?user_id=eq.${encodeURIComponent(session.user.id)}&select=role,display_name,email,active&limit=1`);
    member = rows?.[0] || null;
    if (!member?.active) throw new Error('Compte non autorisé. Contactez XING ZHAO.');
    window.dispatchEvent(new CustomEvent('toolmanager-role-ready', {
      detail: { role: member.role, user: session.user, member }
    }));
    return member;
  }

  async function pullRecord() {
    if (!enabled || !session || !member) return null;
    const rows = await request(`/rest/v1/toolmanager_state?workspace_key=eq.${encodeURIComponent(workspaceKey)}&select=data,updated_at&limit=1`);
    return rows?.[0] || null;
  }

  const draftPrefix = () => `toolmanagerPending:${workspaceKey}:${session?.user?.id || ''}:`;
  const ownDraftKey = () => draftPrefix() + writerId;
  const isAdmin = () => enabled && session?.user?.id && member?.role === 'admin';

  function recoveryDrafts() {
    if (!isAdmin()) return [];
    const prefix = draftPrefix();
    const drafts = [];
    for (let i = 0; i < businessStorage.length; i++) {
      const key = businessStorage.key(i);
      if (!key?.startsWith(prefix)) continue;
      const raw = businessStorage.getItem(key);
      try {
        const draft = JSON.parse(raw);
        if (draft?.payload) drafts.push({key, raw, draft});
      } catch { /* Leave an unreadable copy untouched. */ }
    }
    return drafts;
  }

  function updateRecoveryButton() { recoveryButton.hidden = !recoveryDrafts().length; }
  recoveryButton.onclick = () => {
    const drafts = recoveryDrafts().map(({draft}) => draft);
    if (!drafts.length) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify({workspace:workspaceKey, drafts}, null, 2)], {type:'application/json'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ToolManager-sauvegarde-locale.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  async function pushNow(payload, expectedRevision) {
    if (!isAdmin() || !expectedRevision) return null;
    const revision = new Date(Math.max(Date.now(), Date.parse(expectedRevision) + 1)).toISOString();
    const query = new URLSearchParams({workspace_key:`eq.${workspaceKey}`, updated_at:`eq.${expectedRevision}`, select:'updated_at'});
    const rows = await request('/rest/v1/toolmanager_state?' + query, {
      method: 'PATCH', headers: {Prefer:'return=representation'},
      body: JSON.stringify({data:payload, updated_at:revision, updated_by:session.user.id})
    });
    return rows?.[0]?.updated_at || null;
  }

  async function chooseLatest(localData) {
    cloudRevision = null;
    syncConflict = false;
    try {
      const userId = session?.user?.id;
      const remote = await pullRecord();
      if (session?.user?.id !== userId) return localData;
      if (!remote?.updated_at) {
        setStatus('Espace cloud indisponible · aucune écriture envoyée', 'error');
        updateRecoveryButton();
        return localData;
      }
      cloudRevision = remote.updated_at;
      const localModified = businessStorage.getItem(modifiedKey);
      let drafts = recoveryDrafts();
      if (isAdmin() && !drafts.length && localData && Date.parse(localModified) > Date.parse(cloudRevision)) {
        businessStorage.setItem(ownDraftKey() + ':legacy', JSON.stringify({base:null, payload:localData, savedAt:localModified}));
        drafts = recoveryDrafts();
      }
      if (drafts.length === 1 && drafts[0].draft.base === cloudRevision) {
        const {key, raw, draft} = drafts[0];
        try {
          const saved = await pushNow(draft.payload, cloudRevision);
          if (session?.user?.id !== userId) return localData;
          if (saved) {
            cloudRevision = saved;
            if (businessStorage.getItem(key) === raw) businessStorage.removeItem(key);
            businessStorage.setItem(modifiedKey, saved);
            setStatus('Synchronisé · Administrateur', 'online');
            updateRecoveryButton();
            return draft.payload;
          }
        } catch { /* Keep the editable draft available for recovery, not for blind overwrite. */ }
        // Never allow new writes based on the snapshot read before a failed retry.
        cloudRevision = null;
      }
      const empty = !remote.data || !Object.keys(remote.data).length;
      if (isAdmin() && empty && !drafts.length && localData && cloudRevision) {
        push(localData);
        return localData;
      }
      businessStorage.setItem(modifiedKey, remote.updated_at);
      setStatus(drafts.length ? 'Modifications locales conservées · sauvegarde disponible' : isAdmin() ? 'Synchronisé · Administrateur' : 'Mode lecture seule',
        drafts.length ? 'error' : isAdmin() ? 'online' : 'readonly');
      updateRecoveryButton();
      return remote.data;
    } catch (syncError) {
      cloudRevision = null;
      if (!session) {
        setStatus('Session expirée · reconnectez-vous', 'error');
        showLogin();
      } else setStatus(volatileBusiness ? 'Cloud indisponible · connexion requise' : 'Cloud indisponible · données locales conservées', 'error');
      updateRecoveryButton();
      return localData;
    }
  }

  async function login(email, password) {
    error.textContent = '';
    try {
      const nextSession = await rawRequest('/auth/v1/token?grant_type=password', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });
      storeSession(nextSession);
      await loadMember();
      if (!volatileBusiness) auth.classList.remove('open');
      const localData = JSON.parse(businessStorage.getItem('mouldOpsDataFr') || 'null');
      const latest = await chooseLatest(localData);
      if (volatileBusiness && !latest) throw new Error('Données indisponibles. Vérifiez la connexion puis réessayez.');
      auth.classList.remove('open');
      window.dispatchEvent(new CustomEvent('moldflow-cloud-ready', { detail: latest }));
    } catch (loginError) {
      error.textContent = loginError.message;
      setStatus('Accès non autorisé', 'error');
    }
  }

  async function logout() {
    if (pushTimer) await new Promise(resolve => setTimeout(resolve, 650));
    const accessToken = session?.access_token;
    try {
      if (enabled && accessToken) {
        await rawRequest('/auth/v1/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${accessToken}` }
        });
      }
    } catch {
      // La session locale doit toujours être fermée, même hors connexion.
    }
    clearTimeout(pushTimer);
    pushTimer = null;
    cloudRevision = null;
    pendingWrite = null;
    session = null;
    member = null;
    if (volatileBusiness) businessStorage.clear();
    localStorage.removeItem(sessionKey);
    localStorage.removeItem(legacySessionKey);
    const authForm = $('#authForm');
    if (authForm) authForm.reset();
    error.textContent = '';
    setStatus('Déconnecté · connexion requise', 'error');
    updateRecoveryButton();
    showLogin();
    window.dispatchEvent(new CustomEvent('toolmanager-logged-out'));
    if (volatileBusiness && enabled) location.reload();
  }

  function push(payload) {
    if (!isAdmin()) return;
    const draft = {base:cloudRevision, payload:structuredClone(payload), savedAt:new Date().toISOString()};
    businessStorage.setItem(ownDraftKey(), JSON.stringify(draft));
    pendingWrite = draft;
    updateRecoveryButton();
    if (syncConflict || !cloudRevision) {
      setStatus(volatileBusiness ? 'Non synchronisé · exportez vos modifications avant de fermer' : 'Non synchronisé · sauvegarde locale · rechargez avant de modifier', 'error');
      return;
    }
    setStatus(volatileBusiness ? 'Synchronisation en attente · gardez cette page ouverte' : 'Enregistré sur cet appareil · synchronisation en attente');
    clearTimeout(pushTimer);
    pushTimer = setTimeout(flushPending, 500);
  }

  async function flushPending() {
    pushTimer = null;
    if (!isAdmin() || !pendingWrite || activeWrite || syncConflict || !cloudRevision) return;
    const draft = pendingWrite, key = ownDraftKey(), userId = session.user.id;
    activeWrite = draft;
    setStatus('Synchronisation…');
    try {
      const saved = await pushNow(draft.payload, draft.base);
      if (session?.user?.id !== userId || !pendingWrite) return;
      if (!saved) {
        syncConflict = true;
        setStatus(volatileBusiness ? 'Conflit de synchronisation · exportez avant de fermer' : 'Conflit · la version cloud a changé · sauvegarde locale disponible', 'error');
        return;
      }
      cloudRevision = saved;
      if (pendingWrite === draft) {
        businessStorage.removeItem(key);
        pendingWrite = null;
        businessStorage.setItem(modifiedKey, saved);
        setStatus('Synchronisé · Administrateur', 'online');
      } else {
        const next = {...pendingWrite, base:saved};
        businessStorage.setItem(key, JSON.stringify(next));
        pendingWrite = next;
      }
    } catch {
      if (session?.user?.id === userId) setStatus(volatileBusiness ? 'Non synchronisé · gardez la page ouverte ou exportez' : 'Non synchronisé · sauvegarde locale disponible', 'error');
    } finally {
      activeWrite = null;
      updateRecoveryButton();
    }
    if (pendingWrite && pendingWrite !== draft && !syncConflict && !pushTimer) {
      pushTimer = setTimeout(flushPending, 0);
    }
  }
  window.addEventListener('online', flushPending);
  if (volatileBusiness) window.addEventListener('beforeunload', event => {
    if (!pendingWrite) return;
    event.preventDefault();
    event.returnValue = '';
  });

  function showLogin() { auth.classList.add('open'); }

  async function listPanneTickets() {
    if (!enabled || !session || !member) return [];
    return request(`/rest/v1/toolmanager_panne_tickets?workspace_key=eq.${encodeURIComponent(workspaceKey)}&select=*&order=created_at.desc`);
  }

  async function createPanneTicket({ mouldId, component, description }) {
    if (!enabled || !session || !member) throw new Error('Connexion requise');
    const basePayload = {
      workspace_key: workspaceKey,
      mould_id: mouldId,
      description,
      requester_id: session.user.id,
      requester_name: member.display_name || member.email || session.user.email,
      requester_email: member.email || session.user.email,
      status: 'pending'
    };
    const submit = body => request('/rest/v1/toolmanager_panne_tickets', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(body)
    });
    let rows;
    try {
      rows = await submit({ ...basePayload, component });
    } catch (ticketError) {
      if (!/component.*schema cache/i.test(ticketError.message || '')) throw ticketError;
      rows = await submit({
        ...basePayload,
        description: `[Composant : ${component}]\n${description}`
      });
    }
    return rows?.[0] || null;
  }

  async function updatePanneTicket(id, { mouldId, component, description }) {
    if (!enabled || !session || !member) throw new Error('Connexion requise');
    const path = `/rest/v1/toolmanager_panne_tickets?id=eq.${encodeURIComponent(id)}&requester_id=eq.${encodeURIComponent(session.user.id)}&status=eq.pending`;
    const submit = body => request(path, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(body)
    });
    let rows;
    try {
      rows = await submit({ mould_id: mouldId, component, description });
    } catch (ticketError) {
      if (!/component.*schema cache/i.test(ticketError.message || '')) throw ticketError;
      rows = await submit({ mould_id: mouldId, description: `[Composant : ${component}]\n${description}` });
    }
    if (!rows?.length) throw new Error('Ce ticket a déjà été traité ou ne peut plus être modifié');
    return rows[0];
  }

  async function reviewPanneTicket(id, statusValue, repairId = null) {
    if (!enabled || !session || member?.role !== 'admin') throw new Error('Validation administrateur requise');
    const rows = await request(`/rest/v1/toolmanager_panne_tickets?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        status: statusValue,
        repair_id: repairId,
        reviewed_at: new Date().toISOString(),
        reviewed_by: session.user.id
      })
    });
    return rows?.[0] || null;
  }

  async function deletePanneTicket(id) {
    if (!enabled || !session || member?.role !== 'admin') throw new Error('Suppression administrateur requise');
    await request(`/rest/v1/toolmanager_panne_tickets?id=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' }
    });
    return true;
  }

  async function listAchatTickets() {
    if (!enabled || !session || !member) return [];
    return request(`/rest/v1/toolmanager_achat_tickets?workspace_key=eq.${encodeURIComponent(workspaceKey)}&select=*&order=created_at.desc`);
  }

  async function createAchatTicket(ticket) {
    if (!enabled || !session || !member) throw new Error('Connexion requise');
    const components = Array.isArray(ticket.components) && ticket.components.length ? ticket.components : [];
    if (!components.length) throw new Error('Ajoutez au moins un composant');
    const first = components[0] || {};
    const rows = await request('/rest/v1/toolmanager_achat_tickets', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        workspace_key: workspaceKey,
        component: first.name,
        quantity: Number(first.qty) || 1,
        material: first.material || null,
        heat_treated: Boolean(first.heatTreated),
        components,
        description: ticket.description || null,
        requester_id: session.user.id,
        requester_name: member.display_name || member.email || session.user.email,
        requester_email: member.email || session.user.email,
        status: 'pending'
      })
    });
    return rows?.[0] || null;
  }

  async function updateAchatTicket(id, ticket) {
    if (!enabled || !session || !member) throw new Error('Connexion requise');
    const components = Array.isArray(ticket.components) && ticket.components.length ? ticket.components : [];
    if (!components.length) throw new Error('Ajoutez au moins un composant');
    const first = components[0] || {};
    const rows = await request(`/rest/v1/toolmanager_achat_tickets?id=eq.${encodeURIComponent(id)}&requester_id=eq.${encodeURIComponent(session.user.id)}&status=eq.pending`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        component: first.name,
        quantity: Number(first.qty) || 1,
        material: first.material || null,
        heat_treated: Boolean(first.heatTreated),
        components,
        description: ticket.description || null
      })
    });
    if (!rows?.length) throw new Error('Ce ticket a déjà été traité ou ne peut plus être modifié');
    return rows[0];
  }

  async function reviewAchatTicket(id, statusValue, purchaseId = null) {
    if (!enabled || !session || member?.role !== 'admin') throw new Error('Validation administrateur requise');
    const rows = await request(`/rest/v1/toolmanager_achat_tickets?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        status: statusValue,
        purchase_id: purchaseId,
        reviewed_at: new Date().toISOString(),
        reviewed_by: session.user.id
      })
    });
    return rows?.[0] || null;
  }

  async function deleteAchatTicket(id) {
    if (!enabled || !session || member?.role !== 'admin') throw new Error('Suppression administrateur requise');
    await request(`/rest/v1/toolmanager_achat_tickets?id=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' }
    });
    return true;
  }

  async function listPressProjectTickets() {
    if (!enabled || !session || !member) return [];
    return request(`/rest/v1/toolmanager_press_project_tickets?workspace_key=eq.${encodeURIComponent(workspaceKey)}&select=*&order=created_at.desc`);
  }

  async function createPressProjectTicket(ticket) {
    if (!enabled || !session || !member) throw new Error('Connexion requise');
    const rows = await request('/rest/v1/toolmanager_press_project_tickets', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        workspace_key: workspaceKey,
        project_name: ticket.projectName,
        project_type: ticket.projectType || 'Presse',
        customer: ticket.customer || null,
        description: ticket.description,
        priority: ticket.priority || 'Normal',
        requester_id: session.user.id,
        requester_name: member.display_name || member.email || session.user.email,
        requester_email: member.email || session.user.email,
        status: 'pending'
      })
    });
    return rows?.[0] || null;
  }

  async function updatePressProjectTicket(id, ticket) {
    if (!enabled || !session || !member) throw new Error('Connexion requise');
    const rows = await request(`/rest/v1/toolmanager_press_project_tickets?id=eq.${encodeURIComponent(id)}&requester_id=eq.${encodeURIComponent(session.user.id)}&status=eq.pending`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ project_name: ticket.projectName, project_type: ticket.projectType || 'Presse', customer: ticket.customer || null, description: ticket.description, priority: ticket.priority || 'Normal' })
    });
    if (!rows?.length) throw new Error('Ce ticket a déjà été traité ou ne peut plus être modifié');
    return rows[0];
  }

  async function reviewPressProjectTicket(id, statusValue, projectId = null) {
    if (!enabled || !session || member?.role !== 'admin') throw new Error('Validation administrateur requise');
    const rows = await request(`/rest/v1/toolmanager_press_project_tickets?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ status: statusValue, project_id: projectId, reviewed_at: new Date().toISOString(), reviewed_by: session.user.id })
    });
    return rows?.[0] || null;
  }

  async function deletePressProjectTicket(id) {
    if (!enabled || !session || member?.role !== 'admin') throw new Error('Suppression administrateur requise');
    await request(`/rest/v1/toolmanager_press_project_tickets?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    return true;
  }

  async function listActiveMembers() {
    if (!enabled || !session || !member) return [];
    return request('/rest/v1/toolmanager_members?active=eq.true&select=user_id,display_name&order=display_name.asc');
  }

  async function listWeeklyMailAddresses(userIds) {
    if (!enabled || !session || member?.role !== 'admin') throw new Error('Accès administrateur requis.');
    const ids = [...new Set(userIds)].filter(id => /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id));
    if (!ids.length) return [];
    const filter = encodeURIComponent(`in.(${ids.join(',')})`);
    return request(`/rest/v1/toolmanager_members?active=eq.true&user_id=${filter}&select=user_id,email`);
  }

  async function getWeeklyRequirements(projectId) {
    const filter = encodeURIComponent('eq.' + projectId);
    const rows = await request(`/rest/v1/toolmanager_weekly_requirements?project_id=${filter}&select=deadline,quantity,project_amount_cents&limit=1`);
    const row = rows?.[0];
    return row ? {deadline: row.deadline, quantity: row.quantity, projectAmountCents: row.project_amount_cents} : null;
  }

  function saveProductionPlan(projectId, targets, orders) {
    return request('/rest/v1/rpc/toolmanager_save_production_plan', {
      method:'POST', body:JSON.stringify({p_project_id:projectId,p_targets:targets,p_orders:orders})
    });
  }

  async function saveWeeklyRequirements(projectId, targets) {
    await request('/rest/v1/rpc/toolmanager_save_weekly_requirements', {
      method: 'POST',
      body: JSON.stringify({
        p_project_id: projectId,
        p_deadline: targets.deadline || null,
        p_quantity: targets.quantity,
        p_project_amount_cents: targets.projectAmountCents ?? null
      })
    });
  }

  function saveActionProgress(values) {
    return request('/rest/v1/rpc/toolmanager_save_action_progress', {
      method:'POST', body:JSON.stringify(values)
    });
  }

  const journalPath = '/rest/v1/toolmanager_weekly_journal';
  async function listWeeklyJournal(projectId) {
    const entries = [];
    for (;;) {
      const rows = await request(`${journalPath}?project_id=eq.${encodeURIComponent(projectId)}&order=id.asc&limit=500&offset=${entries.length}`, {cache:'no-store'});
      entries.push(...rows);
      if (rows.length < 500) return entries;
    }
  }

  async function writeWeeklyJournal(projectId, entry, previous) {
    const {id,date,text,photos} = entry;
    const filter = previous ? `?project_id=eq.${encodeURIComponent(projectId)}&id=eq.${encodeURIComponent(id)}&updatedAt=eq.${encodeURIComponent(previous.updatedAt)}` : '';
    const payload = previous ? {date,text} : {project_id:projectId,id,date,text};
    if (isAdmin()) payload.photos = photos;
    const rows = await request(journalPath + filter, {
      method:previous ? 'PATCH' : 'POST', headers:{Prefer:'return=representation'}, body:JSON.stringify(payload)
    });
    if (!rows?.length) throw new Error('Entrée modifiée ou accès refusé. Rouvrez le sujet.');
    return rows[0];
  }

  async function listWeeklyReferenceOrders(projectId) {
    const filter = encodeURIComponent('eq.' + projectId);
    return request(`/rest/v1/toolmanager_weekly_reference_orders?project_id=${filter}&select=id,reference,quantity,delivery_date,requirements,updated_at&order=reference.asc`, {cache:'no-store'});
  }

  async function writeWeeklyReferenceOrder(projectId, order, remove = false) {
    return request('/rest/v1/rpc/toolmanager_write_weekly_reference_order', {
      method:'POST', body:JSON.stringify({p_project_id:projectId, p_id:order.id || null,
        p_expected_updated_at:order.updated_at || null, p_reference:order.reference ?? null,
        p_quantity:order.quantity ?? null, p_delivery_date:order.delivery_date || null,
        p_requirements:order.requirements ?? '', p_remove:remove})
    });
  }

  async function listWeeklyProductionReadings(projectId) {
    const filter = encodeURIComponent('eq.' + projectId);
    const historyPath = `/rest/v1/toolmanager_weekly_production_readings?project_id=${filter}&order=recorded_at.desc,id.desc`;
    let rows;
    try {
      rows = await request(historyPath + '&select=id,reference,quantity,recorded_at');
    } catch (error) {
      if (['42703', 'PGRST204'].includes(error.code)) {
        rows = await request(historyPath + '&select=id,quantity,recorded_at');
      } else if (['PGRST205', '42P01'].includes(error.code)) {
        rows = await request(`/rest/v1/toolmanager_weekly_production_actual?project_id=${filter}&select=quantity,recorded_at&limit=1`);
      } else throw error;
    }
    return (rows || []).map(row => ({id: row.id, reference: row.reference || '', quantity: row.quantity, recordedAt: row.recorded_at}));
  }

  async function addWeeklyProductionReading(projectId, production) {
    await request('/rest/v1/rpc/toolmanager_add_weekly_production_reading', {
      method: 'POST',
      body: JSON.stringify({
        p_project_id: projectId,
        p_quantity: production.quantity,
        p_recorded_at: production.recordedAt,
        ...(production.reference ? {p_reference: production.reference} : {})
      })
    });
  }

  async function updateWeeklyProductionReading(projectId, readingId, field, value) {
    return request('/rest/v1/rpc/toolmanager_update_weekly_production_reading', {
      method: 'POST',
      body: JSON.stringify({p_project_id: projectId, p_reading_id: readingId, p_field: field, p_value: String(value)})
    });
  }

  async function deleteWeeklyProductionReading(projectId, readingId) {
    await request('/rest/v1/rpc/toolmanager_delete_weekly_production_reading', {
      method: 'POST',
      body: JSON.stringify({p_project_id: projectId, p_reading_id: readingId})
    });
  }

  async function listMessages() {
    if (!enabled || !session || !member) return [];
    const userId = encodeURIComponent(session.user.id);
    return request(`/rest/v1/toolmanager_messages?or=(sender_id.eq.${userId},recipient_id.eq.${userId})&select=*&order=created_at.desc`);
  }

  async function listChatConversations() {
    if (!enabled || !session || !member?.active) return [];
    return request('/rest/v1/rpc/toolmanager_conversations', {method:'POST', body:'{}'});
  }

  async function listChatHistory(peerId, {before} = {}) {
    if (!enabled || !session || !member?.active) return [];
    const user = session.user.id;
    if (!/^[\da-f-]{36}$/i.test(peerId) || peerId === user) return [];
    const params = new URLSearchParams({
      or: `(and(sender_id.eq.${user},recipient_id.eq.${peerId}),and(sender_id.eq.${peerId},recipient_id.eq.${user}))`,
      select: '*', order: 'id.desc', limit: '50'
    });
    if (before) params.set('id', `lt.${before}`);
    return request(`/rest/v1/toolmanager_messages?${params}`);
  }

  async function markChatRead(peerId, throughId) {
    if (!enabled || !session || !member?.active || !/^[\da-f-]{36}$/i.test(peerId) || !/^\d+$/.test(String(throughId))) return;
    const params = new URLSearchParams({
      recipient_id: `eq.${session.user.id}`, sender_id: `eq.${peerId}`, id: `lte.${throughId}`, read_at: 'is.null'
    });
    await request(`/rest/v1/toolmanager_messages?${params}`, {
      method:'PATCH', headers:{Prefer:'return=minimal'}, body:JSON.stringify({read_at:new Date().toISOString()})
    });
  }

  function subscribeChat(onMessage, onStatus) {
    if (!enabled || !session || !member?.active || !window.supabase?.createClient) return null;
    const user = session.user.id;
    let closed = false;
    const client = window.supabase.createClient(config.supabaseUrl, config.supabaseKey, {
      accessToken: async () => {
        if (closed || session?.user?.id !== user) return null;
        if (session.expires_at && session.expires_at * 1000 < Date.now() + 45000) await refreshSession();
        return !closed && session?.user?.id === user ? session.access_token : null;
      }
    });
    const channel = client.channel(`toolmanager-chat:${user}`, {config:{private:true}});
    channel.on('broadcast', {event:'message_changed'}, () => {
      if (!closed && session?.user?.id === user) onMessage();
    });
    client.realtime.setAuth().then(() => {
      if (!closed) channel.subscribe(status => { if (!closed) onStatus(status); });
    }).catch(() => { if (!closed) onStatus('CHANNEL_ERROR'); });
    return () => {
      closed = true;
      void client.removeChannel(channel);
    };
  }

  const chatPhotoBucket = 'toolmanager-chat-photos';
  const chatPhotoExtensions = Object.freeze({'image/jpeg':'jpg', 'image/png':'png', 'image/webp':'webp'});
  const chatPhotoPath = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f]{32}\.(jpg|png|webp)$/;
  const chatPhotoSize = 5 * 1024 * 1024;
  const chatFileBucket = 'toolmanager-chat-files';
  const chatFileTypes = Object.freeze({
    pdf:'application/pdf', docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation', txt:'text/plain', csv:'text/csv',
    tif:'image/tiff', tiff:'image/tiff'
  });
  const chatFilePath = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f]{32}\.(pdf|docx|xlsx|pptx|txt|csv|tiff?|bin)$/;
  const chatFileSize = 10 * 1024 * 1024;
  const encodeObjectPath = path => path.split('/').map(encodeURIComponent).join('/');

  function requireChatMember() {
    if (!enabled || !session || !member?.active) throw new Error('Connexion requise');
    return session.user.id;
  }

  function chatFileType(file) {
    if (!file?.size || file.size > chatFileSize) return '';
    return file.size <= chatPhotoSize && Object.hasOwn(chatPhotoExtensions, file.type) ? 'photo' : 'document';
  }

  function chatFilename(value) {
    const clean = String(value || '').replace(/[\\/\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '_').trim();
    if (!clean || /^\.+$/.test(clean)) return 'Fichier';
    const chars = Array.from(clean);
    return chars.length <= 240 ? clean : chars.slice(0, 207).join('') + '…' + chars.slice(-32).join('');
  }

  async function uploadChatFile(recipientId, file) {
    const sender = requireChatMember();
    if (!chatFileType(file)) throw new Error('Choisissez un fichier non vide de 10 Mo maximum.');
    const name = chatFilename(file.name);
    // Keep known formats compatible with existing clients. Other files are download-only.
    const suffix = name.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase();
    const extension = Object.hasOwn(chatFileTypes, suffix) ? suffix : 'bin';
    const contentType = chatFileTypes[extension] || 'application/octet-stream';
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
    const path = `${sender}/${recipientId}/${id}.${extension}`;
    if (!chatFilePath.test(path) || sender === recipientId) throw new Error('Destinataire invalide.');
    try {
      await request(`/storage/v1/object/${chatFileBucket}/${encodeObjectPath(path)}`, {
        method:'POST', headers:{'Content-Type':contentType, 'x-upsert':'false'}, body:file
      });
    } catch (error) {
      if (error.status === 415 || /mime type|InvalidMimeType/i.test(error.message)) {
        throw new Error('Ce format de fichier n’est pas encore autorisé par le serveur.');
      }
      throw error;
    }
    return {path, name};
  }

  async function discardChatFile(path) {
    const sender = requireChatMember();
    if (!chatFilePath.test(path) || !path.startsWith(`${sender}/`)) return;
    await request(`/storage/v1/object/${chatFileBucket}`, {method:'DELETE',body:JSON.stringify({prefixes:[path]})});
  }

  async function chatFileUrl(path, name) {
    const memberId = requireChatMember();
    if (!chatFilePath.test(path) || !path.split('/').slice(0, 2).includes(memberId)) return '';
    const signed = await request(`/storage/v1/object/sign/${chatFileBucket}/${encodeObjectPath(path)}`, {
      method:'POST', body:JSON.stringify({expiresIn:300})
    });
    if (!signed?.signedURL) return '';
    const url = new URL(`${config.supabaseUrl}/storage/v1${signed.signedURL}`);
    url.searchParams.set('download', chatFilename(name));
    return url.href;
  }

  async function uploadChatPhoto(recipientId, file) {
    const sender = requireChatMember();
    const ext = chatPhotoExtensions[file?.type];
    if (!ext || !file.size || file.size > chatPhotoSize) throw new Error('Choisissez une photo JPG, PNG ou WebP de 5 Mo maximum.');
    const bytes = new Uint8Array(await file.slice(0,12).arrayBuffer());
    const starts = (signature, offset = 0) => signature.every((byte,index) => bytes[offset+index] === byte);
    const valid = ext === 'jpg' ? starts([255,216,255])
      : ext === 'png' ? starts([137,80,78,71,13,10,26,10])
      : starts([82,73,70,70]) && starts([87,69,66,80],8);
    if (!valid) throw new Error('Le contenu de la photo ne correspond pas au format annoncé.');
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2,'0')).join('');
    const path = `${sender}/${recipientId}/${id}.${ext}`;
    if (requireChatMember() !== sender || !chatPhotoPath.test(path) || sender === recipientId) throw new Error('Destinataire invalide.');
    await request(`/storage/v1/object/${chatPhotoBucket}/${encodeObjectPath(path)}`, {
      method:'POST', headers:{'Content-Type':file.type,'x-upsert':'false'}, body:file
    });
    return path;
  }

  async function discardChatPhoto(path) {
    const sender = requireChatMember();
    if (!chatPhotoPath.test(path) || !path.startsWith(`${sender}/`)) return;
    await request(`/storage/v1/object/${chatPhotoBucket}`, {method:'DELETE',body:JSON.stringify({prefixes:[path]})});
  }

  async function chatPhotoUrl(path) {
    const memberId = requireChatMember();
    if (!chatPhotoPath.test(path) || !path.split('/').slice(0,2).includes(memberId)) return '';
    const signed = await request(`/storage/v1/object/sign/${chatPhotoBucket}/${encodeObjectPath(path)}`, {
      method:'POST', body:JSON.stringify({expiresIn:300})
    });
    return signed?.signedURL ? `${config.supabaseUrl}/storage/v1${signed.signedURL}` : '';
  }

  async function sendMessage({ recipientId, recipientName, body, photoPath, attachment, subjectType = '', referenceId = '', referenceLabel = '' }) {
    if (!enabled || !session || !member) throw new Error('Connexion requise');
    if (photoPath && (!chatPhotoPath.test(photoPath) || !photoPath.startsWith(`${session.user.id}/${recipientId}/`))) {
      throw new Error('Photo de conversation invalide.');
    }
    if (attachment && (photoPath || !attachment.name || !chatFilePath.test(attachment.path) || !attachment.path.startsWith(`${session.user.id}/${recipientId}/`))) {
      throw new Error('Pièce jointe invalide.');
    }
    const rows = await request('/rest/v1/toolmanager_messages', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        sender_id: session.user.id,
        sender_name: member.display_name || member.email || session.user.email,
        recipient_id: recipientId,
        recipient_name: recipientName,
        body: String(body || '').trim(),
        ...(photoPath ? {photo_path:photoPath} : {}),
        ...(attachment ? {attachment_path:attachment.path, attachment_name:attachment.name} : {}),
        subject_type: subjectType || null,
        reference_id: referenceId || null,
        reference_label: referenceLabel || null
      })
    });
    return rows?.[0] || null;
  }

  async function markMessageRead(id) {
    if (!enabled || !session || !member) return null;
    const rows = await request(`/rest/v1/toolmanager_messages?id=eq.${encodeURIComponent(id)}&recipient_id=eq.${encodeURIComponent(session.user.id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ read_at: new Date().toISOString() })
    });
    return rows?.[0] || null;
  }

  async function deleteMessage(id) {
    if (!enabled || !session || !member) throw new Error('Connexion requise');
    const userId = encodeURIComponent(session.user.id);
    await request(`/rest/v1/toolmanager_messages?id=eq.${encodeURIComponent(id)}&or=(sender_id.eq.${userId},recipient_id.eq.${userId})`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' }
    });
    return true;
  }

  const canManageAttachments = () => Boolean(enabled && member?.active && member.role === 'admin' &&
    session?.user?.email?.trim().toLowerCase() === 'be@pageot.eu');
  const requireAttachmentManager = () => {
    if (!canManageAttachments()) throw new Error('Les pièces jointes sont en lecture seule pour ce compte.');
  };

  // Les photos restent dans un bucket privé : elles ne sont accessibles qu'avec
  // la session de l'utilisateur connecté. L'interface les réduit avant l'envoi.
  async function uploadPannePhoto(repairId, file) {
    requireAttachmentManager();
    if (!file) throw new Error('Aucun fichier sélectionné');
    const safeName = String(file.name || 'photo.jpg').replace(/[^a-zA-Z0-9._-]/g, '_');
    const objectPath = `${String(repairId).replace(/[^a-zA-Z0-9_-]/g, '_')}/${Date.now()}-${safeName}`;
    await request(`/storage/v1/object/panne-photos/${objectPath.split('/').map(encodeURIComponent).join('/')}`, {
      method: 'POST',
      headers: { 'Content-Type': file.type || 'image/jpeg', 'x-upsert': 'false' },
      body: file
    });
    return { path: objectPath, name: file.name || 'Photo', size: file.size || 0, type: file.type || 'image/jpeg' };
  }

  async function removePannePhoto(objectPath) {
    requireAttachmentManager();
    if (!objectPath) return false;
    await request('/storage/v1/object/panne-photos', {
      method: 'DELETE',
      body: JSON.stringify({ prefixes: [objectPath] })
    });
    return true;
  }

  async function pannePhotoUrl(objectPath) {
    if (!enabled || !session || !objectPath) return '';
    const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/');
    const signed = await request(`/storage/v1/object/sign/panne-photos/${encodedPath}`, {
      method: 'POST',
      body: JSON.stringify({ expiresIn: 3600 })
    });
    return signed?.signedURL ? `${config.supabaseUrl}/storage/v1${signed.signedURL}` : '';
  }

  async function uploadPanneDocument(repairId, file) {
    requireAttachmentManager();
    if (!file || (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name || ''))) throw new Error('Sélectionnez un fichier PDF');
    const safeName = String(file.name || 'document.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
    const objectPath = `${String(repairId).replace(/[^a-zA-Z0-9_-]/g, '_')}/${Date.now()}-${safeName}`;
    await request(`/storage/v1/object/panne-documents/${objectPath.split('/').map(encodeURIComponent).join('/')}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/pdf', 'x-upsert': 'false' },
      body: file
    });
    return { path: objectPath, name: file.name || 'Document.pdf', size: file.size || 0, type: 'application/pdf' };
  }

  async function removePanneDocument(objectPath) {
    requireAttachmentManager();
    if (!objectPath) return false;
    await request('/storage/v1/object/panne-documents', {
      method: 'DELETE',
      body: JSON.stringify({ prefixes: [objectPath] })
    });
    return true;
  }

  async function panneDocumentUrl(objectPath) {
    if (!enabled || !session || !objectPath) return '';
    const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/');
    const signed = await request(`/storage/v1/object/sign/panne-documents/${encodedPath}`, {
      method: 'POST',
      body: JSON.stringify({ expiresIn: 3600 })
    });
    return signed?.signedURL ? `${config.supabaseUrl}/storage/v1${signed.signedURL}` : '';
  }

  async function uploadAchatAttachment(ownerKey, file, onProgress = null) {
    requireAttachmentManager();
    if (!file) throw new Error('Aucun fichier sélectionné');
    const safeOwner = String(ownerKey || 'achat').replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeName = String(file.name || 'fichier').replace(/[^a-zA-Z0-9._-]/g, '_');
    const objectPath = `${session.user.id}/${safeOwner}/${Date.now()}-${safeName}`;
    const is3d = /\.(stl|obj|glb|gltf|stp|step)$/i.test(file.name || '');
    const isGenericAttachment = /\.(tiff?|pptx?|gif|dwg)$/i.test(file.name || '');
    const contentType = is3d || isGenericAttachment ? 'application/octet-stream' : (file.type || 'application/octet-stream');
    if (file.size > 6 * 1024 * 1024 && window.tus?.Upload) {
      const baseUrl = new URL(config.supabaseUrl);
      const directHost = baseUrl.hostname.endsWith('.supabase.co')
        ? baseUrl.hostname.replace('.supabase.co', '.storage.supabase.co')
        : baseUrl.hostname;
      const endpoint = `${baseUrl.protocol}//${directHost}/storage/v1/upload/resumable`;
      await trackMutation(() => new Promise((resolve, reject) => {
        const upload = new window.tus.Upload(file, {
          endpoint,
          retryDelays: [0, 3000, 5000, 10000, 20000],
          headers: {
            authorization: `Bearer ${session.access_token}`,
            apikey: config.supabaseKey,
            'x-upsert': 'false'
          },
          uploadDataDuringCreation: true,
          removeFingerprintOnSuccess: true,
          ...(volatileBusiness ? {storeFingerprintForResuming:false} : {}),
          metadata: {
            bucketName: 'achat-attachments',
            objectName: objectPath,
            contentType,
            cacheControl: volatileBusiness ? '0' : '3600'
          },
          chunkSize: 6 * 1024 * 1024,
          onError: reject,
          onProgress: (bytesUploaded, bytesTotal) => onProgress?.(bytesUploaded, bytesTotal),
          onSuccess: resolve
        });
        if (volatileBusiness) { upload.start(); return; }
        upload.findPreviousUploads().then(previousUploads => {
          if (previousUploads.length) upload.resumeFromPreviousUpload(previousUploads[0]);
          upload.start();
        }).catch(reject);
      }));
      return { path: objectPath, name: file.name || 'Fichier', size: file.size || 0, type: contentType };
    }
    await request(`/storage/v1/object/achat-attachments/${objectPath.split('/').map(encodeURIComponent).join('/')}`, {
      method: 'POST',
      headers: { 'Content-Type': contentType, 'x-upsert': 'false' },
      body: file
    });
    onProgress?.(file.size || 1, file.size || 1);
    return { path: objectPath, name: file.name || 'Fichier', size: file.size || 0, type: contentType };
  }

  async function removeAchatAttachment(objectPath) {
    requireAttachmentManager();
    if (!enabled || !session || !member?.active || !objectPath) return false;
    await request('/storage/v1/object/achat-attachments', {
      method: 'DELETE',
      body: JSON.stringify({ prefixes: [objectPath] })
    });
    return true;
  }

  async function achatAttachmentUrl(objectPath) {
    if (!enabled || !session || !objectPath) return '';
    const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/');
    const signed = await request(`/storage/v1/object/sign/achat-attachments/${encodedPath}`, {
      method: 'POST',
      body: JSON.stringify({ expiresIn: 3600 })
    });
    return signed?.signedURL ? `${config.supabaseUrl}/storage/v1${signed.signedURL}` : '';
  }

  async function start(localData) {
    if (!enabled) {
      setStatus('Mode local · cloud non configuré');
      return localData;
    }
    if (volatileBusiness) {
      localData = null; // Never bootstrap cloud state from the desktop demo.
      showLogin();
    }
    signupButton.hidden = true;
    localButton.hidden = true;
    if (!session) {
      showLogin();
      return localData;
    }
    try {
      await loadMember();
      const latest = await chooseLatest(localData);
      if (volatileBusiness && latest) auth.classList.remove('open');
      if (volatileBusiness && !latest) error.textContent = 'Données indisponibles. Vérifiez la connexion puis réessayez.';
      return latest;
    } catch (accessError) {
      setStatus(accessError.message || 'Accès non autorisé', 'error');
      showLogin();
      return localData;
    }
  }

  $('#authForm').onsubmit = event => {
    event.preventDefault();
    const form = new FormData(event.target);
    login(form.get('email'), form.get('password'));
  };
  signupButton.onclick = () => {
    error.textContent = 'Les comptes sont créés uniquement sur invitation.';
  };
  localButton.onclick = () => auth.classList.remove('open');
  status.onclick = () => { if (enabled && !session) showLogin(); };

  return {
    start,
    push,
    logout,
    listPanneTickets,
    createPanneTicket,
    updatePanneTicket,
    reviewPanneTicket,
    deletePanneTicket,
    listAchatTickets,
    createAchatTicket,
    updateAchatTicket,
    reviewAchatTicket,
    deleteAchatTicket,
    listPressProjectTickets,
    createPressProjectTicket,
    updatePressProjectTicket,
    reviewPressProjectTicket,
    deletePressProjectTicket,
    listActiveMembers,
    listWeeklyMailAddresses,
    getWeeklyRequirements,
    saveProductionPlan,
    saveWeeklyRequirements,
    saveActionProgress,
    listWeeklyJournal,
    writeWeeklyJournal,
    listWeeklyReferenceOrders,
    writeWeeklyReferenceOrder,
    listWeeklyProductionReadings,
    addWeeklyProductionReading,
    updateWeeklyProductionReading,
    deleteWeeklyProductionReading,
    listMessages,
    listChatConversations,
    listChatHistory,
    markChatRead,
    subscribeChat,
    uploadChatPhoto,
    chatFileType,
    uploadChatFile,
    discardChatFile,
    chatFileUrl,
    discardChatPhoto,
    chatPhotoUrl,
    sendMessage,
    markMessageRead,
    deleteMessage,
    uploadPannePhoto,
    removePannePhoto,
    pannePhotoUrl,
    uploadPanneDocument,
    removePanneDocument,
    panneDocumentUrl,
    uploadAchatAttachment,
    removeAchatAttachment,
    achatAttachmentUrl,
    showLogin,
    enabled,
    canManageAttachments,
    hasPendingWork: () => Boolean(pendingWrite || activeWrite || pushTimer || sessionRefresh || pendingMutations),
    canWrite: () => !enabled || member?.role === 'admin',
    getRole: () => member?.role || (enabled ? null : 'admin'),
    getMember: () => member,
    getUserEmail: () => session?.user?.email || '',
    getUserId: () => session?.user?.id || null
  };
})();
