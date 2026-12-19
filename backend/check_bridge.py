"""Drive an isolated SQLite-backed ASGI app for Chrome without replacing the active demo."""
import sys,json,uuid
from fastapi.testclient import TestClient
from backend.main import build,ROOT

if __name__=='__main__':
    db=ROOT/'.cache'/('privacy-check-'+uuid.uuid4().hex+'.db')
    with TestClient(build(db)) as client:
        for line in sys.stdin:
            req=json.loads(line)
            res=client.request(**req)
            print(json.dumps(dict(status=res.status_code,json=res.json())),flush=True)

