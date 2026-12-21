"""Build the full private registry and a compact, linkable public manifest."""
from collections import Counter,defaultdict
from urllib.parse import urlsplit,unquote
import gzip
import hashlib
import json
import re
import sys

from verify_backup import archive, docs, load, save, digest, check, scan, restore, verify_pg

url_pattern=re.compile(r"""https?://[^\s'"<>\\\x00-\x1f\x60]+""",re.I)
literal=re.compile(r"""['"]?\b(ia_id|ia_identifier|archive_identifier|archiveId|archive_id|r2_?key|pdf_?key|pack_?key|edition_?id|source_url|sourceUrl|license|license_status|terms_url|source_id)['"]?\s*[:=]\s*['"\x60]([^'"\x60\r\n]{1,1024})""",re.I)
asset=re.compile(r"""['"\x60]((?:quran|tadabbur|hadith|names|halal-scanner|masail)/[^\s'"\x60]{2,512})['"\x60]""")
domains=['quran','hadith','masail','books','ibadah','names','halal','audio_timings']
locations=defaultdict(set)
def domain(text):
    key=text.lower()
    for d,pattern in [('audio_timings','timing|audio.?segment|qari|reciter'),('halal','halal|boycott'),
                      ('masail','masail|fiqh|fat[aá]wa'),('names','names/|names_|islamicname'),
                      ('hadith','hadith|sunnah.com'),('ibadah','ibadah|dhikr|dua'),
                      ('quran','quran|surah|tafsir|tanzil|kanzul|qul\\.'),('books','book|archive.org|pdf')]:
        if re.search(pattern,key): return d
    return 'other'

def identifier(url):
    try:
        parsed=urlsplit(url or '')
    except ValueError:
        return None
    if parsed.hostname and (parsed.hostname=='archive.org' or parsed.hostname.endswith('.archive.org')):
        match=re.search(r'/(?:details|download|metadata|stream|items)/([^/?#]+)',parsed.path)
        if match: return unquote(match.group(1))
    return None

def extract(text,source):
    text=text.replace(r'\/','/')
    for hit in url_pattern.finditer(text):
        url=hit.group().rstrip('.,;)]')
        if not url: continue
        locations['url',url].add(source)
        item_id=identifier(url)
        if item_id: locations['archive_id',item_id].add(source)
    for field,value in literal.findall(text):
        locations[field.lower(),value].add(source)
    for key in asset.findall(text):
        locations['key_reference',key].add(source)

def collect_local():
    manifest=load('local.json')
    for name,sha in manifest.items():
        data=(archive/'repo'/name).read_bytes()
        check(digest(data)==sha,'Local checksum '+name)
        extract(data.decode('utf-8-sig'),name)
    return manifest

def refs():
    return [{'kind':kind,'value':value,'domain':domain(' '.join(sorted(sources))+' '+value),
             'locations':sorted(sources)}
            for (kind,value),sources in sorted(locations.items())]

def object_records():
    items=load('r2.json')
    check(len({i['Key'] for i in items})==len(items)>0,'Invalid R2 manifest')
    total=len(items)
    for i,item in enumerate(items):
        key=item['Key']
        path='objects/'+digest(key.encode())
        metadata=load(path+'.json')
        for field in ('Key','Size','ETag'):
            check(metadata[field]==item[field],f'R2 metadata {i}')
        buf=(archive/path).read_bytes()
        check(len(buf)==item['Size'] and digest(buf)==metadata['sha256'],f'R2 readback {i}')
        etag=item['ETag'].strip('"')
        if re.fullmatch('[a-f0-9]{32}',etag):
            check(hashlib.md5(buf,usedforsecurity=False).hexdigest()==etag,f'R2 ETag {i}')
        if buf[:2]==b'\x1f\x8b':
            buf=gzip.decompress(buf)
        scan(buf,path)
        if key.lower().endswith('.pdf'):
            check(b'%PDF-' in buf[:1024] and b'%%EOF' in buf[-65536:],f'PDF {i}')
        else:
            if key.endswith(('.json','.json.gz')):
                json.loads(buf)
            if not key.startswith('tadabbur/books_meta/'):
                extract(buf.decode('utf-8-sig',errors='replace'),'r2:'+key)
        if (i + 1) % 250 == 0 or i + 1 == total:
            print(f'Verified {i + 1}/{total} objects', flush=True)
        yield {'key':key,'file':path,'size':item['Size'],'etag':etag,'domain':domain(key),
               'sha256':metadata['sha256'],'metadata':path+'.json'}

def database_sources():
    db=restore()
    for table in load('d1-counts.json'):
        if re.search('_fts($|_)',table): continue
        cursor=db.execute('SELECT * FROM "'+table+'"')
        for row in cursor:
            for val in row:
                if isinstance(val,str) and ('http' in val or 'r2' in val or 'archive' in val):
                    extract(val,'d1:'+table)
    db.close()
    verify_pg()
    for name in load('pg-counts.json'):
        if name=='books' or not (archive/'supabase'/(name+'.json')).exists(): continue
        extract((archive/'supabase'/(name+'.json')).read_text(encoding='utf8'),'supabase:'+name)
    for entry in load('supabase/books.json'):
        keep=('id','external_id','title','language','author_id','publisher','storage_provider',
              'pdf_url','epub_or_text_url','cover_url','ia_identifier','ia_filename',
              'ia_file_master','ia_file_low','r2_hot_key')
        record={k:entry.get(k) for k in keep}
        record['archive_id']=entry.get('ia_identifier') or identifier(entry['pdf_url'])
        record['record_sha256']=digest(json.dumps(entry,ensure_ascii=False,sort_keys=True).encode())
        yield record

local=collect_local()
if sys.argv[2]=='local':
    save('local-references.json',refs())
    print('Local references',len(locations))
elif sys.argv[2]=='full':
    objects=list(object_records())
    books=list(database_sources())
    registry={'schema_version':1,'bucket':'tadabbur-storage','domains':domains,
              'shared_books':load('shared-books.json'),
              'partitions':{'url':'https://tanzil.net/res/text/metadata/quran-data.xml',
                            'license':'cc-by','sha256':digest((archive/'quran-data.xml').read_bytes())},
              'local_sha256':local,'source_definitions':load('repo/docs/tadabbur/sources-registry.json'),
              'book_records':books,'objects':objects,'references':refs(),
              'd1':{'dump':'d1.sql','sha256':digest((archive/'d1.sql').read_bytes()),'counts':load('d1-counts.json')},
              'supabase':load('pg-counts.json'),
              'policy':'Discovery only. Treat missing licensing, origin, edition and review evidence as unknown. Source references include templates, tests and rejected candidates. Book hashes cover metadata only.'}
    save('SOURCE_REGISTRY.json',registry)
    index={k:registry[k] for k in ('schema_version','bucket','domains','policy','d1','supabase')}
    index.update(archive=archive.as_posix(),registry_sha256=digest((archive/'SOURCE_REGISTRY.json').read_bytes()),
                 r2_count=len(objects),books=len(books),references=len(locations),object_counts=dict(Counter(r['domain'] for r in objects)),
                 registry_file='SOURCE_REGISTRY.json',curated_sources='repo/docs/tadabbur/sources-registry.json',
                 source_files={path:sha for path,sha in local.items() if path.endswith(('.csv','.json'))})
    (docs/'SOURCE_REGISTRY.json').write_text(json.dumps(index,indent=2,sort_keys=True)+'\n',encoding='utf-8')
    print('Master registry',len(objects),len(books),len(locations),index['registry_sha256'])
else:
    raise ValueError('Use local or full')
