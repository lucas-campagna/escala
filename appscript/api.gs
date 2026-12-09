/**
 * Google Apps Script - API GET e POST (CRUD) para Escala, Pedidos e Movimentações
 *
 * Regras aplicadas:
 * - Usuário identifica-se enviando Access Token (`token`, `access_token` ou `accessToken`)
 *   junto aos dados da requisição (query string em GET ou corpo JSON em POST).
 * - Visualização de 'Escala' (GET):
 *   - Se `Suporte` estiver marcado (TRUE) em 'Membros': NÃO retorna nomes; retorna apenas
 *     `Tipo`, `Data` e a quantidade de nomes (`quantidade_nomes`).
 *   - Se `Suporte` NÃO estiver marcado: retorna os nomes (`Mulher 1`, `Mulher 2`, `Homem 1`, `Homem 2`).
 * - CRUD completo em 'Pedidos' (`Data`, `Requerente`, `Evento`, `Recorrência`, `Tamanho`)
 *   e em 'Movimentações' (`Nome`, `Origem`, `Destino`).
 * - `Origem` e `Destino` usam formato composto `Tipo:YYYY-MM-DD`.
 * - NUNCA escreve diretamente na aba 'Escala'.
 * - Ownership: só o dono (Membros.Nome) pode editar/excluir seus próprios Pedidos/Movimentações.
 */

/**
 * Entry point for GET requests.
 */
function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    const recurso = String(params.recurso || '').trim().toLowerCase();
    const acao = String(params.acao || params.action || 'list').trim().toLowerCase();
    const token = extractAccessToken_(e, null);

    if (!recurso) {
      return jsonResponse_({
        ok: true,
        endpoints: {
          get: [
            '?recurso=escala&token=<Access Token> (visualiza escala; sem nomes se Suporte=TRUE)',
            '?recurso=pedidos&token=<Access Token>&acao=list|get&row=<n>',
            '?recurso=movimentacoes&token=<Access Token>&acao=list|get&row=<n>'
          ],
          post: [
            '{"recurso":"auth","acao":"rotate","token":"<Current Access Token>"}',
            '{"recurso":"pedidos","acao":"create|update|delete","token":"<Access Token>",...}; create accepts items:[...], delete accepts rows:[...]',
            '{"recurso":"movimentacoes","acao":"create|update|delete","token":"<Access Token>",...}; create accepts items:[...], delete accepts rows:[...]'
          ]
        }
      }, 200);
    }

    const membro = authenticateMemberByToken_(token);
    if (!membro) {
      return jsonResponse_({
        ok: false,
        error: 'Acesso negado: Access Token inválido ou não informado.'
      }, 401);
    }

    if (recurso === 'escala') {
      return handleGetEscala_(params, membro);
    }

    if (recurso === 'pedido' || recurso === 'pedidos') {
      const requestAccessError = validateRequestAccess_(membro, 'pedidos');
      if (requestAccessError) return requestAccessError;
      if (acao === 'get' || acao === 'read') {
        return handleGetByRow_(SHEETS_API.PEDIDOS, 'pedidos', params, membro);
      }
      return handleListPedidos_(params, membro);
    }

    if (recurso === 'movimentacao' || recurso === 'movimentacoes') {
      const requestAccessError = validateRequestAccess_(membro, 'movimentacoes');
      if (requestAccessError) return requestAccessError;
      if (acao === 'get' || acao === 'read') {
        return handleGetByRow_(SHEETS_API.MOVIMENTACOES, 'movimentacoes', params, membro);
      }
      return handleListMovimentacoes_(params, membro);
    }

    return jsonResponse_({
      ok: false,
      error: 'Recurso GET desconhecido: ' + recurso
    }, 400);

  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: 'Erro interno: ' + err.message
    }, 500);
  }
}

/**
 * Entry point for POST requests.
 */
function doPost(e) {
  try {
    const body = parsePostBody_(e);
    const recurso = String(body.recurso || '').trim().toLowerCase();
    const acao = String(body.acao || body.action || 'create').trim().toLowerCase();
    const token = extractAccessToken_(e, body);

    // Rotação é sempre POST: nunca execute efeitos colaterais em GET.
    // A rota resolve repetições da mesma chamada dentro de uma janela curta,
    // devolvendo o token atual sem rotacioná-lo novamente.
    if (recurso === 'auth') {
      if (acao !== 'rotate') {
        return jsonResponse_({
          ok: false,
          error: 'Ação inválida para auth. Use rotate.'
        }, 400);
      }
      return handleRotateAccessToken_(token);
    }

    if (recurso === 'escala') {
      return jsonResponse_({
        ok: false,
        error: 'Operação proibida: a aba Escala não pode ser alterada diretamente via API.'
      }, 403);
    }

    const membro = authenticateMemberByToken_(token);
    if (!membro) {
      return jsonResponse_({
        ok: false,
        error: 'Acesso negado: Access Token inválido ou não informado.'
      }, 401);
    }

    const membroNome = String(membro['Nome'] || '').trim();

    if (recurso === 'pedido' || recurso === 'pedidos') {
      const requestAccessError = validateRequestAccess_(membro, 'pedidos');
      if (requestAccessError) return requestAccessError;
      if (acao === 'create' || acao === 'add' || acao === 'insert') {
        return withRequestMutationLock_(function() {
          return Array.isArray(body.items)
            ? handleCreatePedidos_(body, membroNome)
            : handleCreatePedido_(body, membroNome);
        });
      }
      if (acao === 'update' || acao === 'edit') {
        return withRequestMutationLock_(function() {
          return handleUpdatePedido_(body, membroNome);
        });
      }
      if (acao === 'delete' || acao === 'remove') {
        return withRequestMutationLock_(function() {
          return Array.isArray(body.rows)
            ? handleDeletePedidos_(body, membroNome)
            : handleDeletePedido_(body, membroNome);
        });
      }
      throw new Error('Ação inválida para pedidos: ' + acao + '. Use create, update ou delete.');
    }

    if (recurso === 'movimentacao' || recurso === 'movimentacoes') {
      const requestAccessError = validateRequestAccess_(membro, 'movimentacoes');
      if (requestAccessError) return requestAccessError;
      if (acao === 'create' || acao === 'add' || acao === 'insert') {
        return withRequestMutationLock_(function() {
          return Array.isArray(body.items)
            ? handleCreateMovimentacoes_(body, membroNome)
            : handleCreateMovimentacao_(body, membroNome);
        });
      }
      if (acao === 'update' || acao === 'edit') {
        return withRequestMutationLock_(function() {
          return handleUpdateMovimentacao_(body, membroNome);
        });
      }
      if (acao === 'delete' || acao === 'remove') {
        return withRequestMutationLock_(function() {
          return Array.isArray(body.rows)
            ? handleDeleteMovimentacoes_(body, membroNome)
            : handleDeleteMovimentacao_(body, membroNome);
        });
      }
      throw new Error('Ação inválida para movimentacoes: ' + acao + '. Use create, update ou delete.');
    }

    return jsonResponse_({
      ok: false,
      error: 'Recurso POST desconhecido. Use "pedidos" ou "movimentacoes".'
    }, 400);

  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: 'Erro ao processar requisição: ' + err.message
    }, 400);
  }
}

