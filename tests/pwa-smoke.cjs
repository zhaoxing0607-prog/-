// Isolated browser checks: serve the real frontend with a fake Supabase endpoint.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const {chromium, devices} = require('playwright');

const root = path.resolve(__dirname, '..');
const revision = '2026-12-04T10:00:00.000Z';
const installedVersion = require('../pwa-version.json').version;
const candidateVersion = '2026.12.05.999';
let advertisedVersion = installedVersion, htmlVersion = installedVersion;
const fixture = {
  projects: [{id:'P-TEST',name:'Projet de recette',owner:'Test Mobile',status:'Amont'}],
  moulds: [{id:'MJ-TEST',name:'Moule de recette',project:'P-TEST'},
    {id:'JP-TEST',name:'Jeu de pose de recette',mouldCategory:'Sertissage'}],
  repairs: [{id:'WX-TEST',mould:'MJ-TEST',issue:'Panne de recette',owner:'Test Mobile',status:'À traiter'}],
  purchases: [{id:'CG-TEST',part:'Achat de recette',status:'Consultation'}],
  weeklyTrackingProjects: [{id:'SUJET-TEST',name:'Sujet de recette',perimeter:'creil',pilot:'Test Mobile',productionTargets:{deadline:'2027-01-27'},meetings:[
    {id:'CR-TEST',date:'2026-12-04',attendees:['Participant historique'],issues:'Problème de recette',problemState:'Test',operation:'OP20 · Contrôle intermédiaire',
      priority:'Élevée',resolutionDueDate:'2026-12-28',
      photos:[{path:'recette/document.pdf',name:'document.pdf',bucket:'achat-attachments'}],
      actions:[
        {text:'Vérifier le montage',actor:'Test Mobile',targetWeek:'2026-W49'},
        {text:'Essai terminé',actor:'Test Mobile',targetWeek:'2026-W49',completed:true},
        {text:'Rattraper le contrôle',actor:'Test Mobile',targetWeek:'2026-W48'},
        {text:'Ancienne action terminée',actor:'Test Mobile',targetWeek:'2026-W48',completed:true},
        {text:'Préparer les pièces',actor:'Test Mobile',targetWeek:'2026-W50'},
        {text:'Tâche du collègue',actor:'Autre personne',targetWeek:'2026-W48'},
        {text:'Terminée le lundi à Paris',actor:'Test Mobile',targetWeek:'2026-W48',completed:true,completedAt:'2026-11-29T23:10:00Z'},
        {text:'Terminée avant l’échéance',actor:'Test Mobile',targetWeek:'2026-W51',completed:true,completedAt:'2026-12-03T08:30:00Z'},
        {text:'Déjà terminée la semaine dernière',actor:'Test Mobile',targetWeek:'2026-W49',completed:true,completedAt:'2026-11-27T14:00:00Z'}
      ]}
  ]}],
  machines: [
    {id:'MAC-101',name:'Presse de recette',linkedPartIds:['PC-009']},
    {id:'MAC-102',name:'Machine de frappe de recette',linkedPartIds:[]}
  ],
  parts: [{id:'PC-009',name:'Pièce déjà associée',material:'Acier'},{id:'PC-008',name:'Pièce sans machine',material:'Acier'}], notes: [], materialCalculations: []
};
const types = {'.html':'text/html', '.css':'text/css', '.js':'text/javascript', '.json':'application/json', '.webmanifest':'application/manifest+json', '.png':'image/png'};
const reportFixture = {...fixture, weeklyTrackingProjects:[
  {id:'PDF-CREIL',name:'ST24 - Ligne de découpe',perimeter:'creil',subjectState:'development',projectLead:'Luc Test',operator:'Sans adresse',
    operationFlow:['Découpe du tissu','Insertion','Aménage NR','Sertissage','Éjection','Contrôle final','Conditionnement'].map((name,index)=>({id:'step-'+index,name})),
    meetings:[
      {id:'pdf-old',date:'2026-12-01',issues:'Ancienne réunion',comment:'Conclusion obsolète'},
      {id:'pdf-latest',date:'2026-12-11',issues:'Réglage de la découpe',operationId:'step-0',problemState:'Terminé',
        comment:'Après les essais sur la ligne, le support est validé. Le suivi reprendra lundi.\nVérifier la stabilité durant la production.',
        actions:[{text:'Contrôler la stabilité du support après redémarrage',actor:'Élodie Martin',targetWeek:'2026-W50',postponedToWeek:'2026-W51',delayReason:'Pièce en attente',comment:'Essai à reprendre lundi.'},
          {text:'Action abandonnée hors planning actif',actor:'Élodie Martin',targetWeek:'2026-W51',notCompleted:true},
          {text:'Action terminée à exclure',actor:'Élodie Martin',targetWeek:'2026-W51',completed:true},
          {text:'Action reportée terminée cette semaine',actor:'Élodie Martin',targetWeek:'2026-W49',completed:true,completedAt:'2026-12-09T12:00:00Z'},
          {text:'Action terminée sans horodatage',actor:'Élodie Martin',targetWeek:'2026-W50',completed:true},
          {text:'Action terminée la semaine précédente',actor:'Élodie Martin',targetWeek:'2026-W50',completed:true,completedAt:'2026-12-06T12:00:00Z'},
          {text:'Action terminée lundi à Paris',actor:'Élodie Martin',targetWeek:'2026-W50',completed:true,completedAt:'2026-12-13T23:15:00Z'},
          {text:'Valider les réglages de la semaine',actor:'Élodie Martin',targetWeek:'2026-W50'},
          {text:'Essais sur plusieurs semaines',actor:'Luc Test',startWeek:'2026-W49',targetWeek:'2026-W52',comment:'Contrôle en cours.'},
          {text:'Revoir le plan de montage',actor:'Luc Test',targetWeek:'2026-W49',postponedToWeek:'2026-W52'},
          {text:'Essai replanifié',actor:'Luc Test',targetWeek:'2026-W49',postponedToWeek:'2026-W50'},
          {text:'Inspection des pièces',actor:'Élodie Martin',targetWeek:'2026-W50',notCompleted:true,comment:'Échantillons non reçus.'},
          {text:'Reprendre les mesures en retard',actor:'Élodie Martin',targetWeek:'2026-W49'},
          {text:'Contrôle hors de la période du rapport',actor:'Élodie Martin',targetWeek:'2028-W51'},
          {text:'Planifier le contrôle de l’outil',actor:'Élodie Martin'}],
        additionalProblems:[{id:'pdf-empty',issues:'Titre sans conclusion',operationId:'step-1',comment:'   '}]}
    ]},
  {id:'PDF-EMPTY',name:'Presse sans relevé',perimeter:'creil',subjectState:'blocked',projectLead:'Luc Test',pilot:'Sophie Test',meetings:[
    {id:'pdf-empty-meeting',date:'2026-12-10',issues:'Vérification de la stabilité de la presse après le redémarrage de la ligne de production',problemState:'Bloqué',comment:'Consigne confirmée.'}
  ]},
  {id:'PDF-NEW',name:'Nouveau sujet sans compte rendu',perimeter:'creil',meetings:[]},
  ...['OB 10','OB 2'].map(name => ({
    id:name.replace(' ','-'),name,perimeter:'viry',projectType:'other',
    meetings:[{id:'plan-'+name,date:'2026-12-10',issues:'Essai',actions:[
      {text:'Réglage',actor:'Zoé',targetWeek:'2026-W51'},
      {text:'Contrôle',actor:'Alain',targetWeek:'2026-W51'}
    ]}]
  })),
  {id:'PDF-VIRY',name:'Ligne Viry confidentielle',perimeter:'viry',projectType:'mould',meetings:[
    {id:'pdf-viry-meeting',date:'2026-12-11',issues:'Sujet Viry',comment:'Conclusion Viry',
      actions:[{text:'Tâche Viry',actor:'Autre personne',targetWeek:'2026-W51'}]}
  ]}
]};
const mailDirectory = [
  {user_id:'00000000-0000-0000-0000-000000000001',display_name:'Élodie Martin',email:'elodie@example.test'},
  {user_id:'00000000-0000-0000-0000-000000000002',display_name:'Luc Test',email:'luc@example.test'},
  {user_id:'00000000-0000-0000-0000-000000000003',display_name:'Sans adresse',email:null},
  {user_id:'00000000-0000-0000-0000-000000000004',display_name:'Autre personne',email:'viry@example.test'},
  {user_id:'00000000-0000-0000-0000-000000000005',display_name:'Sophie Test',email:'sophie@example.test'},
];
let requestedMailIds = [];
let reads = [], writes = [], failRead = false, failWrite = false;
let journalUploads = [];
const journalRows = [];
const commentUploads = [];
const chatSender = 'aaaa0000-0000-0000-0000-000000000001';
const chatPeer = 'bbbb0000-0000-0000-0000-000000000002';
const chatFiles = new Map(), chatMessages = [];
let failChatSend = false;
let failCommentPhoto = false;
let referenceOrders = [], orderRevision = 0;
let productionReadings = [{id:3,reference:'PROD-TEST',quantity:450,recorded_at:'2026-12-11T16:31:00Z'}];
const goalWrites = [];
let origin;
const server = http.createServer(async (req, res) => {
  const uri = new URL(req.url, origin);
  if (uri.pathname === '/pwa-version.json') {
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify({version:advertisedVersion}));
    return;
  }
  if (uri.pathname.startsWith('/mock/')) {
    let response = [];
    const chatObject = '/mock/storage/v1/object/toolmanager-chat-files/';
    if (uri.pathname.startsWith(chatObject) && req.method === 'POST') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      chatFiles.set(uri.pathname.slice(chatObject.length), {bytes:Buffer.concat(chunks), type:req.headers['content-type']});
    }
    if (uri.pathname.startsWith('/mock/storage/v1/object/sign/toolmanager-chat-files/')) {
      response = {signedURL:'/download/' + uri.pathname.split('/toolmanager-chat-files/')[1]};
    }
    if (uri.pathname.startsWith('/mock/storage/v1/download/')) {
      res.setHeader('content-type','application/octet-stream');
      res.end(chatFiles.get(uri.pathname.split('/download/')[1]).bytes);
      return;
    }
    if (uri.pathname.endsWith('/toolmanager_messages') && req.method === 'POST') {
      let payload = '';
      for await (const chunk of req) payload += chunk;
      if (failChatSend) {
        res.writeHead(503, {'content-type':'application/json'});
        res.end(JSON.stringify({message:'Envoi refusé'}));
        return;
      }
      const row = {...JSON.parse(payload), id:chatMessages.length+1, created_at:revision};
      chatMessages.push(row);
      response = [row];
    }
    if (uri.pathname.endsWith('/toolmanager_messages') && req.method === 'GET' && uri.searchParams.has('or')) {
      response = chatMessages.filter(row => uri.searchParams.get('or').includes(row.sender_id));
    }
    if (uri.pathname === '/mock/storage/v1/journal-image.png') {
      res.setHeader('content-type','image/png');
      res.end(await fs.readFile(path.join(root,'pwa-icons','icon-192.png')));
      return;
    }
    if (uri.pathname.startsWith('/mock/storage/v1/object/panne-photos/journal-') && req.method === 'POST') {
      for await (const _chunk of req) { /* Read the upload before responding. */ }
      journalUploads.push(uri.pathname);
    }
    if (uri.pathname.startsWith('/mock/storage/v1/object/panne-photos/action-') && req.method === 'POST') {
      for await (const _chunk of req) { /* Read the upload before responding. */ }
      if (failCommentPhoto) {
        res.writeHead(400, {'content-type':'application/json'});
        res.end(JSON.stringify({message:'Photo refusée'}));
        return;
      }
      commentUploads.push(uri.pathname);
    }
    if (/^\/mock\/storage\/v1\/object\/sign\/panne-photos\/(journal|action)-/.test(uri.pathname)) {
      response = {signedURL:'/journal-image.png'};
    }
    if (uri.pathname.endsWith('toolmanager_members')) {
      response = uri.searchParams.has('user_id')
        ? [{role:req.headers.authorization === 'Bearer viewer' ? 'viewer' : 'admin',display_name:'Test Mobile',active:true}]
        : [{user_id:'colleague-fixture',display_name:'Collègue de recette'}];
      if (!uri.searchParams.has('user_id') && ['Bearer '+chatSender,'Bearer '+chatPeer].includes(req.headers.authorization)) {
        response = [{user_id:req.headers.authorization === 'Bearer '+chatSender ? chatPeer : chatSender,display_name:'Test chat'}];
        response.push({user_id:'cccc0000-0000-0000-0000-000000000003',display_name:'Autre contact'});
      }
      if (req.headers.authorization === 'Bearer report') {
        const filter = uri.searchParams.get('user_id') || '';
        if (filter.startsWith('in.(')) {
          requestedMailIds = filter.slice(4,-1).split(',');
          response = mailDirectory.filter(item => requestedMailIds.includes(item.user_id)).map(({user_id,email})=>({user_id,email}));
        } else if (filter.startsWith('eq.')) {
          response = [{role:'admin',display_name:'Test Mobile',email:'be@pageot.eu',active:true}];
        } else {
          response = mailDirectory.map(({user_id,display_name})=>({user_id,display_name}));
        }
      }
    }
    if (uri.pathname.endsWith('toolmanager_state')) {
      if (req.method === 'PATCH') {
        let body = '';
        for await (const chunk of req) body += chunk;
        const draft = JSON.parse(body);
        writes.push(draft);
        if (failWrite) { res.writeHead(503, {'content-type':'application/json'}); res.end('{}'); return; }
        response = [{updated_at:draft.updated_at}];
      } else {
        reads.push(req.headers['cache-control']);
        if (failRead) { res.writeHead(503, {'content-type':'application/json'}); res.end('{}'); return; }
        response = [{data:req.headers.authorization === 'Bearer report' ? reportFixture : fixture,updated_at:revision}];
      }
    }
    if (uri.pathname.endsWith('toolmanager_weekly_reference_orders') && uri.searchParams.get('project_id') === 'eq.PDF-CREIL') {
      response = [{reference:'ST24-A',quantity:2000,delivery_date:'2027-01-01'},
        {reference:'ST24-B',quantity:5000,delivery_date:'2027-01-27'}];
    }
    if (uri.pathname.endsWith('toolmanager_weekly_production_readings') && uri.searchParams.get('project_id') === 'eq.PDF-CREIL') {
      response = [{id:1,reference:'ST24-A',quantity:0,recorded_at:'2026-12-11T09:30:00Z'},
        {id:2,reference:'st 24-B',quantity:2450,recorded_at:'2026-12-10'},
        {id:3,reference:'ST24-B',quantity:1200,recorded_at:'2026-12-04'},
        {id:4,reference:'ST24-B',quantity:4000,recorded_at:'2026-12-13T23:15:00Z'}];
    }
    if (uri.pathname.endsWith('toolmanager_weekly_reference_orders') && uri.searchParams.get('project_id') === 'eq.PDF-EMPTY') {
      response = [{reference:'P-01',quantity:400000}];
    }
    if (uri.pathname.endsWith('/rpc/toolmanager_save_production_plan')) {
      let payload = '';
      for await (const chunk of req) payload += chunk;
      const {p_orders,p_targets} = JSON.parse(payload);
      assert.equal(p_targets,null);
      response = p_orders.map((row,i)=>({...row,id:row.id || 'batch-'+i,updated_at:'2026-12-01'}));
      referenceOrders = [...referenceOrders.filter(row=>!response.some(item=>item.id===row.id)),...response];
    }
    if (uri.pathname.endsWith('/rpc/toolmanager_save_action_progress')) {
      let payload = '';
      for await (const chunk of req) payload += chunk;
      const {expected,done,note,outcome,report_week,reason} = JSON.parse(payload);
      response = {...expected,completed:done,comment:note};
      if (outcome === 'report') Object.assign(response,{postponedToWeek:report_week,delayed:true,delayReason:reason});
      if (outcome === 'failed') Object.assign(response,{notCompleted:true,delayed:false});
    }
    if (uri.pathname.endsWith('toolmanager_weekly_journal')) {
      if (uri.searchParams.get('project_id') === 'eq.PDF-CREIL') response = [
        {date:'2026-12-13',author:'Luc Test',text:'Contrôle du support.',photos:[{path:'photo.png'}]},
        {date:'2026-12-06',text:'Hors période'},
        {date:'2026-12-07',author:'Élodie Martin',text:'Essai de découpe.'},
        {date:'2026-12-14',text:'Semaine suivante'}
      ];
      else if (uri.searchParams.get('project_id') === 'eq.PDF-VIRY') response = [{date:'2026-12-10',text:'Journal seul'}];
      else if (req.method === 'GET') response = journalRows.filter(row => 'eq.'+row.project_id === uri.searchParams.get('project_id'));
      else {
        let body = '';
        for await (const chunk of req) body += chunk;
        const values = JSON.parse(body);
        if (req.method === 'POST') journalRows.push({...values,author:'Test Mobile',author_id:req.headers.authorization.slice(7),updatedAt:'1'});
        const row = journalRows.find(item => req.method === 'POST' ? item.id === values.id :
          'eq.'+item.id === uri.searchParams.get('id') && 'eq.'+item.updatedAt === uri.searchParams.get('updatedAt'));
        response = row ? [Object.assign(row,values,{updatedAt:String(Number(row.updatedAt)+1)})] : [];
      }
    }
    if (uri.searchParams.get('project_id') === 'eq.SUJET-TEST') {
      if (uri.pathname.endsWith('toolmanager_weekly_requirements')) response = [{deadline:'2027-01-27',quantity:800000,project_amount_cents:12345}];
      if (uri.pathname.endsWith('toolmanager_weekly_production_readings')) response = productionReadings;
      if (uri.pathname.endsWith('toolmanager_weekly_reference_orders')) response = referenceOrders;
    }
    if (uri.pathname.endsWith('/rpc/toolmanager_delete_weekly_production_reading')) {
      let payload = '';
      for await (const chunk of req) payload += chunk;
      const {p_project_id, p_reading_id} = JSON.parse(payload);
      assert.equal(p_project_id,'SUJET-TEST');
      productionReadings = productionReadings.filter(reading => reading.id !== p_reading_id);
    }
    if (uri.pathname.endsWith('/rpc/toolmanager_add_weekly_production_reading')) {
      let payload = '';
      for await (const chunk of req) payload += chunk;
      const {p_project_id, p_reference, p_quantity, p_recorded_at} = JSON.parse(payload);
      assert.equal(p_project_id,'SUJET-TEST');
      productionReadings.unshift({id:6,reference:p_reference,quantity:p_quantity,recorded_at:p_recorded_at});
    }
    if (uri.pathname.endsWith('/rpc/toolmanager_update_weekly_production_reading')) {
      let payload = '';
      for await (const chunk of req) payload += chunk;
      const {p_project_id, p_reading_id, p_field, p_value} = JSON.parse(payload);
      assert.equal(p_project_id,'SUJET-TEST');
      const reading = productionReadings.find(row => row.id === p_reading_id);
      assert(['quantity','reference','recordedAt'].includes(p_field));
      if (p_field === 'quantity') reading.quantity = Number(p_value);
      if (p_field === 'reference') reading.reference = p_value;
      if (p_field === 'recordedAt') reading.recorded_at = p_value;
      response = {id:reading.id,reference:reading.reference,quantity:reading.quantity,recordedAt:reading.recorded_at};
    }
    if (uri.pathname.endsWith('/rpc/toolmanager_save_weekly_requirements')) {
      let payload = '';
      for await (const chunk of req) payload += chunk;
      goalWrites.push(JSON.parse(payload));
    }
    if (uri.pathname.endsWith('/rpc/toolmanager_write_weekly_reference_order')) {
      let payload = '';
      for await (const chunk of req) payload += chunk;
      const fields = JSON.parse(payload);
      const existing = referenceOrders.find(order => order.id === fields.p_id);
      if ((fields.p_id && existing?.updated_at !== fields.p_expected_updated_at) || (!fields.p_id && fields.p_remove)) {
        res.writeHead(400, {'content-type':'application/json'});
        res.end(JSON.stringify({code:'P0002',message:'Cette commande a changé.'}));
        return;
      }
      if (fields.p_remove) {
        referenceOrders = referenceOrders.filter(order => order.id !== fields.p_id);
        response = existing;
      } else {
        if (referenceOrders.some(order => order.id !== fields.p_id && order.reference.toLowerCase() === fields.p_reference.toLowerCase())) {
          res.writeHead(409, {'content-type':'application/json'});
          res.end(JSON.stringify({code:'23505',message:'Référence en double.'}));
          return;
        }
        const revision = ++orderRevision;
        response = {id:fields.p_id || `order-${revision}`, reference:fields.p_reference, quantity:fields.p_quantity,
          delivery_date:fields.p_delivery_date, requirements:fields.p_requirements, updated_at:new Date(Date.UTC(2026,11,14,0,0,revision)).toISOString()};
        referenceOrders = [...referenceOrders.filter(order => order.id !== response.id), response];
      }
    }
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify(response));
    return;
  }
  if (uri.pathname === '/config.js') {
    res.setHeader('content-type','text/javascript');
    res.end('window.MOLDFLOW_CONFIG=' + JSON.stringify({supabaseUrl:origin+'/mock',supabaseKey:'mock-test-key'}));
    return;
  }
  const file = path.resolve(root, '.' + (uri.pathname === '/' ? '/index.html' : uri.pathname));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  try {
    let content = await fs.readFile(file);
    if (path.basename(file) === 'index.html') {
      const markup = content.toString('utf8');
      const declared = `name="toolmanager-version" content="${installedVersion}"`;
      assert(markup.includes(declared), 'index.html version must match pwa-version.json');
      content = markup.replace(declared, `name="toolmanager-version" content="${htmlVersion}"`);
    }
    res.setHeader('content-type',types[path.extname(file)] || 'application/octet-stream');
    res.end(content);
  }
  catch { res.writeHead(404); res.end(); }
});

