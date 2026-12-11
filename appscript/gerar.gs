function gerarEscalaAnual(ano) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const escalaSheet = getOrCreateSheet_(ss, SHEETS_API.ESCALA, [
    'Tipo', 'Data', 'Mulher 1', 'Mulher 2', 'Homem 1', 'Homem 2'
  ]);
  const usuariosSheet = ss.getSheetByName(SHEETS_API.USUARIOS);
  const eventosSheet = ss.getSheetByName(SHEETS_API.EVENTOS_PADROES);

  if (!usuariosSheet || !eventosSheet) {
    throw new Error('Abas "Usuarios" e "Eventos Padrões" são obrigatórias.');
  }

  const targetYear = Number(ano) || new Date().getFullYear() + 1;
  const usuariosDisponiveis = readUsuariosDisponiveis_(usuariosSheet);
  const mulheres = usuariosDisponiveis.filter(m => String(m.Sexo || '').trim().toLowerCase() === 'feminino');
  const homens = usuariosDisponiveis.filter(m => String(m.Sexo || '').trim().toLowerCase() === 'masculino');

  if (mulheres.length === 0 || homens.length === 0) {
    throw new Error('É necessário ter usuários disponíveis (Escalado marcado) de ambos os sexos na aba "Usuarios".');
  }

  const padroes = readEventosPadroes_(eventosSheet);
  const datasDoAno = buildDatasEventosAno_(targetYear, padroes);

  // Frequência base por sexo e grupo (média ponderada pelo sexo dos membros do grupo)
  const totalSlotsMulheres = datasDoAno.reduce((acc, ev) => acc + Math.max(0, Number(ev.Mulheres) || 0), 0);
  const totalSlotsHomens = datasDoAno.reduce((acc, ev) => acc + Math.max(0, Number(ev.Homens) || 0), 0);

  const freqBaseMulher = mulheres.length > 0 ? totalSlotsMulheres / mulheres.length : 0;
  const freqBaseHomem = homens.length > 0 ? totalSlotsHomens / homens.length : 0;

  const unidades = buildUnidadesDeEscala_(usuariosDisponiveis, freqBaseMulher, freqBaseHomem);
  const linhasEscala = alocarEscalaComTimesEFrequencia_(datasDoAno, unidades);

  // Acrescenta abaixo na aba 'Escala' (sem limpar/repor linhas existentes)
  if (linhasEscala.length > 0) {
    const startRow = Math.max(escalaSheet.getLastRow() + 1, 2);
    escalaSheet.getRange(startRow, 1, linhasEscala.length, 6).setValues(linhasEscala);
  }

  return {
    ano: targetYear,
    totalEventos: linhasEscala.length
  };
}

/**
 * Agrupa pessoas do mesmo Time em uma unidade indivisível (quando possível)
 * e calcula a frequência-alvo da unidade como média entre os sexos dos membros pertencentes:
 * - frequência por sexo = total_slots_sexo / qtd_membros_sexo
 * - frequência média do grupo = média das frequências dos sexos presentes no grupo
 *   (equivalente a média ponderada pela composição por sexo do grupo).
 */
