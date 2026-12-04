
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'lessons.json'),'utf8'));
for(const {folder} of manifest.lessons){
  if(!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(folder))throw new Error('Invalid lesson folder');
  execFileSync(process.execPath,[path.join(root,'scripts/build-lesson.mjs'),folder],{cwd:root,stdio:'inherit'});
}
await import('./build-catalog.mjs');
const output=path.join(root,'_site');
// A removed lesson must not survive in an earlier local build.
if(path.dirname(output)!==root || path.basename(output)!=='_site')throw new Error('Invalid build output path');
if(fs.existsSync(output)) {
 if(fs.lstatSync(output).isSymbolicLink())throw new Error('Build output must not be a symbolic link');
 fs.rmSync(output,{recursive:true,force:true});
}
fs.mkdirSync(output,{recursive:true});
function copy(relative){
 const target=path.join(output,relative);
 fs.mkdirSync(path.dirname(target),{recursive:true});
 fs.copyFileSync(path.join(root,relative),target);
}
copy('index.html');
copy('wordbook.html');
copy('review.html');
copy('assets/markdown-it.LICENSE.txt');
for(const name of fs.readdirSync(path.join(root,'assets')))if(/\.(css|js|svg)$/.test(name))copy('assets/'+name);
for(const {folder} of manifest.lessons){
 const context={window:{}};
 vm.runInNewContext(fs.readFileSync(path.join(root,folder,'lesson-data.js'),'utf8'),context);
 const lesson=context.window.LESSON;
 for(const name of ['index.html','lesson-data.js','lesson-notes.js',lesson.sourceFile])copy(folder+'/'+name);
 for(const name of fs.readdirSync(path.join(root,folder,'images')))if(name.endsWith('.webp'))copy(folder+'/images/'+name);
 if(lesson.audio)copy(folder+'/'+lesson.audio);
 vm.runInNewContext(fs.readFileSync(path.join(root,folder,'lesson-notes.js'),'utf8'),context);
 const activities=Object.values(context.window.LESSON_NOTES?.listeningAfter || {});
 for(const file of new Set(activities.map(activity=>activity.audio).filter(Boolean))){
  if(!/^audio\/[a-z0-9-]+\.mp3$/.test(file))throw new Error('Invalid listening audio path: '+file);
  copy(folder+'/'+file);
 }
}
// Only public Supabase configuration is emitted. Never bundle private backups.
const localSync = {window:{}};
vm.runInNewContext(fs.readFileSync(path.join(root,'assets/sync-config.js'),'utf8'), localSync);
const syncConfig = {
 url: process.env.PASSAGE_SUPABASE_URL || localSync.window.PASSAGE_SYNC_CONFIG?.url || '',
 publishableKey: process.env.PASSAGE_SUPABASE_PUBLISHABLE_KEY || localSync.window.PASSAGE_SYNC_CONFIG?.publishableKey || ''
};
if (syncConfig.url || syncConfig.publishableKey) {
 if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(syncConfig.url) || !syncConfig.publishableKey) throw new Error('Set both public Supabase build variables');
 if (!syncConfig.publishableKey.startsWith('sb_publishable_')) {
   let role; try { role = JSON.parse(Buffer.from(syncConfig.publishableKey.split('.')[1], 'base64url')).role; } catch {}
   if (role !== 'anon') throw new Error('Only a publishable or legacy anon key may be built into the website');
 }
}
fs.writeFileSync(path.join(output,'assets/sync-config.js'),'window.PASSAGE_SYNC_CONFIG = '+JSON.stringify(syncConfig)+';\n');
fs.writeFileSync(path.join(output,'.nojekyll'),'');
console.log('Ready for GitHub Pages: _site (website files and lesson source downloads only).');