async function open(browser, role, options = {}, now = '2026-12-04T12:00:00Z') {
  const context = await browser.newContext(options);
  await context.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
  await context.addInitScript(token => {
    if (!localStorage.getItem('toolmanagerSession')) {
      localStorage.setItem('toolmanagerSession', JSON.stringify({access_token:token,user:{id:token,email:token==='admin'?'be@pageot.eu':'viewer@example.test'}}));
      localStorage.setItem('mouldOpsDataFr', JSON.stringify({projects:[{id:'HISTORIQUE'}],moulds:[],repairs:[],purchases:[],parts:[],notes:[]}));
    }
  }, role);
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(now));
  page.setDefaultTimeout(7500);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  return {context, page, errors};
}

async function tap(page, locator) {
  const {x,y,hit,details} = await locator.evaluate(button => {
    const r = button.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    const style = getComputedStyle(button);
    return {x,y,hit:button.contains(document.elementFromPoint(x, y)),details:[r.toJSON(),button.parentElement.getBoundingClientRect().toJSON(),style.height,style.minHeight,style.position,style.margin,style.padding,style.alignSelf]};
  });
  assert(hit, 'Mobile button must be tappable at ' + JSON.stringify({x,y,details}));
  await page.touchscreen.tap(x,y);
}

async function tapSectionToggle(locator) {
  await locator.evaluate(button => button.scrollIntoView({block:'center', inline:'nearest', behavior:'instant'}));
  await tap(locator.page(), locator);
}

async function checkChatFiles(browser) {
  const tif = Buffer.from([73,73,42,0,8,0,0,0]);
  for (const [user, device] of [[chatSender,'iPhone 13'], [chatPeer,'Pixel 7']]) {
    const {context,page,errors} = await open(browser,user,{...devices[device],acceptDownloads:true});
    try {
      await page.locator('#authBackdrop').waitFor({state:'hidden'});
      await page.locator('.tm-mobile-nav').getByRole('button',{name:'Conversations'}).click();
      await page.getByRole('button',{name:'Test chat',exact:true}).click();
      const picker = page.locator('[data-chat-photo-input]');
      assert.equal(await picker.getAttribute('accept'),null);
      if (user === chatSender) {
        await picker.setInputFiles({name:'large.zip',mimeType:'application/zip',buffer:Buffer.alloc(10*1024*1024+1)});
        await page.locator('[data-chat-error]').getByText(/10 Mo/).waitFor();
        assert.equal(chatFiles.size,0);
        for (const [name,bytes,expected] of [['Plan été.TIF',tif,'image/tiff'],['pièce.step',Buffer.from('STEP'),'application/octet-stream']]) {
          await picker.setInputFiles({name,mimeType:'',buffer:bytes});
          await page.getByRole('button',{name:'Envoyer',exact:true}).click();
          await page.getByRole('button',{name:'Télécharger '+name}).waitFor();
          const row = chatMessages.at(-1), file = chatFiles.get(row.attachment_path);
          assert.equal(row.attachment_name,name);
          assert.equal(file.type,expected);
          assert.deepEqual(file.bytes,bytes);
        }
        assert.match(chatMessages[1].attachment_path,/\.bin$/);
        const message = page.locator('[data-chat-message="1"]');
        const reply = page.getByRole('button',{name:'Répondre',exact:true});
        assert.equal(await page.locator('.chat-bubble [data-chat-reply]').count(),0);
        await message.click({button:'right'});
        await reply.waitFor();
        await page.keyboard.press('Escape');
        await reply.waitFor({state:'hidden'});
        await message.click({button:'right'});
        await reply.click();
        const draft = page.locator('[data-chat-reply-draft]');
        assert.match(await draft.innerText(),/Plan été.TIF/);
        await page.locator('#chatBody').fill('Vérifier <plan> & cote 12');
        await page.getByRole('button',{name:'Annuler la réponse'}).click();
        assert(await draft.isHidden());
        assert.equal(await page.locator('#chatBody').inputValue(),'Vérifier <plan> & cote 12');
        await message.press('Shift+F10');
        await reply.click();
        await page.locator('#chatBody').press('Enter');
        await page.locator('[data-chat-message="3"] .chat-quote').waitFor();
        assert.equal(chatMessages[2].reference_id,'chat:1');
        assert.equal(chatMessages[2].attachment_path,undefined);
        assert(await draft.isHidden());
        assert.deepEqual(await page.evaluate(() => [MoldCloud.chatFileType({size:10485760}),MoldCloud.chatFileType({size:0}),
          MoldCloud.chatFileType({size:7000000,type:'image/png'}),MoldCloud.chatFileType({size:100,type:'image/png'})]),['document','','document','photo']);
      } else {
        const [download] = await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Télécharger Plan été.TIF'}).click()]);
        assert.equal(download.suggestedFilename(),'Plan été.TIF');
        assert.deepEqual(await fs.readFile(await download.path()),tif);
        assert.equal(await page.locator('[data-chat-download]').count(),2);
        const quote = page.locator('[data-chat-message="3"] .chat-quote');
        assert.match(await quote.innerText(),/Plan été.TIF/);
        await quote.click();
        assert.equal(await page.evaluate(() => document.activeElement.dataset.chatMessage),'1');
        const received = page.locator('[data-chat-message="3"]');
        await received.dispatchEvent('touchstart',{touches:[{identifier:1,clientX:100,clientY:300}]});
        await page.locator('[data-chat-reply="3"]').waitFor();
        await received.dispatchEvent('touchend',{touches:[]});
        await page.locator('[data-chat-reply="3"]').click();
        const draft = page.locator('[data-chat-reply-draft]');
        assert.match(await draft.innerText(),/Vérifier <plan> & cote 12/);
        await page.getByRole('button',{name:'Retour aux contacts'}).click();
        await page.getByRole('button',{name:'Autre contact',exact:true}).click();
        assert(await draft.isHidden());
        await page.getByRole('button',{name:'Retour aux contacts'}).click();
        await page.getByRole('button',{name:'Test chat',exact:true}).click();
        assert(await draft.isVisible());
        await page.locator('#chatBody').fill('Validé');
        failChatSend = true;
        await page.getByRole('button',{name:'Envoyer',exact:true}).click();
        await page.locator('[data-chat-error]').getByText('Envoi refusé').waitFor();
        failChatSend = false;
        assert(await draft.isVisible());
        await page.getByRole('button',{name:'Envoyer',exact:true}).click();
        await page.locator('[data-chat-message="4"] .chat-quote').waitFor();
        assert.equal(chatMessages[3].reference_id,'chat:3');
        assert.equal(chatMessages[3].body,'Validé');
        assert(await draft.isHidden());
      }
      assert.deepEqual(errors,[]);
    } finally { await context.close(); }
  }
}

async function checkMultiweekPlanning(browser) {
  const actions = fixture.weeklyTrackingProjects[0].meetings[0].actions;
  const text = 'Identifier la forme de couteaux';
  actions.push({text,actor:'Test Mobile',startWeek:'2026-W51',targetWeek:'2027-W03'});
  const {context,page,errors} = await open(browser,'admin',{},'2026-12-22T12:00:00Z');
  try {
    const plan = page.locator('.weekly-global-planning');
    await plan.locator('#plan-2026-W52').getByText(text).waitFor();
    const weeks = ['2026-W51','2026-W52','2026-W53','2027-W01','2027-W02','2027-W03'];
    const cards = () => plan.getByText(text,{exact:true}).evaluateAll(nodes =>
      nodes.map(node => node.closest('[id^="plan-"]').id.slice(5)));
    assert.deepEqual(await cards(),weeks.slice(0,3));
    const personal = page.locator('.weekly-dashboard-action-group');
    assert.equal(await personal.getByText(text).count(),1);
    assert.equal(await page.locator('.weekly-dashboard-action-group[data-week="2026-W52"]').getByText(text).count(),1);
    await page.evaluate(() => { window.WeeklyReportPdf.download = report => { window.schedule = report.schedule; }; });
    await plan.locator('[data-export-planning]').click();
    await page.getByText('Télécharger le PDF',{exact:true}).click();
    const rows = await page.evaluate(() => window.schedule.flatMap(group => group.rows));
    assert.deepEqual(rows.filter(row => row.text === text).map(row => row.week),['2027-W03']);
    await plan.locator('[data-weekly-global-filter=month]').selectOption('');
    assert.deepEqual(await cards(),weeks.slice(0,3));
    await plan.locator('[data-weekly-global-filter=year]').selectOption('2027');
    assert.deepEqual(await cards(),weeks.slice(3));
    assert.match(await plan.locator('[data-month="0"] summary').innerText(),/1 action$/);
    await plan.locator('[data-weekly-global-filter=month]').selectOption('nearby');
    await plan.locator('#plan-2026-W52').getByText(text).click();
    const filter = page.locator('[data-weekly-action-filter=week]');
    const row = page.locator('.weekly-action-list > li').filter({hasText:text});
    assert.equal(await filter.inputValue(),'2026-W52');
    assert(await row.evaluate(node => node === document.activeElement));
    await filter.selectOption('2026-W50');
    assert(await row.isHidden());
    for (const week of weeks) {
      await filter.selectOption(week);
      assert(await row.isVisible());
    }
    assert.deepEqual(errors,[]);
  } finally {
    actions.pop();
    await context.close();
  }
}

async function checkRepeatedPostponement(browser) {
  const actions = fixture.weeklyTrackingProjects[0].meetings[0].actions;
  const text = 'Identifier les dimensions ST22';
  actions.push({text,actor:'Test Mobile',startWeek:'2026-W51',targetWeek:'2026-W51',postponedToWeek:'2026-W52',delayReason:'Plans à corriger'});
  const {context,page,errors} = await open(browser,'admin',{},'2026-12-22T12:00:00Z');
  try {
    const card = week => page.locator('.weekly-global-planning #plan-' + week + ' button').filter({hasText:text});
    const row = page.locator('.weekly-action-list > li').filter({hasText:text});
    const dashed = () => row.evaluate(el => getComputedStyle(el).borderTopStyle === 'dashed');
    const background = locator => locator.evaluate(el => getComputedStyle(el).backgroundColor);
    const orange = 'rgb(255, 232, 199)';
    const legend = page.getByRole('list',{name:'Légende des couleurs du planning'});
    assert.equal(await legend.locator('[data-plan-key="late"], [data-plan-key="postponed"]').count(),0);
    const appearance = node => node.evaluate(el => {
      const style = getComputedStyle(el);
      return [style.backgroundColor,style.color,style.outlineStyle,style.boxShadow];
    });
    const badge = row.locator('.weekly-action-state');
    const week = page.locator('[data-weekly-action-filter=week]');
    assert.equal(await background(card('2026-W52')),orange);
    await card('2026-W52').click();
    assert(!await dashed());
    assert.equal(await background(row),orange);
    await row.getByRole('button',{name:'Reporter à nouveau'}).click();
    const editor = page.getByRole('dialog',{name:'Modifier l’action'});
    const target = editor.getByRole('combobox',{name:'Décaler à la semaine'});
    assert.equal(await target.inputValue(),'2026-W52');
    assert(await target.evaluate(el => document.activeElement === el));
    await target.selectOption('2026-W53');
    await editor.getByRole('button',{name:'Enregistrer'}).click();
    await row.getByText('Décalée à : 2026-W53').waitFor();
    assert.equal(await week.inputValue(),'2026-W52');
    assert(await dashed());
    assert.equal(await background(badge),'rgb(112, 66, 160)');
    await row.getByText('Motif : Plans à corriger').waitFor();
    await week.selectOption('2026-W53');
    assert(!await dashed());
    assert.equal(await background(row),orange);
    assert.equal(await background(badge),'rgb(181, 75, 0)');
    assert.equal(await badge.innerText(),'Reportée');
    await week.selectOption('2026-W51');
    assert(await dashed());
    assert.equal(await background(badge),'rgb(112, 66, 160)');
    await week.selectOption('');
    assert(!await dashed());
    await page.getByText('Synchronisé · Administrateur',{exact:true}).waitFor();
    await page.locator('#nav [data-view="dashboard"]').click();
    for (const w of ['2026-W51','2026-W52']) {
      assert.equal(await card(w).count(),1);
      assert.equal(await card(w).getAttribute('data-plan-status'),'moved-out');
      assert.equal(await card(w).evaluate(el => getComputedStyle(el).outlineStyle),'dashed');
      assert.equal(await card(w).locator('.plan-transfer').innerText(),'Reportée vers 2026-W53');
    }
    assert.equal(await card('2026-W53').getAttribute('data-plan-status'),'postponed');
    assert.equal(await background(card('2026-W53')),orange);
    assert.deepEqual(await appearance(legend.locator('[data-plan-key="moved-in"]')),await appearance(card('2026-W53')));
    assert.deepEqual(await appearance(legend.locator('[data-plan-key="moved-out"]')),await appearance(card('2026-W52')));
    assert.equal(await card('2026-W53').locator('.plan-transfer').innerText(),'Reportée depuis 2026-W51');
    await card('2026-W52').click();
    assert.equal(await week.inputValue(),'2026-W52');
    assert(await dashed());
    assert.deepEqual(errors,[]);
  } finally {
    actions.pop();
    await context.close();
  }
}

async function checkProductionReferences(browser) {
  const savedOrders = referenceOrders, savedReadings = productionReadings;
  referenceOrders = [{id:'ob',reference:'ob 16',quantity:400000,delivery_date:'2027-01-01'}];
  productionReadings = [{id:1,reference:'ob 16',quantity:48000,recorded_at:'2026-12-18T08:00:00Z'}];
  const {context,page,errors} = await open(browser,'admin');
  try {
    await page.locator('.weekly-global-planning').getByText('Préparer les pièces',{exact:true}).click();
    await page.locator('[data-weekly-toggle-meeting-section="production"]').click();
    const outputs = page.locator('.weekly-reference-orders .weekly-output');
    const progress = ref => outputs.getByRole('progressbar',{name:'Production · ' + ref,exact:true});
    await progress('ob 16').waitFor();
    assert.equal(await progress('ob 16').getAttribute('value'),'48000');
    await page.locator('[data-weekly-edit-production]').click();
    const add = page.getByRole('dialog',{name:'Ajouter un relevé de production'});
    assert.equal(await add.getByRole('combobox',{name:'Référence'}).inputValue(),'ob 16');
    assert(await add.locator('[name=actualQuantity]').evaluate(el => el === document.activeElement));
    await add.getByRole('button',{name:'Annuler'}).click();
    productionReadings.unshift({id:2,reference:'ob16',quantity:72300,recorded_at:'2026-12-23'});
    await page.evaluate(() => dispatchEvent(new Event('focus')));
    await outputs.getByText('18,1 %',{exact:true}).waitFor();
    assert.equal(await progress('ob 16').getAttribute('value'),'72300');
    assert.equal(await outputs.count(),1);
    assert.equal(await page.locator('[data-weekly-production-history] tbody tr').count(),2);
    await page.locator('[data-weekly-edit-reading="2"]').click();
    const edit = page.getByRole('dialog',{name:'Modifier le relevé de production'});
    assert.equal(await edit.getByRole('combobox',{name:'Référence'}).inputValue(),'ob16');
    await edit.getByRole('button',{name:'Annuler'}).click();
    referenceOrders.push({id:'separate',reference:'OB16',quantity:90000,delivery_date:'2027-01-02'});
    await page.evaluate(() => dispatchEvent(new Event('focus')));
    await progress('OB16').waitFor();
    assert.equal(await progress('OB16').getAttribute('value'),'72300');
    assert.equal(await progress('ob 16').getAttribute('value'),'48000');
    assert.deepEqual(errors,[]);
  } finally {
    await context.close();
    referenceOrders = savedOrders;
    productionReadings = savedReadings;
  }
}

