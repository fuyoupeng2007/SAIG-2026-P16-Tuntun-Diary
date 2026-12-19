"""An isolated, per-tab demonstration ledger. No reset of the regular ledger."""
from contextvars import ContextVar
from pathlib import Path
from threading import Lock
import hashlib
import re
from fastapi.responses import JSONResponse

selected = ContextVar('practice_db', default=None)

class PracticeSpaces:
    def __init__(self, db, seed):
        self.db, self.seed = db, seed
        self.folder = db.path.parent / (db.path.name + '.practice')
        self.live = {}
        self.lock = Lock()

    def start(self, key):
        # Same random browser nonce reopens the same file on a network retry.
        token = hashlib.sha256(key.encode()).hexdigest()[:32]
        with self.lock:
            self.folder.mkdir(exist_ok=True)
            path = self.folder / (token + '.db')
            if not path.exists():
                self.seed(path, int(self.db.clock()))
            self.live[path] = int(self.db.clock())
        return token

    def locate(self, token):
        if not re.fullmatch('[a-f0-9]{32}',token):return None
        path = self.folder / (token + '.db')
        if not path.is_file():return None
        with self.lock:
            now=int(self.db.clock())
            resuming=path not in self.live
            self.live[path]=now
        if resuming:
            while self.db.sweep(path)==50:pass
        return path

    def sweep(self):
        with self.lock:
            targets=list(self.live)
        for path in targets:
            self.db.sweep(path)
            # Unload dormant spaces only once all timed orders have finished.
            with self.lock:
                if int(self.db.clock())-self.live[path]>60:
                    with self.db.session(False,path) as (c,_):
                        if not c.execute("SELECT 1 FROM mutual_orders WHERE status='OPEN' LIMIT 1").fetchone():
                            del self.live[path]

class SelectPractice:
    def __init__(self,app,spaces,inboxes=None):
        self.inboxes=inboxes
        self.app,self.spaces=app,spaces

    async def __call__(self,scope,receive,send):
        if scope['type']!='http':return await self.app(scope,receive,send)
        headers=dict(scope['headers'])
        key=headers.get(b'x-inbox-key')
        if key is not None:
            room=self.inboxes.resolve(key.decode('latin1'),headers.get(b'x-demo-actor',b'').decode('latin1'))
            routes={'GET':{'inbox','agent/status','agent/desk','agent/document','agent/ledger','privacy/me','privacy/check','credit'},
                    'POST':{'agent/mine','agent/estimate','lab/meal','lab/direct','lab/privacy','lab/preview-visit',
                            'privacy/compare','lab/diary','lab/match'}}
            if scope['method']=='POST' and (scope['path']=='/api/v1/orders' or re.fullmatch(r'/api/v1/orders/[0-9]+/(?:deliver|confirm|accept|cancel|reviews|dispute)',scope['path'])):
                routes['POST'].add(scope['path'][8:])
            routes['PUT']={'me/limits'}
            if not room or scope['path'] not in {'/api/v1/'+p for p in routes.get(scope['method'],())}:
                return await JSONResponse({'detail':'接单链接已失效，请从主人端重新复制。'},403)(scope,receive,send)
            marker=selected.set(room)
            try:return await self.app(scope,receive,send)
            finally:selected.reset(marker)
        token=headers.get(b'x-practice')
        if token is None:return await self.app(scope,receive,send)
        path=self.spaces.locate(token.decode('latin1'))
        if not path:
            return await JSONResponse({'detail':'演练已不可用，请返回常规模式或重新创建。'},404)(scope,receive,send)
        handle=selected.set(path)
        try:await self.app(scope,receive,send)
        finally:selected.reset(handle)

