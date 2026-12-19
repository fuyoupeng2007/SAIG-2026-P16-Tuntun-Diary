"""Twenty independent local inboxes. Each actor sees only its own request."""
from concurrent.futures import Future
from dataclasses import dataclass
import queue
import threading
from backend.main import IDS

@dataclass(frozen=True)
class Request:
    free: int
    want: int
    allowed: bool
    kind: int
    zone: int
    hour: int
    minimum: int = 60
    direct: bool = False

@dataclass(frozen=True)
class Receipt:
    message_id: str
    kind: str

class Peer(threading.Thread):
    def __init__(self, identity):
        super().__init__(name='tuntun-'+identity,daemon=True)
        self.identity=identity
        self.inbox=queue.Queue()
        self.start()

    def run(self):
        while True:
            req,barrier,result=self.inbox.get()
            try:
                barrier.wait(timeout=5)
                if isinstance(req,Receipt):
                    result.set_result(dict(agent=self.identity,received=req.message_id,kind=req.kind))
                    continue
                if not req.allowed:code='DECLINE'
                elif req.direct:code='ASK_OWNER'
                elif not req.free:code='BUSY'
                elif req.want<req.minimum:code='DECLINE'
                else:code='ASK_OWNER'
                # A sample owner for the #15 test bench only. This never accepts a real task.
                willing=code=='ASK_OWNER' and req.want>=68 and (int(self.identity[1:])+req.hour+req.zone+req.kind)%4!=0
                result.set_result(dict(agent=self.identity,screen=code,accept=willing))
            except Exception as e:result.set_exception(e)
            finally:
                self.inbox.task_done()
                del req,barrier,result

class Campus:
    def __init__(self):
        self.peers={}
        self.lock=threading.Lock()
        self.batches=threading.Lock()

    def start(self):
        with self.lock:
            for identity in IDS:
                if identity not in self.peers or not self.peers[identity].is_alive():
                    self.peers[identity]=Peer(identity)

    def status(self):
        with self.lock:
            return [name for name,p in self.peers.items() if p.is_alive()]

    def consult(self,batch,zone,hour,kind):
        if not batch:return []
        if len(batch)>3 or len({x['id'] for x in batch})!=len(batch):raise ValueError('Invalid audience')
        self.start()
        barrier=threading.Barrier(len(batch))
        jobs=[]
        # Insert each batch in consistent order, avoiding cross-batch barrier deadlocks.
        with self.batches,self.lock:
            for item in batch:
                future=Future()
                req=Request(item['free'],item['want'],item.get('allowed',True),kind,zone,hour,item.get('minimum',60))
                self.peers[item['id']].inbox.put((req,barrier,future))
                jobs.append(future)
        return [f.result(timeout=7) for f in jobs]

campus=Campus()