// ============================================================================
// ESCALA (LEITURA CONDICIONADA À COLUNA 'Suporte' DE 'Membros')
// ============================================================================

function handleGetEscala_(params, membro) {
  const rows = readSheetWithRowNumbers_(SHEETS_API.ESCALA);
  const dataFiltro = params.data ? normalizeDate_(params.data) : null;
  const tipoFiltro = params.tipo ? String(params.tipo).trim().toLowerCase() : null;
  const isSuporte = isTruthy_(membro['Suporte']);

  const slotCols = ['Mulher 1', 'Mulher 2', 'Homem 1', 'Homem 2'];

  const filtered = rows
    .filter(item => {
      const r = item.data;
      if (dataFiltro && normalizeDate_(r['Data']) !== dataFiltro) return false;
      if (tipoFiltro && String(r['Tipo'] || '').trim().toLowerCase() !== tipoFiltro) return false;
      return true;
    })
    .map(item => {
      const r = item.data;
      const tipo = r['Tipo'] || '';
      const dataFmt = normalizeDate_(r['Data']) || r['Data'] || '';
      const nomesPreenchidos = slotCols
        .map(col => String(r[col] || '').trim())
        .filter(val => val !== '');

      if (isSuporte) {
        return {
          row: item.row,
          Tipo: tipo,
          Data: dataFmt,
          quantidade_nomes: nomesPreenchidos.length
        };
      }

      return {
        row: item.row,
        Tipo: tipo,
        Data: dataFmt,
        'Mulher 1': String(r['Mulher 1'] || '').trim(),
        'Mulher 2': String(r['Mulher 2'] || '').trim(),
        'Homem 1': String(r['Homem 1'] || '').trim(),
        'Homem 2': String(r['Homem 2'] || '').trim(),
        quantidade_nomes: nomesPreenchidos.length
      };
    });

  return jsonResponse_({
    ok: true,
    recurso: 'escala',
    membro: membro['Nome'],
    suporte: isSuporte,
    count: filtered.length,
    data: filtered
  }, 200);
}

// ============================================================================
// PEDIDOS (CRUD) - Owner-scoped
// ============================================================================

function handleListPedidos_(params, membro) {
  const rows = readSheetWithRowNumbers_(SHEETS_API.PEDIDOS);
  const ownerName = normalizeOwnerName_(membro['Nome']);
  const requerenteFiltro = params.requerente ? normalizeOwnerName_(params.requerente) : null;
  const dataFiltro = params.data ? normalizeDate_(params.data) : null;

  const filtered = rows
    .filter(item => {
      const r = item.data;
      // The authenticated member is always the owner filter. A client-supplied
      // requerente may narrow the result but can never widen it.
      if (normalizeOwnerName_(r['Requerente']) !== ownerName) return false;
      if (requerenteFiltro && normalizeOwnerName_(r['Requerente']) !== requerenteFiltro) {
        return false;
      }
      if (dataFiltro && normalizeDate_(r['Data']) !== dataFiltro) {
        return false;
      }
      return true;
    })
    .map(item => Object.assign({ row: item.row }, item.data));

  return jsonResponse_({
    ok: true,
    recurso: 'pedidos',
    acao: 'list',
    membro: membro['Nome'],
    count: filtered.length,
    data: filtered
  }, 200);
}

function handleCreatePedido_(body, membroNome) {
  // Owner is derived from authenticated member - ignore client-supplied Requerente.
  const pedido = validateAndNormalizePedidoPayload_(
    Object.assign({}, body, { Requerente: membroNome }),
    null
  );

  const sheet = getRequiredSheet_(SHEETS_API.PEDIDOS);
  const headers = getSheetHeaders_(sheet);

  const rowMap = {
    'Data': pedido.Data,
    'Requerente': pedido.Requerente,
    'Evento': pedido.Evento,
    'Recorrência': pedido['Recorrência'],
    'Recorrencia': pedido['Recorrência'],
    'Tamanho': pedido.Tamanho
  };

  const newRow = headers.map(h => (rowMap[h] !== undefined ? rowMap[h] : ''));
  sheet.appendRow(newRow);
  const insertedRow = sheet.getLastRow();

  return jsonResponse_({
    ok: true,
    recurso: 'pedidos',
    acao: 'create',
    message: 'Pedido criado com sucesso na aba Pedidos.',
    membro: membroNome,
    item: Object.assign({ row: insertedRow }, pedido)
  }, 201);
}

