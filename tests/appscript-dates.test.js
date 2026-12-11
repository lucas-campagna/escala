const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const repoRoot = path.resolve(__dirname, '..');

function loadAppsScript(sourcePath, globals = {}) {
  const context = vm.createContext(globals);
  const source = fs.readFileSync(path.join(repoRoot, sourcePath), 'utf8');
  vm.runInContext(source, context, { filename: sourcePath });
  return context;
}

function loadAppsScriptFiles(sourcePaths, globals = {}) {
  const context = vm.createContext(globals);
  for (const sourcePath of sourcePaths) {
    const source = fs.readFileSync(path.join(repoRoot, sourcePath), 'utf8');
    vm.runInContext(source, context, { filename: sourcePath });
  }
  return context;
}

test('annual schedule uses ISO calendar dates and weekly=4 means every Wednesday', () => {
  const context = loadAppsScriptFiles([
    'appscript/constants.gs',
    'appscript/gerar.gs',
  ]);
  const patterns = [
    { Nome: 'Culto Dominical Matutino', Mulheres: 2, Homens: 2 },
    { Nome: 'Culto Dominical Noturno', Mulheres: 2, Homens: 2 },
    { Nome: 'Culto de Quarta-Feira', Mulheres: 1, Homens: 1, 'Ocorrência': 'semanal=4' },
  ];

  const events = Array.from(context.buildDatasEventosAno_(2027, patterns));
  const sundays = events.filter((event) => event.Tipo.includes('Dominical'));
  const wednesdays = events.filter((event) => event.Tipo.includes('Quarta'));

  assert.equal(events.length, 156);
  assert.equal(sundays.length, 104);
  assert.equal(wednesdays.length, 52);
  assert.deepEqual(
    events.slice(0, 3).map((event) => `${event.Tipo}:${event.Data}`),
    [
      'Culto Dominical Matutino:2027-01-03',
      'Culto Dominical Noturno:2027-01-03',
      'Culto de Quarta-Feira:2027-01-06',
    ],
  );
  assert.deepEqual(
    wednesdays.slice(0, 4).map((event) => event.Data),
    ['2027-01-06', '2027-01-13', '2027-01-20', '2027-01-27'],
  );
  assert.ok(wednesdays.every((event) => {
    const [year, month, day] = event.Data.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day)).getUTCDay() === 3;
  }));
});

test('Apps Script files share constants without redeclaring them', () => {
  assert.doesNotThrow(() =>
    loadAppsScriptFiles([
      'appscript/constants.gs',
      'appscript/api.gs',
      'appscript/gerar.gs',
      'appscript/eventos.gs',
      'appscript/preencher.gs',
    ]),
  );
});

test('API date normalization uses the spreadsheet timezone for Date cells', () => {
  const context = loadAppsScript('appscript/api.gs', {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSpreadsheetTimeZone: () => 'Etc/UTC',
      }),
    },
    Session: {
      getScriptTimeZone: () => 'America/Los_Angeles',
    },
    Utilities: {
      formatDate(date, timezone) {
        const parts = new Intl.DateTimeFormat('en', {
          timeZone: timezone,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).formatToParts(date);
        const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
        return `${values.year}-${values.month}-${values.day}`;
      },
    },
  });

  assert.equal(
    context.normalizeDate_(new Date('2027-01-03T00:00:00.000Z')),
    '2027-01-03',
  );
  assert.equal(context.normalizeDate_('2027-01-03'), '2027-01-03');
});


test('gerarEscalaAnual appends below existing Escala rows without clearing', () => {
  const context = loadAppsScriptFiles([
    'appscript/constants.gs',
    'appscript/gerar.gs',
  ]);

  const cleared = [];
  const writes = [];
  const escalaSheet = {
    getLastRow() { return 3; },
    getRange(row, col, rows, cols) {
      return {
        clearContent() { cleared.push([row, col, rows, cols]); },
        setValues(values) { writes.push({ row, col, rows, cols, values }); }
      };
    }
  };
  const usuariosSheet = {};
  const eventosSheet = {};
  const ss = {
    getSheetByName(name) {
      if (name === 'Escala') return escalaSheet;
      if (name === 'Usuarios') return usuariosSheet;
      if (name === 'Eventos Padrões') return eventosSheet;
      return null;
    }
  };

  context.SpreadsheetApp = { getActiveSpreadsheet: () => ss };
  context.getOrCreateSheet_ = () => escalaSheet;
  context.readUsuariosDisponiveis_ = () => ([
    { Nome: 'Ana', Sexo: 'Feminino', Escalado: true },
    { Nome: 'Joao', Sexo: 'Masculino', Escalado: true },
  ]);
  context.readEventosPadroes_ = () => ([{ Nome: 'Culto', Mulheres: 1, Homens: 1, 'Ocorrência': 'semanal=4' }]);
  context.buildDatasEventosAno_ = () => ([{ Tipo: 'Culto', Data: '2027-01-06', Mulheres: 1, Homens: 1 }]);
  context.buildUnidadesDeEscala_ = () => ([]);
  context.alocarEscalaComTimesEFrequencia_ = () => ([['Culto', '2027-01-06', 'Ana', '', 'Joao', '']]);

  const result = context.gerarEscalaAnual(2027);
  assert.equal(result.totalEventos, 1);
  assert.deepEqual(cleared, []);
  assert.equal(writes.length, 1);
  assert.deepEqual([writes[0].row, writes[0].col, writes[0].rows, writes[0].cols], [4, 1, 1, 6]);
});
