const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');
const file = process.env.CONVERTER_HTML || path.join(__dirname, '..', 'lira_txt_to_s2k.html');
const script = fs.readFileSync(file, 'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
function app() {
  const el = Object.fromEntries(['input','output','status','convertBtn','loadFileBtn','downloadBtn'].map(id => [id, {value:''}]));
  let downloads=0;
  vm.runInNewContext(script, {
    document: {getElementById: id => el[id], createElement: () => ({click: () => {downloads++;}})},
    console: {error() {}},
    Blob: class {},
    URL: {createObjectURL: () => 'blob:test', revokeObjectURL() {}}
  });
  return {
    run(input) {
      el.input.value=input;
      el.convertBtn.onclick();
      return {out:el.output.value, status:el.status.textContent};
    },
    download() {el.downloadBtn.onclick();return {downloads, status:el.status.textContent};}
  };
}
const wall = [[0,0,0],[2,0,0],[2,0,3],[0,0,3]];
const oblique = [[0,0,0],[2,2,0],[2,2,3],[0,0,3]];
const slab = [[0,0,0],[2,0,0],[2,3,0],[0,3,0]];
function fixture(pts, ids) {
  return 'Nodes\n(\n'+pts.map((p,i) => p.join(' ')+' /* '+(i+1)).join('\n')+'\n)\nElements\n(\n'+(ids.length === 4?44:42)+' 0 '+ids.join(' ')+' 101\n)';
}
for (const [name, points, ids] of [
  ['vertical',wall,[1,2,3,4]],
  ['oblique vertical',oblique,[1,2,3,4]],
  ['horizontal',slab,[1,2,3,4]],
  ['reversed winding',wall,[1,4,3,2]],
  ['rotated starting node',wall,[3,4,1,2]],
  ['triangle',oblique.slice(0,3),[1,3,2]],
  ['large world coordinates',oblique.map(p => p.map(x => x+1e6)),[1,2,3,4]]
]) {
  test(name+' preserves ordered connectivity in .s2k', () => {
    const {out,status} = app().run(fixture(points,ids));
    assert.match(status,/^Готово/);
    const row = out.split('\n').find(l => /Area=1\s+NumJoints=/.test(l));
    assert.ok(row);
    assert.deepEqual([...row.matchAll(/Joint\d+=(\d+)/g)].map(m => +m[1]), ids);
  });
}
for (const [name, points, ids, reason] of [
  ['crossed',wall,[2,3,1,4],/самопересечение/],
  ['missing',wall,[1,2,3,9],/не найдены узлы 9/],
  ['coincident',wall,[1,2,2,4],/совпадающие вершины/],
  ['collinear',[[0,0,0],[1,0,0],[2,0,0]],[1,2,3],/вырожденный/]
]) {
  test(name+' fails and cannot download a stale model', () => {
    const ui = app();
    assert.match(ui.run(fixture(wall,[1,2,3,4])).status,/^Готово/);
    assert.equal(ui.download().downloads,1);
    const err = ui.run(fixture(points,ids));
    assert.match(err.status,/^Ошибка конвертации: Пластина ЛИРА №101/);
    assert.match(err.status,reason);
    assert.equal(err.out,'');
    assert.deepEqual(ui.download(),{downloads:1,status:'Нет данных для сохранения'});
  });
}
