"""Local-only Phase 0 read-back. Run from the root of the Taffarus checkout."""
from pathlib import Path
import gzip
import hashlib
import json
import os
import re
import sqlite3
import sys

archive = Path(sys.argv[1])
if not re.fullmatch(r'backups/tadabbur-archive-\d{8}-\d{6}', archive.as_posix()):
    raise ValueError("Expected a dated archive under backups")
docs = Path("docs/tadabbur-rebuild")
private_key = re.compile(r'TOKEN|SECRET|PASSWORD|ACCESS_KEY|API_KEY|ROLE_KEY|ANON_KEY|SMTP_KEY', re.I)
leak = re.compile(rb'(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|eyJ[a-zA-Z0-9_-]{12,}\.[\w-]{12,}\.[\w-]{12,}|(?:\?|&)(?:X-Amz-Signature|access_token|api_key)=[^$<{&\s]{10,}|(?:postgres|https?)://[^/\s:@]+:[^\s/@]+@)', re.I)
keys = dict(os.environ)
for env_file in ('.env', '.env.local'):
    for line in Path(env_file).read_text(encoding='utf-8-sig').splitlines():
        k, sep, v = line.partition('=')
        if sep and private_key.search(k):
            keys[k.strip()] = v.strip().strip('"\'')
secrets = {v.encode() for k, v in keys.items() if private_key.search(k) and len(v) > 7}
secret_re = re.compile(b'|'.join(re.escape(s) for s in sorted(secrets, key=len, reverse=True))) if secrets else None

def check(value, message):
    if not value:
        raise ValueError(message)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def scan(data, label):
    if leak.search(data) or (secret_re is not None and secret_re.search(data)):
        raise ValueError("Credential pattern at " + str(label))

def load(name):
    return json.loads((archive / name).read_bytes())

def save(name, value):
    data = json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2).encode()
    scan(data,name)
    (archive / name).write_bytes(data)

def local():
    paths = set()
    for directory in ['public/tadabbur-data','docs/tadabbur','migrations','src/modules/tadabbur',
                      'src/worker/tadabbur','scripts','public/data','src/data','src/services',
                      'supabase/migrations','worker','shared','docs/seo']:
        for path in Path(directory).rglob('*'):
            if not path.is_file() or {'node_modules','__pycache__','tadabbur-v2','.git'} & set(path.parts):
                continue
            if path.suffix.lower() in {'.pyc','.env','.pem','.key'} or path.name.startswith('.env'):
                continue
            if directory in ('src/data','src/services','public/data','supabase/migrations') and not re.search(
                    r'tadabbur|quran|book|hadith|fiqh|ibadah|masail|halal|islamicname',path.name,re.I):
                continue
            paths.add(path)
    expected = {}
    for path in sorted(paths):
        check(not path.is_symlink(),str(path))
        data = path.read_bytes()
        if path.suffix in {'.mjs','.cjs','.js','.ts','.tsx','.py','.sh'}:
            original=data
            for key in secrets:
                data=data.replace(key,b'[credential removed]')
            data=leak.sub(b'[credential removed]',data)
            if original!=data:
                print('Redacted code literals',path)
        scan(data,path)
        if path.suffix=='.json':
            json.loads(data)
        name=path.as_posix()
        target = archive/'repo'/name
        target.parent.mkdir(parents=True,exist_ok=True)
        if not target.exists():
            target.write_bytes(data)
        check(data==target.read_bytes(), 'Local source changed '+name)
        expected[name]=digest(data)
    check(len(list((archive/'repo/public/tadabbur-data').glob('*.json')))>=4,'Public data missing')
    save('local.json',expected)
    print('Verified local files',len(expected),digest((archive/'local.json').read_bytes()))

def restore():
    schema = load('d1-schema.json')
    expected = load('d1-counts.json')
    tables = {t['name'] for t in schema if t['type']=='table' and t['name']!='_cf_KV'}
    check(set(expected)==tables,'Incomplete D1 counts')
    db = sqlite3.connect(':memory:')
    sql = (archive/'d1.sql').read_bytes()
    scan(sql,'d1.sql')
    db.executescript(sql.decode('utf8'))
    check(db.execute('PRAGMA integrity_check').fetchall()==[('ok',)],'D1 structural integrity')
    check(not db.execute('PRAGMA foreign_key_check').fetchall(),'D1 orphan records')
    for name,count in expected.items():
        target = 'quran_fts_docsize' if name=='quran_fts' else name
        check(db.execute('SELECT count(*) FROM "'+target+'"').fetchone()[0]==count,'D1 count '+name)
    for table in ('hadith_translations','names_entries','hadith_books','masail_categories'):
        check(expected[table]>0,table+' unexpectedly empty')
    for obj in schema:
        if obj['type']=='table' and obj['name'].endswith('_fts'):
            table = obj['name']
            db.execute(f"INSERT INTO {table}({table}) VALUES ('integrity-check')")
    print('SQLite restored',len(expected),'tables including virtual and shadow tables',digest(sql))
    return db

def verify_pg():
    expected=load('pg-counts.json')
    check(len([n for n in expected if n.startswith('tadabbur_')])>=32,'Check Supabase tables')
    for table,count in expected.items():
        folder='private' if re.match('tadabbur_(user_|mistake|reviewer)',table) else 'supabase'
        rows=load(folder+'/'+table+'.json')
        check(len(rows)==count,table)
        if count:
            key='verse_key' if table=='quran_verses' else 'id'
            check(len({r[key] for r in rows})==count,table+' duplicates')
    books=load('supabase/books.json')
    check(books and len(load('supabase/quran_verses.json'))==6236,'Books or verses missing')
    check([r['id'] for r in books]==[r['id'] for r in load('private/book-attribution.json')],'Attribution mismatch')
    authors={r['id'] for r in load('supabase/authors.json')}
    check(all(r['author_id'] in authors for r in books),'Missing authors')
    print('Supabase',len(expected),'tables,',sum(expected.values()),'rows')

if __name__ == '__main__':
    {'local':local,'restore':restore,'postgres':verify_pg}[sys.argv[2]]()