function handleCreatePedidos_(body, membroNome) {
  const items = normalizeBatchItems_(body.items);
  if (items.length === 0) throw new Error('Campo "items" deve conter ao menos um pedido.');

  const pedidos = items.map(function(item) {
    return validateAndNormalizePedidoPayload_(
      Object.assign({}, item, { Requerente: membroNome }),
      null
    );
  });

  const sheet = getRequiredSheet_(SHEETS_API.PEDIDOS);
  const headers = getSheetHeaders_(sheet);
  const startRow = sheet.getLastRow() + 1;
  const rows = pedidos.map(function(pedido) {
    const rowMap = {
      'Data': pedido.Data,
      'Requerente': pedido.Requerente,
      'Evento': pedido.Evento,
      'Recorrência': pedido['Recorrência'],
      'Recorrencia': pedido['Recorrência'],
      'Tamanho': pedido.Tamanho
    };
    return headers.map(function(h) { return rowMap[h] !== undefined ? rowMap[h] : ''; });
  });

  if (rows.length > 0) {
    sheet.getRange(startRow, 1, rows.length, headers.length).setValues(rows);
  }

  const createdItems = pedidos.map(function(pedido, index) {
    return Object.assign({ row: startRow + index }, pedido);
  });

  return jsonResponse_({
    ok: true,
    recurso: 'pedidos',
    acao: 'create',
    message: createdItems.length + ' pedido(s) criado(s) com sucesso na aba Pedidos.',
    membro: membroNome,
    count: createdItems.length,
    items: createdItems
  }, 201);
}

function handleUpdatePedido_(body, membroNome) {
  const rowNum = parseRowNumber_(body.row !== undefined ? body.row : body.id);
  if (!rowNum) {
    throw new Error('Campo "row" (número da linha >= 2) é obrigatório para atualizar um pedido.');
  }

  const sheet = getRequiredSheet_(SHEETS_API.PEDIDOS);
  const existingObj = readSingleRowAsObject_(sheet, rowNum);
  if (!existingObj) {
    throw new Error('Pedido na linha ' + rowNum + ' não encontrado.');
  }

  // Owner check: only the requester can update
  const existingRequerente = String(existingObj['Requerente'] || '').trim();
  if (existingRequerente.toLowerCase() !== membroNome.toLowerCase()) {
    return jsonResponse_({
      ok: false,
      error: 'Acesso negado: você só pode editar seus próprios pedidos.',
      code: 'FORBIDDEN_OWNER_MISMATCH'
    }, 403);
  }

  const mergedInput = Object.assign({}, existingObj, body, { Requerente: membroNome });
  const pedidoAtualizado = validateAndNormalizePedidoPayload_(mergedInput, existingObj);
  pedidoAtualizado.Requerente = membroNome; // Ensure owner cannot be changed

  writeObjectToRow_(sheet, rowNum, {
    'Data': pedidoAtualizado.Data,
    'Requerente': pedidoAtualizado.Requerente,
    'Evento': pedidoAtualizado.Evento,
    'Recorrência': pedidoAtualizado['Recorrência'],
    'Recorrencia': pedidoAtualizado['Recorrência'],
    'Tamanho': pedidoAtualizado.Tamanho
  });

  return jsonResponse_({
    ok: true,
    recurso: 'pedidos',
    acao: 'update',
    message: 'Pedido atualizado com sucesso na aba Pedidos.',
    membro: membroNome,
    item: Object.assign({ row: rowNum }, pedidoAtualizado)
  }, 200);
}

function handleDeletePedido_(body, membroNome) {
  const rowNum = parseRowNumber_(body.row !== undefined ? body.row : body.id);
  if (!rowNum) {
    throw new Error('Campo "row" (número da linha >= 2) é obrigatório para excluir um pedido.');
  }

  const sheet = getRequiredSheet_(SHEETS_API.PEDIDOS);
  const existingObj = readSingleRowAsObject_(sheet, rowNum);
  if (!existingObj) {
    throw new Error('Pedido na linha ' + rowNum + ' não encontrado.');
  }

  // Owner check: only the requester can delete
  const existingRequerente = String(existingObj['Requerente'] || '').trim();
  if (existingRequerente.toLowerCase() !== membroNome.toLowerCase()) {
    return jsonResponse_({
      ok: false,
      error: 'Acesso negado: você só pode excluir seus próprios pedidos.',
      code: 'FORBIDDEN_OWNER_MISMATCH'
    }, 403);
  }

  sheet.deleteRow(rowNum);

  return jsonResponse_({
    ok: true,
    recurso: 'pedidos',
    acao: 'delete',
    message: 'Pedido removido com sucesso da aba Pedidos.',
    membro: membroNome,
    deletedRow: rowNum,
    item: existingObj
  }, 200);
}

function handleDeletePedidos_(body, membroNome) {
  const rows = normalizeBatchRows_(body.rows);
  const sheet = getRequiredSheet_(SHEETS_API.PEDIDOS);
  const items = [];

  for (let i = 0; i < rows.length; i++) {
    const rowNum = rows[i];
    const existingObj = readSingleRowAsObject_(sheet, rowNum);
    if (!existingObj) {
      throw new Error('Pedido na linha ' + rowNum + ' não encontrado.');
    }
    const existingRequerente = String(existingObj['Requerente'] || '').trim();
    if (existingRequerente.toLowerCase() !== membroNome.toLowerCase()) {
      return jsonResponse_({
        ok: false,
        error: 'Acesso negado: você só pode excluir seus próprios pedidos.',
        code: 'FORBIDDEN_OWNER_MISMATCH'
      }, 403);
    }
    items.push(Object.assign({ row: rowNum }, existingObj));
  }

  // Delete bottom-up so row numbers remain valid.
  rows.slice().sort(function(a, b) { return b - a; }).forEach(function(rowNum) {
    sheet.deleteRow(rowNum);
  });

  return jsonResponse_({
    ok: true,
    recurso: 'pedidos',
    acao: 'delete',
    message: rows.length + ' pedido(s) removido(s) com sucesso da aba Pedidos.',
    membro: membroNome,
    deletedRows: rows,
    items: items
  }, 200);
}

