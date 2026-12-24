#!/usr/bin/env python3
"""Runs the schemas and migrations on a throwaway PostgreSQL cluster and checks access rules.

pgvector is replaced with a text column, so vector search is NOT covered.
Usage: python3 backend/tests/db/test_isolation.py [--without-003]
"""
import glob, os, pathlib, re, shutil, subprocess, sys, tempfile

HERE = pathlib.Path(__file__).resolve().parent
BACKEND = HERE.parents[1]
BIN = sorted(glob.glob('/usr/lib/postgresql/*/bin'))[-1]
ROOT = os.geteuid() == 0
tmp = tempfile.mkdtemp(prefix='pgtest-')
if ROOT:
    shutil.chown(tmp, 'postgres')

def pg(*args):
    cmd = [f'{BIN}/{args[0]}', *args[1:]]
    if ROOT:
        cmd = ['runuser', '-u', 'postgres', '--', *cmd]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, cwd=tmp)

PSQL = ['psql', '-h', tmp, '-p', '5499', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qtA']

def run(sql, uid=None, role=None):
    role = role or ('authenticated' if uid else None)
    pre = f"set test.uid='{uid or ''}'; set role {role};\n" if role else ''
    r = subprocess.run(PSQL, input=pre + sql, capture_output=True, text=True)
    if r.returncode:
        return 'ERROR: ' + r.stderr.split('ERROR:')[-1].strip().split('\n')[0]
    return r.stdout.strip()

def must(sql, uid=None):
    out = run(sql, uid)
    if out.startswith('ERROR'):
        raise SystemExit(f'setup failed: {out}\n{sql}')
    return out

def without_vector(sql):
    sql = re.sub(r'create extension if not exists vector;', '', sql)
    sql = re.sub(r'create index on public\.document_chunks using hnsw.*?;', '', sql)
    sql = re.sub(r'create or replace function match_\w+ \(.*?\n\$\$;', '', sql, flags=re.S)
    return sql.replace('vector(1536)', 'text')

def uid(n):
    return f'00000000-0000-0000-0000-0000000000{n}'

failures = []
def check(name, ok, got):
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'   got: {got!r}'))
    if not ok:
        failures.append(name)

