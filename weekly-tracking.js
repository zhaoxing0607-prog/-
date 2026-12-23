(() => {
  const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
  const projects = () => data.weeklyTrackingProjects || [];
  const findProject = id => projects().find(project => project.id === id);
  const roles = [
    ['projectLead', 'Chef de projet', 'Définit les objectifs, coordonne les équipes et arbitre les décisions du projet.',
      'Fixe la date limite de production, la quantité cible et le budget prévisionnel de l’outillage. Coordonne l’équipe et tranche les décisions du projet.'],
    ['pilot', 'Pilote production', 'Coordonne les actions de production et suit les priorités et les échéances.',
      'Coordonne la production, suit les délais et consigne les quantités par date. Supervise les essais de l’opérateur, transmet les informations sur les outillages et machines et signale les anomalies.'],
    ['support', 'Support technique', 'Analyse les causes et propose ou valide les solutions techniques.',
      'Diagnostique les problèmes, propose et valide les solutions en équipe. Crée et archive les plans 2D, modèles 3D et fichiers techniques.'],
    ['operator', 'Opérateur', 'Réalise les essais et remonte les constats du terrain.',
      'Réalise les opérations et les essais sur le terrain. Signale les anomalies et transmet les résultats à l’équipe.']
  ];
  const problemsSectionLabel = 'Problèmes fréquents';
  const problemTitleLabel = 'Titre du problème';
  const discussionPointStateLabel = 'État du problème';
  const addDiscussionPointLabel = 'Ajouter un problème';
  const meetingFields = [
    ['issues', problemTitleLabel], ['operation', 'Opération'], ['description', 'Description'], ['priority', 'Priorité'],
    ['resolutionDueDate', 'Date de résolution prévue'], ['problemState', discussionPointStateLabel], ['analysis', 'Analyse'], ['solutions', 'Solution'],
    ['comment', 'Commentaire']
  ];
  const problemEditorFields = meetingFields.filter(([key]) => ['issues', 'operation', 'problemState'].includes(key));
  const priorityOptions = ['Normale', 'Élevée', 'Urgente'];
  const defaultProblemState = 'En cours de résolution';
  const problemStates = ['Bloqué', defaultProblemState, 'Terminé'];
  const problemStateLabel = value => problemStates.includes(value) ? value : defaultProblemState;
  const problemStateTones = {Bloqué: 'blocked', [defaultProblemState]: 'in-progress', Terminé: 'done'};
  const legacyActiveProblemStates = new Set(['À analyser', 'Solution', 'Test']);
  const photoFields = new Map([
    ['description', 'photos'],
    ['analysis', 'analysisPhotos'], ['solutions', 'solutionPhotos']
  ]);
  const meetingColumns = [...meetingFields.slice(0, -1), ['actions', 'Actions et acteurs'], meetingFields.at(-1)];
  const problemSummaryFields = meetingFields.filter(([key]) => ['priority', 'resolutionDueDate', 'problemState'].includes(key));
  const problemColumns = meetingColumns.filter(([key]) => !['operation', 'actions'].includes(key) && !problemSummaryFields.some(([summaryKey]) => key === summaryKey));
  const problemKeys = [...meetingFields.map(([key]) => key), 'operationId', 'commentDate', 'conclusionUpdatedAt', 'startedOn', 'progress', 'actions', 'action', 'actor', ...photoFields.values(), 'issuePhotos'];
  const actionsFor = problem => Array.isArray(problem?.actions) ? problem.actions
    : (problem?.action || problem?.actor) ? [{text: problem.action || '', actor: problem.actor || ''}] : [];
  function uniqueActorNames(values) {
    const names = new Map();
    for (const value of values) {
      const name = String(value ?? '').trim();
      const key = personKey(name);
      if (key && !names.has(key)) names.set(key, name);
    }
    return [...names.values()];
  }
  const actionActors = action => uniqueActorNames(Array.isArray(action.actors) ? action.actors : [action.actor]);
  const hasProblemContent = problem => problemKeys.some(key => !['operationId', 'startedOn', 'commentDate', 'conclusionUpdatedAt'].includes(key) &&
    (key === 'problemState' ? problemStateLabel(problem[key]) !== defaultProblemState || legacyActiveProblemStates.has(problem[key])
      : Array.isArray(problem[key]) ? problem[key].length > 0 : Boolean(problem[key])));
  const pendingPhotoUploads = new Set();
  window.ToolManagerUpdate?.addGuard(() => pendingPhotoUploads.size > 0);
  const pendingProjectReportDeletes = new Set();
  const photoTypes = ['image/jpeg', 'image/png', 'image/webp'];
  const projectReportExtensions = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'csv', 'jpg', 'jpeg', 'png', 'webp', 'tif', 'tiff'];
  const projectReportMaxSize = 10 * 1024 * 1024;
  const canManageProjectReports = () => canEdit() && Boolean(window.MoldCloud?.canManageAttachments?.());
  const isWeeklyDocument = attachment => attachment.bucket === 'achat-attachments';
  const perimeters = new Map([['viry', 'Périmètre Viry'], ['creil', 'Périmètre Creil']]);
  const projectTypes = new Map([
    ['production', 'Projet de production'],
    ['mould', 'Projet de fabrication de moules'],
    ['other', 'Autre projet']
  ]);
  // Subjects created before project types were introduced keep their production data visible.
  const projectTypeOf = project => project?.projectType || 'production';
  const isProduction = project => Boolean(project) && projectTypeOf(project) === 'production';
  const subjectStates = new Map([['development', 'En développement'], ['blocked', 'Production bloquée'], ['resolved', 'Résolu'], ['dispo', 'Dispo']]);
  const exportGroups = [...perimeters, ['', 'À classer']];
  let selectedId = null;
  let selectedMeetingId = null;
  let initialMeeting = null;
  let selectedWeek = '';
  let meetingActionFilters = {week:'', status:''};
  const collapsedProblems = new Map();
  const problemToggleLabel = collapsed => collapsed ? '▸ Afficher les détails' : '▾ Masquer les détails';
  const expandedWeeklySections = new Set();
  const weeklySectionKey = (scopeId, key) => `${key}:${scopeId}`;
  const referenceOrdersByProject = new Map();
  const actualProductionByProject = new Map();
  const pendingProductionDeletes = new Set();
  let requirementsProjectId = null;
  let activePerimeter = '';
  let dashboardActor = null;
  let dashboardPlanningFilters = {};
  const planningWeekOverrides = new Map();
  const expandedDashboardWeeks = new Set();
  let personalTopicsCollapsed = false;
  const dialog = document.createElement('dialog');
  dialog.className = 'weekly-dialog';
  dialog.setAttribute('aria-labelledby', 'weekly-dialog-title');
  document.body.append(dialog);
  const problemCommentTooltip = document.createElement('div');
  problemCommentTooltip.id = 'weekly-problem-comment-tooltip';
  problemCommentTooltip.setAttribute('role', 'tooltip');
  problemCommentTooltip.hidden = true;
  document.body.append(problemCommentTooltip);
  let problemCommentCard = null;

  const css = document.createElement('style');
  css.textContent = `
    .weekly-stack {display:grid;gap:16px}
    .weekly-fields {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:14px}
    .weekly-fields label,.weekly-form > label {display:grid;gap:6px}
    .weekly-fields fieldset {min-width:0;border:1px solid #d9e5de;border-radius:10px;padding:10px}
    .weekly-role-summary {padding:12px;border:1px solid #d9e5de;border-radius:10px;background:#f7faf8}
    .weekly-role-summary dl {margin:8px 0 0}
    .weekly-role-summary dd .sub {display:block;margin-top:4px}
    .weekly-production-subhead {margin:0 0 8px;flex-wrap:wrap;gap:8px}
    .weekly-plan-row {display:grid;grid-template-columns:1.2fr 1fr 1fr auto;align-items:end;gap:10px;padding:10px 0;border-bottom:1px solid #dce8e2}
    .weekly-plan-row label,.weekly-plan-row input {min-width:0;width:100%}
    @media(max-width:680px) {
      .weekly-plan-row {grid-template-columns:repeat(2,minmax(0,1fr))}
      .weekly-plan-row label:first-child {grid-column:1/-1}
    }
    .weekly-production-subhead h5 {margin:0;font-size:13px;color:#123e2f}
    .weekly-goals {display:grid;flex:1 1 420px;gap:8px;min-width:0}
    .weekly-goals:empty {display:none}
    .weekly-goals dl {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin:0}
    .weekly-goals dl > div {background:#e6f4ee;padding:7px 10px;border-radius:8px;min-width:0}
    .weekly-goals dl > div:last-child {background:#e8f1fa;color:#24567c}
    @media(max-width:600px) {
      .weekly-goals dl {grid-template-columns:repeat(2,minmax(0,1fr))}
      .weekly-goals dl > div:first-child {grid-column:1/-1}
    }
    .weekly-goals dt {font-size:11px;font-weight:600}
    .weekly-goals dd {font-size:14px;font-weight:700;margin:3px 0 0;overflow-wrap:anywhere}
    .weekly-production-deadline-marker[data-delivery] {background:#e6f4ee;color:#16573f;overflow-wrap:anywhere}
    .weekly-production-deadline-marker + .weekly-production-deadline-marker {margin-top:4px}
    .weekly-requirements-assignee {display:block;margin-top:3px;color:#42574d;font-size:11px}
    [data-weekly-production-field] {cursor:text}
    [data-weekly-production-field]:is(:hover,:focus-visible) {background:#eef6f1}
    :is(.weekly-reference-orders,.weekly-actual-production) {margin-top:10px;padding-top:10px;border-top:1px solid #d9e5de}
    .weekly-reference-orders h5 {margin:0;color:#123e2f;font-size:13px}
    .weekly-output {background:white;border:1px solid #dce8e2;border-radius:10px;padding:12px 14px;margin-top:8px;overflow-wrap:anywhere}
    .weekly-output-head,.weekly-output-foot {display:flex;align-items:center;gap:6px 16px;flex-wrap:wrap}
    .weekly-output-head strong:last-child {margin-left:auto}
    .weekly-plan-row details {grid-column:1/-1}
    .weekly-output-head strong:last-child {color:#116449}
    .weekly-output-foot {font-size:12px;color:#42574d;margin-top:6px}
    .weekly-output progress {display:block;width:100%;height:10px;margin-top:9px;appearance:none;border:0;border-radius:8px;overflow:hidden;background:#e6eeea;accent-color:#14825c}
    .weekly-output progress::-webkit-progress-bar {background:#e6eeea}
    .weekly-output progress::-webkit-progress-value {background:#14825c;border-radius:8px}
    .weekly-output progress::-moz-progress-bar {background:#14825c;border-radius:8px}
    .weekly-order-requirements {white-space:pre-wrap;overflow-wrap:anywhere;min-width:9em}
    .weekly-production-table-wrap {min-width:0;max-width:100%;margin-top:10px;overflow-x:auto}
    .weekly-production-table-wrap table {min-width:0}
    .weekly-production-table-wrap :is(th,td) {padding:8px 10px}
    .weekly-reading-actions {display:flex;align-items:flex-start;flex-wrap:wrap;gap:8px 12px}
    .weekly-production-inline {display:grid;gap:6px}
    .weekly-production-inline :is(input,select) {width:100%;min-width:0;padding:5px 7px;border:1px solid #acc6b7;border-radius:6px;font:inherit}
    .weekly-form select[name="actualReference"] {min-width:0;max-width:100%}
    .weekly-production-inline-actions {display:flex;gap:6px;flex-wrap:wrap}
    .weekly-production-inline-error {color:#8f2924}
    .weekly-meeting-roles .weekly-fields {grid-template-columns:repeat(auto-fit,minmax(min(195px,100%),1fr));gap:10px}
    .weekly-meeting-roles .weekly-fields > div {min-width:0;padding:9px 10px;border:1px solid #e0ebe4;border-radius:8px;background:#fff}
    .weekly-relations {margin:0}
    .weekly-relations dd {display:flex;flex-wrap:wrap;gap:4px}
    .weekly-relations .relation-chip {max-width:100%;overflow-wrap:anywhere;text-align:left;white-space:normal}
    .weekly-expense-list {list-style:none;padding:0;margin:0;display:grid;gap:8px}
    .weekly-expense-list > li {display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:8px;padding:8px;border-top:1px solid #d9e5de}
    .weekly-expense-list .relation-chip {white-space:normal;overflow-wrap:anywhere;text-align:left}
    .weekly-expense-actions {display:flex;flex-wrap:wrap;gap:12px}
    .weekly-expense-actions .weekly-remove-expense {color:#9b352e}
    .weekly-timeline-scroll {overflow-x:auto;max-width:100%;margin-top:12px}
    .weekly-action-timeline {margin:0;border-collapse:separate;border-spacing:0;width:100%;table-layout:auto}
    .weekly-action-timeline :is(th,td) {padding:8px 10px;vertical-align:top;white-space:normal}
    .weekly-action-timeline th[scope=col]:not(:first-child) {min-width:135px;text-align:center;border-bottom:3px solid #155740;color:#11452f}
    .weekly-action-timeline th[scope=col]:last-child:not(:first-child)::after {content:' →'}
    .weekly-action-timeline th:first-child {position:sticky;left:0;z-index:1;min-width:110px;max-width:155px;background:#eef5f1;color:#11452f;overflow-wrap:anywhere}
    .weekly-action-timeline td {text-align:center;border-bottom:1px solid #d9e5de}
    .weekly-action-timeline th[scope=col][data-weekly-current-week]:not(:first-child) {background:#155740;color:#fff}
    .weekly-action-timeline td[data-weekly-current-week] {background:#edf6f1;box-shadow:inset 2px 0 #91c6aa,inset -2px 0 #91c6aa}
    .weekly-current-week-label {display:inline-flex;margin-inline-start:5px;padding:2px 6px;border-radius:8px;background:#dcefe4;color:#11452f;font-size:10px;font-weight:800;white-space:nowrap}
    .weekly-timeline-marker,.weekly-timeline-unplanned {overflow-wrap:anywhere}
    .weekly-timeline-marker summary {display:list-item;padding:6px 9px;border-radius:6px;background:#d9eee2;color:#11452f;cursor:pointer;font-weight:700}
    .weekly-timeline-marker[data-pending] summary {background:#fbe2e0;color:#8f2924}
    .weekly-timeline-marker[data-failed] > summary {background:#a91f1f;color:#fff;font-weight:800}
    .weekly-timeline-marker .weekly-timeline-tasks {text-align:left}
    .weekly-timeline-unplanned {margin-top:12px;padding:8px 12px;border:1px solid #d9e5de;border-radius:8px;background:#fff}
    .weekly-timeline-unplanned summary {cursor:pointer;color:#11452f;font-weight:700}
    .weekly-timeline-tasks {margin:8px 0 0;padding-left:20px}
    .weekly-timeline-tasks li {white-space:pre-wrap;overflow-wrap:anywhere}
    .weekly-actor-role {display:block;margin-top:4px}
    .weekly-action-filters {display:flex;flex-wrap:wrap;gap:8px 12px;align-items:end;margin:0 0 8px}
    .weekly-action-filters .weekly-week-filter {min-width:0;max-width:100%}
    .weekly-action-filters select {min-height:44px;min-width:0;max-width:100%}
    .weekly-action-filters select[data-weekly-current-selection] {border-color:#155740;background:#dcefe4;color:#11452f;font-weight:800}
    [data-weekly-action-filter-result] {margin:0 0 6px}
    .weekly-action-list {display:grid;gap:8px;margin:0 0 8px;padding-left:24px;min-width:150px}
    .weekly-action-list[hidden],.weekly-action-list > li[hidden] {display:none}
    .weekly-action-list > li::marker {font-weight:700;color:#45574f}
    .weekly-action-list .weekly-actor-role {white-space:normal}
    [data-weekly-action-status="done"] {--status-color:#126644;--status-bg:#f1faf5}
    [data-weekly-action-status="todo"] {--status-color:#1b589b;--status-bg:#f1f7ff}
    [data-weekly-action-status="late"] {--status-color:#a34506;--status-bg:#fff5e6}
    [data-weekly-action-status="unfinished"] {--status-color:#b42324;--status-bg:#fff1f1}
    [data-weekly-action-status="postponed"] {--status-color:#7042a0;--status-bg:#f7f3ff}
    [data-weekly-moved-in], [data-weekly-moved-in] .weekly-action-state {--status-color:#b54b00;--status-bg:#ffe8c7}
    .weekly-action-list > li {min-width:0;padding:10px 12px;border-left:4px solid var(--status-color);border-radius:8px;background:var(--status-bg);overflow-wrap:anywhere}
    .weekly-action-list > li[data-weekly-moved-out] {border:2px dashed var(--status-color);padding:8px 10px 8px 14px}
    .weekly-action-list > li[data-weekly-moved-out] [data-weekly-new-deadline] {border-color:var(--status-color);color:var(--status-color);font-weight:800}
    .weekly-action-period [data-report-again] {color:var(--status-color);font-weight:700;text-decoration:underline;text-underline-offset:3px}
    .weekly-action-list > li:focus {outline:2px solid var(--status-color);outline-offset:2px}
    .weekly-action-period {display:flex;flex-wrap:wrap;gap:5px 8px;margin-top:8px}
    .weekly-action-reason {margin:8px 0 0;padding:7px 10px;border:1px solid #d6dfda;border-radius:6px;background:#fff;color:#1c2935;font-size:15px;line-height:1.45;white-space:pre-line;overflow-wrap:anywhere}
    .weekly-action-reason b {color:var(--status-color);font-weight:800;white-space:nowrap}
    .weekly-action-period-fields {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));gap:8px 12px}
    .weekly-action-line {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:8px 18px}
    .weekly-action-side {display:flex;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;gap:8px 12px;min-width:0}
    .weekly-action-side .weekly-action-comment {flex:1 1 11rem}
    .weekly-action-controls {display:flex;flex-wrap:wrap;gap:8px;margin-inline-start:auto}
    .weekly-action-controls .weekly-problem-delete {color:#9b352e}
    .weekly-action-comment {min-width:0;white-space:pre-wrap;overflow-wrap:anywhere}
    .weekly-action-comment-trigger {display:block;max-width:100%;margin-top:3px;text-align:left;white-space:pre-wrap;overflow-wrap:anywhere}
    .weekly-action-comment-trigger[data-filled] {color:inherit;font-weight:400}
    .weekly-action-comment-trigger[data-filled]:hover {background:#e2f0e8}
    .weekly-action-comment-trigger:not([data-filled]) {min-inline-size:3rem;padding:4px 8px;border-bottom:1px dashed #9ab8a7}
    @media (pointer:coarse) {.weekly-action-comment-trigger {min-block-size:44px}}
    .weekly-action-comment .weekly-cell-form {white-space:normal;grid-template-columns:minmax(0,1fr)}
    .weekly-action-comment .weekly-cell-form textarea {min-height:80px;border:1px solid #b5cfc2;border-radius:8px}
    .weekly-action-comment .weekly-cell-form .sub {margin:0}
    .weekly-action-comment .weekly-error {margin:0;color:#9b352e}
    .weekly-action-week {max-width:100%;padding:3px 7px;border:1px solid #d6dfda;border-radius:6px;background:#fff;color:#34453e;font-size:13px;font-weight:600;line-height:1.35;white-space:normal}
    .weekly-action-week[data-unset] {background:transparent;color:#53645c;font-weight:400}
    .weekly-action-state {display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:6px;background:var(--status-color);color:#fff;font-size:13px;font-weight:700;line-height:1.3;white-space:nowrap;vertical-align:middle}
    .weekly-action-line .weekly-action-state {margin-right:8px}
    .weekly-action-line strong {vertical-align:middle}
    .weekly-action-editor,.weekly-action-editor fieldset {display:grid;gap:8px}
    .weekly-action-editor fieldset {border:1px solid #d9e5de;border-radius:8px;padding:10px;min-width:0}
    .weekly-action-editor fieldset[hidden] {display:none}
    .weekly-action-editor label {display:grid;gap:4px}
    .weekly-action-actors {padding:8px;border:1px solid #d9e5de;border-radius:8px}
    .weekly-action-actors summary {cursor:pointer;font-weight:700;color:#123e2f;overflow-wrap:anywhere}
    .weekly-action-actors summary .sub {margin-left:4px;font-weight:400}
    .weekly-action-actor-entry {display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
    .weekly-action-actor-entry input {flex:1 1 155px;min-width:0}
    .weekly-options {display:grid;gap:5px;max-height:185px;overflow:auto;margin-top:8px}
    .weekly-options label {display:flex;align-items:baseline;gap:8px;overflow-wrap:anywhere}
    .weekly-form .export-choice,.weekly-form .export-actors label {display:flex;align-items:center;gap:8px;min-height:36px;cursor:pointer}
    .weekly-form .export-actors label[hidden] {display:none}
    .weekly-form :is(.export-choice,.export-actors) input[type=checkbox] {width:18px;height:18px;flex:none;accent-color:#155740}
    .weekly-dialog {width:min(760px,calc(100% - 28px));max-height:90dvh;padding:22px;border:1px solid #d9e5de;border-radius:16px;color:inherit}
    .weekly-dialog::backdrop {background:#102e25a8}
    .weekly-operation-flow-list {display:flex;align-items:stretch;gap:26px;list-style:none;padding:6px 6px 10px;margin:0;overflow-x:auto}
    .weekly-operation-flow-list li {position:relative;flex:0 0 min(230px,78vw);min-width:0;display:flex;flex-direction:column;gap:6px}
    .weekly-operation-flow-arrow {position:absolute;inset-inline-start:-22px;top:50%;transform:translateY(-50%);color:#155740;font-weight:800}
    .weekly-operation-flow-node {display:grid;align-content:center;gap:4px;width:100%;flex:1;min-height:84px;padding:8px 11px;text-align:left;border:1px solid #b9cec2;border-radius:9px;background:#fff;color:#155740;font:inherit;overflow-wrap:anywhere}
    button.weekly-operation-flow-node {cursor:pointer}
    button.weekly-operation-flow-node:hover {box-shadow:inset 0 0 0 1px #155740}
    .weekly-operation-flow-node[data-status="ok"] {background:#e2f2e7;border-color:#a6d0b4}
    .weekly-operation-flow-node[data-status="issue"] {background:#fae1dc;border-color:#eeaea1;color:#962c25}
    .weekly-operation-flow-node small {font-size:11px;font-weight:650}
    .weekly-operation-problems {display:flex;flex-wrap:wrap;gap:4px}
    .weekly-operation-problems:empty {display:none}
    .weekly-operation-problems > *,.weekly-problem-number {border:1px solid #b9cec2;border-radius:6px;padding:3px 6px;background:#fff;color:#155740;font-size:.8rem;font-weight:700}
    button.weekly-operation-problem {cursor:pointer}
    button.weekly-operation-problem:hover {background:#d5eadf}
    .weekly-problem-number {display:inline-block;margin-bottom:4px}
    .weekly-operation-flow-editor {display:grid;gap:10px}
    .weekly-operation-flow-editor fieldset {min-width:0}
    .weekly-operation-flow-editor-controls {display:flex;flex-wrap:wrap;gap:5px 12px}
    .weekly-dialog:has(.weekly-large-editor) {width:min(920px,calc(100% - 24px))}
    .weekly-form .weekly-large-editor textarea {min-height:min(310px,42dvh);font-size:16px;resize:vertical}
    .weekly-form {display:grid;gap:14px}
    .weekly-form input:not([type=checkbox]),.weekly-form textarea,.weekly-form select {width:100%;font:inherit;padding:8px;border:1px solid #c7d6ce;border-radius:8px}
    .weekly-form textarea {min-height:72px;resize:vertical}
    .weekly-actions {display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end}
    .weekly-meeting-table {display:block;width:100%;min-width:0}
    .weekly-meeting-table thead {position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
    .weekly-meeting-table tbody {display:grid;gap:12px}
    .weekly-meeting-table tbody > tr {display:block;border:1px solid #d9e5de;border-radius:10px;overflow:hidden}
    .weekly-meeting-table tbody > tr > td {display:block;width:auto;min-width:0;white-space:normal;vertical-align:top}
    .weekly-meeting-table td[data-weekly-problem-detail] {border-top:1px solid #d9e5de}
    .weekly-meeting-table td[data-field-label][data-weekly-problem-detail]::before {content:attr(data-field-label);display:block;margin-bottom:4px;font-weight:700;color:#155740}
    .weekly-comment-date {display:block;margin-top:8px;color:#51665a;font-size:12px}
    .weekly-meeting-card {min-width:0;grid-template-columns:minmax(0,1fr);gap:10px}
    .weekly-meeting-card > * {min-width:0}
    .weekly-meeting-card > .weekly-project-heading {margin-bottom:4px}
    .weekly-meeting-card > .weekly-project-heading h3 {font-size:20px;overflow-wrap:anywhere}
    .weekly-work-section {min-width:0;padding:0;background:#fff;border:1px solid #dce7e1;border-radius:12px;container-type:inline-size}
    .weekly-section-head {position:relative;justify-content:flex-start;margin:0;gap:10px;padding:8px 14px;border-radius:11px;color:#163d31}
    .weekly-section-head h4 {margin:0;min-width:0;font-size:16px;line-height:1.3}
    .weekly-section-icon {display:grid;place-items:center;flex:none;width:34px;height:34px;border-radius:10px;background:#e4f3ec;color:#176447}
    .weekly-section-icon:is([data-icon="reports"],[data-icon="planning"],[data-icon="relations"]) {background:#e8f1fa;color:#34658e}
    .weekly-section-icon:is([data-icon="roles"],[data-icon="flow"]) {background:#eeedfa;color:#62579a}
    .weekly-section-icon[data-icon="problems"] {background:#fff0dc;color:#a5540c}
    .weekly-section-count {padding:2px 7px;border-radius:20px;background:#edf3f0;color:#476456;font:600 12px/1.4 system-ui;font-variant-numeric:tabular-nums}
    .weekly-section-head [data-weekly-expanded-only] {position:relative;z-index:1;margin-left:auto}
    .weekly-section-head [data-weekly-expanded-only]:not([hidden]) + button {margin-left:4px}
    [data-weekly-toggle-meeting-section] {display:flex;align-items:center;gap:10px;flex:none;margin-left:auto;min-height:40px;padding:0 6px;border:0;background:transparent;color:#45675a;font:inherit;font-weight:600;font-size:13px;cursor:pointer}
    [data-weekly-toggle-meeting-section]::before {content:"";position:absolute;inset:0;border-radius:11px}
    [data-weekly-toggle-meeting-section]::after {content:"";width:7px;height:7px;border:solid currentColor;border-width:0 2px 2px 0;transform:translateY(-2px) rotate(45deg)}
    [data-weekly-toggle-meeting-section][aria-expanded="true"]::after {transform:translateY(2px) rotate(225deg)}
    .weekly-section-head:has([aria-expanded="true"]) {border-radius:11px 11px 0 0;background:#edf7f1;color:#104c36}
    .weekly-work-section:has(> .weekly-section-head [aria-expanded="true"]) {border-color:#a9cdbb;box-shadow:0 3px 12px #1647340a}
    [data-weekly-toggle-meeting-section]:focus-visible {outline:none}
    [data-weekly-toggle-meeting-section]:focus-visible::before {outline:2px solid #237656;outline-offset:2px}
    @media (hover:hover) {
      .weekly-section-head:has([data-weekly-toggle-meeting-section]:hover) {background:#f2f8f5}
    }
    .weekly-meeting-section-body {padding:16px;border-top:1px solid #dce7e1}
    .weekly-meeting-section-body > .sub {margin:0}
    @container (max-width:560px) {
      .weekly-section-head {padding:6px 10px;gap:8px;flex-wrap:wrap}
      .weekly-section-head h4 {font-size:15px;flex:1;overflow-wrap:anywhere}
      .weekly-section-icon {width:30px;height:30px;border-radius:8px}
      .weekly-section-head [data-weekly-expanded-only] {order:1;flex-basis:100%;text-align:right;padding-bottom:4px}
      .weekly-section-head button[data-weekly-toggle-meeting-section] {font-size:0;gap:0;min-height:44px;justify-content:center;width:30px;margin-left:auto}
      .weekly-meeting-section-body {padding:12px 10px}
    }
    .weekly-dashboard-planning {margin-bottom:16px}
    .weekly-dashboard-planning .card-head {margin:0;gap:8px;flex-wrap:wrap}
    .weekly-dashboard-planning h4 {margin:0;font-size:18px}
    .weekly-dashboard-action-groups {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(250px,100%),1fr));gap:8px;margin-top:8px}
    .weekly-dashboard-action-group {min-width:0;padding:8px;border:1px solid #d9e5de;border-radius:8px;background:#fff}
    .weekly-dashboard-action-group > :is(h5,p) {margin:0;padding:4px 8px}
    .weekly-dashboard-action-group .weekly-global-items {margin-top:5px}
    .weekly-global-planning {min-width:0;margin-bottom:16px}
    .weekly-global-planning .card-head {margin:0;gap:8px;flex-wrap:wrap}
    .weekly-global-planning h4 {margin:0;font-size:18px}
    .weekly-global-planning > .sub {margin:8px 0 12px}
    .weekly-global-filters {display:flex;flex-wrap:wrap;gap:8px 12px}
    .weekly-global-types {display:inline-flex;gap:3px;margin-top:8px;padding:3px;border:1px solid #d9e5de;border-radius:8px;background:#e8f1ec}
    .weekly-global-types label {position:relative;padding:6px 12px;border-radius:5px;color:#194e3c;font-size:13px;font-weight:700;cursor:pointer}
    .weekly-global-types label:has(input:checked) {background:#155740;color:#fff}
    .weekly-global-types label:has(input:focus-visible) {outline:2px solid #155740;outline-offset:2px}
    .weekly-global-types input {position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}
    .weekly-global-month,.weekly-global-unscheduled {margin-top:8px;border:1px solid #d9e5de;border-radius:8px;background:#fff}
    .weekly-global-planning summary {padding:8px 12px;color:#123e2f;font-weight:700;cursor:pointer}
    .weekly-global-planning summary .sub {margin-inline-start:8px}
    .weekly-global-table-wrap {overflow:hidden;border:1px solid #d9e5de;border-radius:8px;background:#fff}
    .weekly-global-month .weekly-global-table-wrap {margin:0 8px 8px}
    .weekly-global-calendar {width:100%;table-layout:fixed;border-collapse:collapse;font-size:12px}
    .weekly-global-calendar :is(th,td) {padding:8px;border-block-end:1px solid #d9e5de;text-align:left;vertical-align:top}
    .weekly-global-calendar th:first-child {width:clamp(74px,10vw,112px);background:#f4f8f6;color:#123e2f;border-inline-end:1px solid #d9e5de}
    .weekly-global-calendar thead th {background:#e8f1ec;color:#123e2f}
    .weekly-global-calendar tbody tr:last-child > * {border-block-end:0}
    .weekly-global-calendar th[aria-current] {background:#155740;color:#fff}
    .weekly-global-calendar tbody th {padding:0}
    .weekly-global-calendar [data-plan-week] {display:flex;align-items:center;gap:4px;width:100%;min-height:44px;padding:6px;border:0;background:transparent;color:inherit;font:inherit;cursor:pointer;flex-wrap:wrap}
    .weekly-global-calendar [data-plan-week]::before {content:'▸'}
    .weekly-global-calendar [data-plan-week][aria-expanded=true]::before {content:'▾'}
    .weekly-global-calendar [data-plan-week]:hover {text-decoration:underline}
    .weekly-global-calendar [data-plan-week] small {flex-basis:100%;text-align:left}
    .weekly-global-calendar td [hidden] {display:none}
    .weekly-global-filters select {max-width:min(38vw,180px)}
    .weekly-global-items {list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(175px,100%),1fr));gap:5px}
    .weekly-global-items li {min-width:0}
    .weekly-global-item {display:grid;gap:2px;width:100%;padding:5px 7px;border:0;border-radius:5px;background:#fbe5e3;color:#8b2b24;font:inherit;text-align:left;cursor:pointer;overflow-wrap:anywhere}
    .weekly-global-item[data-done] {background:#e2f2e7;color:#165636}
    .weekly-global-item[data-plan-status="todo"] {background:#e3efff;color:#164e89}
    .weekly-global-item[data-plan-status="late"] {background:#ffe8c7;color:#853900}
    .weekly-global-item[data-plan-status="postponed"] {background:#ede2ff;color:#56338a}
    .weekly-global-item[data-weekly-moved-in] {background:var(--status-bg);color:#803300;box-shadow:inset 4px 0 #e67712}
    .weekly-global-item[data-plan-status="unfinished"] {background:#b42324;color:#fff}
    .weekly-global-item[data-plan-status="moved-out"] {background:#f4efff;color:#56338a;outline:1px dashed #8461b5;outline-offset:-1px}
    .weekly-global-item .plan-transfer {font-size:11px;font-weight:700;line-height:1.4}
    .weekly-global-item[data-resolution]:not([data-done],[data-overdue]) {background:#fff0d7;color:#76420c}
    .weekly-global-item[data-overdue] {box-shadow:inset 3px 0 #b54035}
    .weekly-global-item small {font-size:11px}
    #weekly-problem-comment-tooltip {position:fixed;z-index:1000;width:max-content;max-width:min(380px,calc(100vw - 16px));padding:9px 12px;border:1px solid #d5e2da;border-radius:8px;background:#fff;color:#123e2f;box-shadow:0 6px 20px #123e2f29;font-size:13px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere;pointer-events:none}
    .weekly-global-unscheduled > ul {margin:0 8px 8px}
    .weekly-global-grid {display:grid;gap:12px}
    .weekly-global-grid-month h5 {margin:0 0 5px;text-transform:capitalize;color:#123e2f}
    .weekly-global-grid-weeks {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));gap:5px;margin:0;padding:0;list-style:none}
    .weekly-global-grid-week {min-width:0;padding:6px;border:1px solid #d9e5de;border-radius:7px;background:#fff}
    .weekly-global-grid-week:has([aria-current]) {border-color:#155740;box-shadow:inset 0 2px #155740}
    .weekly-global-grid-header {display:flex;align-items:center;justify-content:space-between;gap:4px;min-height:28px;color:#123e2f}
    .weekly-global-grid-more {min-width:28px;min-height:28px;padding:2px 6px;border:1px solid #aac5b6;border-radius:5px;background:#e8f1ec;color:#155740;font:inherit;font-weight:700;cursor:pointer}
    .weekly-global-grid-week > .weekly-global-items {grid-template-columns:minmax(0,1fr);gap:3px;margin-top:3px}
    .weekly-global-grid-week .weekly-global-item {font-size:11px}
    .weekly-global-grid-week .weekly-global-item > :is(strong,small) {overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .weekly-global-week-detail h3 {margin:0 0 5px;font-size:15px}
    .weekly-production-deadline-marker {display:block;padding:6px 9px;border-radius:6px;background:#e8f1fa;color:#24567c;font-weight:700;text-align:left}
    .weekly-production-deadline-marker span {display:block;font-size:.8em}
    .weekly-production-deadline-marker time {white-space:nowrap}
    .weekly-timeline-problem-link {font:inherit;color:inherit;background:none;border:0;padding:0;text-align:left;text-decoration:underline;cursor:pointer;overflow-wrap:anywhere}
    .weekly-meeting-table td:first-child {scroll-margin-top:130px}
    .weekly-resolution-summary {display:grid;gap:4px;margin-top:6px;color:#42574d;font-size:11px;line-height:1.35}
    .weekly-resolution-summary .is-overdue {color:#962f26}
    .weekly-meeting-planning .weekly-action-timeline :is(th,td) {padding:5px 8px}
    .weekly-problem-section .weekly-meeting-section-body > .sub {margin:4px 0 10px}
    .weekly-meeting-table td[data-field-label="${problemTitleLabel}"] {background:#eaf4ee;white-space:normal;container:weekly-problem / inline-size}
    .weekly-problem-title > [data-weekly-note-text] {font-size:clamp(17px,1.4vw,21px);line-height:1.3;font-weight:750;color:#123e2f;white-space:pre-wrap}
    .weekly-problem-identity {min-width:0}
    .weekly-problem-operation {display:inline-flex;align-items:baseline;flex-wrap:wrap;gap:4px 8px;max-width:100%;margin-top:5px;padding:5px 10px;border:1px solid #63917b;border-radius:7px;background:#d5eadf;color:#124c36;font:inherit;font-weight:800;text-align:left;overflow-wrap:anywhere}
    .weekly-problem-operation > small {font-size:10px;font-weight:800;letter-spacing:.07em;text-transform:uppercase}
    button.weekly-problem-operation {cursor:pointer}
    button.weekly-problem-operation:hover,.weekly-problem-operation:focus-visible {background:#bbdecd}
    .weekly-problem-edit,.weekly-problem-delete {border:1px solid #63917b;border-radius:7px;min-height:40px;padding:6px 10px}
    .weekly-problem-delete {border-color:#d6a39c;color:#9b352e}
    .weekly-problem-delete:hover {background:#fde7e5}
    .weekly-problem-meta {display:grid;gap:8px;margin-top:12px;padding-top:10px;border-top:1px solid #d2e3d9;white-space:normal}
    .weekly-problem-meta[data-weekly-problem-detail][inert] {display:none}
    .weekly-problem-meta-label {display:block;margin-bottom:4px;font-size:11px;font-weight:700;color:#42574d}
    .weekly-project-heading {flex-wrap:wrap}
    .weekly-project-heading-actions {display:flex;align-items:center;gap:10px;flex-wrap:wrap}
    .weekly-report-files {list-style:none;padding:0;margin:0;display:grid;gap:6px}
    .weekly-report-files li {display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:6px 0;border-top:1px solid #dce7e0}
    .weekly-report-files li > :first-child {min-width:0;overflow-wrap:anywhere;text-align:left}
    .weekly-report-file-actions {display:flex;align-items:center;flex-wrap:wrap;gap:12px}
    .weekly-report-file-actions .weekly-report-delete {color:#9b352e!important}
    .weekly-report-preview {display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    .weekly-week-filter {display:flex;align-items:center;gap:6px;color:#42574d;font-size:12px;font-weight:700}
    .weekly-week-filter select {min-height:36px;padding:4px 8px;border:1px solid #acc6b7;border-radius:8px;background:#fff;color:#155740;font:inherit}
    @media (min-width:761px) {
      .weekly-meeting-table tr[data-weekly-problem] > td {padding:14px 18px}
      .weekly-meeting-table tr[data-weekly-problem] > td[data-field-label][data-weekly-problem-detail] {position:relative;padding-inline-start:185px}
      .weekly-meeting-table td[data-field-label][data-weekly-problem-detail]::before {position:absolute;inset-inline-start:18px;inset-block-start:14px;max-width:145px}
      .weekly-meeting-table .weekly-problem-meta {grid-template-columns:repeat(auto-fit,minmax(160px,1fr))}
    }
    .weekly-meeting-support {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr));gap:10px;align-items:start}
    .weekly-meeting-support p {margin:4px 0}
    .weekly-meeting-support .weekly-fields {grid-template-columns:repeat(auto-fit,minmax(min(135px,100%),1fr));gap:8px}
    .weekly-problem-toggle {display:inline-flex;align-items:center;justify-content:center;min-height:40px;inline-size:11.5rem;max-inline-size:100%;padding:6px 10px;border:1px solid #155740;border-radius:7px;background:#155740;color:#fff;font:inherit;font-weight:700;text-align:center;white-space:normal;cursor:pointer}
    .weekly-problem-toggle:hover {box-shadow:0 0 0 2px #b6d6c6}
    .weekly-problem-toggle:focus-visible {outline:2px solid #155740;outline-offset:3px}
    .weekly-problem-row-controls {display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;min-width:0}
    .weekly-problem-row-controls .weekly-problem-toggle {margin:0;inline-size:auto}
    .weekly-problem-row-state {display:grid;gap:3px;min-width:0;flex:0 0 100%}
    .weekly-meeting-table [data-weekly-problem-detail][inert] {display:none}
    .weekly-meeting-table tr[data-weekly-problem][data-collapsed] > td:first-child {padding-block:9px}
    .weekly-meeting-table .weekly-problem-row-head {display:grid;grid-template-columns:minmax(0,1fr);gap:10px 16px}
    @container weekly-problem (min-width:46rem) {
      .weekly-meeting-table .weekly-problem-row-head {grid-template-columns:minmax(0,1fr) max-content;align-items:center}
      .weekly-problem-row-controls {flex-wrap:nowrap}
      .weekly-problem-row-state {flex:0 0 10rem}
      .weekly-problem-row-controls .weekly-problem-toggle {inline-size:10.5rem}
    }
    @container weekly-problem (max-width:26rem) {
      .weekly-problem-row-controls .weekly-problem-toggle {flex:0 0 100%}
    }
    .weekly-meeting-table tr[data-collapsed] .weekly-problem-title {min-width:0;overflow-wrap:anywhere}
    .weekly-meeting-table tr[data-collapsed] .weekly-problem-title > [data-weekly-note-text] {font-size:14px;white-space:normal}
    .weekly-meeting-table tr[data-collapsed] .weekly-problem-toggle {margin:0;max-width:100%}
    .weekly-meeting-table:has(tr[data-collapsed]):not(:has(tr[data-weekly-problem]:not([data-collapsed]))) {min-width:0}
    .weekly-meeting-table:has(tr[data-collapsed]):not(:has(tr[data-weekly-problem]:not([data-collapsed]))) thead {display:none}
    .weekly-meeting-note {min-width:130px;white-space:pre-wrap;overflow-wrap:anywhere}
    .weekly-meeting-note [data-weekly-note],.weekly-meeting-note[data-weekly-note] {cursor:text}
    .weekly-meeting-note [data-weekly-note-text] {white-space:pre-wrap;overflow-wrap:anywhere}
    .weekly-meeting-note [data-weekly-note]:is(:hover,:focus-visible),.weekly-meeting-note[data-weekly-note]:is(:hover,:focus-visible) {background:#eef6f1}
    .weekly-priority {display:inline-block;border:1px solid transparent;border-radius:8px;padding:4px 8px;font-weight:750;line-height:1.3}
    .weekly-priority[data-tone="normal"] {background:#e2f2e7;border-color:#a6d0b4;color:#165636}
    .weekly-priority[data-tone="high"] {background:#fff0d9;border-color:#ebc08a;color:#78420c}
    .weekly-priority[data-tone="urgent"] {background:#fde7e5;border-color:#e8a39c;color:#8f2924}
    .weekly-problem-state {display:inline-block;padding:4px 8px;border:1px solid #ebc08a;border-radius:8px;background:#fff0d9;color:#78420c;font-weight:700;line-height:1.3}
    .weekly-problem-state[data-tone="blocked"] {border-color:#e8a39c;background:#fde7e5;color:#8f2924}
    .weekly-problem-state[data-tone="done"] {border-color:#a6d0b4;background:#e2f2e7;color:#165636}
    .weekly-cell-form {display:grid;gap:8px}
    .weekly-cell-form textarea {width:100%;min-height:84px;resize:vertical;font:inherit;padding:6px}
    .weekly-cell-form input,.weekly-cell-form select {width:100%;font:inherit;padding:6px}
    .weekly-photos {display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;white-space:normal}
    .weekly-photos a {color:inherit;font-size:12px;overflow-wrap:anywhere}
    .weekly-photo-item {display:grid;justify-items:start;gap:4px;max-width:100%}
    .weekly-photos .weekly-photo-remove {color:#9b352e!important;font-size:12px}
    .weekly-photos .weekly-document-link {display:inline-flex;gap:4px;padding:5px 7px;border-radius:6px;background:#e8f2ec;color:#155740}
    .weekly-document-link:not([href]) {opacity:.65}
    .weekly-photos img {display:block;width:88px;height:66px;object-fit:contain;border-radius:6px;background:#eef6f1}
    .weekly-journal-list {display:grid;gap:8px;list-style:none;padding:0;margin:0}
    .weekly-journal-entry {padding:10px 12px;border:1px solid #dce7e0;border-radius:8px;background:#fff;min-width:0}
    .weekly-journal-entry-head {display:flex;align-items:baseline;justify-content:space-between;gap:4px 12px;flex-wrap:wrap}
    .weekly-journal-entry-head time {color:#155740;font-weight:750}
    .weekly-journal-entry-head .sub {display:inline;margin-left:6px}
    .weekly-journal-text {margin:8px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}
    .weekly-project-conclusion {margin:0;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.6}
    .weekly-journal-composer {border:1px solid #c7d6ce;border-radius:8px;background:#fff;min-width:0}
    .weekly-journal-composer:focus-within {outline:2px solid #155740;outline-offset:1px}
    .weekly-form .weekly-journal-composer textarea {display:block;border:0;outline:0;background:transparent}
    .weekly-staged-photos:not([hidden]) {display:flex;flex-wrap:wrap;gap:8px;padding:8px;margin:0;border-top:1px solid #dce7e0;list-style:none}
    .weekly-staged-photos li {display:grid;gap:4px;justify-items:start;max-width:100%;padding:5px;border:1px solid #dce7e0;border-radius:6px;overflow-wrap:anywhere}
    .weekly-staged-photos img {display:block;width:100px;height:76px;object-fit:contain;background:#eef6f1;border-radius:4px}
    .weekly-project-link {text-align:left}
    .weekly-participants {display:grid;gap:4px;overflow-wrap:anywhere}
    .weekly-subject-date {display:inline-flex;align-items:center;flex-wrap:wrap;gap:6px}
    .weekly-subject-week {padding:2px 6px;border-radius:6px;background:#e0efe6;color:#155740;font-size:11px;font-weight:700;white-space:nowrap}
    .weekly-overview-toolbar {display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px}
    .weekly-overview-toolbar .weekly-perimeters {display:flex;flex-direction:row;flex-wrap:wrap;gap:4px;padding:4px;border-radius:10px;background:#eff4f1;margin:0;min-width:0}
    .weekly-perimeters button {font:inherit;font-size:13px;font-weight:600;min-height:38px;padding:6px 12px;border:1px solid transparent;border-radius:7px;background:transparent;color:#194e3c;cursor:pointer}
    .weekly-perimeters button:hover {border-color:#aac5b6}
    .weekly-perimeters button[aria-pressed=true] {background:#155740;border-color:#155740;color:white}
    .weekly-export-button {display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:42px;padding:8px 13px;font:inherit;font-size:13px;font-weight:700;border:1px solid #acc6b7;border-radius:8px;background:white;color:#155740;cursor:pointer}
    .weekly-export-button:hover {background:#edf6f0}
    .weekly-form .weekly-mail-editor textarea {min-height:180px}
    .weekly-export-button span {font-size:10px;border-radius:4px;padding:3px 4px;background:#e0efe6;letter-spacing:.05em}
    .weekly-perimeter-label {display:block;margin-top:4px}
    .weekly-overview .weekly-subject-card {padding:0;overflow:hidden;min-width:0}
    .weekly-overview .weekly-subject-table {margin:0;border:0;width:100%}
    .weekly-overview .weekly-subject-table :is(th,td) {padding:13px 16px}
    .weekly-subject-table td {overflow-wrap:anywhere}
    .weekly-subject-state {display:inline-block;padding:4px 8px;border-radius:8px;font-weight:700}
    .weekly-subject-state[data-state="development"] {background:#e8f1fa;color:#24567c}
    .weekly-subject-state[data-state="blocked"] {background:#fde7e5;color:#8f2924}
    .weekly-subject-state[data-state="resolved"] {background:#e2f2e7;color:#165636}
    .weekly-subject-state[data-state="dispo"] {background:#d7efe5;color:#11452f}
    .weekly-subject-blocked-since {display:block;margin-top:4px;font-size:11px;color:#42574d}
    .weekly-subject-table .weekly-project-link {font-size:14px}
    #content .weekly-stack dt {font-weight:700}
    .weekly-stack dd {margin:4px 0 0;overflow-wrap:anywhere}
    .weekly-stack .table-wrap {min-width:0}
    #nav .nav-weekly-short {display:none}
    .weekly-personal {margin-top:16px}
    .weekly-personal > .card-head,.weekly-team-roles > .card-head {flex-wrap:wrap;gap:8px}
    .weekly-personal > .card-head h3,.weekly-team-roles > .card-head h3 {margin:0}
    .weekly-personal > .card-head [data-weekly-toggle-personal] {display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 6px 0 0;border:0;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
    [data-weekly-toggle-personal][aria-expanded="false"] [aria-hidden] {transform:rotate(-90deg)}
    .weekly-personal [data-weekly-personal-body][hidden] {display:none}
    .weekly-personal:has([data-weekly-personal-body][hidden]) > .card-head {margin-bottom:0}
    .weekly-team-roles {margin:0 0 16px}
    .weekly-team-role-grid {display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:0}
    .weekly-team-role-grid > div {padding:12px;border:1px solid #d9e5de;border-radius:8px;background:#f7faf8}
    .weekly-team-role-grid dt {font-weight:750;color:#123e2f}
    .weekly-team-role-grid dd {margin:5px 0 0;color:#42574d;line-height:1.45}
    @media (max-width:980px) { .weekly-team-role-grid {grid-template-columns:repeat(2,minmax(0,1fr))} }
    @media (max-width:520px) { .weekly-team-role-grid {grid-template-columns:minmax(0,1fr)} }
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
      .weekly-meeting-table tbody {display:grid;gap:16px}
      .weekly-meeting-table tr {display:block;border:1px solid #d9e5de;border-radius:10px;overflow:hidden}
      .weekly-meeting-table td {display:block;width:auto;min-width:0;padding:10px;white-space:normal}
      .weekly-meeting-table td[data-field-label]::before {content:attr(data-field-label);display:block;margin-bottom:4px;font-weight:700;color:#155740}
      .weekly-meeting-table tr[data-collapsed] td:first-child::before {display:none}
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

  // Both catalogue tabs share the same mould IDs and project links.
  function toolingGroups(project) {
    const records = data.moulds || [];
    const ids = project?.moulds || [];
    const sets = records.filter(record => record.mouldCategory === 'Sertissage');
    const setIds = new Set(sets.map(record => String(record.id)));
    return [
      ['Moules associés', ids.filter(id => !setIds.has(id)), records.filter(record => record.mouldCategory !== 'Sertissage'), 'mould-link'],
      ['Jeux de pose associés', ids.filter(id => setIds.has(id)), sets, 'mould-link']
    ];
  }

  function subjectRelations(project, selectedOnly = false) {
    const groups = [
      ['Pièces associées', project.parts, data.parts, 'part-link'],
      ...toolingGroups(project),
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
  const isActionPending = action => action.completed !== true && action.notCompleted !== true;
  const parisActionWeek = () => weekLabel(productionDateTime(new Date(), false).date);
  function validActionWeek(value) {
    try { return parseActionWeek(value); }
    catch { return ''; } // Ignore invalid weeks in legacy records.
  }
  function actionDueWeek(action) {
    return validActionWeek(action.postponedToWeek) || validActionWeek(action.targetWeek);
  }
  function actionPlanningWeeks(action, due = actionDueWeek(action), includeTransfers = false) {
    // Include displaced weeks for display, not in exports of actions without a start.
    const start = validActionWeek(action.startWeek) ||
      (includeTransfers && action.postponedToWeek && isActionPending(action) && validActionWeek(action.targetWeek));
    if (!start || !due || start >= due) return [due];
    const weeks = [];
    const firstYear = Number(start.slice(0, 4));
    const lastYear = Number(due.slice(0, 4));
    for (let year = firstYear; year <= lastYear; year++) {
      const first = year === firstYear ? Number(start.slice(-2)) : 1;
      // December 28 always belongs to the year's last ISO week (52 or 53).
      const last = Number((year === lastYear ? due : weekLabel(`${year}-12-28`)).slice(-2));
      for (let n = first; n <= last; n++) weeks.push(`${year}-W${String(n).padStart(2, '0')}`);
    }
    return weeks;
  }
  const isTransferWeek = (week, original, due) => Boolean(original && week >= original && week < due);
  const isTransferDestination = (week, original, due) => Boolean(original && original < due && week === due);
  function planningSlot(item, week) {
    const original = item.action.postponedToWeek && validActionWeek(item.action.targetWeek);
    if (isTransferWeek(week, original, item.week) && (week === original || isActionPending(item.action))) {
      return {...item, week, movedTo:item.week};
    }
    return {...item, week, movedFrom:isTransferDestination(week, original, item.week) ? original : ''};
  }
  function completedActionWeek(action, dueWeek) {
    const {date} = productionDateTime(action.completedAt, false);
    // Older completed actions do not always have a recorded completion time.
    return date ? {week:weekLabel(date), inferred:false} : {week:dueWeek, inferred:true};
  }
  function isActionLate(action, week = parisActionWeek()) {
    const due = actionDueWeek(action);
    return isActionPending(action) && Boolean(due && due < week);
  }
  const showsActionDelay = action => isActionLate(action) ||
    (isActionPending(action) && action.delayed === true && !action.postponedToWeek);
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
    const copyProblem = problem => {
      const copy = Object.fromEntries(keys.filter(key => Object.hasOwn(problem, key))
        .map(key => [key, structuredClone(problem[key])]));
      if (hasProblemContent(problem) && !copy.startedOn) copy.startedOn = source.date;
      return copy;
    };
    return {
      ...copyProblem(source),
      ...(source.unlinkedActions ? {unlinkedActions:structuredClone(source.unlinkedActions)} : {}),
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

  function utcDay(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return NaN;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date.getTime() / 86400000 : NaN;
  }

  function weekSubjects(week) {
    return projects().flatMap(project => {
      const meeting = sortedMeetings(project).find(item => weekLabel(item.date) === week);
      return meeting ? [{project, meeting}] : [];
    });
  }

  function editSubjectMeetingDate(project, meeting, week = '') {
    const [start, end] = weekBounds(meeting.date);
    const initialDate = meeting.date;
    showForm(`Modifier la date de réunion · ${escape(project.name)}`, `
      <label>Date de réunion<input type="date" name="date" required value="${escape(initialDate)}"${week ? ` min="${start}" max="${end}"` : ''}></label>
      ${week ? `<p class="sub">Semaine ${week} : du ${shortDate(start)} au ${shortDate(end)}.</p>` :
        '<button type="button" class="link-btn" data-weekly-set-today>Aujourd’hui</button><p class="sub">La semaine du compte rendu suit la date choisie. Son contenu est conservé.</p>'}`, form => {
      const date = form.get('date');
      const targetWeek = weekLabel(date);
      if (targetWeek === '—') throw new Error('Choisissez une date valide.');
      if (week && targetWeek !== week) throw new Error('Choisissez une date dans la semaine sélectionnée.');
      const current = findProject(project.id)?.meetings?.find(item => item.id === meeting.id);
      if (!current || current.date !== initialDate) throw new Error('Ce compte rendu a changé. Rouvrez l’éditeur pour réessayer.');
      const previousDate = current.date;
      if (date === previousDate) return;
      current.date = date;
      try { save(); }
      catch (error) { current.date = previousDate; throw error; }
    }, {success: 'Date de réunion mise à jour'});
    dialog.querySelector('[data-weekly-set-today]')?.addEventListener('click', () => {
      dialog.querySelector('[name="date"]').value = productionDateTime(new Date(), false).date;
    });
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
      if (selectedWeek === week) selectedWeek = targetWeek;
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
      next = () => meetingForm(project, null, date);
    }, {submitLabel: 'Continuer', success: '', afterSave: () => next?.()});
  }

  function listedSubjects() {
    return selectedWeek ? weekSubjects(selectedWeek) : projects().map(project => ({project, meeting: sortedMeetings(project)[0]}));
  }

  function overview() {
    const query = searchText($('#globalSearch').value.trim());
    const matchesProject = project => (!activePerimeter || project.perimeter === activePerimeter) && (searchText(selectedWeek) === query || searchText([
      project.name, ...roles.map(([key]) => project[key]), ...(project.parts || []), ...(project.moulds || []), ...(project.machines || [])
    ].join(' ')).includes(query));
    const navigation = `<nav class="weekly-perimeters" aria-label="Filtrer par périmètre">${[['', 'Tous les périmètres'], ...perimeters].map(([key, label]) =>
      `<button type="button" data-weekly-perimeter="${key}" aria-pressed="${key === activePerimeter}">${label}</button>`).join('')}</nav>`;
    const toolbar = `<div class="card weekly-overview-toolbar">${navigation}<div class="weekly-project-heading-actions">
      ${canPrepareWeeklyMail() ? '<button type="button" class="weekly-export-button" data-weekly-email>Préparer un e-mail</button>' : ''}
      <button type="button" class="weekly-export-button" data-weekly-export aria-label="Exporter le compte rendu hebdomadaire en PDF"><span aria-hidden="true">PDF</span> Exporter le compte rendu</button></div></div>`;
    const matches = listedSubjects().filter(({project}) => matchesProject(project));
    if (!matches.length) {
      const message = query ? 'Aucun sujet ne correspond à la recherche.' : activePerimeter ? 'Aucun sujet dans ce périmètre.' : selectedWeek ? 'Aucun sujet pour cette semaine.' : 'Aucun sujet enregistré.';
      return `<div class="weekly-stack weekly-overview">${toolbar}<section class="card"><p class="empty">${message}</p></section></div>`;
    }
    return `<div class="weekly-stack weekly-overview">${toolbar}<section class="card weekly-subject-card"><div class="table-wrap"><table class="weekly-subject-table" role="table" aria-label="Sujets suivis">
      <thead><tr><th>Sujet</th><th>Intervenants</th><th>${selectedWeek ? 'Réunion' : 'Dernière mise à jour'}</th><th>État</th>${canEdit() ? '<th>Actions</th>' : ''}</tr></thead>
      <tbody role="rowgroup">${matches.map(({project, meeting: latest}) => {
        const participants = [...new Set(roles.map(([key]) => (project[key] || '').trim()).filter(Boolean))];
        return `<tr role="row"><td role="cell"><button type="button" class="relation-link weekly-project-link" data-weekly-open="${escape(project.id)}">${escape(project.name)}</button>${activePerimeter ? '' : `<span class="sub weekly-perimeter-label">${perimeters.get(project.perimeter) || 'À classer'}</span>`}</td>
          <td role="cell" data-label="Intervenants"><div class="weekly-participants">${participants.map(name => `<span>${escape(name)}</span>`).join('') || '—'}</div></td>
          <td role="cell" data-label="${selectedWeek ? 'Réunion' : 'Dernière mise à jour'}">${subjectMeetingDate(project, latest)}</td>
          <td role="cell" data-label="État">${subjectStateMarkup(project)}</td>
          ${canEdit() ? `<td role="cell"><button type="button" class="relation-link" data-weekly-edit-row="${escape(project.id)}" aria-label="Modifier le projet ${escape(project.name)}">Modifier</button></td>` : ''}</tr>`;
      }).join('')}</tbody></table></div></section></div>`;
  }

  function subjectStateMarkup(project) {
    const state = subjectStates.get(project.subjectState);
    if (!state) return '—';
    const since = project.subjectState === 'blocked' && project.blockedSince
      ? `<span class="weekly-subject-blocked-since">Depuis le <time datetime="${escape(project.blockedSince)}">${escape(shortDate(project.blockedSince))}</time></span>`
      : '';
    return `<span class="weekly-subject-state" data-state="${project.subjectState}">${state}</span>${since}`;
  }

  function subjectMeetingDate(project, meeting) {
    if (!meeting) return '—';
    const date = escape(meetingLabel(meeting));
    const week = weekLabel(meeting.date);
    const dateMarkup = canEdit()
      ? `<button type="button" class="relation-link" data-weekly-edit-date="${escape(project.id)}" aria-label="Modifier la date de réunion de ${escape(project.name)} (${date})">${date}</button>`
      : `<span>${date}</span>`;
    return `<span class="weekly-subject-date">${dateMarkup}${week === '—' ? '' : `<span class="weekly-subject-week" title="${week}">${week.slice(-3)}</span>`}</span>`;
  }

  function personalWeeklyProjects() {
    const name = currentMemberName;
    return projects().filter(project => roles.some(([key]) => isSamePerson(project[key], name)) ||
      (project.meetings || []).some(meeting => isSamePerson(meeting.attendees, name) ||
        meetingActions(meeting).some(({action}) => isSamePerson(actionActors(action), name))));
  }

  function personalWeeklyTopics() {
    const rows = personalWeeklyProjects().map(project => {
      const latest = sortedMeetings(project)[0];
      const perimeter = perimeters.get(project.perimeter) || 'À classer';
      return `<button type="button" class="my-related-row" data-weekly-from-dashboard="${escape(project.id)}"><span><b>${escape(perimeter)}</b></span><strong>${escape(project.name)}</strong><span>${latest ? weekLabel(latest.date) : '—'}</span><i>›</i></button>`;
    }).join('');
    return `<section class="card my-related-section weekly-personal"><div class="card-head">
      <h3><button type="button" data-weekly-toggle-personal aria-controls="weekly-personal-topics" aria-expanded="${!personalTopicsCollapsed}"><span aria-hidden="true">▾</span> Mes sujets hebdomadaires</button></h3>
      <button type="button" class="link-btn" data-weekly-from-dashboard="">Voir tout →</button></div>
      <div id="weekly-personal-topics" data-weekly-personal-body${personalTopicsCollapsed ? ' hidden' : ''}>${rows || '<div class="my-empty">Aucun sujet associé.</div>'}</div>
    </section>`;
  }

  function dashboardTeamRoles() {
    return `<section class="card weekly-team-roles" aria-labelledby="weekly-team-roles-heading">
      <div class="card-head"><h3 id="weekly-team-roles-heading">Rôles dans l’équipe</h3></div>
      <dl class="weekly-team-role-grid">${roles.map(([, label, , description]) =>
        `<div><dt>${escape(label)}</dt><dd>${escape(description)}</dd></div>`).join('')}</dl>
    </section>`;
  }

  function mobilePersonalOverview() {
    const date = productionDateTime(new Date(), false).date;
    const thisWeek = weekLabel(date);
    const later = new Date(date + 'T00:00:00Z');
    later.setUTCDate(later.getUTCDate() + 7);
    const nextWeek = weekLabel(later.toISOString().slice(0, 10));
    const ownActor = personKey(currentMemberName);
    const personalProjects = personalWeeklyProjects();
    // The latest report is the current state; earlier reports may contain copies of the same actions.
    const personalActions = personalProjects.flatMap(project => {
      const latest = sortedMeetings(project)[0];
      if (!latest || !ownActor) return [];
      return meetingActions(latest).flatMap(({action, problem}, actionIndex) => {
        if (!actionActors(action).some(name => personKey(name) === ownActor)) return [];
        return [{project, problem, action, meetingId:latest.id, actionIndex, week:actionDueWeek(action)}];
      });
    });
    const current = personalActions.filter(entry => entry.week === thisWeek);
    const done = personalActions.filter(({action, week}) => action.completed === true &&
      completedActionWeek(action, week).week === thisWeek).length;
    const next = personalActions.filter(entry => entry.week === nextWeek && isActionPending(entry.action)).length;
    const overdue = personalActions.filter(entry => isActionLate(entry.action, thisWeek))
      .sort((a, b) => a.week.localeCompare(b.week));
    const overdueRows = overdue.map(({project, problem, action, week, meetingId, actionIndex}) =>
      `<li><button type="button" class="link-btn" data-weekly-from-dashboard="${escape(project.id)}" ${planningActionTarget(meetingId, actionIndex)}><strong>${escape(action.text || 'Action à préciser')}</strong><small>${escape([week, project.name, problem?.issues].filter(Boolean).join(' · '))}</small></button></li>`).join('');
    const count = (id, label, value, note = '') => `<div data-personal-count="${id}"><dt>${label}</dt><dd>${value}${note ? `<small>${note}</small>` : ''}</dd></div>`;
    return `<section class="card tm-personal-overview" aria-labelledby="tm-personal-name">
      <h2 id="tm-personal-name">${escape(currentMemberName)}</h2>
      <dl class="tm-personal-counts">
        ${count('projects', 'Projets suivis', personalProjects.length)}
        ${count('current', 'À terminer cette semaine', current.filter(entry => isActionPending(entry.action)).length, thisWeek)}
        ${count('done', 'Terminées cette semaine', done, thisWeek)}
        ${count('next', 'À faire la semaine prochaine', next, nextWeek)}
      </dl>
      <h3>Actions en retard <span class="tm-overdue-count">${overdue.length}</span></h3>
      ${overdueRows ? `<ul class="tm-personal-overdue">${overdueRows}</ul>` : '<p class="sub">Aucune action en retard.</p>'}
    </section>`;
  }

  function dashboardActionTimeline() {
    const date = productionDateTime(new Date(), false).date;
    const thisWeek = weekLabel(date);
    const previousDate = new Date(`${date}T00:00:00Z`);
    previousDate.setUTCDate(previousDate.getUTCDate() - 7);
    const lastWeek = weekLabel(previousDate.toISOString().slice(0, 10));
    const ownActor = personKey(currentMemberName);
    const {items, people} = globalPlanningItems();
    if (ownActor) people.set(ownActor, currentMemberName);
    const current = dashboardActor === '' || people.has(dashboardActor) ? dashboardActor : ownActor;
    const pending = items.filter(item => item.action && isActionPending(item.action) && (!current || item.actors.has(current)));
    const group = (title, week, status) => {
      // Last week's carry-over list only includes actions that actually fell due.
      const actions = pending.filter(item => week === thisWeek ? item.plannedWeeks.includes(week) : item.week === week)
        .map(item => planningSlot(item, week));
      const label = planningCount(actions, 'action', status);
      return `<div class="weekly-dashboard-action-group" data-week="${week}">
        <h5>${title} <span class="sub">· ${week}</span></h5>
        ${actions.length ? `<details class="weekly-timeline-marker" data-pending${expandedDashboardWeeks.has(week) ? ' open' : ''}><summary>${label}</summary>${globalPlanningItemList(actions)}</details>` : `<p class="sub">${label}</p>`}
      </div>`;
    };
    const options = [...people].sort((a, b) => a[1].localeCompare(b[1], 'fr')).map(([key, name]) =>
      `<option value="${escape(key)}"${key === current ? ' selected' : ''}>${escape(name)}${key === ownActor ? ' (moi)' : ''}</option>`).join('');
    return `<section class="weekly-role-summary weekly-dashboard-planning" aria-labelledby="weekly-dashboard-planning-title">
      <div class="card-head"><h4 id="weekly-dashboard-planning-title">Planning hebdomadaire des actions</h4>
        <label class="weekly-week-filter">Acteur <select data-weekly-dashboard-actor><option value="">Tous les acteurs</option>${options}</select></label>
      </div>
      <div class="weekly-dashboard-action-groups">${group('Cette semaine', thisWeek, 'à faire')}${group('Semaine dernière', lastWeek, 'à reporter')}</div>
    </section>`;
  }

  function globalPlanningItems() {
    const items = [];
    const people = new Map();
    for (const project of projects()) {
      const meeting = sortedMeetings(project)[0];
      if (!meeting) continue;
      // Match the full meetingActions order before filtering or grouping cards by week.
      let actionIndex = 0;
      for (const {problem, actions} of meetingActionGroups(meeting)) {
        const actors = new Set();
        for (const action of actions) {
          const actionActorKeys = new Set();
          for (const name of actionActors(action)) {
            const actor = personKey(name);
            if (!people.has(actor)) people.set(actor, name);
            actionActorKeys.add(actor);
            actors.add(actor);
          }
          const week = actionDueWeek(action);
          items.push({type: 'actions', project, problem, action, meetingId:meeting.id, actionIndex,
            week, plannedWeeks:actionPlanningWeeks(action, week, true), actors: actionActorKeys});
          actionIndex++;
        }
        const date = problem?.resolutionDueDate;
        if (Number.isFinite(utcDay(date))) {
          items.push({type: 'problems', project, problem, week: weekLabel(date), actors});
        }
      }
    }
    return {items, people};
  }

  function blockedPlanningSubjects(people, day) {
    const todayDay = utcDay(day);
    return projects().filter(project => project.subjectState === 'blocked').map(project => {
      const actors = new Set();
      for (const [role] of roles) {
        const name = project[role];
        const actor = personKey(name);
        if (!actor) continue;
        actors.add(actor);
        if (!people.has(actor)) people.set(actor, name.trim());
      }
      const elapsed = todayDay - utcDay(project.blockedSince);
      const week = Number.isFinite(elapsed) ? weekLabel(project.blockedSince) : '';
      let duration = 'Date de début non renseignée';
      if (week) {
        const fullWeeks = Math.floor(elapsed / 7);
        if (elapsed < 0) duration = 'Début du blocage à venir';
        else if (fullWeeks === 0) duration = 'Depuis moins d’une semaine';
        else duration = `Depuis ${fullWeeks} semaine${fullWeeks === 1 ? '' : 's'}`;
      }
      return {type: 'subjects', project, week, actors, duration};
    });
  }

  const planningStatusLabels = {done:'Terminée', unfinished:'Non réalisée', late:'Action retardée', postponed:'Reportée', todo:'À faire'};
  function planningStatus(action) {
    if (action.completed === true) return 'done';
    if (action.notCompleted === true) return 'unfinished';
    if (showsActionDelay(action)) return 'late';
    return action.postponedToWeek ? 'postponed' : 'todo';
  }

  function planningActionTarget(meetingId, actionIndex, week = '') {
    return `data-plan-meeting="${escape(meetingId)}" data-plan-action="${actionIndex}" data-plan-action-week="${escape(week)}"`;
  }

  function globalPlanningItemList(items, currentWeek = '') {
    if (!items?.length) return '';
    return `<ul class="weekly-global-items">${items.map(({type, project, problem, action, week, duration, meetingId, actionIndex, movedTo, movedFrom}) => {
      if (type === 'subjects') {
        return `<li><button type="button" class="weekly-global-item" data-weekly-from-dashboard="${escape(project.id)}" data-weekly-dashboard-subject><strong>${escape(project.name)}</strong><small>${subjectStates.get('blocked')} · ${escape(duration)}</small></button></li>`;
      }
      const status = movedTo ? 'moved-out' : action && planningStatus(action);
      const transfer = movedTo ? 'Reportée vers ' + movedTo : movedFrom ? 'Reportée depuis ' + movedFrom : '';
      const done = action ? status === 'done' : problemStateLabel(problem.problemState) === 'Terminé';
      const overdue = action ? status === 'late' : !done && week && week < currentWeek;
      const title = action ? action.text || 'Action à préciser' : problem.issues || 'Problème';
      const note = action
        ? [project.name, actionActors(action).join(', ') || 'Non attribué',
          movedFrom && status === 'postponed' ? '' : planningStatusLabels[status]].filter(Boolean).join(' · ')
        : `${project.name} · ${done ? 'Résolu' : overdue ? 'En retard' : 'Résolution prévue'}`;
      const comment = action ? '' : String(problem.comment ?? '').trim();
      const target = action ? `data-plan-status="${status}"${movedFrom && status === 'postponed' ? ' data-weekly-moved-in' : ''} ${planningActionTarget(meetingId, actionIndex, week)}` : 'data-resolution';
      return `<li><button type="button" class="weekly-global-item" data-weekly-from-dashboard="${escape(project.id)}" ${target}${done ? ' data-done' : ''}${overdue ? ' data-overdue' : ''}${comment ? ` data-weekly-problem-comment="${escape(comment)}"` : ''}>${transfer ? `<span class="plan-transfer">${escape(transfer)}</span>` : ''}<strong>${escape(title)}</strong><small>${escape(note)}</small></button></li>`;
    }).join('')}</ul>`;
  }

  function hideProblemComment() {
    problemCommentCard?.removeAttribute('aria-describedby');
    problemCommentCard = null;
    problemCommentTooltip.hidden = true;
  }

  function showProblemComment(card) {
    if (!card || card === problemCommentCard) return;
    hideProblemComment();
    problemCommentCard = card;
    (card.closest('dialog') || document.body).append(problemCommentTooltip);
    problemCommentTooltip.textContent = card.dataset.weeklyProblemComment;
    problemCommentTooltip.hidden = false;
    card.setAttribute('aria-describedby', problemCommentTooltip.id);
    const anchor = card.getBoundingClientRect();
    const {offsetWidth: width, offsetHeight: height} = problemCommentTooltip;
    const {clientWidth, clientHeight} = document.documentElement;
    const gap = 8;
    const left = Math.max(gap, Math.min(anchor.left, clientWidth - width - gap));
    const top = anchor.bottom + height + 2 * gap <= clientHeight ? anchor.bottom + gap : Math.max(gap, anchor.top - height - gap);
    problemCommentTooltip.style.left = `${left}px`;
    problemCommentTooltip.style.top = `${top}px`;
  }

  const globalMonthName = new Intl.DateTimeFormat('fr-FR', {month:'long', timeZone:'UTC'});
  const hiddenPlanningYear = 2025;
  const globalPlanningTypes = [
    ['actions', 'Actions', 'action', 'Actions sans semaine cible'],
    ['problems', 'Problèmes', 'problème'],
    ['subjects', 'Sujets', 'sujet', 'Sujets bloqués sans date de début']
  ];

  function globalPlanningMonthWeeks(year, month) {
    const thursday = new Date(Date.UTC(year, month, 1));
    thursday.setUTCDate(1 + (4 - thursday.getUTCDay() + 7) % 7);
    const weeks = [];
    while (thursday.getUTCMonth() === month) {
      weeks.push(weekLabel(thursday.toISOString().slice(0, 10)));
      thursday.setUTCDate(thursday.getUTCDate() + 7);
    }
    return weeks;
  }

  function planningCount(items, label = 'action', suffix = '') {
    const moved = items.filter(item => item.movedTo).length;
    const active = items.length - moved;
    return `${active} ${label}${active > 1 ? 's' : ''}${suffix ? ' ' + suffix : ''}` + (moved ? ` · ${moved} report${moved > 1 ? 's' : ''}` : '');
  }

  function globalPlanningMonth(year, month, currentWeek, weeks, heading, nearby) {
    const label = month === 'nearby' ? '3 semaines' : globalMonthName.format(Date.UTC(year, month, 1));
    let rows = '';
    const active = new Set();
    const labels = month === 'nearby' ? nearby.keys() : globalPlanningMonthWeeks(year, month);
    for (const week of labels) {
      const items = weeks.get(week) || [];
      for (const item of items) if (!item.movedTo) active.add(item.action || item);
      const open = planningWeekOverrides.get(week) ?? true;
      rows += `<tr><th scope="row"${week === currentWeek ? ' aria-current="true"' : ''}>
        <button type="button" data-plan-week="${week}" aria-expanded="${open}" aria-controls="plan-${week}">${week}${nearby.has(week) ? `<small>${nearby.get(week)}</small>` : ''}</button>
        </th><td><span class="sub"${open ? ' hidden' : ''}>${planningCount(items)}</span>
        <div id="plan-${week}"${open ? '' : ' hidden'}>${globalPlanningItemList(items, currentWeek) || '<span class="sub">Aucune action</span>'}</div></td></tr>`;
    }
    const table = `<div class="weekly-global-table-wrap"><table class="weekly-global-calendar" aria-label="${label} ${year}"><thead><tr><th scope="col">Semaine</th><th scope="col">${heading}</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    return {label, count:active.size, table};
  }

  function globalPlanningGrid(year, months, selectedMonth, currentWeek, weeks, itemLabel) {
    return `<div class="weekly-global-grid">${months.map((label, month) => {
      if (selectedMonth !== '' && Number(selectedMonth) !== month) return '';
      const tiles = globalPlanningMonthWeeks(year, month).map(week => {
        const items = weeks.get(week) || [];
        const preview = items.slice(0, 2);
        const hidden = items.length - preview.length;
        return `<li class="weekly-global-grid-week" data-week="${week}"><div class="weekly-global-grid-header">
          <strong${week === currentWeek ? ' aria-current="true"' : ''}>${week}</strong>
          ${items.length ? `<button type="button" class="weekly-global-grid-more" data-weekly-global-expand="${week}" aria-label="Agrandir la semaine ${week}">+${hidden || ''}</button>` : ''}
        </div><span class="sub">${planningCount(items, itemLabel)}</span>${globalPlanningItemList(preview, currentWeek)}</li>`;
      }).join('');
      return `<section class="weekly-global-grid-month"><h5>${label}</h5><ul class="weekly-global-grid-weeks">${tiles}</ul></section>`;
    }).join('')}</div>`;
  }

  function dashboardPlanningData(day) {
    const {items: entries, people} = globalPlanningItems();
    // Show one card per week, including a marker for any displaced deadline.
    const items = [];
    for (const item of entries) {
      if (!item.action) {
        items.push(item);
        continue;
      }
      const original = item.action.postponedToWeek && validActionWeek(item.action.targetWeek);
      for (const week of item.plannedWeeks) items.push(planningSlot(item, week));
      if (original && original < item.week && !item.plannedWeeks.includes(original)) {
        items.push(planningSlot(item, original));
      }
    }
    for (const item of blockedPlanningSubjects(people, day)) items.push(item);
    const {actor: selectedActor, perimeter = '', type = 'actions'} = dashboardPlanningFilters;
    const actor = people.has(selectedActor) ? selectedActor : '';
    const filtered = items.filter(item => {
      const scope = perimeters.has(item.project.perimeter) ? item.project.perimeter : 'unclassified';
      const year = Number(item.week.slice(0, 4));
      return year !== hiddenPlanningYear && item.type === type && (!actor || item.actors.has(actor)) && (!perimeter || perimeter === scope);
    });
    return {items, people, actor, perimeter, type, filtered};
  }

  function planningPeriod() {
    const day = today();
    const currentWeek = weekLabel(day);
    const thursday = new Date(`${day}T00:00:00Z`);
    thursday.setUTCDate(thursday.getUTCDate() + 4 - (thursday.getUTCDay() || 7));
    const currentYear = thursday.getUTCFullYear();
    const currentMonth = thursday.getUTCMonth();
    const nearby = new Map(['Semaine dernière', 'Cette semaine', 'Semaine prochaine'].map((label, index) => {
      const date = new Date(thursday);
      date.setUTCDate(date.getUTCDate() + (index - 1) * 7);
      return [weekLabel(date.toISOString().slice(0, 10)), label];
    }));
    const {year: selectedYear, layout = 'list'} = dashboardPlanningFilters;
    const grid = layout === 'grid';
    const month = dashboardPlanningFilters.month ?? (grid ? '' : selectedYear ? String(currentMonth) : 'nearby');
    const requestedYear = Number(selectedYear || currentYear);
    const year = requestedYear === hiddenPlanningYear ? hiddenPlanningYear + 1 : requestedYear;
    return {day, currentWeek, currentMonth, currentYear, nearby, layout, grid, month, year};
  }

  function exportPlanning() {
    const {nearby, month, year} = planningPeriod();
    const months = Array.from({length:12}, (_, i) => globalPlanningMonthWeeks(year, i));
    const yearWeeks = months.flat();
    const periods = new Map();
    const periodOption = (key, label, weeks, title = label) => {
      periods.set(key, {weeks, period:title});
      return `<option value="${key}"${key === month ? ' selected' : ''}>${escape(label)}</option>`;
    };
    const recent = [...nearby.keys()];
    const periodOptions = `
      ${periodOption('nearby', '3 semaines · ' + recent.join(' · '), recent, recent.join(' · '))}
      ${recent.map(week => periodOption(week, nearby.get(week) + ' · ' + week, [week], week)).join('')}
      ${periodOption('', 'Toute l’année ' + year, yearWeeks, String(year))}
      <optgroup label="Mois de ${year}">${months.map((weeks,i) => periodOption(String(i),
        globalMonthName.format(Date.UTC(year,i,1)) + ' ' + year, weeks)).join('')}</optgroup>
      <optgroup label="Autres semaines de ${year}">${yearWeeks.filter(week => !nearby.has(week))
        .map(week => periodOption(week, week, [week])).join('')}</optgroup>`;
    const {items, people} = globalPlanningItems();
    const filter = key => content.querySelector(`select[data-weekly-global-filter="${key}"]`);
    const choices = key => Array.from(filter(key).options, o =>
      `<option value="${escape(o.value)}"${o.selected ? ' selected' : ''}>${escape(o.text)}</option>`).join('');
    showForm('Exporter les actions', `
      <label>Période<select name="period">${periodOptions}</select></label>
      <label>Périmètre<select name="scope">${choices('perimeter')}</select></label>
      <details class="weekly-action-actors export-actors">
        <summary>Acteurs <span class="sub" data-export-summary></span></summary>
        ${checklistOption('allActors','all','Tous les acteurs',!filter('actor').value)}
        <input type="search" data-weekly-filter aria-label="Rechercher un acteur" placeholder="Rechercher un acteur">
        <div class="weekly-options">${Array.from(filter('actor').options).filter(o => o.value)
          .map(o => checklistOption('actor',o.value,o.text,o.selected)).join('')}</div>
      </details>
      <label class="export-choice"><input type="checkbox" name="unscheduled"> Inclure les actions sans échéance</label>
      <p class="sub">Planning par acteur, puis par échéance. Une action partagée figure sous chaque responsable.</p>`,
    form => {
      const {weeks, period} = periods.get(form.get('period'));
      const scope = form.get('scope');
      const selectedActors = new Set(form.getAll('actor'));
      const allActors = form.has('allActors');
      if (!allActors && !selectedActors.size) throw new Error('Sélectionnez au moins un acteur ou « Tous les acteurs ».');
      const groups = new Map();
      for (const item of items) {
        const {project, action, week, actors} = item;
        if (!action || (week ? !actionPlanningWeeks(action, week).some(w => weeks.includes(w)) : !form.has('unscheduled'))) continue;
        const zone = perimeters.has(project.perimeter) ? project.perimeter : 'unclassified';
        if (scope && zone !== scope) continue;
        const status = planningStatus(action);
        for (const key of actors.size ? actors : ['']) {
          if (!allActors && !selectedActors.has(key)) continue;
          if (!groups.has(key)) groups.set(key, {name:people.get(key) || 'Non attribué', rows:[]});
          groups.get(key).rows.push({week, start:action.startWeek, project:project.name,
            text:action.text || 'Action à préciser', status});
        }
      }
      if (!groups.size) throw new Error('Aucune action pour cette période et ces filtres. Modifiez la sélection.');
      const compare = new Intl.Collator('fr', {numeric:true, sensitivity:'base'}).compare;
      const schedule = [...groups.values()].sort((a,b) => compare(a.name,b.name));
      for (const group of schedule) group.rows.sort((a,b) =>
        (a.week || '9999').localeCompare(b.week || '9999') || compare(a.project,b.project) || compare(a.text,b.text));
      window.WeeklyReportPdf.download({schedule, week:period, fileTag:`${scope || 'tous'}-${weeks.length === 1 ? weeks[0] : weeks[0] + '-' + weeks.at(-1)}`,
        scope:perimeters.get(scope) || (scope ? 'À classer' : 'Tous les périmètres')});
    }, {readOnly:true, submitLabel:'Télécharger le PDF', success:'Planning téléchargé', lockDuringSave:true});
    const picker = dialog.querySelector('.export-actors');
    const all = picker.querySelector('[name=allActors]');
    const boxes = [...picker.querySelectorAll('[name=actor]')];
    function updateSummary() {
      const names = boxes.filter(box => box.checked).map(box => box.parentElement.textContent.trim());
      picker.querySelector('[data-export-summary]').textContent = all.checked ? 'Tous les acteurs'
        : names.join(', ') || 'Aucun acteur sélectionné';
    }
    picker.addEventListener('change', ({target}) => {
      if (target === all && all.checked) boxes.forEach(box => { box.checked = false; });
      if (target.name === 'actor' && target.checked) all.checked = false;
      updateSummary();
    });
    updateSummary();
  }

  function dashboardGlobalPlanning(openMonths) {
    const {day, currentWeek, currentMonth, currentYear, nearby, layout, grid, month, year} = planningPeriod();
    const {items, people, actor, perimeter, type, filtered} = dashboardPlanningData(day);
    const [, heading, itemLabel, unscheduledLabel] = globalPlanningTypes.find(([key]) => key === type);
    const weeks = new Map();
    const unscheduled = [];
    for (const item of filtered) {
      if (!item.week) {
        unscheduled.push(item);
        continue;
      }
      if (!weeks.has(item.week)) weeks.set(item.week, []);
      weeks.get(item.week).push(item);
    }
    const years = [...new Set([currentYear - 1, currentYear, currentYear + 1, year,
      ...items.filter(item => item.week).map(item => Number(item.week.slice(0, 4)))])]
      .filter(value => value !== hiddenPlanningYear).sort((a, b) => a - b);
    const months = Array.from({length: 12}, (_, index) => globalMonthName.format(Date.UTC(year, index, 1)));
    const option = (value, label, active) => `<option value="${escape(value)}"${String(value) === String(active) ? ' selected' : ''}>${escape(label)}</option>`;
    const actors = [['', 'Tous les acteurs'], ...[...people].sort((a, b) => a[1].localeCompare(b[1], 'fr'))];
    const scopes = [['', 'Tous les périmètres'], ...perimeters, ['unclassified', 'À classer']];
    const calendarMarkup = grid ? globalPlanningGrid(year, months, month, currentWeek, weeks, itemLabel) : month === '' ? months.map((_, index) => {
      const calendar = globalPlanningMonth(year, index, currentWeek, weeks, heading, nearby);
      const open = openMonths ? openMonths.has(String(index)) : year === currentYear && index === currentMonth;
      return `<details class="weekly-global-month" data-month="${index}"${open ? ' open' : ''}><summary>${calendar.label} <span class="sub">${calendar.count} ${itemLabel}${calendar.count > 1 ? 's' : ''}</span></summary>${calendar.table}</details>`;
    }).join('') : globalPlanningMonth(year, month === 'nearby' ? month : Number(month), currentWeek, weeks, heading, nearby).table;
    return `<section class="weekly-role-summary weekly-global-planning" aria-labelledby="weekly-global-title">
      <div class="card-head"><h4 id="weekly-global-title">Planning global</h4>
        <div class="weekly-global-filters">
          <label class="weekly-week-filter">Année <select data-weekly-global-filter="year">${years.map(value => option(value, value, year)).join('')}</select></label>
          <label class="weekly-week-filter">${grid ? 'Mois' : 'Période'} <select data-weekly-global-filter="month">${grid ? '' : option('nearby', '3 semaines', month)}${option('', 'Toute l’année', month)}${months.map((label, index) => option(index, label, month)).join('')}</select></label>
          <label class="weekly-week-filter">Acteur <select data-weekly-global-filter="actor">${actors.map(([key, label]) => option(key, label, actor)).join('')}</select></label>
          <label class="weekly-week-filter">Périmètre <select data-weekly-global-filter="perimeter">${scopes.map(([key, label]) => option(key, label, perimeter)).join('')}</select></label>
          <button type="button" class="link-btn" data-export-planning>Exporter les actions</button>
        </div>
      </div>
      <div class="weekly-global-types" role="radiogroup" aria-label="Affichage">${[['list', 'Liste'], ['grid', 'Grille']].map(([key, label]) =>
        `<label><input type="radio" name="weekly-global-layout" value="${key}" data-weekly-global-filter="layout"${key === layout ? ' checked' : ''}>${label}</label>`).join('')}</div>
      <p class="sub">${grid ? 'Chaque semaine figure dans le mois de son jeudi.' : 'Cliquez sur une semaine pour afficher ou masquer ses actions.'}</p>
      ${calendarMarkup}
      ${unscheduled.length ? `<details class="weekly-global-unscheduled"><summary>${unscheduledLabel} (${unscheduled.length})</summary>${globalPlanningItemList(unscheduled)}</details>` : ''}
    </section>`;
  }

  function showGlobalPlanningWeek(week) {
    const day = today();
    const {type, filtered} = dashboardPlanningData(day);
    const items = filtered.filter(item => item.week === week);
    if (!items.length || dialog.open) return;
    const [, heading] = globalPlanningTypes.find(([key]) => key === type);
    dialog.innerHTML = `<h2 id="weekly-dialog-title">${heading} · ${escape(week)}</h2><div class="weekly-global-week-detail">${globalPlanningItemList(items, weekLabel(day))}</div><div class="weekly-actions"><button type="button" class="back-btn" data-weekly-close-planning autofocus>Fermer</button></div>`;
    dialog.showModal();
  }

  function openDashboardWeeklyItem(link) {
    if (!link || !['dashboard', 'mine'].includes(view)) return false;
    if (dialog.open) dialog.close();
    const project = findProject(link.dataset.weeklyFromDashboard);
    const actionIndex = Number(link.dataset.planAction);
    const isAction = Number.isInteger(actionIndex) && actionIndex >= 0;
    const meeting = isAction ? meetingFor(project, link.dataset.planMeeting)
      : project && !link.hasAttribute('data-weekly-dashboard-subject') ? sortedMeetings(project)[0] : null;
    if (isAction && (!meeting || !meetingActions(meeting)[actionIndex])) {
      toast('Cette action est introuvable. Actualisez le planning.');
      return true;
    }
    openSubject(project, meeting);
    if (isAction) {
      const action = meetingActions(meeting)[actionIndex].action;
      const week = link.dataset.planActionWeek;
      const due = actionDueWeek(action);
      meetingActionFilters.week = week && actionPlanningWeeks(action, due, true).includes(week) ? week : due || 'unscheduled';
      expandedWeeklySections.add(weeklySectionKey(meeting.id, 'actions'));
    }
    selectedWeek = '';
    activePerimeter = '';
    view = 'reports';
    render();
    if (isAction) {
      const row = content.querySelector('.weekly-action-list')?.children[actionIndex];
      if (row) {
        row.tabIndex = -1;
        row.focus({preventScroll:true});
        row.scrollIntoView({block:'center', inline:'nearest'});
      }
    }
    return true;
  }

  const weeklyReportMeeting = (project, end) => sortedMeetings(project)
    .find(item => Number.isFinite(utcDay(item.date)) && item.date <= end);

  function reportActions(meeting, week) {
    if (!meeting) return [];
    return meetingActions(meeting).flatMap(({action}) => {
      const due = actionDueWeek(action);
      let status;
      if (action.completed) {
        if (completedActionWeek(action, due).week !== week) return [];
        status = 'done';
      } else if (action.targetWeek === week && action.postponedToWeek && due > week) {
        status = 'postponed';
      } else if (due === week) {
        status = action.delayed && !action.postponedToWeek && !action.notCompleted ? 'postponed' : 'unfinished';
      } else return [];
      const notes = [String(action.comment || '').trim()];
      if (action.delayReason) notes.push('Motif : ' + action.delayReason);
      return [{status, actor:actionActors(action).join(', ') || 'Non attribué',
        text:action.text || 'Action à préciser', comment:notes.filter(Boolean).join('\n'),
        postponedTo:status === 'postponed' ? action.postponedToWeek || '' : ''}];
    });
  }

  async function reportProduction(project, cloud, userId) {
    if (!isProduction(project)) return null;
    const remote = cloud?.enabled && userId;
    const [orders, readings] = remote ? await Promise.all([
      cloud.listWeeklyReferenceOrders(project.id), cloud.listWeeklyProductionReadings(project.id)
    ]).catch(() => { throw new Error(`Production indisponible pour « ${project.name} ». Relancez l’export.`); })
      : [referenceOrdersByProject.get(project.id)?.rows, actualProductionByProject.get(project.id)];
    if (!orders || !readings) throw new Error(`Production indisponible pour « ${project.name} ».`);
    const latest = latestProductionQuantities(readings, orders);
    const reminders = [];
    const pilot = project.pilot?.trim() || 'Pilote production';
    const lead = project.projectLead?.trim() || 'Chef de projet';
    if (!orders.length) reminders.push(`${lead} et ${pilot} : merci de renseigner les objectifs de production (référence, quantité et délai).`);
    if (!latest.size) reminders.push(`${pilot} : merci d’ajouter au moins un relevé de production.`);
    const progress = orders.map(order => ({
      reference:order.reference, target:Number(order.quantity),
      deadline:order.delivery_date ? `${shortDate(order.delivery_date)} · ${weekLabel(order.delivery_date)}` : '',
      produced:latest.get(productionReferenceKey(order.reference))?.quantity ?? null
    }));
    // Surplus on one reference cannot fulfil another reference's target.
    const total = progress.length > 1 ? {
      reference:'Avancement du projet',
      target:progress.reduce((sum,row) => sum + row.target, 0),
      produced:progress.some(row => row.produced !== null)
        ? progress.reduce((sum,row) => sum + Math.min(row.target, row.produced ?? 0), 0) : null
    } : null;
    return {reminders, progress, total};
  }

  async function reportJournal(project, start, end, cloud, userId) {
    const entries = cloud?.enabled && userId
      ? await cloud.listWeeklyJournal(project.id).catch(() => {
          throw new Error(`Journal indisponible pour « ${project.name} ». Relancez l’export.`);
        })
      : projectJournal(project);
    return entries.filter(entry => entry.date >= start && entry.date <= end)
      .sort((a,b) => a.date.localeCompare(b.date) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')))
      .map(entry => ({
        date:shortDate(entry.date), author:entry.author || '—', text:entry.text || '',
        photos:(entry.photos || []).filter(file => file?.path).length
      }));
  }

  async function exportReport(perimeter, date, {subjects = projects()} = {}) {
    const week = weekLabel(date);
    const [start, end] = weekBounds(date);
    const monday = new Date(end + 'T00:00:00Z');
    monday.setUTCDate(monday.getUTCDate() + 1);
    const nextDate = monday.toISOString().slice(0,10);
    const nextWeek = weekLabel(nextDate);
    const nextPeriod = weekBounds(nextDate).map(shortDate).join(' au ');
    const groups = exportGroups.filter(([key]) => !perimeter || perimeter === key)
      .map(([key, label]) => ({key, label, subjects: []}));
    const cloud = window.MoldCloud;
    const userId = cloud?.getUserId?.();
    const source = subjects.filter(project => !perimeter || project.perimeter === perimeter);
    const projectNames = new Intl.Collator('fr', {numeric:true, sensitivity:'base', ignorePunctuation:true});
    const scopeRank = project => perimeters.has(project.perimeter)
      ? exportGroups.findIndex(([key]) => key === project.perimeter) : exportGroups.length;
    const plannedProjects = [...source].sort((a,b) =>
      scopeRank(a) - scopeRank(b) || projectNames.compare(a.name,b.name));
    const nextActions = plannedProjects.flatMap(project => {
      const meeting = weeklyReportMeeting(project, end);
      if (!meeting) return [];
      return meetingActions(meeting)
        .filter(({action}) => isActionPending(action) && actionDueWeek(action) === nextWeek)
        .map(({action}) => ({
          text:action.text || 'Action à préciser', subject:project.name,
          perimeter:perimeters.get(project.perimeter) || 'À classer',
          actor:actionActors(action).join(', ') || 'Non attribué',
          postponed:action.postponedToWeek === nextWeek
        }));
    });
    const selected = await Promise.all(source.map(async project => ({
      perimeter:project.perimeter, name:project.name,
      actions:reportActions(weeklyReportMeeting(project, end), week),
      journal:await reportJournal(project, start, end, cloud, userId),
      production:await reportProduction(project, cloud, userId)
    })));
    if (userId && cloud.getUserId() !== userId) throw new Error('Votre session a changé. Relancez l’export.');
    const counts = {done:0, unfinished:0, postponed:0};
    for (const subject of selected) {
      for (const action of subject.actions) counts[action.status]++;
      if (!subject.actions.length && !subject.journal.length && !subject.production) continue;
      (groups.find(group => group.key === subject.perimeter) || groups.at(-1))?.subjects.push(subject);
    }
    return {week, scope:perimeters.get(perimeter) || 'Tous les périmètres', counts,
      nextWeek, nextPeriod, nextActions,
      groups:groups.filter(group => group.subjects.length)};
  }

  function canPrepareWeeklyMail() {
    const cloud = window.MoldCloud;
    return cloud?.enabled && cloud.getRole() === 'admin' && !!cloud.getUserId();
  }

  async function weeklyMailRecipients(subjects, date) {
    const cloud = window.MoldCloud;
    const [, end] = weekBounds(date);
    const participants = subjects.flatMap(project => {
      const meeting = weeklyReportMeeting(project, end);
      return [...roles.map(([key]) => project[key]), ...(meeting?.attendees || []),
        ...(meeting ? meetingActions(meeting).flatMap(({action}) => actionActors(action)) : [])];
    });
    const names = new Map(participants.map(name => [personKey(name), String(name ?? '').trim()]).filter(([key]) => key));
    if (!names.size) return {recipients:[], unavailable:[]};
    const matchesByName = new Map();
    for (const member of await cloud.listActiveMembers()) {
      const key = personKey(member.display_name);
      if (!names.has(key)) continue;
      if (!matchesByName.has(key)) matchesByName.set(key, new Set());
      matchesByName.get(key).add(member.user_id);
    }
    const uniqueId = key => matchesByName.get(key)?.size === 1 ? [...matchesByName.get(key)][0] : null;
    const ids = [...names.keys()].map(uniqueId).filter(Boolean);
    const addresses = new Map((await cloud.listWeeklyMailAddresses(ids)).map(item => [item.user_id, String(item.email || '').trim()]));
    const recipients = [];
    const unavailable = [];
    const seen = new Set();
    for (const [key, name] of names) {
      const email = addresses.get(uniqueId(key)) || '';
      if (!window.WeeklyReportEmail.validAddress(email)) unavailable.push(name);
      else if (!seen.has(email.toLowerCase())) {
        seen.add(email.toLowerCase());
        recipients.push({name, email});
      }
    }
    return {recipients, unavailable};
  }

  function showWeeklyMail() {
    if (!canPrepareWeeklyMail() || dialog.open) return;
    const cloud = window.MoldCloud;
    const userId = cloud.getUserId();
    const date = productionDateTime(new Date(), false).date;
    const scopes = [['', 'Tous les périmètres'], ['creil', 'Creil'], ['viry', 'Viry']];
    const subjectList = perimeter => projects().filter(project => !perimeter || project.perimeter === perimeter);
    let draft;
    showForm('Préparer un e-mail', `<label>Périmètre<select name="perimeter">
      ${scopes.map(([key,label]) => `<option value="${key}"${activePerimeter === key ? ' selected' : ''}>${label}</option>`).join('')}
      </select></label><p class="sub" data-weekly-mail-subject-count aria-live="polite"></p>
      <p class="sub">Un seul compte rendu PDF et un seul brouillon pour le périmètre sélectionné.</p>`, async form => {
      const perimeter = form.get('perimeter');
      if (!scopes.some(([key]) => key === perimeter)) throw new Error('Choisissez un périmètre.');
      const subjects = structuredClone(subjectList(perimeter));
      if (!subjects.length) throw new Error('Aucun sujet dans ce périmètre.');
      if (!canPrepareWeeklyMail() || cloud.getUserId() !== userId) throw new Error('Votre session a changé. Relancez la préparation.');
      const from = String(cloud.getMember()?.email || cloud.getUserEmail()).trim();
      if (!window.WeeklyReportEmail.validAddress(from)) throw new Error('Aucune adresse d’expéditeur valide pour votre compte.');
      const contacts = await weeklyMailRecipients(subjects, date);
      if (!canPrepareWeeklyMail() || cloud.getUserId() !== userId) throw new Error('Votre session a changé. Relancez la préparation.');
      if (!contacts.recipients.length) throw new Error('Aucun intervenant de ce périmètre n’a d’adresse e-mail disponible.');
      const report = await exportReport(perimeter, date, {subjects});
      if (!canPrepareWeeklyMail() || cloud.getUserId() !== userId) throw new Error('Votre session a changé. Relancez la préparation.');
      draft = {report, from, ...contacts};
    }, {readOnly:true, submitLabel:'Continuer', success:'', lockDuringSave:true, afterSave:() => editWeeklyMail(draft, userId)});
    const chooser = dialog.querySelector('form');
    const scope = chooser.elements.namedItem('perimeter');
    const summary = chooser.querySelector('[data-weekly-mail-subject-count]');
    const updateSubjects = () => {
      const count = subjectList(scope.value).length;
      summary.textContent = count > 1 ? `${count} sujets inclus dans le compte rendu.`
        : count === 1 ? '1 sujet inclus dans le compte rendu.' : 'Aucun sujet dans ce périmètre.';
    };
    scope.addEventListener('change', updateSubjects);
    updateSubjects();
  }

  function editWeeklyMail({report, from, recipients, unavailable}, userId) {
    const email = window.WeeklyReportEmail;
    const name = report.scope;
    const stem = `Compte-rendu-${report.week}-${email.safeFilename(name).slice(0, 60)}`;
    const pdfName = `${stem}.pdf`;
    const body = 'Bonjour,\n\nVeuillez trouver ci-joint le compte rendu de cette semaine ainsi que le planning prévisionnel des actions pour la semaine prochaine.\n\nCordialement,';
    showForm('Brouillon du compte rendu', `<div class="weekly-mail-editor weekly-stack">
      <p class="sub">Expéditeur : ${escape(from)}. Aucun e-mail ne sera envoyé depuis ToolManager.</p>
      <p class="sub">Tous les destinataires cochés recevront le PDF complet : ${escape(name)}.</p>
      <fieldset><legend>Destinataires</legend><div class="weekly-options">${recipients.map(({name, email}) =>
        checklistOption('recipient', email, `${name} · ${email}`, true)).join('')}</div>
        ${unavailable.length ? `<p class="sub">Adresse indisponible : ${escape(unavailable.join(', '))}.</p>` : ''}</fieldset>
      <label>Objet<input name="subject" required maxlength="250" value="${escape(`Compte rendu ${report.week} - ${name}`.slice(0, 250))}"></label>
      <label>Message<textarea name="message" required>${escape(body)}</textarea></label>
      <p class="sub">PDF joint automatiquement : <strong>${escape(pdfName)}</strong></p>
      <label>Ajouter des pièces jointes<input type="file" name="extraAttachments" multiple></label>
      <p class="sub">Ouvrez le fichier .eml téléchargé dans Thunderbird pour vérifier et envoyer le message.</p>
    </div>`, async form => {
      const sessionMatches = () => canPrepareWeeklyMail() && window.MoldCloud.getUserId() === userId;
      if (!sessionMatches()) throw new Error('Votre session a changé. Relancez la préparation.');
      const allowed = new Set(recipients.map(item => item.email));
      const selected = [...new Set(form.getAll('recipient'))];
      if (!selected.length || selected.some(value => !allowed.has(value))) throw new Error('Sélectionnez au moins un destinataire de ce périmètre.');
      const subject = String(form.get('subject') || '').trim();
      const message = String(form.get('message') || '').trim();
      if (!subject || !message) throw new Error('Renseignez l’objet et le message.');
      const pdf = new File([await window.WeeklyReportPdf.build(report)], pdfName, {type:'application/pdf'});
      const attachments = [pdf, ...form.getAll('extraAttachments').filter(file => file.name)];
      const blob = await email.build({from, recipients:selected, subject, body:message, attachments});
      if (!sessionMatches()) throw new Error('Votre session a changé. Relancez la préparation.');
      email.download(blob, stem);
    }, {readOnly:true, submitLabel:'Télécharger le brouillon', success:'Brouillon téléchargé', lockDuringSave:true});
  }

  function projectReportSection(project) {
    const files = (project.reportDocuments || []).filter(file => file?.path);
    const body = files.length ? `<ul class="weekly-report-files">${files.map(file => {
        const name = escape(file.name || 'Document');
        const path = escape(file.path);
        const previewable = ['PDF', 'PPTX', 'DOCX'].includes(window.ToolDocumentViewer?.fileIcon(file));
        const filename = previewable
          ? `<button type="button" class="relation-link weekly-report-preview" data-weekly-preview-report="${path}" aria-label="Prévisualiser ${name}">${name}<small>Aperçu</small></button>`
          : `<span>${name}</span>`;
        const deleting = pendingProjectReportDeletes.has(file.path);
        const remove = canManageProjectReports() ? `<button type="button" class="relation-link weekly-report-delete" data-weekly-delete-report="${path}" aria-label="Supprimer ${name}"${deleting ? ' disabled' : ''}>${deleting ? 'Suppression…' : 'Supprimer'}</button>` : '';
        return `<li>${filename}<div class="weekly-report-file-actions"><a class="weekly-document-link" data-weekly-document="${path}" data-weekly-document-name="${name}" target="_blank" rel="noopener noreferrer" aria-label="Télécharger ${name}">Télécharger</a>${remove}</div></li>`;
      }).join('')}</ul>` : '<p class="sub">Aucun rapport ajouté à ce projet.</p>';
    const headerAction = canManageProjectReports() ? '<button type="button" class="weekly-export-button" data-weekly-add-project-report>＋ Ajouter des documents</button>' : '';
    return collapsibleWeeklySection(project.id, 'reports', 'Rapports du projet', body, {headerAction, count:files.length});
  }

  async function deleteProjectReport(projectId, path, button) {
    if (!canManageProjectReports() || pendingProjectReportDeletes.has(path)) return;
    const file = findProject(projectId)?.reportDocuments?.find(item => item.path === path);
    if (!file || !confirm(`Supprimer définitivement « ${file.name || 'Document'} » des rapports du projet ?`)) return;
    pendingProjectReportDeletes.add(path);
    button.disabled = true;
    let removed = false;
    try {
      removed = await window.MoldCloud.removeAchatAttachment(path);
      if (!removed) throw new Error('Impossible de supprimer le fichier.');
      const current = findProject(projectId);
      if (current?.reportDocuments?.some(item => item.path === path)) {
        current.reportDocuments = current.reportDocuments.filter(item => item.path !== path);
        save();
      }
      toast('Rapport supprimé.');
    } catch (error) {
      toast(removed ? 'Fichier supprimé, mais la liste n’a pas pu être enregistrée.' : (error.message || 'Impossible de supprimer le rapport.'));
    } finally {
      pendingProjectReportDeletes.delete(path);
      button.disabled = false;
      if (view === 'reports' && selectedId === projectId) render();
    }
  }

  function addProjectReports(projectId) {
    if (!canManageProjectReports() || !findProject(projectId)) return;
    const accept = projectReportExtensions.map(extension => '.' + extension).join(',');
    showForm('Ajouter des rapports au projet', `<label>Documents<input type="file" name="reports" accept="${accept}" multiple required></label>
      <p class="sub">PDF, Word, Excel, PowerPoint, texte ou images · 10 Mo maximum par fichier.</p>`, async form => {
      if (!canManageProjectReports()) throw new Error('Vous ne pouvez pas ajouter de rapport.');
      const files = form.getAll('reports');
      if (!files.length || files.some(file => !file.size || file.size > projectReportMaxSize ||
        !projectReportExtensions.includes(file.name.split('.').pop()?.toLowerCase()))) {
        throw new Error('Sélectionnez des documents compatibles et non vides, de 10 Mo maximum chacun.');
      }
      const cloud = window.MoldCloud;
      const uploaded = [];
      try {
        for (const file of files) {
          const documentFile = new File([file], file.name, {type: 'application/octet-stream', lastModified: file.lastModified});
          uploaded.push(await cloud.uploadAchatAttachment(`rapport-projet-${projectId}-${newId()}`, documentFile));
        }
        const current = findProject(projectId);
        if (!current || !canManageProjectReports()) throw new Error('Ce projet ne peut plus être modifié.');
        const previous = current.reportDocuments;
        current.reportDocuments = [...(previous || []), ...uploaded];
        try { save(); }
        catch (error) { current.reportDocuments = previous; throw error; }
      } catch (error) {
        await Promise.allSettled(uploaded.map(file => cloud.removeAchatAttachment(file.path)));
        throw error;
      }
    }, {submitLabel: 'Ajouter les documents', success: 'Rapports ajoutés'});
  }

  function showWeeklyExport() {
    const perimeter = activePerimeter;
    const date = productionDateTime(new Date(), false).date;
    showForm('Exporter le compte rendu hebdomadaire',
      `<p><strong>Périmètre :</strong> ${escape(perimeters.get(perimeter) || 'Tous les périmètres')}</p><p class="sub">Actions et journal de la semaine, suivi de production et planning de la semaine prochaine.</p>`,
      async () => window.WeeklyReportPdf.download(await exportReport(perimeter, date)),
      {readOnly:true, submitLabel:'Télécharger le PDF', success:'PDF téléchargé', lockDuringSave:true});
  }

  const euroCurrency = new Intl.NumberFormat('fr-FR', {style: 'currency', currency: 'EUR'});
  const euroMoney = cents => euroCurrency.format(cents / 100);

  function expenseSection(project) {
    const expenses = project.expenses || [];
    const total = expenses.reduce((sum, expense) => sum + (expense.amountCents ?? 0), 0);
    const editable = canEdit();
    const body = `<p class="sub">Total saisi : <strong>${euroMoney(total)}</strong> · Hors montants des achats liés</p>
      ${expenses.length ? `<ul class="weekly-expense-list">${expenses.map(expense => `<li><div><strong>${escape(expense.label || 'Dépense')} · ${expense.amountCents == null ? 'Montant non renseigné' : euroMoney(expense.amountCents)}</strong>
        ${expense.purchases?.length ? `<div>${linkedRecords(expense.purchases, data.purchases, 'purchase-link', purchaseLabel)}</div>` : ''}</div>
        ${editable ? `<div class="weekly-expense-actions"><button type="button" class="relation-link" data-weekly-expense="${escape(expense.id)}">Modifier</button><button type="button" class="relation-link weekly-remove-expense" data-weekly-remove-expense="${escape(expense.id)}">Supprimer</button></div>` : ''}</li>`).join('')}</ul>` : '<p class="sub">Aucune dépense enregistrée.</p>'}`;
    const headerAction = editable ? '<button type="button" class="link-btn" data-weekly-expense>＋ Ajouter une dépense</button>' : '';
    return collapsibleWeeklySection(project.id, 'expenses', 'Dépenses du projet', body, {headerAction});
  }

  function expenseForm(project, expenseId) {
    const existing = (project.expenses || []).find(expense => expense.id === expenseId);
    if (expenseId && !existing) return;
    showForm(existing ? 'Modifier la dépense' : 'Ajouter une dépense', `
      <label>Intitulé (facultatif)<input name="label" maxlength="160" value="${escape(existing?.label)}"></label>
      <label>Montant (€) (facultatif)<input name="amount" type="number" min="0" max="999999999.99" step="0.01" value="${existing?.amountCents == null ? '' : (existing.amountCents / 100).toFixed(2)}"></label>
      ${checklist('purchases', 'Achats associés à la dépense', data.purchases, existing?.purchases, purchaseLabel)}`, fields => {
      const amount = String(fields.get('amount') || '').trim().replace(',', '.');
      if (amount && !/^\d{1,9}(?:\.\d{1,2})?$/.test(amount)) throw new Error('Saisissez un montant supérieur ou égal à zéro, avec deux décimales au maximum.');
      const current = findProject(project.id);
      if (!current) throw new Error('Ce sujet est introuvable.');
      const previous = current.expenses;
      const expenses = [...(previous || [])];
      const index = expenses.findIndex(expense => expense.id === expenseId);
      if (expenseId && index < 0) throw new Error('Cette dépense est introuvable.');
      const record = {id: expenseId || newId(), label: String(fields.get('label') || '').trim(),
        amountCents: amount ? Math.round(Number(amount) * 100) : null, purchases: fields.getAll('purchases')};
      if (index < 0) expenses.push(record);
      else expenses[index] = record;
      current.expenses = expenses;
      try { save(); }
      catch (error) { current.expenses = previous; throw error; }
    });
  }

  function removeExpense(project, expenseId) {
    if (!canEdit()) return;
    const previous = project.expenses;
    const expense = previous?.find(item => item.id === expenseId);
    if (!expense || !confirm(`Supprimer « ${expense.label || 'Dépense'} » ? Les achats associés seront conservés.`)) return;
    project.expenses = previous.filter(item => item.id !== expenseId);
    try { save(); }
    catch (error) { project.expenses = previous; toast(error.message); return; }
    render();
    toast('Dépense supprimée');
  }

  function detail(project) {
    const headerAction = canEdit() ? '<button type="button" class="primary-btn" data-weekly-add-meeting>＋ Ajouter un compte rendu</button>' : '';
    return `<div class="weekly-stack">
      <div><button type="button" class="back-btn" data-weekly-back>← Retour aux sujets</button></div>
      <section class="card weekly-stack weekly-meeting-card"><div class="card-head weekly-project-heading"><h3>${escape(project.name)}</h3>${canEdit() ? '<button type="button" class="relation-link" data-weekly-edit>Modifier le projet</button>' : ''}</div>
        <p class="sub">${perimeters.get(project.perimeter) || 'Périmètre à renseigner'}</p>
        ${projectReportSection(project)}
        ${journalMarkup(project)}
        ${roleSummary(project)}
        ${projectProductionMarkup(project)}
        ${operationFlowMarkup(project)}
        ${collapsibleWeeklySection(project.id, 'relations', 'Fiches associées', subjectRelations(project))}
        ${expenseSection(project)}
        ${collapsibleWeeklySection(project.id, 'meetings', 'Comptes rendus de réunion', meetingTable(project), {headerAction})}
        ${projectConclusionSection(project)}
      </section>
      </div>`;
  }

  function projectConclusionSection(project) {
    const summary = project.projectConclusion;
    const body = summary?.text
      ? `<p class="weekly-project-conclusion">${escape(summary.text)}</p>${conclusionTimestamp(summary.updatedAt)}`
      : '<p class="sub">Aucune conclusion rédigée pour ce projet.</p>';
    const headerAction = canEdit() ? `<button type="button" class="link-btn" data-weekly-edit-conclusion>${summary?.text ? 'Modifier' : 'Rédiger'} la conclusion</button>` : '';
    return collapsibleWeeklySection(project.id, 'conclusion', 'Conclusion', body, {headerAction});
  }

  function editProjectConclusion(project) {
    if (!canEdit() || dialog.open) return;
    const initial = project.projectConclusion;
    showForm('Conclusion du projet', `<label class="weekly-large-editor">Bilan du projet
      <textarea name="projectConclusion" autofocus placeholder="Résultats obtenus, difficultés rencontrées et prochaines étapes…">${escape(initial?.text)}</textarea></label>`, fields => {
      const current = findProject(project.id);
      if (!current) throw new Error('Ce projet est introuvable.');
      const previous = current.projectConclusion;
      if (previous?.updatedAt !== initial?.updatedAt || previous?.text !== initial?.text) {
        throw new Error('La conclusion a changé. Copiez votre texte et rouvrez la conclusion avant de la modifier.');
      }
      const text = fields.get('projectConclusion').trim();
      if (text === (previous?.text || '')) return;
      if (text) current.projectConclusion = {text, updatedAt:new Date().toISOString()};
      else delete current.projectConclusion;
      try { save(); }
      catch (error) {
        if (previous === undefined) delete current.projectConclusion;
        else current.projectConclusion = previous;
        throw error;
      }
    });
  }

  function roleSummary(project) {
    const body = `<dl class="weekly-fields">${roles.map(([key, label, defaultWork]) => `<div><dt>${label}</dt><dd>${escape(project[key] || 'Non attribué')}<span class="sub">${escape(project.roleResponsibilities?.[key] || defaultWork)}</span></dd></div>`).join('')}</dl>`;
    const headerAction = canEdit() ? '<button type="button" class="link-btn" data-weekly-edit>Modifier les rôles</button>' : '';
    return collapsibleWeeklySection(project.id, 'roles', 'Rôles et responsabilités', body, {headerAction});
  }

  const journals = new Map();
  const projectJournal = project => journals.get(project.id)?.rows ??
    (Array.isArray(project.journalEntries) ? project.journalEntries : []);
  function canEditJournal(project, entry) {
    if (!project) return false;
    const cloud = window.MoldCloud;
    if (!cloud?.enabled) return canEdit();
    const member = cloud.getMember();
    if (!member?.active || !journals.get(project.id)?.rows) return false;
    if (entry && (!entry.author_id || entry.author_id !== cloud.getUserId())) return false;
    const name = member.display_name?.trim().toLowerCase();
    return canEdit() || !!name && roles.some(([key]) => project[key]?.trim().toLowerCase() === name);
  }

  async function refreshJournal(projectId) {
    const cloud = window.MoldCloud;
    const user = cloud?.getUserId?.();
    if (!projectId || !cloud?.enabled || !user) return;
    const previous = journals.get(projectId);
    let next;
    try { next = {rows:await cloud.listWeeklyJournal(projectId)}; }
    catch {
      next = {error:true, rows:previous?.rows};
    }
    if (cloud.getUserId() !== user || journals.get(projectId) !== previous ||
        JSON.stringify(previous) === JSON.stringify(next)) return;
    journals.set(projectId,next);
    const project = findProject(projectId);
    const section = content.querySelector('#weekly-meeting-journal-body')?.closest('section');
    if (project && section && selectedId === projectId && view === 'reports') {
      section.outerHTML = journalMarkup(project);
      loadWeeklyAttachments(content.querySelector('#weekly-meeting-journal-body'));
    }
  }

  function journalMarkup(project) {
    const entries = [...projectJournal(project)].sort((a, b) => b.date.localeCompare(a.date) ||
      String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    const editable = canEditJournal(project);
    const warning = journals.get(project.id)?.error ? '<p role="alert">Journal non synchronisé. Rouvrez le sujet.</p>' : '';
    const body = entries.length ? `<ul class="weekly-journal-list">${entries.map(entry => {
        const photos = (entry.photos || []).filter(file => file?.path);
        return `<li class="weekly-journal-entry" data-weekly-journal-entry>
          <div class="weekly-journal-entry-head"><div><time datetime="${escape(entry.date)}">${escape(shortDate(entry.date))}</time>
          ${entry.author ? `<span class="sub">${escape(entry.author)}</span>` : ''}</div>
          ${canEditJournal(project, entry) ? `<button type="button" class="link-btn" data-weekly-edit-journal="${escape(entry.id)}">Modifier l’entrée</button>` : ''}</div>
          ${entry.text ? `<p class="weekly-journal-text">${escape(entry.text)}</p>` : ''}
          ${photos.length ? `<div class="weekly-photos">${photos.map(file => {
            const name = escape(file.name || 'Photo');
            return `<div class="weekly-photo-item"><a data-weekly-photo="${escape(file.path)}" target="_blank" rel="noopener noreferrer" aria-label="Ouvrir ${name}"><span>${name}</span></a></div>`;
          }).join('')}</div>` : ''}</li>`;
      }).join('')}</ul>` : '<p class="sub">Aucune entrée dans le journal.</p>';
    const headerAction = editable ? '<button type="button" class="link-btn" data-weekly-add-journal>＋ Ajouter une entrée</button>' : '';
    return collapsibleWeeklySection(project.id, 'journal', 'Journal du projet', warning + body, {headerAction, count:entries.length});
  }

  function editJournalEntry(project, entryId) {
    const entry = projectJournal(project).find(item => item.id === entryId);
    if (entryId && !entry) return;
    const allowed = () => canEditJournal(findProject(project.id), entry);
    if (!allowed() || dialog.open || project.id !== selectedId) return;
    const inline = content.querySelector('.weekly-cell-form [data-weekly-field-input]');
    if (inline) { inline.focus(); return; }
    const cloud = window.MoldCloud;
    const userId = cloud?.getUserId?.();
    const canAttach = !!cloud?.canManageAttachments?.();
    const entrySnapshot = JSON.stringify(entry);
    const entryKey = entry?.id || newId();
    const staged = [];
    showForm(entry ? 'Modifier l’entrée du journal' : 'Ajouter une entrée au journal', `
      <label>Date<input type="date" name="journalDate" required value="${escape(entry?.date || productionDateTime(new Date(), false).date)}"></label>
      <label for="weekly-journal-text">Que s’est-il passé ?</label>
      <div class="weekly-large-editor weekly-journal-composer">
        <textarea id="weekly-journal-text" name="journalText" maxlength="8000"${canAttach ? ' aria-describedby="weekly-journal-paste-help" placeholder="Écrivez ici ou collez une image…"' : ''}>${escape(entry?.text)}</textarea>
        ${canAttach ? '<ul class="weekly-staged-photos" aria-live="polite" hidden></ul>' : ''}
      </div>
      ${canAttach ? `<p class="sub" id="weekly-journal-paste-help">Collez une image directement ici (Ctrl+V / ⌘+V). JPG, PNG ou WebP, 3 Mo par photo, 8 photos par entrée.</p>
        <p class="weekly-error" data-weekly-journal-error role="status" hidden></p>` : ''}`, async form => {
      const date = String(form.get('journalDate') || '');
      const text = String(form.get('journalText') || '').trim();
      if (!Number.isFinite(utcDay(date))) throw new Error('Choisissez une date valide.');
      if (text.length > 8000) throw new Error('Le texte ne peut pas dépasser 8 000 caractères.');
      if (!text && !staged.length && !entry?.photos?.length) throw new Error('Écrivez une note ou ajoutez une photo.');
      const uploadKey = `journal:${entryKey}`;
      const currentProject = () => {
        const current = findProject(project.id);
        if (!allowed() || cloud?.getUserId?.() !== userId || !current) throw new Error('Ce projet ne peut plus être modifié.');
        if (entry && JSON.stringify(projectJournal(current).find(item => item.id === entry.id)) !== entrySnapshot) {
          throw new Error('Cette entrée a changé. Rouvrez l’éditeur pour réessayer.');
        }
        return current;
      };
      currentProject();
      if (staged.length && !cloud?.canManageAttachments?.()) throw new Error('Vous ne pouvez plus joindre de photos.');
      const uploaded = [];
      pendingPhotoUploads.add(uploadKey);
      try {
        for (const file of staged) uploaded.push(await cloud.uploadPannePhoto(`journal-${project.id}-${entryKey}-${newId()}`, file));
        const current = currentProject();
        const previous = current.journalEntries;
        const now = new Date().toISOString();
        const updated = {id:entryKey, date, text, author:entry?.author || window.MoldCloud?.getMember?.()?.display_name || '',
          createdAt:entry?.createdAt || now, updatedAt:now, photos:[...(entry?.photos || []), ...uploaded]};
        if (cloud?.enabled) {
          const saved = await cloud.writeWeeklyJournal(project.id, updated, entry);
          if (cloud.getUserId() !== userId) return;
          journals.set(project.id,{rows:[...projectJournal(current).filter(row => row.id !== saved.id), saved]});
          return;
        }
        current.journalEntries = entry ? projectJournal(current).map(item => item.id === entry.id ? updated : item)
          : [...projectJournal(current), updated];
        try { save(); }
        catch (error) {
          if (previous === undefined) delete current.journalEntries;
          else current.journalEntries = previous;
          throw error;
        }
      } catch (error) {
        if (cloud?.getUserId?.() === userId) await Promise.allSettled(uploaded.map(file => cloud.removePannePhoto(file.path)));
        throw error;
      } finally {
        pendingPhotoUploads.delete(uploadKey);
      }
    }, {canSubmit:allowed, lockDuringSave:true, success: 'Entrée du journal enregistrée'});
    const editor = dialog.querySelector('[name="journalText"]');
    if (canAttach) bindPhotoPaste(editor, staged, () => entry?.photos?.length || 0);
    editor.focus();
  }

  function bindPhotoPaste(editor, staged, savedCount) {
    const form = editor.form;
    const list = form.querySelector('.weekly-staged-photos');
    const error = form.querySelector('.weekly-error[role=status]');
    const busy = () => form.querySelector('[type=submit]').disabled;
    editor.addEventListener('paste', event => {
      const files = weeklyClipboardImages(event);
      if (!files.length) return;
      event.preventDefault();
      if (busy()) return;
      const invalid = files.some(file => !file.size || !photoTypes.includes(file.type) || file.size > 3 * 1024 * 1024);
      const tooMany = savedCount() + staged.length + files.length > 8;
      error.hidden = !invalid && !tooMany;
      error.textContent = invalid ? 'Choisissez des images JPG, PNG ou WebP de 3 Mo maximum.' : tooMany ? '8 photos au maximum.' : '';
      if (invalid || tooMany) return;
      for (const file of files) {
        staged.push(file);
        const name = escape(file.name || 'Image collée');
        const item = document.createElement('li');
        item.innerHTML = `<img alt="Aperçu : ${name}"><span>${name}</span><button type="button" class="link-btn" aria-label="Retirer ${name}">Retirer</button>`;
        const image = item.querySelector('img');
        const url = URL.createObjectURL(file);
        image.onload = image.onerror = () => URL.revokeObjectURL(url);
        image.src = url;
        item.querySelector('button').onclick = () => {
          if (busy()) return;
          staged.splice([...list.children].indexOf(item), 1);
          item.remove();
          list.hidden = !staged.length;
          error.hidden = true;
          editor.focus();
        };
        list.append(item);
      }
      list.hidden = false;
    });
  }

  function canEditRequirements(project, allowPilot = true) {
    if (!isProduction(project)) return false;
    if (canEdit()) return true;
    const member = window.MoldCloud?.getMember?.();
    const name = member?.display_name?.trim().toLowerCase();
    return Boolean(member?.active && name && (name === project.projectLead?.trim().toLowerCase() ||
      (allowPilot && name === project.pilot?.trim().toLowerCase())));
  }

  function canEditActualProduction(project) {
    if (!isProduction(project)) return false;
    const member = window.MoldCloud?.getMember?.();
    const name = String(member?.display_name || '').trim().toLowerCase();
    return Boolean(project && member?.active && name && (
      (member.role === 'admin' && name === 'xing zhao') || name === String(project.pilot || '').trim().toLowerCase()
    ));
  }

  const productionClock = new Intl.DateTimeFormat('fr-FR', {timeZone:'Europe/Paris', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
  function productionDateTime(value, keepDateOnly = true) {
    const instant = new Date(value || NaN);
    if (!Number.isFinite(instant.getTime())) return {date:'', time:''};
    const iso = instant.toISOString();
    if (keepDateOnly && iso.endsWith('T00:00:00.000Z')) return {date:iso.slice(0,10), time:''};
    const parts = Object.fromEntries(productionClock.formatToParts(instant).map(({type,value}) => [type,value]));
    return {date:`${parts.year.padStart(4,'0')}-${parts.month}-${parts.day}`, time:`${parts.hour}:${parts.minute}`};
  }

  function productionTimestamp(date, time = '') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('Renseignez une date de relevé valide.');
    const midnight = new Date(`${date}T00:00:00Z`);
    if (!Number.isFinite(midnight.getTime()) || midnight.toISOString().slice(0,10) !== date) throw new Error('Renseignez une date de relevé valide.');
    if (!time) return midnight.toISOString();
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('Renseignez une heure de relevé valide.');
    const wall = Date.parse(`${date}T${time}:00Z`);
    // Paris uses UTC+01:00 or UTC+02:00. Validate against the zone, including clock changes.
    for (const offset of [2, 1]) {
      const candidate = new Date(wall - offset * 3600000).toISOString();
      const local = productionDateTime(candidate, false);
      if (local.date === date && local.time === time) return candidate;
    }
    throw new Error('Cette heure n’existe pas à Paris à cette date. Choisissez une autre heure.');
  }

  function actualProductionValues(production) {
    const {date, time} = productionDateTime(production.recordedAt);
    return [
      escape(production.reference || '—'),
      Number(production.quantity).toLocaleString('fr-FR') + ' pièces',
      date ? `<time datetime="${date}">${shortDate(date)}</time>` : '—',
      time || 'Non renseignée'
    ];
  }

  function productionHistoryMarkup(readings, editable) {
    if (!readings.length) return '<p class="sub">Aucun relevé de production enregistré.</p>';
    return `<table aria-label="Historique des relevés de production">
      <thead><tr><th scope="col">Référence</th><th scope="col">Quantité produite</th><th scope="col">Date du relevé</th><th scope="col">Heure du relevé</th>${editable ? '<th scope="col">Actions</th>' : ''}</tr></thead>
      <tbody>${readings.map(reading => {
        const [reference, quantity, recorded, time] = actualProductionValues(reading);
        const fields = [['actualReference', 'Référence', reference], ['actualQuantity', 'Quantité produite', quantity],
          ['actualRecordedAt', 'Date du relevé', recorded], ['actualTime', 'Heure du relevé (Paris)', time]];
        const cell = (field, label, value) => `<td${editable && reading.id != null ? ` data-weekly-production-field="${field}" data-weekly-reading-id="${escape(reading.id)}" data-weekly-production-label="${label}" tabindex="0" title="Cliquez ou appuyez sur Entrée pour modifier"` : ''}><span data-weekly-production-value>${value}</span></td>`;
        const remove = reading.id != null ? `<button type="button" class="relation-link weekly-remove-problem" style="color:#9b352e !important" data-weekly-delete-production="${escape(reading.id)}">Supprimer</button>` : '';
        const edit = editable && reading.id != null
          ? `<button type="button" class="relation-link" data-weekly-edit-reading="${escape(reading.id)}">Modifier</button>` : '';
        return `<tr>${fields.map(args => cell(...args)).join('')}${editable ? `<td><div class="weekly-reading-actions">${edit}${remove}</div></td>` : ''}</tr>`;
      }).join('')}</tbody></table>`;
  }

  function actualProductionMarkup(project) {
    const readings = actualProductionByProject.get(project.id) || [];
    const editable = canEditActualProduction(project);
    const pilot = project.pilot?.trim();
    return `<section class="weekly-actual-production" aria-labelledby="weekly-actual-production-heading">
      <div class="card-head weekly-production-subhead"><div><h5 id="weekly-actual-production-heading">Relevés de production</h5><span class="weekly-requirements-assignee">À renseigner par : ${pilot ? escape(pilot) + ' (pilote production)' : 'Pilote production'}</span></div>
      ${editable ? '<button type="button" class="link-btn" data-weekly-edit-production>＋ Ajouter un relevé</button>' : ''}</div>
      <div class="weekly-production-table-wrap" data-weekly-production-history>${productionHistoryMarkup(readings, editable)}</div>
    </section>`;
  }

  const deliveries = project => (referenceOrdersByProject.get(project.id)?.rows || [])
    .filter(order => order.delivery_date && weekLabel(order.delivery_date) !== '—')
    .sort((a,b) => a.delivery_date.localeCompare(b.delivery_date));

  function productionGoals(project) {
    const orders = referenceOrdersByProject.get(project.id)?.rows || [];
    return orders.map(({reference, quantity, delivery_date: date}) => `<dl>
      <div><dt>Référence</dt><dd>${escape(reference)}</dd></div>
      <div><dt>Quantité</dt><dd>${quantity == null ? '' : Number(quantity).toLocaleString('fr-FR') + ' pièces'}</dd></div>
      <div><dt>Délai</dt><dd>${date ? `<time datetime="${escape(date)}">${escape(shortDate(date))}</time> · ${escape(weekLabel(date))}` : ''}</dd></div>
    </dl>`).join('');
  }

  function refreshProductionGoals(project) {
    if (!project || view !== 'reports' || selectedId !== project.id) return;
    const goals = content.querySelector('.weekly-goals');
    if (goals) goals.innerHTML = productionGoals(project);
    refreshMeetingPlanning(project);
  }

  function projectProductionMarkup(project) {
    if (!isProduction(project)) return '';
    const editable = canEditRequirements(project);
    const lead = project.projectLead?.trim();
    const pilot = project.pilot?.trim();
    const body = `<div class="card-head weekly-production-subhead"><div><h5>Objectifs du projet</h5><span class="weekly-requirements-assignee">À renseigner par : ${lead ? escape(lead) + ' (chef de projet)' : 'Chef de projet'} ou ${pilot ? escape(pilot) + ' (pilote production)' : 'Pilote production'}</span></div>
      <div class="weekly-goals">${productionGoals(project)}</div>
      ${editable ? '<button type="button" class="link-btn" data-weekly-edit-requirements>Modifier les exigences</button>' : ''}</div>
    <section class="weekly-reference-orders" aria-labelledby="weekly-reference-orders-heading">${referenceOrdersMarkup(project)}</section>${actualProductionMarkup(project)}`;
    return collapsibleWeeklySection(project.id, 'production', 'Production', body);
  }

  function referenceOrdersMarkup(project) {
    const state = referenceOrdersByProject.get(project.id);
    const title = '<h5 id="weekly-reference-orders-heading">Avancement de la production</h5>';
    if (!state?.rows) return title + `<p class="sub">${escape(state?.error || 'Chargement des objectifs…')}</p>`;
    if (!state.rows.length) return title + '<p class="sub">Aucun objectif de production défini.</p>';
    const readings = actualProductionByProject.get(project.id);
    if (!readings) return title + '<p class="sub">Relevés de production indisponibles.</p>';
    const produced = latestProductionQuantities(readings, state.rows);
    const progress = (name, amount, target, order) => {
      const percent = target > 0 ? amount / target * 100 : null;
      const ratio = percent === null ? 'Objectif non défini' :
        (percent > 0 && percent < 0.1 ? '< 0,1' : percent > 99.9 && percent < 100 ? '> 99,9' :
          percent.toLocaleString('fr-FR',{maximumFractionDigits:1})) + ' %';
      const label = amount.toLocaleString('fr-FR') + ' pièces';
      return `<div class="weekly-output">
        <div class="weekly-output-head"><strong>${escape(name)}</strong>
          <span>Déjà fabriqué : <b data-weekly-produced-for="${escape(productionReferenceKey(name))}">${label}</b>${target > 0 ? ' / ' + Number(target).toLocaleString('fr-FR') : ''}</span>
          <strong>${escape(ratio)}</strong></div>
        ${target > 0 ? `<progress max="${Number(target)}" value="${Math.min(amount,target)}" aria-label="Production · ${escape(name)}" aria-valuetext="${escape(label + ' · ' + ratio)}"></progress>` : ''}
        ${order ? `<div class="weekly-output-foot">
          ${order.delivery_date ? `<span>Délai : ${escape(shortDate(order.delivery_date))}</span>` : ''}
          ${order.requirements ? `<span class="weekly-order-requirements">${escape(order.requirements)}</span>` : ''}
          </div>` : ''}
      </div>`;
    };
    const rows = state.rows.map(order => {
      const key = productionReferenceKey(order.reference);
      const reading = produced.get(key);
      produced.delete(key);
      return progress(order.reference,reading?.quantity ?? 0,order.quantity,order);
    });
    for (const reading of produced.values()) rows.push(progress(reading.reference,reading.quantity));
    return title + rows.join('');
  }

  const productionReferenceKey = value => String(value ?? '').trim().normalize('NFC').toLowerCase();

  function latestProductionQuantities(readings, orders) {
    // Match "ob16" to "ob 16" only if the project has one unambiguous target.
    // When two targets differ only by spacing, keep their exact matches separate.
    const byCompactReference = new Map();
    for (const order of orders) {
      const key = productionReferenceKey(order.reference);
      const compact = key.replace(/\s+/g, '');
      byCompactReference.set(compact, byCompactReference.has(compact) ? null : key);
    }
    const latest = new Map();
    for (const reading of readings) {
      const reference = productionReferenceKey(reading.reference);
      const key = byCompactReference.get(reference.replace(/\s+/g, '')) ?? reference;
      const time = Date.parse(reading.recordedAt);
      const quantity = Number(reading.quantity);
      if (!key || !Number.isFinite(time) || reading.quantity == null || !Number.isSafeInteger(quantity) || quantity < 0) continue;
      const id = Number(reading.id ?? Infinity);
      const previous = latest.get(key);
      // Relevés are cumulative snapshots: use the latest quantity, never add them.
      if (!previous || time > previous.time || (time === previous.time && id > previous.id)) {
        latest.set(key, {time, id, quantity, reference:reading.reference.trim()});
      }
    }
    return latest;
  }

  function updateProducedQuantities(projectId) {
    if (view !== 'reports' || selectedId !== projectId) return;
    const project = findProject(projectId);
    const section = content.querySelector('.weekly-reference-orders');
    if (project && section) section.innerHTML = referenceOrdersMarkup(project);
  }

  async function refreshReferenceOrders(projectId) {
    if (!isProduction(findProject(projectId))) return;
    const cloud = window.MoldCloud;
    const userId = cloud?.getUserId?.();
    if (!cloud?.enabled || !userId || !projectId) return;
    const previous = referenceOrdersByProject.get(projectId);
    let next;
    try { next = {rows:await cloud.listWeeklyReferenceOrders(projectId)}; }
    catch (error) {
      if (previous?.rows) return;
      next = {error:['PGRST205', '42P01'].includes(error.code)
        ? 'Les commandes par référence nécessitent la migration Supabase.'
        : 'Impossible de charger les commandes. Réessayez en rouvrant ce sujet.'};
    }
    if (cloud.getUserId() !== userId || referenceOrdersByProject.get(projectId) !== previous || JSON.stringify(previous) === JSON.stringify(next)) return;
    referenceOrdersByProject.set(projectId, next);
    const project = findProject(projectId);
    if (project && view === 'reports' && selectedId === projectId) {
      const section = content.querySelector('.weekly-reference-orders');
      if (section) section.innerHTML = referenceOrdersMarkup(project);
      refreshProductionGoals(project);
    }
  }

  function cacheReferenceOrder(projectId, order, remove = false) {
    const rows = (referenceOrdersByProject.get(projectId)?.rows || []).filter(row => row.id !== order.id);
    if (!remove) rows.push(order);
    rows.sort((a, b) => a.reference.localeCompare(b.reference, 'fr'));
    referenceOrdersByProject.set(projectId, {rows});
  }


  async function deleteReferenceOrder(project, order, button) {
    const cloud = window.MoldCloud;
    const userId = cloud?.getUserId?.();
    if (!userId || !canEditRequirements(project, false) || !order || button.disabled) return;
    const activeReading = content.querySelector('.weekly-production-inline :is(input,select)');
    if (activeReading) { activeReading.focus(); return; }
    if (!confirm(`Supprimer la commande « ${order.reference} » ? Les relevés de production seront conservés.`)) return;
    button.disabled = true;
    try {
      await cloud.writeWeeklyReferenceOrder(project.id, order, true);
      if (cloud.getUserId() !== userId) return;
      cacheReferenceOrder(project.id, order, true);
      const current = findProject(project.id);
      refreshProductionGoals(current);
      const section = content.querySelector('.weekly-reference-orders');
      if (current && section && view === 'reports' && selectedId === project.id) section.innerHTML = referenceOrdersMarkup(current);
      toast('Commande supprimée.');
      return true;
    } catch (error) {
      if (cloud.getUserId() !== userId) return;
      if (error.code === 'P0002') void refreshReferenceOrders(project.id);
      toast(error.message || 'Impossible de supprimer cette commande.');
    } finally { button.disabled = false; }
  }

  async function refreshActualProduction(projectId) {
    if (!isProduction(findProject(projectId))) return;
    const cloud = window.MoldCloud;
    const userId = cloud?.getUserId?.();
    if (!cloud?.enabled || !userId || !projectId) return;
    const previous = actualProductionByProject.get(projectId);
    const readings = await cloud.listWeeklyProductionReadings(projectId);
    if (cloud.getUserId() !== userId || actualProductionByProject.get(projectId) !== previous) return;
    actualProductionByProject.set(projectId, readings);
    updateProductionHistory(projectId, readings);
  }

  function updateProductionHistory(projectId, readings) {
    if (view !== 'reports' || selectedId !== projectId) return;
    const history = content.querySelector('[data-weekly-production-history]');
    if (history && !history.querySelector('.weekly-production-inline')) {
      history.innerHTML = productionHistoryMarkup(readings, canEditActualProduction(findProject(projectId)));
    }
    updateProducedQuantities(projectId);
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

  function meetingActionTimeline(project, meeting) {
    const currentWeek = parisActionWeek();
    const currentColumn = week => week === currentWeek ? ' data-weekly-current-week' : '';
    const problems = problemsForMeeting(meeting);
    const problemIndexes = new Map(problems.map((problem, index) => [problem, index]));
    const weeks = new Map();
    for (const {problem, actions} of meetingActionGroups(meeting)) {
      for (const action of actions) {
        const names = actionActors(action);
        for (const week of actionPlanningWeeks(action)) {
          if (!weeks.has(week)) weeks.set(week, new Map());
          const people = weeks.get(week);
          for (const actor of names.length ? names : ['Non attribué']) {
            if (!people.has(actor)) people.set(actor, []);
            people.get(actor).push([action, problem]);
          }
        }
      }
    }
    const byWeek = new Map();
    for (const order of isProduction(project) ? deliveries(project) : []) {
      const week = weekLabel(order.delivery_date);
      if (!byWeek.has(week)) byWeek.set(week, []);
      byWeek.get(week).push(order);
    }
    const orderedWeeks = [...new Set([...weeks.keys(), ...byWeek.keys()])].filter(Boolean).sort();
    const actors = [...new Set(orderedWeeks.flatMap(week => [...(weeks.get(week)?.keys() || [])]))];
    const unplanned = weeks.get('');
    const isDone = problem => problemStateLabel(problem.problemState) === 'Terminé';
    const doneBadge = problem => isDone(problem) ? ' <span class="weekly-problem-state" data-tone="done">✓ Terminé</span>' : '';
    const problemLink = problem => {
      const title = escape(problem.issues || 'Problème');
      return `<button type="button" class="weekly-timeline-problem-link" data-weekly-jump-problem="${problemIndexes.get(problem)}">${title}</button>`;
    };
    const taskList = (tasks, week) => `<ul class="weekly-timeline-tasks">${tasks.map(([action, problem]) => {
      const status = planningStatus(action);
      const incoming = status === 'postponed' && isTransferDestination(week, validActionWeek(action.targetWeek), actionDueWeek(action));
      return `<li${incoming ? ' data-weekly-moved-in' : ''}>${escape(action.text || 'Action à préciser')}${problem?.issues ? ` <span class="sub">· ${problemLink(problem)}${doneBadge(problem)}</span>` : ''}${action.startWeek ? ` <span class="sub">Début prévu : ${escape(action.startWeek)}</span>` : ''} ${actionState(status)}</li>`;
    }).join('')}</ul>`;
    const deadlineRow = byWeek.size ? `<tr><th scope="row">Livraisons</th>${orderedWeeks.map(week =>
      `<td${currentColumn(week)}>
        ${(byWeek.get(week) || []).map(order => `<div class="weekly-production-deadline-marker" data-delivery><span>Livraison · ${escape(order.reference)}</span><time datetime="${escape(order.delivery_date)}">${escape(shortDate(order.delivery_date))}</time></div>`).join('')}</td>`).join('')}</tr>` : '';
    const timeline = orderedWeeks.length ? `<p class="sub">Semaines planifiées, de gauche à droite.${actors.length ? ' Cliquez sur un repère pour afficher les actions.' : ''}</p>
      <div class="weekly-timeline-scroll" tabindex="0" role="region" aria-label="Frise des semaines planifiées"><table class="weekly-action-timeline" aria-label="Planning des actions et des échéances par semaine">
      <thead><tr><th scope="col">Acteur</th>${orderedWeeks.map(week => `<th scope="col"${currentColumn(week)}${week === currentWeek ? ' aria-current="date"' : ''}>${escape(week)}${week === currentWeek ? ' <span class="weekly-current-week-label">Cette semaine</span>' : ''}</th>`).join('')}</tr></thead>
      <tbody>${deadlineRow}${actors.map(actor => `<tr><th scope="row">${escape(actor)}</th>${orderedWeeks.map(week => {
        const tasks = weeks.get(week)?.get(actor);
        if (!tasks?.length) return `<td${currentColumn(week)}></td>`;
        const pending = tasks.filter(([action]) => isActionPending(action)).length;
        const failed = tasks.filter(([action]) => action.notCompleted === true && action.completed !== true).length;
        const status = [failed ? `${failed} non réalisée${failed === 1 ? '' : 's'}` : '', pending ? `${pending} à faire` : ''].filter(Boolean).join(' · ') || '✓ Terminées';
        return `<td${currentColumn(week)}><details class="weekly-timeline-marker"${pending ? ' data-pending' : ''}${failed ? ' data-failed' : ''}><summary aria-label="${escape(`${actor} · ${week} · ${tasks.length} action(s) · ${status}`)}">${tasks.length} action${tasks.length > 1 ? 's' : ''} · ${status}</summary>${taskList(tasks, week)}</details></td>`;
      }).join('')}</tr>`).join('')}</tbody></table></div>` : '';
    return `${timeline}${!weeks.size ? '<p class="sub">Aucune action enregistrée.</p>' : ''}
      ${unplanned ? `<details class="weekly-timeline-unplanned"><summary>Actions non planifiées</summary>${[...unplanned].map(([actor, tasks]) => `<div><strong>${escape(actor)}</strong>${taskList(tasks)}</div>`).join('')}</details>` : ''}`;
  }

  const problemsForMeeting = meeting => hasProblemContent(meeting)
    ? [meeting, ...(meeting.additionalProblems || [])]
    : meeting.additionalProblems || [];

  function meetingActionGroups(meeting) {
    return [...problemsForMeeting(meeting).map(problem => ({
      key:problem === meeting ? 'primary' : `point:${problem.id}`, problem, owner:problem, actions:actionsFor(problem)
    })), {key:'unlinked', problem:null, owner:meeting, actions:meeting.unlinkedActions || []}];
  }

  const meetingActions = meeting => meetingActionGroups(meeting).flatMap(group =>
    group.actions.map((action, index) => ({...group, index, action})));

  function setActionGroup(group, actions) {
    const values = group.problem ? {actions, action:actions[0]?.text || '', actor:actionActors(actions[0] || {})[0] || ''}
      : {unlinkedActions:actions};
    const previous = Object.entries(values).map(([field]) => [field, Object.hasOwn(group.owner, field), group.owner[field]]);
    Object.assign(group.owner, values);
    return () => {
      for (const [field, exists, value] of previous) {
        if (exists) group.owner[field] = value;
        else delete group.owner[field];
      }
    };
  }

  function selectMeeting(meeting) {
    selectedMeetingId = meeting?.id || null;
    meetingActionFilters = {week:'', status:''};
    if (!selectedMeetingId) return;
    expandedWeeklySections.delete(weeklySectionKey(selectedMeetingId, 'problems'));
    collapsedProblems.set(selectedMeetingId, new Set(problemsForMeeting(meeting)
      .map(problem => problem === meeting ? '' : problem.id)));
  }

  function openSubject(project, meeting) {
    expandedWeeklySections.clear();
    selectedId = project?.id || null;
    // Keep an empty subject usable without writing a meeting just for viewing it.
    initialMeeting = project && !meeting && !project.meetings?.length
      ? {id: newId(), date: defaultMeetingDate(project), attendees: []} : null;
    selectMeeting(meeting || initialMeeting);
  }

  function meetingFor(project, id = selectedMeetingId) {
    if (!project || !id) return;
    if (project.id === selectedId && !project.meetings?.length && initialMeeting?.id === id) return initialMeeting;
    return project.meetings?.find(item => item.id === id);
  }

  function saveMeetingContent(project, meeting) {
    if (meeting !== initialMeeting) return save();
    const previous = project.meetings;
    project.meetings = [meeting];
    try { save(); }
    catch (error) { project.meetings = previous; throw error; }
    initialMeeting = null;
  }

  const sectionIcons = {
    reports:'M6 3h8l5 5v13H5V3h1 M14 3v6h5 M9 13h6 M9 17h4',
    journal:'M5 3h14v18H5z M3 7h4 M3 12h4 M3 17h4 M10 8h5 M10 12h4',
    roles:'M15 21v-2a6 5 0 0 0-12 0v2 M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M16 4a3.5 3.5 0 0 1 0 7 M17 14q4 1 4 5v2',
    production:'M3 21V10l6-4v5l6-4v4h2l1-8h2l1 18z M7 16h1 M12 16h1 M17 16h1',
    flow:'M8 3h8v6H8z M12 9v4 M5 16v-3h14v3 M2 16h6v5H2z M16 16h6v5h-6z',
    problems:'M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3z M12 9v5 M12 17v.2',
    actions:'M3 6l2 2 4-5 M12 6h9 M3 13l2 2 4-5 M12 13h9 M4 20h4 M12 20h9',
    conclusion:'M5 21V4q4-2 8 0t7 0v10q-3 2-7 0t-8 0 M9 9l2 2 4-4',
    planning:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2z M7 3v4 M17 3v4 M3 10h18 M7 14h4 M13 17h4',
    relations:'M10 14a5 5 0 0 1 0-7l3-3a5 5 0 0 1 7 7l-2 2 M14 10a5 5 0 0 1 0 7l-3 3a5 5 0 0 1-7-7l2-2',
    expenses:'M5 3h14v18l-3.5-2-3.5 2-3.5-2-3.5 2z M9 8h6 M9 12h6 M9 16h3',
    meetings:'M3 4h18v13H9l-6 4z M7 9h10 M7 13h6'
  };
  const meetingSectionToggleLabel = collapsed => collapsed ? 'Déplier' : 'Replier';

  function collapsibleWeeklySection(scopeId, key, title, body, {className = '', headerAction = '', count = 0} = {}) {
    const collapsed = !expandedWeeklySections.has(weeklySectionKey(scopeId, key));
    const id = `weekly-meeting-${key}`;
    return `<section class="weekly-role-summary weekly-work-section ${className}" data-weekly-meeting-section="${escape(scopeId)}" aria-labelledby="${id}-heading">
      <div class="card-head weekly-section-head">
        <span class="weekly-section-icon" data-icon="${key}" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${sectionIcons[key]}"/></svg></span>
        <h4 id="${id}-heading">${title}</h4>
        ${count ? `<span class="weekly-section-count">${count}</span>` : ''}
        ${headerAction ? `<span data-weekly-expanded-only${collapsed ? ' hidden' : ''}>${headerAction}</span>` : ''}
        <button type="button" id="${id}-toggle" data-weekly-toggle-meeting-section="${key}" aria-labelledby="${id}-toggle ${id}-heading" aria-controls="${id}-body" aria-expanded="${!collapsed}">${meetingSectionToggleLabel(collapsed)}</button>
      </div><div class="weekly-meeting-section-body" id="${id}-body"${collapsed ? ' hidden' : ''}>${body}</div></section>`;
  }

  function refreshMeetingPlanning(project) {
    const planning = content.querySelector('#weekly-meeting-planning-body');
    const meeting = meetingFor(project);
    if (planning && meeting) planning.innerHTML = meetingActionTimeline(project, meeting);
  }

  const operationFlowLabel = index => `Opération ${(index + 1) * 10}`;
  const operationFlowEntries = project => (Array.isArray(project.operationFlow) ? project.operationFlow : [])
    .map((item, index) => ({...item, id:item.id || `legacy:${index}:${item.name}`, index}));

  function linkedDiscussionOperation(problem, entries) {
    if (problem.operationId) return entries.find(item => item.id === problem.operationId);
    if (!problem.operation) return undefined;
    const normalize = value => searchText(value).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const name = normalize(problem.operation);
    if (!name) return undefined;
    const exact = entries.filter(item => normalize(item.name) === name);
    if (exact.length) return exact.length === 1 ? exact[0] : undefined;
    const stripCode = value => value.replace(/^(?:op(?:eration)?\s*)\d+\s+/, '');
    const matches = entries.filter(item => stripCode(normalize(item.name)) === stripCode(name));
    return matches.length === 1 ? matches[0] : undefined;
  }

  function setDiscussionOperation(problem, selection) {
    for (const key of ['operation', 'operationId']) {
      if (selection[key] === undefined) delete problem[key];
      else problem[key] = selection[key];
    }
  }

  function readDiscussionOperation(project, form, problem = {}) {
    const choice = form.get('operation');
    if (!choice) return {};
    if (choice === 'keep') return {operation:problem.operation, operationId:problem.operationId};
    const item = operationFlowEntries(project).find(entry => `flow:${entry.id}` === choice);
    if (!item) throw new Error('Cette opération a changé. Rouvrez l’éditeur pour réessayer.');
    return {operation:item.name, operationId:item.id};
  }
  function openOperationFlowProblems(operations, meeting) {
    const groups = new Map();
    if (meeting) problemsForMeeting(meeting).forEach((problem, index) => {
      if (problemStateLabel(problem.problemState) === 'Terminé') return;
      const operation = linkedDiscussionOperation(problem, operations);
      if (!operation) return;
      if (!groups.has(operation.id)) groups.set(operation.id, []);
      groups.get(operation.id).push({problem, index});
    });
    return groups;
  }

  const operationStatusLabel = isOpen => isOpen ? 'Avec problème' : 'Sans problème';
  const discussionNumber = index => `N° ${index + 1}`;
  const operationProblemReferences = (problems, link) => problems.map(({problem, index}) => link
    ? `<button type="button" class="weekly-operation-problem" data-weekly-jump-problem="${index}" aria-label="Ouvrir le point de discussion ${discussionNumber(index)}" title="${escape(problem.issues)}">${discussionNumber(index)}</button>`
    : `<span title="${escape(problem.issues)}">${discussionNumber(index)}</span>`).join('');

  function operationFlowMarkup(project, meeting) {
    const operations = operationFlowEntries(project);
    const groups = openOperationFlowProblems(operations, meeting || sortedMeetings(project)[0]);
    const editable = canEdit();
    const body = operations.length ? `<p class="sub">${meeting ? 'État calculé à partir des problèmes ci-dessous.' : 'État calculé à partir des problèmes du dernier compte rendu.'}</p>
      <ol class="weekly-operation-flow-list" tabindex="0" aria-label="Ordre des opérations">${operations.map(({name, id}, index) => {
      const problems = groups.get(id) || [];
      const isOpen = problems.length > 0;
      const tag = editable ? 'button' : 'div';
      return `<li>${index ? '<span aria-hidden="true" class="weekly-operation-flow-arrow">→</span>' : ''}<${tag} class="weekly-operation-flow-node" data-status="${isOpen ? 'issue' : 'ok'}"${editable ? ` type="button" data-weekly-edit-operation-flow="${index}"` : ''}><small>${operationFlowLabel(index)}</small><strong>${escape(name)}</strong><small data-weekly-operation-status>${operationStatusLabel(isOpen)}</small></${tag}><div class="weekly-operation-problems">${operationProblemReferences(problems, Boolean(meeting))}</div></li>`;
    }).join('')}</ol>` : '<p class="sub">Aucune opération définie.</p>';
    const headerAction = editable ? '<button type="button" class="link-btn" data-weekly-edit-operation-flow>Modifier les opérations</button>' : '';
    return collapsibleWeeklySection(project.id, 'flow', 'Schéma cinématique', body, {className:'weekly-operation-flow', headerAction, count:operations.length});
  }

  function refreshOperationFlowStatus(project, meeting) {
    if (!project || !meeting) return;
    const operations = operationFlowEntries(project);
    const groups = openOperationFlowProblems(operations, meeting);
    content.querySelectorAll('.weekly-operation-flow-node').forEach((node, index) => {
      const problems = groups.get(operations[index]?.id) || [];
      const isOpen = problems.length > 0;
      node.dataset.status = isOpen ? 'issue' : 'ok';
      node.querySelector('[data-weekly-operation-status]').textContent = operationStatusLabel(isOpen);
      node.nextElementSibling.innerHTML = operationProblemReferences(problems, true);
    });
  }

  function editOperationFlow(project, focusIndex) {
    if (dialog.open || !canEdit()) return;
    const record = findProject(project.id);
    if (!record) return;
    const original = record.operationFlow;
    const operations = operationFlowEntries(record);
    const row = ({name = '', index} = {}) => `<fieldset data-weekly-flow-row><legend></legend>
      <input type="hidden" name="operationSource" value="${index ?? ''}">
      <label>Nom de l’opération<input name="operationName" required maxlength="120" value="${escape(name)}" placeholder="Ex. OP20 · Contrôle"></label>
      <div class="weekly-operation-flow-editor-controls"><button type="button" class="link-btn" data-weekly-flow-up>↑ Monter</button><button type="button" class="link-btn" data-weekly-flow-down>↓ Descendre</button><button type="button" class="link-btn" data-weekly-flow-remove>Retirer</button></div></fieldset>`;
    showForm('Schéma cinématique', `<p class="sub">L’état des opérations est calculé automatiquement à partir des points de discussion associés.</p><div class="weekly-operation-flow-editor" data-weekly-flow-rows>${operations.length ? operations.map(item => row(item)).join('') : row()}</div><div><button type="button" class="link-btn" data-weekly-flow-add>＋ Ajouter une opération</button></div>`, form => {
      const current = findProject(project.id);
      if (current !== record || current.operationFlow !== original) throw new Error('Le schéma a changé. Rouvrez l’éditeur pour réessayer.');
      const names = form.getAll('operationName');
      const sources = form.getAll('operationSource');
      const values = names.map((value, index) => {
        const item = sources[index] === '' ? undefined : operations[Number(sources[index])];
        return {id:item?.id || newId(), name:String(value).trim(), status:item?.status || 'unknown'};
      });
      if (values.some(item => !item.name)) throw new Error('Renseignez le nom de chaque opération.');
      const nextById = new Map(values.map(item => [item.id, item]));
      const previousLinks = [];
      for (const meeting of current.meetings || []) {
        for (const problem of problemsForMeeting(meeting)) {
          const item = linkedDiscussionOperation(problem, operations);
          if (!item) continue;
          const name = nextById.get(item.id)?.name || item.name;
          if (problem.operationId === item.id && problem.operation === name) continue;
          previousLinks.push([problem, {operation:problem.operation, operationId:problem.operationId}]);
          setDiscussionOperation(problem, {operation:name, operationId:item.id});
        }
      }
      current.operationFlow = values;
      try { save(); }
      catch (error) {
        for (const [problem, previous] of previousLinks) setDiscussionOperation(problem, previous);
        if (original === undefined) delete current.operationFlow;
        else current.operationFlow = original;
        throw error;
      }
    });
    const form = dialog.querySelector('form');
    const rows = form.querySelector('[data-weekly-flow-rows]');
    const renumber = () => [...rows.children].forEach((item, index) => {
      item.querySelector('legend').textContent = operationFlowLabel(index);
      item.querySelector('[data-weekly-flow-up]').disabled = index === 0;
      item.querySelector('[data-weekly-flow-down]').disabled = index === rows.children.length - 1;
    });
    form.addEventListener('click', event => {
      if (event.target.closest('[data-weekly-flow-add]')) {
        rows.insertAdjacentHTML('beforeend', row());
        rows.lastElementChild.querySelector('input').focus();
      } else {
        const item = event.target.closest('[data-weekly-flow-row]');
        if (!item) return;
        if (event.target.closest('[data-weekly-flow-remove]')) item.remove();
        else if (event.target.closest('[data-weekly-flow-up]') && item.previousElementSibling) rows.insertBefore(item, item.previousElementSibling);
        else if (event.target.closest('[data-weekly-flow-down]') && item.nextElementSibling) rows.insertBefore(item.nextElementSibling, item);
      }
      renumber();
    });
    renumber();
    if (focusIndex !== '') rows.children[Number(focusIndex)]?.querySelector('[name="operationName"]')?.focus();
  }

  function meetingDetail(project, meeting) {
    const editable = canEdit();
    const problems = problemsForMeeting(meeting);
    const operations = operationFlowEntries(project);
    const addProblem = editable ? `<button type="button" class="primary-btn" data-weekly-add-problem>＋ ${addDiscussionPointLabel}</button>` : '';
    const relations = subjectRelations(project, true);
    return `<div class="weekly-stack"><div><button type="button" class="back-btn" data-weekly-back-meetings>← Retour aux sujets</button></div>
      <section class="card weekly-stack weekly-meeting-card"><div class="card-head weekly-project-heading"><div><h3>${escape(project.name)} · ${weekLabel(meeting.date)}</h3><button type="button" class="link-btn" data-weekly-history>Fiche et historique du sujet →</button></div></div>
      ${projectReportSection(project)}
      ${journalMarkup(project)}
      <div class="weekly-meeting-roles">${roleSummary(project)}</div>
      ${projectProductionMarkup(project)}
      ${operationFlowMarkup(project, meeting)}
      ${collapsibleWeeklySection(meeting.id, 'problems', problemsSectionLabel, `
      ${editable ? '<p class="sub">Cliquez sur un texte pour ouvrir son éditeur. Pour les autres champs, double-cliquez ou appuyez sur Entrée.</p>' : ''}
      <div class="table-wrap"><table class="weekly-meeting-table" role="table" aria-labelledby="weekly-meeting-problems-heading">
        <thead><tr>${problemColumns.map(([, label]) => `<th scope="col">${label}</th>`).join('')}</tr></thead>
        <tbody role="rowgroup">${problems.map((problem, index) => {
          const operation = linkedDiscussionOperation(problem, operations);
          const operationLabel = operation ? operationFlowLabel(operation.index) : 'Opération';
          const operationName = operation?.name || problem.operation;
          const problemId = problem === meeting ? '' : escape(problem.id);
          const collapsed = collapsedProblems.get(meeting.id)?.has(problem === meeting ? '' : problem.id) || false;
          const detail = ` data-weekly-problem-detail${collapsed ? ' inert' : ''}`;
          return `<tr role="row" data-weekly-problem="${problemId}"${collapsed ? ' data-collapsed' : ''}>
            ${problemColumns.map(([key, label]) => {
              const editAttrs = (fieldKey, fieldLabel) => editable ? ` tabindex="0" title="Modifier · ${fieldLabel}" data-weekly-note="${fieldKey}" data-meeting-id="${escape(meeting.id)}"` : '';
              const note = fieldKey => `<div data-weekly-note-text>${meetingFieldMarkup(problem, fieldKey, meeting.date)}</div>`;
              if (key === 'issues') return `<td role="cell" data-field-label="${label}" class="weekly-meeting-note" colspan="${collapsed ? problemColumns.length : 1}">
                <div class="weekly-problem-row-head">
                  <div class="weekly-problem-identity">
                    <span class="weekly-problem-number">${discussionNumber(index)}</span>
                    <div class="weekly-problem-title"${editAttrs(key, label)}>${note(key)}</div>
                    ${editable ? `<button type="button" class="weekly-problem-operation" data-weekly-meeting="${escape(meeting.id)}" data-weekly-focus-operation aria-label="Modifier l’opération"><small>${operationLabel}</small><span>${escape(operationName || '—')}</span></button>` :
                      operationName ? `<span class="weekly-problem-operation"><small>${operationLabel}</small><span>${escape(operationName)}</span></span>` : ''}
                  </div>
                  <div class="weekly-problem-row-controls">
                    <div class="weekly-problem-row-state"${editAttrs('problemState', discussionPointStateLabel)}><span class="weekly-problem-meta-label">${discussionPointStateLabel}</span>${note('problemState')}</div>
                    <button type="button" class="weekly-problem-toggle" data-weekly-toggle-problem aria-expanded="${!collapsed}">${problemToggleLabel(collapsed)}</button>
                    ${editable ? `<button type="button" class="relation-link weekly-problem-edit" data-weekly-meeting="${escape(meeting.id)}">Modifier</button>` : ''}
                    ${editable ? `<button type="button" class="relation-link weekly-problem-delete" data-weekly-remove-problem title="Supprimer le problème ${discussionNumber(index)}">Supprimer</button>` : ''}
                  </div>
                </div>
                <div class="weekly-problem-meta"${detail}>${problemSummaryFields.filter(([fieldKey]) => fieldKey !== 'problemState').map(([fieldKey, fieldLabel]) => `<div${editAttrs(fieldKey, fieldLabel)}><span class="weekly-problem-meta-label">${fieldLabel}</span>${note(fieldKey)}</div>`).join('')}</div>
              </td>`;
              return `<td role="cell" data-field-label="${label}" class="weekly-meeting-note"${detail}${editAttrs(key, label)}>${note(key)}${photoFields.has(key) ? meetingPhotos(meeting, problem, key) : ''}</td>`;
            }).join('')}</tr>`;
        }).join('') || `<tr><td colspan="${problemColumns.length}">Aucun problème renseigné.${editable ? ` <button type="button" class="link-btn" data-weekly-meeting="${escape(meeting.id)}">Modifier la réunion</button>` : ''}</td></tr>`}</tbody>
      </table></div>`, {className:'weekly-problem-section', headerAction:addProblem, count:problems.length})}
      ${meetingActionsMarkup(project, meeting)}
      <div data-weekly-planning>${collapsibleWeeklySection(meeting.id, 'planning', 'Planning des actions', meetingActionTimeline(project, meeting), {className:'weekly-meeting-planning'})}</div>
      <div class="weekly-meeting-support">
      ${relations ? collapsibleWeeklySection(project.id, 'relations', 'Fiches associées', relations) : ''}
      ${expenseSection(project)}</div>
      ${projectConclusionSection(project)}
      </section></div>`;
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
    const detachedActions = actionsFor(problem);
    if (!confirm(`Supprimer le problème « ${problem.issues || 'Sans intitulé'} » de ce compte rendu ?${detachedActions.length ? '\nLes actions associées seront conservées sans lien.' : ''}`)) return;

    const additional = original.additionalProblems || [];
    const updated = {...original, additionalProblems: additional.filter(item => item.id !== problemId)};
    if (detachedActions.length) updated.unlinkedActions = [...(original.unlinkedActions || []), ...detachedActions];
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
    showForm(addDiscussionPointLabel, `<label>${problemTitleLabel}<input name="issues" required></label>${discussionOperationFields(project)}<label>Priorité ${meetingFieldInput('priority', 'Priorité')}</label><label>Date de résolution prévue ${meetingFieldInput('resolutionDueDate', 'Date de résolution prévue')}</label><label>${discussionPointStateLabel} ${meetingFieldInput('problemState', discussionPointStateLabel)}</label>`, form => {
      const issues = form.get('issues').trim();
      const priority = form.get('priority') || '';
      const resolutionDueDate = form.get('resolutionDueDate') || '';
      const problemState = problemStateLabel(form.get('problemState'));
      if (!issues) throw new Error('Renseignez le titre du problème.');
      const currentProject = findProject(project.id);
      const current = meetingFor(currentProject, meeting.id);
      if (!current) throw new Error('Ce compte rendu est introuvable.');
      const operation = readDiscussionOperation(currentProject, form);
      if (!hasProblemContent(current) && !current.additionalProblems?.length) {
        const previousStart = current.startedOn;
        const previousState = current.problemState;
        current.issues = issues;
        const previousOperation = {operation:current.operation, operationId:current.operationId};
        setDiscussionOperation(current, operation);
        current.startedOn = current.date;
        current.problemState = problemState;
        if (priority) current.priority = priority;
        if (resolutionDueDate) current.resolutionDueDate = resolutionDueDate;
        try { saveMeetingContent(currentProject, current); }
        catch (error) { delete current.issues; setDiscussionOperation(current, previousOperation); delete current.priority; delete current.resolutionDueDate; if (previousStart === undefined) delete current.startedOn; else current.startedOn = previousStart; if (previousState === undefined) delete current.problemState; else current.problemState = previousState; throw error; }
        expandedWeeklySections.add(weeklySectionKey(meeting.id, 'problems'));
        return;
      }
      const previous = current.additionalProblems;
      current.additionalProblems = [...(previous || []), {id: newId(), issues, ...operation, priority, resolutionDueDate, problemState, startedOn: current.date}];
      try { save(); }
      catch (error) { current.additionalProblems = previous; throw error; }
      expandedWeeklySections.add(weeklySectionKey(meeting.id, 'problems'));
    });
  }

  function fieldDisplay(meeting, key) {
    if (key === 'problemState') return problemStateLabel(meeting?.problemState);
    if (key === 'resolutionDueDate') {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(meeting?.[key] || '');
      return match ? `${match[3]}/${match[2]}/${match[1]}` : '—';
    }
    return meeting?.[key] || '—';
  }

  function resolutionSummary(dueDate, startDate, todayDate = today()) {
    const due = utcDay(dueDate);
    const start = utcDay(startDate);
    const todayDay = utcDay(todayDate);
    const duration = days => {
      const weeks = Math.floor(days / 7), extra = days % 7;
      return [weeks ? `${weeks} sem.` : '', extra || !weeks ? `${extra} j` : ''].filter(Boolean).join(' ');
    };
    const elapsed = todayDay - start;
    const rows = [];
    if (Number.isFinite(elapsed)) rows.push(`<span title="Depuis le ${shortDate(startDate)}">${elapsed < 0 ? 'Pas encore démarré' : `Temps écoulé : ${duration(elapsed)}`}</span>`);
    if (Number.isFinite(due)) {
      const planned = due - start;
      const remaining = due - todayDay;
      const plannedText = Number.isFinite(planned) ? planned >= 0 ? duration(planned) : 'Avant le début' : '—';
      const remainingText = remaining < 0 ? `En retard : ${duration(-remaining)}` : remaining === 0 ? 'Échéance aujourd’hui' : `Reste : ${duration(remaining)}`;
      rows.push(`<span title="De la date de début à la date prévue">Durée prévue : ${plannedText}</span><strong${remaining < 0 ? ' class="is-overdue"' : ''}>${remainingText}</strong>`);
    }
    return rows.length ? `<span class="weekly-resolution-summary">${rows.join('')}</span>` : '';
  }

  function setMeetingText(problem, key, value, {conclusion = false} = {}) {
    if (key === 'comment' && value !== String(problem.comment || '').trim()) {
      const now = new Date();
      if (conclusion) problem.conclusionUpdatedAt = now.toISOString();
      if (value) problem.commentDate = productionDateTime(now, false).date;
      else delete problem.commentDate;
    }
    problem[key] = value;
  }

  function conclusionTimestamp(updatedAt) {
    const {date, time} = productionDateTime(updatedAt, false);
    return date ? `<time class="weekly-comment-date" datetime="${escape(updatedAt)}" title="Heure de Paris">Dernière modification : ${shortDate(date)} à ${time}</time>` : '';
  }

  function meetingFieldMarkup(problem, key, meetingDate) {
    const value = fieldDisplay(problem, key);
    if (key === 'comment' && meetingDate && problem?.conclusionUpdatedAt) {
      const timestamp = conclusionTimestamp(problem.conclusionUpdatedAt);
      if (timestamp) return escape(value) + timestamp;
    }
    if (key === 'comment' && problem?.comment?.trim() && /^\d{4}-\d{2}-\d{2}$/.test(problem.commentDate || '')) {
      return `${escape(value)}<time class="weekly-comment-date" datetime="${escape(problem.commentDate)}">${meetingDate ? 'Dernière modification :' : 'Commentaire du'} ${shortDate(problem.commentDate)}</time>`;
    }
    if (key === 'resolutionDueDate') return escape(value) + resolutionSummary(problem?.resolutionDueDate, problem?.startedOn || meetingDate);
    if (key === 'problemState') return `<span class="weekly-problem-state" data-tone="${problemStateTones[value]}">${escape(value)}</span>`;
    if (key !== 'priority') return escape(value);
    const tone = {Normale:'normal', Élevée:'high', Urgente:'urgent'}[value];
    return typeof tone === 'string' ? `<span class="weekly-priority" data-tone="${tone}">${escape(value)}</span>` : escape(value);
  }

  function actionWeekSelect(date, selected = '', name = 'actionWeek') {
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
    return `<select name="${name}"><option value="">Non définie</option>${groups}</select>`;
  }

  const actionStatusIcons = {
    done:'M7 12l3 3 7-7', todo:'M8 12h8', late:'M12 6v6l4 2',
    unfinished:'M9 9l6 6m0-6-6 6', postponed:'M7 12h10m-4-4 4 4-4 4'
  };
  function actionState(status) {
    return `<span class="weekly-action-state" data-weekly-action-status="${status}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="${actionStatusIcons[status]}"/></svg>${planningStatusLabels[status]}</span>`;
  }

  const actionFilterStatuses = ['todo','late','postponed','unfinished','done']
    .map(status => [status, status === 'late' ? 'Retardée' : planningStatusLabels[status]]);
  const matchesActionFilters = (weeks, status) => (!meetingActionFilters.week || weeks.includes(meetingActionFilters.week)) &&
    (!meetingActionFilters.status || meetingActionFilters.status === status);
  const actionFilterResult = (visible, total) => visible === 0 ? 'Aucune action ne correspond aux filtres.'
    : `${visible} action${visible === 1 ? '' : 's'} affichée${visible === 1 ? '' : 's'} sur ${total}.`;

  const actionCommentPhotos = action => (action.commentPhotos || []).filter(file => file?.path);

  function commentPhotoLinks(photos, removable = false) {
    if (!photos.length) return '';
    return `<div class="weekly-photos">${photos.map(file => {
      const name = escape(file.name || 'Photo');
      return `<div class="weekly-photo-item"><a data-weekly-photo="${escape(file.path)}" target="_blank" rel="noopener noreferrer" aria-label="Ouvrir ${name}">${name}</a>
        ${removable ? `<button type="button" class="link-btn weekly-photo-remove" data-remove-comment-photo aria-label="Retirer ${name}">Retirer</button>` : ''}</div>`;
    }).join('')}</div>`;
  }

  function actionCommentMarkup(action, index, editable) {
    const photos = actionCommentPhotos(action);
    const comment = action.comment?.trim() || (photos.length ? `${photos.length} photo${photos.length > 1 ? 's' : ''}` : '');
    const label = comment ? meetingFieldMarkup({...action, comment}, 'comment') : '';
    const trigger = editable ? `<button type="button" class="relation-link weekly-action-comment-trigger" data-weekly-action-comment="${index}"${comment ? ' data-filled' : ''} title="Modifier le commentaire" aria-label="Action ${index + 1} · Modifier le commentaire">${label || '—'}</button>` : label;
    return trigger + commentPhotoLinks(photos);
  }

  function assignedMember(project, action) {
    const member = window.MoldCloud?.getMember?.();
    const name = member?.display_name?.trim().toLowerCase();
    const matches = value => String(value || '').trim().toLowerCase() === name;
    return !canEdit() && member?.active && name && roles.some(([key]) => matches(project[key])) &&
      actionActors(action).some(matches);
  }

  function memberProgress(project, index) {
    const cloud = window.MoldCloud;
    const user = cloud.getUserId();
    const meeting = project.meetings?.find(item => item.id === selectedMeetingId);
    if (!meeting || dialog.open || !user) return;
    const group = meetingActions(meeting)[index];
    if (!group || !assignedMember(project, group.action)) return;
    const expected = structuredClone(group.action);
    const allowed = () => user === cloud.getUserId() && findProject(project.id) === project &&
      meeting.id === selectedMeetingId && assignedMember(project, expected);
    const initial = expected.completed ? 'yes' : expected.notCompleted ? 'failed'
      : expected.postponedToWeek ? 'report' : 'no';
    showForm('Mettre à jour mon action', `
      <strong>${escape(expected.text)}</strong>
      <label>État de l’action<select name="done">
        ${[['no','À faire'],['yes','Terminée'],['report','Reportée'],['failed','Non réalisée']]
          .map(([value,label]) => `<option value="${value}"${initial === value ? ' selected' : ''}>${label}</option>`).join('')}
      </select></label>
      <div data-member-report hidden>
        <label>Reporter à la semaine${actionWeekSelect(meeting.date,expected.postponedToWeek,'reportWeek')}</label>
        <label>Motif du report (facultatif)<textarea name="reason" maxlength="8000">${escape(expected.delayReason)}</textarea></label>
      </div>
      <label>Commentaire<textarea name="note" maxlength="8000">${escape(expected.comment)}</textarea></label>`, async form => {
      const state = form.get('done');
      const values = {pid:project.id, mid:meeting.id, grp:group.key,
        idx:group.index, expected, done:state==='yes', note:String(form.get('note')).trim()};
      if (state === 'report') {
        const week = parseActionWeek(form.get('reportWeek'));
        if (!expected.targetWeek) throw new Error('Une semaine de fin prévue est nécessaire pour reporter cette action.');
        if (!week || week <= expected.targetWeek) throw new Error('Choisissez une semaine après la semaine de fin initiale.');
        Object.assign(values,{outcome:state,report_week:week,reason:String(form.get('reason')).trim()});
      } else if (state === 'failed' || (state === 'no' && (initial === 'failed' || initial === 'report'))) {
        Object.assign(values,{outcome:state,report_week:null,reason:null});
      }
      const saved = await cloud.saveActionProgress(values);
      if (!allowed()) return;
      if (!saved || typeof saved !== 'object') throw new Error('Action non enregistrée.');
      setActionGroup(group, group.actions.map((item,i) => i===group.index ? saved : item));
    }, {canSubmit:allowed,lockDuringSave:true,success:'Action mise à jour'});
    const status = dialog.querySelector('[name=done]');
    const toggleReport = () => {
      const reporting = status.value === 'report';
      dialog.querySelector('[data-member-report]').hidden = !reporting;
      dialog.querySelector('[name=reportWeek]').required = reporting;
    };
    status.addEventListener('change',toggleReport);
    toggleReport();
  }

  function meetingActionsMarkup(project, meeting) {
    const editable = canEdit();
    const problems = problemsForMeeting(meeting);
    const actions = meetingActions(meeting);
    const currentWeek = parisActionWeek();
    const weeks = new Set([currentWeek]);
    if (meetingActionFilters.week) weeks.add(meetingActionFilters.week);
    let visible = 0;
    const items = actions.map(({action, problem}, index) => {
      const week = actionDueWeek(action);
      const plannedWeeks = actionPlanningWeeks(action, week, true).map(w => w || 'unscheduled');
      for (const planned of plannedWeeks) weeks.add(planned);
      const status = planningStatus(action);
      const original = status === 'postponed' ? validActionWeek(action.targetWeek) : '';
      const moved = isTransferWeek(meetingActionFilters.week, original, week);
      const incoming = isTransferDestination(meetingActionFilters.week, original, week);
      const matches = matchesActionFilters(plannedWeeks, status);
      if (matches) visible++;
      const assigned = actionActors(action).map(name => {
        const labels = roles.filter(([key]) => personKey(project[key]) === personKey(name)).map(([, label]) => label);
        return labels.length ? `${name} (${labels.join(' · ')})` : name;
      });
      const comment = action.comment?.trim() || actionCommentPhotos(action).length;
      const mine = assignedMember(project, action);
      return `<li value="${index + 1}" data-weekly-action-week="${escape(week)}" data-weekly-action-weeks="${plannedWeeks.join(' ')}" data-weekly-action-status="${status}" data-weekly-report-from="${original}"${moved ? ' data-weekly-moved-out' : ''}${incoming ? ' data-weekly-moved-in' : ''}${matches ? '' : ' hidden'}><div class="weekly-action-line"><div>${actionState(status)}<strong>${escape(action.text || 'Action à préciser')}</strong><span class="sub weekly-actor-role">Acteurs : ${escape(assigned.join(', ') || 'Non attribué')}</span>
        <span class="sub">Point de discussion : ${problem ? `<button type="button" class="weekly-timeline-problem-link" data-weekly-jump-problem="${problems.indexOf(problem)}">${escape(problem.issues || 'Sans intitulé')}</button>` : 'Non associé'}</span>
        <div class="weekly-action-period"><span class="weekly-action-week"${action.startWeek ? '' : ' data-unset'}>Début prévu : ${escape(action.startWeek || 'Non défini')}</span><span class="weekly-action-week"${action.targetWeek ? '' : ' data-unset'}>Fin prévue : ${escape(action.targetWeek || 'Non définie')}</span>
          ${action.postponedToWeek ? `<span class="weekly-action-week" data-weekly-new-deadline>Décalée à : ${escape(action.postponedToWeek)}</span>` : ''}
          ${action.postponedToWeek && isActionPending(action) && (editable || mine) ? `<button type="button" class="link-btn" data-report-again="${index}">Reporter à nouveau</button>` : ''}</div>
        ${action.delayReason ? `<p class="weekly-action-reason"><b>Motif :</b> ${escape(action.delayReason)}</p>` : ''}</div>
        ${comment || editable || mine ? `<div class="weekly-action-side"><div class="weekly-action-comment">${actionCommentMarkup(action, index, editable)}</div>
          ${mine ? `<button type="button" class="relation-link weekly-problem-edit" data-weekly-progress="${index}">État et commentaire</button>` : ''}
          ${editable ? `<div class="weekly-action-controls"><button type="button" class="relation-link weekly-problem-edit" data-weekly-edit-action="${index}">Modifier</button><button type="button" class="relation-link weekly-problem-delete" data-weekly-delete-action="${index}">Supprimer</button></div>` : ''}</div>` : ''}</div></li>`;
    }).join('');
    const option = (value, label, active) => `<option value="${escape(value)}"${value === active ? ' selected' : ''}>${escape(label)}</option>`;
    const weekOptions = [...weeks].sort().map(week => {
      const label = week === 'unscheduled' ? 'Non planifiée' : week === currentWeek ? `${week} · Cette semaine` : week;
      return option(week, label, meetingActionFilters.week);
    }).join('');
    const body = items ? `<div class="weekly-action-filters">
      <label class="weekly-week-filter">Semaine <select data-weekly-action-filter="week"${meetingActionFilters.week === currentWeek ? ' data-weekly-current-selection' : ''}>${option('', 'Toutes les semaines', meetingActionFilters.week)}${weekOptions}</select></label>
      <label class="weekly-week-filter">État <select data-weekly-action-filter="status">${option('', 'Tous les états', meetingActionFilters.status)}${actionFilterStatuses.map(([value, label]) => option(value, label, meetingActionFilters.status)).join('')}</select></label>
      </div><p class="sub" role="status" data-weekly-action-filter-result>${actionFilterResult(visible, actions.length)}</p><ol class="weekly-action-list"${visible ? '' : ' hidden'}>${items}</ol>`
      : '<p class="sub">Aucune action enregistrée.</p>';
    const headerAction = editable ? '<button type="button" class="link-btn" data-weekly-add-individual-action>＋ Ajouter une action</button>' : '';
    return collapsibleWeeklySection(meeting.id, 'actions', 'Actions et acteurs', body, {headerAction, count:actions.length});
  }

  function editActionComment(project, meeting, index, container) {
    if (dialog.open || !canEdit() || !Number.isInteger(index) || index < 0) return;
    const selected = meetingActions(meeting)[index];
    if (!selected || !container) return;
    const {action} = selected;
    const originalActions = JSON.stringify(selected.actions);
    const cloud = window.MoldCloud;
    const userId = cloud?.getUserId?.();
    const canAttach = !!cloud?.canManageAttachments?.();
    const kept = actionCommentPhotos(action);
    const staged = [];
    container.innerHTML = `<form class="weekly-cell-form"><textarea name="comment" data-weekly-field-input aria-label="Commentaire de l’action ${index + 1}">${escape(action.comment)}</textarea>
      ${commentPhotoLinks(kept, canAttach)}
      ${canAttach ? '<ul class="weekly-staged-photos" aria-live="polite" hidden></ul><p class="sub">Collez une image ici (Ctrl+V / ⌘+V).</p>' : ''}
      <p class="weekly-error" role="status" hidden></p>
      <div class="weekly-actions"><button type="button" class="back-btn">Annuler</button><button type="submit" class="primary-btn">Enregistrer</button></div></form>`;
    const form = container.querySelector('form');
    const editor = form.elements.namedItem('comment');
    const submit = form.querySelector('[type=submit]');
    const error = form.querySelector('[role=status]');
    if (canAttach) bindPhotoPaste(editor, staged, () => kept.length);
    loadWeeklyAttachments(form);
    for (const button of form.querySelectorAll('[data-remove-comment-photo]')) {
      button.onclick = () => {
        const item = button.closest('.weekly-photo-item');
        kept.splice([...item.parentElement.children].indexOf(item), 1);
        item.remove();
        error.hidden = true;
        editor.focus();
      };
    }
    const finish = record => {
      container.innerHTML = actionCommentMarkup(record, index, canEdit());
      loadWeeklyAttachments(container);
      container.querySelector('button')?.focus({preventScroll:true});
    };
    form.querySelector('.back-btn').onclick = () => finish(action);
    form.onkeydown = event => {
      if (event.key === 'Escape' && !submit.disabled) { event.preventDefault(); finish(action); }
    };
    const currentGroup = () => {
      if (!form.isConnected || !canEdit() || cloud?.getUserId?.() !== userId) throw new Error('Cette action ne peut plus être modifiée.');
      const current = findProject(project.id)?.meetings?.find(item => item.id === meeting.id);
      const group = current && meetingActionGroups(current).find(item => item.key === selected.key);
      if (!group || JSON.stringify(group.actions) !== originalActions) {
        throw new Error('Cette action a changé. Rouvrez l’éditeur pour réessayer.');
      }
      return group;
    };
    form.onsubmit = async event => {
      event.preventDefault();
      if (submit.disabled || pendingPhotoUploads.has(meeting.id)) return;
      const value = editor.value.trim();
      const photosChanged = staged.length > 0 || kept.length !== actionCommentPhotos(action).length;
      if (!photosChanged && value === String(action.comment || '').trim()) { finish(action); return; }
      const uploaded = [];
      const next = {...action, comment:value};
      error.hidden = true;
      pendingPhotoUploads.add(meeting.id);
      for (const control of form.elements) control.disabled = true;
      if (staged.length) submit.textContent = 'Envoi…';
      try {
        let group = currentGroup();
        if (photosChanged && !cloud?.canManageAttachments?.()) throw new Error('Vous ne pouvez plus modifier les photos.');
        for (const file of staged) {
          uploaded.push(await cloud.uploadPannePhoto(`action-${meeting.id}-${newId()}`, file));
          group = currentGroup();
        }
        if (photosChanged) {
          if (kept.length || uploaded.length) next.commentPhotos = [...kept, ...uploaded];
          else delete next.commentPhotos;
        }
        if (value || next.commentPhotos?.length) next.commentDate = productionDateTime(new Date(), false).date;
        else delete next.commentDate;
        const rollback = setActionGroup(group, group.actions.map((item, position) => position === selected.index ? next : item));
        try { save(); }
        catch (cause) { rollback(); throw cause; }
      } catch (cause) {
        if (cloud?.getUserId?.() === userId) await Promise.allSettled(uploaded.map(file => cloud.removePannePhoto(file.path)));
        error.textContent = cause.message || 'Impossible d’enregistrer le commentaire.';
        error.hidden = false;
        return;
      } finally {
        pendingPhotoUploads.delete(meeting.id);
        for (const control of form.elements) control.disabled = false;
        submit.textContent = 'Enregistrer';
      }
      finish(next);
      toast('Commentaire enregistré');
    };
    editor.focus({preventScroll:true});
  }

  function removeMeetingAction(meeting, displayIndex) {
    if (!canEdit() || dialog.open || pendingPhotoUploads.has(meeting.id)) return;
    const selected = meetingActions(meeting)[displayIndex];
    if (!selected || !confirm(`Supprimer l’action « ${selected.action.text || 'Sans intitulé'} » de ce compte rendu ?`)) return;
    const rollback = setActionGroup(selected, selected.actions.filter((_, index) => index !== selected.index));
    try { save(); }
    catch (error) { rollback(); toast(error.message); return; }
    render();
    toast('Action supprimée');
  }

  function editMeetingAction(project, meeting, displayIndex) {
    if (dialog.open || !canEdit()) return;
    const groups = meetingActionGroups(meeting);
    const selected = displayIndex === undefined ? undefined : meetingActions(meeting)[displayIndex];
    if (displayIndex !== undefined && !selected) return;
    const initial = selected?.action || {};
    const initialKey = selected?.key || 'unlinked';
    const originalActions = JSON.stringify(selected?.actions);
    const choices = uniqueActorNames([...actionActors(initial), ...actorChoices(project, meeting)]);
    const available = new Map(choices.map(name => [personKey(name), name]));
    const assigned = new Set(actionActors(initial).map(personKey));
    const checkbox = (name, checked = false) => checklistOption('actor', name, name, checked);
    const title = selected ? 'Modifier l’action' : 'Ajouter une action';
    const status = initial.completed === true ? 'done' : initial.notCompleted === true ? 'failed'
      : initial.postponedToWeek || initial.delayed === true || isActionLate(initial) ? 'delayed' : 'pending';
    const showDelayFields = status === 'delayed';

    showForm(title, `<div class="weekly-action-editor">
      <label>Action<textarea name="actionText">${escape(initial.text)}</textarea></label>
      <label>Point de discussion associé<select name="actionDiscussion"><option value="unlinked">Sans point associé</option>
        ${groups.filter(group => group.problem).map((group, index) => `<option value="${escape(group.key)}"${group.key === initialKey ? ' selected' : ''}>${discussionNumber(index)} · ${escape(group.problem.issues || 'Sans intitulé')}</option>`).join('')}</select></label>
      <details class="weekly-action-actors"><summary>Acteurs <span class="sub" data-weekly-actor-summary></span></summary>
        <div class="weekly-options" data-weekly-actor-options>${[...available].map(([key, name]) => checkbox(name, assigned.has(key))).join('')}</div>
        <div class="weekly-action-actor-entry"><input type="text" name="manualActor" aria-label="Nom d’un autre acteur" placeholder="Saisir un autre nom"><button type="button" class="link-btn" data-weekly-add-actor>Ajouter</button></div>
      </details><div class="weekly-action-period-fields"><label>Semaine de début prévue${actionWeekSelect(meeting.date, initial.startWeek, 'actionStartWeek')}</label>
      <label>Semaine de fin prévue${actionWeekSelect(meeting.date, initial.targetWeek)}</label></div>
      <label>État de l’action<select name="actionProgress" aria-controls="weekly-action-delay-fields">
        ${[['pending','À faire'],['delayed','Action retardée'],['done','Terminée'],['failed','Non réalisée']].map(([value,label]) => `<option value="${value}"${status === value ? ' selected' : ''}>${label}</option>`).join('')}
      </select></label>
      <fieldset id="weekly-action-delay-fields"${showDelayFields ? '' : ' hidden disabled'}><legend>Report de l’action</legend>
        <label>Décaler à la semaine${actionWeekSelect(meeting.date, initial.postponedToWeek, 'actionPostponement')}</label>
        <label>Motif du report ou de la non-réalisation (facultatif)<textarea name="actionDelayReason" maxlength="1000">${escape(initial.delayReason)}</textarea></label>
      </fieldset>
    </div>`, form => {
      const currentProject = findProject(project.id);
      const current = meetingFor(currentProject, meeting.id);
      if (!current) throw new Error('Ce compte rendu est introuvable.');
      if (pendingPhotoUploads.has(meeting.id)) throw new Error('Réessayez après l’importation des images.');
      const currentGroups = meetingActionGroups(current);
      const key = form.get('actionDiscussion');
      const originalDestination = groups.find(group => group.key === key);
      const destination = currentGroups.find(group => group.key === key);
      if (!originalDestination || !destination || destination.problem?.issues !== originalDestination.problem?.issues) {
        throw new Error('Ce point de discussion a changé. Rouvrez l’éditeur pour réessayer.');
      }
      const source = selected && currentGroups.find(group => group.key === selected.key);
      if (selected && (!source || JSON.stringify(source.actions) !== originalActions)) throw new Error('Cette action a changé. Rouvrez l’éditeur pour réessayer.');
      const actors = uniqueActorNames([...form.getAll('actor'), form.get('manualActor')]);
      const progress = form.get('actionProgress');
      const saveDelayFields = progress === 'delayed';
      const next = {...initial, text:String(form.get('actionText') || '').trim(), actors, actor:actors[0] || '',
        startWeek:parseActionWeek(form.get('actionStartWeek')), targetWeek:parseActionWeek(form.get('actionWeek')),
        completed:progress === 'done'};
      if (!next.text && !actors.length) throw new Error('Renseignez l’intitulé ou un acteur.');
      if (next.startWeek && next.targetWeek && next.startWeek > next.targetWeek) throw new Error('La semaine de fin ne peut pas précéder la semaine de début.');
      if (progress === 'failed') next.notCompleted = true;
      else delete next.notCompleted;
      if (saveDelayFields) next.delayed = true;
      else delete next.delayed;
      if (saveDelayFields) {
        const postponedToWeek = parseActionWeek(form.get('actionPostponement'));
        const delayReason = String(form.get('actionDelayReason') || '').trim();
        if (postponedToWeek) next.postponedToWeek = postponedToWeek;
        else delete next.postponedToWeek;
        if (delayReason) next.delayReason = delayReason;
        else delete next.delayReason;
      }
      if (next.postponedToWeek && (!next.targetWeek || next.postponedToWeek <= next.targetWeek)) {
        throw new Error(saveDelayFields ? 'Le report doit être après la semaine de fin initiale.'
          : 'La semaine de fin initiale doit précéder la semaine de report enregistrée.');
      }
      if (next.completed && initial.completed !== true) next.completedAt = new Date().toISOString();
      if (!next.completed) delete next.completedAt;
      const rollbacks = [];
      if (source && source.key === destination.key) {
        rollbacks.push(setActionGroup(source, source.actions.map((action, index) => index === selected.index ? next : action)));
      } else {
        if (source) rollbacks.push(setActionGroup(source, source.actions.filter((_, index) => index !== selected.index)));
        rollbacks.push(setActionGroup(destination, [...destination.actions, next]));
      }
      try { saveMeetingContent(currentProject, current); }
      catch (error) { for (const rollback of rollbacks.reverse()) rollback(); throw error; }
    });
    const editor = dialog.querySelector('.weekly-action-editor');
    const progress = editor.querySelector('[name="actionProgress"]');
    const delayFields = editor.querySelector('#weekly-action-delay-fields');
    progress.addEventListener('change', () => {
      const show = progress.value === 'delayed';
      delayFields.hidden = delayFields.disabled = !show;
    });
    const manual = editor.querySelector('[name="manualActor"]');
    const updateSummary = () => {
      editor.querySelector('[data-weekly-actor-summary]').textContent = [...editor.querySelectorAll('[name="actor"]:checked')]
        .map(input => input.value).join(', ') || 'Aucun acteur sélectionné';
    };
    const addChoice = value => {
      const name = String(value ?? '').trim();
      const key = personKey(name);
      if (!key || available.has(key)) return;
      available.set(key, name);
      editor.querySelector('[data-weekly-actor-options]').insertAdjacentHTML('beforeend', checkbox(name));
    };
    const addManualActor = () => {
      const key = personKey(manual.value);
      if (!key) { manual.focus(); return; }
      addChoice(manual.value);
      const option = [...editor.querySelectorAll('[name="actor"]')].find(input => personKey(input.value) === key);
      if (option) option.checked = true;
      manual.value = '';
      updateSummary();
      manual.focus();
    };
    updateSummary();
    editor.addEventListener('change', event => { if (event.target.matches('[name="actor"]')) updateSummary(); });
    editor.querySelector('[data-weekly-add-actor]').onclick = addManualActor;
    manual.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      addManualActor();
    });
    editor.querySelector('textarea').focus();
    window.MoldCloud?.listActiveMembers?.().then(members => {
      if (editor.isConnected) members.forEach(member => addChoice(member.display_name));
    }).catch(() => {});
  }

  function actorChoices(project, meeting) {
    return [...new Set([
      ...roles.map(([key]) => project[key]), ...(meeting.attendees || []), meeting.actor
    ].map(name => (name || '').trim()).filter(Boolean))];
  }

  function discussionOperationFields(project, problem = {}) {
    const entries = operationFlowEntries(project);
    const selected = linkedDiscussionOperation(problem, entries);
    return `<label>Opération du schéma<select name="operation" data-weekly-operation-choice>
        <option value="">${entries.length ? 'Aucune opération associée' : 'Aucune opération définie dans le schéma'}</option>
        ${problem.operation && !selected ? `<option value="keep" selected>${escape(problem.operation)} (hors schéma)</option>` : ''}
        ${entries.map(item => `<option value="flow:${escape(item.id)}"${item === selected ? ' selected' : ''}>${operationFlowLabel(item.index)} · ${escape(item.name)}</option>`).join('')}
      </select></label>`;
  }

  function meetingFieldInput(key, label, value = '') {
    const attributes = `name="${key}" aria-label="${label}" data-weekly-field-input`;
    if (key === 'resolutionDueDate') return `<input type="date" ${attributes} value="${escape(value)}">`;
    if (key === 'problemState') return `<select ${attributes}>${problemStates.map(state => `<option value="${escape(state)}"${problemStateLabel(value) === state ? ' selected' : ''}>${escape(state)}</option>`).join('')}</select>`;
    if (key === 'priority') {
      const options = value && !priorityOptions.includes(value) ? [...priorityOptions, value] : priorityOptions;
      return `<select ${attributes}><option value="">—</option>${options.map(option => `<option value="${escape(option)}"${value === option ? ' selected' : ''}>${escape(option)}</option>`).join('')}</select>`;
    }
    return `<textarea ${attributes}>${escape(value)}</textarea>`;
  }

  function meetingPhotos(meeting, problem, key) {
    const busy = pendingPhotoUploads.has(meeting.id);
    const editable = canEdit() && window.MoldCloud?.canManageAttachments?.();
    const attachments = (problem[photoFields.get(key)] || []).filter(photo => photo.path);
    return `<div data-weekly-attachment-area="${key}">${attachments.length ? `<div class="weekly-photos">${attachments.map(file => {
      const name = escape(file.name || (isWeeklyDocument(file) ? 'Document' : 'Photo'));
      return isWeeklyDocument(file)
        ? `<a class="weekly-document-link" data-weekly-document="${escape(file.path)}" data-weekly-document-name="${name}" target="_blank" rel="noopener noreferrer" aria-label="Télécharger ${name}"><span aria-hidden="true">↓</span>${name}</a>`
        : `<div class="weekly-photo-item"><a data-weekly-photo="${escape(file.path)}" target="_blank" rel="noopener noreferrer" aria-label="Ouvrir ${name}"><span>${name}</span></a>${editable ? `<button type="button" class="relation-link weekly-photo-remove" data-weekly-remove-photo="${escape(file.path)}" data-weekly-photo-field="${key}" aria-label="Supprimer ${name}"${busy ? ' disabled' : ''}>Supprimer</button>` : ''}</div>`;
    }).join('')}</div>` : ''}</div>`;
  }

  function removeMeetingPhoto(key, path, problemId) {
    if (!canEdit() || !window.MoldCloud?.canManageAttachments?.() || pendingPhotoUploads.has(selectedMeetingId)) return;
    const field = photoFields.get(key);
    const meeting = findProject(selectedId)?.meetings?.find(item => item.id === selectedMeetingId);
    const problem = problemIn(meeting, problemId);
    const previous = field && problem?.[field];
    const index = previous ? previous.findIndex(file => file?.path === path && !isWeeklyDocument(file)) : -1;
    if (index < 0 || !confirm(`Supprimer « ${previous[index].name || 'Photo'} » de ce compte rendu ? Les autres comptes rendus ne seront pas modifiés.`)) return;
    // Weekly copies may share the same storage object. Remove only this reference.
    problem[field] = previous.filter((_, position) => position !== index);
    try { save(); }
    catch (error) { problem[field] = previous; toast(error.message || 'Impossible de supprimer la photo.'); return; }
    render();
    toast('Photo retirée du compte rendu.');
  }

  function loadWeeklyAttachments(root = content) {
    for (const link of root.querySelectorAll('[data-weekly-document]')) {
      window.MoldCloud?.achatAttachmentUrl?.(link.dataset.weeklyDocument).then(url => {
        if (!link.isConnected || !url) return;
        const download = new URL(url, document.baseURI);
        download.searchParams.set('download', link.dataset.weeklyDocumentName);
        link.href = download.href;
      }).catch(() => {});
    }
    for (const link of root.querySelectorAll('[data-weekly-photo]')) {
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

  function weeklyClipboardImages(event) {
    if (!event.clipboardData) return [];
    const images = [...(event.clipboardData.items || [])].map(item => item.kind === 'file' ? item.getAsFile() : null).filter(Boolean);
    return (images.length ? images : [...event.clipboardData.files]).filter(file => file.type.startsWith('image/'));
  }

  const largeMeetingFields = new Set(['issues', 'description', 'analysis', 'solutions', 'comment']);
  function openLargeMeetingEditor(key, label, problem, findProblem, meetingId) {
    const cloud = window.MoldCloud;
    const photoField = photoFields.get(key);
    const canPaste = photoField && cloud?.canManageAttachments?.();
    const staged = [];
    showForm(`Modifier · ${escape(label)}`, `<label class="weekly-large-editor">${escape(label)}${meetingFieldInput(key, label, problem[key])}</label>
      ${canPaste ? '<p class="sub">Collez une image dans le champ (Ctrl+V / ⌘+V). Elle sera ajoutée à l’enregistrement.</p><ul data-weekly-staged-images hidden></ul><p class="weekly-error" data-weekly-paste-error role="status" hidden></p>' : ''}`,
      async form => {
        if (staged.length && !cloud.canManageAttachments?.()) throw new Error('Vous ne pouvez plus joindre d’images.');
        const uploaded = [];
        if (staged.length) pendingPhotoUploads.add(meetingId);
        try {
          for (const file of staged) uploaded.push(await cloud.uploadPannePhoto(`reunion-${meetingId}-${newId()}`, file));
          const current = findProblem();
          if (!canEdit() || !current) throw new Error('Ce compte rendu ne peut plus être modifié.');
          const oldText = current[key];
          const oldCommentDate = current.commentDate;
          const oldConclusionTime = current.conclusionUpdatedAt;
          const oldPhotos = photoField ? current[photoField] : undefined;
          setMeetingText(current, key, String(form.get(key) || '').trim(), {conclusion:true});
          if (uploaded.length) current[photoField] = [...(oldPhotos || []), ...uploaded];
          try { save(); }
          catch (error) {
            current[key] = oldText;
            if (key === 'comment') {
              if (oldCommentDate === undefined) delete current.commentDate;
              else current.commentDate = oldCommentDate;
              if (oldConclusionTime === undefined) delete current.conclusionUpdatedAt;
              else current.conclusionUpdatedAt = oldConclusionTime;
            }
            if (uploaded.length) current[photoField] = oldPhotos;
            throw error;
          }
        } catch (error) {
          await Promise.allSettled(uploaded.map(file => cloud.removePannePhoto(file.path)));
          throw error;
        } finally {
          if (staged.length) pendingPhotoUploads.delete(meetingId);
        }
      }, {lockDuringSave: true});
    const editor = dialog.querySelector('[data-weekly-field-input]');
    if (canPaste) editor.addEventListener('paste', event => {
      const files = weeklyClipboardImages(event);
      if (!files.length) return;
      event.preventDefault();
      if (editor.form.querySelector('[type=submit]').disabled) return;
      const error = dialog.querySelector('[data-weekly-paste-error]');
      if (files.some(file => !file.size || !photoTypes.includes(file.type) || file.size > 3 * 1024 * 1024)) {
        error.textContent = 'Collez une image JPG, PNG ou WebP de 3 Mo maximum.';
        error.hidden = false;
        return;
      }
      error.hidden = true;
      staged.push(...files);
      const list = dialog.querySelector('[data-weekly-staged-images]');
      list.hidden = false;
      for (const file of files) {
        const item = document.createElement('li');
        item.textContent = file.name || 'Image collée';
        list.append(item);
      }
    });
    editor.focus();
  }

  function startCellEdit(cell) {
    if (view !== 'reports' || !canEdit() || dialog.open) return;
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
    if (largeMeetingFields.has(key)) {
      openLargeMeetingEditor(key, field[1], problem, () => problemIn(findMeeting(), problemId), meetingId);
      return;
    }

    const text = cell.querySelector('[data-weekly-note-text]');
    text.innerHTML = `<form class="weekly-cell-form">${meetingFieldInput(key, field[1], problem[key])}
      <div class="weekly-actions"><button type="button" class="back-btn">Annuler</button><button type="submit" class="primary-btn">Enregistrer</button></div></form>`;
    const form = text.querySelector('form');
    const input = form.querySelector('[data-weekly-field-input]');
    const finish = () => {
      const currentMeeting = findMeeting();
      text.innerHTML = meetingFieldMarkup(problemIn(currentMeeting, problemId), key, currentMeeting?.date);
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
      if (['problemState', 'issues'].includes(key) && selectedMeetingId === meetingId) {
        refreshMeetingPlanning(findProject(selectedId));
      }
      if (key === 'problemState') refreshOperationFlowStatus(findProject(projectId), findMeeting());
      toast('Enregistrement effectué');
    };
    input.focus();
  }

  function showForm(title, body, commit, {readOnly = false, canSubmit = canEdit, submitLabel = 'Enregistrer', success = 'Enregistrement effectué', afterSave, lockDuringSave = false} = {}) {
    dialog.innerHTML = `<form class="weekly-form"${lockDuringSave ? ' data-weekly-lock-while-saving' : ''}><h2 id="weekly-dialog-title">${title}</h2>${body}
      <p class="weekly-error" role="alert" hidden></p><div class="weekly-actions"><button type="button" class="back-btn" data-weekly-cancel>Annuler</button><button type="submit" class="primary-btn">${submitLabel}</button></div></form>`;
    dialog.querySelector('[data-weekly-cancel]').onclick = () => dialog.close();
    dialog.querySelector('form').onsubmit = async event => {
      event.preventDefault();
      if (!readOnly && !canSubmit()) return;
      const form = event.currentTarget;
      const submit = form.querySelector('[type=submit]');
      if (submit.disabled) return;
      submit.disabled = true;
      const cancel = form.querySelector('[data-weekly-cancel]');
      if (lockDuringSave) cancel.disabled = true;
      try {
        await commit(new FormData(form));
        if (form.isConnected) dialog.close();
        if (!readOnly) render();
        if (success) toast(success);
        afterSave?.();
      } catch (error) {
        const message = form.querySelector('.weekly-error[role="alert"]');
        message.hidden = false;
        message.textContent = error.message;
      } finally {
        submit.disabled = false;
        if (lockDuringSave) cancel.disabled = false;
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

  function planRow(order, index, canDelete = false) {
    return `<div class="weekly-plan-row" data-order-index="${index}">
      <label>Référence<input maxlength="120" name="planRef" value="${escape(order?.reference)}"></label>
      <label>Quantité (pièces)<input type="number" min="1" step="1" name="planQty" value="${escape(order?.quantity)}"></label>
      <label>Délai<input type="date" name="planDate" value="${escape(order?.delivery_date)}"></label>
      ${!order ? '<button type="button" class="link-btn" data-remove-plan>Retirer</button>' :
        canDelete ? `<button type="button" class="link-btn" data-delete-plan aria-label="Supprimer la commande ${escape(order.reference)}">Supprimer</button>` : ''}
      <details><summary>Commentaire</summary><textarea name="planNote" maxlength="2000">${escape(order?.requirements)}</textarea></details>
    </div>`;
  }

  function changedPlanRows(orders) {
    const seen = new Set(), changed = [];
    for (const row of dialog.querySelectorAll('.weekly-plan-row')) {
      const original = orders[row.dataset.orderIndex];
      const reference = row.querySelector('[name=planRef]').value.trim();
      const qty = row.querySelector('[name=planQty]').value;
      const delivery_date = row.querySelector('[name=planDate]').value || null;
      const requirements = row.querySelector('[name=planNote]').value.trim();
      if (!original && !reference && !qty && !delivery_date && !requirements) continue;
      if (!reference || !Number.isSafeInteger(Number(qty)) || Number(qty)<1)
        throw new Error('Indiquez une référence et une quantité entière positive pour chaque ligne.');
      const key = reference.toLowerCase();
      if (seen.has(key)) throw new Error('Référence en double : ' + reference);
      seen.add(key);
      if (original && original.reference===reference && Number(original.quantity)===Number(qty) && original.delivery_date===delivery_date && requirements===(original.requirements || '')) continue;
      if (!delivery_date) throw new Error('Précisez le délai pour ' + reference + '.');
      changed.push({id:original?.id,updated_at:original?.updated_at,reference,quantity:Number(qty),delivery_date,
        requirements});
    }
    return changed;
  }

  function editRequirements(projectId) {
    const project = findProject(projectId);
    if (view !== 'reports' || selectedId !== projectId || !canEditRequirements(project) || dialog.open) return;
    const orders = referenceOrdersByProject.get(projectId)?.rows;
    const cloud = window.MoldCloud;
    const user = cloud?.getUserId?.();
    if (!orders) {
      toast('Références indisponibles. Réessayez après le chargement.');
      void refreshReferenceOrders(projectId);
      return;
    }
    showForm('Modifier les exigences', `
      <div><strong>Objet de production</strong>
        <div data-plan-rows>${orders.length ? orders.map((order,index) => planRow(order,index,canEditRequirements(project,false))).join('') : planRow(null,-1)}</div>
        <button type="button" class="link-btn" data-add-plan>＋ Ajouter une référence</button></div>`, async () => {
      const changedOrders = changedPlanRows(orders);
      if (!changedOrders.length) return;
      if (!user || cloud.getUserId() !== user) throw new Error('Session expirée.');
      let saved;
      try { saved = await cloud.saveProductionPlan(projectId, null, changedOrders); }
      catch (error) {
        if (error.code==='23505') throw new Error('Une référence existe déjà. Aucune modification enregistrée.');
        if (error.code==='P0002') void refreshReferenceOrders(projectId);
        if (error.code==='PGRST202') throw new Error('La mise à jour des commandes par référence est nécessaire.');
        throw error;
      }
      if (cloud.getUserId() !== user) return;
      for (const order of saved) cacheReferenceOrder(projectId,order);
    }, {canSubmit: () => canEditRequirements(findProject(projectId)), lockDuringSave:true});
    const list = dialog.querySelector('[data-plan-rows]');
    dialog.querySelector('[data-add-plan]').onclick = () => {
      list.insertAdjacentHTML('beforeend',planRow(null,-1));
      list.lastElementChild.querySelector('input').focus();
    };
    list.onclick = async event => {
      const row = event.target.closest('.weekly-plan-row');
      if (event.target.closest('[data-remove-plan]')) row.remove();
      const button = event.target.closest('[data-delete-plan]');
      const submit = dialog.querySelector('[type=submit]');
      if (!button || submit.disabled || cloud.getUserId() !== user) return;
      submit.disabled = true;
      try {
        if (await deleteReferenceOrder(project, orders[row.dataset.orderIndex], button)) row.remove();
      } finally { submit.disabled = false; }
    };
    list.querySelector('input').focus();
  }

  async function deleteActualProductionReading(project, readingId, button) {
    if (!canEditActualProduction(project)) return;
    const key = JSON.stringify([project.id, readingId]);
    const reading = actualProductionByProject.get(project.id)?.find(row => row.id != null && String(row.id) === readingId);
    if (!reading || pendingProductionDeletes.has(key) || !confirm(`Supprimer définitivement ce relevé de production (${reading.reference || 'sans référence'}) ?`)) return;
    const cloud = window.MoldCloud;
    const userId = cloud.getUserId();
    pendingProductionDeletes.add(key);
    button.disabled = true;
    try {
      await cloud.deleteWeeklyProductionReading(project.id, reading.id);
      if (cloud.getUserId() !== userId) return;
      const current = actualProductionByProject.get(project.id) || [];
      const readings = current.filter(row => row.id !== reading.id);
      actualProductionByProject.set(project.id, readings);
      updateProductionHistory(project.id, readings);
      toast('Relevé supprimé.');
    } catch (error) {
      if (cloud.getUserId() === userId) toast(['PGRST202', '42883'].includes(error.code)
        ? 'Installez la migration weekly-production-delete.sql dans Supabase.'
        : error.message || 'Impossible de supprimer ce relevé.');
    } finally {
      pendingProductionDeletes.delete(key);
      button.disabled = false;
    }
  }

  function readingReferenceControl(projectId, reading) {
    const orders = referenceOrdersByProject.get(projectId)?.rows;
    if (!orders) {
      toast('Références indisponibles. Réessayez après le chargement.');
      void refreshReferenceOrders(projectId);
      return '';
    }
    const current = reading?.reference || '';
    if (!orders.length) return `<input name="actualReference" maxlength="120" value="${escape(current)}">`;
    const references = orders.map(order => order.reference);
    const selected = reading ? current : references.length === 1 ? references[0] : '';
    const options = references.map(ref =>
      `<option value="${escape(ref)}"${ref === selected ? ' selected' : ''}>${escape(ref)}</option>`);
    // Keep an old reference intact when only the quantity or date is edited.
    if (reading && !references.includes(current)) {
      options.unshift(`<option value="${escape(current)}" selected>${escape(current || 'Non renseignée')} · valeur actuelle</option>`);
    } else if (!selected) {
      options.unshift('<option value="" selected disabled>Choisir une référence</option>');
    }
    return `<select name="actualReference"${reading && !current ? '' : ' required'}>${options.join('')}</select>`;
  }

  function editActualProductionField(card) {
    const project = findProject(selectedId);
    if (!canEditActualProduction(project) || dialog.open || card.querySelector('form')) return;
    const activeEditor = content.querySelector('.weekly-production-inline :is(input,select)');
    if (activeEditor) { activeEditor.focus(); return; }
    const reading = actualProductionByProject.get(project.id)?.find(row => String(row.id) === card.dataset.weeklyReadingId);
    if (!reading || reading.id == null) return;
    const {date, time} = productionDateTime(reading.recordedAt);
    const settings = {
      actualReference: {field: 'reference', type: 'text', value: reading.reference || ''},
      actualQuantity: {field: 'quantity', type: 'number', value: reading.quantity},
      actualRecordedAt: {field: 'recordedAt', type: 'date', value: date},
      actualTime: {field: 'recordedAt', type: 'time', value: time}
    }[card.dataset.weeklyProductionField];
    if (!settings) return;
    const original = card.querySelector('[data-weekly-production-value]');
    const form = document.createElement('form');
    form.className = 'weekly-production-inline';
    const control = settings.field === 'reference' ? readingReferenceControl(project.id, reading)
      : `<input type="${settings.type}" value="${escape(settings.value)}">`;
    if (!control) return;
    form.innerHTML = `${control}
      <div class="weekly-production-inline-actions"><button type="submit" class="secondary">Enregistrer</button><button type="button" class="link-btn">Annuler</button></div>
      <span class="weekly-production-inline-error" role="alert" hidden></span>`;
    const input = form.querySelector('input,select');
    const submit = form.querySelector('[type=submit]');
    const cancel = form.querySelector('[type=button]');
    input.setAttribute('aria-label', card.dataset.weeklyProductionLabel);
    if (settings.type === 'number' || settings.type === 'date') input.required = true;
    if (settings.type === 'number') { input.min = '0'; input.max = String(Number.MAX_SAFE_INTEGER); input.step = '1'; }
    const close = () => { form.remove(); original.hidden = false; card.focus(); };
    cancel.addEventListener('click', close);
    form.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !submit.disabled) { event.stopPropagation(); close(); }
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (submit.disabled || !canEditActualProduction(findProject(project.id))) return;
      const value = input.value.trim();
      if (value === String(settings.value)) { close(); return; }
      submit.disabled = true;
      cancel.disabled = true;
      try {
        const normalized = settings.type === 'date' ? productionTimestamp(value, time)
          : settings.type === 'time' ? productionTimestamp(date, value) : value;
        const updated = await window.MoldCloud.updateWeeklyProductionReading(project.id, reading.id, settings.field, normalized);
        const current = actualProductionByProject.get(project.id) || [];
        const readings = current.map(row => row.id === reading.id ? updated : row)
          .sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt) || b.id - a.id);
        actualProductionByProject.set(project.id, readings);
        updateProducedQuantities(project.id);
        if (card.isConnected) {
          card.closest('.weekly-actual-production').outerHTML = actualProductionMarkup(findProject(project.id) || project);
          [...content.querySelectorAll(`[data-weekly-production-field="${card.dataset.weeklyProductionField}"]`)]
            .find(cell => cell.dataset.weeklyReadingId === card.dataset.weeklyReadingId)?.focus();
        }
        toast('Relevé modifié');
      } catch (error) {
        const message = form.querySelector('[role=alert]');
        message.textContent = ['PGRST202', '42883'].includes(error.code)
          ? 'Installez la migration Supabase pour modifier les relevés.'
          : error.code === '23505' ? 'Un relevé identique existe déjà.' : error.message;
        message.hidden = false;
        submit.disabled = false;
        cancel.disabled = false;
      }
    });
    original.hidden = true;
    card.append(form);
    input.focus();
  }

  function productionReadingForm(projectId, readingId) {
    const project = findProject(projectId);
    if (view !== 'reports' || selectedId !== projectId || !canEditActualProduction(project) || dialog.open) return;
    const activeEditor = content.querySelector('.weekly-production-inline :is(input,select)');
    if (activeEditor) { activeEditor.focus(); return; }
    const cloud = window.MoldCloud;
    const userId = cloud.getUserId();
    const allowed = () => cloud.getUserId() === userId && canEditActualProduction(findProject(projectId));
    const currentReading = () => actualProductionByProject.get(projectId)?.find(row =>
      row.id != null && String(row.id) === readingId);
    let reading = currentReading();
    if (readingId !== undefined && !reading) {
      toast('Ce relevé est introuvable. Actualisez la page.');
      return;
    }
    const initial = reading ? productionDateTime(reading.recordedAt) : {date:productionDateTime(new Date(), false).date, time:''};
    const referenceControl = readingReferenceControl(projectId, reading);
    if (!referenceControl) return;
    showForm(reading ? 'Modifier le relevé de production' : 'Ajouter un relevé de production', `
      <label>Référence${referenceControl}</label>
      <label>Quantité produite (pièces)<input name="actualQuantity" type="number" min="0" max="9007199254740991" step="1" value="${escape(reading?.quantity)}" required></label>
      <label>Date du relevé<input name="actualRecordedAt" type="date" value="${escape(initial.date)}" required></label>
      <label>Heure du relevé (Paris, facultative)<input name="actualTime" type="time" value="${escape(initial.time)}"></label>`, async fields => {
      if (!allowed()) throw new Error('Vous ne pouvez pas modifier la production de ce projet.');
      const quantity = Number(fields.get('actualQuantity'));
      const date = fields.get('actualRecordedAt');
      const time = fields.get('actualTime') || '';
      const reference = String(fields.get('actualReference') || '').trim();
      if (!fields.get('actualQuantity') || !Number.isSafeInteger(quantity) || quantity < 0) throw new Error('Saisissez une quantité entière positive ou nulle.');
      const next = {reference, quantity, recordedAt: reading && date === initial.date && time === initial.time
        ? reading.recordedAt : productionTimestamp(date, time)};
      if (reading) {
        const latest = currentReading();
        if (!latest || Object.keys(next).some(key => latest[key] !== reading[key])) {
          throw new Error('Ce relevé a changé. Fermez puis rouvrez le formulaire.');
        }
        let saved = false;
        try {
          // The existing API updates one field per request. Keep successful changes for retries.
          for (const [field, value] of Object.entries(next)) {
            if (value === reading[field]) continue;
            const updated = await cloud.updateWeeklyProductionReading(projectId, reading.id, field, value);
            if (!allowed()) throw new Error('Votre session a changé.');
            reading = updated;
            saved = true;
            const rows = actualProductionByProject.get(projectId).map(row => row.id === updated.id ? updated : row);
            rows.sort((a,b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt) || b.id - a.id);
            actualProductionByProject.set(projectId, rows);
          }
        } catch (error) {
          const message = error.code === '23505' ? 'Un relevé identique existe déjà.' : error.message;
          if (saved && allowed()) {
            updateProductionHistory(projectId, actualProductionByProject.get(projectId));
            throw new Error('Modification partielle. Vérifiez les champs et réessayez. ' + message);
          }
          throw new Error(message);
        }
        return;
      }
      try { await cloud.addWeeklyProductionReading(projectId, next); }
      catch (error) {
        if (['PGRST202', '42883'].includes(error.code)) throw new Error('Un administrateur doit installer la migration de l’historique de production dans Supabase.');
        throw error;
      }
      const history = actualProductionByProject.get(projectId) || [];
      const duplicate = history.some(reading => (reading.reference || '') === reference &&
        Number(reading.quantity) === quantity && Date.parse(reading.recordedAt) === Date.parse(next.recordedAt));
      if (!duplicate) {
        actualProductionByProject.set(projectId, [next, ...history].sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt)));
      }
      await refreshActualProduction(projectId).catch(() => {});
    }, {canSubmit: allowed, lockDuringSave:true, success:reading ? 'Relevé modifié' : 'Enregistrement effectué'});
    const fields = dialog.querySelector('form').elements;
    fields.namedItem(reading || fields.actualReference.value ? 'actualQuantity' : 'actualReference')?.focus();
  }

  function projectForm(project, returnToList = false, weekDate) {
    const perimeter = project ? project.perimeter : activePerimeter;
    const creationDate = project ? project.createdOn || '' : today();
    showForm(project ? 'Modifier le sujet' : 'Nouveau sujet', `
      <label>Intitulé du sujet<input name="name" required maxlength="180" value="${escape(project?.name)}"></label>
      <label>Type de projet<select name="projectType" required>${[...projectTypes].map(([key, label]) =>
        `<option value="${key}" ${key === projectTypeOf(project) ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      <label>Périmètre<select name="perimeter" required><option value="">Sélectionner un périmètre</option>${[...perimeters].map(([key, label]) =>
        `<option value="${key}" ${key === perimeter ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      <label>Date de création du sujet<input name="createdOn" type="date" value="${escape(creationDate)}"${project ? '' : ' required'}></label>
      <div class="weekly-fields">
        <label>État<select name="subjectState"><option value="">Non renseigné</option>${[...subjectStates].map(([key, label]) =>
          `<option value="${key}" ${key === project?.subjectState ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
        <div data-weekly-blocked-date hidden><label>Date de début du blocage<input name="blockedSince" type="date" value="${escape(project?.blockedSince)}"></label></div>
      </div>
      <div class="weekly-fields">${roles.map(([key, label, defaultWork]) => `<fieldset><legend>${label}</legend><label>Nom<input name="${key}" list="weekly-members" maxlength="120" value="${escape(project?.[key])}"></label><label>Responsabilité<input name="responsibility-${key}" maxlength="240" placeholder="${escape(defaultWork)}" value="${escape(project?.roleResponsibilities?.[key])}"></label></fieldset>`).join('')}</div>
      <datalist id="weekly-members"></datalist><div class="weekly-fields">
      ${checklist('parts', 'Pièces associées', data.parts, project?.parts)}
      ${toolingGroups(project).map(([title, ids, records]) => checklist('moulds', title, records, ids)).join('')}
      ${checklist('machines', 'Machines associées', data.machines, project?.machines)}
      ${checklist('repairs', 'Pannes et réparations associées', data.repairs, project?.repairs, repairLabel)}
      ${checklist('purchases', 'Achats associés', data.purchases, project?.purchases, purchaseLabel)}</div>`, fields => {
      const name = fields.get('name').trim();
      if (!name) throw new Error('Renseignez le nom du projet.');
      const perimeter = fields.get('perimeter');
      const projectType = fields.get('projectType');
      if (!projectTypes.has(projectType)) throw new Error('Sélectionnez un type de projet.');
      if (!perimeters.has(perimeter)) throw new Error('Sélectionnez un périmètre.');
      const state = fields.get('subjectState');
      if (state && !subjectStates.has(state)) throw new Error('Sélectionnez un état valide.');
      const blockedSince = state === 'blocked' ? fields.get('blockedSince') : '';
      if (state === 'blocked' && !blockedSince) throw new Error('Renseignez la date de début du blocage.');
      const current = project ? findProject(project.id) : null;
      if (project && !current) throw new Error('Ce projet est introuvable.');
      const record = current || {id: newId(), meetings: []};
      if (state || subjectStates.has(record.subjectState)) {
        record.subjectState = state;
        record.blockedSince = blockedSince;
      }
      Object.assign(record, {
        name, perimeter, projectType, createdOn: fields.get('createdOn'),
        parts: fields.getAll('parts'), moulds: fields.getAll('moulds'), machines: fields.getAll('machines'),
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
      if (!current && !returnToList && !weekDate) openSubject(record);
      else selectedId = returnToList || weekDate ? null : record.id;
    });
    const state = dialog.querySelector('[name="subjectState"]');
    const blockedSince = dialog.querySelector('[name="blockedSince"]');
    const updateBlockedSince = () => {
      const blocked = state.value === 'blocked';
      blockedSince.closest('[data-weekly-blocked-date]').hidden = !blocked;
      blockedSince.disabled = !blocked;
      blockedSince.required = blocked;
    };
    state.addEventListener('change', updateBlockedSince);
    updateBlockedSince();
    const members = dialog.querySelector('#weekly-members');
    window.MoldCloud?.listActiveMembers?.().then(items => {
      members.innerHTML = items.map(member => `<option value="${escape(member.display_name)}"></option>`).join('');
    }).catch(() => {});
  }

  function editProblemForm(project, meeting, problemId) {
    const problem = problemIn(meeting, problemId);
    if (!problem) return;
    showForm('Modifier le problème', problemEditorFields.map(([key, label]) => key === 'operation'
      ? discussionOperationFields(project, problem)
      : `<label>${label}${meetingFieldInput(key, label, problem[key])}</label>`).join(''), form => {
      const current = findProject(project.id);
      const record = current?.meetings?.find(item => item.id === meeting.id);
      const currentProblem = problemIn(record, problemId);
      if (!currentProblem) throw new Error('Ce problème est introuvable.');
      const operation = readDiscussionOperation(current, form, currentProblem);
      for (const [key] of problemEditorFields) if (key !== 'operation') setMeetingText(currentProblem, key, form.get(key).trim());
      setDiscussionOperation(currentProblem, operation);
      save();
    });
  }

  function meetingForm(project, meeting, weekDate) {
    const initialDate = meeting?.date || weekDate || defaultMeetingDate(project);
    const dateRange = weekDate ? weekBounds(weekDate) : [];
    const dateLimits = dateRange.length ? ` min="${dateRange[0]}" max="${dateRange[1]}"` : '';
    const attendees = meeting?.attendees || [];
    const previousAttendees = meeting ? [] : previousWeeklyMeeting(project, initialDate)?.attendees || [];
    const names = new Set([...attendees, ...previousAttendees, ...roles.map(([key]) => (project[key] || '').trim()).filter(Boolean)]);
    showForm(meeting ? 'Modifier le compte rendu' : 'Nouveau compte rendu', `
      <label>Date de réunion<input type="date" name="date" required value="${escape(initialDate)}"${dateLimits}></label>
      ${meeting ? '' : '<p class="sub" data-weekly-copy-source aria-live="polite"></p>'}
      <div class="weekly-attendees">${checklist('attendees', 'Participants à la réunion', [...names].map(id => ({id})), attendees)}</div>`, form => {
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
          selectMeeting(record);
        }
        return;
      }
      const record = meetings.find(item => item.id === meeting.id);
      if (!record) throw new Error('Ce compte rendu est introuvable.');
      Object.assign(record, {date, attendees: form.getAll('attendees')});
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
    $('#mainAddBtn').textContent = findProject(selectedId) ? '＋ Nouveau compte rendu' : '＋ Ajouter un sujet';
  }

  meta.reports = ['Suivi hebdomadaire des projets', 'Avancement, problèmes et solutions des réunions', ''];
  reports = () => {
    const project = findProject(selectedId);
    const meeting = meetingFor(project);
    if (meeting) return meetingDetail(project, meeting);
    return project ? detail(project) : overview();
  };
  const dashboardMobileAppCard = () => `<section class="card dashboard-mobile-app" aria-labelledby="dashboard-mobile-app-title">
    <div><h3 id="dashboard-mobile-app-title">Application mobile ToolManager</h3>
      <p>Ouvrez le lien sur votre téléphone. Sur Android (Chrome), choisissez « Installer l’application ». Sur iPhone (Safari), choisissez « Partager », puis « Sur l’écran d’accueil ».</p>
    </div>
    <a class="dashboard-mobile-app-link" href="${escape(location.origin)}/" target="_blank" rel="noopener noreferrer">
      <strong>Ouvrir le lien d’installation</strong><small>${escape(location.host)}</small>
    </a>
  </section>`;
  const renderBase = render;
  let renderedActionWeek = '';
  render = () => {
    renderedActionWeek = parisActionWeek();
    hideProblemComment();
    renderBase();
    updateButton();
    if (view === 'dashboard') {
      if (document.querySelector('link[href^="pwa-mobile.css"]')) content.insertAdjacentHTML('afterbegin', mobilePersonalOverview());
      const personalCard = content.querySelector(':scope > .my-related-hero');
      const weeklyCards = dashboardMobileAppCard() + personalWeeklyTopics() + dashboardActionTimeline() + dashboardGlobalPlanning() + dashboardTeamRoles();
      if (personalCard) personalCard.insertAdjacentHTML('afterend', weeklyCards);
      else content.insertAdjacentHTML('beforeend', weeklyCards);
    }
    if (view === 'mine') content.insertAdjacentHTML('beforeend', personalWeeklyTopics());
    if (view === 'reports' && selectedId) loadWeeklyAttachments();
    const projectId = view === 'reports' ? selectedId : null;
    if (requirementsProjectId !== projectId) {
      requirementsProjectId = projectId;
      refreshActualProduction(projectId).catch(() => {});
      void refreshReferenceOrders(projectId);
      void refreshJournal(projectId);
    }
  };
  window.addEventListener('toolmanager-role-ready', () => {
    requirementsProjectId = null;
    if (['reports', 'dashboard', 'mine'].includes(view)) render();
  });
  window.addEventListener('toolmanager-logged-out', () => {
    hideProblemComment();
    referenceOrdersByProject.clear();
    journals.clear();
    actualProductionByProject.clear();
    expandedWeeklySections.clear();
    dashboardActor = null;
    dashboardPlanningFilters = {};
    planningWeekOverrides.clear();
    expandedDashboardWeeks.clear();
    personalTopicsCollapsed = false;
    requirementsProjectId = null;
    if (dialog.open) dialog.close();
    if (view === 'reports') render();
  });
  window.addEventListener('focus', () => {
    if (['reports', 'dashboard', 'mine'].includes(view) && !dialog.open && !content.querySelector('.weekly-cell-form') &&
        renderedActionWeek !== parisActionWeek()) render();
    if (view === 'reports' && !dialog.open) {
      refreshActualProduction(selectedId).catch(() => {});
      void refreshReferenceOrders(selectedId);
      void refreshJournal(selectedId);
    }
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
    else projectForm(null);
  }, true);
  content.addEventListener('click', event => {
    const weekSummary = event.target.closest('.weekly-dashboard-action-group > details > summary');
    if (weekSummary) {
      event.preventDefault();
      const details = weekSummary.parentElement;
      const week = details.parentElement.dataset.week;
      details.open = !details.open;
      if (details.open) expandedDashboardWeeks.add(week);
      else expandedDashboardWeeks.delete(week);
      return;
    }

    const topicsToggle = event.target.closest('[data-weekly-toggle-personal]');
    if (topicsToggle) {
      personalTopicsCollapsed = !personalTopicsCollapsed;
      topicsToggle.setAttribute('aria-expanded', String(!personalTopicsCollapsed));
      topicsToggle.closest('.weekly-personal').querySelector('[data-weekly-personal-body]').hidden = personalTopicsCollapsed;
      return;
    }
    if (view === 'dashboard' && event.target.closest('[data-export-planning]')) {
      exportPlanning();
      return;
    }
    const toggleWeek = event.target.closest('[data-plan-week]');
    if (view === 'dashboard' && toggleWeek) {
      const open = toggleWeek.getAttribute('aria-expanded') !== 'true';
      planningWeekOverrides.set(toggleWeek.dataset.planWeek, open);
      toggleWeek.setAttribute('aria-expanded', String(open));
      const body = document.getElementById(toggleWeek.getAttribute('aria-controls'));
      body.hidden = !open;
      body.previousElementSibling.hidden = open;
      return;
    }
    const planningWeek = event.target.closest('[data-weekly-global-expand]');
    if (view === 'dashboard' && planningWeek) {
      showGlobalPlanningWeek(planningWeek.dataset.weeklyGlobalExpand);
      return;
    }
    if (openDashboardWeeklyItem(event.target.closest('[data-weekly-from-dashboard]'))) return;
    if (view !== 'reports') return;
    const weeklyPhoto = event.target.closest('[data-weekly-photo][href]');
    if (weeklyPhoto && window.ToolDocumentViewer && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      const name = weeklyPhoto.querySelector('img')?.alt || weeklyPhoto.textContent;
      window.ToolDocumentViewer.open(weeklyPhoto.href, {name, type:'image/jpeg'}).catch(error => toast(error.message));
      return;
    }
    if (event.target.closest('[data-weekly-email]')) { showWeeklyMail(); return; }
    if (event.target.closest('[data-weekly-export]')) { showWeeklyExport(); return; }
    const toggleMeetingSection = event.target.closest('[data-weekly-toggle-meeting-section]');
    if (toggleMeetingSection) {
      const section = toggleMeetingSection.closest('[data-weekly-meeting-section]');
      const body = section.querySelector('.weekly-meeting-section-body');
      const editing = body.querySelector('.weekly-cell-form [data-weekly-field-input], .weekly-production-inline :is(input,select)');
      if (!body.hidden && editing) { editing.focus(); return; }
      body.hidden = !body.hidden;
      if (!body.hidden && toggleMeetingSection.dataset.weeklyToggleMeetingSection === 'actions') {
        meetingActionFilters = {week:parisActionWeek(), status:''};
        const week = body.querySelector('[data-weekly-action-filter="week"]');
        if (week) {
          if (![...week.options].some(option => option.value === meetingActionFilters.week)) {
            week.add(new Option(meetingActionFilters.week, meetingActionFilters.week));
          }
          for (const option of week.options) {
            if (option.value && option.value !== 'unscheduled') {
              option.text = option.value + (option.value === meetingActionFilters.week ? ' · Cette semaine' : '');
            }
          }
          week.value = meetingActionFilters.week;
          body.querySelector('[data-weekly-action-filter="status"]').value = '';
          week.dispatchEvent(new Event('change', {bubbles:true}));
        }
      }
      const stateKey = weeklySectionKey(section.dataset.weeklyMeetingSection, toggleMeetingSection.dataset.weeklyToggleMeetingSection);
      if (body.hidden) expandedWeeklySections.delete(stateKey);
      else expandedWeeklySections.add(stateKey);
      const headerAction = section.querySelector('[data-weekly-expanded-only]');
      if (headerAction) headerAction.hidden = body.hidden;
      toggleMeetingSection.setAttribute('aria-expanded', String(!body.hidden));
      toggleMeetingSection.textContent = meetingSectionToggleLabel(body.hidden);
      return;
    }
    const jumpProblem = event.target.closest('[data-weekly-jump-problem]');
    if (jumpProblem && selectedMeetingId) {
      const body = content.querySelector('#weekly-meeting-problems-body');
      const row = body?.querySelectorAll('tr[data-weekly-problem]')[Number(jumpProblem.dataset.weeklyJumpProblem)];
      if (!row) return;
      if (body.hidden) content.querySelector('[data-weekly-toggle-meeting-section="problems"]')?.click();
      const toggle = row.querySelector('[data-weekly-toggle-problem]');
      if (row.hasAttribute('data-collapsed')) toggle?.click();
      toggle?.focus({preventScroll:true});
      row.cells[0]?.scrollIntoView({block:'start', inline:'nearest'});
      return;
    }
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
      toggleProblem.textContent = problemToggleLabel(collapsed);
      row.toggleAttribute('data-collapsed', collapsed);
      row.cells[0].colSpan = collapsed ? row.cells.length : 1;
      row.querySelectorAll('[data-weekly-problem-detail]').forEach(cell => cell.toggleAttribute('inert', collapsed));
      return;
    }
    const weekEdit = event.target.closest('[data-weekly-edit-week]');
    if (weekEdit) { if (canEdit()) editWeek(weekEdit.dataset.weeklyEditWeek); return; }
    const removePhoto = event.target.closest('[data-weekly-remove-photo]');
    if (removePhoto) {
      const row = removePhoto.closest('[data-weekly-problem]');
      const editor = content.querySelector('.weekly-cell-form [data-weekly-field-input]');
      if (editor) { editor.focus(); return; }
      if (row) removeMeetingPhoto(removePhoto.dataset.weeklyPhotoField, removePhoto.dataset.weeklyRemovePhoto, row.dataset.weeklyProblem);
      return;
    }
    const project = findProject(selectedId);
    if (event.target.closest('[data-weekly-edit-conclusion]')) {
      if (project) editProjectConclusion(project);
      return;
    }
    const reportAgain = event.target.closest('[data-report-again]');
    if (reportAgain && project && !dialog.open) {
      const editor = content.querySelector('.weekly-cell-form [data-weekly-field-input]');
      if (editor) { editor.focus(); return; }
      const meeting = meetingFor(project);
      const index = Number(reportAgain.dataset.reportAgain);
      if (!meeting || pendingPhotoUploads.has(meeting.id)) return;
      if (canEdit()) editMeetingAction(project, meeting, index);
      else memberProgress(project, index);
      dialog.querySelector('[name=actionPostponement], [name=reportWeek]')?.focus();
      return;
    }
    const progressButton = event.target.closest('[data-weekly-progress]');
    if (progressButton && project) {
      memberProgress(project, Number(progressButton.dataset.weeklyProgress));
      return;
    }
    const journalButton = event.target.closest('[data-weekly-add-journal], [data-weekly-edit-journal]');
    if (journalButton) {
      if (project) editJournalEntry(project, journalButton.dataset.weeklyEditJournal);
      return;
    }
    const productionField = event.target.closest('[data-weekly-production-field]');
    const editReading = event.target.closest('[data-weekly-edit-reading]');
    if (editReading) {
      if (project) productionReadingForm(project.id, editReading.dataset.weeklyEditReading);
      return;
    }
    const deleteProduction = event.target.closest('[data-weekly-delete-production]');
    if (deleteProduction) {
      const editor = content.querySelector('.weekly-production-inline :is(input,select)');
      if (editor) editor.focus();
      else if (project) void deleteActualProductionReading(project, deleteProduction.dataset.weeklyDeleteProduction, deleteProduction);
      return;
    }
    if (productionField && !event.target.closest('.weekly-production-inline')) {
      editActualProductionField(productionField);
      return;
    }
    if (event.target.closest('[data-weekly-edit-production]')) {
      if (project) productionReadingForm(project.id);
      return;
    }
    if (event.target.closest('[data-weekly-edit-requirements]')) {
      if (project) void editRequirements(project.id);
      return;
    }
    const previewReport = event.target.closest('[data-weekly-preview-report]');
    const deleteReport = event.target.closest('[data-weekly-delete-report]');
    if (deleteReport) {
      if (project) void deleteProjectReport(project.id, deleteReport.dataset.weeklyDeleteReport, deleteReport);
      return;
    }
    if (previewReport) {
      const file = project?.reportDocuments?.find(item => item.path === previewReport.dataset.weeklyPreviewReport);
      if (!file) return;
      previewReport.disabled = true;
      (async () => {
        try {
          const url = await window.MoldCloud?.achatAttachmentUrl(file.path);
          if (!previewReport.isConnected) return;
          if (!url) throw new Error('Document introuvable.');
          await window.ToolDocumentViewer.open(url, file);
        } catch (error) {
          if (previewReport.isConnected) toast(error.message || 'Impossible d’ouvrir le document.');
        } finally {
          previewReport.disabled = false;
        }
      })();
      return;
    }
    if (event.target.closest('[data-weekly-add-project-report]')) { if (project) addProjectReports(project.id); return; }
    const openMeeting = event.target.closest('[data-weekly-open-meeting]');
    const meetingToOpen = openMeeting && project?.meetings?.find(meeting => meeting.id === openMeeting.dataset.weeklyOpenMeeting);
    if (meetingToOpen) {
      selectMeeting(meetingToOpen);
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
      const subject = listedSubjects().find(({project}) => project.id === editDate.dataset.weeklyEditDate);
      if (subject?.meeting && canEdit()) editSubjectMeetingDate(subject.project, subject.meeting, selectedWeek);
      return;
    }
    const editRow = event.target.closest('[data-weekly-edit-row]');
    if (editRow) {
      const record = findProject(editRow.dataset.weeklyEditRow);
      if (record && canEdit()) projectForm(record, true);
      return;
    }
    if (open) {
      const subject = listedSubjects().find(({project}) => project.id === open.dataset.weeklyOpen);
      if (subject) { openSubject(subject.project, subject.meeting); render(); }
    }
    else if (event.target.closest('[data-weekly-back]')) { selectedId = null; render(); }
    else if (project && canEdit()) {
      const deleteExpense = event.target.closest('[data-weekly-remove-expense]');
      if (deleteExpense) {
        const editor = content.querySelector('.weekly-cell-form [data-weekly-field-input]');
        if (editor) { editor.focus(); return; }
        removeExpense(project, deleteExpense.dataset.weeklyRemoveExpense);
        return;
      }
      const expense = event.target.closest('[data-weekly-expense]');
      if (expense) {
        const editor = content.querySelector('.weekly-cell-form [data-weekly-field-input]');
        if (editor) { editor.focus(); return; }
        expenseForm(project, expense.dataset.weeklyExpense);
        return;
      }
      const actionComment = event.target.closest('[data-weekly-action-comment]');
      if (actionComment) {
        const editor = content.querySelector('.weekly-cell-form [data-weekly-field-input]');
        if (editor) { editor.focus(); return; }
        const meeting = project.meetings?.find(item => item.id === selectedMeetingId);
        if (meeting && !pendingPhotoUploads.has(meeting.id)) editActionComment(project, meeting, Number(actionComment.dataset.weeklyActionComment), actionComment.closest('.weekly-action-comment'));
        return;
      }
      const actionButton = event.target.closest('[data-weekly-add-individual-action], [data-weekly-edit-action], [data-weekly-delete-action]');
      if (actionButton) {
        const editor = content.querySelector('.weekly-cell-form [data-weekly-field-input]');
        if (editor) { editor.focus(); return; }
        const meeting = meetingFor(project);
        if (!meeting || pendingPhotoUploads.has(meeting.id)) return;
        if (actionButton.hasAttribute('data-weekly-delete-action')) removeMeetingAction(meeting, Number(actionButton.dataset.weeklyDeleteAction));
        else editMeetingAction(project, meeting, actionButton.hasAttribute('data-weekly-edit-action') ? Number(actionButton.dataset.weeklyEditAction) : undefined);
        return;
      }
      const remove = event.target.closest('[data-weekly-remove-problem]');
      if (remove) {
        const row = remove.closest('[data-weekly-problem]');
        if (row) removeProblem(project, selectedMeetingId, row.dataset.weeklyProblem);
        return;
      }
      const editOperation = event.target.closest('[data-weekly-edit-operation-flow]');
      if (editOperation) {
        const editor = content.querySelector('.weekly-cell-form [data-weekly-field-input]');
        if (editor) { editor.focus(); return; }
        editOperationFlow(project, editOperation.dataset.weeklyEditOperationFlow);
        return;
      }
      if (event.target.closest('[data-weekly-add-problem]')) {
        const editor = content.querySelector('.weekly-cell-form [data-weekly-field-input]');
        if (editor) { editor.focus(); return; }
        const meeting = meetingFor(project);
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
      if (meeting && !dialog.open) {
        const editor = content.querySelector('.weekly-cell-form [data-weekly-field-input]');
        if (editor) { editor.focus(); return; }
        const row = button.closest('[data-weekly-problem]');
        if (row) editProblemForm(project, meeting, row.dataset.weeklyProblem);
        else meetingForm(project, meeting);
        if (button.hasAttribute('data-weekly-focus-operation')) dialog.querySelector('[name="operation"]')?.focus();
      }
    }
  });
  $('#globalSearch').addEventListener('input', () => {
    if (view === 'reports' && !findProject(selectedId)) render();
  });
  for (const surface of [content, dialog]) {
    surface.addEventListener('pointerover', event => {
      const card = event.target.closest('[data-weekly-problem-comment]');
      if (event.pointerType === 'mouse' && card && !card.contains(event.relatedTarget)) showProblemComment(card);
    });
    surface.addEventListener('pointerout', event => {
      if (event.pointerType === 'mouse' && problemCommentCard?.contains(event.target) && !problemCommentCard.contains(event.relatedTarget)) hideProblemComment();
    });
    surface.addEventListener('focusin', event => showProblemComment(event.target.closest('[data-weekly-problem-comment]:focus-visible')));
    surface.addEventListener('focusout', event => {
      if (event.target === problemCommentCard) hideProblemComment();
    });
  }
  window.addEventListener('scroll', hideProblemComment, {capture: true, passive: true});
  window.addEventListener('resize', hideProblemComment);
  content.addEventListener('dblclick', event => {
    const cell = event.target.closest('[data-weekly-note]');
    if (cell && !event.target.closest('.weekly-cell-form, .weekly-photos, [data-weekly-toggle-problem]')) startCellEdit(cell);
  });
  content.addEventListener('click', event => {
    const cell = event.target.closest('[data-weekly-note]');
    if (!cell?.closest('.weekly-meeting-table') || !largeMeetingFields.has(cell.dataset.weeklyNote) || cell.closest('[inert]') ||
      event.target.closest('.weekly-photos, button, a')) return;
    startCellEdit(cell);
  });
  content.addEventListener('change', event => {
    if (view === 'reports' && event.target.matches('[data-weekly-action-filter]')) {
      const field = event.target.dataset.weeklyActionFilter;
      const section = event.target.closest('.weekly-meeting-section-body');
      const editing = section.querySelector('.weekly-cell-form [data-weekly-field-input]');
      if (editing) {
        event.target.value = meetingActionFilters[field];
        editing.focus();
        toast('Enregistrez ou annulez le commentaire avant de filtrer.');
        return;
      }
      meetingActionFilters[field] = event.target.value;
      if (field === 'week') event.target.toggleAttribute('data-weekly-current-selection', event.target.value === parisActionWeek());
      const list = section.querySelector('.weekly-action-list');
      let visible = 0;
      for (const row of list.children) {
        row.hidden = !matchesActionFilters(row.dataset.weeklyActionWeeks.split(' '), row.dataset.weeklyActionStatus);
        row.toggleAttribute('data-weekly-moved-out', isTransferWeek(meetingActionFilters.week,
          row.dataset.weeklyReportFrom, row.dataset.weeklyActionWeek));
        row.toggleAttribute('data-weekly-moved-in', isTransferDestination(meetingActionFilters.week,
          row.dataset.weeklyReportFrom, row.dataset.weeklyActionWeek));
        if (!row.hidden) visible++;
      }
      list.hidden = !visible;
      section.querySelector('[data-weekly-action-filter-result]').textContent = actionFilterResult(visible, list.children.length);
      return;
    }
    if (view === 'dashboard' && event.target.matches('[data-weekly-global-filter]')) {
      hideProblemComment();
      const {weeklyGlobalFilter: field} = event.target.dataset;
      const planning = event.target.closest('.weekly-global-planning');
      const openMonths = ['actor', 'perimeter'].includes(field)
        ? new Set(Array.from(planning.querySelectorAll('.weekly-global-month[open]'), month => month.dataset.month))
        : undefined;
      if (field === 'month' && event.target.value === 'nearby') {
        delete dashboardPlanningFilters.year;
        delete dashboardPlanningFilters.month;
      } else {
        dashboardPlanningFilters[field] = event.target.value;
      }
      planning.outerHTML = dashboardGlobalPlanning(openMonths);
      const control = event.target.type === 'radio' ? `input[data-weekly-global-filter="${field}"]:checked` : `select[data-weekly-global-filter="${field}"]`;
      content.querySelector(control)?.focus();
      return;
    }
    if (view === 'dashboard' && event.target.matches('[data-weekly-dashboard-actor]')) {
      dashboardActor = event.target.value;
      event.target.closest('.weekly-dashboard-planning').outerHTML = dashboardActionTimeline();
      content.querySelector('[data-weekly-dashboard-actor]')?.focus();
      return;
    }
    if (view === 'reports' && event.target.matches('[data-weekly-filter-week]')) {
      selectedWeek = event.target.value;
      render();
      content.querySelector('[data-weekly-filter-week]')?.focus();
      return;
    }
  });
  content.addEventListener('keydown', event => {
    if (event.key === 'Escape' && problemCommentCard) hideProblemComment();
    if (event.key !== 'Enter') return;
    if (event.target.matches('[data-weekly-production-field]') && selectedId) {
      event.preventDefault();
      editActualProductionField(event.target);
      return;
    }
    if (!event.target.matches('[data-weekly-note]')) return;
    event.preventDefault();
    startCellEdit(event.target);
  });
  dialog.addEventListener('click', event => {
    if (event.target.closest('[data-weekly-close-planning]')) dialog.close();
    else openDashboardWeeklyItem(event.target.closest('[data-weekly-from-dashboard]'));
  });
  dialog.addEventListener('close', () => {
    hideProblemComment();
    if (!dialog.open && dialog.querySelector('.weekly-large-editor')) dialog.replaceChildren();
  });
  dialog.addEventListener('cancel', event => {
    if (dialog.querySelector('[data-weekly-lock-while-saving] [type=submit]:disabled')) event.preventDefault();
  });
  dialog.addEventListener('input', event => {
    if (!event.target.matches('[data-weekly-filter]')) return;
    const term = searchText(event.target.value.trim());
    event.target.parentElement.querySelectorAll('.weekly-options label').forEach(label => {
      label.hidden = !searchText(label.textContent).includes(term);
    });
  });
})();