function validateAndNormalizePedidoPayload_(source, fallback) {
  const fb = fallback || {};
  const dataRaw = source.Data !== undefined ? source.Data : (source.data !== undefined ? source.data : fb['Data']);
  const data = normalizeDate_(dataRaw);

  const requerenteRaw = source.Requerente !== undefined ? source.Requerente : (source.requerente !== undefined ? source.requerente : fb['Requerente']);
  const requerente = String(requerenteRaw || '').trim();

  const eventoRaw = source.Evento !== undefined ? source.Evento : (source.evento !== undefined ? source.evento : fb['Evento']);
  const evento = String(eventoRaw || '').trim();

  // Recorrência é o nome atual da coluna. Aceite também a forma sem acento,
  // usada por algumas planilhas/clients, mas não grave mais Ocorrência.
  const recorrenciaRaw = source['Recorrência'] !== undefined
    ? source['Recorrência']
    : (source.Recorrencia !== undefined
      ? source.Recorrencia
      : (source.recorrencia !== undefined
        ? source.recorrencia
        : (fb['Recorrência'] !== undefined ? fb['Recorrência'] : fb.Recorrencia)));
  const recorrencia = String(recorrenciaRaw || '').trim();

  const tamanhoRaw = source.Tamanho !== undefined
    ? source.Tamanho
    : (source.tamanho !== undefined ? source.tamanho : fb['Tamanho']);
  const tamanho = Number(tamanhoRaw);

  if (!data) throw new Error('Campo "Data" é obrigatório e deve estar em formato válido (YYYY-MM-DD).');
  if (!requerente) throw new Error('Campo "Requerente" é obrigatório.');
  if (!evento) throw new Error('Campo "Evento" é obrigatório.');
  if (!recorrencia) throw new Error('Campo "Recorrência" é obrigatório.');
  if (!Number.isInteger(tamanho) || tamanho <= 0) {
    throw new Error('Campo "Tamanho" deve ser um número inteiro positivo de pessoas.');
  }

  return {
    Data: data,
    Requerente: requerente,
    Evento: evento,
    'Recorrência': recorrencia,
    Tamanho: tamanho
  };
}

// ============================================================================
// MOVIMENTAÇÕES (CRUD) - Owner-scoped + Composite References
// ============================================================================

function handleListMovimentacoes_(params, membro) {
  const rows = readSheetWithRowNumbers_(SHEETS_API.MOVIMENTACOES);
  const ownerName = normalizeOwnerName_(membro['Nome']);
  const nomeFiltro = params.nome ? normalizeOwnerName_(params.nome) : null;
  const origemFiltro = params.origem ? String(params.origem).trim() : null;
  const destinoFiltro = params.destino ? String(params.destino).trim() : null;

  const filtered = rows
    .filter(item => {
      const r = item.data;
      // Always scope the pending queue to the authenticated member.
      if (normalizeOwnerName_(r['Nome']) !== ownerName) return false;
      if (nomeFiltro && normalizeOwnerName_(r['Nome']) !== nomeFiltro) return false;
      if (origemFiltro && String(r['Origem'] || '').trim() !== origemFiltro) return false;
      if (destinoFiltro && String(r['Destino'] || '').trim() !== destinoFiltro) return false;
      return true;
    })
    .map(item => Object.assign({ row: item.row }, item.data));

  return jsonResponse_({
    ok: true,
    recurso: 'movimentacoes',
    acao: 'list',
    membro: membro['Nome'],
    count: filtered.length,
    data: filtered
  }, 200);
}

function handleCreateMovimentacao_(body, membroNome) {
  // Owner is derived from authenticated member
  const mov = validateAndNormalizeMovimentacaoPayload_(body, membroNome, null);
  mov.Nome = membroNome;

  const sheet = getRequiredSheet_(SHEETS_API.MOVIMENTACOES);
  const headers = getSheetHeaders_(sheet);

  const rowMap = {
    'Nome': mov.Nome,
    'Origem': mov.Origem,
    'Destino': mov.Destino
  };

  const newRow = headers.map(h => (rowMap[h] !== undefined ? rowMap[h] : ''));
  sheet.appendRow(newRow);
  const insertedRow = sheet.getLastRow();

  return jsonResponse_({
    ok: true,
    recurso: 'movimentacoes',
    acao: 'create',
    message: 'Movimentação criada com sucesso na aba Movimentações.',
    solicitadoPor: membroNome,
    item: Object.assign({ row: insertedRow }, mov)
  }, 201);
}

function handleCreateMovimentacoes_(body, membroNome) {
  const items = normalizeBatchItems_(body.items);
  if (items.length === 0) throw new Error('Campo "items" deve conter ao menos uma movimentação.');

  const movimentos = items.map(function(item) {
    const mov = validateAndNormalizeMovimentacaoPayload_(item, membroNome, null);
    mov.Nome = membroNome;
    return mov;
  });

  const sheet = getRequiredSheet_(SHEETS_API.MOVIMENTACOES);
  const headers = getSheetHeaders_(sheet);
  const startRow = sheet.getLastRow() + 1;
  const rows = movimentos.map(function(mov) {
    const rowMap = {
      'Nome': mov.Nome,
      'Origem': mov.Origem,
      'Destino': mov.Destino
    };
    return headers.map(function(h) { return rowMap[h] !== undefined ? rowMap[h] : ''; });
  });

  if (rows.length > 0) {
    sheet.getRange(startRow, 1, rows.length, headers.length).setValues(rows);
  }

  const createdItems = movimentos.map(function(mov, index) {
    return Object.assign({ row: startRow + index }, mov);
  });

  return jsonResponse_({
    ok: true,
    recurso: 'movimentacoes',
    acao: 'create',
    message: createdItems.length + ' movimentação(ões) criada(s) com sucesso na aba Movimentações.',
    solicitadoPor: membroNome,
    count: createdItems.length,
    items: createdItems
  }, 201);
}

