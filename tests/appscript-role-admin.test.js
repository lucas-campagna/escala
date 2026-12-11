const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const repoRoot = path.resolve(__dirname, '..');

function loadApi() {
  const context = vm.createContext({ console });
  for (const sourcePath of ['appscript/constants.gs', 'appscript/api.gs']) {
    const source = fs.readFileSync(path.join(repoRoot, sourcePath), 'utf8');
    vm.runInContext(source, context, { filename: sourcePath });
  }
  context.jsonResponse_ = (body, status) => ({ body, status });
  return context;
}

function makeSheet(rows) {
  const headers = rows[0];
  return {
    getLastColumn() { return headers.length; },
    getLastRow() { return rows.length; },
    getDataRange() { return { getValues() { return rows.map(r => r.slice()); } }; },
    getRange(row, col, numRows, numCols) {
      return {
        getValues() {
          const out = [];
          for (let r = row - 1; r < row - 1 + numRows; r++) {
            out.push(rows[r].slice(col - 1, col - 1 + numCols));
          }
          return out;
        },
        setValues(values) {
          for (let i = 0; i < values.length; i++) {
            for (let j = 0; j < values[i].length; j++) {
              rows[row - 1 + i][col - 1 + j] = values[i][j];
            }
          }
        },
        setValue(value) { rows[row - 1][col - 1] = value; }
      };
    },
    deleteRow(row) { rows.splice(row - 1, 1); }
  };
}

test('admin role overrides escalado and gets named escala', () => {
  const context = loadApi();
  const usuariosRows = [
    ['Nome', 'Access Token', 'Escalado', 'Admin', 'Desativado'],
    ['Admin', 'tok', true, true, false],
  ];
  const escalaRows = [
    ['Tipo', 'Data', 'Mulher 1', 'Mulher 2', 'Homem 1', 'Homem 2'],
    ['Culto', '2027-01-03', 'Ana', '', 'Joao', ''],
  ];
  const sheets = { Usuarios: makeSheet(usuariosRows), Escala: makeSheet(escalaRows) };
  context.getRequiredSheet_ = (name) => sheets[name];
  context.readSheetWithRowNumbers_ = (name) => {
    const values = sheets[name].getDataRange().getValues();
    const headers = values[0];
    return values.slice(1).map((row, i) => ({ row: i + 2, data: Object.fromEntries(headers.map((h, idx) => [h, row[idx]])) }));
  };

  const res = context.handleGetEscala_({}, { Nome: 'Admin', Admin: true, Escalado: true });
  assert.equal(res.status, 200);
  assert.equal(res.body.admin, true);
  assert.equal(res.body.data[0]['Mulher 1'], 'Ana');
});

test('support (not escalado, not admin) gets redacted escala', () => {
  const context = loadApi();
  const escalaRows = [
    ['Tipo', 'Data', 'Mulher 1', 'Mulher 2', 'Homem 1', 'Homem 2'],
    ['Culto', '2027-01-03', 'Ana', '', 'Joao', ''],
  ];
  const sheets = { Escala: makeSheet(escalaRows) };
  context.getRequiredSheet_ = (name) => sheets[name];
  context.readSheetWithRowNumbers_ = (name) => {
    const values = sheets[name].getDataRange().getValues();
    const headers = values[0];
    return values.slice(1).map((row, i) => ({ row: i + 2, data: Object.fromEntries(headers.map((h, idx) => [h, row[idx]])) }));
  };
  const res = context.handleGetEscala_({}, { Nome: 'Sup', Admin: false, Escalado: false });
  assert.equal(res.body.admin, false);
  assert.equal(res.body.escalado, false);
  assert.equal(res.body.data[0]['Mulher 1'], undefined);
  assert.equal(res.body.data[0].quantidade_nomes, 2);
});

test('validateRequestAccess_ inverts escalado and blocks admin for owner request resources', () => {
  const context = loadApi();
  const usuariosRows = [
    ['Nome', 'Access Token', 'Escalado', 'Admin', 'Desativado'],
    ['Ana', 't1', true, false, false],
    ['Sup', 't2', false, false, false],
    ['Adm', 't3', false, true, false],
  ];
  const sheets = { Usuarios: makeSheet(usuariosRows) };
  context.getRequiredSheet_ = (name) => sheets[name];
  context.readSheetWithRowNumbers_ = (name) => {
    const values = sheets[name].getDataRange().getValues();
    const headers = values[0];
    return values.slice(1).map((row, i) => ({ row: i + 2, data: Object.fromEntries(headers.map((h, idx) => [h, row[idx]])) }));
  };

  assert.equal(context.validateRequestAccess_({ Nome: 'Ana', Escalado: true, Admin: false }, 'movimentacoes'), null);
  assert.equal(context.validateRequestAccess_({ Nome: 'Ana', Escalado: true, Admin: false }, 'pedidos').status, 403);
  assert.equal(context.validateRequestAccess_({ Nome: 'Sup', Escalado: false, Admin: false }, 'pedidos'), null);
  assert.equal(context.validateRequestAccess_({ Nome: 'Sup', Escalado: false, Admin: false }, 'movimentacoes').status, 403);
  assert.equal(context.validateRequestAccess_({ Nome: 'Adm', Escalado: false, Admin: true }, 'pedidos').status, 403);
  assert.equal(context.validateRequestAccess_({ Nome: 'Adm', Escalado: false, Admin: true }, 'movimentacoes').status, 403);
});

test('admin approve movimentacao swaps names in escala and deletes same-origin options for same user', () => {
  const context = loadApi();
  const usuariosRows = [
    ['Nome', 'Access Token', 'Escalado', 'Admin', 'Desativado', 'Sexo'],
    ['Ana', 't1', true, false, false, 'Feminino'],
    ['Bia', 't2', true, false, false, 'Feminino'],
    ['Adm', 't3', false, true, false, 'Masculino'],
  ];
  const escalaRows = [
    ['Tipo', 'Data', 'Mulher 1', 'Mulher 2', 'Homem 1', 'Homem 2'],
    ['Culto', '2027-01-03', 'Ana', '', 'Joao', ''],
    ['Culto', '2027-01-10', 'Bia', '', 'Carlos', ''],
  ];
  const movRows = [
    ['Nome', 'Origem', 'Destino'],
    ['Ana', 'Culto:2027-01-03', 'Culto:2027-01-10'],
    ['Ana', 'Culto:2027-01-03', 'Culto:2027-01-17'],
    ['Bia', 'Culto:2027-01-10', 'Culto:2027-01-03'],
  ];
  const sheets = { Usuarios: makeSheet(usuariosRows), Escala: makeSheet(escalaRows), 'Movimentações': makeSheet(movRows) };
  context.getRequiredSheet_ = (name) => sheets[name];
  context.readSheetWithRowNumbers_ = (name) => {
    const values = sheets[name].getDataRange().getValues();
    const headers = values[0];
    return values.slice(1).map((row, i) => ({ row: i + 2, data: Object.fromEntries(headers.map((h, idx) => [h, row[idx]])) }));
  };
  context.withRequestMutationLock_ = (fn) => fn();

  const res = context.handleAdminApproveMovimentacao_({ row: 2 });
  assert.equal(res.status, 200);
  const escalaValues = sheets.Escala.getDataRange().getValues();
  assert.equal(escalaValues[1][2], 'Bia'); // origem Mulher 1 swapped
  assert.equal(escalaValues[2][2], 'Ana'); // destino Mulher 1
  const movValues = sheets['Movimentações'].getDataRange().getValues();
  assert.deepEqual(movValues.slice(1).map(r => r[0]), ['Bia']);
});
