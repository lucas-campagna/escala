const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const repoRoot = path.resolve(__dirname, '..');

function loadApi() {
  const context = vm.createContext({});
  for (const sourcePath of ['appscript/constants.gs', 'appscript/api.gs']) {
    const source = fs.readFileSync(path.join(repoRoot, sourcePath), 'utf8');
    vm.runInContext(source, context, { filename: sourcePath });
  }
  context.jsonResponse_ = (body, status) => ({ body, status });
  return context;
}

test('batch create validates items and writes all movements with one range update', () => {
  const context = loadApi();
  const rangeWrites = [];
  const sheet = {
    getLastRow: () => 1,
    getRange(row, column, rowCount, columnCount) {
      assert.deepEqual([row, column, rowCount, columnCount], [2, 1, 2, 3]);
      return {
        setValues(rows) {
          rangeWrites.push(rows);
        },
      };
    },
  };

  context.getRequiredSheet_ = () => sheet;
  context.getSheetHeaders_ = () => ['Nome', 'Origem', 'Destino'];
  context.validateAndNormalizeMovimentacaoPayload_ = (item, memberName) => {
    if (!item.Origem || !item.Destino) throw new Error('Invalid movement');
    return { Nome: memberName, Origem: item.Origem, Destino: item.Destino };
  };

  const result = context.handleCreateMovimentacoes_(
    {
      items: [
        { Origem: 'Culto:2027-01-03', Destino: 'Culto:2027-01-10' },
        { Origem: 'Culto:2027-01-03', Destino: 'Quarta:2027-01-13' },
      ],
    },
    'Ana',
  );

  assert.equal(result.status, 201);
  assert.equal(result.body.count, 2);
  assert.equal(result.body.items[0].row, 2);
  assert.equal(result.body.items[1].row, 3);
  assert.equal(rangeWrites.length, 1);
  assert.deepEqual(rangeWrites[0], [
    ['Ana', 'Culto:2027-01-03', 'Culto:2027-01-10'],
    ['Ana', 'Culto:2027-01-03', 'Quarta:2027-01-13'],
  ]);
});

test('batch delete checks ownership before deleting any row and deletes bottom-up', () => {
  const context = loadApi();
  const records = new Map([
    [2, { Nome: 'Ana', Origem: 'Culto:2027-01-03', Destino: 'Culto:2027-01-10' }],
    [3, { Nome: 'Ana', Origem: 'Culto:2027-01-03', Destino: 'Quarta:2027-01-13' }],
    [4, { Nome: 'Ana', Origem: 'Culto:2027-01-03', Destino: 'Culto:2027-01-17' }],
  ]);
  const deletedRows = [];
  const sheet = {
    deleteRow(row) {
      deletedRows.push(row);
      records.delete(row);
    },
  };

  context.getRequiredSheet_ = () => sheet;
  context.readSingleRowAsObject_ = (_sheet, row) => records.get(row) || null;

  const result = context.handleDeleteMovimentacoes_({ rows: [2, 4, 3] }, 'Ana');
  assert.equal(result.status, 200);
  assert.deepEqual(deletedRows, [4, 3, 2]);
  assert.deepEqual(Array.from(result.body.deletedRows), [2, 4, 3]);
  assert.equal(result.body.items.length, 3);
  assert.equal(records.size, 0);

  records.set(2, { Nome: 'Ana', Origem: 'Culto:2027-01-03', Destino: 'Culto:2027-01-10' });
  records.set(3, { Nome: 'Outra Pessoa', Origem: 'Culto:2027-01-03', Destino: 'Culto:2027-01-17' });
  deletedRows.length = 0;

  const forbidden = context.handleDeleteMovimentacoes_({ rows: [2, 3] }, 'Ana');
  assert.equal(forbidden.status, 403);
  assert.equal(forbidden.body.code, 'FORBIDDEN_OWNER_MISMATCH');
  assert.deepEqual(deletedRows, []);
  assert.equal(records.size, 2);
});