function handleUpdateMovimentacao_(body, membroNome) {
  const rowNum = parseRowNumber_(body.row !== undefined ? body.row : body.id);
  if (!rowNum) {
    throw new Error('Campo "row" (número da linha >= 2) é obrigatório para atualizar uma movimentação.');
  }

  const sheet = getRequiredSheet_(SHEETS_API.MOVIMENTACOES);
  const existingObj = readSingleRowAsObject_(sheet, rowNum);
  if (!existingObj) {
    throw new Error('Movimentação na linha ' + rowNum + ' não encontrada.');
  }

  // Owner check: only the owner can update
  const existingNome = String(existingObj['Nome'] || '').trim();
  if (existingNome.toLowerCase() !== membroNome.toLowerCase()) {
    return jsonResponse_({
      ok: false,
      error: 'Acesso negado: você só pode editar suas próprias movimentações.',
      code: 'FORBIDDEN_OWNER_MISMATCH'
    }, 403);
  }

  const mergedInput = Object.assign({}, existingObj, body);
  const movAtualizada = validateAndNormalizeMovimentacaoPayload_(mergedInput, membroNome, existingObj);
  movAtualizada.Nome = membroNome; // Ensure owner cannot be changed

  writeObjectToRow_(sheet, rowNum, {
    'Nome': movAtualizada.Nome,
    'Origem': movAtualizada.Origem,
    'Destino': movAtualizada.Destino
  });

  return jsonResponse_({
    ok: true,
    recurso: 'movimentacoes',
    acao: 'update',
    message: 'Movimentação atualizada com sucesso na aba Movimentações.',
    solicitadoPor: membroNome,
    item: Object.assign({ row: rowNum }, movAtualizada)
  }, 200);
}

function handleDeleteMovimentacao_(body, membroNome) {
  const rowNum = parseRowNumber_(body.row !== undefined ? body.row : body.id);
  if (!rowNum) {
    throw new Error('Campo "row" (número da linha >= 2) é obrigatório para excluir uma movimentação.');
  }

  const sheet = getRequiredSheet_(SHEETS_API.MOVIMENTACOES);
  const existingObj = readSingleRowAsObject_(sheet, rowNum);
  if (!existingObj) {
    throw new Error('Movimentação na linha ' + rowNum + ' não encontrada.');
  }

  // Owner check: only the owner can delete
  const existingNome = String(existingObj['Nome'] || '').trim();
  if (existingNome.toLowerCase() !== membroNome.toLowerCase()) {
    return jsonResponse_({
      ok: false,
      error: 'Acesso negado: você só pode excluir suas próprias movimentações.',
      code: 'FORBIDDEN_OWNER_MISMATCH'
    }, 403);
  }

  sheet.deleteRow(rowNum);

  return jsonResponse_({
    ok: true,
    recurso: 'movimentacoes',
    acao: 'delete',
    message: 'Movimentação removida com sucesso da aba Movimentações.',
    membro: membroNome,
    deletedRow: rowNum,
    item: existingObj
  }, 200);
}

function handleDeleteMovimentacoes_(body, membroNome) {
  const rows = normalizeBatchRows_(body.rows);
  const sheet = getRequiredSheet_(SHEETS_API.MOVIMENTACOES);
  const items = [];

  for (let i = 0; i < rows.length; i++) {
    const rowNum = rows[i];
    const existingObj = readSingleRowAsObject_(sheet, rowNum);
    if (!existingObj) {
      throw new Error('Movimentação na linha ' + rowNum + ' não encontrada.');
    }
    const existingNome = String(existingObj['Nome'] || '').trim();
    if (existingNome.toLowerCase() !== membroNome.toLowerCase()) {
      return jsonResponse_({
        ok: false,
        error: 'Acesso negado: você só pode excluir suas próprias movimentações.',
        code: 'FORBIDDEN_OWNER_MISMATCH'
      }, 403);
    }
    items.push(Object.assign({ row: rowNum }, existingObj));
  }

  rows.slice().sort(function(a, b) { return b - a; }).forEach(function(rowNum) {
    sheet.deleteRow(rowNum);
  });

  return jsonResponse_({
    ok: true,
    recurso: 'movimentacoes',
    acao: 'delete',
    message: rows.length + ' movimentação(ões) removida(s) com sucesso da aba Movimentações.',
    membro: membroNome,
    deletedRows: rows,
    items: items
  }, 200);
}

/**
 * Validates and normalizes a movimentação payload.
 * Supports composite references: "Tipo:YYYY-MM-DD" for Origem and Destino.
 * Validates that Origem references an assignment belonging to the authenticated member.
 */
