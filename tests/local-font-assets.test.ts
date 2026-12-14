import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

describe('deterministic licensed application typography',()=>{
 it('builds from reviewed local font sources rather than a live Google stylesheet',()=>{
  const layout=readFileSync('src/app/layout.tsx','utf8');expect(layout).toContain('next/font/local');expect(layout).not.toContain('next/font/google');
 });
 it('ships exactly the three public WOFF2 assets with matching provenance and licences',()=>{
  const sources=JSON.parse(readFileSync('src/app/fonts/SOURCES.json','utf8')) as {fonts:{name:string;sha256:string;source:string}[]};
  expect(sources.fonts).toHaveLength(3);
  for(const font of sources.fonts){
   const bytes=readFileSync(`src/app/fonts/${font.name}-latin.woff2`);
   expect(bytes.subarray(0,4).toString()).toBe('wOF2');expect(createHash('sha256').update(bytes).digest('hex')).toBe(font.sha256);
   expect(new URL(font.source).hostname).toBe('fonts.gstatic.com');
   expect(readFileSync(`src/app/fonts/${font.name}-OFL.txt`,'utf8')).toContain('SIL OPEN FONT LICENSE');
  }
 });
});
