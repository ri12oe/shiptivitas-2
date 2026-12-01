const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const createApp = require('./app');

async function fixture(t, filename = ':memory:') {
  const db = new Database(filename);
  db.exec(`
    create table clients (id integer primary key, name text not null, description text, status text, priority integer);
    insert into clients values
      (1, 'A', '', 'backlog', 1), (2, 'B', '', 'backlog', 2),
      (3, 'C', '', 'backlog', 3), (4, 'D', '', 'in-progress', 1);
  `);
  const server = createApp(db).listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(() => {
    db.close();
    resolve();
  })));
  const base = `http://127.0.0.1:${server.address().port}/api/v1/clients`;
  async function request(path = '', body) {
    const response = await fetch(base + path, body === undefined ? {} : {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const data = response.headers.get('content-type').includes('application/json')
      ? await response.json() : await response.text();
    return { status: response.status, data };
  }
  return { db, request };
}

function lane(rows, status) {
  return rows.filter(row => row.status === status).map(row => [row.id, row.priority]);
}

test('moves and reorders cards with contiguous persisted positions', async t => {
  const { request } = await fixture(t);
  let result = await request('/1', { priority: 3 });
  assert.equal(result.status, 200);
  assert.deepEqual(lane(result.data, 'backlog'), [[2, 1], [3, 2], [1, 3]]);
  result = await request('/1', { priority: 1 });
  assert.deepEqual(lane(result.data, 'backlog'), [[1, 1], [2, 2], [3, 3]]);
  result = await request('/2', { status: 'in-progress', priority: 1 });
  assert.deepEqual(lane(result.data, 'backlog'), [[1, 1], [3, 2]]);
  assert.deepEqual(lane(result.data, 'in-progress'), [[2, 1], [4, 2]]);
  result = await request('/4', { status: 'complete' });
  assert.deepEqual(lane(result.data, 'complete'), [[4, 1]]);
  result = await request('/4', { status: 'backlog' });
  assert.deepEqual(lane(result.data, 'backlog'), [[1, 1], [3, 2], [4, 3]]);
  result = await request('/3', { status: 'backlog' });
  assert.deepEqual(lane(result.data, 'backlog'), [[1, 1], [3, 2], [4, 3]]);
  const read = await request('?status=backlog');
  assert.deepEqual(read.data.map(item => [item.id, item.priority]), [[1, 1], [3, 2], [4, 3]]);
});

test('rejects invalid requests without changing the board', async t => {
  const { request } = await fixture(t);
  const before = (await request()).data;
  for (const [path, body] of [
    ['/1x', {}], ['/999', {}], ['/1', { status: 'unknown' }],
    ['/1', { priority: 0 }], ['/1', { priority: 1.5 }],
    ['/1', { priority: '1' }], ['/1', { priority: 4 }],
    ['/1', { status: 'complete', priority: 2 }],
  ]) {
    const result = await request(path, body);
    assert.equal(result.status, 400, `${path} ${JSON.stringify(body)}`);
    assert.ok(result.data.message);
  }
  assert.equal((await request('?status=invalid')).status, 400);
  assert.deepEqual((await request()).data, before);
});

test('rejects inconsistent lane order and rolls back database errors', async t => {
  const { db, request } = await fixture(t);
  db.prepare('update clients set priority = 5 where id = 2').run();
  assert.equal((await request('/1', { priority: 2 })).status, 409);
  db.prepare('update clients set priority = 2 where id = 2').run();
  const before = (await request()).data;
  db.exec("create trigger fail_move before update on clients when old.id = 2 begin select raise(abort, 'test failure'); end");
  assert.equal((await request('/1', { status: 'complete' })).status, 500);
  assert.deepEqual((await request()).data, before);
});

test('persists moves to disk for a new database connection', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'shiptivitas-test-'));
  const filename = path.join(directory, 'clients.db');
  const { request } = await fixture(t, filename);
  t.after(() => {
    fs.unlinkSync(filename);
    fs.rmdirSync(directory);
  });
  assert.equal((await request('/1', { status: 'complete' })).status, 200);
  assert.equal((await request('/3', { priority: 1 })).status, 200);
  const reopened = new Database(filename, { readonly: true });
  assert.deepEqual(reopened.prepare('select status, priority from clients where id = 1').get(), {
    status: 'complete', priority: 1,
  });
  assert.deepEqual(reopened.prepare("select id, priority from clients where status = 'backlog' order by priority").all(), [
    { id: 3, priority: 1 }, { id: 2, priority: 2 },
  ]);
  reopened.close();
});
