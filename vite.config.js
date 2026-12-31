import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';

// Pin each offline shell to a complete build, including the matching JS and CSS.
export default {
  plugins:[{
    name:'version-offline-shell',
    writeBundle({dir},bundle){
      const paths=['/','/manifest.webmanifest','/logo.svg','/icon-192.png','/icon-512.png','/maskable-512.png','/apple-touch-icon.png',
        ...Object.keys(bundle).filter(k=>k.startsWith('assets/')).map(k=>'/'+k)];
      const worker=readFileSync('public/sw.js','utf8');
      const digest=createHash('sha256').update(worker);
      for(const path of paths)digest.update(readFileSync(resolve(dir,path==='/'?'index.html':path.slice(1))));
      writeFileSync(resolve(dir,'sw.js'),worker.replace('__VERSION__',digest.digest('hex').slice(0,16)).replace('/*BUILD_FILES*/[]',JSON.stringify(paths)));
    }
  }]
};
