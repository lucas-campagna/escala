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
  context.withRequestMutationLock_ = (mutation) => mutation();
  return context;
}

function makeSheet(rows) {
  const headers = rows[0];
  return {
    getLastColumn() { return headers.length; },
    getLastRow() { return rows.length; },
    getDataRange() { return { getValues() { return rows.map((row) => row.slice()); } }; },
    getRange(row, column, rowCount, columnCount) {
      return {
        getValues() {
          const result = [];
          for (let rowIndex = row - 1; rowIndex < row - 1 + rowCount; rowIndex += 1) {
            result.push(rows[rowIndex].slice(column - 1, column - 1 + columnCount));
          }
          return result;
        },
        setValues(values) {
          for (let rowIndex = 0; rowIndex < values.length; rowIndex += 1) {
            for (let columnIndex = 0; columnIndex < values[rowIndex].length; columnIndex += 1) {
              rows[row - 1 + rowIndex][column - 1 + columnIndex] = values[rowIndex][columnIndex];
            }
          }
        },
        setValue(value) { rows[row - 1][column - 1] = value; },
      };
    },
    deleteRow(row) { rows.splice(row - 1, 1); },
  };
}

function setup({ users, schedule, movements }) {
  const context = loadApi();
  const sheets = {
    Usuarios: makeSheet(users),
    Escala: makeSheet(schedule),
    'Movimentações': makeSheet(movements),
  };
  context.getRequiredSheet_ = (name) => sheets[name];
  return { context, sheets };
}

function baseUsers() {
  return [
    ['Nome', 'Sexo', 'Escalado', 'Admin', 'Desativado', 'Access Token'],
    ['Ana', 'Feminino', true, false, false, 'ana-token'],
    ['Bia', 'Feminino', true, false, false, 'bia-token'],
    ['Carlos', 'Masculino', true, false, false, 'carlos-token'],
  ];
}

function baseSchedule() {
  return [
    ['Tipo', 'Data', 'Mulher 1', 'Mulher 2', 'Homem 1', 'Homem 2'],
    ['Culto', '2027-01-03', 'Ana', '', '', ''],
    ['Culto', '2027-01-10', '', 'Bia', '', ''],
    ['Culto', '2027-01-17', 'Clara', '', 'Carlos', ''],
  ];
}

function baseMovements() {
  return [
    ['Nome', 'Origem', 'Destino'],
    ['Ana', 'Culto:2027-01-03', 'Culto:2027-01-10'],
  ];
}

test('matching movement list returns only other requests compatible with the member', () => {
  const { context } = setup({
    users: baseUsers(),
    schedule: baseSchedule(),
    movements: [
      ...baseMovements(),
      ['Bia', 'Culto:2027-01-10', 'Culto:2027-01-03'],
      ['Carlos', 'Culto:2027-01-17', 'Culto:2027-01-10'],
    ],
  });

  const result = context.doGet({
    parameter: {
      recurso: 'movimentacoes',
      acao: 'matches',
      token: 'bia-token',
    },
  });

  assert.equal(result.status, 200);
  assert.equal(result.body.count, 1);
  assert.equal(result.body.data[0].Nome, 'Ana');
  assert.equal(result.body.data[0].row, 2);
});

test('matching movement is hidden if the receiving member is already scheduled on the origin date', () => {
  const schedule = baseSchedule();
  schedule.push(['Encontro', '2027-01-03', '', 'Bia', '', '']);
  const { context } = setup({
    users: baseUsers(),
    schedule,
    movements: baseMovements(),
  });

  const result = context.handleListMatchingMovimentacoes_({ Nome: 'Bia', Sexo: 'Feminino' });

  assert.equal(result.status, 200);
  assert.equal(result.body.count, 0);
});

test('matching movement is hidden if the requester is already scheduled on the destination date', () => {
  const schedule = baseSchedule();
  schedule.push(['Encontro', '2027-01-10', 'Ana', '', '', '']);
  const { context } = setup({
    users: baseUsers(),
    schedule,
    movements: baseMovements(),
  });

  const result = context.doGet({
    parameter: {
      recurso: 'movimentacoes',
      acao: 'matches',
      token: 'bia-token',
    },
  });

  assert.equal(result.status, 200);
  assert.equal(result.body.count, 0);
});

test('matching uses the exact destination schedule entry, not only its date', () => {
  const schedule = baseSchedule();
  schedule.push(['Encontro', '2027-01-10', '', '', '', '']);
  const { context } = setup({
    users: baseUsers(),
    schedule,
    movements: [[
      'Nome',
      'Origem',
      'Destino',
    ], [
      'Ana',
      'Culto:2027-01-03',
      'Encontro:2027-01-10',
    ]],
  });

  const result = context.handleListMatchingMovimentacoes_({ Nome: 'Bia', Sexo: 'Feminino' });

  assert.equal(result.status, 200);
  assert.equal(result.body.count, 0);
});

