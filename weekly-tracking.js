(() => {
  const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
  const projects = () => data.weeklyTrackingProjects || [];
  const findProject = id => projects().find(project => project.id === id);
  const roles = [
    ['projectLead', 'Chef de projet', 'Définit les objectifs, coordonne les équipes et arbitre les décisions du projet.'],
    ['pilot', 'Pilote production', 'Coordonne les actions de production et suit les priorités et les échéances.'],
    ['support', 'Support technique', 'Analyse les causes et propose ou valide les solutions techniques.'],
    ['operator', 'Opérateur', 'Réalise les essais et remonte les constats du terrain.']
  ];
  const meetingFields = [
    ['issues', 'Problèmes'], ['description', 'Description'], ['progress', 'Avancement'],
    ['analysis', 'Analyse'], ['solutions', 'Solution'],
    ['comment', 'Commentaire']
  ];
  const progressOptions = ['Bloqué', 'En cours', 'Terminé'];
  const photoFields = new Map([
    ['description', 'photos'],
    ['analysis', 'analysisPhotos'], ['solutions', 'solutionPhotos']
  ]);
  const meetingColumns = [...meetingFields.slice(0, 5), ['actions', 'Actions et acteurs'], ...meetingFields.slice(5)];
  const problemKeys = [...meetingFields.map(([key]) => key), 'actions', 'action', 'actor', ...photoFields.values(), 'issuePhotos'];
  const actionsFor = problem => Array.isArray(problem?.actions) ? problem.actions
    : (problem?.action || problem?.actor) ? [{text: problem.action || '', actor: problem.actor || ''}] : [];
  const hasProblemContent = problem => problemKeys.some(key => Array.isArray(problem[key]) ? problem[key].length > 0 : Boolean(problem[key]));
  const pendingPhotoUploads = new Set();
  const photoTypes = ['image/jpeg', 'image/png', 'image/webp'];
  const perimeters = new Map([['viry', 'Périmètre Viry'], ['creil', 'Périmètre Creil']]);
  const exportGroups = [...perimeters, ['', 'À classer']];
  let selectedId = null;
  let selectedMeetingId = null;
  let selectedWeek = '';
  const collapsedProblems = new Map();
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
    .weekly-role-summary {padding:12px;border:1px solid #d9e5de;border-radius:10px;background:#f7faf8}
    .weekly-role-summary dl {margin:8px 0 0}
    .weekly-role-summary dd .sub {display:block;margin-top:4px}
    .weekly-relations {margin:0}
    .weekly-relations dd {display:flex;flex-wrap:wrap;gap:4px}
    .weekly-relations .relation-chip {max-width:100%;overflow-wrap:anywhere;text-align:left;white-space:normal}
    .weekly-expense-list {list-style:none;padding:0;margin:0;display:grid;gap:8px}
    .weekly-expense-list > li {display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:8px;padding:8px;border-top:1px solid #d9e5de}
    .weekly-expense-list .relation-chip {white-space:normal;overflow-wrap:anywhere;text-align:left}
    .weekly-timeline-scroll {overflow-x:auto;max-width:100%;margin-top:12px}
    .weekly-action-timeline {margin:0;border-collapse:separate;border-spacing:0;width:100%;table-layout:auto}
    .weekly-action-timeline :is(th,td) {padding:8px 10px;vertical-align:top;white-space:normal}
    .weekly-action-timeline th[scope=col]:not(:first-child) {min-width:135px;text-align:center;border-bottom:3px solid #155740;color:#11452f}
    .weekly-action-timeline th[scope=col]:last-child:not(:first-child)::after {content:' →'}
    .weekly-action-timeline th:first-child {position:sticky;left:0;z-index:1;min-width:110px;max-width:155px;background:#eef5f1;color:#11452f;overflow-wrap:anywhere}
    .weekly-action-timeline td {text-align:center;border-bottom:1px solid #d9e5de}
    .weekly-timeline-marker,.weekly-timeline-unplanned {overflow-wrap:anywhere}
    .weekly-timeline-marker summary {display:list-item;padding:6px 9px;border-radius:6px;background:#d9eee2;color:#11452f;cursor:pointer;font-weight:700}
    .weekly-timeline-marker .weekly-timeline-tasks {text-align:left}
    .weekly-timeline-unplanned {margin-top:12px;padding:8px 12px;border:1px solid #d9e5de;border-radius:8px;background:#fff}
    .weekly-timeline-unplanned summary {cursor:pointer;color:#11452f;font-weight:700}
    .weekly-timeline-tasks {margin:8px 0 0;padding-left:20px}
    .weekly-timeline-tasks li {white-space:pre-wrap;overflow-wrap:anywhere}
    .weekly-actor-role {display:block;margin-top:4px}
    .weekly-problem-actions {display:grid;justify-items:start;gap:6px}
    .weekly-problem-actions .weekly-remove-problem {color:#9b352e}
    .weekly-action-list {display:grid;gap:8px;margin:0 0 8px;padding-left:18px;min-width:150px}
    .weekly-action-list li::marker {font-weight:700;color:#155740}
    .weekly-action-list .weekly-actor-role {white-space:normal}
    .weekly-action-week {display:table;max-width:100%;margin-top:5px;padding:4px 8px;border:1px solid #a9ccba;border-radius:8px;background:#e1f1e8;color:#11452f;font-weight:700;line-height:1.35;white-space:normal}
    .weekly-action-week[data-unset] {border-color:#d6dfda;background:#f1f4f2;color:#43554c}
    .weekly-action-editor,.weekly-action-editor fieldset {display:grid;gap:8px}
    .weekly-action-editor fieldset {border:1px solid #d9e5de;border-radius:8px;padding:10px;min-width:0}
    .weekly-action-editor label {display:grid;gap:4px}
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
    .weekly-problem-heading {margin:0;color:#123e2f;font-size:clamp(22px,2.4vw,30px);line-height:1.2}
    .weekly-problem-section > .sub {margin:4px 0 10px}
    .weekly-meeting-table td[data-field-label="Problèmes"] {background:#eaf4ee}
    .weekly-meeting-table td[data-field-label="Problèmes"] > [data-weekly-note-text] {font-size:clamp(17px,1.4vw,21px);line-height:1.3;font-weight:750;color:#123e2f}
    @media (min-width:761px) { .weekly-meeting-table th:first-child {width:20%;min-width:180px} }
    .weekly-meeting-support {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr));gap:10px}
    .weekly-meeting-support > section {min-width:0;padding:10px}
    .weekly-meeting-support .card-head {margin:0 0 6px}
    .weekly-meeting-support h4 {margin:0 0 4px;font-size:14px}
    .weekly-meeting-support p {margin:4px 0}
    .weekly-meeting-support .weekly-fields {grid-template-columns:repeat(auto-fit,minmax(min(135px,100%),1fr));gap:8px}
    .weekly-meeting-support .weekly-action-timeline :is(th,td) {padding:5px 8px}
    .weekly-problem-toggle {display:block;margin-top:6px}
    .weekly-meeting-table td[data-weekly-problem-detail][inert] > * {display:none}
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
      .weekly-meeting-table td[data-weekly-problem-detail][inert] {display:none}
      .weekly-meeting-table td[data-field-label]::before {content:attr(data-field-label);display:block;margin-bottom:4px;font-weight:700;color:#155740}
      .weekly-meeting-note [data-weekly-note-text] {white-space:pre-wrap}
    }
  `;
  document.head.append(css);

  function linkedRecords(ids, records, action, labelFor = recordLabel) {
    return (ids || []).map(id => {
      const record = (records || []).find(item => String(item.id) === id);
      return record ? `<button type="button" class="relation-chip" data-${action}="${escape(id)}">${escape(labelFor(record))}</button>`
        : `<span class="sub">${escape(id)} · fiche introuvable</span>`;
    }).join(' ') || '—';
  }

  function recordLabel(record) {
    return [record.id, record.articleCode, record.name].filter(Boolean).join(' · ');
  }
  const repairLabel = repair => [repair.id, repair.issue].filter(Boolean).join(' · ');
  const purchaseLabel = purchase => [purchase.id, purchase.requestDescription || purchase.part, purchase.supplier].filter(Boolean).join(' · ');

  function subjectRelations(project, selectedOnly = false) {
    const groups = [
      ['Pièces associées', project.parts, data.parts, 'part-link'],
      ['Moules associés', project.moulds, data.moulds, 'mould-link'],
      ['Machines associées', project.machines, data.machines, 'machine-detail'],
      ['Pannes et réparations associées', project.repairs, data.repairs, 'repair-link', repairLabel],
      ['Achats associés', project.purchases, data.purchases, 'purchase-link', purchaseLabel]
    ].filter(([, ids]) => !selectedOnly || ids?.length);
    return groups.length ? `<dl class="weekly-fields weekly-relations">${groups.map(([label, ids, records, action, labelFor]) =>
      `<div><dt>${label}</dt><dd>${linkedRecords(ids, records, action, labelFor)}</dd></div>`).join('')}</dl>` : '';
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
  function parseActionWeek(value) {
    const week = String(value ?? '').trim().toUpperCase();
    if (!week) return '';
    if (!/^[1-9][0-9]{3}-W(0[1-9]|[1-4][0-9]|5[0-3])$/.test(week) || week > weekLabel(`${week.slice(0, 4)}-12-28`)) {
      throw new Error('Sélectionnez une semaine ISO valide.');
    }
    return week;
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
    const keys = problemKeys.filter(key => key !== 'issuePhotos');
    const copyProblem = problem => Object.fromEntries(keys.filter(key => Object.hasOwn(problem, key))
      .map(key => [key, structuredClone(problem[key])]));
    return {
      ...copyProblem(source),
      additionalProblems: (source.additionalProblems || []).map(problem => ({id: newId(), ...copyProblem(problem)}))
    };
  }
  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
  const searchText = value => String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

  function weekDates() {
    const weeks = new Map(Object.entries(data.weeklyTrackingWeeks || {}));
    for (const project of projects()) {
      for (const meeting of project.meetings || []) {
        const week = weekLabel(meeting.date);
        if (week !== '—' && !weeks.has(week)) weeks.set(week, meeting.date);
      }
    }
    return weeks;
  }

  function weekBounds(date) {
    const start = new Date(`${date}T00:00:00Z`);
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() || 7) - 1));
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 6);
    return [start, end].map(day => day.toISOString().slice(0, 10));
  }

  const shortDate = date => date.split('-').reverse().join('/');

  function weekSubjects(week) {
    return projects().flatMap(project => {
      const meeting = sortedMeetings(project).find(item => weekLabel(item.date) === week);
      return meeting ? [{project, meeting}] : [];
    }).map((entry, index) => ({...entry, number: index + 1}));
  }

  function editSubjectMeetingDate(project, meeting, week) {
    const [start, end] = weekBounds(meeting.date);
    showForm(`Modifier la date de réunion · ${escape(project.name)}`, `
      <label>Date de réunion<input type="date" name="date" required value="${escape(meeting.date)}" min="${start}" max="${end}"></label>
      <p class="sub">Semaine ${week} : du ${shortDate(start)} au ${shortDate(end)}.</p>`, form => {
      const date = form.get('date');
      if (weekLabel(date) !== week) throw new Error('Choisissez une date dans la semaine sélectionnée.');
      const current = findProject(project.id)?.meetings?.find(item => item.id === meeting.id);
      if (!current || weekLabel(current.date) !== week) throw new Error('Ce compte rendu n’est plus disponible dans cette semaine.');
      const previousDate = current.date;
      if (date === previousDate) return;
      current.date = date;
      try { save(); }
      catch (error) { current.date = previousDate; throw error; }
    }, {success: 'Date de réunion mise à jour'});
  }

  function addWeek() {
    showForm('Ajouter une semaine', `<label>Date dans la semaine<input type="date" name="date" required value="${today()}"></label>`, form => {
      const date = form.get('date');
      const week = weekLabel(date);
      if (week === '—') throw new Error('Sélectionnez une date valide.');
      if (!weekDates().has(week)) {
        const weeks = data.weeklyTrackingWeeks ||= {};
        weeks[week] = date;
        try { save(); }
        catch (error) { delete weeks[week]; throw error; }
      }
      selectedWeek = week;
      activePerimeter = '';
    }, {submitLabel: 'Ouvrir la semaine', success: ''});
  }

  function editWeek(week) {
    const initialDate = weekDates().get(week);
    if (!initialDate) return;
    showForm(`Modifier la semaine · ${week}`, `<label>Date dans la nouvelle semaine<input type="date" name="date" required value="${escape(initialDate)}"></label>
      <p class="sub" data-weekly-new-week aria-live="polite"></p><p class="sub">Tous les comptes rendus de cette semaine seront déplacés en conservant leur jour de la semaine.</p>`, form => {
      const date = form.get('date');
      const targetWeek = weekLabel(date);
      if (targetWeek === '—') throw new Error('Sélectionnez une date valide.');
      if (targetWeek === week) return;
      const dates = weekDates();
      const sourceDate = dates.get(week);
      if (!sourceDate) throw new Error('La semaine d’origine est introuvable.');
      if (dates.has(targetWeek)) throw new Error(`La semaine ${targetWeek} existe déjà. Sélectionnez une autre semaine.`);

      const sourceMonday = Date.parse(`${weekBounds(sourceDate)[0]}T00:00:00Z`);
      const targetMonday = Date.parse(`${weekBounds(date)[0]}T00:00:00Z`);
      const offset = targetMonday - sourceMonday;
      const meetings = projects().flatMap(project => project.meetings || []).filter(meeting => weekLabel(meeting.date) === week);
      const oldDates = meetings.map(meeting => meeting.date);
      const previousWeeks = data.weeklyTrackingWeeks;
      const weeks = {...previousWeeks, [targetWeek]: date};
      delete weeks[week];
      meetings.forEach((meeting, index) => {
        meeting.date = new Date(Date.parse(`${oldDates[index]}T00:00:00Z`) + offset).toISOString().slice(0, 10);
      });
      data.weeklyTrackingWeeks = weeks;
      try { save(); }
      catch (error) {
        meetings.forEach((meeting, index) => { meeting.date = oldDates[index]; });
        data.weeklyTrackingWeeks = previousWeeks;
        throw error;
      }
    });
    const input = dialog.querySelector('[name="date"]');
    const preview = dialog.querySelector('[data-weekly-new-week]');
    const updatePreview = () => { preview.textContent = `Semaine sélectionnée · ${weekLabel(input.value)}`; };
    input.addEventListener('input', updatePreview);
    updatePreview();
  }

  function addWeekSubject() {
    const week = selectedWeek;
    const date = weekDates().get(week);
    if (!date) return;
    const linked = new Set(weekSubjects(week).map(({project}) => project.id));
    const available = projects().filter(project => !linked.has(project.id));
    let next;
    showForm(`Ajouter un sujet · ${week}`, `<label>Sujet<select name="subject" required><option value="new">Créer un nouveau sujet</option>${available.map(project => `<option value="${escape(project.id)}">${escape(project.name)} · ${perimeters.get(project.perimeter) || 'À classer'}</option>`).join('')}</select></label>`, form => {
      const subject = form.get('subject');
      if (subject === 'new') { next = () => projectForm(null, false, date); return; }
      const project = findProject(subject);
      if (!project || weekSubjects(week).some(item => item.project.id === subject)) throw new Error('Ce sujet ne peut pas être ajouté à la semaine.');
      next = () => meetingForm(project, null, '', date);
    }, {submitLabel: 'Continuer', success: '', afterSave: () => next?.()});
  }

  function overview() {
    const query = searchText($('#globalSearch').value.trim());
    const matchesProject = project => (!activePerimeter || project.perimeter === activePerimeter) && (searchText(selectedWeek) === query || searchText([
      project.name, ...roles.map(([key]) => project[key]), ...(project.parts || []), ...(project.moulds || []), ...(project.machines || [])
    ].join(' ')).includes(query));
    const navigation = `<nav class="weekly-perimeters" aria-label="Filtrer par périmètre">${[['', 'Tous les périmètres'], ...perimeters].map(([key, label]) =>
      `<button type="button" data-weekly-perimeter="${key}" aria-pressed="${key === activePerimeter}">${label}</button>`).join('')}</nav>`;
    const toolbar = `<div class="card weekly-overview-toolbar">${navigation}<button type="button" class="weekly-export-button" data-weekly-export aria-label="Exporter le compte rendu hebdomadaire en PDF"><span aria-hidden="true">PDF</span> Exporter le compte rendu</button></div>`;
    if (!selectedWeek) {
      const rows = [...weekDates()].sort(([a], [b]) => b.localeCompare(a)).map(([week, date]) => {
        const subjects = weekSubjects(week);
        const matching = subjects.filter(({project}) => matchesProject(project));
        if ((query || activePerimeter) && !matching.length && (activePerimeter || !searchText(week).includes(query))) return '';
        const [start, end] = weekBounds(date);
        return `<tr role="row"><td role="cell"><button type="button" class="relation-link weekly-project-link" data-weekly-open-week="${week}">${week}</button></td><td role="cell" data-label="Du lundi au dimanche">${shortDate(start)} au ${shortDate(end)}</td><td role="cell" data-label="Sujets">${query || activePerimeter ? matching.length : subjects.length}</td>${canEdit() ? `<td role="cell"><button type="button" class="relation-link" data-weekly-edit-week="${week}" aria-label="Modifier la semaine ${week}">Modifier</button></td>` : ''}</tr>`;
      }).join('');
      return `<div class="weekly-stack weekly-overview">${toolbar}<section class="card weekly-subject-card">${rows ? `<div class="table-wrap"><table class="weekly-subject-table" role="table" aria-label="Semaines suivies"><thead><tr><th>Semaine</th><th>Du lundi au dimanche</th><th>Sujets</th>${canEdit() ? '<th>Actions</th>' : ''}</tr></thead><tbody role="rowgroup">${rows}</tbody></table></div>` : '<p class="empty">Aucune semaine à afficher.</p>'}</section></div>`;
    }
    const matches = weekSubjects(selectedWeek).filter(({project}) => matchesProject(project));
    const weekHeader = `<div><button type="button" class="back-btn" data-weekly-back-weeks>← Retour aux semaines</button></div><div class="card weekly-overview-toolbar"><h3>Sujets · ${selectedWeek}</h3>${canEdit() ? '<button type="button" class="weekly-export-button" data-weekly-add-subject>＋ Ajouter un sujet</button>' : ''}</div>`;
    if (!matches.length) {
      const message = query ? 'Aucun sujet ne correspond à la recherche.' : activePerimeter ? 'Aucun sujet dans ce périmètre.' : 'Aucun sujet pour cette semaine.';
      return `<div class="weekly-stack weekly-overview">${weekHeader}${toolbar}<section class="card"><p class="empty">${message}</p></section></div>`;
    }
    return `<div class="weekly-stack weekly-overview">${weekHeader}${toolbar}<section class="card weekly-subject-card"><div class="table-wrap"><table class="weekly-subject-table" role="table" aria-label="Sujets suivis">
      <thead><tr><th>Sujet</th><th>Intervenants</th><th>Réunion</th><th>Avancement</th>${canEdit() ? '<th>Actions</th>' : ''}</tr></thead>
      <tbody role="rowgroup">${matches.map(({project, meeting: latest, number}) => {
        const tone = new Map([['Bloqué', 'blocked'], ['En cours', 'active'], ['Terminé', 'done']]).get(latest?.progress) || '';
        const participants = [...new Set(roles.map(([key]) => (project[key] || '').trim()).filter(Boolean))];
        return `<tr role="row"><td role="cell"><button type="button" class="relation-link weekly-project-link" data-weekly-open="${escape(project.id)}">${number}. ${escape(project.name)}</button>${activePerimeter ? '' : `<span class="sub weekly-perimeter-label">${perimeters.get(project.perimeter) || 'À classer'}</span>`}</td>
          <td role="cell" data-label="Intervenants"><div class="weekly-participants">${participants.map(name => `<span>${escape(name)}</span>`).join('') || '—'}</div></td>
          <td role="cell" data-label="Réunion">${canEdit() ? `<button type="button" class="relation-link" data-weekly-edit-date="${escape(project.id)}" aria-label="Modifier la date de réunion de ${escape(project.name)} (${escape(meetingLabel(latest))})">${escape(meetingLabel(latest))}</button>` : escape(meetingLabel(latest))}</td>
          <td role="cell" data-label="Avancement">${latest?.progress ? `<span class="weekly-status" data-tone="${tone}">${escape(latest.progress)}</span>` : '—'}</td>
          ${canEdit() ? `<td role="cell"><button type="button" class="relation-link" data-weekly-edit-row="${escape(project.id)}" aria-label="Modifier le projet ${escape(project.name)}">Modifier</button></td>` : ''}</tr>`;
      }).join('')}</tbody></table></div></section></div>`;
  }

  function personalWeeklyTopics() {
    const name = currentMemberName;
    const matches = projects().filter(project => roles.some(([key]) => isSamePerson(project[key], name)) ||
      (project.meetings || []).some(meeting => isSamePerson(meeting.attendees, name) ||
        [meeting, ...(meeting.additionalProblems || [])].some(problem => actionsFor(problem).some(action => isSamePerson(action.actor, name)))));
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
          fields: meetingColumns.filter(([key]) => key !== 'issues').map(([key, label]) => ({
            label, value: key === 'actions' ? actionsFor(problem).map((action, index) => `${index + 1}. ${action.text || '—'} · Acteur : ${action.actor || 'Non attribué'}${action.targetWeek ? ` · Semaine cible : ${action.targetWeek}` : ''}`).join('\n') : problem[key] ? fieldDisplay(problem, key) : '',
            photos: (problem[photoFields.get(key)] || []).filter(photo => photo.path)
          }))
        })).filter(problem => problem.title || problem.fields.some(field => field.value || field.photos.length));
        group.meetings.push({subject: project.name, date: meetingLabel(meeting), attendees: meeting.attendees || [], problems});
      }
    }
    return {week, groups};
  }

  function showWeeklyExport() {
    const datesByWeek = weekDates();
    const todayDate = today();
    if (!datesByWeek.has(weekLabel(todayDate))) datesByWeek.set(weekLabel(todayDate), todayDate);
    const choices = [...datesByWeek.keys()].sort().reverse().map(week => {
      const [start, end] = weekBounds(datesByWeek.get(week));
      return `<option value="${week}"${selectedWeek === week ? ' selected' : ''}>${week} · ${shortDate(start)} au ${shortDate(end)}</option>`;
    }).join('');
    showForm('Exporter le compte rendu hebdomadaire', `<label>Semaine à exporter<select name="week" required>${choices}</select></label>`, async form => {
      const week = form.get('week');
      if (!datesByWeek.has(week)) throw new Error('Sélectionnez une semaine.');
      await window.WeeklyReportPdf.download(exportReport(week), path => window.MoldCloud?.pannePhotoUrl?.(path));
    }, {readOnly: true, submitLabel: 'Télécharger le PDF', success: 'PDF téléchargé'});
  }

  const expenseCurrency = new Intl.NumberFormat('fr-FR', {style: 'currency', currency: 'EUR'});
  const expenseMoney = cents => expenseCurrency.format(cents / 100);

  function expenseSection(project) {
    const expenses = project.expenses || [];
    const total = expenses.reduce((sum, expense) => sum + expense.amountCents, 0);
    const editable = canEdit();
    return `<section class="weekly-role-summary" aria-label="Dépenses du projet"><div class="card-head"><div><h4>Dépenses du projet</h4>
      <span class="sub">Total saisi : <strong>${expenseMoney(total)}</strong> · Hors montants des achats liés</span></div>
      ${editable ? '<button type="button" class="link-btn" data-weekly-expense>＋ Ajouter une dépense</button>' : ''}</div>
      ${expenses.length ? `<ul class="weekly-expense-list">${expenses.map(expense => `<li><div><strong>${escape(expense.label || 'Dépense')} · ${expenseMoney(expense.amountCents)}</strong>
        ${expense.purchases?.length ? `<div>${linkedRecords(expense.purchases, data.purchases, 'purchase-link', purchaseLabel)}</div>` : ''}</div>
        ${editable ? `<button type="button" class="relation-link" data-weekly-expense="${escape(expense.id)}">Modifier</button>` : ''}</li>`).join('')}</ul>` : '<p class="sub">Aucune dépense enregistrée.</p>'}</section>`;
  }

  function expenseForm(project, expenseId) {
    const existing = (project.expenses || []).find(expense => expense.id === expenseId);
    if (expenseId && !existing) return;
    showForm(existing ? 'Modifier la dépense' : 'Ajouter une dépense', `
      <label>Intitulé (facultatif)<input name="label" maxlength="160" value="${escape(existing?.label)}"></label>
      <label>Montant (€)<input name="amount" type="number" min="0.01" max="999999999.99" step="0.01" required value="${existing ? (existing.amountCents / 100).toFixed(2) : ''}"></label>
      ${checklist('purchases', 'Achats associés à la dépense', data.purchases, existing?.purchases, purchaseLabel)}`, fields => {
      const amount = String(fields.get('amount') || '').trim().replace(',', '.');
      if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) throw new Error('Saisissez un montant positif avec deux décimales au maximum.');
      const current = findProject(project.id);
      if (!current) throw new Error('Ce sujet est introuvable.');
      const previous = current.expenses;
      const expenses = [...(previous || [])];
      const index = expenses.findIndex(expense => expense.id === expenseId);
      if (expenseId && index < 0) throw new Error('Cette dépense est introuvable.');
      const record = {id: expenseId || newId(), label: String(fields.get('label') || '').trim(),
        amountCents: Math.round(Number(amount) * 100), purchases: fields.getAll('purchases')};
      if (index < 0) expenses.push(record);
      else expenses[index] = record;
      current.expenses = expenses;
      try { save(); }
      catch (error) { current.expenses = previous; throw error; }
    });
  }

  function detail(project) {
    return `<div class="weekly-stack">
      <div><button type="button" class="back-btn" data-weekly-back>← ${selectedWeek ? 'Retour aux sujets' : 'Retour aux semaines'}</button></div>
      <section class="card"><div class="card-head"><h3>${escape(project.name)}</h3>${canEdit() ? '<button type="button" class="relation-link" data-weekly-edit>Modifier le projet</button>' : ''}</div>
        <p class="sub">${perimeters.get(project.perimeter) || 'Périmètre à renseigner'}</p>
        ${roleSummary(project)}
        ${subjectRelations(project)}
        ${expenseSection(project)}
      </section>
      <section class="card weekly-stack"><div class="card-head"><h3>Comptes rendus de réunion</h3>${canEdit() ? '<button type="button" class="primary-btn" data-weekly-add-meeting>＋ Ajouter un compte rendu</button>' : ''}</div>
        ${meetingTable(project)}
      </section></div>`;
  }

  function roleSummary(project) {
    return `<section class="weekly-role-summary" aria-label="Rôles et responsabilités"><div class="card-head"><h4>Rôles et responsabilités</h4>${canEdit() ? '<button type="button" class="link-btn" data-weekly-edit>Modifier les rôles</button>' : ''}</div>
      <dl class="weekly-fields">${roles.map(([key, label, defaultWork]) => `<div><dt>${label}</dt><dd>${escape(project[key] || 'Non attribué')}<span class="sub">${escape(project.roleResponsibilities?.[key] || defaultWork)}</span></dd></div>`).join('')}</dl></section>`;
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

  function actionTimeline(problems) {
    const weeks = new Map();
    for (const problem of problems) {
      for (const action of actionsFor(problem)) {
        const week = action.targetWeek || '';
        const actor = action.actor?.trim() || 'Non attribué';
        if (!weeks.has(week)) weeks.set(week, new Map());
        const people = weeks.get(week);
        if (!people.has(actor)) people.set(actor, []);
        people.get(actor).push([action.text, problem.issues]);
      }
    }
    if (!weeks.size) return '';
    const orderedWeeks = [...weeks.keys()].filter(Boolean).sort();
    const actors = [...new Set(orderedWeeks.flatMap(week => [...weeks.get(week).keys()]))];
    const unplanned = weeks.get('');
    const taskList = tasks => `<ul class="weekly-timeline-tasks">${tasks.map(([task, issue]) =>
      `<li>${escape(task || 'Action à préciser')}${issue ? ` <span class="sub">· ${escape(issue)}</span>` : ''}</li>`).join('')}</ul>`;
    const timeline = orderedWeeks.length ? `<p class="sub">Semaines planifiées, de gauche à droite. Cliquez sur un repère pour afficher les actions.</p>
      <div class="weekly-timeline-scroll" tabindex="0" role="region" aria-label="Frise des semaines planifiées"><table class="weekly-action-timeline" aria-label="Actions par acteur et semaine">
      <thead><tr><th scope="col">Acteur</th>${orderedWeeks.map(week => `<th scope="col">${escape(week)}</th>`).join('')}</tr></thead>
      <tbody>${actors.map(actor => `<tr><th scope="row">${escape(actor)}</th>${orderedWeeks.map(week => {
        const tasks = weeks.get(week).get(actor);
        return `<td>${tasks ? `<details class="weekly-timeline-marker"><summary aria-label="${escape(`${actor} · ${week} · ${tasks.length} action(s)`)}">${tasks.length} action${tasks.length > 1 ? 's' : ''}</summary>${taskList(tasks)}</details>` : ''}</td>`;
      }).join('')}</tr>`).join('')}</tbody></table></div>` : '';
    return `<section class="weekly-role-summary" aria-label="Planning des actions"><h4>Planning des actions</h4>${timeline}
      ${unplanned ? `<details class="weekly-timeline-unplanned"><summary>Actions non planifiées</summary>${[...unplanned].map(([actor, tasks]) => `<div><strong>${escape(actor)}</strong>${taskList(tasks)}</div>`).join('')}</details>` : ''}</section>`;
  }

  function meetingDetail(project, meeting) {
    const editable = canEdit();
    const additional = meeting.additionalProblems || [];
    const problems = hasProblemContent(meeting) ? [meeting, ...additional] : additional;
    const relations = subjectRelations(project, true);
    return `<div class="weekly-stack"><div><button type="button" class="back-btn" data-weekly-back-meetings>← Retour aux sujets</button></div>
      <section class="card weekly-stack"><div class="card-head"><div><h3>${escape(project.name)} · ${weekLabel(meeting.date)}</h3><button type="button" class="link-btn" data-weekly-history>Fiche et historique du sujet →</button></div></div>
      <section class="weekly-problem-section" aria-labelledby="weekly-problem-heading">
      <div class="card-head"><h4 class="weekly-problem-heading" id="weekly-problem-heading">Problèmes</h4>${editable ? '<button type="button" class="primary-btn" data-weekly-add-problem>＋ Ajouter un problème</button>' : ''}</div>
      ${editable ? '<p class="sub">Double-cliquez sur une cellule ou appuyez sur Entrée pour la modifier.</p>' : ''}
      <div class="table-wrap"><table class="weekly-meeting-table" role="table" aria-label="Comptes rendus de réunion">
        <thead><tr>${meetingColumns.map(([, label]) => `<th scope="col">${label}</th>`).join('')}${editable ? '<th scope="col">Édition</th>' : ''}</tr></thead>
        <tbody role="rowgroup">${problems.map(problem => {
          const problemId = problem === meeting ? '' : escape(problem.id);
          const collapsed = collapsedProblems.get(meeting.id)?.has(problem === meeting ? '' : problem.id) || false;
          const detail = ` data-weekly-problem-detail${collapsed ? ' inert' : ''}`;
          return `<tr role="row" data-weekly-problem="${problemId}">
            ${meetingColumns.map(([key, label]) => key === 'actions' ? `<td role="cell" data-field-label="${label}"${detail}><div>${actionCell(problem, project, editable)}</div></td>` : `<td role="cell" data-field-label="${label}" class="weekly-meeting-note"${key === 'issues' || key === 'progress' ? '' : detail}${editable ? ` tabindex="0" title="Modifier · ${label}" data-weekly-note="${key}" data-meeting-id="${escape(meeting.id)}"` : ''}><div data-weekly-note-text>${escape(fieldDisplay(problem, key))}</div>${key === 'issues' ? `<button type="button" class="relation-link weekly-problem-toggle" data-weekly-toggle-problem aria-expanded="${!collapsed}">${collapsed ? '▸ Déplier' : '▾ Replier'}</button>` : ''}${photoFields.has(key) ? meetingPhotos(meeting, problem, key) : ''}</td>`).join('')}
            ${editable ? `<td role="cell"${detail}><div class="weekly-problem-actions"><button type="button" class="relation-link" data-weekly-meeting="${escape(meeting.id)}">Modifier</button>${problemId || hasProblemContent(problem) ? '<button type="button" class="relation-link weekly-remove-problem" data-weekly-remove-problem>Supprimer</button>' : ''}</div></td>` : ''}</tr>`;
        }).join('') || `<tr><td colspan="${meetingColumns.length + Number(editable)}">Aucun problème renseigné.${editable ? ` <button type="button" class="link-btn" data-weekly-meeting="${escape(meeting.id)}">Modifier la réunion</button>` : ''}</td></tr>`}</tbody>
      </table></div></section>
      <div class="weekly-meeting-support">${roleSummary(project)}
      ${relations ? `<section class="weekly-role-summary" aria-label="Fiches associées"><h4>Fiches associées</h4>${relations}</section>` : ''}
      ${actionTimeline(problems)}${expenseSection(project)}</div></section></div>`;
  }

  const problemIn = (meeting, problemId) => problemId ? meeting?.additionalProblems?.find(problem => problem.id === problemId) : meeting;

  function removeProblem(project, meetingId, problemId) {
    if (!canEdit()) return;
    if (pendingPhotoUploads.has(meetingId)) { toast('Attendez la fin de l’importation des images.'); return; }
    const editor = content.querySelector('.weekly-cell-form [data-weekly-field-input]');
    if (editor) { editor.focus(); toast('Enregistrez ou annulez la modification en cours.'); return; }
    const meetings = project.meetings || [];
    const index = meetings.findIndex(meeting => meeting.id === meetingId);
    const original = meetings[index];
    const problem = problemIn(original, problemId);
    if (!problem) return;
    if (!confirm(`Supprimer le problème « ${problem.issues || 'Sans intitulé'} » de ce compte rendu ?`)) return;

    const additional = original.additionalProblems || [];
    const updated = {...original, additionalProblems: additional.filter(item => item.id !== problemId)};
    if (!problemId) {
      const [first, ...remaining] = additional;
      for (const key of problemKeys) {
        delete updated[key];
        if (first && Object.hasOwn(first, key)) updated[key] = first[key];
      }
      updated.additionalProblems = remaining;
    }
    meetings[index] = updated;
    try { save(); }
    catch (error) { meetings[index] = original; toast(error.message); return; }
    render();
    toast('Problème supprimé');
  }

  function addProblem(project, meeting) {
    showForm('Ajouter un problème', '<label>Problème<input name="issues" required></label>', form => {
      const issues = form.get('issues').trim();
      if (!issues) throw new Error('Renseignez le problème.');
      const current = findProject(project.id)?.meetings?.find(item => item.id === meeting.id);
      if (!current) throw new Error('Ce compte rendu est introuvable.');
      if (!hasProblemContent(current) && !current.additionalProblems?.length) {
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
    return meeting?.[key] || '—';
  }

  function actionWeekSelect(date, selected = '') {
    const currentYear = Number(weekLabel(today()).slice(0, 4));
    const meetingYear = Number(weekLabel(date).slice(0, 4)) || currentYear;
    const years = new Set([currentYear - 1, currentYear, currentYear + 1, currentYear + 2, meetingYear, meetingYear + 1]);
    if (/^[1-9][0-9]{3}-W[0-9]{2}$/.test(selected)) years.add(Number(selected.slice(0, 4)));
    const groups = [...years].filter(year => year >= 1000 && year <= 9999).sort((a, b) => a - b).map(year => {
      const count = Number(weekLabel(`${year}-12-28`).slice(-2));
      const options = Array.from({length: count}, (_, i) => {
        const week = `${year}-W${String(i + 1).padStart(2, '0')}`;
        return `<option value="${week}"${week === selected ? ' selected' : ''}>${week}</option>`;
      }).join('');
      return `<optgroup label="${year}">${options}</optgroup>`;
    }).join('');
    return `<select name="actionWeek"><option value="">Non définie</option>${groups}</select>`;
  }

  function actionCell(problem, project, editable) {
    const actions = actionsFor(problem);
    const items = actions.map(action => {
      const name = searchText((action.actor || '').trim());
      const assigned = name ? roles.filter(([key]) => name === searchText((project[key] || '').trim())).map(([, label]) => label) : [];
      return `<li>${escape(action.text || '—')}<span class="sub weekly-actor-role">${escape(action.actor || 'Non attribué')}${assigned.length ? ` · ${assigned.join(' · ')}` : ''}</span><span class="weekly-action-week"${action.targetWeek ? '' : ' data-unset'}>Semaine cible : ${escape(action.targetWeek || 'Non définie')}</span></li>`;
    }).join('');
    return `${items ? `<ol class="weekly-action-list">${items}</ol>` : ''}${editable ? `<button type="button" class="relation-link" data-weekly-edit-actions>${items ? 'Modifier les actions' : '＋ Ajouter une action'}</button>` : items ? '' : '—'}`;
  }

  function editActions(project, meeting, problemId) {
    const problem = problemIn(meeting, problemId);
    if (!problem) return;
    const previous = actionsFor(problem);
    let directory = [];
    const actors = [...new Set([...actorChoices(project, meeting), ...previous.map(action => action.actor).filter(Boolean)])];
    const rowHtml = (action = {}) => `<fieldset data-weekly-action-row><legend></legend><label>Action<textarea name="actionText">${escape(action.text)}</textarea></label><label>Acteur${meetingFieldInput('actor', 'Acteur', action.actor, actors)}</label><label>Semaine cible${actionWeekSelect(meeting.date, action.targetWeek)}</label><button type="button" class="link-btn" data-weekly-remove-action>Retirer cette action</button></fieldset>`;
    showForm('Actions et acteurs', `<div class="weekly-action-editor">${(previous.length ? previous : [{}]).map(rowHtml).join('')}</div><div><button type="button" class="link-btn" data-weekly-add-action>＋ Ajouter une action</button></div>`, form => {
      const texts = form.getAll('actionText');
      const people = form.getAll('actor');
      const weeks = form.getAll('actionWeek');
      const actions = texts.map((text, index) => ({
        text: text.trim(), actor: (people[index] || '').trim(), targetWeek: parseActionWeek(weeks[index])
      }));
      if (actions.some(action => action.targetWeek && !action.text && !action.actor)) throw new Error('Ajoutez un intitulé ou un acteur à chaque action ayant une semaine cible.');
      const filledActions = actions.filter(action => action.text || action.actor);
      const current = problemIn(findProject(project.id)?.meetings?.find(item => item.id === meeting.id), problemId);
      if (!current) throw new Error('Ce problème est introuvable.');
      if (pendingPhotoUploads.has(meeting.id)) throw new Error('Réessayez après l’importation des images.');
      const snapshot = [current.actions, current.action, current.actor];
      current.actions = filledActions;
      current.action = filledActions[0]?.text || '';
      current.actor = filledActions[0]?.actor || '';
      try { save(); }
      catch (error) { [current.actions, current.action, current.actor] = snapshot; throw error; }
    });
    const editor = dialog.querySelector('.weekly-action-editor');
    const renumber = () => editor.querySelectorAll('legend').forEach((legend, index) => { legend.textContent = `Action ${index + 1}`; });
    renumber();
    dialog.querySelector('[data-weekly-add-action]').onclick = () => {
      editor.insertAdjacentHTML('beforeend', rowHtml());
      addActorOptions(editor.lastElementChild.querySelector('select[name="actor"]'), directory);
      renumber();
      editor.lastElementChild.querySelector('textarea').focus();
    };
    editor.addEventListener('click', event => {
      const remove = event.target.closest('[data-weekly-remove-action]');
      if (remove) { remove.closest('[data-weekly-action-row]').remove(); renumber(); }
    });
    window.MoldCloud?.listActiveMembers?.().then(members => {
      directory = members;
      editor.querySelectorAll('select[name="actor"]').forEach(select => addActorOptions(select, directory));
    }).catch(() => {});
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
    text.innerHTML = `<form class="weekly-cell-form">${meetingFieldInput(key, field[1], problem[key])}
      <div class="weekly-actions"><button type="button" class="back-btn">Annuler</button><button type="submit" class="primary-btn">Enregistrer</button></div></form>`;
    const form = text.querySelector('form');
    const input = form.querySelector('[data-weekly-field-input]');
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

  function showForm(title, body, commit, {readOnly = false, submitLabel = 'Enregistrer', success = 'Enregistrement effectué', afterSave} = {}) {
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
        if (success) toast(success);
        afterSave?.();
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

  function checklist(key, title, records, selected = [], labelFor = recordLabel) {
    const options = (records || []).map(record => [String(record.id), labelFor(record)]);
    const existing = new Set(options.map(([id]) => id));
    for (const id of selected) if (!existing.has(id)) options.push([id, `${id} · fiche introuvable`]);
    return `<fieldset><legend>${title}</legend><input type="search" aria-label="Filtrer · ${title}" data-weekly-filter placeholder="Filtrer par référence ou nom">
      <div class="weekly-options">${options.map(([id, label]) => checklistOption(key, id, label, selected.includes(id))).join('') || '<span class="sub">Aucune fiche disponible.</span>'}</div></fieldset>`;
  }

  function projectForm(project, returnToList = false, weekDate) {
    const perimeter = project ? project.perimeter : activePerimeter;
    showForm(project ? 'Modifier le sujet' : 'Nouveau sujet', `
      <label>Intitulé du sujet<input name="name" required maxlength="180" value="${escape(project?.name)}"></label>
      <label>Périmètre<select name="perimeter" required><option value="">Sélectionner un périmètre</option>${[...perimeters].map(([key, label]) =>
        `<option value="${key}" ${key === perimeter ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      <div class="weekly-fields">${roles.map(([key, label, defaultWork]) => `<fieldset><legend>${label}</legend><label>Nom<input name="${key}" list="weekly-members" maxlength="120" value="${escape(project?.[key])}"></label><label>Responsabilité<input name="responsibility-${key}" maxlength="240" placeholder="${escape(defaultWork)}" value="${escape(project?.roleResponsibilities?.[key])}"></label></fieldset>`).join('')}</div>
      <datalist id="weekly-members"></datalist><div class="weekly-fields">
      ${checklist('parts', 'Pièces associées', data.parts, project?.parts)}
      ${checklist('moulds', 'Moules associés', data.moulds, project?.moulds)}
      ${checklist('machines', 'Machines associées', data.machines, project?.machines)}
      ${checklist('repairs', 'Pannes et réparations associées', data.repairs, project?.repairs, repairLabel)}
      ${checklist('purchases', 'Achats associés', data.purchases, project?.purchases, purchaseLabel)}</div>`, fields => {
      const name = fields.get('name').trim();
      if (!name) throw new Error('Renseignez le nom du projet.');
      const perimeter = fields.get('perimeter');
      if (!perimeters.has(perimeter)) throw new Error('Sélectionnez un périmètre.');
      const current = project ? findProject(project.id) : null;
      if (project && !current) throw new Error('Ce projet est introuvable.');
      const record = current || {id: newId(), meetings: []};
      Object.assign(record, {
        name, perimeter, parts: fields.getAll('parts'), moulds: fields.getAll('moulds'), machines: fields.getAll('machines'),
        repairs: fields.getAll('repairs'), purchases: fields.getAll('purchases')
      });
      for (const [key] of roles) record[key] = fields.get(key).trim();
      record.roleResponsibilities = Object.fromEntries(roles.map(([key]) => [key, fields.get(`responsibility-${key}`).trim()]).filter(([, work]) => work));
      if (!current && weekDate) record.meetings.push({id: newId(), date: weekDate, attendees: []});
      const records = data.weeklyTrackingProjects ||= [];
      if (!current) records.push(record);
      try { save(); }
      catch (error) { if (!current) records.pop(); throw error; }
      if (activePerimeter) activePerimeter = perimeter;
      selectedId = returnToList || weekDate ? null : record.id;
    });
    const members = dialog.querySelector('#weekly-members');
    window.MoldCloud?.listActiveMembers?.().then(items => {
      members.innerHTML = items.map(member => `<option value="${escape(member.display_name)}"></option>`).join('');
    }).catch(() => {});
  }

  function meetingForm(project, meeting, problemId, weekDate) {
    const problem = problemIn(meeting, problemId);
    const initialDate = meeting?.date || weekDate || defaultMeetingDate(project);
    const dateRange = weekDate ? weekBounds(weekDate) : [];
    const dateLimits = dateRange.length ? ` min="${dateRange[0]}" max="${dateRange[1]}"` : '';
    const attendees = meeting?.attendees || [];
    const previousAttendees = meeting ? [] : previousWeeklyMeeting(project, initialDate)?.attendees || [];
    const names = new Set([...attendees, ...previousAttendees, ...roles.map(([key]) => (project[key] || '').trim()).filter(Boolean)]);
    showForm(meeting ? 'Modifier le compte rendu' : 'Nouveau compte rendu', `
      <label>Date de réunion<input type="date" name="date" required value="${escape(initialDate)}"${dateLimits}></label>
      ${meeting ? '' : '<p class="sub" data-weekly-copy-source aria-live="polite"></p>'}
      <div class="weekly-attendees">${checklist('attendees', 'Participants à la réunion', [...names].map(id => ({id})), attendees)}</div>
      ${problem ? meetingFields.map(([key, label]) => `<label>${label}${meetingFieldInput(key, label, problem[key])}</label>`).join('') : ''}`, form => {
      const current = findProject(project.id);
      if (!current) throw new Error('Ce projet est introuvable.');
      const meetings = current.meetings ||= [];
      const date = form.get('date');
      if (!meeting) {
        if (weekDate && weekLabel(date) !== weekLabel(weekDate)) throw new Error('Choisissez une date dans la semaine sélectionnée.');
        if (weekDate && meetings.some(item => weekLabel(item.date) === weekLabel(weekDate))) throw new Error('Ce sujet est déjà présent dans cette semaine.');
        const source = previousWeeklyMeeting(current, date);
        const record = {id: newId(), date, attendees: form.getAll('attendees'), ...copyMeetingContent(source)};
        meetings.push(record);
        try { save(); }
        catch (error) { meetings.pop(); throw error; }
        if (!weekDate) {
          selectedMeetingId = record.id;
          selectedWeek = weekLabel(date);
        }
        return;
      }
      const record = meetings.find(item => item.id === meeting.id);
      const currentProblem = problemIn(record, problemId);
      if (!record || !currentProblem) throw new Error('Ce compte rendu est introuvable.');
      Object.assign(record, {date, attendees: form.getAll('attendees')});
      for (const [key] of meetingFields) currentProblem[key] = form.get(key).trim();
      save();
      selectedWeek = weekLabel(date);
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
    window.MoldCloud?.listActiveMembers?.().then(members => {
      if (!dialog.open || !attendeeField.isConnected) return;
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
    $('#mainAddBtn').textContent = findProject(selectedId) ? '＋ Nouveau compte rendu' : selectedWeek ? '＋ Ajouter un sujet' : '＋ Ajouter une semaine';
  }

  meta.reports = ['Suivi hebdomadaire des projets', 'Avancement, problèmes et solutions des réunions', ''];
  reports = () => {
    const project = findProject(selectedId);
    const meeting = project?.meetings?.find(item => item.id === selectedMeetingId);
    if (meeting) return meetingDetail(project, meeting);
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
    if (nav) { selectedId = null; selectedMeetingId = null; selectedWeek = ''; activePerimeter = ''; }
    if (view !== 'reports' || !event.target.closest('#mainAddBtn')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!canEdit() || selectedMeetingId) return;
    const project = findProject(selectedId);
    if (project) meetingForm(project);
    else if (selectedWeek) addWeekSubject();
    else addWeek();
  }, true);
  content.addEventListener('click', event => {
    const personalLink = event.target.closest('[data-weekly-from-dashboard]');
    if (personalLink && (view === 'dashboard' || view === 'mine')) {
      selectedId = personalLink.dataset.weeklyFromDashboard || null;
      const project = findProject(selectedId);
      const latest = project ? sortedMeetings(project)[0] : null;
      selectedMeetingId = latest?.id || null;
      selectedWeek = latest ? weekLabel(latest.date) : '';
      activePerimeter = '';
      view = 'reports';
      render();
      return;
    }
    if (view !== 'reports') return;
    if (event.target.closest('[data-weekly-export]')) { showWeeklyExport(); return; }
    const toggleProblem = event.target.closest('[data-weekly-toggle-problem]');
    if (toggleProblem && selectedMeetingId) {
      const row = toggleProblem.closest('[data-weekly-problem]');
      const editing = row.querySelector('[data-weekly-problem-detail] .weekly-cell-form [data-weekly-field-input]');
      if (editing) { editing.focus(); return; }
      const collapsed = toggleProblem.getAttribute('aria-expanded') === 'true';
      if (!collapsedProblems.has(selectedMeetingId)) collapsedProblems.set(selectedMeetingId, new Set());
      const ids = collapsedProblems.get(selectedMeetingId);
      if (collapsed) ids.add(row.dataset.weeklyProblem);
      else ids.delete(row.dataset.weeklyProblem);
      toggleProblem.setAttribute('aria-expanded', String(!collapsed));
      toggleProblem.textContent = collapsed ? '▸ Déplier' : '▾ Replier';
      row.querySelectorAll('[data-weekly-problem-detail]').forEach(cell => cell.toggleAttribute('inert', collapsed));
      return;
    }
    const weekEdit = event.target.closest('[data-weekly-edit-week]');
    if (weekEdit) { if (canEdit()) editWeek(weekEdit.dataset.weeklyEditWeek); return; }
    const openWeek = event.target.closest('[data-weekly-open-week]');
    if (openWeek) { selectedWeek = openWeek.dataset.weeklyOpenWeek; render(); return; }
    if (event.target.closest('[data-weekly-back-weeks]')) { selectedWeek = ''; render(); return; }
    if (event.target.closest('[data-weekly-add-subject]')) { if (canEdit()) addWeekSubject(); return; }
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
      selectedWeek = weekLabel(project.meetings.find(meeting => meeting.id === selectedMeetingId).date);
      render();
      return;
    }
    if (event.target.closest('[data-weekly-back-meetings]')) {
      selectedMeetingId = null;
      selectedId = null;
      render();
      return;
    }
    if (event.target.closest('[data-weekly-history]')) { selectedMeetingId = null; render(); return; }
    const perimeterButton = event.target.closest('[data-weekly-perimeter]');
    if (perimeterButton) {
      activePerimeter = perimeterButton.dataset.weeklyPerimeter;
      render();
      content.querySelector('[data-weekly-perimeter][aria-pressed="true"]')?.focus();
      return;
    }
    const open = event.target.closest('[data-weekly-open]');
    const editDate = event.target.closest('[data-weekly-edit-date]');
    if (editDate) {
      const subject = weekSubjects(selectedWeek).find(({project}) => project.id === editDate.dataset.weeklyEditDate);
      if (subject && canEdit()) editSubjectMeetingDate(subject.project, subject.meeting, selectedWeek);
      return;
    }
    const editRow = event.target.closest('[data-weekly-edit-row]');
    if (editRow) {
      const record = findProject(editRow.dataset.weeklyEditRow);
      if (record && canEdit()) projectForm(record, true);
      return;
    }
    if (open) {
      const subject = weekSubjects(selectedWeek).find(({project}) => project.id === open.dataset.weeklyOpen);
      if (subject) { selectedId = subject.project.id; selectedMeetingId = subject.meeting.id; render(); }
    }
    else if (event.target.closest('[data-weekly-back]')) { selectedId = null; render(); }
    else if (project && canEdit()) {
      const expense = event.target.closest('[data-weekly-expense]');
      if (expense) {
        const editor = content.querySelector('.weekly-cell-form [data-weekly-field-input]');
        if (editor) { editor.focus(); return; }
        expenseForm(project, expense.dataset.weeklyExpense);
        return;
      }
      const actions = event.target.closest('[data-weekly-edit-actions]');
      if (actions) {
        const editor = content.querySelector('.weekly-cell-form [data-weekly-field-input]');
        if (editor) { editor.focus(); return; }
        const meeting = project.meetings?.find(item => item.id === selectedMeetingId);
        if (meeting && !pendingPhotoUploads.has(meeting.id)) editActions(project, meeting, actions.closest('[data-weekly-problem]')?.dataset.weeklyProblem);
        return;
      }
      const remove = event.target.closest('[data-weekly-remove-problem]');
      if (remove) {
        const row = remove.closest('[data-weekly-problem]');
        if (row) removeProblem(project, selectedMeetingId, row.dataset.weeklyProblem);
        return;
      }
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
    if (cell && !event.target.closest('.weekly-cell-form, .weekly-photos, .weekly-add-photos, [data-weekly-toggle-problem]')) startCellEdit(cell);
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
