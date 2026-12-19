import tailwindcss from '@tailwindcss/vite'
const config={host:'127.0.0.1',port:3001,strictPort:true,proxy:{'/a2a':'http://127.0.0.1:8001','/.well-known':'http://127.0.0.1:8001','/agents/':'http://127.0.0.1:8001','/rest/':'http://127.0.0.1:8001','/api':'http://127.0.0.1:8001','/health':'http://127.0.0.1:8001'}}
export default {plugins:[tailwindcss()],server:config, preview:config}
