import {mergeConfig} from '../../apps/web/node_modules/vite/dist/node/index.js';
import base from '../../apps/web/vite.config.ts';
import path from 'node:path';
const repo=path.resolve(import.meta.dirname,'../..');
export default mergeConfig(base,{root:import.meta.dirname,cacheDir:'/tmp/task016-vite-cache',resolve:{alias:{react:path.join(repo,'apps/web/node_modules/react'),'react-dom':path.join(repo,'apps/web/node_modules/react-dom')}},server:{host:'127.0.0.1',port:15173,strictPort:true,proxy:{'/api':{target:'http://127.0.0.1:1'}},fs:{allow:[repo]}}});
