/**
 * Preenche apenas eventos novos adicionados manualmente na aba "Escala"
 * que estejam completamente vazios nas colunas de alocação (sem nenhum
 * membro já preenchido na linha). Respeita membros ativos, agrupamento por
 * "Time" e balanceamento pela contagem atual.
 */
function preencherEventosManuaisDesocupados() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheetEscala = ss.getSheetByName(CONFIG.ABA_ESCALA);
  const sheetUsuarios = ss.getSheetByName((typeof SHEETS_API !== 'undefined' && SHEETS_API.USUARIOS) ? SHEETS_API.USUARIOS : (typeof CONFIG !== 'undefined' ? (CONFIG.ABA_USUARIOS || CONFIG.ABA_MEMBROS) : 'Usuarios'));

  if (!sheetEscala || !sheetUsuarios) {
    throw new Error("Certifique-se de que as abas 'Escala' e 'Usuarios' existem.");
  }

  const dadosEscala = sheetEscala.getDataRange().getValues();
  if (dadosEscala.length < 2) return 0;

  const cabecalhoLower = dadosEscala[0].map(h => String(h || "").trim().toLowerCase());

  // Identifica colunas de Mulheres e Homens (suporta "Mulher 1", "Mulher", "Externo", "Homem 1", "Homem", "Interno")
  const colsF = [];
  const colsM = [];

  cabecalhoLower.forEach((col, idx) => {
    if (col.startsWith("mulher") || col.startsWith("externo")) {
      colsF.push(idx);
    } else if (col.startsWith("homem") || col.startsWith("interno")) {
      colsM.push(idx);
    }
  });

  if (colsF.length === 0 && colsM.length === 0) {
    throw new Error("Não foram encontradas colunas de Mulheres/Externo ou Homens/Interno na aba 'Escala'.");
  }

  const usuariosAtivos = (typeof lerUsuariosAtivos_ === 'function' ? lerUsuariosAtivos_(sheetUsuarios) : (typeof lerMembrosAtivos_ === 'function' ? lerMembrosAtivos_(sheetUsuarios) : readUsuariosDisponiveisPreencher_(sheetUsuarios)));
  if (usuariosAtivos.length === 0) {
    throw new Error("Nenhum usuário ativo/escalado encontrado na aba 'Usuarios'.");
  }

  const unidades = construirUnidadesDeTime_(usuariosAtivos);
  const contagem = {};
  const ultimoDia = {};

  for (const u of unidades) {
    for (const m of u.membros) {
      contagem[m.nome] = 0;
    }
  }

  // Contabiliza o que já está preenchido na Escala e registra a última data de cada membro
  for (let r = 1; r < dadosEscala.length; r++) {
    const row = dadosEscala[r];
    const ts = extrairTimestampLinha_(row[1]);

    for (const c of [...colsF, ...colsM]) {
      const nome = String(row[c] || "").trim();
      if (nome) {
        if (contagem[nome] !== undefined) {
          contagem[nome]++;
        }
        if (ts !== null && (!ultimoDia[nome] || ts > ultimoDia[nome])) {
          ultimoDia[nome] = ts;
        }
      }
    }
  }

  let linhasAlteradas = 0;

  // Percorre as linhas buscando eventos novos adicionados manualmente com todas as vagas vazias
  for (let r = 1; r < dadosEscala.length; r++) {
    const row = dadosEscala[r];
    const tipoEvento = String(row[0] || "").trim();
    const dataRaw = row[1];

    // Ignora linhas sem Tipo e sem Data
    if (!tipoEvento && !dataRaw) continue;

    const preenchidosF = colsF.filter(c => String(row[c] || "").trim() !== "");
    const preenchidosM = colsM.filter(c => String(row[c] || "").trim() !== "");

    // Se já houver qualquer pessoa escalada na linha, não é um evento vazio a preencher
    if (preenchidosF.length > 0 || preenchidosM.length > 0) continue;

    let vagasF = colsF.length;
    let vagasM = colsM.length;
    const vaziosF = colsF;
    const vaziosM = colsM;

    const tsEvento = extrairTimestampLinha_(dataRaw) || Date.now();
    const escolhidasF = [];
    const escolhidasM = [];
    const usadosNaLinha = new Set();

    // Médias atuais para balancear times mistos (homem + mulher)
    let somaF = 0, qtdF = 0, somaM = 0, qtdM = 0;
    for (const u of unidades) {
      for (const m of u.membros) {
        if (m.sexo === "F") { somaF += contagem[m.nome] || 0; qtdF++; }
        else if (m.sexo === "M") { somaM += contagem[m.nome] || 0; qtdM++; }
      }
    }
    const mediaF = qtdF > 0 ? somaF / qtdF : 0;
    const mediaM = qtdM > 0 ? somaM / qtdM : 0;
    const alvoTimeMisto = (mediaF + mediaM) / 2;

    while (vagasF > 0 || vagasM > 0) {
      let melhorUnidade = null;
      let melhorScore = Infinity;

      for (const u of unidades) {
        if (usadosNaLinha.has(u.id)) continue;
        if (u.qtdF > vagasF || u.qtdM > vagasM) continue;
        if (vagasF > 0 && vagasM === 0 && u.qtdF === 0) continue;
        if (vagasM > 0 && vagasF === 0 && u.qtdM === 0) continue;
        if (u.qtdF === 0 && u.qtdM === 0) continue;

        let conflitoMesmoDia = false;
        let penalidadeDistancia = 0;
        let somaContagem = 0;

        for (const m of u.membros) {
          somaContagem += contagem[m.nome] || 0;
          if (ultimoDia[m.nome] !== undefined) {
            const diffDias = Math.abs(Math.round((tsEvento - ultimoDia[m.nome]) / 86400000));
            if (diffDias === 0) conflitoMesmoDia = true;
            else if (diffDias < 7) penalidadeDistancia += (7 - diffDias) * 2.5;
          }
        }

        if (conflitoMesmoDia) continue;

        const mediaAtualUnidade = somaContagem / u.membros.length;
        const ehTimeMisto = u.qtdF > 0 && u.qtdM > 0;
        const alvoUnidade = ehTimeMisto ? alvoTimeMisto : (u.qtdF > 0 ? mediaF : mediaM);
        const score = (mediaAtualUnidade - alvoUnidade) * 15 + penalidadeDistancia + Math.random() * 0.25;

        if (score < melhorScore) {
          melhorScore = score;
          melhorUnidade = u;
        }
      }

      if (!melhorUnidade) break;

      usadosNaLinha.add(melhorUnidade.id);

      for (const m of melhorUnidade.membros) {
        if (m.sexo === "F" && vagasF > 0) {
          escolhidasF.push(m.nome);
          vagasF--;
        } else if (m.sexo === "M" && vagasM > 0) {
          escolhidasM.push(m.nome);
          vagasM--;
        }
        contagem[m.nome] = (contagem[m.nome] || 0) + 1;
        ultimoDia[m.nome] = tsEvento;
      }
    }

    for (let i = 0; i < escolhidasF.length && i < vaziosF.length; i++) {
      row[vaziosF[i]] = escolhidasF[i];
    }
    for (let i = 0; i < escolhidasM.length && i < vaziosM.length; i++) {
      row[vaziosM[i]] = escolhidasM[i];
    }

    if (escolhidasF.length > 0 || escolhidasM.length > 0) {
      linhasAlteradas++;
    }
  }

  if (linhasAlteradas > 0) {
    sheetEscala.getRange(1, 1, dadosEscala.length, dadosEscala[0].length).setValues(dadosEscala);
    if (typeof atualizarContagemUsuarios_ === 'function') { atualizarContagemUsuarios_(sheetUsuarios, contagem); } else if (typeof atualizarContagemMembros_ === 'function') { atualizarContagemMembros_(sheetUsuarios, contagem); }
    SpreadsheetApp.flush();
  }

  return linhasAlteradas;
}