function buildUnidadesDeEscala_(membrosDisponiveis, freqBaseMulher, freqBaseHomem) {
  const gruposPorTime = new Map();
  const avulsos = [];

  membrosDisponiveis.forEach((m, idx) => {
    const timeKey = normalizeTime_(m.Time);
    if (!timeKey) {
      avulsos.push({
        id: 'solo_' + idx,
        timeKey: '',
        membros: [m],
        ordemInicial: idx
      });
    } else {
      if (!gruposPorTime.has(timeKey)) {
        gruposPorTime.set(timeKey, []);
      }
      gruposPorTime.get(timeKey).push({ membro: m, ordemInicial: idx });
    }
  });

  const unidades = [];

  gruposPorTime.forEach((itens, timeKey) => {
    const membrosGrupo = itens.map(x => x.membro);
    const minOrdem = Math.min(...itens.map(x => x.ordemInicial));
    unidades.push({
      id: 'time_' + timeKey,
      timeKey: timeKey,
      membros: membrosGrupo,
      ordemInicial: minOrdem
    });
  });

  const todas = unidades.concat(avulsos).sort((a, b) => a.ordemInicial - b.ordemInicial);

  return todas.map(u => {
    const freqs = [];
    const temMulher = u.membros.some(m => String(m.Sexo || '').trim().toLowerCase() === 'feminino');
    const temHomem = u.membros.some(m => String(m.Sexo || '').trim().toLowerCase() === 'masculino');

    if (temMulher) freqs.push(freqBaseMulher);
    if (temHomem) freqs.push(freqBaseHomem);

    const freqAlvo = freqs.length > 0
      ? freqs.reduce((a, b) => a + b, 0) / freqs.length
      : 0;

    return {
      id: u.id,
      timeKey: u.timeKey,
      membros: u.membros,
      freqAlvo: freqAlvo,
      alocacoes: 0,
      ultimaData: null
    };
  });
}

function alocarEscalaComTimesEFrequencia_(datasDoAno, unidades) {
  return datasDoAno.map(item => {
    const qtdMulheres = Math.max(0, Number(item.Mulheres) || 0);
    const qtdHomens = Math.max(0, Number(item.Homens) || 0);

    let vagasM = qtdMulheres;
    let vagasH = qtdHomens;
    const mulheresEscolhidas = [];
    const homensEscolhidos = [];
    const usadasNesteEvento = new Set();

    while (vagasM > 0 || vagasH > 0) {
      let melhorUnidade = null;
      let melhorScore = Infinity;

      for (let i = 0; i < unidades.length; i++) {
        const u = unidades[i];
        if (usadasNesteEvento.has(u.id)) continue;

        const mNoGrupo = u.membros.filter(m => String(m.Sexo || '').trim().toLowerCase() === 'feminino').length;
        const hNoGrupo = u.membros.filter(m => String(m.Sexo || '').trim().toLowerCase() === 'masculino').length;

        // Respeita o grupo inteiro sempre que couber nas vagas restantes do evento
        const cabeInteiro = mNoGrupo <= vagasM && hNoGrupo <= vagasH;
        // Caso o grupo seja maior que as vagas restantes (ex.: culto de quarta com 1M/1H e casal no mesmo Time),
        // só permite usar parcialmente se não houver unidade menor que caiba inteira
        const podeParcial = !cabeInteiro && (
          (vagasM > 0 && mNoGrupo > 0) || (vagasH > 0 && hNoGrupo > 0)
        );

        if (!cabeInteiro && !podeParcial) continue;

        const ratioAtual = u.freqAlvo > 0 ? u.alocacoes / u.freqAlvo : u.alocacoes;
        const penalidadeParcial = cabeInteiro ? 0 : 1000;
        const penalidadeMesmoDia = u.ultimaData === item.Data ? 50 : 0;
        const score = penalidadeParcial + penalidadeMesmoDia + ratioAtual + (i * 0.0001);

        if (score < melhorScore) {
          melhorScore = score;
          melhorUnidade = u;
        }
      }

      if (!melhorUnidade) break;

      let alocouAlguma = false;
      melhorUnidade.membros.forEach(m => {
        const sexo = String(m.Sexo || '').trim().toLowerCase();
        if (sexo === 'feminino' && vagasM > 0) {
          mulheresEscolhidas.push(m.Nome);
          vagasM--;
          alocouAlguma = true;
        } else if (sexo === 'masculino' && vagasH > 0) {
          homensEscolhidos.push(m.Nome);
          vagasH--;
          alocouAlguma = true;
        }
      });

      if (!alocouAlguma) break;

      usadasNesteEvento.add(melhorUnidade.id);
      melhorUnidade.alocacoes += 1;
      melhorUnidade.ultimaData = item.Data;
    }

    return [
      item.Tipo,
      item.Data,
      mulheresEscolhidas[0] || '',
      mulheresEscolhidas[1] || '',
      homensEscolhidos[0] || '',
      homensEscolhidos[1] || ''
    ];
  });
}