function validateAndNormalizeMovimentacaoPayload_(source, membroAutenticado, fallback) {
  const fb = fallback || {};
  // Never authorize an origin based on a client-supplied name.
  const nome = String(membroAutenticado || '').trim();
  if (!nome) throw new Error('Membro autenticado sem Nome válido.');

  const origemRaw = source.Origem !== undefined ? source.Origem : (source.origem !== undefined ? source.origem : fb['Origem']);
  const destinoRaw = source.Destino !== undefined ? source.Destino : (source.destino !== undefined ? source.destino : fb['Destino']);

  // Parse composite references: "Tipo:YYYY-MM-DD"
  const origemParsed = parseScheduleRef_(origemRaw);
  const destinoParsed = parseScheduleRef_(destinoRaw);

  if (!origemParsed) {
    throw new Error('Campo "Origem" é obrigatório e deve estar no formato "Tipo:YYYY-MM-DD".');
  }
  if (!destinoParsed) {
    throw new Error('Campo "Destino" é obrigatório e deve estar no formato "Tipo:YYYY-MM-DD".');
  }

  if (origemParsed.Tipo === destinoParsed.Tipo && origemParsed.Data === destinoParsed.Data) {
    throw new Error('Destino deve ser diferente da origem.');
  }

  // Validate that Origem corresponds to an assignment belonging to the member
  if (!validateOrigemOwnership_(origemParsed, nome)) {
    throw new Error('Você não está escalado na origem informada.');
  }

  // Validate that Destino exists in Escala
  if (!scheduleRefExists_(destinoParsed)) {
    throw new Error('Destino informado não existe na escala.');
  }

  return {
    Nome: nome,
    Origem: origemParsed.Tipo + ':' + origemParsed.Data,
    Destino: destinoParsed.Tipo + ':' + destinoParsed.Data
  };
}

/**
 * Parses a composite schedule reference "Tipo:YYYY-MM-DD".
 * Splits on the LAST colon to handle event types containing colons.
 */
function parseScheduleRef_(ref) {
  if (!ref || typeof ref !== 'string') return null;
  const str = String(ref).trim();
  const lastColonIndex = str.lastIndexOf(':');
  if (lastColonIndex <= 0) return null;

  const tipo = str.substring(0, lastColonIndex).trim();
  const data = str.substring(lastColonIndex + 1);

  if (!tipo || !isValidISODate_(data)) return null;

  return { Tipo: tipo, Data: data };
}

/**
 * Checks if a schedule reference exists in the Escala sheet.
 */
function scheduleRefExists_(ref) {
  return getScheduleRowsByRef_(ref).length === 1;
}

/**
 * Validates that the authenticated member is assigned to the given schedule reference.
 * Checks all four slots (Mulher 1, Mulher 2, Homem 1, Homem 2).
 */
function validateOrigemOwnership_(ref, membroNome) {
  const matchingRows = getScheduleRowsByRef_(ref);
  if (matchingRows.length !== 1) return false;

  const lowerNome = String(membroNome || '').trim().toLowerCase();
  const r = matchingRows[0].data;
  const slots = [
    r['Mulher 1'], r['Mulher 2'],
    r['Homem 1'], r['Homem 2']
  ];
  return slots.some(slot =>
    String(slot || '').trim().toLowerCase() === lowerNome
  );
}

/**
 * Resolves the canonical composite key. Duplicate Escala keys fail closed;
 * otherwise a movement cannot identify a unique source/destination row.
 */
function getScheduleRowsByRef_(ref) {
  return readSheetWithRowNumbers_(SHEETS_API.ESCALA).filter(item => {
    const r = item.data;
    return String(r['Tipo'] || '').trim() === ref.Tipo &&
      normalizeDate_(r['Data']) === ref.Data;
  });
}

// ============================================================================
// OPERAÇÕES GENÉRICAS POR LINHA (GET BY ROW)
// ============================================================================

function handleGetByRow_(sheetName, recursoNome, params, membro) {
  const rowNum = parseRowNumber_(params.row || params.id);
  if (!rowNum) {
    throw new Error('Parâmetro "row" (número da linha >= 2) é obrigatório para acao=get.');
  }

  const sheet = getRequiredSheet_(sheetName);
  const obj = readSingleRowAsObject_(sheet, rowNum);
  if (!obj) {
    throw new Error('Registro na linha ' + rowNum + ' não encontrado em "' + sheetName + '".');
  }

  const ownerField = sheetName === SHEETS_API.PEDIDOS
    ? 'Requerente'
    : (sheetName === SHEETS_API.MOVIMENTACOES ? 'Nome' : null);
  if (ownerField && normalizeOwnerName_(obj[ownerField]) !== normalizeOwnerName_(membro['Nome'])) {
    // Keep the response generic so callers cannot use row lookup to enumerate
    // another member's pending requests.
    return jsonResponse_({
      ok: false,
      error: 'Registro não encontrado.',
      code: 'FORBIDDEN_OWNER_MISMATCH'
    }, 404);
  }

  return jsonResponse_({
    ok: true,
    recurso: recursoNome,
    acao: 'get',
    membro: membro['Nome'],
    item: Object.assign({ row: rowNum }, obj)
  }, 200);
}

// ============================================================================
// AUTENTICAÇÃO VIA ACCESS TOKEN E UTILITÁRIOS DE PLANILHA
// ============================================================================

function extractAccessToken_(e, body) {
  const params = (e && e.parameter) || {};
  const headers = (e && e.headers) || {};

  if (body && (body.access_token || body.accessToken || body.token)) {
    return String(body.access_token || body.accessToken || body.token).trim();
  }

  if (params.access_token || params.accessToken || params.token) {
    return String(params.access_token || params.accessToken || params.token).trim();
  }

  const authHeader = headers['Authorization'] || headers['authorization'] || '';
  if (authHeader) {
    const parts = String(authHeader).trim().split(/\s+/);
    if (parts.length === 2 && parts[0].toLowerCase() === 'bearer') {
      return parts[1].trim();
    }
    return String(authHeader).trim();
  }

  return '';
}

function authenticateMemberByToken_(token) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) return null;

  const matches = readSheetWithRowNumbers_(SHEETS_API.MEMBROS)
    .filter(item => {
      const membro = item.data;
      if (isTruthy_(membro['Desativado'])) return false;
      return String(membro['Access Token'] || '').trim() === cleanToken;
    });

  // Tokens duplicados tornam a identidade ambígua; falhe fechado.
  return matches.length === 1 ? matches[0].data : null;
}