test('matching movement rejects cross-gender assignments', () => {
  const { context } = setup({
    users: baseUsers(),
    schedule: baseSchedule(),
    movements: [['Nome', 'Origem', 'Destino'], [
      'Carlos',
      'Culto:2027-01-17',
      'Culto:2027-01-10',
    ]],
  });

  const result = context.handleListMatchingMovimentacoes_({ Nome: 'Bia', Sexo: 'Feminino' });

  assert.equal(result.status, 200);
  assert.equal(result.body.count, 0);
});

test('accepting a cross-gender movement does not change the schedule', () => {
  const { context, sheets } = setup({
    users: baseUsers(),
    schedule: baseSchedule(),
    movements: [['Nome', 'Origem', 'Destino'], [
      'Carlos',
      'Culto:2027-01-17',
      'Culto:2027-01-10',
    ]],
  });

  const result = context.handleAcceptMatchingMovimentacao_({
    row: 2,
    Nome: 'Carlos',
    Origem: 'Culto:2027-01-17',
    Destino: 'Culto:2027-01-10',
  }, { Nome: 'Bia', Sexo: 'Feminino' });

  assert.equal(result.status, 409);
  assert.equal(sheets.Escala.getDataRange().getValues()[2][3], 'Bia');
  assert.equal(sheets['Movimentações'].getLastRow(), 2);
});

test('accepting a matching movement swaps the members and removes same-origin alternatives', () => {
  const { context, sheets } = setup({
    users: baseUsers(),
    schedule: baseSchedule(),
    movements: [
      ['Nome', 'Origem', 'Destino'],
      ['Ana', 'Culto:2027-01-03', 'Culto:2027-01-10'],
      ['Ana', 'Culto:2027-01-03', 'Culto:2027-01-17'],
    ],
  });

  const result = context.doPost({
    postData: {
      contents: JSON.stringify({
        recurso: 'movimentacao',
        acao: 'accept',
        token: 'bia-token',
        row: 2,
        Nome: 'Ana',
        Origem: 'Culto:2027-01-03',
        Destino: 'Culto:2027-01-10',
      }),
    },
  });

  const scheduleRows = sheets.Escala.getDataRange().getValues();
  assert.equal(result.status, 200);
  assert.equal(scheduleRows[1][2], 'Bia');
  assert.equal(scheduleRows[2][3], 'Ana');
  assert.deepEqual(sheets['Movimentações'].getDataRange().getValues(), [
    ['Nome', 'Origem', 'Destino'],
  ]);
});

test('accepting fails closed if the recipient is already scheduled on the origin date', () => {
  const schedule = baseSchedule();
  schedule.push(['Encontro', '2027-01-03', '', 'Bia', '', '']);
  const { context, sheets } = setup({
    users: baseUsers(),
    schedule,
    movements: baseMovements(),
  });

  const result = context.handleAcceptMatchingMovimentacao_({
    row: 2,
    Nome: 'Ana',
    Origem: 'Culto:2027-01-03',
    Destino: 'Culto:2027-01-10',
  }, { Nome: 'Bia', Sexo: 'Feminino' });

  assert.equal(result.status, 409);
  assert.equal(sheets.Escala.getDataRange().getValues()[1][2], 'Ana');
  assert.equal(sheets['Movimentações'].getLastRow(), 2);
});

test('accepting a stale row cannot apply a different movement', () => {
  const { context, sheets } = setup({
    users: baseUsers(),
    schedule: baseSchedule(),
    movements: [
      ['Nome', 'Origem', 'Destino'],
      ['Carlos', 'Culto:2027-01-17', 'Culto:2027-01-10'],
    ],
  });

  const result = context.handleAcceptMatchingMovimentacao_({
    row: 2,
    Nome: 'Ana',
    Origem: 'Culto:2027-01-03',
    Destino: 'Culto:2027-01-10',
  }, { Nome: 'Bia', Sexo: 'Feminino' });

  assert.equal(result.status, 409);
  assert.equal(sheets.Escala.getDataRange().getValues()[1][2], 'Ana');
  assert.equal(sheets['Movimentações'].getLastRow(), 2);
});

test('support users cannot accept a matching movement through the API', () => {
  const users = baseUsers();
  users[2][2] = false;
  const { context, sheets } = setup({
    users,
    schedule: baseSchedule(),
    movements: baseMovements(),
  });

  const result = context.doPost({
    postData: {
      contents: JSON.stringify({
        recurso: 'movimentacao',
        acao: 'accept',
        token: 'bia-token',
        row: 2,
        Nome: 'Ana',
        Origem: 'Culto:2027-01-03',
        Destino: 'Culto:2027-01-10',
      }),
    },
  });

  assert.equal(result.status, 403);
  assert.equal(result.body.code, 'ROLE_FORBIDDEN');
  assert.equal(sheets.Escala.getDataRange().getValues()[1][2], 'Ana');
  assert.equal(sheets['Movimentações'].getLastRow(), 2);
});