pg('initdb', '-D', f'{tmp}/data', '-A', 'trust', '-U', 'postgres')
pg('pg_ctl', '-D', f'{tmp}/data', '-o', f"-k {tmp} -p 5499 -c listen_addresses=''", '-l', f'{tmp}/log', '-w', 'start')
try:
    must((HERE / 'supabase_stub.sql').read_text())
    for name in ('schema.sql', 'schema.v2.sql'):
        must(without_vector((BACKEND / name).read_text()))

    A, B, CLERK, LAWYER, NEW, OLD = map(uid, ('a1', 'b1', 'c1', 'd1', 'e1', 'f1'))
    # A pre-existing account with data, to prove the backfill
    must(f"insert into auth.users values('{OLD}','old@example.test'); insert into public.users(id,email) values('{OLD}','old@example.test');"
         f"insert into clients(id,user_id,name) values('{uid('f9')}','{OLD}','Synthetic legacy client');"
         f"insert into cases(client_id,user_id,title,type) values('{uid('f9')}','{OLD}','Synthetic legacy case','civil')")
    migrations = ['001_firm_foundation.sql', '002_matter_management.sql']
    if '--without-003' not in sys.argv:
        migrations.append('003_access_fixes.sql')
    for name in migrations:
        must((BACKEND / 'migrations' / name).read_text())

    check('legacy owner still sees their client and case',
          run('select (select count(*) from clients) || \'/\' || (select count(*) from cases)', OLD) == '1/1', 'missing')

    for x in (A, B, CLERK, LAWYER, NEW):
        must(f"insert into auth.users values('{x}','{x[-2:]}@example.test')")
    # accounts that had public.users rows before these migrations
    for x in (A, B, CLERK, LAWYER):
        run(f"insert into public.users(id,email) values('{x}','{x[-2:]}@example.test')")
    FA = must("select create_firm_workspace('Firm A')", A)
    FB = must("select create_firm_workspace('Firm B')", B)
    FN = must("select create_firm_workspace('New Firm')", NEW)
    must(f"insert into firm_memberships(firm_id,user_id,role) values('{FA}','{CLERK}','clerk')")
    lawyer_m = must(f"insert into firm_memberships(firm_id,user_id,role) values('{FA}','{LAWYER}','lawyer') returning id")

    out = run(f"insert into clients(user_id,firm_id,name) values('{NEW}','{FN}','N') returning id", NEW)
    check('new signup can add a client', not out.startswith('ERROR'), out)
    out = run(f"insert into clients(user_id,name) values('{A}','No firm sent') returning firm_id", A)
    check('API-shaped insert without firm_id lands in own firm', out == FA, out)
    out = run(f"insert into clients(user_id,firm_id,name) values('{A}','{FA}','A secret client') returning id", A)
    check('principal insert ... returning works', not out.startswith('ERROR'), out)
    must(f"insert into clients(user_id,firm_id,name) select '{A}','{FA}','A secret client' where not exists (select 1 from clients where name='A secret client')")
    CA = must("select id from clients where name='A secret client' limit 1")

    out = run(f"select count(*) from clients where firm_id='{FA}'", B)
    check('other firm cannot read clients', out == '0', out)
    out = run(f"insert into clients(user_id,firm_id,name) values('{B}','{FA}','planted')", B)
    check('other firm cannot insert clients', out.startswith('ERROR'), out)
    out = run(f"insert into cases(client_id,user_id,firm_id,title,type) values('{CA}','{B}','{FA}','planted','civil')", B)
    check('other firm cannot plant a case on a client', out.startswith('ERROR'), out)
    out = run(f"insert into cases(client_id,user_id,title,type) values('{CA}','{A}','own','civil') returning firm_id", A)
    check('API-shaped case insert gets a firm_id', out == FA, out)

    type_a = must(f"select id from matter_types where firm_id='{FA}' and slug='litigation'")
    matter = must(f"select create_matter('{FA}','Confidential matter','{type_a}','normal',null,'{CA}')", A)
    for who, x in (('other firm', B), ('unassigned clerk', CLERK), ('unassigned lawyer', LAWYER)):
        out = run(f"select count(*) from matters where id='{matter}'", x)
        check(f'{who} cannot read the matter', out == '0', out)
    out = run(f"select create_matter('{FA}','Grab access','{type_a}','normal',null,'{CA}')", LAWYER)
    check('lawyer cannot link a client they cannot access', out.startswith('ERROR'), out)

    run(f"insert into clients(user_id,firm_id,name) values('{LAWYER}','{FA}','Entered by lawyer')", LAWYER)
    mine = must("select id from clients where name='Entered by lawyer'")
    out = run(f"select create_matter('{FA}','Own client matter','{type_a}','normal',null,'{mine}')", LAWYER)
    check('lawyer can open a matter for a client they entered', not out.startswith('ERROR'), out)
    must(f"update firm_memberships set status='revoked' where id='{lawyer_m}'")
    out = run(f"select count(*) from clients where firm_id='{FA}'", LAWYER)
    check('revoked member loses client access', out == '0', out)

    out = run(f"update matters set status='archived' where id='{matter}'", A)
    check('matter cannot be changed without an activity record', out.startswith('ERROR'), out)
    run(f"select update_matter('{FA}','{matter}',null,null,null,'on_hold',null)", A)
    out = run(f"select count(*) from matter_activity where matter_id='{matter}'", A)
    check('update_matter records activity', out == '2', out)
    out = run(f"select seed_default_matter_types('{FA}')", role='anon')
    check('anonymous caller cannot run the seeding function', out.startswith('ERROR'), out)
finally:
    pg('pg_ctl', '-D', f'{tmp}/data', '-m', 'immediate', 'stop')
    shutil.rmtree(tmp, ignore_errors=True)

print(f'\n{len(failures)} failure(s)')
sys.exit(1 if failures else 0)
