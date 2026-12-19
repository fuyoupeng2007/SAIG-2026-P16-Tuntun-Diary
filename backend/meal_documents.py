"""Completed order JSON, generated once per participant at the second review."""
import json
import logging
import uuid

from backend.main import ROOT,check

def document(d, actor):
    from backend.meal import visible
    owner=d.get('owner','S01')
    check(actor and actor in (owner,d['helper']),'FORBIDDEN',403)
    check(d['stage']=='DONE' and set(d['reviews'])=={owner,d['helper']},'双方互评后生成本单 JSON',409)
    messages=visible(d,actor)['messages']
    trace=[dict(e,binding=e.get('binding','JSONRPC')) for e in d.get('exchanges',[])
           if actor==owner or actor in (e['sender'],e['peer'])]
    return dict(protocol='A2A',version='1.0',binding=d.get('binding','JSONRPC'),businessProtocol='tuntun/1',
                task=d['id'],order=d['oid'],stage=d['stage'],owner=owner,helper=d['helper'],viewer=actor,
                card=d['card'],settlement=d['settlement'],reviews=d['reviews'],messages=messages,exchanges=trace)

def encode(d,actor):
    return json.dumps(document(d,actor),ensure_ascii=False,indent=2)+'\n'

def archive(c, d):
    if d['stage']!='DONE':return
    c.execute("""CREATE TABLE IF NOT EXISTS meal_documents(
         task TEXT NOT NULL,actor TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(task,actor)) STRICT""")
    for actor in (d['owner'],d['helper']):
        c.execute('INSERT OR IGNORE INTO meal_documents VALUES (?,?,?)',(d['id'],actor,encode(d,actor)))
    return d['id'],c.execute('SELECT body FROM meal_documents WHERE task=? AND actor=?',
                            (d['id'],d['owner'])).fetchone()[0]

def read(c,tid,actor):
    from backend.meal import load
    if c.execute("SELECT 1 FROM sqlite_master WHERE name='meal_documents' AND type='table'").fetchone():
        row=c.execute('SELECT body FROM meal_documents WHERE task=? AND actor=?',(tid,actor)).fetchone()
        if row:return row[0]
    return encode(load(c,tid),actor)

def save_copy(task,body):
    # Only called after the regular local database has committed. The stored
    # document remains downloadable if a local file write fails.
    folder=ROOT/'deliverables'/'本机订单'
    target=folder/('A2A-'+task+'.json')
    try:
        folder.mkdir(parents=True,exist_ok=True)
        if target.exists() and target.read_bytes()==body.encode('utf8'):return target
        temp=folder/('.'+uuid.uuid4().hex+'.tmp')
        temp.write_bytes(body.encode('utf8'))
        temp.replace(target)
        return target
    except OSError:
        logging.exception('Local JSON copy unavailable. The database export remains available.')

