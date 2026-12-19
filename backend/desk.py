"""A personal workspace. Only the current actor's invitations and conversations are returned."""
import uuid
from backend.main import check, IDS
from backend.a2a_peers import mesh,binding_of
from backend.order_notes import checked_text
from backend.meal import dashboard, visible, load, exists

def direct(c, now, actor, body):
    peer=body.get('to')
    check(actor in IDS and peer in IDS and actor!=peer,'FORBIDDEN',403)
    text=checked_text(c,now,actor,peer,body.get('text'))
    c.execute("""CREATE TABLE IF NOT EXISTS direct_messages(
                 seq INTEGER PRIMARY KEY,sender TEXT NOT NULL,recipient TEXT NOT NULL,
                 content TEXT NOT NULL,at INTEGER NOT NULL,delivery TEXT NOT NULL) STRICT""")
    pair='-'.join(sorted([actor,peer]))
    context=uuid.uuid5(uuid.NAMESPACE_URL,'tuntun:direct:'+pair).hex
    seq=c.execute('SELECT coalesce(max(seq),0)+1 FROM direct_messages').fetchone()[0]
    event=dict(binding=binding_of(body),seq=seq,task=context,kind='DIRECT',sender=actor,recipient=peer,text=text,payload={})
    receipt=mesh.notify([peer],event)[0]
    cursor=c.execute('INSERT INTO direct_messages(sender,recipient,content,at,delivery) VALUES(?,?,?,?,?)',
        (actor,peer,text,now,receipt['transport']))
    return dict(seq=cursor.lastrowid,binding=receipt['binding'],transport=receipt['transport'],to=peer)

def desk(c,now,a,task,inboxes):
    view=dashboard(c,now,a,task)
    view['incoming']=[]
    if exists(c):
        # Invitations are always projected through the recipient view. Replies to
        # other participants and the requester's private confirmations stay out.
        for row in c.execute("""SELECT id FROM conversations WHERE EXISTS
                (SELECT 1 FROM json_each(body,'$.seen') WHERE value=?) ORDER BY rowid DESC""",(a,)):
            item=visible(load(c,row[0]),a)
            if item['stage'] in ('DONE','CANCELLED','REFUNDED_DISPUTE','CLOSED') and len(view['incoming'])>=10:continue
            view['incoming'].append(item)
            if item['stage'] not in ('DONE','CANCELLED','REFUNDED_DISPUTE','CLOSED'):
                inboxes.received(a,item['id'],item['version'])
    inboxes.received(a,'',0)
    view['receivers']=inboxes.presence(task)
    view['direct']=[]
    if c.execute("SELECT 1 FROM sqlite_master WHERE name='direct_messages'").fetchone():
        rows=c.execute("""SELECT seq,sender,recipient,content AS text,at,delivery FROM direct_messages
                          WHERE sender=? OR recipient=? ORDER BY seq DESC LIMIT 200""",(a,a))
        view['direct']=list(reversed([dict(r) for r in rows]))
    return view

