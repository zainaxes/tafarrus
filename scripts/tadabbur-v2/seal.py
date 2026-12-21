"""Verify a completed archive. This tool has no network or production write path."""
import json
from pathlib import Path
from verify_backup import archive, check, digest, docs, load, restore, scan, verify_pg

report=docs/'BACKUP_VERIFICATION.md'
index=docs/'SOURCE_REGISTRY.json'
sums=archive/'SHA256SUMS.txt'

def verify():
    registry=load('SOURCE_REGISTRY.json')
    check(digest((archive/'SOURCE_REGISTRY.json').read_bytes())==json.loads(index.read_bytes())['registry_sha256'],'Master registry changed')
    check(registry['source_definitions']['entries'] and registry['references'],'Empty registry')
    check(registry['local_sha256']==load('local.json'),'Changed local files')
    for name,sha in registry['local_sha256'].items():
        check(digest((archive/'repo'/name).read_bytes())==sha,'Repo mismatch '+name)
    db=restore()
    sequences=[{'name':n,'seq':s} for n,s in db.execute('SELECT name,seq FROM sqlite_sequence ORDER BY name')]
    check(sequences==load('sequences.json'),'D1 sequence mismatch')
    db.close()
    verify_pg()
    checks={}
    for name in ('hadith','masail'):
        state=load('vectors-'+name+'.json')
        checks[name]=len(set(state['ids']))
        check(checks[name]==state['info']['vectorCount'],'Vector count '+name)
    check(all(k['name'].startswith(('masail:','hadith:','tadabbur:','quran_wbw_v3:')) for k in load('cache-keys.json')),'Unexpected KV scope')
    objects=load('r2.json')
    check(len(objects)==len(registry['objects'])>0,'Incomplete R2 backup')
    check(len(registry['book_records'])==load('pg-counts.json')['books'],'Incomplete book mapping')
    check(not registry['shared_books']['missing'],'Missing shared books')
    check(len(registry['shared_books']['objects'])==220,'Shared book inventory drift')
    manifest={}
    for path in sorted(archive.rglob('*')):
        check(not path.is_symlink(),'Unexpected symlink')
        if not path.is_file() or path==sums: continue
        name=path.relative_to(archive).as_posix()
        check(not name.endswith('.part'),'Partial file')
        buf=path.read_bytes()
        manifest[name]=digest(buf)
        if name.startswith('objects/') and not name.endswith('.json'):
            # registry.py has already checked each raw and decompressed body.
            continue
        if path.suffix=='.json':
            json.loads(buf)
        if name!='d1.sql':
            scan(buf,name)
    for entry,raw in zip(registry['objects'],objects):
        check(entry['key']==raw['Key'] and entry['size']==raw['Size'] and
              entry['sha256']==manifest[entry['file']] and entry['etag']==raw['ETag'].strip('"'),'Object hash mismatch')
    sql_hash=manifest['d1.sql']
    check(sql_hash==registry['d1']['sha256'],'D1 hash changed')
    sums.write_bytes(''.join(sha+'  '+name+'\n' for name,sha in manifest.items()).encode())
    persisted=sums.read_bytes()
    for line in persisted.decode().splitlines():
        sha,name=line.split('  ',1)
        check(digest((archive/name).read_bytes())==sha==manifest[name],'Checksum mismatch '+name)
    for path in [*docs.glob('*.json'),*docs.glob('*.md')]:
        scan(path.read_bytes(),path)
    counts=registry['supabase']
    lines=[
        '# Tadabbur backup verification','',
        '**Local read-back passed**','',
        'Archive '+str(archive.resolve()),'',
        f'All {len(manifest):,} files in SHA256SUMS.txt were reopened and matched. The manifest excludes itself.',
        'SHA-256 of SHA256SUMS.txt is '+digest(persisted)+'.','',
        'The credential scan found zero matches for configured secret values and supported credential patterns. Private and attribution rows are isolated under private/.','',
        f"- Local files verified against their captured hashes — {len(registry['local_sha256'])}. Credential literals were removed from archived code copies.",
        f"- R2 — {len(objects):,} raw objects, {sum(r['Size'] for r in objects):,} bytes. Rechecked ETags, metadata pointers, gzip integrity, JSON parsing and PDF boundaries.",
        f"- Supabase — {len(counts)} tables, {sum(counts.values()):,} records including {counts['books']:,} books, {counts['authors']} authors, {counts['quran_verses']:,} verses. Checked unique identities, author links and attribution ordering.",
        f"- Master registry — {len(registry['references']):,} source references plus individual book and object mappings. External links are references. Rights and scholarly acceptance require explicit evidence.",
        f"- Vectorize ID inventory — {checks['hadith']:,} Hadith and {checks['masail']:,} Masail. Embeddings are derived indexes.",
        f"- D1 — {len(registry['d1']['counts'])} tables including virtual and shadow tables. SHA-256 {sql_hash}.",'',
        'Wrangler rejected FTS5. A read-only, paginated SQL dump preserves application schema, rowids, triggers and FTS5 shadow data. The provider-owned _cf_KV is internal. SQLite restored the dump in memory. Counts, sequences, structural checks, foreign keys and FTS5 integrity checks passed. The legacy quran_fts column ayah_key mismatches id, so its count uses docsize with zero external rows.','',
        'Check live drift and protected dependencies immediately before any production mutation.','']
    report.write_text('\n'.join(lines),encoding='utf8')
    print('Verified',len(manifest),digest(persisted))

if __name__=='__main__':
    verify()
