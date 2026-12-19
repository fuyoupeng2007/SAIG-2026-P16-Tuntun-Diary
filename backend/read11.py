import sqlite3
c=sqlite3.connect('file:data/demo.sqlite3?mode=ro',uri=True)
print('SQLite / demo.sqlite3 / READ ONLY')
for t in ('conversations','mutual_orders','a2a_messages','ledger_entries','reviews'):
 print('%-21s %s rows'%(t,c.execute('select count(*) from '+t).fetchone()[0]))
print('Integrity:',c.execute('pragma quick_check').fetchone()[0])
