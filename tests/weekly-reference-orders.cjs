// Isolated PostgreSQL check; @electric-sql/pglite is a test-only dependency.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {PGlite} = require('@electric-sql/pglite');

(async () => {
  const db = new PGlite();
  const schema = name => fs.readFile(path.join(__dirname, '..', name), 'utf8');
  const uid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const authenticate = async n => {
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid(n)]);
    await db.exec('set role authenticated');
  };
  const write = async (project, {id = null, updated_at = null, reference = 'REF A', quantity = 50, remove = false} = {}) => {
    const result = await db.query(`select public.toolmanager_write_weekly_reference_order($1,$2,$3,$4,$5,$6,$7,$8) as saved`,
      [project,id,updated_at,reference,quantity,'2027-01-20','Emballer séparément.',remove]);
    return result.rows[0].saved;
  };
  const rows = async () => (await db.query('select * from public.toolmanager_weekly_reference_orders')).rows;
  try {
    await db.exec(`create role anon; create role authenticated;
      create schema auth;
      create table auth.users (id uuid primary key, email text, created_at timestamptz not null default now());
      create function auth.uid() returns uuid language sql stable as $auth$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $auth$;
      grant usage on schema auth to authenticated;`);
    await db.exec(await schema('supabase-schema.sql'));
    await db.exec(await schema('weekly-project-requirements.sql'));
    const migration = await schema('weekly-reference-orders.sql');
    await db.exec(migration);
    await db.exec(migration);
    for (const [n,name,role,active] of [[1,'Admin','admin',true],[2,'Chef Alpha','viewer',true],[3,'Lecteur','viewer',true],[4,'Inactif','viewer',false]]) {
      await db.query('insert into auth.users(id) values ($1)', [uid(n)]);
      await db.query('insert into public.toolmanager_members(user_id,display_name,role,active) values ($1,$2,$3,$4)', [uid(n),name,role,active]);
    }
    await db.query('update public.toolmanager_state set data = $1 where workspace_key = $2',
      [JSON.stringify({weeklyTrackingProjects:[{id:'P1',projectLead:'Chef Alpha'},{id:'P2',projectLead:'Autre chef'}]}),'expedit']);
    await db.exec(`update public.toolmanager_state set data = jsonb_set(data,'{weeklyTrackingProjects,0,journalEntries}',
      '[{"id":"old","date":"2026-12-10","text":"Note","author":"Admin","photos":[{"path":"photo"}]}]') where workspace_key='expedit'`);
    const journal = await schema('weekly-journal.sql');
    await db.exec(journal);
    await db.exec(journal);
    const addNote = () => db.exec("insert into public.toolmanager_weekly_journal(project_id,id,date,text) values ('P1','new',current_date,'Note')");
    const updateNote = () => db.query("update public.toolmanager_weekly_journal set text='Correction' where id='old' returning author,photos");
    await authenticate(3);
    await assert.rejects(addNote, {code:'42501'});
    assert.equal((await updateNote()).rows.length,0);
    await authenticate(2);
    await addNote();
    assert.deepEqual((await updateNote()).rows,[{author:'Admin',photos:[{path:'photo'}]}]);
    await assert.rejects(db.exec("update public.toolmanager_weekly_journal set photos='[]'"),{code:'42501'});
    await assert.rejects(db.exec("update public.toolmanager_weekly_journal set project_id='P2'"),{code:'42501'});
    await db.exec('reset role');
    await db.exec("update public.toolmanager_members set display_name='Chef Alpha' where display_name='Lecteur'");
    await authenticate(2);
    assert.equal((await updateNote()).rows.length,0);
    await db.exec('reset role');
    await db.query("update public.toolmanager_members set display_name='Lecteur' where user_id=$1",[uid(3)]);
    await db.exec(`insert into public.toolmanager_weekly_requirements(project_id, project_amount_cents) values ('P1', 12345)`);

    await db.exec('set role anon');
    await assert.rejects(rows, {code:'42501'});
    await assert.rejects(() => write('P1'), {code:'42501'});
    await authenticate(2);
    const first = await write('P1', {reference:' REF A '});
    assert.equal(first.reference,'REF A');
    assert.equal(first.requirements,'Emballer séparément.');
    const second = await write('P1', {reference:'REF B',quantity:75});
    await assert.rejects(() => write('P1', {reference:'ref a'}), {code:'23505'});
    await assert.rejects(() => write('P1', {reference:'REF C',quantity:0}), {code:'23514'});
    await assert.rejects(() => write('P2'), {code:'42501'});
    const edited = await write('P1', {...first, quantity:120});
    assert.equal(edited.quantity,120);
    await assert.rejects(() => write('P1', first), {code:'P0002'});
    await write('P1', {...second, remove:true});
    assert.equal((await rows()).length,1);

    await authenticate(1);
    await assert.rejects(() => write('P2', edited), {code:'P0002'});
    await write('P2');
    await authenticate(3);
    assert.equal((await rows()).length,2);
    await assert.rejects(() => write('P1', {reference:'REF C'}), {code:'42501'});
    await assert.rejects(() => db.exec(`update public.toolmanager_weekly_reference_orders set quantity = 1`), {code:'42501'});
    await authenticate(4);
    assert.deepEqual(await rows(),[]);
    await assert.rejects(() => write('P1'), {code:'42501'});
    await db.exec('reset role');
    assert.equal((await db.query(`select project_amount_cents from public.toolmanager_weekly_requirements where project_id = 'P1'`)).rows[0].project_amount_cents,12345);
    console.log('OK: migration PostgreSQL, commandes, concurrence et droits vérifiés sans base distante.');
  } finally { await db.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
