#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
.venv-web/bin/python - <<'PY'
import os
import shutil
import tempfile
import tarfile
import subprocess
from getpass import getpass
from dotenv import load_dotenv
import chromadb
load_dotenv('.env')
p=os.getenv('CHROMA_PATH','chroma_db')
source=chromadb.PersistentClient(path=p).get_collection('course_passages_gemini_45s')
assert source.count()==362, f'Expected 362 passages, found {source.count()}'
assert source.metadata.get('indexing_complete') is True
tmp=tempfile.mkdtemp(prefix='coursewise-gemini-index-')
try:
    target=chromadb.PersistentClient(path=tmp).create_collection(
        'course_passages_gemini_45s', metadata=source.metadata)
    for offset in range(0, source.count(), 100):
        batch=source.get(include=['documents','metadatas','embeddings'], limit=100, offset=offset)
        target.add(ids=batch['ids'], documents=batch['documents'], metadatas=batch['metadatas'], embeddings=batch['embeddings'])
    assert target.count()==362
    os.makedirs('deploy',exist_ok=True)
    plain=os.path.join(tmp,'coursewise-index.tar.gz')
    with tarfile.open(plain,'w:gz') as archive:
        for name in os.listdir(tmp):
            path=os.path.join(tmp,name)
            if os.path.exists(path) and path != plain:
                archive.add(path,arcname=name)
    password=os.getenv('INDEX_PASSPHRASE') or getpass('Choose a strong index encryption passphrase: ')
    confirm=password if os.getenv('INDEX_PASSPHRASE') else getpass('Confirm passphrase: ')
    if not password or password != confirm:
        raise SystemExit('Passphrases were empty or did not match.')
    passfile=os.path.join(tmp,'passphrase')
    with open(passfile,'w') as f:
        f.write(password)
    os.chmod(passfile,0o600)
    try:
        with open('deploy/coursewise-index.tar.gz.enc','wb') as encrypted:
            subprocess.run(['openssl','enc','-aes-256-cbc','-pbkdf2','-salt','-pass',f'file:{passfile}'],
                           stdin=open(plain,'rb'),stdout=encrypted,check=True)
    finally:
        os.remove(passfile)
    os.remove(plain)
    print(f'Encrypted {target.count()} Gemini passages only; BGE-M3 index excluded.')
finally:
    shutil.rmtree(tmp)
PY
