"""Package the standalone MyGo plugin after `npm run build` (Python 3)."""
import json
import hashlib
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parent.parent
dist = root / 'dist'
manifest = json.loads((dist / 'plugin.json').read_text())
assert manifest['main'] == 'index.js'
assert manifest['version'] == json.loads((root / 'plugin.json').read_text())['version']
assert manifest['version'] == json.loads((root / 'package.json').read_text())['version']
# An allowlist keeps local account state and development files out of releases.
files = ['plugin.json', 'index.js', 'locales/zh-CN.json', 'README.md', 'NOTICE.md',
         'LICENSE', 'web-reference.LICENSE', 'qrc-des.LICENSE', 'qrc-pako.LICENSE',
         'jsqr.LICENSE', 'jpeg-js.LICENSE', 'pako.LICENSE']
with ZipFile(root / 'plugin.zip', 'w', compression=ZIP_DEFLATED) as archive:
    for name in files:
        archive.write(dist / name, name)
with ZipFile(root / 'plugin.zip') as archive:
    assert archive.testzip() is None
    assert set(archive.namelist()) == set(files)
print(f"plugin.zip: v{manifest['version']}, {len(files)} files")
payload = {name: (dist / name).read_bytes() for name in files}
source = {'schemaVersion': 1, 'id': manifest['id'], 'version': manifest['version'],
          'targets': ['desktop', 'ios', 'android'],
          'files': {name: hashlib.sha256(data).hexdigest() for name, data in payload.items()}}
payload['UNIVERSAL.json'] = (json.dumps(source, ensure_ascii=False, indent=2) + '\n').encode()
destination = dist / 'plugin-universal.zip'
with ZipFile(destination, 'w', compression=ZIP_DEFLATED) as archive:
    for name, data in payload.items(): archive.writestr(name, data)
with ZipFile(destination) as archive:
    assert archive.testzip() is None
    for name, data in payload.items(): assert archive.read(name) == data
(dist / 'SHA256SUMS').write_text(hashlib.sha256(destination.read_bytes()).hexdigest() + '  plugin-universal.zip\n')
print(f"{destination}: v{manifest['version']}, desktop / iOS / Android")