/**
 * Rotaciona o token atual do membro autenticado.
 *
 * A antiga credencial deixa de funcionar imediatamente em todos os recursos,
 * exceto nesta rota por até cinco minutos. Essa exceção permite repetir um
 * POST cuja resposta se perdeu: a repetição devolve o token já ativo, sem
 * gerar outro. Os aliases temporários ficam no cache do script, indexados por
 * hash; se o cache os remover antes do TTL, o usuário precisará de uma nova
 * credencial emitida pelo administrador.
 */
function handleRotateAccessToken_(presentedToken) {
  const token = String(presentedToken || '').trim();
  if (!token) {
    return jsonResponse_({
      ok: false,
      error: 'Access Token inválido ou não informado.'
    }, 401);
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return jsonResponse_({
      ok: false,
      error: 'Rotação já está em andamento. Tente novamente.',
      code: 'TOKEN_ROTATION_BUSY'
    }, 503);
  }

  try {
    const resolution = resolveTokenForRotation_(token);
    if (!resolution) {
      return jsonResponse_({
        ok: false,
        error: 'Access Token inválido, expirado ou desativado.'
      }, 401);
    }
    if (resolution.ambiguous) {
      return jsonResponse_({
        ok: false,
        error: 'Access Token duplicado na aba Membros; solicite correção ao administrador.',
        code: 'DUPLICATE_ACCESS_TOKEN'
      }, 409);
    }

    // A chamada anterior já gravou um token novo. Repetir com o token antigo
    // dentro da janela de retry retorna o token atual, sem outra rotação.
    if (resolution.wasRotated) {
      return jsonResponse_({
        ok: true,
        recurso: 'auth',
        acao: 'rotate',
        rotated: false,
        access_token: resolution.currentToken
      }, 200);
    }

    const sheet = getRequiredSheet_(SHEETS_API.MEMBROS);
    const headers = getSheetHeaders_(sheet);
    const tokenColumnIndex = headers.indexOf('Access Token');
    if (tokenColumnIndex < 0) {
      return jsonResponse_({
        ok: false,
        error: 'A coluna "Access Token" não foi encontrada na aba Membros.'
      }, 500);
    }

    const newToken = generateUniqueAccessToken_(resolution.membersByToken);
    sheet.getRange(resolution.row, tokenColumnIndex + 1).setValue(newToken);
    SpreadsheetApp.flush();

    // Melhor esforço para recuperação de resposta perdida; o token antigo
    // não autentica pedidos/escala/movimentações durante essa janela.
    try {
      CacheService.getScriptCache().put(
        getTokenRotationCacheKey_(token),
        newToken,
        TOKEN_ROTATION_RETRY_TTL_SECONDS
      );
    } catch (cacheError) {
      // A rotação já foi gravada. Ainda devolva o token novo, mesmo se o
      // cache temporário não estiver disponível.
    }

    return jsonResponse_({
      ok: true,
      recurso: 'auth',
      acao: 'rotate',
      rotated: true,
      access_token: newToken
    }, 200);
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: 'Não foi possível rotacionar o Access Token.',
      code: 'TOKEN_ROTATION_FAILED'
    }, 500);
  } finally {
    lock.releaseLock();
  }
}

/**
 * Resolve o token apresentado para o token atualmente gravado na planilha.
 * Um token antigo só é aceito aqui, exclusivamente para repetir a rotação.
 */
function resolveTokenForRotation_(presentedToken) {
  const rows = readSheetWithRowNumbers_(SHEETS_API.MEMBROS);
  const membersByToken = Object.create(null);

  rows.forEach(item => {
    const member = item.data;
    if (isTruthy_(member['Desativado'])) return;

    const memberToken = String(member['Access Token'] || '').trim();
    if (!memberToken) return;
    if (!membersByToken[memberToken]) membersByToken[memberToken] = [];
    membersByToken[memberToken].push({
      row: item.row,
      member: member
    });
  });

  const cache = CacheService.getScriptCache();
  const visited = Object.create(null);
  let candidate = presentedToken;
  let wasRotated = false;

  // Limite a travessia para também proteger contra cache-corruption/ciclos.
  for (let i = 0; i < 128; i++) {
    if (visited[candidate]) return null;
    visited[candidate] = true;

    const matches = membersByToken[candidate];
    if (matches && matches.length > 1) {
      return { ambiguous: true };
    }
    if (matches && matches.length === 1) {
      return {
        row: matches[0].row,
        currentToken: candidate,
        membersByToken: membersByToken,
        wasRotated: wasRotated
      };
    }

    const nextToken = cache.get(getTokenRotationCacheKey_(candidate));
    if (!nextToken) return null;
    candidate = String(nextToken).trim();
    wasRotated = true;
  }

  return null;
}

function generateUniqueAccessToken_(membersByToken) {
  for (let attempt = 0; attempt < 5; attempt++) {
    // Two UUIDs provide a high-entropy opaque bearer token without Math.random.
    const token = 'tok_' +
      Utilities.getUuid().replace(/-/g, '') +
      Utilities.getUuid().replace(/-/g, '');
    if (!membersByToken[token]) return token;
  }
  throw new Error('Could not generate a unique Access Token.');
}

function getTokenRotationCacheKey_(token) {
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(token),
    Utilities.Charset.UTF_8
  );
  const hexDigest = digest
    .map(byte => ('0' + (byte & 0xff).toString(16)).slice(-2))
    .join('');
  return 'token-rotation:' + hexDigest;
}

function parsePostBody_(e) {
  if (e && e.postData && e.postData.contents) {
    return JSON.parse(e.postData.contents);
  }
  if (e && e.parameter && Object.keys(e.parameter).length > 0) {
    return e.parameter;
  }
  throw new Error('Corpo da requisição vazio ou inválido.');
}

function parseRowNumber_(val) {
  if (val === undefined || val === null || val === '') return null;
  const num = Number(val);
  if (!Number.isInteger(num) || num < 2) return null;
  return num;
}