async function checkWeeklyExport(browser) {
  const {context,page} = await open(browser,'report',{acceptDownloads:true});
  try {
    await page.clock.setFixedTime(new Date('2026-12-12T10:00:00Z'));
    await page.locator('#authBackdrop').waitFor({state:'hidden'});
    const plan = page.locator('.weekly-global-planning');
    await plan.locator('[data-weekly-global-filter="month"]').selectOption('11');
    const colors = new Set();
    for (const [status,label] of Object.entries({todo:'À faire',done:'Terminée',postponed:'Reportée',unfinished:'Non réalisée'})) {
      const card = plan.locator(`[data-plan-status="${status}"]`).first();
      await card.waitFor();
      assert((await card.innerText()).includes(label));
      colors.add(await card.evaluate(node => getComputedStyle(node).backgroundColor));
    }
    assert.equal(colors.size,4);
    const original = plan.locator('#plan-2026-W50 [data-plan-status="moved-out"]').filter({hasText:'Contrôler la stabilité du support'});
    const shifted = plan.locator('#plan-2026-W51 [data-plan-status="postponed"]').filter({hasText:'Contrôler la stabilité du support'});
    assert.equal(await original.locator('.plan-transfer').innerText(),'Reportée vers 2026-W51');
    assert.equal(await shifted.locator('.plan-transfer').innerText(),'Reportée depuis 2026-W50');
    for (const attr of ['data-plan-meeting','data-plan-action','data-weekly-from-dashboard']) {
      assert.equal(await original.getAttribute(attr),await shifted.getAttribute(attr));
    }
    await plan.locator('[data-plan-week="2026-W50"]').click();
    assert.match(await plan.locator('#plan-2026-W50').evaluate(el => el.previousElementSibling.innerText),/2 reports/);
    await page.getByRole('button',{name:'Suivi hebdomadaire',exact:true}).click();
    assert.equal(await page.locator('[data-weekly-filter-week]').count(),0);
    await page.getByRole('button',{name:'Périmètre Creil',exact:true}).click();
    await page.evaluate(() => {
      const download = window.WeeklyReportPdf.download;
      window.WeeklyReportPdf.download = report => { window.recordedWeeklyReport = report; return download(report); };
    });
    await page.getByRole('button',{name:/Exporter le compte rendu/}).click();
    const exportDialog = page.getByRole('dialog',{name:'Exporter le compte rendu hebdomadaire'});
    assert.equal(await exportDialog.getByRole('combobox').count(),0);
    const [download] = await Promise.all([page.waitForEvent('download'),exportDialog.getByRole('button',{name:'Télécharger le PDF'}).click()]);
    assert.equal(download.suggestedFilename(),'EXPEDIT-Compte-rendu-2026-W50.pdf');
    const pdfPath = await download.path();
    assert.equal((await fs.readFile(pdfPath)).subarray(0,8).toString(),'%PDF-1.4');
    if (process.env.TM_WEEKLY_REPORT_SAMPLE) await download.saveAs(process.env.TM_WEEKLY_REPORT_SAMPLE);
    const report = await page.evaluate(() => window.recordedWeeklyReport);
    assert.equal(report.scope,'Périmètre Creil');
    assert.deepEqual(report.counts,{done:2,postponed:2});
    assert.deepEqual(report.production,[
      {name:'Presse sans relevé',perimeter:'Périmètre Creil',reference:'P-01',produced:null,target:400000,ratio:'Sans relevé'},
      {name:'ST24 - Ligne de découpe',perimeter:'Périmètre Creil',reference:'ST24-A',produced:0,target:2000,ratio:'0 %'},
      {name:'ST24 - Ligne de découpe',perimeter:'Périmètre Creil',reference:'ST24-B',produced:2450,target:5000,ratio:'49 %'}
    ]);
    assert.equal(report.nextWeek,'2026-W51');
    assert.equal(report.nextPeriod,'14/12/2026 au 20/12/2026');
    assert.equal(report.nextActions.length,2);
    assert.equal(report.nextActions[0].postponed,true);
    assert.equal(report.nextActions[0].actor,'Élodie Martin');
    assert.equal(report.nextActions[1].text,'Essais sur plusieurs semaines');
    assert.deepEqual(report.groups.map(group=>group.key),['creil']);
    assert.equal(report.groups[0].subjects.length,1);
    const [subject] = report.groups[0].subjects;
    assert.deepEqual(Object.keys(subject).sort(),['actions','name']);
    assert.deepEqual(subject.actions.map(a=>a.status),['postponed','done','done','todo','todo','postponed','incoming','unfinished']);
    assert.equal(subject.actions[0].postponedTo,'2026-W51');
    assert.equal(subject.actions[0].comment,'Essai à reprendre lundi.');
    assert.equal(subject.actions[3].text,'Valider les réglages de la semaine');
    assert.equal(subject.actions[5].postponedTo,'2026-W52');

    await page.getByRole('button',{name:'Préparer un e-mail',exact:true}).click();
    const chooser = page.getByRole('dialog',{name:'Préparer un e-mail'});
    const mailScope = chooser.getByRole('combobox',{name:'Périmètre',exact:true});
    assert.deepEqual(await mailScope.locator('option').allTextContents(),['Tous les périmètres','Creil','Viry']);
    assert.equal(await mailScope.inputValue(),'creil');
    assert.equal(await chooser.getByRole('radio').count(),0);
    await chooser.getByText(/^3 sujets dans ce périmètre/).waitFor();
    await mailScope.selectOption('');
    await chooser.getByText(/^6 sujets dans ce périmètre/).waitFor();
    await mailScope.selectOption('viry');
    await chooser.getByText(/^3 sujets dans ce périmètre/).waitFor();
    await mailScope.selectOption('creil');
    await chooser.getByRole('button',{name:'Continuer',exact:true}).click();
    const draft = page.getByRole('dialog',{name:'Brouillon du compte rendu'});
    await draft.waitFor();
    assert.deepEqual(new Set(requestedMailIds),new Set(mailDirectory.filter(item=>item.email!=='viry@example.test').map(item=>item.user_id)));
    assert.equal(await draft.getByRole('checkbox').count(),3);
    await draft.getByText('Adresse indisponible : Sans adresse.').waitFor();
    await draft.getByRole('checkbox',{name:/Luc Test/}).uncheck();
    const message = draft.getByRole('textbox',{name:'Message',exact:true});
    assert.equal(await message.inputValue(),'Bonjour,\n\nVeuillez trouver ci-joint le compte rendu de cette semaine ainsi que le planning prévisionnel des actions pour la semaine prochaine.\n\nCordialement,');
    await message.fill((await message.inputValue())+'\nMessage modifié.');
    await draft.locator('input[type=file]').setInputFiles({name:'Note atelier.txt',mimeType:'text/plain',buffer:Buffer.from('Note ajoutée')});
    await page.evaluate(() => {
      const build = window.WeeklyReportPdf.build;
      window.WeeklyReportPdf.build = report => { window.attachedWeeklyReport = report; return build(report); };
    });
    const [eml] = await Promise.all([page.waitForEvent('download'),draft.getByRole('button',{name:'Télécharger le brouillon'}).click()]);
    assert.match(eml.suggestedFilename(),/\.eml$/);
    const mime = await fs.readFile(await eml.path(),'utf8');
    assert.match(mime,/^X-Unsent: 1\r\nFrom: be@pageot\.eu\r\nTo: elodie@example\.test,\r\n sophie@example\.test\r\n/);
    assert.doesNotMatch(mime,/luc@example\.test|viry@example\.test/);
    const parts = mime.split('--'+mime.match(/boundary="([^"]+)"/)[1]).slice(1,-1);
    const decodePart = part => Buffer.from(part.slice(part.indexOf('\r\n\r\n')+4),'base64');
    assert.match(decodePart(parts[0]).toString(),/Message modifié\./);
    assert.match(parts[1],/Content-Type: application\/pdf/);
    assert.equal(decodePart(parts[1]).subarray(0,8).toString(),'%PDF-1.4');
    assert.match(parts[2],/filename="Note-atelier\.txt"/);
    assert.equal(decodePart(parts[2]).toString(),'Note ajoutée');
    const attached = await page.evaluate(() => window.attachedWeeklyReport);
    assert.deepEqual(attached.groups.flatMap(group => group.subjects.map(item=>item.name)),['ST24 - Ligne de découpe']);
    assert.deepEqual(attached,report);

    await page.getByRole('button',{name:'Périmètre Viry',exact:true}).click();
    await page.getByRole('button',{name:/Exporter le compte rendu/}).click();
    const [withoutPending] = await Promise.all([page.waitForEvent('download'),exportDialog.getByRole('button',{name:'Télécharger le PDF'}).click()]);
    const viryReport = await page.evaluate(() => window.recordedWeeklyReport);
    assert.deepEqual(viryReport.groups,[]);
    assert.deepEqual(viryReport.production,[]);
    assert.deepEqual(viryReport.counts,{done:0,postponed:0});
    assert.equal(viryReport.nextActions[0].postponed,false);
    assert.deepEqual(viryReport.nextActions.map(item=>item.subject),['Ligne Viry confidentielle','OB 2','OB 2','OB 10','OB 10']);
    await page.getByRole('button',{name:'Tous les périmètres',exact:true}).click();
    await page.getByRole('button',{name:/Exporter le compte rendu/}).click();
    const [allPlans] = await Promise.all([page.waitForEvent('download'),exportDialog.getByRole('button',{name:'Télécharger le PDF'}).click()]);
    const allReport = await page.evaluate(() => window.recordedWeeklyReport);
    assert.deepEqual(allReport.production,report.production);
    assert.deepEqual(allReport.nextActions,[...viryReport.nextActions,...report.nextActions]);
    assert.deepEqual([...new Set(allReport.nextActions.map(item=>item.perimeter))],['Périmètre Viry','Périmètre Creil']);
    if (process.env.TM_WEEKLY_REPORT_SAMPLE) {
      await allPlans.saveAs(process.env.TM_WEEKLY_REPORT_SAMPLE.replace(/\.pdf$/i,'-all.pdf'));
      const [longReport] = await Promise.all([page.waitForEvent('download'),page.evaluate(sample => {
        sample.groups.flatMap(group => group.subjects).find(subject => subject.actions.length).actions[0].comment = 'Essai de reprise après intervention. '.repeat(60);
        sample.nextActions.unshift(...Array.from({length:30},(_,i) => ({...sample.nextActions[0],text:'Contrôle '+(i+1)})));
        window.WeeklyReportPdf.download(sample);
      },allReport)]);
      await longReport.saveAs(process.env.TM_WEEKLY_REPORT_SAMPLE.replace(/\.pdf$/i,'-long.pdf'));
    }
    if (process.env.TM_WEEKLY_REPORT_SAMPLE) await withoutPending.saveAs(process.env.TM_WEEKLY_REPORT_SAMPLE.replace(/\.pdf$/i,'-empty.pdf'));
  } finally { await context.close(); }
}