function extrairTimestampLinha_(valorData) {
  if (!valorData) return null;
  if (valorData instanceof Date && !isNaN(valorData.getTime())) {
    return new Date(valorData.getFullYear(), valorData.getMonth(), valorData.getDate()).getTime();
  }
  const str = String(valorData).trim();
  const matchBR = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (matchBR) {
    const dia = parseInt(matchBR[1], 10);
    const mes = parseInt(matchBR[2], 10) - 1;
    const ano = parseInt(matchBR[3], 10);
    return new Date(ano, mes, dia).getTime();
  }
  const parsed = new Date(str);
  return !isNaN(parsed.getTime()) ? parsed.getTime() : null;
}


function readUsuariosDisponiveisPreencher_(sheet) {
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return [];
  const headers = data[0].map(h => String(h || '').trim());
  return data.slice(1).map(row => {
    const obj = {};
    headers.forEach((h, i) => { if (h) obj[h] = row[i]; });
    return obj;
  }).filter(u => {
    const nome = String(u.Nome || '').trim();
    const escalado = String(u.Escalado ?? u.Suporte ?? '').trim().toLowerCase();
    const desativado = String(u.Desativado || '').trim().toLowerCase();
    const isEscalado = escalado === 'true' || escalado === '1' || escalado === 'sim' || escalado === 'yes';
    const isDesativado = desativado === 'true' || desativado === '1' || desativado === 'sim' || desativado === 'yes';
    return nome && isEscalado && !isDesativado;
  }).map(u => ({
    nome: String(u.Nome || '').trim(),
    sexo: String(u.Sexo || '').trim().toUpperCase().startsWith('F') ? 'F' : 'M',
    time: String(u.Time || '').trim()
  }));
}
