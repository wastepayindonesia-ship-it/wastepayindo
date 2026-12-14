import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const script=path.resolve('scripts/audit-publication.py');
const dirs:string[]=[];
afterEach(()=>{for(const p of dirs.splice(0))rmSync(p,{recursive:true,force:true});});
function repo(){const p=mkdtempSync(path.join(tmpdir(),'publication-synthetic-'));dirs.push(p);git(p,'init','-q');git(p,'config','user.name','Synthetic scanner');git(p,'config','user.email','scanner'+'@'+'example.invalid');return p;}
function git(cwd:string,...args:string[]){const result=spawnSync('git',args,{cwd,encoding:'utf8'});if(result.status!==0)throw new Error('Synthetic git fixture failed');}
function commit(p:string){git(p,'add','.');git(p,'commit','-qm','synthetic fixture');}
function scan(p:string){return spawnSync('python3',[script],{cwd:p,encoding:'utf8'});}
function reviewed(p:string){const body='export const publicExample = "example'+'@'+'example.invalid";\n';writeFileSync(path.join(p,'example.ts'),body);mkdirSync(path.join(p,'scripts'));writeFileSync(path.join(p,'scripts/publication-contact-review.json'),JSON.stringify({version:1,entries:[{sha256:createHash('sha256').update(body).digest('hex'),category:'public-business-ui-and-examples'}]}));}
describe('exact-blob contact review never waives credentials or ancestry',()=>{
 it('allows an explicitly reviewed non-personal contact blob',()=>{const p=repo();reviewed(p);commit(p);const r=scan(p);expect(r.status).toBe(0);expect(JSON.parse(r.stdout).reviewed_contact_blobs).toBe(1);});
 it('blocks changes to a reviewed blob until re-review',()=>{const p=repo();reviewed(p);commit(p);writeFileSync(path.join(p,'example.ts'),'export const email = "changed'+'@'+'example.invalid";');commit(p);expect(scan(p).status).toBe(1);});
 it('does not use another tree manifest to waive an unreviewed historical blob',()=>{const p=repo();reviewed(p);commit(p);unlinkSync(path.join(p,'scripts/publication-contact-review.json'));commit(p);expect(scan(p).status).toBe(1);});
 it('does not waive a credential URI even if its exact hash is reviewed as a contact',()=>{const p=repo();const body='postgresql:'+'//synthetic:nonsecret'+'@localhost/local';writeFileSync(path.join(p,'example.ts'),body);mkdirSync(path.join(p,'scripts'));writeFileSync(path.join(p,'scripts/publication-contact-review.json'),JSON.stringify({version:1,entries:[{sha256:createHash('sha256').update(body).digest('hex'),category:'public-business-ui-and-examples'}]}));commit(p);expect(scan(p).status).toBe(1);expect(JSON.parse(scan(p).stdout).findings.credential_uri).toBeGreaterThan(0);});
});
