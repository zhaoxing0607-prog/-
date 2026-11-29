(() => {
  const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
  const projects = () => data.weeklyTrackingProjects || [];
  const findProject = id => projects().find(project => project.id === id);
  const roles = [['pilot', 'Pilote'], ['support', 'Support technique'], ['operator', 'Opérateur']];
  const meetingFields = [
    ['issues', 'Problèmes'], ['description', 'Description'], ['progress', 'Avancement'],
    ['analysis', 'Analyse'], ['solutions', 'Solution'], ['action', 'Action'], ['actor', 'Acteur'],
    ['dueDate', 'Échéance prévue'], ['comment', 'Commentaire']
  ];
  const progressOptions = ['Bloqué', 'En cours', 'Terminé'];
  const photoFields = new Map([
    ['description', 'photos'],
    ['analysis', 'analysisPhotos'], ['solutions', 'solutionPhotos']
  ]);
  const pendingPhotoUploads = new Set();
  const photoTypes = ['image/jpeg', 'image/png', 'image/webp'];
  const perimeters = new Map([['viry', 'Périmètre Viry'], ['creil', 'Périmètre Creil']]);
  const exportGroups = [...perimeters, ['', 'À classer']];
  let selectedId = null;
  let selectedMeetingId = null;
  let activePerimeter = '';
  const dialog = document.createElement('dialog');
  dialog.className = 'weekly-dialog';
  dialog.setAttribute('aria-labelledby', 'weekly-dialog-title');
  document.body.append(dialog);

  const css = document.createElement('style');
  css.textContent = `
    .weekly-stack {display:grid;gap:16px}
    .weekly-fields {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:14px}
    .weekly-fields label,.weekly-form > label {display:grid;gap:6px}
    .weekly-fields fieldset {min-width:0;border:1px solid #d9e5de;border-radius:10px;padding:10px}
    .weekly-options {display:grid;gap:5px;max-height:185px;overflow:auto;margin-top:8px}
    .weekly-options label {display:flex;align-items:baseline;gap:8px;overflow-wrap:anywhere}
    .weekly-dialog {width:min(760px,calc(100% - 28px));max-height:90dvh;padding:22px;border:1px solid #d9e5de;border-radius:16px;color:inherit}
    .weekly-dialog::backdrop {background:#102e25a8}
    .weekly-form {display:grid;gap:14px}
    .weekly-form input:not([type=checkbox]),.weekly-form textarea,.weekly-form select {width:100%;font:inherit;padding:8px;border:1px solid #c7d6ce;border-radius:8px}
    .weekly-form textarea {min-height:72px;resize:vertical}
    .weekly-actions {display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end}
    .weekly-meeting-table {min-width:1080px}
    .weekly-meeting-table td {vertical-align:top}
    .weekly-meeting-note {min-width:130px;white-space:pre-wrap;overflow-wrap:anywhere}
    .weekly-meeting-note[data-weekly-note] {cursor:text}
    .weekly-meeting-note[data-weekly-note]:hover,.weekly-meeting-note[data-weekly-note]:focus-visible {background:#eef6f1}
    .weekly-cell-form {display:grid;gap:8px}
    .weekly-cell-form textarea {width:100%;min-height:84px;resize:vertical;font:inherit;padding:6px}
    .weekly-cell-form input,.weekly-cell-form select {width:100%;font:inherit;padding:6px}
    .weekly-photos {display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;white-space:normal}
    .weekly-photos a {color:inherit;font-size:12px;overflow-wrap:anywhere}
    .weekly-photos img {display:block;width:88px;height:66px;object-fit:contain;border-radius:6px;background:#eef6f1}
    .weekly-add-photos {display:block;margin-top:8px;text-align:left;white-space:normal}
    .weekly-project-link {text-align:left}
    .weekly-participants {display:grid;gap:4px;overflow-wrap:anywhere}
    .weekly-overview-toolbar {display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px}
    .weekly-overview-toolbar .weekly-perimeters {display:flex;flex-direction:row;flex-wrap:wrap;gap:4px;padding:4px;border-radius:10px;background:#eff4f1;margin:0;min-width:0}
    .weekly-perimeters button {font:inherit;font-size:13px;font-weight:600;min-height:38px;padding:6px 12px;border:1px solid transparent;border-radius:7px;background:transparent;color:#194e3c;cursor:pointer}
    .weekly-perimeters button:hover {border-color:#aac5b6}
    .weekly-perimeters button[aria-pressed=true] {background:#155740;border-color:#155740;color:white}
    .weekly-export-button {display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:42px;padding:8px 13px;font:inherit;font-size:13px;font-weight:700;border:1px solid #acc6b7;border-radius:8px;background:white;color:#155740;cursor:pointer}
    .weekly-export-button:hover {background:#edf6f0}
    .weekly-export-button span {font-size:10px;border-radius:4px;padding:3px 4px;background:#e0efe6;letter-spacing:.05em}
    .weekly-perimeter-label {display:block;margin-top:4px}
    .weekly-overview .weekly-subject-card {padding:0;overflow:hidden;min-width:0}
    .weekly-overview .weekly-subject-table {margin:0;border:0;width:100%}
    .weekly-overview .weekly-subject-table :is(th,td) {padding:13px 16px}
    .weekly-subject-table td {overflow-wrap:anywhere}
    .weekly-subject-table .weekly-project-link {font-size:14px}
    .weekly-status {display:inline-block;padding:4px 8px;border-radius:12px;background:#edf1ef;color:#44574d;font-weight:650;font-size:12px}
    .weekly-status[data-tone=blocked] {background:#fbe9e6;color:#962f26}
    .weekly-status[data-tone=active] {background:#e6effb;color:#234f83}
    .weekly-status[data-tone=done] {background:#e0f3e6;color:#176044}
    #content .weekly-stack dt {font-weight:700}
    .weekly-stack dd {margin:4px 0 0;overflow-wrap:anywhere}
    .weekly-stack .table-wrap {min-width:0}
    #nav .nav-weekly-short {display:none}
    .weekly-personal {margin-top:16px}
    @media (max-width:640px) {
      .sidebar #nav {display:flex;flex-direction:row;align-items:center;overflow-x:auto;overscroll-behavior-inline:contain;scrollbar-width:thin}
      .sidebar #nav .nav-item {flex:0 0 max(75px,21%);min-width:0;font-size:10px;line-height:1.1;white-space:normal;overflow-wrap:anywhere}
      #nav .nav-weekly-full {display:none}
      #nav .nav-weekly-short {display:inline}
      .weekly-overview-toolbar {align-items:stretch}
      .weekly-overview-toolbar .weekly-perimeters {flex:1 1 100%}
      .weekly-overview-toolbar .weekly-perimeters button {flex:1 1 auto;min-height:44px;padding-inline:7px}
      .weekly-export-button {min-height:44px;width:100%}
      .weekly-overview .weekly-subject-card {background:transparent;border:0;box-shadow:none}
      .weekly-subject-table thead {position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
      .weekly-subject-table tbody {display:grid;gap:10px}
      .weekly-subject-table tr {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));border:1px solid #d9e5de;border-radius:10px;background:white}
      .weekly-overview .weekly-subject-table td {display:block;min-width:0;padding:8px 12px;white-space:normal;border:0}
      .weekly-subject-table td:first-child {grid-column:1/-1;border-bottom:1px solid #e1ebe5}
      .weekly-subject-table td[data-label]::before {content:attr(data-label);display:block;margin-bottom:4px;font-size:11px;font-weight:700;color:#52645c}
      .weekly-meeting-table {min-width:0}
      .weekly-meeting-table thead {position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
      .weekly-meeting-table tbody {display:grid;gap:12px}
      .weekly-meeting-table tr {display:block;border:1px solid #d9e5de;border-radius:10px;overflow:hidden}
      .weekly-meeting-table td {display:block;width:auto;min-width:0;padding:10px;white-space:normal}
      .weekly-meeting-table td[data-field-label]::before {content:attr(data-field-label);display:block;margin-bottom:4px;font-weight:700;color:#155740}
      .weekly-meeting-note [data-weekly-note-text] {white-space:pre-wrap}
    }
  `;
  document.head.append(css);

  function linkedRecords(ids, records, action) {
    return (ids || []).map(id => {
      const record = (records || []).find(item => String(item.id) === id);
      return record ? `<button type="button" class="relation-chip" data-${action}="${escape(id)}">${escape(recordLabel(record))}</button>`
        : `<span class="sub">${escape(id)} · fiche introuvable</span>`;
    }).join(' ') || '—';
  }

  function recordLabel(record) {
    return [record.id, record.articleCode, record.name].filter(Boolean).join(' · ');
  }

  const meetingKey = meeting => `${meeting.date}T${meeting.time || ''}`;
  const sortedMeetings = project => [...(project.meetings || [])].sort((a, b) => meetingKey(b).localeCompare(meetingKey(a)));
  const meetingLabel = meeting => {
    const date = meeting.date.split('-').reverse().join('/');
    return meeting.time ? `${date} à ${meeting.time}` : date;
  };
  function weekLabel(date) {
    const thursday = new Date(`${date}T00:00:00Z`);
    if (Number.isNaN(thursday.getTime())) return '—';
    thursday.setUTCDate(thursday.getUTCDate() + 4 - (thursday.getUTCDay() || 7));
    const year = thursday.getUTCFullYear();
    const week = Math.floor((thursday - Date.UTC(year, 0, 1)) / (7 * 86400000)) + 1;
    return `${year}-W${String(week).padStart(2, '0')}`;
  }
  const today = () => {
    const date = new Date();
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 10);
  };
  function previousWeeklyMeeting(project, date) {
    const week = weekLabel(date);
    if (week === '—') return undefined;
    return sortedMeetings(project).find(meeting => {
      const previousWeek = weekLabel(meeting.date);
      return previousWeek !== '—' && previousWeek < week;
    });
  }

  function defaultMeetingDate(project) {
    const date = today();
    const latest = sortedMeetings(project)[0];
    if (!latest || weekLabel(latest.date) !== weekLabel(date)) return date;
    const next = new Date(`${latest.date}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 7);
    return next.toISOString().slice(0, 10);
  }

  function copyMeetingContent(source) {
    if (!source) return {};
    const keys = [...meetingFields.map(([key]) => key), ...photoFields.values()];
    const copyProblem = problem => Object.fromEntries(keys.filter(key => Object.hasOwn(problem, key))
      .map(key => [key, structuredClone(problem[key])]));
    return {
      ...copyProblem(source),
      additionalProblems: (source.additionalProblems || []).map(problem => ({id: newId(), ...copyProblem(problem)}))
    };
  }
  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
  const searchText = value => String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

  function overview() {
    const query = searchText($('#globalSearch').value.trim());
    const numberedProjects = projects().map((project, index) => ({project, number: index + 1}));
    const matches = numberedProjects.filter(({project}) => (!activePerimeter || project.perimeter === activePerimeter) && searchText([
      project.name, ...roles.map(([key]) => project[key]), ...(project.parts || []), ...(project.moulds || []), ...(project.machines || [])
    ].join(' ')).includes(query));
    const navigation = `<nav class="weekly-perimeters" aria-label="Filtrer par périmètre">${[['', 'Tous les sujets'], ...perimeters].map(([key, label]) =>
      `<button type="button" data-weekly-perimeter="${key}" aria-pressed="${key === activePerimeter}">${label}</button>`).join('')}</nav>`;
    const toolbar = `<div class="card weekly-overview-toolbar">${navigation}<button type="button" class="weekly-export-button" data-weekly-export aria-label="Exporter le compte rendu hebdomadaire en PDF"><span aria-hidden="true">PDF</span> Exporter le compte rendu</button></div>`;
    if (!matches.length) {
      const message = query ? 'Aucun sujet ne correspond à la recherche.' : activePerimeter ? 'Aucun sujet dans ce périmètre.' : 'Aucun sujet suivi.';
      return `<div class="weekly-stack weekly-overview">${toolbar}<section class="card"><p class="empty">${message}</p></section></div>`;
    }
    return `<div class="weekly-stack weekly-overview">${toolbar}<section class="card weekly-subject-card"><div class="table-wrap"><table class="weekly-subject-table" role="table" aria-label="Sujets suivis">
      <thead><tr><th>Sujet</th><th>Intervenants</th><th>Dernière réunion</th><th>Avancement</th>${canEdit() ? '<th>Actions</th>' : ''}</tr></thead>
      <tbody role="rowgroup">${matches.map(({project, number}) => {
        const latest = sortedMeetings(project)[0];
        const tone = new Map([['Bloqué', 'blocked'], ['En cours', 'active'], ['Terminé', 'done']]).get(latest?.progress) || '';
        const participants = [...new Set(roles.map(([key]) => (project[key] || '').trim()).filter(Boolean))];
        return `<tr role="row"><td role="cell"><button type="button" class="relation-link weekly-project-link" data-weekly-open="${escape(project.id)}">${number}. ${escape(project.name)}</button>${activePerimeter ? '' : `<span class="sub weekly-perimeter-label">${perimeters.get(project.perimeter) || 'À classer'}</span>`}</td>
          <td role="cell" data-label="Intervenants"><div class="weekly-participants">${participants.map(name => `<span>${escape(name)}</span>`).join('') || '—'}</div></td>
          <td role="cell" data-label="Dernière réunion">${latest ? escape(meetingLabel(latest)) : '—'}</td>
          <td role="cell" data-label="Avancement">${latest?.progress ? `<span class="weekly-status" data-tone="${tone}">${escape(latest.progress)}</span>` : '—'}</td>
          ${canEdit() ? `<td role="cell"><button type="button" class="relation-link" data-weekly-edit-row="${escape(project.id)}" aria-label="Modifier le projet ${escape(project.name)}">Modifier</button></td>` : ''}</tr>`;
      }).join('')}</tbody></table></div></section></div>`;
  }

  function personalWeeklyTopics() {
    const name = currentMemberName;
    const matches = projects().filter(project => roles.some(([key]) => isSamePerson(project[key], name)) ||
      (project.meetings || []).some(meeting => isSamePerson(meeting.attendees, name) ||
        [meeting, ...(meeting.additionalProblems || [])].some(problem => isSamePerson(problem.actor, name))));
    const rows = matches.map(project => {
      const latest = sortedMeetings(project)[0];
      const perimeter = perimeters.get(project.perimeter) || 'À classer';
      return `<button type="button" class="my-related-row" data-weekly-from-dashboard="${escape(project.id)}"><span><b>${escape(perimeter)}</b></span><strong>${escape(project.name)}</strong><span>${latest ? weekLabel(latest.date) : '—'}</span><i>›</i></button>`;
    }).join('');
    return `<section class="card my-related-section weekly-personal"><div class="card-head"><h3>Mes sujets hebdomadaires</h3><button type="button" class="link-btn" data-weekly-from-dashboard="">Voir tout →</button></div>${rows || '<div class="my-empty">Aucun sujet associé.</div>'}</section>`;
  }

  function exportReport(week) {
    const groups = exportGroups.map(([key, label]) => ({key, label, meetings: []}));
    for (const project of projects()) {
      const group = groups.find(item => item.key === project.perimeter) || groups.at(-1);
      for (const meeting of sortedMeetings(project)) {
        if (weekLabel(meeting.date) !== week) continue;
        const problems = [meeting, ...(meeting.additionalProblems || [])].map(problem => ({
          title: problem.issues,
          fields: meetingFields.filter(([key]) => key !== 'issues').map(([key, label]) => ({
            label, value: problem[key] ? fieldDisplay(problem, key) : '',
            photos: (problem[photoFields.get(key)] || []).filter(photo => photo.path)
          }))
        })).filter(problem => problem.title || problem.fields.some(field => field.value || field.photos.length));
        group.meetings.push({subject: project.name, date: meetingLabel(meeting), attendees: meeting.attendees || [], problems});
      }
    }
    return {week, groups};
  }

  function showWeeklyExport() {
    const datesByWeek = new Map();
    for (const date of [today(), ...projects().flatMap(project => (project.meetings || []).map(meeting => meeting.date))]) {
      const week = weekLabel(date);
      if (week !== '—') datesByWeek.set(week, date);
    }
    const choices = [...datesByWeek.keys()].sort().reverse().map(week => {
      const start = new Date(`${datesByWeek.get(week)}T00:00:00Z`);
      start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() || 7) - 1));
      const end = new Date(start);
      end.setUTCDate(end.getUTCDate() + 6);
      const format = date => date.toLocaleDateString('fr-FR', {timeZone: 'UTC'});
      return `<option value="${week}">${week} · ${format(start)} au ${format(end)}</option>`;
    }).join('');
    showForm('Exporter le compte rendu hebdomadaire', `<label>Semaine à exporter<select name="week" required>${choices}</select></label>`, async form => {
      const week = form.get('week');
      if (!datesByWeek.has(week)) throw new Error('Sélectionnez une semaine.');
      await window.WeeklyReportPdf.download(exportReport(week), path => window.MoldCloud?.pannePhotoUrl?.(path));
    }, {readOnly: true, submitLabel: 'Télécharger le PDF', success: 'PDF téléchargé'});
  }

  function detail(project) {
    return `<div class="weekly-stack">
      <div><button type="button" class="back-btn" data-weekly-back>← Retour aux projets suivis</button></div>
      <section class="card"><div class="card-head"><h3>${escape(project.name)}</h3>${canEdit() ? '<button type="button" class="relation-link" data-weekly-edit>Modifier le projet</button>' : ''}</div>
        <p class="sub">${perimeters.get(project.perimeter) || 'Périmètre à renseigner'}</p>
        <dl class="weekly-fields">${roles.map(([key, label]) => `<div><dt>${label}</dt><dd>${escape(project[key] || '—')}</dd></div>`).join('')}</dl>
        <dl class="weekly-fields"><div><dt>Pièces associées</dt><dd>${linkedRecords(project.parts, data.parts, 'part-link')}</dd></div>
        <div><dt>Moules associés</dt><dd>${linkedRecords(project.moulds, data.moulds, 'mould-link')}</dd></div>
        <div><dt>Machines associées</dt><dd>${linkedRecords(project.machines, data.machines, 'machine-detail')}</dd></div></dl>
      </section>
      <section class="card weekly-stack"><div class="card-head"><h3>Comptes rendus de réunion</h3>${canEdit() ? '<button type="button" class="primary-btn" data-weekly-add-meeting>＋ Ajouter un compte rendu</button>' : ''}</div>
        ${meetingTable(project)}
      </section></div>`;
  }

  function meetingTable(project) {
    const meetings = sortedMeetings(project);
    if (!meetings.length) return '<p class="empty">Aucun compte rendu enregistré.</p>';
    return `<div class="table-wrap"><table aria-label="Comptes rendus de réunion">
      <thead><tr><th scope="col">Semaine</th><th scope="col">Participants</th></tr></thead>
      <tbody>${meetings.map(meeting => `<tr><td><button type="button" class="relation-link" data-weekly-open-meeting="${escape(meeting.id)}" aria-label="Ouvrir le compte rendu du ${escape(meetingLabel(meeting))}">${weekLabel(meeting.date)}</button></td>
        <td>${escape(meeting.attendees?.join(', ') || '—')}</td></tr>`).join('')}</tbody>
    </table></div>`;
  }

  function meetingDetail(meeting) {
    const editable = canEdit();
    const problems = [meeting, ...(meeting.additionalProblems || [])];
    return `<div class="weekly-stack"><div><button type="button" class="back-btn" data-weekly-back-meetings>← Retour aux comptes rendus</button></div>
      <section class="card weekly-stack"><div class="card-head"><h3>Compte rendu · ${weekLabel(meeting.date)}</h3>${editable ? '<button type="button" class="primary-btn" data-weekly-add-problem>＋ Ajouter un problème</button>' : ''}</div>
      ${editable ? '<p class="sub">Double-cliquez sur une cellule ou appuyez sur Entrée pour la modifier.</p>' : ''}
      <div class="table-wrap"><table class="weekly-meeting-table" role="table" aria-label="Comptes rendus de réunion">
        <thead><tr>${meetingFields.map(([, label]) => `<th scope="col">${label}</th>`).join('')}${editable ? '<th scope="col">Édition</th>' : ''}</tr></thead>
        <tbody role="rowgroup">${problems.map(problem => {
          const problemId = problem === meeting ? '' : escape(problem.id);
          return `<tr role="row" data-weekly-problem="${problemId}">
            ${meetingFields.map(([key, label]) => `<td role="cell" data-field-label="${label}" class="weekly-meeting-note"${editable ? ` tabindex="0" title="Modifier · ${label}" data-weekly-note="${key}" data-meeting-id="${escape(meeting.id)}"` : ''}><div data-weekly-note-text>${escape(fieldDisplay(problem, key))}</div>${photoFields.has(key) ? meetingPhotos(meeting, problem, key) : ''}</td>`).join('')}
            ${editable ? `<td role="cell"><button type="button" class="relation-link" data-weekly-meeting="${escape(meeting.id)}">Modifier</button></td>` : ''}</tr>`;
        }).join('')}</tbody>
      </table></div></section></div>`;
  }

  const problemIn = (meeting, problemId) => problemId ? meeting?.additionalProblems?.find(problem => problem.id === problemId) : meeting;

  function addProblem(project, meeting) {
    showForm('Ajouter un problème', '<label>Problème<input name="issues" required></label>', form => {
      const issues = form.get('issues').trim();
      if (!issues) throw new Error('Renseignez le problème.');
      const current = findProject(project.id)?.meetings?.find(item => item.id === meeting.id);
      if (!current) throw new Error('Ce compte rendu est introuvable.');
      if (!meetingFields.some(([key]) => current[key]) && ![...photoFields.values(), 'issuePhotos'].some(key => current[key]?.length)) {
        current.issues = issues;
        try { save(); }
        catch (error) { delete current.issues; throw error; }
        return;
      }
      const previous = current.additionalProblems;
      current.additionalProblems = [...(previous || []), {id: newId(), issues}];
      try { save(); }
      catch (error) { current.additionalProblems = previous; throw error; }
    });
  }

  function fieldDisplay(meeting, key) {
    const value = meeting?.[key];
    if (!value) return '—';
    return key === 'dueDate' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split('-').reverse().join('/') : value;
  }

  function actorChoices(project, meeting) {
    return [...new Set([
      ...roles.map(([key]) => project[key]), ...(meeting.attendees || []), meeting.actor
    ].map(name => (name || '').trim()).filter(Boolean))];
  }

  function addActorOptions(select, members) {
    if (!select?.isConnected) return;
    const names = new Set([...select.options].map(option => option.value));
    for (const member of members) {
      const name = member.display_name?.trim();
      if (!name || names.has(name)) continue;
      names.add(name);
      const option = document.createElement('option');
      option.value = name;
      option.textContent = name;
      select.append(option);
    }
  }

  function meetingFieldInput(key, label, value = '', actors = []) {
    const attributes = `name="${key}" aria-label="${label}" data-weekly-field-input`;
    if (key === 'progress' || key === 'actor') {
      const choices = key === 'actor' ? actors : progressOptions;
      const options = value && !choices.includes(value) ? [...choices, value] : choices;
      return `<select ${attributes}><option value="">—</option>${options.map(option => `<option value="${escape(option)}"${value === option ? ' selected' : ''}>${escape(option)}</option>`).join('')}</select>`;
    }
    if (key === 'dueDate') {
      return `<input ${attributes} type="date" value="${escape(value)}">`;
    }
    return `<textarea ${attributes}>${escape(value)}</textarea>`;
  }

  function meetingPhotos(meeting, problem, key) {
    const busy = pendingPhotoUploads.has(meeting.id);
    const attachments = (problem[photoFields.get(key)] || []).filter(photo => photo.path);
    return `${attachments.length ? `<div class="weekly-photos">${attachments.map(photo => `<a data-weekly-photo="${escape(photo.path)}" target="_blank" rel="noopener noreferrer" aria-label="Ouvrir ${escape(photo.name || 'la photo')}"><span>${escape(photo.name || 'Photo')}</span></a>`).join('')}</div>` : ''}
      ${canEdit() && window.MoldCloud?.canManageAttachments?.() ? `<button type="button" class="relation-link weekly-add-photos" data-weekly-add-photos ${busy ? 'disabled' : ''}>${busy ? 'Importation…' : '＋ Ajouter des images'}</button><input type="file" data-weekly-photo-input="${key}" accept="${photoTypes.join(',')}" multiple hidden>` : ''}`;
  }

  function loadMeetingPhotos() {
    for (const link of content.querySelectorAll('[data-weekly-photo]')) {
      window.MoldCloud?.pannePhotoUrl?.(link.dataset.weeklyPhoto).then(url => {
        if (!link.isConnected || !url) return;
        const image = document.createElement('img');
        image.alt = link.textContent;
        image.addEventListener('load', () => { link.replaceChildren(image); }, {once: true});
        link.href = url;
        image.src = url;
      }).catch(() => {});
    }
  }

  async function uploadMeetingPhotos(files, key, problemId) {
    const photoField = photoFields.get(key);
    const cloud = window.MoldCloud;
    const projectId = selectedId;
    const meetingId = selectedMeetingId;
    const findProblem = () => problemIn(findProject(projectId)?.meetings?.find(meeting => meeting.id === meetingId), problemId);
    if (!photoField || !files.length || !canEdit() || !cloud?.canManageAttachments?.() || !findProblem() || pendingPhotoUploads.has(meetingId)) return;
    if (files.some(file => !photoTypes.includes(file.type) || file.size > 3 * 1024 * 1024 || !file.size)) {
      toast('Sélectionnez des images JPEG, PNG ou WebP de 3 Mo maximum chacune.');
      return;
    }
    const refresh = () => { if (view === 'reports' && selectedId === projectId && selectedMeetingId === meetingId) render(); };
    const uploaded = [];
    pendingPhotoUploads.add(meetingId);
    refresh();
    try {
      for (const file of files) uploaded.push(await cloud.uploadPannePhoto(`reunion-${meetingId}-${newId()}`, file));
      const problem = findProblem();
      if (!problem || !canEdit() || !cloud.canManageAttachments()) throw new Error('Le compte rendu ne peut plus être modifié.');
      const previous = problem[photoField];
      problem[photoField] = [...(previous || []), ...uploaded];
      try { save(); }
      catch (error) { problem[photoField] = previous; throw error; }
      toast('Images ajoutées');
    } catch (error) {
      await Promise.allSettled(uploaded.map(photo => cloud.removePannePhoto(photo.path)));
      toast(error.message);
    } finally {
      pendingPhotoUploads.delete(meetingId);
      refresh();
    }
  }

  function startCellEdit(cell) {
    if (view !== 'reports' || !canEdit()) return;
    if (pendingPhotoUploads.has(selectedMeetingId)) return;
    const active = content.querySelector('.weekly-cell-form [data-weekly-field-input]');
    if (active) { active.focus(); return; }
    const projectId = selectedId;
    const problemId = cell.closest('[data-weekly-problem]')?.dataset.weeklyProblem;
    const {meetingId, weeklyNote: key} = cell.dataset;
    const field = meetingFields.find(([fieldKey]) => fieldKey === key);
    const findMeeting = () => findProject(projectId)?.meetings?.find(meeting => meeting.id === meetingId);
    const meeting = findMeeting();
    const problem = problemIn(meeting, problemId);
    if (!field || !problem) return;

    const text = cell.querySelector('[data-weekly-note-text]');
    const actors = key === 'actor' ? actorChoices(findProject(projectId), {...meeting, actor: problem.actor}) : [];
    text.innerHTML = `<form class="weekly-cell-form">${meetingFieldInput(key, field[1], problem[key], actors)}
      <div class="weekly-actions"><button type="button" class="back-btn">Annuler</button><button type="submit" class="primary-btn">Enregistrer</button></div></form>`;
    const form = text.querySelector('form');
    const input = form.querySelector('[data-weekly-field-input]');
    if (key === 'actor') {
      window.MoldCloud?.listActiveMembers?.().then(members => addActorOptions(input, members)).catch(() => {});
    }
    const finish = () => {
      text.textContent = fieldDisplay(problemIn(findMeeting(), problemId), key);
      cell.focus();
    };
    form.querySelector('[type=button]').onclick = finish;
    form.onkeydown = event => {
      if (event.key === 'Escape') { event.preventDefault(); finish(); }
    };
    form.onsubmit = event => {
      event.preventDefault();
      const current = problemIn(findMeeting(), problemId);
      if (!canEdit() || !current) { finish(); return; }
      const previous = current[key];
      current[key] = input.value.trim();
      try { save(); }
      catch (error) { current[key] = previous; toast(error.message); return; }
      finish();
      toast('Enregistrement effectué');
    };
    input.focus();
  }

  function showForm(title, body, commit, {readOnly = false, submitLabel = 'Enregistrer', success = 'Enregistrement effectué'} = {}) {
    dialog.innerHTML = `<form class="weekly-form"><h2 id="weekly-dialog-title">${title}</h2>${body}
      <p class="weekly-error" role="alert" hidden></p><div class="weekly-actions"><button type="button" class="back-btn" data-weekly-cancel>Annuler</button><button type="submit" class="primary-btn">${submitLabel}</button></div></form>`;
    dialog.querySelector('[data-weekly-cancel]').onclick = () => dialog.close();
    dialog.querySelector('form').onsubmit = async event => {
      event.preventDefault();
      if (!readOnly && !canEdit()) return;
      const form = event.currentTarget;
      const submit = form.querySelector('[type=submit]');
      if (submit.disabled) return;
      submit.disabled = true;
      try {
        await commit(new FormData(form));
        if (form.isConnected) dialog.close();
        if (!readOnly) render();
        toast(success);
      } catch (error) {
        const message = form.querySelector('.weekly-error');
        message.hidden = false;
        message.textContent = error.message;
      } finally {
        submit.disabled = false;
      }
    };
    dialog.showModal();
  }

  function checklistOption(key, value, label, checked, hidden = false) {
    return `<label${hidden ? ' hidden' : ''}><input type="checkbox" name="${key}" value="${escape(value)}" ${checked ? 'checked' : ''}>${escape(label)}</label>`;
  }

  function checklist(key, title, records, selected = []) {
    const options = (records || []).map(record => [String(record.id), recordLabel(record)]);
    const existing = new Set(options.map(([id]) => id));
    for (const id of selected) if (!existing.has(id)) options.push([id, `${id} · fiche introuvable`]);
    return `<fieldset><legend>${title}</legend><input type="search" aria-label="Filtrer · ${title}" data-weekly-filter placeholder="Filtrer par référence ou nom">
      <div class="weekly-options">${options.map(([id, label]) => checklistOption(key, id, label, selected.includes(id))).join('') || '<span class="sub">Aucune fiche disponible.</span>'}</div></fieldset>`;
  }

  function projectForm(project, returnToList = false) {
    const perimeter = project ? project.perimeter : activePerimeter;
    showForm(project ? 'Modifier le projet suivi' : 'Nouveau projet à suivre', `
      <label>Nom du projet<input name="name" required maxlength="180" value="${escape(project?.name)}"></label>
      <label>Périmètre<select name="perimeter" required><option value="">Sélectionner un périmètre</option>${[...perimeters].map(([key, label]) =>
        `<option value="${key}" ${key === perimeter ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      <div class="weekly-fields">${roles.map(([key, label]) => `<label>${label}<input name="${key}" list="weekly-members" maxlength="120" value="${escape(project?.[key])}"></label>`).join('')}</div>
      <datalist id="weekly-members"></datalist><div class="weekly-fields">
      ${checklist('parts', 'Pièces associées', data.parts, project?.parts)}
      ${checklist('moulds', 'Moules associés', data.moulds, project?.moulds)}
      ${checklist('machines', 'Machines associées', data.machines, project?.machines)}</div>`, fields => {
      const name = fields.get('name').trim();
      if (!name) throw new Error('Renseignez le nom du projet.');
      const perimeter = fields.get('perimeter');
      if (!perimeters.has(perimeter)) throw new Error('Sélectionnez un périmètre.');
      const current = project ? findProject(project.id) : null;
      if (project && !current) throw new Error('Ce projet est introuvable.');
      const record = current || {id: newId(), meetings: []};
      Object.assign(record, {
        name, perimeter, parts: fields.getAll('parts'), moulds: fields.getAll('moulds'), machines: fields.getAll('machines')
      });
      for (const [key] of roles) record[key] = fields.get(key).trim();
      if (!current) (data.weeklyTrackingProjects ||= []).push(record);
      save();
      if (activePerimeter) activePerimeter = perimeter;
      selectedId = returnToList ? null : record.id;
    });
    const members = dialog.querySelector('#weekly-members');
    window.MoldCloud?.listActiveMembers?.().then(items => {
      members.innerHTML = items.map(member => `<option value="${escape(member.display_name)}"></option>`).join('');
    }).catch(() => {});
  }

  function meetingForm(project, meeting, problemId) {
    const problem = problemIn(meeting, problemId);
    const initialDate = meeting?.date || defaultMeetingDate(project);
    const attendees = meeting?.attendees || [];
    const actors = problem ? actorChoices(project, {...meeting, actor: problem.actor}) : [];
    const previousAttendees = meeting ? [] : previousWeeklyMeeting(project, initialDate)?.attendees || [];
    const names = new Set([...attendees, ...previousAttendees, ...roles.map(([key]) => (project[key] || '').trim()).filter(Boolean)]);
    showForm(meeting ? 'Modifier le compte rendu' : 'Nouveau compte rendu', `
      <label>Date de réunion<input type="date" name="date" required value="${escape(initialDate)}"></label>
      ${meeting ? '' : '<p class="sub" data-weekly-copy-source aria-live="polite"></p>'}
      <div class="weekly-attendees">${checklist('attendees', 'Participants à la réunion', [...names].map(id => ({id})), attendees)}</div>
      ${problem ? meetingFields.map(([key, label]) => `<label>${label}${meetingFieldInput(key, label, problem[key], actors)}</label>`).join('') : ''}`, form => {
      const current = findProject(project.id);
      if (!current) throw new Error('Ce projet est introuvable.');
      const meetings = current.meetings ||= [];
      const date = form.get('date');
      if (!meeting) {
        const source = previousWeeklyMeeting(current, date);
        const record = {id: newId(), date, attendees: form.getAll('attendees'), ...copyMeetingContent(source)};
        meetings.push(record);
        try { save(); }
        catch (error) { meetings.pop(); throw error; }
        selectedMeetingId = record.id;
        return;
      }
      const record = meetings.find(item => item.id === meeting.id);
      const currentProblem = problemIn(record, problemId);
      if (!record || !currentProblem) throw new Error('Ce compte rendu est introuvable.');
      Object.assign(record, {date, attendees: form.getAll('attendees')});
      for (const [key] of meetingFields) currentProblem[key] = form.get(key).trim();
      save();
    });
    if (!meeting) {
      const dateInput = dialog.querySelector('[name="date"]');
      const sourceLabel = dialog.querySelector('[data-weekly-copy-source]');
      const updateSource = () => {
        const source = previousWeeklyMeeting(findProject(project.id) || project, dateInput.value);
        sourceLabel.textContent = source
          ? `Le contenu du compte rendu ${weekLabel(source.date)} sera repris.`
          : 'Aucun compte rendu des semaines précédentes. Le nouveau compte rendu sera vide.';
      };
      dateInput.addEventListener('input', updateSource);
      updateSource();
    }
    const attendeeField = dialog.querySelector('.weekly-attendees');
    const actorSelect = dialog.querySelector('select[name="actor"]');
    window.MoldCloud?.listActiveMembers?.().then(members => {
      if (!dialog.open || !attendeeField.isConnected) return;
      addActorOptions(actorSelect, members);
      const options = attendeeField.querySelector('.weekly-options');
      const query = searchText(attendeeField.querySelector('[data-weekly-filter]').value.trim());
      const additions = [];
      for (const member of members) {
        const name = member.display_name?.trim();
        if (!name || names.has(name)) continue;
        names.add(name);
        additions.push(checklistOption('attendees', name, name, false, !searchText(name).includes(query)));
      }
      if (additions.length) {
        options.querySelector('.sub')?.remove();
        options.insertAdjacentHTML('beforeend', additions.join(''));
      }
    }).catch(() => {});
  }

  function updateButton() {
    if (view !== 'reports') return;
    $('#mainAddBtn').hidden = !canEdit() || Boolean(selectedMeetingId);
    $('#mainAddBtn').textContent = findProject(selectedId) ? '＋ Nouveau compte rendu' : '＋ Nouveau projet à suivre';
  }

  meta.reports = ['Suivi hebdomadaire des projets', 'Avancement, problèmes et solutions des réunions', ''];
  reports = () => {
    const project = findProject(selectedId);
    const meeting = project?.meetings?.find(item => item.id === selectedMeetingId);
    if (meeting) return meetingDetail(meeting);
    return project ? detail(project) : overview();
  };
  const renderBase = render;
  render = () => {
    renderBase();
    updateButton();
    if (view === 'dashboard' || view === 'mine') content.insertAdjacentHTML('beforeend', personalWeeklyTopics());
    if (view === 'reports' && selectedMeetingId) loadMeetingPhotos();
  };
  window.addEventListener('toolmanager-role-ready', () => { if (['reports', 'dashboard', 'mine'].includes(view)) render(); });
  window.addEventListener('toolmanager-logged-out', () => {
    if (dialog.open) dialog.close();
    if (view === 'reports') render();
  });

  document.addEventListener('click', event => {
    const nav = event.target.closest('[data-view="reports"]');
    if (nav) { selectedId = null; selectedMeetingId = null; }
    if (view !== 'reports' || !event.target.closest('#mainAddBtn')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!canEdit() || selectedMeetingId) return;
    const project = findProject(selectedId);
    if (project) meetingForm(project); else projectForm();
  }, true);
  content.addEventListener('click', event => {
    const personalLink = event.target.closest('[data-weekly-from-dashboard]');
    if (personalLink && (view === 'dashboard' || view === 'mine')) {
      selectedId = personalLink.dataset.weeklyFromDashboard || null;
      selectedMeetingId = null;
      activePerimeter = '';
      view = 'reports';
      render();
      return;
    }
    if (view !== 'reports') return;
    if (event.target.closest('[data-weekly-export]')) { showWeeklyExport(); return; }
    const addPhotos = event.target.closest('[data-weekly-add-photos]');
    if (addPhotos) {
      const editor = content.querySelector('.weekly-cell-form [data-weekly-field-input]');
      if (editor) { editor.focus(); return; }
      addPhotos.closest('td')?.querySelector('[data-weekly-photo-input]')?.click();
      return;
    }
    const project = findProject(selectedId);
    const openMeeting = event.target.closest('[data-weekly-open-meeting]');
    if (openMeeting && project?.meetings?.some(meeting => meeting.id === openMeeting.dataset.weeklyOpenMeeting)) {
      selectedMeetingId = openMeeting.dataset.weeklyOpenMeeting;
      render();
      return;
    }
    if (event.target.closest('[data-weekly-back-meetings]')) {
      selectedMeetingId = null;
      render();
      return;
    }
    const perimeterButton = event.target.closest('[data-weekly-perimeter]');
    if (perimeterButton) {
      activePerimeter = perimeterButton.dataset.weeklyPerimeter;
      render();
      content.querySelector('[data-weekly-perimeter][aria-pressed="true"]')?.focus();
      return;
    }
    const open = event.target.closest('[data-weekly-open]');
    const editRow = event.target.closest('[data-weekly-edit-row]');
    if (editRow) {
      const record = findProject(editRow.dataset.weeklyEditRow);
      if (record && canEdit()) projectForm(record, true);
      return;
    }
    if (open) { selectedId = open.dataset.weeklyOpen; render(); }
    else if (event.target.closest('[data-weekly-back]')) { selectedId = null; render(); }
    else if (project && canEdit()) {
      if (event.target.closest('[data-weekly-add-problem]')) {
        const editor = content.querySelector('.weekly-cell-form [data-weekly-field-input]');
        if (editor) { editor.focus(); return; }
        const meeting = project.meetings?.find(item => item.id === selectedMeetingId);
        if (meeting) addProblem(project, meeting);
        return;
      }
      if (event.target.closest('[data-weekly-add-meeting]')) {
        meetingForm(project);
        return;
      }
      if (event.target.closest('[data-weekly-edit]')) projectForm(project);
      const button = event.target.closest('[data-weekly-meeting]');
      const meeting = project.meetings?.find(item => item.id === button?.dataset.weeklyMeeting);
      if (meeting) meetingForm(project, meeting, button.closest('[data-weekly-problem]')?.dataset.weeklyProblem);
    }
  });
  $('#globalSearch').addEventListener('input', () => {
    if (view === 'reports' && !findProject(selectedId)) render();
  });
  content.addEventListener('dblclick', event => {
    const cell = event.target.closest('[data-weekly-note]');
    if (cell && !event.target.closest('.weekly-cell-form, .weekly-photos, .weekly-add-photos')) startCellEdit(cell);
  });
  content.addEventListener('change', event => {
    if (view === 'reports' && event.target.matches('[data-weekly-photo-input]')) {
      uploadMeetingPhotos([...event.target.files], event.target.dataset.weeklyPhotoInput, event.target.closest('[data-weekly-problem]')?.dataset.weeklyProblem);
    }
  });
  content.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || !event.target.matches('[data-weekly-note]')) return;
    event.preventDefault();
    startCellEdit(event.target);
  });
  dialog.addEventListener('input', event => {
    if (!event.target.matches('[data-weekly-filter]')) return;
    const term = searchText(event.target.value.trim());
    event.target.parentElement.querySelectorAll('.weekly-options label').forEach(label => {
      label.hidden = !searchText(label.textContent).includes(term);
    });
  });
})();
