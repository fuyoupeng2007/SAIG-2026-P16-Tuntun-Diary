"""Rule-based settlement assistant and local evidence journal."""
import json
from backend.main import ADMIN,check,rows

findings={'NONE':'尚未核实','ABSENT':'双方核实未交付','PART':'双方认可部分完成','FULL':'双方核实已完成'}
def advise(order,finding):
    check(isinstance(finding,str) and finding in findings)
    delivered=order['delivery_code']=='DONE'
    evidence='帮助方标记过送达，发起方尚未确认收货。' if delivered else '账本未记录交付，不能据此断定没有交接。'
    question={'MISSING':'核对交接凭据和双方收取记录。','MISMATCH':'逐项核对约定内容和实际交付。','DELAY':'核对原定时间、实际交付时间和改约记录。'}.get(order['dispute_code'],'核对双方约定和交接记录。')
    suggestion,reason={'NONE':('WAIT','双方说法未核实，建议继续冻结。'),
        'ABSENT':('REFUND','未交付已核实，建议原路退回。'),
        'PART':('SPLIT','双方认可部分完成，建议协商比例。各半仅为起点。'),
        'FULL':('RELEASE','已完成经双方核实，建议向帮助方放款。')}[finding]
    return dict(finding=findings[finding],suggestion=suggestion,evidence=evidence,question=question,reason=reason)

def setup(c):
    c.execute("""CREATE TABLE IF NOT EXISTS rulings(
        oid INTEGER PRIMARY KEY, record TEXT NOT NULL) STRICT""")
    c.execute("""CREATE TABLE IF NOT EXISTS risk_log(
        oid TEXT, kind TEXT, seen INTEGER, proof TEXT, outcome TEXT, checked INTEGER,
        PRIMARY KEY(oid,kind)) STRICT""")

def record_decision(c,now,oid,body):
    setup(c)
    row=c.execute('SELECT * FROM mutual_orders WHERE id=?',(oid,)).fetchone()
    agent=advise(row,body.get('finding','NONE'))
    if 'finding' in body:
        check(body.get('finding')!='NONE' and body.get('confirmed') is True,'请先核实并确认裁决')
        check(body.get('basis') in ('双方确认','交付凭据','双方协商','核对改约记录'),'请选择裁决依据')
    data=dict(actor=ADMIN,time=now,advice=agent,basis=body.get('basis','演练裁决'),decision=row['decision_code'],paid=row['helper_amount'],refund=row['requester_refund'])
    c.execute('INSERT INTO rulings VALUES(?,?)',(oid,json.dumps(data,ensure_ascii=False)))

def log_flags(c,now,items):
    setup(c)
    by_id={v['id']:v for v in items}
    for v in items:
        for kind in v['flags']:
            proof=[{k:by_id[i][k] for k in ('id','r','h','t','stars')} for i in v['evidence'][kind]]
            c.execute('INSERT OR IGNORE INTO risk_log VALUES(?,?,?,?,?,NULL)',(v['id'],kind,now,json.dumps(proof),'待复核'))

def risks(c):
    if not c.execute("SELECT 1 FROM sqlite_master WHERE name='risk_log'").fetchone():return []
    result=rows(c,'SELECT * FROM risk_log ORDER BY seen DESC,oid DESC')
    for x in result:x['proof']=json.loads(x['proof'])
    return result

def review(c,now,b):
    check(b.get('outcome') in ('确认违规','未认定违规') and isinstance(b.get('oid'),str) and isinstance(b.get('kind'),str))
    setup(c)
    changed=c.execute("UPDATE risk_log SET outcome=?,checked=? WHERE oid=? AND kind=? AND outcome='待复核'",(b['outcome'],now,b['oid'],b['kind']))
    check(changed.rowcount==1,'该条记录已处理或不存在',409)
    return {'saved':True}

def queue(c,now):
    from backend.main import audit
    from backend.credit import summary
    log_flags(c,now,summary(c)['items'])
    orders=rows(c,"SELECT * FROM mutual_orders ORDER BY (status='DISPUTED') DESC,updated_at DESC,id DESC")
    for x in orders:
        if x['dispute_code']:x['options']={k:advise(x,k) for k in findings}
    return dict(orders=orders,events=rows(c,'SELECT * FROM a2a_messages ORDER BY id'),legs=rows(c,'SELECT * FROM ledger_entries ORDER BY id'),
                audit=audit(c),risks=risks(c),decisions={r[0]:json.loads(r[1]) for r in c.execute('SELECT oid,record FROM rulings')})
