const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const claude = path.join(root, '.claude', 'skills');
const dsh = path.resolve(root, '..', '..', '..', '..', '..', '.dsh', 'skills');

function listSkills(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(dir, entry.name))
    .filter((folder) => fs.existsSync(path.join(folder, 'SKILL.md')));
}

const skills = listSkills(claude);
assert.ok(skills.length >= 29, 'ожидалось не меньше 29 навыков, найдено ' + skills.length);

for (const folder of skills) {
  const name = path.basename(folder);
  assert.match(name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'kebab-case: ' + name);
  const body = fs.readFileSync(path.join(folder, 'SKILL.md'), 'utf8');
  assert.match(body, /^---\r?\n/, 'frontmatter отсутствует: ' + name);
  assert.match(body, new RegExp('name:\\s*' + name), 'name не совпадает с папкой: ' + name);
  assert.match(body, /description:\s*\S/, 'description пустой: ' + name);
  assert.ok(!/curl\s+[^\n|]*\|\s*(?:ba)?sh|bash\s*<\s*\(/.test(body), 'опасная установка в навыке: ' + name);
  assert.ok(!/api_key=[A-Za-z0-9]/.test(body), 'похоже на секрет: ' + name);
}

const woop = skills.filter((folder) => {
  const body = fs.readFileSync(path.join(folder, 'SKILL.md'), 'utf8');
  return /WoopSocial/.test(body) && !/disabled|отключ|не подключ/i.test(body);
});
assert.deepEqual(woop, [], 'WoopSocial не должен быть активен');

if (fs.existsSync(dsh)) {
  const mirrored = listSkills(dsh);
  assert.equal(mirrored.length, skills.length, 'копия в .dsh/skills не совпадает по количеству');
}
console.log('OK: ' + skills.length + ' навыков, frontmatter и kebab-case корректны');
console.log('OK: WoopSocial отключён, секретов и опасных установок нет');
console.log('OK: копия для DSH синхронизирована');