function normalizeBatchItems_(items) {
  if (!Array.isArray(items)) throw new Error('Campo "items" deve ser uma lista.');
  if (items.length === 0) throw new Error('Campo "items" deve conter ao menos um item.');
  return items.map(function(item) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('Cada item em "items" deve ser um objeto.');
    }
    return item;
  });
}

function normalizeBatchRows_(rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('Campo "rows" deve conter ao menos uma linha.');
  }
  const normalized = rows.map(function(row) {
    const rowNum = parseRowNumber_(row);
    if (!rowNum) throw new Error('Cada item em "rows" deve ser um número de linha >= 2.');
    return rowNum;
  });
  return Array.from(new Set(normalized));
}

/**
 * Enforces the role boundary and unique owner-name requirement for request
 * resources. The current sheet schema uses Membros.Nome as request ownership,
 * so duplicate active names are ambiguous and fail closed.
 */
function validateRequestAccess_(membro, recurso) {
  const isSupport = isTruthy_(membro['Suporte']);
  const roleAllowed = recurso === 'pedidos' ? isSupport : !isSupport;
  if (!roleAllowed) {
    return jsonResponse_({
      ok: false,
      error: 'Acesso negado: recurso indisponível para este perfil.',
      code: 'ROLE_FORBIDDEN'
    }, 403);
  }

  const ownerName = normalizeOwnerName_(membro['Nome']);
  if (!ownerName) {
    return jsonResponse_({
      ok: false,
      error: 'O membro autenticado não possui um Nome válido.',
      code: 'MEMBER_NAME_MISSING'
    }, 409);
  }

  const matchingNames = readSheetWithRowNumbers_(SHEETS_API.MEMBROS)
    .filter(item => {
      const candidate = item.data;
      return !isTruthy_(candidate['Desativado']) &&
        normalizeOwnerName_(candidate['Nome']) === ownerName;
    });

  if (matchingNames.length !== 1) {
    return jsonResponse_({
      ok: false,
      error: 'Nome de membro duplicado ou ambíguo em Membros; solicite correção ao administrador.',
      code: 'AMBIGUOUS_MEMBER_NAME'
    }, 409);
  }

  return null;
}

function normalizeOwnerName_(value) {
  return String(value || '').trim().toLowerCase();
}

/**
 * Serializes row-based request writes so concurrent API mutations cannot
 * shift a row between its ownership check and update/delete.
 */
function withRequestMutationLock_(mutation) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return jsonResponse_({
      ok: false,
      error: 'Outra alteração está em andamento. Tente novamente.',
      code: 'REQUEST_MUTATION_BUSY'
    }, 503);
  }

  try {
    return mutation();
  } finally {
    lock.releaseLock();
  }
}

function getRequiredSheet_(sheetName) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    throw new Error('Aba "' + sheetName + '" não encontrada na planilha.');
  }
  return sheet;
}

function getSheetHeaders_(sheet) {
  const lastCol = sheet.getLastColumn();
  if (lastCol === 0) return [];
  return sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h || '').trim());
}

function readSheetAsObjects_(sheetName) {
  return readSheetWithRowNumbers_(sheetName).map(item => item.data);
}

function readSheetWithRowNumbers_(sheetName) {
  const sheet = getRequiredSheet_(sheetName);
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];

  const headers = values[0].map(h => String(h || '').trim());
  const result = [];

  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    const hasContent = row.some(cell => cell !== '' && cell !== null && cell !== undefined);
    if (!hasContent) continue;

    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      if (headers[c]) {
        const val = row[c];
        obj[headers[c]] = Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())
          ? normalizeDate_(val)
          : val;
      }
    }
    result.push({ row: r + 1, data: obj });
  }
  return result;
}

function readSingleRowAsObject_(sheet, rowNum) {
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (rowNum < 2 || rowNum > lastRow || lastCol < 1) return null;

  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h || '').trim());
  const rowVals = sheet.getRange(rowNum, 1, 1, lastCol).getValues()[0];
  const hasContent = rowVals.some(cell => cell !== '' && cell !== null && cell !== undefined);
  if (!hasContent) return null;

  const obj = {};
  for (let c = 0; c < headers.length; c++) {
    if (headers[c]) {
      const val = rowVals[c];
      obj[headers[c]] = Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())
        ? normalizeDate_(val)
        : val;
    }
  }
  return obj;
}

function writeObjectToRow_(sheet, rowNum, rowMap) {
  const headers = getSheetHeaders_(sheet);
  if (headers.length === 0) return;

  const currentRow = sheet.getRange(rowNum, 1, 1, headers.length).getValues()[0];
  const updatedRow = headers.map((h, idx) => {
    if (rowMap[h] !== undefined) return rowMap[h];
    return currentRow[idx];
  });
  sheet.getRange(rowNum, 1, 1, headers.length).setValues([updatedRow]);
}

function normalizeDate_(val) {
  if (!val) return null;
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    // A date-only cell belongs to the spreadsheet's calendar, not necessarily
    // the Apps Script project's timezone. Formatting in the script timezone
    // can shift midnight cells to the previous day.
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const timezone = spreadsheet && spreadsheet.getSpreadsheetTimeZone
      ? spreadsheet.getSpreadsheetTimeZone()
      : Session.getScriptTimeZone();
    return Utilities.formatDate(val, timezone, 'yyyy-MM-dd');
  }
  const str = String(val).trim();
  const match = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return match[1] + '-' + match[2] + '-' + match[3];
  }
  return null;
}

function isValidISODate_(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);

  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}

function isTruthy_(val) {
  if (val === true) return true;
  const s = String(val || '').trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'sim' || s === 'yes' || s === 'verdadeiro';
}

function jsonResponse_(payload, statusCode) {
  const body = Object.assign({ status: statusCode || 200 }, payload);
  return ContentService
    .createTextOutput(JSON.stringify(body))
    .setMimeType(ContentService.MimeType.JSON);
}
