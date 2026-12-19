"""Local inbox presence and role-scoped links for an isolated rehearsal."""
import secrets
import time
from threading import Lock
from backend.practice import selected
from backend.main import IDS,check

class Inboxes:
    def __init__(self):
        self.guard=Lock()
        self.links={}
        self.recent={}

    def link(self,actor,peer):
        check(actor=='S01' and peer in IDS[1:],'FORBIDDEN',403)
        room=selected.get()
        if room is None:return {'key':''}
        with self.guard:
            for k,v in self.links.items():
                if v==(room,peer):return {'key':k}
            key=secrets.token_urlsafe(24)
            self.links[key]=(room,peer)
            return {'key':key}

    def resolve(self,key,actor):
        with self.guard:
            match=self.links.get(key)
            if match and match[1]==actor:return match[0]

    def received(self,peer,tid,version):
        now=time.monotonic()
        with self.guard:
            self.recent={k:v for k,v in self.recent.items() if now-v[0]<9}
            self.recent[(selected.get(),peer,tid)]=(now,version)

    def presence(self,tid):
        now=time.monotonic()
        with self.guard:
            entries={peer:0 for (room,peer,task),(at,version) in self.recent.items()
                     if room==selected.get() and now-at<9 and (task==tid or not task)}
            for peer in entries:
                at,n=self.recent.get((selected.get(),peer,tid),(0,0))
                if now-at<9:entries[peer]=n
            return entries

def inbox(c,now,a,tid):
    from backend.meal import exists,load,visible,foods,places
    check(a in IDS,'FORBIDDEN',403)
    available=[]
    if not tid and exists(c):
        for row in c.execute("""SELECT id FROM conversations WHERE EXISTS
                (SELECT 1 FROM json_each(body,'$.seen') WHERE value=?)
                ORDER BY rowid DESC""",(a,)):
            d=visible(load(c,row[0]),a)
            if d['stage'] in ('ASK','OFFER','ACTIVE','DELIVERED','REVIEW','DISPUTED'):
                available.append(d)
    chosen=visible(load(c,tid),a) if tid else (available[0] if available else None)
    return dict(task=chosen,foods=foods,places=places,
        waiting=[dict(id=d['id'],stage=d['stage'],food=d['card']['food']) for d in available])