async function checkUpdate(page, admin = false) {
  const nav = page.getByRole('navigation',{name:'Navigation mobile'});
  const settings = page.getByRole('dialog',{name:'Paramètres'});
  await tap(page, nav.getByRole('button',{name:'Plus',exact:true}));
  await page.getByRole('button',{name:'Paramètres',exact:true}).click();
  await settings.getByText('Version actuelle : ' + installedVersion,{exact:true}).waitFor();
  await settings.getByRole('button',{name:'Fermer',exact:true}).click();
  await page.evaluate(async () => {
    const form = document.createElement('form');
    form.id = 'test-dirty';
    form.append(document.createElement('textarea'));
    document.body.prepend(form);
    const session = JSON.parse(localStorage.getItem('toolmanagerSession'));
    session.updateTestRetention = 'retain-me';
    localStorage.setItem('toolmanagerSession', JSON.stringify(session));
    await caches.open('toolmanager-pwa-shell-old');
    await caches.open('unrelated-app-cache');
  });
  await page.locator('#test-dirty textarea').fill('Ne pas perdre cette saisie.');
  advertisedVersion = candidateVersion;
  const fetchVersion = page.waitForResponse(response => response.url().includes('/pwa-version.json?_'));
  await page.clock.setFixedTime(new Date('2026-12-04T12:05:00Z'));
  await page.evaluate(() => dispatchEvent(new Event('focus')));
  await fetchVersion;
  const banner = page.getByRole('complementary',{name:'Mise à jour de ToolManager'});
  assert(!(await banner.isVisible()));
  assert.equal(await page.locator('#test-dirty textarea').inputValue(), 'Ne pas perdre cette saisie.');
  if (admin) {
    failWrite = true;
    await page.evaluate(payload => MoldCloud.push(payload), fixture);
    await page.getByText(/gardez la page ouverte ou exportez/).waitFor();
  }
  await page.evaluate(() => document.querySelector('#test-dirty').remove());
  if (admin) {
    assert(await page.evaluate(() => MoldCloud.hasPendingWork()));
    assert(!(await banner.isVisible()));
    failWrite = false;
    await page.evaluate(() => dispatchEvent(new Event('online')));
    await page.getByText('Synchronisé · Administrateur',{exact:true}).waitFor();
  }
  await banner.getByText('Version ' + candidateVersion + ' disponible.',{exact:true}).waitFor();
  await banner.getByRole('button',{name:'Mettre à jour',exact:true}).click();
  await banner.getByText(/pas encore accessible/).waitFor();
  assert.equal(await page.evaluate(() => document.querySelector('meta[name="toolmanager-version"]').content), installedVersion);
  htmlVersion = candidateVersion;
  await banner.getByRole('button',{name:'Mettre à jour',exact:true}).click();
  await page.waitForURL('**/?tm-version=' + candidateVersion);
  await page.locator('#authBackdrop').waitFor({state:'hidden'});
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('toolmanagerSession')).updateTestRetention), 'retain-me');
  assert.deepEqual(await page.evaluate(() => caches.keys()), ['unrelated-app-cache']);
  await tap(page, nav.getByRole('button',{name:'Plus',exact:true}));
  await page.getByRole('button',{name:'Paramètres',exact:true}).click();
  await settings.getByText('Version actuelle : ' + candidateVersion,{exact:true}).waitFor();
  advertisedVersion = htmlVersion = installedVersion;
}

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({channel:process.env.TM_BROWSER_CHANNEL || 'msedge'});
  const sectionToggle = (page, key) => page.locator(`[data-weekly-toggle-meeting-section="${key}"]`);
  const checkSubjectCollapsed = async (page, production = true) => {
    const toggles = page.locator('[data-weekly-toggle-meeting-section]');
    await sectionToggle(page,'journal').waitFor();
    const panels = await toggles.evaluateAll(nodes => nodes.map(node => ({key:node.dataset.weeklyToggleMeetingSection,
      collapsed:node.getAttribute('aria-expanded') === 'false' && document.getElementById(node.getAttribute('aria-controls'))?.hidden})));
    assert.equal(panels.some(panel => panel.key === 'production'), production);
    for (const key of ['reports','journal','roles','flow','problems','actions','planning','expenses']) {
      assert(panels.some(panel => panel.key === key), `Missing section: ${key}`);
    }
    assert.equal(panels.at(-1).key,'conclusion');
    assert(panels.every(panel => panel.collapsed), 'Clicking a subject must start with every section collapsed');
  };
  const checkJournalPosition = async journal => {
    assert.equal(await journal.evaluate(section => section.previousElementSibling?.querySelector('h4')?.textContent), 'Rapports du projet');
  };
  try {
    await checkChatFiles(browser);
    await checkWeeklyExport(browser);
    await checkMultiweekPlanning(browser);
    await checkRepeatedPostponement(browser);
    await checkProductionReferences(browser);
    const desk = await open(browser,'admin',{viewport:{width:1366,height:900}});
    await desk.page.waitForFunction(() => window.MoldCloud.getRole() === 'admin');
    assert(await desk.page.locator('.sidebar').isVisible());
    const sidebarNav = desk.page.getByRole('navigation',{name:'Navigation principale'});
    const navItems = sidebarNav.getByRole('button');
    assert.deepEqual(await navItems.evaluateAll(items => items.map(item => item.dataset.view)),
      ['dashboard','messages','reports','parts','moulds','projects','repairs','purchases','materials']);
    assert.equal(await navItems.locator('svg[aria-hidden="true"]').count(),9);
    await desk.page.setViewportSize({width:1024,height:540});
    const calculator = sidebarNav.getByRole('button',{name:'Calcul matière'});
    await calculator.click();
    assert(await calculator.evaluate(button => button.classList.contains('active')));
    assert(await desk.page.locator('#sidebarLogoutBtn').evaluate(button => button.getBoundingClientRect().bottom <= innerHeight));
    await desk.page.setViewportSize({width:820,height:760});
    await sidebarNav.getByRole('button',{name:'Tableau de bord'}).click();
    assert(await sidebarNav.evaluate(nav => nav.scrollWidth === nav.clientWidth));
    await desk.page.setViewportSize({width:1366,height:900});
    assert(!(await desk.page.locator('.tm-mobile-nav').isVisible()));
    assert(!(await desk.page.locator('.tm-personal-overview').isVisible()));
    const deskFirstCard = desk.page.locator('#content > :visible').first();
    assert(await deskFirstCard.evaluate(card => card.matches('.my-related-hero')));
    await deskFirstCard.getByRole('heading', {name:'Test Mobile', exact:true}).waitFor();
    const globalPlan = desk.page.getByRole('region',{name:'Planning global',exact:true});
    await globalPlan.getByRole('columnheader',{name:'Actions',exact:true}).waitFor();
    const legend = globalPlan.getByRole('list',{name:'Légende des couleurs du planning'});
    assert.deepEqual(await legend.getByRole('listitem').allTextContents(),[
      'Cette semaine','À faire','Terminée','Non réalisée',
      'Reportée vers une autre semaine','Nouvelle échéance après report'
    ]);
    const checkPlanningJump = async (container, title, actionIndex) => {
      await container.getByText(title,{exact:true}).click();
      const row = desk.page.locator('.weekly-action-list > li').nth(actionIndex);
      await row.getByText(title,{exact:true}).waitFor();
      assert.equal(await sectionToggle(desk.page,'actions').getAttribute('aria-expanded'), 'true');
      assert(await row.evaluate(node => {
        const bounds = node.getBoundingClientRect();
        return node === document.activeElement && bounds.top >= 0 && bounds.top < innerHeight;
      }));
      await sidebarNav.locator('[data-view="dashboard"]').click();
    };
    await checkPlanningJump(globalPlan, 'Préparer les pièces', 4);
    assert.equal(await globalPlan.getByRole('radio').count(),2);
    assert.equal(await globalPlan.getByRole('combobox').count(),4);
    await globalPlan.getByRole('button',{name:'Exporter les actions'}).click();
    const scheduleDialog = desk.page.getByRole('dialog',{name:'Exporter les actions'});
    const exportPeriod = scheduleDialog.getByRole('combobox',{name:'Période',exact:true});
    assert.equal(await exportPeriod.inputValue(),'nearby');
    await exportPeriod.selectOption('2026-W49');
    await scheduleDialog.locator('[name=scope]').selectOption('creil');
    const singleWeek = desk.page.waitForEvent('download');
    await scheduleDialog.getByText('Télécharger le PDF').click();
    assert.equal((await singleWeek).suggestedFilename(),'EXPEDIT-Planning-creil-2026-W49.pdf');
    assert.equal(await globalPlan.locator('[data-weekly-global-filter=month]').inputValue(),'nearby');
    await globalPlan.getByRole('button',{name:'Exporter les actions'}).click();
    assert.equal(await exportPeriod.inputValue(),'nearby');
    await scheduleDialog.locator('[name=scope]').selectOption('viry');
    await scheduleDialog.getByText('Télécharger le PDF').click();
    await scheduleDialog.getByText(/Aucune action pour cette période/).waitFor();
    await scheduleDialog.locator('[name=scope]').selectOption('creil');
    await scheduleDialog.locator('.export-actors summary').click();
    const allActors = scheduleDialog.getByLabel('Tous les acteurs',{exact:true});
    const testActor = scheduleDialog.getByLabel('Test Mobile',{exact:true});
    await testActor.check();
    assert(!await allActors.isChecked());
    await allActors.check();
    assert(!await testActor.isChecked());
    await allActors.uncheck();
    await scheduleDialog.getByText('Télécharger le PDF').click();
    await scheduleDialog.getByText(/Sélectionnez au moins un acteur/).waitFor();
    await testActor.check();
    await scheduleDialog.getByLabel('Rechercher un acteur').fill('autre');
    assert(!await testActor.isVisible());
    await scheduleDialog.getByLabel('Autre personne',{exact:true}).check();
    await scheduleDialog.locator('.export-actors summary').click();
    await desk.page.evaluate(() => {
      const save = window.WeeklyReportPdf.download;
      window.WeeklyReportPdf.download = report => {
        window.testSchedule = report.schedule;
        window.WeeklyReportPdf.download = save;
        save(report);
      };
    });
    const planningDownload = desk.page.waitForEvent('download');
    await scheduleDialog.getByText('Télécharger le PDF').click();
    const planFile = await planningDownload;
    assert.equal(planFile.suggestedFilename(),'EXPEDIT-Planning-creil-2026-W48-2026-W50.pdf');
    const groups = await desk.page.evaluate(() => window.testSchedule);
    assert.deepEqual(groups.map(g => g.name),['Autre personne','Test Mobile']);
    assert.deepEqual(groups.map(g => g.name),groups.map(g => g.name).sort(new Intl.Collator('fr',{numeric:true,sensitivity:'base'}).compare));
    assert(groups.some(g => g.name === 'Test Mobile' && g.rows.some(r => r.text === 'Vérifier le montage')));
    assert(groups.every(g => g.rows.every((r,i) => r.week <= '2026-W50' && (!i || g.rows[i-1].week <= r.week) && !r.project.includes('Viry'))));
    if (process.env.TM_SCHEDULE_SAMPLE) await planFile.saveAs(process.env.TM_SCHEDULE_SAMPLE);
    const expandedWeeks = () => globalPlan.locator('[data-plan-week][aria-expanded=true]').evaluateAll(nodes => nodes.map(n => n.dataset.planWeek));
    assert.deepEqual(await expandedWeeks(),['2026-W48','2026-W49','2026-W50']);
    const laterWeek = globalPlan.locator('[data-plan-week="2026-W51"]');
    const period = globalPlan.getByRole('combobox',{name:'Période'});
    assert.equal(await globalPlan.locator('[data-plan-week]').count(),3);
    assert.equal(await laterWeek.count(),0);
    await period.selectOption('11');
    assert(await globalPlan.locator('#plan-2026-W51').isVisible());
    await laterWeek.click();
    assert(!await globalPlan.locator('#plan-2026-W51').isVisible());
    await laterWeek.press('Enter');
    assert(await globalPlan.locator('#plan-2026-W51').isVisible());
    await period.selectOption('');
    assert.equal(await globalPlan.locator('.weekly-global-month').count(),12);
    await period.selectOption('nearby');
    assert.equal(await globalPlan.locator('[data-plan-week]').count(),3);
    assert.equal(await laterWeek.count(),0);
    await globalPlan.locator('[data-plan-week="2026-W49"]').click();
    assert(!await globalPlan.getByText('Vérifier le montage',{exact:true}).isVisible());
    await globalPlan.locator('[data-plan-week="2026-W49"]').click();
    await globalPlan.getByRole('radio',{name:'Grille'}).check();
    assert(await legend.isVisible());
    assert.equal(await legend.getByRole('listitem').count(),6);
    await globalPlan.getByRole('button',{name:'Agrandir la semaine 2026-W49'}).click();
    const weekDialog = desk.page.getByRole('dialog',{name:'Actions · 2026-W49'});
    await checkPlanningJump(weekDialog, 'Vérifier le montage', 0);
    assert(!await weekDialog.isVisible());
    await globalPlan.getByRole('radio',{name:'Liste'}).check();
    await globalPlan.getByText('Vérifier le montage',{exact:true}).waitFor();
    const appCard = desk.page.getByRole('region',{name:'Application mobile ToolManager'});
    assert(await appCard.isVisible());
    const installLink = appCard.getByRole('link',{name:/Ouvrir le lien d’installation/});
    assert.equal(await installLink.getAttribute('href'),origin + '/');
    assert.equal(await installLink.locator('small').innerText(),new URL(origin).host);
    const dashboardWeek = desk.page.locator('.weekly-dashboard-action-group[data-week="2026-W49"] details');
    await dashboardWeek.locator('summary').click();
    await desk.page.locator('[data-weekly-dashboard-actor]').selectOption('');
    assert(await dashboardWeek.evaluate(details => details.open));
    await dashboardWeek.locator('summary').click();
    assert.equal(await installLink.getAttribute('target'),'_blank');
    for (const title of ['Mes fabrications', 'Mes réparations', 'Mes achats', 'Mes mémos']) {
      assert(await desk.page.getByRole('heading',{name:title,exact:true,includeHidden:true}).isHidden());
    }
    assert(await desk.page.evaluate(() => ToolManagerBusinessStorage === localStorage));
    await desk.page.locator('#nav [data-view="projects"]').click();
    await desk.page.getByText('Projet de recette',{exact:true}).first().waitFor();
    const manifest = await (await desk.page.request.get(origin + '/toolmanager.webmanifest')).json();
    assert.equal(manifest.display,'standalone');
    for (const icon of manifest.icons) assert((await desk.page.request.get(origin + '/' + icon.src)).ok());
    assert.equal(await desk.page.locator('#content .table-wrap table').last().evaluate(table => getComputedStyle(table).display), 'table');
    await desk.page.locator('#nav [data-view="messages"]').click();
    await desk.page.getByRole('button',{name:'Collègue de recette',exact:true}).click();
    assert(await desk.page.locator('.chat-sidebar').isVisible());
    assert(await desk.page.locator('.chat-thread').isVisible());
    assert(!(await desk.page.locator('[data-chat-back]').isVisible()));
    await desk.page.locator('#nav [data-view="parts"]').click();
    const catalogue = desk.page.locator('#content table');
    const headers = await catalogue.locator('thead th').allTextContents();
    assert.equal(headers[headers.indexOf('Moules associés') + 1], 'Machines associées');
    const linkedRow = catalogue.getByRole('row').filter({hasText:'Pièce déjà associée'});
    const unlinkedRow = catalogue.getByRole('row').filter({hasText:'Pièce sans machine'});
    const widths = await linkedRow.evaluate(row => ['.part-machines','.part-comment','.part-catalogue-status','.row-actions']
      .map(selector => row.querySelector(selector).getBoundingClientRect().width));
    assert(widths[0] >= 180 && widths.slice(1).every(width => width < widths[0]), `Catalogue widths: ${widths.join(', ')}`);
    assert.equal(await linkedRow.locator('.linked-machine-id').evaluate(id => getComputedStyle(id).whiteSpace), 'nowrap');
    assert.equal(await unlinkedRow.locator('td.part-machines').innerText(), '—');
    await linkedRow.locator('td.part-machines').getByRole('button',{name:'MAC-101 · Presse de recette'}).click();
    await desk.page.locator('#pageTitle').getByText('Presse de recette',{exact:true}).waitFor();
    await desk.page.locator('#nav [data-view="parts"]').click();
    await desk.page.locator('#mainAddBtn').click();
    const partForm = desk.page.locator('#entityForm');
    const partId = await partForm.locator('[name="id"]').inputValue();
    await partForm.locator('[name="name"]').fill('Pièce à associer');
    await partForm.getByRole('checkbox',{name:/MAC-101/}).check();
    await partForm.getByRole('checkbox',{name:/MAC-102/}).check();
    await partForm.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await desk.page.locator('#modalBackdrop').waitFor({state:'hidden'});
    await desk.page.getByText('Synchronisé · Administrateur',{exact:true}).waitFor();
    assert.deepEqual(writes.at(-1).data.machines.map(machine => machine.linkedPartIds), [['PC-009',partId],[partId]]);
    assert(!Object.hasOwn(writes.at(-1).data.parts.find(part => part.id === partId), 'partMachineIds'));
    await desk.page.locator(`[data-edit="${partId}"][data-type="parts"]`).click();
    assert(await partForm.getByRole('checkbox',{name:/MAC-101/}).isChecked());
    assert(await partForm.getByRole('checkbox',{name:/MAC-102/}).isChecked());
    await partForm.getByRole('checkbox',{name:/MAC-101/}).uncheck();
    await partForm.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await desk.page.getByText('Synchronisé · Administrateur',{exact:true}).waitFor();
    assert.deepEqual(writes.at(-1).data.machines.map(machine => machine.linkedPartIds), [['PC-009'],[partId]]);
    const editedRow = catalogue.getByRole('row').filter({hasText:'Pièce à associer'});
    assert.equal(await editedRow.locator('td.part-machines button').allTextContents().then(values=>values.join(',')), 'MAC-102 · Machine de frappe de recette');
    await desk.page.getByRole('button',{name:'Pièce à associer',exact:true}).click();
    await desk.page.getByRole('button',{name:/MAC-102/}).click();
    await desk.page.locator('#pageTitle').getByText('Machine de frappe de recette',{exact:true}).waitFor();
    await desk.page.locator('#nav [data-view="reports"]').click();
    const openDateEditor = () => desk.page.getByRole('button',{name:/Modifier la date de réunion de Sujet de recette/}).click();
    const dateEditor = desk.page.getByRole('dialog',{name:/Modifier la date de réunion/});
    const dateInput = dateEditor.locator('[name="date"]');
    await desk.page.clock.setFixedTime(new Date('2026-12-11T12:00:00Z'));
    await openDateEditor();
    assert.equal(await dateInput.getAttribute('max'),null);
    await dateEditor.getByRole('button',{name:'Aujourd’hui',exact:true}).click();
    assert.equal(await dateInput.inputValue(),'2026-12-11');
    await dateEditor.getByRole('button',{name:'Enregistrer',exact:true}).click();
    const movedRow = desk.page.locator('.weekly-subject-table tr').filter({hasText:'Sujet de recette'});
    await movedRow.getByText('W50',{exact:true}).waitFor();
    await desk.page.getByText('Synchronisé · Administrateur',{exact:true}).waitFor();
    const meetings = writes.at(-1).data.weeklyTrackingProjects[0].meetings;
    assert.equal(meetings.length,1);
    assert.equal(meetings[0].id,'CR-TEST');
    assert.equal(meetings[0].date,'2026-12-11');
    assert.equal(meetings[0].issues,'Problème de recette');
    await desk.page.getByRole('button',{name:'Sujet de recette',exact:true}).click();
    await checkSubjectCollapsed(desk.page);
    const journal = desk.page.getByRole('region',{name:'Journal du projet'});
    const journalHeading = journal.getByRole('heading',{name:'Journal du projet',exact:true});
    await journalHeading.scrollIntoViewIfNeeded();
    const headingBox = await journalHeading.boundingBox();
    await desk.page.mouse.click(headingBox.x + 8, headingBox.y + headingBox.height / 2);
    assert.equal(await sectionToggle(desk.page,'journal').getAttribute('aria-expanded'),'true');
    assert.equal(await desk.page.locator('#weekly-meeting-actions-heading + .weekly-section-count').innerText(),'9');
    await journal.getByText('Aucune entrée dans le journal.',{exact:true}).waitFor();
    await checkJournalPosition(journal);
    const journalToggle = journal.locator('[data-weekly-toggle-meeting-section="journal"]');
    const production = desk.page.getByRole('region',{name:'Production',exact:true});
    const productionToggle = production.locator('[data-weekly-toggle-meeting-section="production"]');
    await productionToggle.click();
    const readingsSection = production.getByRole('region',{name:'Relevés de production',exact:true});
    const productionHistory = readingsSection.getByRole('table',{name:'Historique des relevés de production'});
    assert.equal(await production.getByText('Date limite de production',{exact:true}).count(),0);
    assert.equal(await production.getByText('Quantité à produire',{exact:true}).count(),0);
    await productionHistory.getByText('PROD-TEST',{exact:true}).waitFor();
    await productionToggle.click();
    assert.equal(await productionToggle.getAttribute('aria-expanded'),'false');
    assert(await productionHistory.isHidden());
    assert.equal(await journalToggle.getAttribute('aria-expanded'),'true');
    await productionToggle.click();
    await production.getByRole('button',{name:'Modifier les exigences',exact:true}).click();
    const targetsEditor = desk.page.getByRole('dialog',{name:'Modifier les exigences',exact:true});
    await targetsEditor.getByText('Objet de production',{exact:true}).waitFor();
    assert.equal(await targetsEditor.getByText(/Objectifs globaux|Commandes par référence/).count(),0);
    assert.equal(await targetsEditor.locator('[name="productionDeadline"],[name="productionQuantity"]').count(),0);
    assert.equal(await targetsEditor.locator('[name="projectAmount"]').count(),0);
    assert.equal(await production.getByText('Montant prévisionnel de l’outillage').count(),0);
    await targetsEditor.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await targetsEditor.waitFor({state:'hidden'});
    assert.equal(goalWrites.length,0);
    const goals = production.locator('.weekly-goals');
    assert.equal(await goals.innerHTML(),'');
    const orders = production.getByRole('region',{name:'Avancement de la production',exact:true});
    assert.equal(await production.getByText('Commandes par référence',{exact:true}).count(),0);
    assert.equal(await orders.getByRole('button').count(),0);
    await orders.getByText('Aucun objectif de production défini.').waitFor();
    assert.equal(await orders.getByRole('progressbar').count(),0);
    await production.getByRole('button',{name:/Ajouter un relevé/}).click();
    const readingDialog = desk.page.getByRole('dialog',{name:'Ajouter un relevé de production'});
    await readingDialog.getByRole('textbox',{name:'Référence'}).fill('REF-LIBRE');
    await readingDialog.getByRole('button',{name:'Annuler'}).click();
    await production.getByRole('button',{name:'Modifier les exigences',exact:true}).click();
    const fillPlan = async (index,ref,qty,date) => {
      const row = targetsEditor.locator('.weekly-plan-row').nth(index);
      await row.locator('[name=planRef]').fill(ref);
      await row.locator('[name=planQty]').fill(qty);
      await row.locator('[name=planDate]').fill(date);
    };
    await fillPlan(0,'REF-A','1200','2027-01-20');
    await targetsEditor.locator('[data-add-plan]').click();
    await fillPlan(1,'ref-a','250','2027-01-01');
    await targetsEditor.getByRole('button',{name:'Enregistrer'}).click();
    await targetsEditor.getByText(/Référence en double/).waitFor();
    await fillPlan(1,'REF-B','250','2027-01-01');
    await targetsEditor.getByRole('button',{name:'Enregistrer'}).click();
    await targetsEditor.waitFor({state:'hidden'});
    await orders.getByText('REF-A',{exact:true}).waitFor();
    const delivery = desk.page.locator('#weekly-meeting-planning-body [data-delivery]').filter({hasText:'Livraison · REF-A'});
    assert.equal(await delivery.locator('time').getAttribute('datetime'),'2027-01-20');
    assert.match(await delivery.evaluate(marker => marker.closest('table').tHead.rows[0].cells[marker.closest('td').cellIndex].textContent),/2027-W03/);
    await orders.getByRole('progressbar',{name:'Production · REF-A'}).waitFor();
    assert.equal(await orders.getByRole('button').count(),0);
    const goalFor = ref => goals.locator('dl').filter({hasText:ref});
    await goalFor('REF-A').getByText(/1\s200 pièces/).waitFor();
    assert.equal(await goalFor('REF-A').locator('time').getAttribute('datetime'),'2027-01-20');
    await goalFor('REF-B').getByText('250 pièces',{exact:true}).waitFor();
    await production.getByRole('button',{name:'Modifier les exigences',exact:true}).click();
    await targetsEditor.locator('summary').first().click();
    await targetsEditor.locator('[name=planNote]').first().fill('Emballer séparément.');
    await targetsEditor.locator('[name=planQty]').first().fill('1250');
    await targetsEditor.getByRole('button',{name:'Enregistrer'}).click();
    await targetsEditor.waitFor({state:'hidden'});
    await orders.getByText('REF-B',{exact:true}).waitFor();
    const deliveryB = desk.page.locator('#weekly-meeting-planning-body [data-delivery]').filter({hasText:'Livraison · REF-B'});
    assert.match(await deliveryB.evaluate(marker => marker.closest('table').tHead.rows[0].cells[marker.closest('td').cellIndex].textContent),/2026-W53/);
    await production.getByRole('button',{name:'Modifier les exigences',exact:true}).click();
    await fillPlan(1,'REF-B','300','2027-01-21');
    await targetsEditor.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await targetsEditor.waitFor({state:'hidden'});
    await goalFor('REF-B').getByText('300 pièces',{exact:true}).waitFor();
    assert.equal(await goalFor('REF-B').locator('time').getAttribute('datetime'),'2027-01-21');
    await orders.locator('progress[max="300"]').waitFor();
    assert.equal(await deliveryB.locator('time').getAttribute('datetime'),'2027-01-21');
    assert.equal(await deliveryB.evaluate(marker => marker.closest('td').querySelectorAll('[data-delivery]').length),2);
    assert.equal(referenceOrders.find(order=>order.reference==='REF-A').quantity,1250);
    const producedCell = reference => orders.locator('[data-weekly-produced-for="'+reference.toLowerCase()+'"]');
    assert.equal(await producedCell('REF-B').textContent(),'0 pièces');
    productionReadings.push({id:5,reference:' REF-A ',quantity:999,recorded_at:'2026-12-10T16:31:00Z'});
    await desk.page.evaluate(() => dispatchEvent(new Event('focus')));
    await producedCell('REF-A').filter({hasText:/^999 pièces$/}).waitFor();
    await production.getByRole('button',{name:/Ajouter un relevé/}).click();
    const referencePicker = readingDialog.getByRole('combobox',{name:'Référence'});
    assert.deepEqual(await referencePicker.locator('option').evaluateAll(options=>options.map(option=>option.value)),['','REF-A','REF-B']);
    assert(await referencePicker.evaluate(select => select.validity.valueMissing));
    await referencePicker.selectOption('REF-A');
    await readingDialog.locator('[name="actualQuantity"]').fill('720');
    await readingDialog.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await readingDialog.waitFor({state:'hidden'});
    await producedCell('REF-A').filter({hasText:/^720 pièces$/}).waitFor();
    assert.equal(await producedCell('REF-B').textContent(),'0 pièces');
    const latestRefA = productionHistory.locator('tr').filter({has:desk.page.locator('[data-weekly-reading-id="6"]')});
    const editReading = desk.page.getByRole('dialog',{name:'Modifier le relevé de production'});
    await latestRefA.getByRole('button',{name:'Modifier',exact:true}).click();
    assert.equal(await editReading.getByRole('combobox',{name:'Référence'}).inputValue(),'REF-A');
    assert.equal(await editReading.locator('[name=actualQuantity]').inputValue(),'720');
    assert.equal(await editReading.locator('[name=actualRecordedAt]').inputValue(),'2026-12-11');
    assert.equal(await editReading.locator('[name=actualTime]').inputValue(),'');
    await editReading.locator('[name=actualReference]').selectOption('REF-B');
    await editReading.locator('[name=actualQuantity]').fill('810');
    await editReading.locator('[name=actualRecordedAt]').fill('2026-12-12');
    await editReading.locator('[name=actualTime]').fill('14:30');
    await desk.page.evaluate(() => dispatchEvent(new Event('focus')));
    await editReading.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await editReading.waitFor({state:'hidden'});
    await producedCell('REF-B').filter({hasText:/^810 pièces$/}).waitFor();
    await latestRefA.getByText('REF-B',{exact:true}).waitFor();
    await latestRefA.locator('[data-weekly-production-field="actualReference"]').click();
    await latestRefA.getByRole('combobox',{name:'Référence'}).selectOption('REF-A');
    await latestRefA.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await producedCell('REF-A').filter({hasText:/^810 pièces$/}).waitFor();
    await latestRefA.getByText('REF-A',{exact:true}).waitFor();
    await latestRefA.getByText('12/12/2026',{exact:true}).waitFor();
    await latestRefA.getByText('14:30',{exact:true}).waitFor();
    assert.equal(productionReadings.filter(row => row.id === 6).length,1);
    const readingQuantity = latestRefA.locator('[data-weekly-production-field="actualQuantity"]');
    await readingQuantity.click();
    await readingQuantity.getByRole('spinbutton').fill('0');
    await readingQuantity.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await producedCell('REF-A').filter({hasText:/^0 pièces$/}).waitFor();
    await Promise.all([desk.page.waitForEvent('dialog').then(prompt => prompt.accept()), latestRefA.getByRole('button',{name:'Supprimer',exact:true}).click()]);
    await producedCell('REF-A').filter({hasText:/^999 pièces$/}).waitFor();
    await production.getByRole('button',{name:'Modifier les exigences',exact:true}).click();
    await Promise.all([desk.page.waitForEvent('dialog').then(prompt => prompt.accept()), targetsEditor.getByRole('button',{name:'Supprimer la commande REF-B'}).click()]);
    await production.locator('.weekly-goals').getByText(/1\s250 pièces/).waitFor({state:'attached'});
    await targetsEditor.getByRole('button',{name:'Annuler'}).click();
    await orders.getByText('REF-B',{exact:true}).waitFor({state:'detached'});
    assert.equal(await deliveryB.count(),0);
    assert.equal(referenceOrders.length,1);
    // Both tables already exist when a background refresh or a deletion updates the readings.
    productionReadings.unshift({id:4,reference:'PROD-REFRESH',quantity:720,recorded_at:'2026-12-12T16:31:00Z'});
    await desk.page.evaluate(() => dispatchEvent(new Event('focus')));
    const refreshedReading = productionHistory.getByRole('row').filter({hasText:'PROD-REFRESH'});
    await refreshedReading.waitFor();
    assert.equal(await orders.getByText('PROD-REFRESH',{exact:true}).count(),1);
    assert(await orders.getByText('REF-A',{exact:true}).isVisible());
    await Promise.all([desk.page.waitForEvent('dialog').then(prompt => prompt.accept()), refreshedReading.getByRole('button',{name:'Supprimer',exact:true}).click()]);
    await refreshedReading.waitFor({state:'detached'});
    assert(await productionHistory.getByText('PROD-TEST',{exact:true}).isVisible());
    assert(await orders.getByText('Emballer séparément.',{exact:true}).isVisible());
    assert.equal(await orders.getByRole('table',{name:'Historique des relevés de production'}).count(),0);
    await productionHistory.getByText('PROD-TEST',{exact:true}).click();
    const inlineReading = productionHistory.locator('.weekly-production-inline');
    assert.equal(await inlineReading.getByRole('combobox').inputValue(),'PROD-TEST');
    await inlineReading.getByRole('combobox').selectOption('REF-A');
    await productionToggle.click();
    assert.equal(await productionToggle.getAttribute('aria-expanded'),'true');
    assert.equal(await inlineReading.getByRole('combobox').inputValue(),'REF-A');
    await inlineReading.getByRole('button',{name:'Annuler',exact:true}).click();
    const openJournal = () => journal.getByRole('button',{name:/Ajouter une entrée/}).click();
    await openJournal();
    const journalDialog = desk.page.getByRole('dialog',{name:'Ajouter une entrée au journal',exact:true});
    const journalEditor = journalDialog.getByRole('textbox',{name:'Que s’est-il passé ?'});
    const journalImage = await fs.readFile(path.join(root,'pwa-icons','icon-192.png'));
    const pasteImage = (editor, name) => editor.evaluate((field, {bytes,name}) => {
      const clipboardData = new DataTransfer();
      clipboardData.items.add(new File([Uint8Array.from(bytes)],name,{type:'image/png'}));
      return !field.dispatchEvent(new ClipboardEvent('paste',{clipboardData,bubbles:true,cancelable:true}));
    }, {bytes:Array.from(journalImage),name});
    const pasteJournal = (name = 'journal-capture.png') => pasteImage(journalEditor, name);
    assert.equal(await journalDialog.locator('[name="journalDate"]').inputValue(),'2026-12-11');
    assert.equal(await journalDialog.locator('input[type="file"]').count(),0);
    assert(await pasteJournal());
    const composer = journalDialog.locator('.weekly-journal-composer');
    const pastedPreview = composer.getByRole('img',{name:'Aperçu : journal-capture.png',exact:true});
    await pastedPreview.evaluate(image => image.decode());
    await composer.getByRole('button',{name:'Retirer journal-capture.png',exact:true}).click();
    await pastedPreview.waitFor({state:'detached'});
    assert(await pasteJournal());
    await pastedPreview.waitFor();
    await journalDialog.getByRole('button',{name:'Annuler',exact:true}).click();
    assert.equal(journalUploads.length,0);
    await openJournal();
    await journalDialog.locator('[name="journalDate"]').fill('2026-12-10');
    await journalEditor.fill('Essai atelier.\nNouvelle position validée.');
    assert(await pasteJournal());
    assert(await pasteJournal('journal-photo.png'));
    await composer.getByRole('img',{name:'Aperçu : journal-photo.png',exact:true}).waitFor();
    await journalDialog.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await journal.getByText('10/12/2026',{exact:true}).waitFor();
    await journal.getByText(/Nouvelle position validée/).waitFor();
    await journal.getByRole('img',{name:'journal-capture.png',exact:true}).waitFor();
    await journal.getByRole('img',{name:'journal-photo.png',exact:true}).waitFor();
    assert.equal(journalUploads.length,2);
    await desk.page.getByText('Synchronisé · Administrateur',{exact:true}).waitFor();
    const entry = journalRows[0];
    assert.equal(entry.author,'Test Mobile');
    assert.deepEqual(entry.photos.map(file=>file.name),['journal-capture.png','journal-photo.png']);
    await journalToggle.click();
    assert.equal(await journalToggle.getAttribute('aria-expanded'),'false');
    assert(await journal.getByText(/Nouvelle position validée/).isHidden());
    assert(await journal.getByRole('button',{name:/Ajouter une entrée/}).isHidden());
    assert(await productionHistory.isVisible());
    const flow = desk.page.getByRole('region',{name:'Schéma cinématique'});
    const flowToggle = flow.locator('[data-weekly-toggle-meeting-section="flow"]');
    assert.equal(await flowToggle.getAttribute('aria-expanded'),'false');
    assert(await flow.getByText('Aucune opération définie.').isHidden());
    await desk.page.getByRole('button',{name:/Fiche et historique du sujet/}).click();
    assert.equal(await journalToggle.getAttribute('aria-expanded'),'false');
    await journalToggle.press('Enter');
    await journal.getByText(/Nouvelle position validée/).waitFor();
    await checkJournalPosition(journal);
    assert.equal(await flowToggle.getAttribute('aria-expanded'),'false');
    await flowToggle.press('Enter');
    await flow.getByText('Aucune opération définie.').waitFor();
    await journal.getByRole('button',{name:'Modifier l’entrée',exact:true}).click();
    const editJournal = desk.page.getByRole('dialog',{name:'Modifier l’entrée du journal'});
    await editJournal.getByRole('textbox',{name:'Que s’est-il passé ?'}).fill('Essai atelier mis à jour.');
    await editJournal.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await journal.getByText('Essai atelier mis à jour.',{exact:true}).waitFor();
    await sectionToggle(desk.page,'meetings').click();
    await desk.page.getByRole('button',{name:'Ouvrir le compte rendu du 11/12/2026',exact:true}).click();
    await journal.getByText('Essai atelier mis à jour.',{exact:true}).waitFor();
    await journal.getByRole('img',{name:'journal-capture.png',exact:true}).waitFor();
    await journal.getByRole('img',{name:'journal-photo.png',exact:true}).waitFor();
    await flow.getByRole('button',{name:'Modifier les opérations'}).click();
    const flowEditor = desk.page.getByRole('dialog',{name:'Schéma cinématique'});
    const flowRows = flowEditor.locator('[data-weekly-flow-row]');
    await flowRows.first().locator('[name="operationName"]').fill('OP10 · Découpe');
    assert.equal(await flowRows.first().locator('[name="operationStatus"]').count(),0);
    await flowEditor.getByRole('button',{name:/Ajouter une opération/}).click();
    await flowRows.nth(1).locator('[name="operationName"]').fill('OP20 · Contrôle');
    assert.deepEqual(await flowRows.locator('legend').allTextContents(), ['Opération 10','Opération 20']);
    await flowEditor.getByRole('button',{name:'Enregistrer',exact:true}).click();
    const nodes = flow.locator('.weekly-operation-flow-node');
    assert.equal(await nodes.count(),2);
    await flowToggle.click();
    assert(await nodes.first().isHidden());
    assert(await flow.getByRole('button',{name:'Modifier les opérations'}).isHidden());
    await flowToggle.click();
    await nodes.first().waitFor();
    assert.deepEqual(await nodes.locator('[data-weekly-operation-status]').allTextContents(), ['Sans problème','Sans problème']);
    assert.deepEqual(await nodes.locator('small:first-child').allTextContents(), ['Opération 10','Opération 20']);
    assert(await nodes.nth(1).evaluate(b => b.closest('li').getBoundingClientRect().left > b.closest('li').previousElementSibling.getBoundingClientRect().left));
    assert.equal(await flow.locator('.weekly-operation-flow-arrow').count(),1);
    await nodes.nth(1).click();
    assert(await flowRows.nth(1).locator('[name="operationName"]').evaluate(s => s === document.activeElement));
    await flowRows.nth(1).getByRole('button',{name:/Monter/}).click();
    await flowEditor.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await flow.getByRole('button',{name:/Opération 10 OP20/}).waitFor();
    await desk.page.getByText('Synchronisé · Administrateur',{exact:true}).waitFor();
    const savedFlow = writes.at(-1).data.weeklyTrackingProjects[0].operationFlow;
    assert.equal(new Set(savedFlow.map(item => item.id)).size,2);
    assert.deepEqual(savedFlow.map(({name})=>name), ['OP20 · Contrôle','OP10 · Découpe']);
    const frequentProblems = desk.page.getByRole('region',{name:'Problèmes fréquents',exact:true});
    await frequentProblems.getByRole('heading',{name:'Problèmes fréquents',exact:true}).waitFor();
    await sectionToggle(desk.page,'problems').click();
    await frequentProblems.getByRole('button',{name:/Ajouter un problème/}).click();
    const newPoint = desk.page.getByRole('dialog',{name:'Ajouter un problème'});
    const newPointChoice = newPoint.getByRole('combobox',{name:'Opération du schéma'});
    assert.deepEqual(await newPointChoice.locator('option:not([value=""])').allTextContents(), ['Opération 10 · OP20 · Contrôle','Opération 20 · OP10 · Découpe']);
    assert.equal(await newPoint.locator('input[name="operation"]').count(),0);
    await newPointChoice.selectOption({label:'Opération 20 · OP10 · Découpe'});
    assert.equal(await newPointChoice.inputValue(),`flow:${savedFlow[1].id}`);
    await newPoint.getByRole('button',{name:'Annuler',exact:true}).click();
    const problemRow = desk.page.locator('[data-weekly-problem]');
    await problemRow.getByRole('button',{name:/Afficher les détails/}).click();
    for (const [key, value] of [['priority','Élevée'], ['resolutionDueDate','2026-12-28']]) {
      const field = problemRow.locator(`[data-weekly-note="${key}"]`);
      await field.dblclick();
      assert.equal(await field.locator(`[name="${key}"]`).inputValue(),value);
      await field.getByRole('button',{name:'Annuler',exact:true}).click();
    }
    const positions = await problemRow.evaluate(row => ['description','analysis','solutions','comment']
      .map(key => row.querySelector(`td[data-weekly-note="${key}"]`).getBoundingClientRect().toJSON()));
    assert(positions.every((rect, index) => !index || (rect.x === positions[0].x && rect.y > positions[index-1].y)));
    const comment = problemRow.locator('td[data-weekly-note="comment"]');
    await comment.click();
    assert.equal(await comment.getAttribute('data-field-label'),'Commentaire');
    const commentDialog = desk.page.getByRole('dialog',{name:'Modifier · Commentaire'});
    await commentDialog.getByRole('textbox',{name:'Commentaire'}).fill('Conclusion de recette');
    await commentDialog.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await comment.getByText('Dernière modification : 11/12/2026 à 13:00',{exact:true}).waitFor();
    await desk.page.getByText('Synchronisé · Administrateur',{exact:true}).waitFor();
    assert.equal(writes.at(-1).data.weeklyTrackingProjects[0].meetings[0].conclusionUpdatedAt,'2026-12-11T12:00:00.000Z');
    await desk.page.clock.setFixedTime(new Date('2026-12-11T12:45:00Z'));
    await comment.click();
    await commentDialog.getByRole('textbox',{name:'Commentaire'}).fill('Conclusion modifiée');
    await commentDialog.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await comment.getByText('Dernière modification : 11/12/2026 à 13:45',{exact:true}).waitFor();
    const problemToggle = problemRow.locator('[data-weekly-toggle-problem]');
    await problemToggle.click();
    assert.equal(await problemToggle.getAttribute('aria-expanded'), 'false');
    await problemRow.getByRole('button',{name:'Modifier',exact:true}).click();
    const editReport = desk.page.getByRole('dialog',{name:'Modifier le problème'});
    const excludedProblemFields = '[name="date"], [name="attendees"], .weekly-attendees, [name="priority"], [name="resolutionDueDate"]';
    assert.equal(await editReport.locator(excludedProblemFields).count(),0);
    for (const field of ['Description','Analyse','Solution','Commentaire']) {
      assert.equal(await editReport.getByRole('textbox',{name:field,exact:true}).count(),0);
    }
    const editChoice = editReport.getByRole('combobox',{name:'Opération du schéma'});
    assert.equal(await editReport.locator('input[name="operation"]').count(),0);
    assert.equal(await editChoice.inputValue(),'keep');
    await editChoice.getByRole('option',{name:'OP20 · Contrôle intermédiaire (hors schéma)'}).waitFor({state:'attached'});
    await editReport.getByRole('button',{name:'Enregistrer',exact:true}).click();
    const operationBadge = problemRow.getByRole('button',{name:'Modifier l’opération',exact:true});
    await operationBadge.getByText('OP20 · Contrôle intermédiaire',{exact:true}).waitFor();
    assert.equal(await problemToggle.getAttribute('aria-expanded'), 'false');
    await operationBadge.click();
    assert(await editChoice.evaluate(select => select === document.activeElement));
    assert.equal(await editChoice.inputValue(),'keep');
    await editChoice.selectOption({label:'Opération 10 · OP20 · Contrôle'});
    await editReport.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await operationBadge.getByText('OP20 · Contrôle',{exact:true}).waitFor();
    await operationBadge.getByText('Opération 10',{exact:true}).waitFor();
    await desk.page.getByText('Synchronisé · Administrateur',{exact:true}).waitFor();
    const editedProblemMeeting = writes.at(-1).data.weeklyTrackingProjects[0].meetings[0];
    assert.equal(editedProblemMeeting.operationId,savedFlow[0].id);
    assert.equal(editedProblemMeeting.priority,'Élevée');
    assert.equal(editedProblemMeeting.resolutionDueDate,'2026-12-28');
    assert.equal(editedProblemMeeting.date,'2026-12-11');
    assert.deepEqual(editedProblemMeeting.attendees,['Participant historique']);
    await nodes.first().getByText('Avec problème',{exact:true}).waitFor();
    assert.equal(await nodes.first().getAttribute('data-status'),'issue');
    await nodes.nth(1).getByText('Sans problème',{exact:true}).waitFor();
    await flow.getByRole('button',{name:'Modifier les opérations'}).click();
    await flowRows.first().locator('[name="operationName"]').fill('Contrôle final');
    await flowRows.first().getByRole('button',{name:/Descendre/}).click();
    await flowEditor.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await operationBadge.getByText('Contrôle final',{exact:true}).waitFor();
    await operationBadge.getByText('Opération 20',{exact:true}).waitFor();
    await desk.page.getByText('Synchronisé · Administrateur',{exact:true}).waitFor();
    const linkedMeeting = writes.at(-1).data.weeklyTrackingProjects[0].meetings[0];
    assert.equal(linkedMeeting.operationId,savedFlow[0].id);
    assert.equal(linkedMeeting.operation,'Contrôle final');
    const problemReference = flow.getByRole('button',{name:'Ouvrir le point de discussion N° 1'});
    await problemReference.click();
    assert.equal(await problemToggle.getAttribute('aria-expanded'), 'true');
    await problemRow.getByText('N° 1',{exact:true}).waitFor();
    const stateCell = problemRow.locator('[data-weekly-note="problemState"]');
    await stateCell.press('Enter');
    await stateCell.getByRole('combobox').selectOption('Terminé');
    await stateCell.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await nodes.nth(1).getByText('Sans problème',{exact:true}).waitFor();
    assert.equal(await nodes.nth(1).getAttribute('data-status'),'ok');
    assert.equal(await problemReference.count(),0);
    assert(await problemRow.getByText('N° 1',{exact:true}).isVisible());
    await stateCell.press('Enter');
    await stateCell.getByRole('combobox').selectOption('Bloqué');
    await stateCell.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await problemReference.waitFor();
    assert.equal(await nodes.nth(1).getAttribute('data-status'),'issue');
    await stateCell.press('Enter');
    await stateCell.getByRole('combobox').selectOption('Terminé');
    await stateCell.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await problemReference.waitFor({state:'detached'});
    await comment.getByText('Dernière modification : 11/12/2026 à 13:45',{exact:true}).waitFor();
    assert((await comment.textContent()).includes('Conclusion modifiée'));
    const actionSection = desk.page.getByRole('region',{name:'Actions et acteurs',exact:true});
    assert.equal(await problemRow.locator('.weekly-action-list').count(),0);
    const actionList = actionSection.locator('.weekly-action-list');
    const planningSection = desk.page.getByRole('region',{name:'Planning des actions',exact:true});
    await sectionToggle(desk.page,'planning').click();
    await sectionToggle(desk.page,'actions').click();
    assert.equal(await actionSection.locator('[data-weekly-action-filter="week"]').inputValue(),'2026-W50');
    assert.equal(await actionList.locator('li:visible:not([data-weekly-action-week="2026-W50"])').count(),0);
    await actionSection.locator('[data-weekly-action-filter="week"]').selectOption('');
    const sectionTitles = await Promise.all([flow, frequentProblems, actionSection, planningSection].map(section =>
      section.locator(':scope > .card-head > h4').evaluate(title => {
        const style = getComputedStyle(title);
        return [style.color,style.fontSize,style.fontWeight,style.lineHeight,title.getBoundingClientRect().left];
      })));
    assert(sectionTitles.slice(1).every(style => JSON.stringify(style) === JSON.stringify(sectionTitles[0])));
    const timeline = planningSection.getByRole('table');
    await timeline.getByRole('rowheader',{name:'Livraisons',exact:true}).waitFor();
    assert.equal(await timeline.locator('time[datetime="2027-01-27"]').count(),0);
    await timeline.locator('time[datetime="2027-01-20"]').waitFor();
    const currentColumn = timeline.locator('th[aria-current="date"]');
    assert.equal(await currentColumn.innerText(),'2026-W50 Cette semaine');
    assert.equal(await currentColumn.evaluate(th => getComputedStyle(th).backgroundColor),'rgb(21, 87, 64)');
    assert.deepEqual(await timeline.evaluate(table => {
      const current = table.querySelector('th[aria-current="date"]').cellIndex;
      return [...table.tBodies[0].rows].map(row => [...row.cells].every((cell, index) => cell.hasAttribute('data-weekly-current-week') === (index === current)));
    }), [true,true,true]);
    assert.equal(await timeline.getByRole('rowheader',{name:'Résolutions prévues'}).count(),0);
    assert.equal(await timeline.getByRole('columnheader',{name:'2026-W53',exact:true}).count(),0);
    const planningToggle = planningSection.locator('[data-weekly-toggle-meeting-section]');
    const actionsToggle = actionSection.locator('[data-weekly-toggle-meeting-section]');
    await actionsToggle.press('Enter');
    assert.equal(await actionsToggle.getAttribute('aria-expanded'),'false');
    assert(await actionList.isHidden());
    assert(await actionSection.getByRole('button',{name:/Ajouter une action/}).isHidden());
    assert(await timeline.isVisible());
    await planningToggle.click();
    assert.equal(await planningToggle.getAttribute('aria-expanded'),'false');
    await actionsToggle.click();
    assert(await actionList.isVisible());
    assert(await timeline.isHidden());
    const filterWeek = actionSection.getByRole('combobox',{name:'Semaine',exact:true});
    const filterStatus = actionSection.getByRole('combobox',{name:'État',exact:true});
    const statusColors = new Set();
    const checkStatusBadge = async (row, label) => {
      const badge = row.locator('.weekly-action-state');
      assert.equal(await badge.innerText(),label);
      const color = await badge.evaluate(node => {
        const row = node.closest('li');
        const bg = getComputedStyle(node).backgroundColor;
        if (!node.querySelector('svg') || !node.nextElementSibling.matches('strong') ||
            getComputedStyle(row).borderLeftColor !== bg) return null;
        return bg;
      });
      assert(color && color !== 'rgba(0, 0, 0, 0)');
      statusColors.add(color);
    };
    await checkStatusBadge(actionList.locator('li:visible').first(),'À faire');
    assert.equal(await filterWeek.inputValue(),'2026-W50');
    assert.equal(await filterWeek.locator('option[value="2026-W50"]').textContent(),'2026-W50 · Cette semaine');
    assert.equal(await filterWeek.locator('option[value="2026-W51"]').textContent(),'2026-W51');
    await filterWeek.selectOption('2026-W48');
    assert.equal(await filterWeek.getAttribute('data-weekly-current-selection'),null);
    await filterStatus.selectOption({label:'Retardée'});
    assert.deepEqual(await actionList.locator('li:not([hidden]) > .weekly-action-line > div:first-child > strong').allTextContents(),['Rattraper le contrôle','Tâche du collègue']);
    await filterStatus.selectOption({label:'Terminée'});
    assert(await actionList.getByText('Ancienne action terminée',{exact:true}).isVisible());
    assert(await actionList.getByText('Rattraper le contrôle',{exact:true}).isHidden());
    await filterWeek.selectOption('2026-W50');
    assert.equal(await filterWeek.locator('option:checked').textContent(),'2026-W50 · Cette semaine');
    assert.equal(await filterWeek.evaluate(select => getComputedStyle(select).backgroundColor),'rgb(220, 239, 228)');
    await actionSection.getByRole('status').getByText('Aucune action ne correspond aux filtres.',{exact:true}).waitFor();
    await filterStatus.selectOption({label:'À faire'});
    assert.deepEqual(await actionList.locator('li:not([hidden]) > .weekly-action-line > div:first-child > strong').allTextContents(),['Préparer les pièces']);
    await filterStatus.selectOption('');
    await filterWeek.selectOption('2026-W49');
    assert.equal(await filterWeek.getAttribute('data-weekly-current-selection'),null);
    const emptyComment = actionList.getByRole('button',{name:'Action 1 · Modifier le commentaire',exact:true});
    assert.equal(await emptyComment.innerText(),'—');
    await emptyComment.click();
    const firstAction = actionList.locator(':scope > li').first();
    const inlineComment = firstAction.locator('.weekly-action-comment');
    const pasteComment = name => pasteImage(inlineComment.getByRole('textbox'), name);
    assert(await pasteComment('brouillon.png'));
    await inlineComment.getByRole('img',{name:'Aperçu : brouillon.png'}).evaluate(image => image.decode());
    await inlineComment.getByRole('button',{name:'Retirer brouillon.png'}).click();
    assert.equal(await inlineComment.locator('img').count(),0);
    assert(await pasteComment('annulé.png'));
    await inlineComment.getByRole('button',{name:'Annuler'}).click();
    assert.equal(commentUploads.length,0);
    await emptyComment.click();
    assert(await pasteComment('montage.png'));
    failCommentPhoto = true;
    await inlineComment.getByRole('button',{name:'Enregistrer'}).click();
    await inlineComment.getByRole('status').waitFor();
    await inlineComment.getByRole('img',{name:'Aperçu : montage.png'}).waitFor();
    failCommentPhoto = false;
    await inlineComment.getByRole('button',{name:'Enregistrer'}).click();
    await inlineComment.getByRole('img',{name:'montage.png',exact:true}).waitFor();
    await inlineComment.getByText('Commentaire du 11/12/2026',{exact:true}).waitFor();
    assert.equal(commentUploads.length,1);
    await emptyComment.click();
    assert.equal(await inlineComment.getByRole('textbox').inputValue(),'');
    await inlineComment.getByRole('textbox',{name:'Commentaire de l’action 1'}).fill('Commentaire de la première action');
    assert(await pasteComment('controle.png'));
    await filterWeek.selectOption('2026-W48');
    assert.equal(await filterWeek.inputValue(),'2026-W49');
    await actionsToggle.click();
    assert.equal(await actionsToggle.getAttribute('aria-expanded'),'true');
    assert.equal(await inlineComment.getByRole('textbox').inputValue(),'Commentaire de la première action');
    assert.equal(await desk.page.locator('dialog[open]').count(),0);
    await inlineComment.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await firstAction.getByText('Commentaire de la première action').waitFor();
    await inlineComment.getByRole('img',{name:'controle.png',exact:true}).waitFor();
    assert.equal(commentUploads.length,2);
    await firstAction.getByText('Commentaire du 11/12/2026',{exact:true}).waitFor();
    await inlineComment.getByText('Commentaire de la première action').click();
    await inlineComment.getByRole('button',{name:'Retirer montage.png'}).click();
    await inlineComment.getByRole('textbox',{name:'Commentaire de l’action 1'}).fill('Brouillon annulé');
    await inlineComment.getByRole('button',{name:'Annuler',exact:true}).click();
    assert(await inlineComment.getByText('Commentaire de la première action').isVisible());
    await inlineComment.getByRole('img',{name:'montage.png',exact:true}).waitFor();
    assert.equal(await actionList.locator(':scope > li').nth(1).locator('time').count(),0);
    assert.equal(await actionSection.getByRole('button',{name:'Modifier les actions',exact:true}).count(),0);
    await firstAction.getByRole('button',{name:'Modifier',exact:true}).click();
    const editActions = desk.page.getByRole('dialog',{name:'Modifier l’action',exact:true});
    assert.equal(await editActions.locator('[name="actionText"]').count(),1);
    assert.equal(await editActions.locator('[name="actionText"]').inputValue(),'Vérifier le montage');
    await editActions.locator('[name="actionText"]').first().fill('Action renommée');
    await editActions.getByRole('combobox',{name:'État de l’action'}).selectOption('done');
    await editActions.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await firstAction.getByText('Action renommée',{exact:false}).waitFor();
    assert.equal(await filterWeek.inputValue(),'2026-W49');
    await filterWeek.selectOption('');
    assert(await firstAction.getByText('Commentaire de la première action').isVisible());
    assert.equal(await planningToggle.getAttribute('aria-expanded'),'false');
    assert(await timeline.isHidden());
    await planningToggle.click();
    await timeline.waitFor();
    await desk.page.getByText('Synchronisé · Administrateur',{exact:true}).waitFor();
    assert.equal(writes.at(-1).data.weeklyTrackingProjects[0].meetings[0].actions[0].completedAt,'2026-12-11T12:45:00.000Z');
    assert.deepEqual(writes.at(-1).data.weeklyTrackingProjects[0].meetings[0].actions[0].commentPhotos.map(photo => photo.name),['montage.png','controle.png']);
    await inlineComment.getByRole('img',{name:'controle.png',exact:true}).waitFor();
    const lateAction = actionList.locator(':scope > li').filter({hasText:'Rattraper le contrôle'});
    await lateAction.getByText('Action retardée',{exact:true}).waitFor();
    await checkStatusBadge(lateAction,'Action retardée');
    await checkStatusBadge(firstAction,'Terminée');
    assert.equal(await firstAction.getByText('Action retardée',{exact:true}).count(),0);
    await lateAction.getByRole('button',{name:'Modifier',exact:true}).click();
    const postpone = editActions.getByRole('combobox',{name:'Décaler à la semaine'});
    const progress = editActions.getByRole('combobox',{name:'État de l’action'});
    assert.equal(await progress.inputValue(),'delayed');
    await postpone.selectOption('2026-W48');
    await editActions.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await editActions.getByRole('alert').getByText(/Le report doit être après/).waitFor();
    await postpone.selectOption('2026-W50');
    await editActions.getByRole('textbox',{name:/Motif du report/}).fill('Pièces indisponibles.');
    await editActions.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await lateAction.getByText('Décalée à : 2026-W50',{exact:true}).waitFor();
    await lateAction.getByText('Fin prévue : 2026-W48',{exact:true}).waitFor();
    await lateAction.getByText('Motif : Pièces indisponibles.',{exact:true}).waitFor();
    assert(await lateAction.locator('.weekly-action-reason').evaluate(reason => {
      const style = getComputedStyle(reason);
      return parseFloat(style.fontSize) >= 15 && style.overflowWrap === 'anywhere' &&
        Number(getComputedStyle(reason.querySelector('b')).fontWeight) >= 700;
    }));
    assert.equal(await lateAction.getByText('Action retardée',{exact:true}).count(),0);
    await filterStatus.selectOption({label:'Reportée'});
    await checkStatusBadge(lateAction,'Reportée');
    await filterStatus.selectOption({label:'Retardée'});
    assert(await lateAction.isHidden());
    await filterStatus.selectOption('');
    await lateAction.getByRole('button',{name:'Modifier',exact:true}).click();
    assert.equal(await progress.inputValue(),'delayed');
    await progress.selectOption('pending');
    assert.equal(await postpone.count(),0);
    assert.equal(await editActions.getByRole('textbox',{name:/Motif du report/}).count(),0);
    await editActions.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await editActions.waitFor({state:'hidden'});
    await lateAction.getByText('Décalée à : 2026-W50',{exact:true}).waitFor();
    await lateAction.getByText('Motif : Pièces indisponibles.',{exact:true}).waitFor();
    await desk.page.clock.setFixedTime(new Date('2026-12-13T23:00:00Z'));
    await desk.page.evaluate(() => dispatchEvent(new Event('focus')));
    await lateAction.getByText('Action retardée',{exact:true}).waitFor();
    await currentColumn.getByText('Cette semaine',{exact:true}).waitFor();
    assert.equal(await currentColumn.innerText(),'2026-W51 Cette semaine');
    assert.equal(await filterWeek.locator('option[value="2026-W51"]').textContent(),'2026-W51 · Cette semaine');
    assert.equal(await filterWeek.locator('option[value="2026-W50"]').textContent(),'2026-W50');
    assert.equal(await timeline.getByRole('columnheader',{name:'2026-W50',exact:true}).getAttribute('data-weekly-current-week'),null);
    await lateAction.getByRole('button',{name:'Modifier',exact:true}).click();
    assert.equal(await postpone.inputValue(),'2026-W50');
    assert.equal(await editActions.getByRole('textbox',{name:/Motif du report/}).inputValue(),'Pièces indisponibles.');
    await editActions.getByRole('combobox',{name:'État de l’action'}).selectOption('failed');
    await editActions.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await lateAction.getByText('Non réalisée',{exact:true}).waitFor();
    await checkStatusBadge(lateAction,'Non réalisée');
    assert.equal(statusColors.size,5);
    await desk.page.getByText('Synchronisé · Administrateur',{exact:true}).waitFor();
    const failedAction = writes.at(-1).data.weeklyTrackingProjects[0].meetings[0].actions.find(action=>action.text==='Rattraper le contrôle');
    assert.equal(failedAction.notCompleted,true);
    assert.equal(failedAction.completed,false);
    assert.equal(failedAction.postponedToWeek,'2026-W50');
    await filterWeek.selectOption('2026-W50');
    await filterStatus.selectOption({label:'Non réalisée'});
    assert.deepEqual(await actionList.locator('li:not([hidden]) > .weekly-action-line > div:first-child > strong').allTextContents(),['Rattraper le contrôle']);
    await filterWeek.selectOption('2026-W48');
    await actionSection.getByRole('status').getByText('Aucune action ne correspond aux filtres.',{exact:true}).waitFor();
    await filterWeek.selectOption('');
    await filterStatus.selectOption('');
    const failedMarker = desk.page.getByRole('region',{name:'Planning des actions',exact:true}).locator('details[data-failed] > summary');
    await failedMarker.filter({hasText:/^2 actions · 1 non réalisée · 1 à faire$/}).waitFor();
    const colorOf = locator => locator.evaluate(node => {
      const style = getComputedStyle(node);
      return [style.backgroundColor,style.color];
    });
    assert.deepEqual(await colorOf(failedMarker),['rgb(169, 31, 31)','rgb(255, 255, 255)']);
    const otherAction = actionList.locator(':scope > li').filter({hasText:'Préparer les pièces'});
    await otherAction.getByRole('button',{name:'Modifier',exact:true}).click();
    await editActions.getByRole('combobox',{name:'Semaine de fin prévue'}).selectOption('2026-W51');
    await editActions.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await failedMarker.filter({hasText:/^1 action · 1 non réalisée$/}).waitFor();
    assert.deepEqual(await colorOf(failedMarker),['rgb(169, 31, 31)','rgb(255, 255, 255)']);
    await desk.page.clock.setFixedTime(new Date('2026-12-11T12:45:00Z'));
    await frequentProblems.getByRole('button',{name:/Ajouter un problème/}).click();
    await newPoint.getByRole('textbox',{name:'Titre du problème',exact:true}).fill('Deuxième problème ouvert : non-conformité de l’interaction entre le tissu et l’outil lorsque la ligne de fabrication redémarre avec la configuration de production habituelle');
    await newPointChoice.selectOption({label:'Opération 20 · Contrôle final'});
    await newPoint.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await flow.getByRole('button',{name:'Ouvrir le point de discussion N° 2'}).click();
    assert.equal(await problemReference.count(),0);
    assert.equal(await nodes.nth(1).getAttribute('data-status'),'issue');
    const secondPoint = problemRow.filter({hasText:'Deuxième problème ouvert'});
    assert.equal(await secondPoint.locator('[data-weekly-toggle-problem]').getAttribute('aria-expanded'),'true');
    await secondPoint.locator('[data-weekly-toggle-problem]').click();
    const firstPoint = problemRow.filter({hasText:'Problème de recette'});
    await firstPoint.locator('[data-weekly-toggle-problem]').click();
    const rects = point => point.locator('.weekly-problem-row-head').evaluate(head => {
      const bounds = selector => head.querySelector(selector).getBoundingClientRect().toJSON();
      const title = head.querySelector('.weekly-problem-title [data-weekly-note-text]');
      return {head:head.getBoundingClientRect().toJSON(),
        identity:bounds('.weekly-problem-identity'), controls:bounds('.weekly-problem-row-controls'),
        title:title.getBoundingClientRect().toJSON(), titleLineHeight:parseFloat(getComputedStyle(title).lineHeight),
        toggle:bounds('.weekly-problem-toggle'), remove:bounds('.weekly-problem-delete')};
    });
    const [shortRow, longRow] = await Promise.all([rects(firstPoint), rects(secondPoint)]);
    assert(longRow.title.height > longRow.titleLineHeight * 1.5);
    assert(longRow.controls.left >= longRow.identity.right);
    assert(Math.abs(longRow.controls.left - shortRow.controls.left) < 1);
    assert(Math.abs(longRow.remove.x - shortRow.remove.x) < 1);
    if (process.env.TM_DISCUSSION_LAYOUT_SAMPLE) await secondPoint.screenshot({path:process.env.TM_DISCUSSION_LAYOUT_SAMPLE+'-desktop.png'});
    await desk.page.setViewportSize({width:390,height:844});
    const narrowRow = await rects(secondPoint);
    assert(narrowRow.controls.top >= narrowRow.identity.bottom);
    assert(narrowRow.toggle.right <= narrowRow.head.right + 1);
    assert(narrowRow.remove.right <= narrowRow.head.right + 1);
    if (process.env.TM_DISCUSSION_LAYOUT_SAMPLE) await secondPoint.screenshot({path:process.env.TM_DISCUSSION_LAYOUT_SAMPLE+'-narrow.png'});
    await desk.page.setViewportSize({width:1366,height:900});
    await actionSection.getByRole('button',{name:/Ajouter une action/}).click();
    const newActionRow = desk.page.getByRole('dialog',{name:'Ajouter une action',exact:true});
    assert.equal(await newActionRow.getByRole('combobox',{name:'Décaler à la semaine'}).count(),0);
    assert.equal(await newActionRow.getByRole('textbox',{name:/Motif du report/}).count(),0);
    const newProgress = newActionRow.getByRole('combobox',{name:'État de l’action'});
    assert.equal(await newProgress.inputValue(),'pending');
    await newProgress.selectOption({label:'Action retardée'});
    await newActionRow.getByRole('combobox',{name:'Décaler à la semaine'}).waitFor();
    await newActionRow.getByRole('textbox',{name:/Motif du report/}).waitFor();
    await newProgress.selectOption('failed');
    assert.equal(await newActionRow.getByRole('combobox',{name:'Décaler à la semaine'}).count(),0);
    await newProgress.selectOption('delayed');
    await newActionRow.getByRole('textbox',{name:'Action',exact:true}).fill('Préparer la vérification finale');
    const discussion = newActionRow.getByRole('combobox',{name:'Point de discussion associé'});
    const secondDiscussionKey = await discussion.getByRole('option',{name:/N° 2 · Deuxième problème ouvert/}).getAttribute('value');
    await discussion.selectOption(secondDiscussionKey);
    const actionStart = newActionRow.getByRole('combobox',{name:'Semaine de début prévue'});
    const actionEnd = newActionRow.getByRole('combobox',{name:'Semaine de fin prévue'});
    await actionStart.selectOption('2026-W51');
    await actionEnd.selectOption('2026-W50');
    await newActionRow.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await newActionRow.getByRole('alert').getByText(/La semaine de fin ne peut pas précéder/).waitFor();
    await actionEnd.selectOption('2026-W52');
    await newActionRow.getByRole('button',{name:'Enregistrer',exact:true}).click();
    const plannedAction = actionList.locator(':scope > li').filter({hasText:'Préparer la vérification finale'});
    await plannedAction.getByText('Début prévu : 2026-W51',{exact:true}).waitFor();
    await plannedAction.getByText('Fin prévue : 2026-W52',{exact:true}).waitFor();
    await plannedAction.getByText('Action retardée',{exact:true}).waitFor();
    await plannedAction.getByRole('button',{name:/Deuxième problème ouvert/}).click();
    assert.equal(await secondPoint.locator('[data-weekly-toggle-problem]').getAttribute('aria-expanded'),'true');
    await secondPoint.locator('[data-weekly-toggle-problem]').click();
    const deletePoint = secondPoint.getByRole('button',{name:'Supprimer',exact:true});
    assert(await deletePoint.isVisible());
    const [deletePrompt] = await Promise.all([
      desk.page.waitForEvent('dialog').then(async prompt => {
        const message = prompt.message();
        await prompt.dismiss();
        return message;
      }),
      deletePoint.click(),
    ]);
    assert.match(deletePrompt,/Deuxième problème ouvert/);
    assert(await secondPoint.isVisible());
    await Promise.all([
      desk.page.waitForEvent('dialog').then(prompt => prompt.accept()),
      deletePoint.click(),
    ]);
    await secondPoint.waitFor({state:'detached'});
    await problemRow.getByText('Problème de recette',{exact:true}).waitFor();
    await nodes.nth(1).getByText('Sans problème',{exact:true}).waitFor();
    assert.equal(await flow.getByRole('button',{name:'Ouvrir le point de discussion N° 2'}).count(),0);
    await desk.page.getByText('Synchronisé · Administrateur',{exact:true}).waitFor();
    const savedMeeting = writes.at(-1).data.weeklyTrackingProjects[0].meetings[0];
    assert.equal(savedMeeting.id,'CR-TEST');
    assert.equal(savedMeeting.additionalProblems.length,0);
    await plannedAction.getByText('Point de discussion : Non associé',{exact:true}).waitFor();
    assert.equal(savedMeeting.unlinkedActions[0].startWeek,'2026-W51');
    assert.equal(savedMeeting.unlinkedActions[0].targetWeek,'2026-W52');
    assert.equal(savedMeeting.unlinkedActions[0].delayed,true);
    const deleteAction = plannedAction.getByRole('button',{name:'Supprimer',exact:true});
    const [actionPrompt] = await Promise.all([desk.page.waitForEvent('dialog').then(async prompt => {
      const message = prompt.message();
      await prompt.dismiss();
      return message;
    }), deleteAction.click()]);
    assert.match(actionPrompt,/Préparer la vérification finale/);
    assert(await plannedAction.isVisible());
    await Promise.all([desk.page.waitForEvent('dialog').then(prompt => prompt.accept()),deleteAction.click()]);
    await plannedAction.waitFor({state:'detached'});
    await desk.page.getByText('Synchronisé · Administrateur',{exact:true}).waitFor();
    const afterActionDelete = writes.at(-1).data.weeklyTrackingProjects[0].meetings[0];
    assert.deepEqual(afterActionDelete.unlinkedActions,[]);
    assert.deepEqual(afterActionDelete.actions,savedMeeting.actions);
    const summary = desk.page.getByRole('region',{name:'Conclusion',exact:true});
    await sectionToggle(desk.page,'conclusion').click();
    await summary.getByRole('button',{name:'Rédiger la conclusion'}).click();
    const summaryEditor = desk.page.getByRole('dialog',{name:'Conclusion du projet'});
    const summaryField = summaryEditor.getByRole('textbox',{name:'Bilan du projet'});
    const summaryText = 'Bilan de recette <test>\nValidation en cours.';
    await summaryField.fill(summaryText);
    await summaryEditor.getByRole('button',{name:'Enregistrer'}).click();
    await summary.getByText('Dernière modification : 11/12/2026 à 13:45',{exact:true}).waitFor();
    await desk.page.getByText('Synchronisé · Administrateur',{exact:true}).waitFor();
    const savedSubject = writes.at(-1).data.weeklyTrackingProjects[0];
    assert.equal(savedSubject.projectConclusion.text,summaryText);
    assert.deepEqual(savedSubject.meetings[0],afterActionDelete);
    await summary.getByRole('button',{name:'Modifier la conclusion'}).click();
    assert.equal(await summaryField.inputValue(),summaryText);
    await summaryField.fill('Modification annulée');
    await summaryEditor.getByRole('button',{name:'Annuler'}).click();
    assert.equal(await summary.locator('.weekly-project-conclusion').textContent(),summaryText);
    await desk.page.locator('[data-weekly-back-meetings]').click();
    await desk.page.getByRole('button',{name:'Sujet de recette',exact:true}).click();
    await checkSubjectCollapsed(desk.page);
    await sectionToggle(desk.page,'conclusion').click();
    assert.equal(await summary.locator('.weekly-project-conclusion').textContent(),summaryText);
    const previousOrders = [...referenceOrders];
    await sectionToggle(desk.page,'production').click();
    await production.getByRole('button',{name:'Modifier les exigences',exact:true}).click();
    await Promise.all([desk.page.waitForEvent('dialog').then(prompt => prompt.accept()), targetsEditor.getByRole('button',{name:'Supprimer la commande REF-A'}).click()]);
    await targetsEditor.locator('[data-delete-plan]').waitFor({state:'detached'});
    await targetsEditor.getByRole('button',{name:'Annuler'}).click();
    for (const reopen of [false,true]) {
      if (reopen) {
        await desk.page.locator('[data-weekly-back-meetings]').click();
        await desk.page.getByRole('button',{name:'Sujet de recette',exact:true}).click();
        await sectionToggle(desk.page,'production').click();
      }
      await orders.getByText('Aucun objectif de production défini.').waitFor();
      assert.equal(await orders.locator('progress').count(),0);
      assert.equal(await goals.innerHTML(),'');
      assert.equal(await desk.page.locator('.weekly-production-deadline-marker').count(),0);
      assert(await productionHistory.locator('tbody tr').count() > 0);
    }
    referenceOrders = previousOrders;
    await desk.page.getByRole('button',{name:/Fiche et historique du sujet/}).click();
    await sectionToggle(desk.page,'meetings').waitFor();
    assert.equal(await desk.page.locator('[data-weekly-toggle-meeting-section]').last().getAttribute('data-weekly-toggle-meeting-section'),'conclusion');
    assert.equal(await summary.locator('.weekly-project-conclusion').textContent(),summaryText);
    await desk.page.locator('[data-weekly-back]').click();
    await desk.page.locator('#mainAddBtn').click();
    const newSubject = desk.page.locator('form:visible').filter({has:desk.page.locator('[name="createdOn"]')});
    await newSubject.locator('[name="name"]').fill('Nouveau sujet sans réunion');
    await newSubject.locator('[name="perimeter"]').selectOption('creil');
    await newSubject.locator('[name="projectType"]').selectOption('mould');
    const sets = newSubject.getByRole('group',{name:'Jeux de pose associés'});
    const moulds = newSubject.getByRole('group',{name:'Moules associés'});
    assert.equal(await moulds.locator('[value="JP-TEST"]').count(),0);
    assert.equal(await sets.locator('[value="MJ-TEST"]').count(),0);
    await sets.getByRole('searchbox').fill('JP-TEST');
    await sets.locator('[value="JP-TEST"]').check();
    await moulds.locator('[value="MJ-TEST"]').check();
    await newSubject.getByRole('button',{name:'Enregistrer',exact:true}).click();
    await checkSubjectCollapsed(desk.page, false);
    await sectionToggle(desk.page,'relations').click();
    await desk.page.locator('.weekly-relations [data-mould-link="JP-TEST"]').waitFor();
    await desk.page.locator('[data-weekly-back-meetings]').click();
    await desk.page.getByRole('button',{name:'Nouveau sujet sans réunion',exact:true}).click();
    await checkSubjectCollapsed(desk.page, false);
    await desk.page.locator('[data-weekly-history]').click();
    for (const [before, after] of [['mould','other'],['other','production']]) {
      await desk.page.locator('.weekly-project-heading [data-weekly-edit]').click();
      const type = newSubject.locator('[name="projectType"]');
      assert.equal(await type.inputValue(), before);
      assert(await sets.locator('[value="JP-TEST"]').isChecked());
      assert(await moulds.locator('[value="MJ-TEST"]').isChecked());
      await type.selectOption(after);
      await newSubject.getByRole('button',{name:'Enregistrer',exact:true}).click();
      assert.equal(await sectionToggle(desk.page,'production').count(), after === 'production' ? 1 : 0);
    }
    await desk.page.locator('[data-weekly-back]').click();
    await desk.page.getByRole('button',{name:'Nouveau sujet sans réunion',exact:true}).click();
    await checkSubjectCollapsed(desk.page);
    await sectionToggle(desk.page,'problems').click();
    await desk.page.locator('[data-weekly-add-problem]').click();
    await desk.page.locator('input[name="issues"]').fill('Premier problème de recette');
    await desk.page.locator('form:visible').filter({has:desk.page.locator('input[name="issues"]')}).getByRole('button',{name:'Enregistrer',exact:true}).click();
    await desk.page.getByText('Premier problème de recette',{exact:true}).first().waitFor();
    await desk.context.close();

    const phone = await open(browser,'admin',devices['iPhone 13']);
    const p = phone.page;
    await p.locator('#authBackdrop').waitFor({state:'hidden'});
    const nav = p.getByRole('navigation',{name:'Navigation mobile'});
    assert(await nav.isVisible());
    assert.deepEqual(await nav.locator('button > span:last-child').allTextContents(), ['Accueil','Chat','Actions','Pièces','Moules','Plus']);
    assert(!(await p.locator('.sidebar').isVisible()));
    const overview = p.locator('.tm-personal-overview');
    await overview.getByRole('heading',{name:'Test Mobile',exact:true}).waitFor();
    const phoneLegend = p.getByRole('list',{name:'Légende des couleurs du planning'});
    await phoneLegend.waitFor();
    assert(await phoneLegend.evaluate(list => [...list.children].every(item =>
      item.getBoundingClientRect().right <= document.documentElement.clientWidth)));
    assert(await p.getByRole('link',{name:/Ouvrir le lien d’installation/}).isVisible());
    for (const title of ['Mes fabrications', 'Mes réparations', 'Mes achats', 'Mes mémos']) {
      assert(await p.getByRole('heading',{name:title,exact:true,includeHidden:true}).isHidden());
    }
    assert.equal(await overview.evaluate(el => el === document.querySelector('#content').firstElementChild), true);
    // Two actual completions (one crosses the Paris ISO week boundary) plus one legacy record.
    for (const [key, count] of [['projects','1'], ['current','1'], ['done','3'], ['next','1']]) {
      assert.equal(await overview.locator(`[data-personal-count="${key}"] dd`).evaluate(el => el.firstChild.textContent), count);
    }
    assert(await overview.getByRole('button',{name:/Rattraper le contrôle/}).isVisible());
    assert.equal(await overview.getByText('Ancienne action terminée').count(),0);
    assert.equal(await overview.getByText('Tâche du collègue').count(),0);
    await p.waitForFunction(() => navigator.serviceWorker.controller);
    assert.deepEqual(await p.evaluate(() => caches.keys()), []);
    assert(reads.some(value => value === 'no-cache'));
    for (const [label, view] of [['Conversations','messages'],['Suivi hebdomadaire et planning des actions','reports'],['Catalogue de pièces','parts'],['Parc de moules','moulds']]) {
      const tab = nav.getByRole('button',{name:label,exact:true});
      await tap(p, tab);
      await p.waitForFunction(expected => document.documentElement.dataset.tmView === expected, view);
      assert.equal(await tab.getAttribute('aria-current'),'page');
      if (view === 'messages') {
        const peer = p.getByRole('button',{name:'Collègue de recette',exact:true});
        await peer.waitFor();
        assert(!(await p.locator('.chat-thread').isVisible()));
        await peer.click();
        assert(!(await p.locator('.chat-sidebar').isVisible()));
        await p.locator('[data-chat-name]').getByText('Collègue de recette',{exact:true}).waitFor();
        await p.locator('#chatBody').fill('Brouillon de recette');
        await p.getByRole('button',{name:'Retour aux contacts'}).click();
        await peer.waitFor();
        assert(!(await p.locator('.chat-thread').isVisible()));
        await peer.click();
        assert.equal(await p.locator('#chatBody').inputValue(), 'Brouillon de recette');
        await p.locator('#chatBody').fill('');
        await p.getByRole('button',{name:'Retour aux contacts'}).click();
      }
      if (view === 'reports') {
        await p.locator('.weekly-subject-table th', {hasText:'Dernière mise à jour'}).waitFor({state:'attached'});
        await p.getByRole('button',{name:/Modifier la date de réunion de Sujet de recette/}).click();
        const meetingDate = p.getByRole('dialog',{name:/Modifier la date de réunion/});
        assert.equal(await meetingDate.locator('[name="date"]').inputValue(), '2026-12-04');
        await meetingDate.getByRole('button',{name:'Annuler',exact:true}).click();
        await p.getByRole('button',{name:'Sujet de recette',exact:true}).click();
        await checkSubjectCollapsed(p);
        await tapSectionToggle(sectionToggle(p,'production'));
        const mobileProblems = p.getByRole('region',{name:'Problèmes fréquents',exact:true});
        const mobileProduction = p.getByRole('region',{name:'Production',exact:true});
        await mobileProduction.getByRole('table',{name:'Historique des relevés de production'}).getByText('PROD-TEST',{exact:true}).waitFor();
        await mobileProduction.getByRole('progressbar',{name:'Production · REF-A'}).waitFor();
        assert(await mobileProduction.evaluate(section => section.querySelector('[data-weekly-production-history]').getBoundingClientRect().right <= document.documentElement.clientWidth));
        const mobileFlow = p.getByRole('region',{name:'Schéma cinématique',exact:true});
        const mobileFlowToggle = mobileFlow.locator('[data-weekly-toggle-meeting-section="flow"]');
        assert(await mobileFlow.getByText('Aucune opération définie.').isHidden());
        await tapSectionToggle(mobileFlowToggle);
        await mobileFlow.getByText('Aucune opération définie.').waitFor();
        await tapSectionToggle(sectionToggle(p,'problems'));
        await mobileProblems.getByRole('button',{name:'Modifier',exact:true}).click();
        const mobileProblemEditor = p.getByRole('dialog',{name:'Modifier le problème'});
        assert.equal(await mobileProblemEditor.getByRole('textbox',{name:'Titre du problème',exact:true}).inputValue(),'Problème de recette');
        assert.equal(await mobileProblemEditor.locator(excludedProblemFields).count(),0);
        await mobileProblemEditor.getByRole('button',{name:'Annuler',exact:true}).click();
        await tapSectionToggle(sectionToggle(p,'problems'));
        const mobilePlanning = p.getByRole('region',{name:'Planning des actions',exact:true});
        const mobileActions = p.getByRole('region',{name:'Actions et acteurs',exact:true});
        const mobilePlanningToggle = mobilePlanning.locator('[data-weekly-toggle-meeting-section]');
        const mobileActionsToggle = mobileActions.locator('[data-weekly-toggle-meeting-section]');
        await tapSectionToggle(mobileActionsToggle);
        await tapSectionToggle(mobilePlanningToggle);
        await tapSectionToggle(mobilePlanningToggle);
        assert(await mobilePlanning.getByRole('table').isHidden());
        assert(await mobileActions.getByRole('list').isVisible());
        await tapSectionToggle(mobileActionsToggle);
        await tapSectionToggle(mobilePlanningToggle);
        assert(await mobilePlanning.getByRole('table').isVisible());
        assert.equal(await mobilePlanning.locator('th[aria-current="date"]').innerText(),'2026-W49 Cette semaine');
        assert(await mobileActions.getByRole('list').isHidden());
        await tapSectionToggle(mobileActionsToggle);
        const mobileWeek = mobileActions.getByRole('combobox',{name:'Semaine',exact:true});
        await mobileWeek.selectOption({label:'2026-W49 · Cette semaine'});
        assert.equal(await mobileWeek.getAttribute('data-weekly-current-selection'),'');
        await mobileWeek.selectOption('');
        const mobileStatus = mobileActions.getByRole('combobox',{name:'État',exact:true});
        await mobileStatus.selectOption({label:'Terminée'});
        assert(await mobileActions.getByText('Essai terminé',{exact:true}).isVisible());
        assert(await mobileActions.getByText('Vérifier le montage',{exact:true}).isHidden());
        await mobileStatus.selectOption('');
        assert(await mobileActions.locator('.weekly-action-list').evaluate(list =>
          [...list.querySelectorAll('.weekly-action-state')].every(badge =>
            badge.getBoundingClientRect().right <= list.getBoundingClientRect().right + 1)));
        await p.locator('.weekly-timeline-marker summary[aria-label*="Test Mobile · 2026-W49"]').click();
        await p.locator('.weekly-timeline-tasks').getByText(/Vérifier le montage/).waitFor();
        await p.locator('.weekly-timeline-tasks:visible [data-weekly-jump-problem]').first().click();
        assert.equal(await sectionToggle(p,'problems').getAttribute('aria-expanded'),'true');
        await p.waitForFunction(() => !!document.querySelector('[data-weekly-problem]:not([data-collapsed])'));
        const description = p.locator('[data-weekly-problem]:not([data-collapsed]) td[data-weekly-note="description"]');
        assert.equal(await description.locator('input[type="file"]').count(), 0);
        assert.equal(await description.getByRole('textbox').count(), 0);
        await description.locator('[data-weekly-note-text]').click();
        const editDialog = p.getByRole('dialog',{name:'Modifier · Description'});
        const editor = editDialog.getByRole('textbox',{name:'Description'});
        await editor.fill('Texte non enregistré');
        assert.equal(await description.getByRole('textbox').count(), 0);
        assert(await editor.evaluate(field => {
          const clipboardData = new DataTransfer();
          clipboardData.setData('text/plain','Texte');
          return field.dispatchEvent(new ClipboardEvent('paste',{clipboardData,bubbles:true,cancelable:true}));
        }));
        const image = Array.from(await fs.readFile(path.join(root,'pwa-icons','icon-192.png')));
        const paste = () => editor.evaluate((field, bytes) => {
          const clipboardData = new DataTransfer();
          clipboardData.items.add(new File([Uint8Array.from(bytes)],'capture.png',{type:'image/png'}));
          return !field.dispatchEvent(new ClipboardEvent('paste',{clipboardData,bubbles:true,cancelable:true}));
        }, image);
        assert(await paste());
        await editDialog.getByText('capture.png',{exact:true}).waitFor();
        await editDialog.getByRole('button',{name:'Annuler',exact:true}).click();
        assert.equal(await description.getByLabel('Ouvrir capture.png').count(), 0);
        assert(!(await description.textContent()).includes('Texte non enregistré'));
        await description.locator('[data-weekly-note-text]').click();
        await editor.fill('Texte enregistré');
        assert(await paste());
        await editDialog.getByRole('button',{name:'Enregistrer',exact:true}).click();
        await editDialog.waitFor({state:'hidden'});
        await description.getByLabel('Ouvrir capture.png').waitFor();
        await description.getByText('Texte enregistré',{exact:true}).waitFor();
        assert(await description.getByLabel('Télécharger document.pdf').isVisible());
        const title = p.locator('.weekly-problem-title[data-weekly-note="issues"]');
        const titleDialog = p.getByRole('dialog',{name:'Modifier · Titre du problème'});
        await title.click();
        const titleInput = titleDialog.getByRole('textbox',{name:'Titre du problème'});
        assert.equal(await titleInput.inputValue(), 'Problème de recette');
        await titleInput.fill('Titre annulé');
        await titleDialog.getByRole('button',{name:'Annuler',exact:true}).click();
        assert.equal(await title.textContent(), 'Problème de recette');
        await title.click();
        await titleInput.fill('Nouveau titre de recette');
        await titleDialog.getByRole('button',{name:'Enregistrer',exact:true}).click();
        await title.getByText('Nouveau titre de recette',{exact:true}).waitFor();
      }
    }
    for (const [label, view] of [['Projets de développement','projects'],['Achats','purchases'],['Pannes et réparations','repairs']]) {
      await tap(p, nav.getByRole('button',{name:'Plus',exact:true}));
      const menu = p.getByRole('region',{name:'Autres raccourcis'});
      assert.equal(await menu.getByRole('button',{name:'Conversations',exact:true}).count(), 0);
      await menu.getByRole('button',{name:label,exact:true}).click();
      await p.waitForFunction(expected => document.documentElement.dataset.tmView === expected, view);
      assert(await menu.isHidden());
    }
    await p.locator('table.tm-mobile-card-table').first().waitFor();
    assert(await p.locator('table.tm-mobile-card-table td[data-tm-column]').count());
    await p.locator('[data-edit][data-type="repairs"]').first().click();
    await p.getByRole('button',{name:'Prendre une photo'}).first().waitFor();
    const camera = p.locator('#repairPhotosInput + .tm-camera-control [capture="environment"]');
    await camera.setInputFiles({name:'recette.png',mimeType:'image/png',buffer:await fs.readFile(path.join(root,'pwa-icons/icon-192.png'))});
    await p.waitForFunction(() => document.querySelector('#entityForm')._selectedRepairFiles?.length === 1);
    await p.locator('#closeModal').click();
    await nav.getByRole('button',{name:'Plus',exact:true}).click();
    await p.getByRole('button',{name:'Installer ToolManager',exact:true}).click();
    await p.getByText(/Dans Safari/).waitFor();
    await tap(p, nav.getByRole('button',{name:'Conversations',exact:true}));
    await p.waitForFunction(() => document.documentElement.dataset.tmView === 'messages');
    assert(await p.evaluate(() => ToolManagerBusinessStorage.volatile));
    // Login rehydration also runs the purchase and project journal listeners.
    await p.evaluate(payload => dispatchEvent(new CustomEvent('moldflow-cloud-ready',{detail:payload})), fixture);
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('mouldOpsDataFr')).projects[0].id), 'HISTORIQUE');
    assert(await p.evaluate(() => Boolean(localStorage.getItem('toolmanagerSession'))));
    await p.evaluate(async () => {
      window.tus = {Upload: class {
        constructor(file, options) {
          if (options.storeFingerprintForResuming !== false) throw new Error('Résumés persistants activés');
          this.options = options;
        }
        findPreviousUploads() { throw new Error('Lecture des anciens téléchargements'); }
        start() { this.options.onSuccess(); }
      }};
      await MoldCloud.uploadAchatAttachment('CG-TEST',new File([new Uint8Array(7 * 1024 * 1024)],'recette.pdf'));
    });
    writes = [];
    failWrite = true;
    await p.evaluate(payload => MoldCloud.push(payload), fixture);
    await p.getByText(/gardez la page ouverte ou exportez/).waitFor();
    assert.equal(writes.length, 1);
    assert(!(await p.evaluate(() => Object.keys(localStorage).some(key => key.startsWith('toolmanagerPending:')))));
    assert(await p.evaluate(() => Array.from({length:ToolManagerBusinessStorage.length}, (_, i) => ToolManagerBusinessStorage.key(i)).some(key => key.startsWith('toolmanagerPending:'))));
    failWrite = false;
    await p.evaluate(() => dispatchEvent(new Event('online')));
    await p.getByText('Synchronisé · Administrateur',{exact:true}).waitFor();
    assert.equal(writes.length, 2);
    assert.deepEqual(phone.errors, []);
    await checkUpdate(p, true);
    await phone.context.close();

    fixture.weeklyTrackingProjects[0].meetings[0].actions[0].commentPhotos = [{path:'action-test/photo.png',name:'photo.png'}];
    const android = await open(browser,'viewer',devices['Pixel 7']);
    await android.page.locator('#authBackdrop').waitFor({state:'hidden'});
    assert.equal(await android.page.evaluate(() => MoldCloud.getRole()), 'viewer');
    await android.page.getByRole('navigation',{name:'Navigation mobile'}).getByRole('button',{name:'Suivi hebdomadaire et planning des actions',exact:true}).click();
    await android.page.getByRole('button',{name:'Sujet de recette',exact:true}).click();
    await checkSubjectCollapsed(android.page);
    await tapSectionToggle(sectionToggle(android.page,'actions'));
    const mobileActionWeek = android.page.locator('[data-weekly-action-filter="week"]');
    assert.equal(await mobileActionWeek.inputValue(),'2026-W49');
    await mobileActionWeek.selectOption('');
    const viewerComment = android.page.locator('.weekly-action-comment').first();
    await viewerComment.getByRole('img',{name:'photo.png',exact:true}).waitFor();
    assert.equal(await viewerComment.getByRole('button').count(),0);
    assert.equal(await android.page.locator('[data-weekly-progress="5"]').count(),0);
    await android.page.locator('[data-weekly-progress="0"]').click();
    const progressDialog = android.page.getByRole('dialog',{name:'Mettre à jour mon action'});
    const memberWeek = progressDialog.locator('[name=reportWeek]');
    assert(await memberWeek.isHidden());
    await progressDialog.locator('[name=done]').selectOption('report');
    await memberWeek.selectOption('2026-W51');
    await progressDialog.locator('[name=reason]').fill('Pièce manquante');
    await progressDialog.getByRole('button',{name:'Enregistrer'}).click();
    await mobileActionWeek.selectOption('2026-W49');
    await android.page.locator('[data-weekly-moved-out] [data-report-again="0"]').click();
    assert.equal(await memberWeek.inputValue(),'2026-W51');
    await memberWeek.selectOption('2026-W52');
    await progressDialog.getByRole('button',{name:'Enregistrer'}).click();
    await mobileActionWeek.selectOption('');
    await android.page.locator('[data-weekly-progress="0"]').click();
    assert.equal(await memberWeek.inputValue(),'2026-W52');
    await progressDialog.locator('[name=done]').selectOption('failed');
    assert(await memberWeek.isHidden());
    await progressDialog.getByRole('button',{name:'Enregistrer'}).click();
    await android.page.locator('[data-weekly-progress="0"]').click();
    assert.equal(await progressDialog.locator('[name=done]').inputValue(),'failed');
    await progressDialog.locator('[name=done]').selectOption('yes');
    await progressDialog.locator('[name=note]').fill('Montage terminé');
    await progressDialog.getByRole('button',{name:'Enregistrer'}).click();
    await viewerComment.getByText('Montage terminé').waitFor();
    await viewerComment.getByRole('img',{name:'photo.png',exact:true}).waitFor();
    await android.page.locator('[data-weekly-action-status="done"] [data-weekly-progress="0"]').waitFor();
    await tapSectionToggle(sectionToggle(android.page,'conclusion'));
    await android.page.getByText('Aucune conclusion rédigée pour ce projet.').waitFor();
    assert.equal(await android.page.locator('[data-weekly-edit-conclusion]').count(),0);
    await tapSectionToggle(sectionToggle(android.page,'production'));
    await android.page.locator('[data-weekly-edit-requirements]').click();
    const pilotEditor = android.page.getByRole('dialog',{name:'Modifier les exigences'});
    assert.equal(await pilotEditor.locator('[data-delete-plan]').count(),0);
    await pilotEditor.locator('[name=planQty]').first().fill('1251');
    await pilotEditor.getByRole('button',{name:'Enregistrer'}).click();
    await android.page.locator('.weekly-goals').getByText(/1\s251 pièces/).waitFor();
    const readOnlyJournal = android.page.getByRole('region',{name:'Journal du projet'});
    await readOnlyJournal.waitFor();
    await checkJournalPosition(readOnlyJournal);
    const readOnlyOrders = android.page.getByRole('region',{name:'Avancement de la production',exact:true});
    await readOnlyOrders.getByText('REF-A',{exact:true}).waitFor();
    await readOnlyOrders.getByText('999 pièces',{exact:true}).waitFor();
    await readOnlyOrders.getByText('79,9 %',{exact:true}).waitFor();
    await android.page.locator('[data-weekly-edit-production]').click();
    const mobileReading = android.page.getByRole('dialog',{name:'Ajouter un relevé de production'});
    assert.equal(await mobileReading.getByRole('combobox',{name:'Référence'}).inputValue(),'REF-A');
    await mobileReading.getByRole('button',{name:'Annuler'}).click();
    await android.page.getByRole('region',{name:'Relevés de production',exact:true}).getByText('PROD-TEST',{exact:true}).waitFor();
    assert.equal(await readOnlyOrders.getByText('PROD-TEST',{exact:true}).count(),1);
    assert.equal(await readOnlyOrders.getByRole('button').count(),0);
    assert(await readOnlyJournal.getByRole('button',{name:/Ajouter une entrée/}).isHidden());
    const readOnlyJournalToggle = readOnlyJournal.locator('[data-weekly-toggle-meeting-section="journal"]');
    assert(await readOnlyJournal.getByText('Aucune entrée dans le journal.').isHidden());
    await tapSectionToggle(readOnlyJournalToggle);
    const priorWrites = writes.length;
    await readOnlyJournal.getByText('Essai atelier mis à jour.',{exact:true}).waitFor();
    assert.equal(await readOnlyJournal.locator('[data-weekly-edit-journal]').count(),0);
    await readOnlyJournal.getByRole('button',{name:/Ajouter une entrée/}).click();
    await android.page.locator('#weekly-journal-text').fill('Note du pilote');
    await android.page.getByRole('dialog').getByRole('button',{name:'Enregistrer'}).click();
    await readOnlyJournal.getByText('Note du pilote').waitFor();
    await readOnlyJournal.getByRole('button',{name:'Modifier l’entrée',exact:true}).click();
    await android.page.locator('#weekly-journal-text').fill('Modification par le pilote');
    await android.page.getByRole('dialog').getByRole('button',{name:'Enregistrer'}).click();
    await readOnlyJournal.getByText('Modification par le pilote').waitFor();
    assert.equal(journalRows[0].photos.length,2);
    assert.equal(journalRows[0].text,'Essai atelier mis à jour.');
    assert.equal(journalRows[1].text,'Modification par le pilote');
    assert.equal(writes.length,priorWrites);
    await android.page.getByRole('navigation',{name:'Navigation mobile'}).getByRole('button',{name:'Plus',exact:true}).click();
    await android.page.getByRole('region',{name:'Autres raccourcis'}).getByRole('button',{name:'Projets de développement'}).click();
    assert(!(await android.page.locator('#mainAddBtn').isVisible()));
    const before = writes.length;
    await android.page.evaluate(payload => MoldCloud.push(payload), fixture);
    assert.equal(writes.length,before);
    await android.page.setViewportSize({width:850,height:412});
    assert(await android.page.getByRole('navigation',{name:'Navigation mobile'}).isVisible());
    await android.page.setViewportSize({width:412,height:850});
    await checkUpdate(android.page);
    await android.context.close();

    failRead = true;
    const offline = await open(browser,'admin',devices['Pixel 7']);
    await offline.page.getByText('Données indisponibles. Vérifiez la connexion puis réessayez.',{exact:true}).waitFor();
    assert(await offline.page.locator('#authBackdrop').isVisible());
    assert.equal(writes.length,before);
    assert.deepEqual(desk.errors, []);
    console.log('OK: bureau, mobile iPhone/Android simulés, navigation, photo, lecture seule et synchronisation sans cache métier.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => server.close());
