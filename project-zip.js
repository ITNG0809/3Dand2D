// プロジェクトのZIP入出力(ファイル名はフォルダなしのフラット)。ZIP化そのものは呼び出し側(fflate)が行う。
import { migrateProject } from './engine-project.js';
const enc = s => new TextEncoder().encode(s), dec = b => new TextDecoder().decode(b);
export const assetFileName = a => 'asset__' + a.id + '__' + a.name.replace(/[\\/:*?"<>|]/g, '_');

export async function projectToFiles(project, getBlob) {
  const files = { 'project.json': enc(JSON.stringify(project, null, 2)) }, missing = [];
  for (const a of project.assets) {
    const b = await getBlob(a.id);
    if (!b) { missing.push(a.name); continue; }
    files[assetFileName(a)] = new Uint8Array(await b.arrayBuffer());
  }
  return { files, missing };
}
export function filesToProject(files) {
  if (!files['project.json']) throw new Error('project.json が見つかりません(プロジェクトのZIPではありません)');
  let raw; try { raw = JSON.parse(dec(files['project.json'])); } catch (_) { throw new Error('project.json を読み取れません'); }
  const project = migrateProject(raw), assetData = new Map();
  for (const [name, data] of Object.entries(files)) { const m = /^asset__(a\d+)__/.exec(name); if (m) assetData.set(m[1], data); }
  const missing = project.assets.filter(a => !assetData.has(a.id)).map(a => a.name);
  return { project, assetData, missing };
}
