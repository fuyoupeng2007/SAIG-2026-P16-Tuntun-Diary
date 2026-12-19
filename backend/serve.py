import sys,uvicorn
import threading
from backend.inference import runtime
from backend.main import ROOT,DEFAULT,build
if __name__=='__main__':
    path=ROOT/'.cache'/('run-'+str(int(sys.argv[1]))+'.db') if len(sys.argv)>1 else DEFAULT
    from backend.actors import campus
    from backend.a2a_peers import mesh
    mesh.network=True
    campus.start()
    threading.Thread(target=runtime.start,daemon=True).start()
    try:uvicorn.run(build(path), host='127.0.0.1',port=8001,access_log=False)
    finally:runtime.stop()
