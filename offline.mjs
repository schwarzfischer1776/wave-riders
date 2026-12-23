// Build a standalone file:// edition without a bundler or external dependencies.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=dirname(fileURLToPath(import.meta.url));
const file=name=>readFileSync(join(root,'dist',name),'utf8');
const embed=(name,mime)=>'data:'+mime+';base64,'+readFileSync(join(root,'dist',name)).toString('base64');
const modules=['settings','water','preview','parcels','models','ragdoll','arm','contact','tumble','ride','lens','pov','scenery','sound','ocean','impact','organs','stains','camera','follow','breakaway','splash','bleeding','replay','bow','hd-common','hd-sky','hd-land','hd-shore','hd-forest','hd-life','hd-terrain','hd-sculpt','hd-figure','hd-gear','hd-skin','hd-gore','hd-props','hd-boat','hd-fleet','hd-leash','hd-craft','hd-fluid','hd-ocean','hd-breaker','hd-spray','hd-post','hd','pace','render','camera-preview','records','review','main'];
const engine=file('three.module.js').replace(/export\s*\{([^}]+)\};?\s*$/,(_,names)=>
  'return {'+names.split(',').map(p=>p.trim().split(/\s+as\s+/).reverse().join(':')).join(',')+'};');
let js='const lib={};lib["three.module"]=(()=>{'+engine+'})();\n';
for(const mod of modules){
 const text=file(mod+'.js');
 const names=[...text.matchAll(/^export (?:function|class|const) (\w+)/gm)].map(m=>m[1]);
 const local=text.replace(/^import (.+?) from ['"]\.\/(.+?)\.js['"];?/gm,(_,what,src)=>
 'const '+what.replace('* as ','')+'=lib["'+src+'"];').replace(/^export /gm,'');
 js+='lib["'+mod+'"]=(()=>{\n'+local+'\nreturn {'+names.join(',')+'};})();\n';
}
let css=file('style.css');
for(const key of ['Anton','Inter','Jet'])css=css.replace(key+'.woff2',embed(key+'.woff2','font/woff2'));
for(const key of ['coast','high-seas'])css=css.replace(key+'.jpg',embed(key+'.jpg','image/jpeg'));
const credits=[readFileSync(join(root,'LICENSE'),'utf8'),file('three-LICENSE.txt'),file('fonts-LICENSE.txt')].join('\n');
const out=file('index.html').replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+css+'</style>')
 .replace('src="logo.png"',()=>'src="'+embed('logo.png','image/png')+'"')
 .replace('<script type="module" src="main.js"></script>',()=>'<script type="module">\n'+js.replace(/<\/script/gi,'<\\/script')+'</script><template id="licenses">'+credits+'</template>');
writeFileSync(process.argv[2]||join(root,'Wave Riders.html'),out);
