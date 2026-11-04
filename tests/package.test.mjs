import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
test('standalone plugin declares exactly used capabilities and packs referenced resources',()=>{
 const manifest=JSON.parse(read('plugin.json')),pkg=JSON.parse(read('package.json'));
 assert.equal(pkg.name,'@mytools-all/'+manifest.name);assert.equal(pkg.version,manifest.version);assert.deepEqual(manifest.capabilities,['storage.get','storage.set','fs.exporttext']);
 for(const match of read('index.html').matchAll(/(?:src|href)="\.\/([^"?#]+)"/g))assert.ok(existsSync(new URL('../'+match[1],import.meta.url)));
 for(const file of ['app.mjs','model.mjs','storage.mjs','transfer.mjs']) {const code=read(file);assert.doesNotMatch(code,/__TAURI|localStorage|\bconfirm\(|from ['"](?:@|\.\.\/)/);for(const match of code.matchAll(/from '\.\/([^']+)'/g))assert.ok(existsSync(new URL('../'+match[1],import.meta.url)));}
});