function normalizeTime_(val) {
  if (val === null || val === undefined || val === '') return '';
  const str = String(val).trim();
  if (!str) return '';
  const num = Number(str);
  return Number.isNaN(num) ? str.toLowerCase() : String(num);
}

function readUsuariosDisponiveis_(sheet) {
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return [];
  const headers = data[0].map(h => String(h || '').trim());

  return data.slice(1)
    .map(row => {
      const obj = {};
      headers.forEach((h, i) => { if (h) obj[h] = row[i]; });
      return obj;
    })
    .filter(m => {
      const nome = String(m.Nome || '').trim();
      const escalado = String(m.Escalado || m.Suporte || '').trim().toLowerCase();
      const isEscalado = escalado === 'true' || escalado === '1' || escalado === 'sim' || escalado === 'yes';
      const desativado = String(m.Desativado || '').trim().toLowerCase();
      const isDesativado = desativado === 'true' || desativado === '1' || desativado === 'sim' || desativado === 'yes';
      return nome !== '' && isEscalado && !isDesativado;
    });
}

function readEventosPadroes_(sheet) {
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return [];
  const headers = data[0].map(h => String(h || '').trim());

  return data.slice(1)
    .map(row => {
      const obj = {};
      headers.forEach((h, i) => { if (h) obj[h] = row[i]; });
      return obj;
    })
    .filter(ev => String(ev.Nome || '').trim() !== '');
}

function buildDatasEventosAno_(ano, padroes) {
  const eventos = [];
  const year = Number(ano);
  const startUtc = Date.UTC(year, 0, 1);
  const endUtc = Date.UTC(year + 1, 0, 1);

  // Build date-only values in UTC so script/spreadsheet timezone differences
  // cannot move a generated event to the previous or next calendar day.
  for (let timestamp = startUtc; timestamp < endUtc; timestamp += 86400000) {
    const date = new Date(timestamp);
    const dayOfWeek = date.getUTCDay(); // 0 = Sunday, 3 = Wednesday
    const dateStr = formatDateKeyISO_(date);

    padroes.forEach(p => {
      const nome = String(p.Nome || '').trim();
      const ocorrencia = String(p['Ocorrência'] || p.Ocorrencia || '').trim().toLowerCase();
      const weeklyMatch = ocorrencia.match(/semanal=(\d+)/);

      if (weeklyMatch) {
        // The sheet uses 1=Sunday, 2=Monday, ..., 4=Wednesday, ..., 7=Saturday.
        // This is a day-of-week value, not the ordinal week of the month.
        const targetWeekday = Number(weeklyMatch[1]);
        if (targetWeekday < 1 || targetWeekday > 7 || dayOfWeek !== targetWeekday - 1) {
          return;
        }

        eventos.push({
          Tipo: nome,
          Data: dateStr,
          Mulheres: p.Mulheres,
          Homens: p.Homens
        });
        return;
      }

      // Preserve the defaults for patterns that don't specify a weekday.
      if (dayOfWeek === 0 && nome.toLowerCase().includes('dominical')) {
        eventos.push({
          Tipo: nome,
          Data: dateStr,
          Mulheres: p.Mulheres,
          Homens: p.Homens
        });
      } else if (dayOfWeek === 3 && nome.toLowerCase().includes('quarta')) {
        eventos.push({
          Tipo: nome,
          Data: dateStr,
          Mulheres: p.Mulheres,
          Homens: p.Homens
        });
      }
    });
  }

  eventos.sort((a, b) => a.Data.localeCompare(b.Data));
  return eventos;
}

function formatDateKeyISO_(date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return year + '-' + month + '-' + day;
}

function getOrCreateSheet_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  return sheet;
}
