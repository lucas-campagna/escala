/**
 * Google Apps Script - API GET e POST (CRUD) para Escala, Pedidos e Movimentações
 *
 * Regras aplicadas:
 * - Usuário identifica-se enviando Access Token (`token`, `access_token` ou `accessToken`)
 *   junto aos dados da requisição (query string em GET ou corpo JSON em POST).
 * - Visualização de 'Escala' (GET):
 *   - Se `Escalado` estiver marcado (TRUE) em 'Usuarios': NÃO retorna nomes; retorna apenas
 *     `Tipo`, `Data` e a quantidade de nomes (`quantidade_nomes`).
 *   - Se `Escalado` NÃO estiver marcado: retorna os nomes (`Mulher 1`, `Mulher 2`, `Homem 1`, `Homem 2`).
 * - CRUD completo em 'Pedidos' (`Data`, `Requerente`, `Evento`, `Recorrência`, `Tamanho`)
 *   e em 'Movimentações' (`Nome`, `Origem`, `Destino`).
 * - `Origem` e `Destino` usam formato composto `Tipo:YYYY-MM-DD`.
 * - Direct Escala writes are denied; schedule changes use explicit, controlled
 *   movement approval or member-acceptance actions.
 * - Ownership: só o dono (Usuarios.Nome) pode editar/excluir seus próprios Pedidos/Movimentações.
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
            '?recurso=escala&token=<Access Token> (visualiza escala; sem nomes se Escalado=TRUE)',
            '?recurso=pedidos&token=<Access Token>&acao=list|get&row=<n>',
            '?recurso=movimentacoes&token=<Access Token>&acao=list|get&row=<n> (próprias solicitações), acao=matches (compatíveis para aceitar)',
            '?recurso=deployment&token=<Access Token> (retorna o último deployment ID registrado em _config!A2, quando disponível)'
          ],
          post: [
            '{"recurso":"auth","acao":"rotate","token":"<Current Access Token>"}',
            '{"recurso":"pedidos","acao":"create|update|delete","token":"<Access Token>",...}; create accepts items:[...], delete accepts rows:[...]',
            '{"recurso":"movimentacoes","acao":"create|update|delete","token":"<Access Token>",...}; create accepts items:[...], delete accepts rows:[...]',
            '{"recurso":"usuarios","acao":"create","token":"<Access Token Admin>","Nome":"...","Escalado":true,"Admin":false} (retorna URL de convite)'
          ]
        }
      }, 200);
    }

    const usuario = authenticateMemberByToken_(token);
    if (!usuario) {
      return jsonResponse_({
        ok: false,
        error: 'Acesso negado: Access Token inválido ou não informado.'
      }, 401);
    }

    if (recurso === 'escala') {
      return handleGetEscala_(params, usuario);
    }

    if (recurso === 'pedido' || recurso === 'pedidos') {
      if (String(params.escopo || '').trim().toLowerCase() === 'admin') {
        return handleAdminListPedidos_(params, usuario);
      }
      const requestAccessError = validateRequestAccess_(usuario, 'pedidos');
      if (requestAccessError) return requestAccessError;
      if (acao === 'get' || acao === 'read') {
        return handleGetByRow_(SHEETS_API.PEDIDOS, 'pedidos', params, usuario);
      }
      return handleListPedidos_(params, usuario);
    }

    if (recurso === 'movimentacao' || recurso === 'movimentacoes') {
      if (String(params.escopo || '').trim().toLowerCase() === 'admin') {
        return handleAdminListMovimentacoes_(params, usuario);
      }
      const requestAccessError = validateRequestAccess_(usuario, 'movimentacoes');
      if (requestAccessError) return requestAccessError;
      if (acao === 'matches' || acao === 'incoming') {
        return handleListMatchingMovimentacoes_(usuario);
      }
      if (acao === 'get' || acao === 'read') {
        return handleGetByRow_(SHEETS_API.MOVIMENTACOES, 'movimentacoes', params, usuario);
      }
      return handleListMovimentacoes_(params, usuario);
    }

    if (recurso === 'usuario' || recurso === 'usuarios') {
      if (String(params.escopo || '').trim().toLowerCase() === 'admin') {
        return handleAdminListUsuarios_(params, usuario);
      }
      return jsonResponse_({
        ok: false,
        error: 'Acesso negado: apenas Admin.'
      }, 403);
    }

    if (recurso === 'deployment' || recurso === 'deploy') {
      return handleGetDeployment_(params, usuario);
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

    const usuario = authenticateMemberByToken_(token);
    if (!usuario) {
      return jsonResponse_({
        ok: false,
        error: 'Acesso negado: Access Token inválido ou não informado.'
      }, 401);
    }

    const usuarioNome = String(usuario['Nome'] || '').trim();

    if (recurso === 'pedido' || recurso === 'pedidos') {
      const requestAccessError = validateRequestAccess_(usuario, 'pedidos');
      if (requestAccessError) return requestAccessError;
      if (acao === 'create' || acao === 'add' || acao === 'insert') {
        return withRequestMutationLock_(function() {
          return Array.isArray(body.items)
            ? handleCreatePedidos_(body, usuarioNome)
            : handleCreatePedido_(body, usuarioNome);
        });
      }
      if (acao === 'update' || acao === 'edit') {
        return withRequestMutationLock_(function() {
          return handleUpdatePedido_(body, usuarioNome);
        });
      }
      if (acao === 'delete' || acao === 'remove') {
        return withRequestMutationLock_(function() {
          return Array.isArray(body.rows)
            ? handleDeletePedidos_(body, usuarioNome)
            : handleDeletePedido_(body, usuarioNome);
        });
      }
      throw new Error('Ação inválida para pedidos: ' + acao + '. Use create, update ou delete.');
    }

    if (recurso === 'movimentacao' || recurso === 'movimentacoes') {
      const requestAccessError = validateRequestAccess_(usuario, 'movimentacoes');
      if (requestAccessError) return requestAccessError;
      if (acao === 'accept' || acao === 'accept_incoming') {
        return withRequestMutationLock_(function() {
          return handleAcceptMatchingMovimentacao_(body, usuario);
        });
      }
      if (acao === 'create' || acao === 'add' || acao === 'insert') {
        return withRequestMutationLock_(function() {
          return Array.isArray(body.items)
            ? handleCreateMovimentacoes_(body, usuarioNome)
            : handleCreateMovimentacao_(body, usuarioNome);
        });
      }
      if (acao === 'update' || acao === 'edit') {
        return withRequestMutationLock_(function() {
          return handleUpdateMovimentacao_(body, usuarioNome);
        });
      }
      if (acao === 'delete' || acao === 'remove') {
        return withRequestMutationLock_(function() {
          return Array.isArray(body.rows)
            ? handleDeleteMovimentacoes_(body, usuarioNome)
            : handleDeleteMovimentacao_(body, usuarioNome);
        });
      }
      throw new Error('Ação inválida para movimentacoes: ' + acao + '. Use create, update ou delete.');
    }

    if (recurso === 'admin') {
      return handleAdminAction_(body, usuario);
    }

    if (recurso === 'usuario' || recurso === 'usuarios') {
      if (getUsuarioRole_(usuario) !== 'admin') {
        return jsonResponse_({ ok: false, error: 'Acesso negado: apenas Admin.', code: 'ROLE_FORBIDDEN' }, 403);
      }
      if (acao === 'create' || acao === 'add' || acao === 'insert') {
        return handleCreateUsuario_(body, e);
      }
      return jsonResponse_({ ok: false, error: 'Ação inválida para usuarios: ' + acao + '. Use create.' }, 400);
    }

    return jsonResponse_({
      ok: false,
      error: 'Recurso POST desconhecido. Use "pedidos", "movimentacoes" ou "admin".'
    }, 400);

  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: 'Erro ao processar requisição: ' + err.message
    }, 400);
  }
}

// ============================================================================
// ESCALA (LEITURA CONDICIONADA À COLUNA 'Escalado' DE 'Usuarios')
// ============================================================================

function handleGetEscala_(params, usuario) {
  const rows = readSheetWithRowNumbers_(SHEETS_API.ESCALA);
  const dataFiltro = params.data ? normalizeDate_(params.data) : null;
  const tipoFiltro = params.tipo ? String(params.tipo).trim().toLowerCase() : null;
  const isAdmin = isTruthy_(usuario['Admin']);
  const isEscalado = isTruthy_(usuario['Escalado']);
  const showNames = isAdmin || isEscalado;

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

      if (showNames) {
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
      }

      return {
        row: item.row,
        Tipo: tipo,
        Data: dataFmt,
        quantidade_nomes: nomesPreenchidos.length
      };
    });

  return jsonResponse_({
    ok: true,
    recurso: 'escala',
    usuario: usuario['Nome'],
    escalado: isEscalado,
    admin: isAdmin,
    count: filtered.length,
    data: filtered
  }, 200);
}

// ============================================================================
// PEDIDOS (CRUD) - Owner-scoped
// ============================================================================

function handleListPedidos_(params, usuario) {
  const rows = readSheetWithRowNumbers_(SHEETS_API.PEDIDOS);
  const isAdmin = getUsuarioRole_(usuario) === 'admin';
  const ownerName = normalizeOwnerName_(usuario['Nome']);
  const requerenteFiltro = params.requerente ? normalizeOwnerName_(params.requerente) : null;
  const dataFiltro = params.data ? normalizeDate_(params.data) : null;

  const filtered = rows
    .filter(item => {
      const r = item.data;
      // Admin can list all pedidos. Regular users are always owner-filtered.
      if (!isAdmin) {
        if (normalizeOwnerName_(r['Requerente']) !== ownerName) return false;
        if (requerenteFiltro && normalizeOwnerName_(r['Requerente']) !== requerenteFiltro) {
          return false;
        }
      } else if (requerenteFiltro && normalizeOwnerName_(r['Requerente']) !== requerenteFiltro) {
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
    usuario: usuario['Nome'],
    admin: getUsuarioRole_(usuario) === 'admin',
    count: filtered.length,
    data: filtered
  }, 200);
}

function handleCreatePedido_(body, usuarioNome) {
  // Owner is derived from authenticated member - ignore client-supplied Requerente.
  const pedido = validateAndNormalizePedidoPayload_(
    Object.assign({}, body, { Requerente: usuarioNome }),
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
    usuario: usuarioNome,
    item: Object.assign({ row: insertedRow }, pedido)
  }, 201);
}

function handleCreatePedidos_(body, usuarioNome) {
  const items = normalizeBatchItems_(body.items);
  if (items.length === 0) throw new Error('Campo "items" deve conter ao menos um pedido.');

  const pedidos = items.map(function(item) {
    return validateAndNormalizePedidoPayload_(
      Object.assign({}, item, { Requerente: usuarioNome }),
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
    usuario: usuarioNome,
    count: createdItems.length,
    items: createdItems
  }, 201);
}

function handleUpdatePedido_(body, usuarioNome) {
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
  if (existingRequerente.toLowerCase() !== usuarioNome.toLowerCase()) {
    return jsonResponse_({
      ok: false,
      error: 'Acesso negado: você só pode editar seus próprios pedidos.',
      code: 'FORBIDDEN_OWNER_MISMATCH'
    }, 403);
  }

  const mergedInput = Object.assign({}, existingObj, body, { Requerente: usuarioNome });
  const pedidoAtualizado = validateAndNormalizePedidoPayload_(mergedInput, existingObj);
  pedidoAtualizado.Requerente = usuarioNome; // Ensure owner cannot be changed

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
    usuario: usuarioNome,
    item: Object.assign({ row: rowNum }, pedidoAtualizado)
  }, 200);
}

function handleDeletePedido_(body, usuarioNome) {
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
  if (existingRequerente.toLowerCase() !== usuarioNome.toLowerCase()) {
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
    usuario: usuarioNome,
    deletedRow: rowNum,
    item: existingObj
  }, 200);
}

function handleDeletePedidos_(body, usuarioNome) {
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
    if (existingRequerente.toLowerCase() !== usuarioNome.toLowerCase()) {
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
    usuario: usuarioNome,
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

function handleListMovimentacoes_(params, usuario) {
  const rows = readSheetWithRowNumbers_(SHEETS_API.MOVIMENTACOES);
  const isAdmin = getUsuarioRole_(usuario) === 'admin';
  const ownerName = normalizeOwnerName_(usuario['Nome']);
  const nomeFiltro = params.nome ? normalizeOwnerName_(params.nome) : null;
  const origemFiltro = params.origem ? String(params.origem).trim() : null;
  const destinoFiltro = params.destino ? String(params.destino).trim() : null;

  const filtered = rows
    .filter(item => {
      const r = item.data;
      // Admin can list all movimentacoes. Regular users are always owner-filtered.
      if (!isAdmin) {
        if (normalizeOwnerName_(r['Nome']) !== ownerName) return false;
        if (nomeFiltro && normalizeOwnerName_(r['Nome']) !== nomeFiltro) return false;
      } else if (nomeFiltro && normalizeOwnerName_(r['Nome']) !== nomeFiltro) {
        return false;
      }
      if (origemFiltro && String(r['Origem'] || '').trim() !== origemFiltro) return false;
      if (destinoFiltro && String(r['Destino'] || '').trim() !== destinoFiltro) return false;
      return true;
    })
    .map(item => Object.assign({ row: item.row }, item.data));

  return jsonResponse_({
    ok: true,
    recurso: 'movimentacoes',
    acao: 'list',
    usuario: usuario['Nome'],
    admin: getUsuarioRole_(usuario) === 'admin',
    count: filtered.length,
    data: filtered
  }, 200);
}

/**
 * Lists only pending movements that the authenticated member can safely accept.
 * The general movement list remains owner-scoped for members.
 */
function handleListMatchingMovimentacoes_(usuario) {
  const memberName = normalizeOwnerName_(usuario['Nome']);
  const scheduleRows = readSheetWithRowNumbers_(SHEETS_API.ESCALA);
  const userRows = readSheetWithRowNumbers_(SHEETS_API.USUARIOS)
    .filter(function(item) { return !isTruthy_(item.data['Desativado']); });
  const usersByName = buildActiveUsersByName_(userRows);
  const memberMatches = usersByName[memberName] || [];

  if (memberMatches.length !== 1) {
    return jsonResponse_({
      ok: false,
      error: 'O usuário autenticado não possui uma identidade única para aceitar trocas.',
      code: 'AMBIGUOUS_MEMBER_NAME'
    }, 409);
  }

  const member = memberMatches[0];
  const matches = readSheetWithRowNumbers_(SHEETS_API.MOVIMENTACOES)
    .filter(function(item) {
      return !!getEligibleIncomingMovement_(item.data, member, scheduleRows, usersByName);
    })
    .map(function(item) { return Object.assign({ row: item.row }, item.data); });

  return jsonResponse_({
    ok: true,
    recurso: 'movimentacoes',
    acao: 'matches',
    usuario: member['Nome'],
    count: matches.length,
    data: matches
  }, 200);
}

function buildActiveUsersByName_(userRows) {
  const usersByName = Object.create(null);
  userRows.forEach(function(item) {
    const name = normalizeOwnerName_(item.data['Nome']);
    if (!name) return;
    if (!usersByName[name]) usersByName[name] = [];
    usersByName[name].push(item.data);
  });
  return usersByName;
}

function getEligibleIncomingMovement_(movement, member, scheduleRows, usersByName) {
  const memberName = normalizeOwnerName_(member && member['Nome']);
  const requesterName = normalizeOwnerName_(movement && movement['Nome']);
  if (!memberName || !requesterName || requesterName === memberName) return null;

  const requesterMatches = usersByName[requesterName] || [];
  if (requesterMatches.length !== 1) return null;
  const requester = requesterMatches[0];
  if (getUsuarioRole_(requester) !== 'member') return null;

  const originRef = parseScheduleRef_(movement['Origem']);
  const destinationRef = parseScheduleRef_(movement['Destino']);
  if (!originRef || !destinationRef) return null;

  const originRows = getScheduleRowsMatchingRef_(scheduleRows, originRef);
  const destinationRows = getScheduleRowsMatchingRef_(scheduleRows, destinationRef);
  if (originRows.length !== 1 || destinationRows.length !== 1) return null;

  const originSlots = getAssignedSlotsForName_(originRows[0].data, requesterName);
  const destinationSlots = getAssignedSlotsForName_(destinationRows[0].data, memberName);
  if (originSlots.length !== 1 || destinationSlots.length !== 1) return null;

  // The receiving member must not already be scheduled on the source date, and
  // the requester must not already be scheduled on the destination date.
  if (isMemberScheduledOnDate_(memberName, originRef.Data, scheduleRows)) return null;
  if (isMemberScheduledOnDate_(requesterName, destinationRef.Data, scheduleRows)) return null;

  const requesterGender = genderGroupForSex_(requester['Sexo']);
  const memberGender = genderGroupForSex_(member['Sexo']);
  const originSlotGender = genderGroupForSlot_(originSlots[0]);
  const destinationSlotGender = genderGroupForSlot_(destinationSlots[0]);
  if (
    !requesterGender ||
    !memberGender ||
    requesterGender !== memberGender ||
    originSlotGender !== requesterGender ||
    destinationSlotGender !== memberGender
  ) {
    return null;
  }

  return {
    requester: requester,
    originRef: originRef,
    destinationRef: destinationRef,
    originRow: originRows[0],
    destinationRow: destinationRows[0],
    originSlot: originSlots[0],
    destinationSlot: destinationSlots[0]
  };
}

function getScheduleRowsMatchingRef_(scheduleRows, ref) {
  return scheduleRows.filter(function(item) {
    return String(item.data['Tipo'] || '').trim() === ref.Tipo &&
      normalizeDate_(item.data['Data']) === ref.Data;
  });
}

function getAssignedSlotsForName_(scheduleData, memberName) {
  const slots = ['Mulher 1', 'Mulher 2', 'Homem 1', 'Homem 2'];
  return slots.filter(function(slot) {
    return normalizeOwnerName_(scheduleData[slot]) === memberName;
  });
}

function isMemberScheduledOnDate_(memberName, date, scheduleRows) {
  return scheduleRows.some(function(item) {
    return normalizeDate_(item.data['Data']) === date &&
      getAssignedSlotsForName_(item.data, memberName).length > 0;
  });
}

function genderGroupForSex_(sex) {
  const value = String(sex || '').trim().toLowerCase();
  if (value === 'f' || value === 'female' || value === 'feminino' || value === 'mulher') {
    return 'female';
  }
  if (value === 'm' || value === 'male' || value === 'masculino' || value === 'homem') {
    return 'male';
  }
  return '';
}

function genderGroupForSlot_(slot) {
  if (/^mulher(?:\s|$)/i.test(String(slot || '').trim())) return 'female';
  if (/^homem(?:\s|$)/i.test(String(slot || '').trim())) return 'male';
  return '';
}

function handleCreateMovimentacao_(body, usuarioNome) {
  // Owner is derived from authenticated member
  const mov = validateAndNormalizeMovimentacaoPayload_(body, usuarioNome, null);
  mov.Nome = usuarioNome;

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
    solicitadoPor: usuarioNome,
    item: Object.assign({ row: insertedRow }, mov)
  }, 201);
}

function handleCreateMovimentacoes_(body, usuarioNome) {
  const items = normalizeBatchItems_(body.items);
  if (items.length === 0) throw new Error('Campo "items" deve conter ao menos uma movimentação.');

  const movimentos = items.map(function(item) {
    const mov = validateAndNormalizeMovimentacaoPayload_(item, usuarioNome, null);
    mov.Nome = usuarioNome;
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
    solicitadoPor: usuarioNome,
    count: createdItems.length,
    items: createdItems
  }, 201);
}

function handleUpdateMovimentacao_(body, usuarioNome) {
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
  if (existingNome.toLowerCase() !== usuarioNome.toLowerCase()) {
    return jsonResponse_({
      ok: false,
      error: 'Acesso negado: você só pode editar suas próprias movimentações.',
      code: 'FORBIDDEN_OWNER_MISMATCH'
    }, 403);
  }

  const mergedInput = Object.assign({}, existingObj, body);
  const movAtualizada = validateAndNormalizeMovimentacaoPayload_(mergedInput, usuarioNome, existingObj);
  movAtualizada.Nome = usuarioNome; // Ensure owner cannot be changed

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
    solicitadoPor: usuarioNome,
    item: Object.assign({ row: rowNum }, movAtualizada)
  }, 200);
}

function handleDeleteMovimentacao_(body, usuarioNome) {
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
  if (existingNome.toLowerCase() !== usuarioNome.toLowerCase()) {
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
    usuario: usuarioNome,
    deletedRow: rowNum,
    item: existingObj
  }, 200);
}

function handleDeleteMovimentacoes_(body, usuarioNome) {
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
    if (existingNome.toLowerCase() !== usuarioNome.toLowerCase()) {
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
    usuario: usuarioNome,
    deletedRows: rows,
    items: items
  }, 200);
}

function handleAcceptMatchingMovimentacao_(body, usuario) {
  const rowNum = parseRowNumber_(body.row);
  if (!rowNum) {
    throw new Error('Campo "row" (número da linha >= 2) é obrigatório para aceitar uma movimentação.');
  }

  const movementSheet = getRequiredSheet_(SHEETS_API.MOVIMENTACOES);
  const movement = readSingleRowAsObject_(movementSheet, rowNum);
  if (!movement) {
    return jsonResponse_({
      ok: false,
      error: 'Essa solicitação não está mais disponível.',
      code: 'MOVEMENT_NO_LONGER_ELIGIBLE'
    }, 409);
  }

  // Sheet row numbers can shift after other requests are deleted. Require the
  // client to echo the displayed request fields and fail closed on stale rows.
  const expectedName = normalizeOwnerName_(body.Nome);
  const expectedOrigin = String(body.Origem || '').trim();
  const expectedDestination = String(body.Destino || '').trim();
  if (
    !expectedName ||
    normalizeOwnerName_(movement['Nome']) !== expectedName ||
    String(movement['Origem'] || '').trim() !== expectedOrigin ||
    String(movement['Destino'] || '').trim() !== expectedDestination
  ) {
    return jsonResponse_({
      ok: false,
      error: 'A solicitação mudou desde que foi carregada. Atualize e tente novamente.',
      code: 'STALE_MOVEMENT_REQUEST'
    }, 409);
  }

  const memberName = normalizeOwnerName_(usuario['Nome']);
  const scheduleRows = readSheetWithRowNumbers_(SHEETS_API.ESCALA);
  const userRows = readSheetWithRowNumbers_(SHEETS_API.USUARIOS)
    .filter(function(item) { return !isTruthy_(item.data['Desativado']); });
  const usersByName = buildActiveUsersByName_(userRows);
  const memberMatches = usersByName[memberName] || [];
  if (memberMatches.length !== 1) {
    return jsonResponse_({
      ok: false,
      error: 'O usuário autenticado não possui uma identidade única para aceitar trocas.',
      code: 'AMBIGUOUS_MEMBER_NAME'
    }, 409);
  }

  const member = memberMatches[0];
  const eligible = getEligibleIncomingMovement_(movement, member, scheduleRows, usersByName);
  if (!eligible) {
    return jsonResponse_({
      ok: false,
      error: 'Essa solicitação não combina mais com sua escala ou não permite uma troca segura.',
      code: 'MOVEMENT_NO_LONGER_ELIGIBLE'
    }, 409);
  }

  if (eligible.originRow.row === eligible.destinationRow.row) {
    return jsonResponse_({
      ok: false,
      error: 'A origem e o destino não identificam eventos diferentes na escala.',
      code: 'AMBIGUOUS_SCHEDULE_REFERENCE'
    }, 409);
  }

  const scaleSheet = getRequiredSheet_(SHEETS_API.ESCALA);
  const originUpdate = {};
  originUpdate[eligible.originSlot] = member['Nome'];
  const destinationUpdate = {};
  destinationUpdate[eligible.destinationSlot] = eligible.requester['Nome'];
  writeObjectToRow_(scaleSheet, eligible.originRow.row, originUpdate);
  writeObjectToRow_(scaleSheet, eligible.destinationRow.row, destinationUpdate);

  // A member's multiple destinations are alternatives for the same origin.
  // Once one is accepted, remove the whole request group.
  const originKey = eligible.originRef.Tipo + ':' + eligible.originRef.Data;
  const requesterName = normalizeOwnerName_(eligible.requester['Nome']);
  const rowsToDelete = readSheetWithRowNumbers_(SHEETS_API.MOVIMENTACOES)
    .filter(function(item) {
      const itemOrigin = parseScheduleRef_(item.data['Origem']);
      return normalizeOwnerName_(item.data['Nome']) === requesterName &&
        itemOrigin &&
        itemOrigin.Tipo + ':' + itemOrigin.Data === originKey;
    })
    .map(function(item) { return item.row; });
  if (rowsToDelete.indexOf(rowNum) < 0) rowsToDelete.push(rowNum);
  rowsToDelete.sort(function(a, b) { return b - a; }).forEach(function(row) {
    movementSheet.deleteRow(row);
  });

  return jsonResponse_({
    ok: true,
    recurso: 'movimentacoes',
    acao: 'accept',
    message: 'Troca aceita e aplicada à escala.',
    deletedRows: rowsToDelete.slice().sort(function(a, b) { return a - b; }),
    applied: {
      solicitante: eligible.requester['Nome'],
      aceitoPor: member['Nome'],
      origem: originKey,
      destino: eligible.destinationRef.Tipo + ':' + eligible.destinationRef.Data,
      origemSlot: eligible.originSlot,
      destinoSlot: eligible.destinationSlot
    }
  }, 200);
}

/**
 * Validates and normalizes a movimentação payload.
 * Supports composite references: "Tipo:YYYY-MM-DD" for Origem and Destino.
 * Validates that Origem references an assignment belonging to the authenticated member.
 */
function validateAndNormalizeMovimentacaoPayload_(source, usuarioAutenticado, fallback) {
  const fb = fallback || {};
  // Never authorize an origin based on a client-supplied name.
  const nome = String(usuarioAutenticado || '').trim();
  if (!nome) throw new Error('Usuario autenticado sem Nome válido.');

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
function validateOrigemOwnership_(ref, usuarioNome) {
  const matchingRows = getScheduleRowsByRef_(ref);
  if (matchingRows.length !== 1) return false;

  const lowerNome = String(usuarioNome || '').trim().toLowerCase();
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

function handleGetByRow_(sheetName, recursoNome, params, usuario) {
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
  const isAdmin = getUsuarioRole_(usuario) === 'admin';
  if (!isAdmin && ownerField && normalizeOwnerName_(obj[ownerField]) !== normalizeOwnerName_(usuario['Nome'])) {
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
    usuario: usuario['Nome'],
    admin: getUsuarioRole_(usuario) === 'admin',
    item: Object.assign({ row: rowNum }, obj)
  }, 200);
}

// ============================================================================
// ADMIN (LISTAGEM GLOBAL + APROVAÇÃO/REJEIÇÃO)
// ============================================================================

function requireAdmin_(usuario) {
  if (getUsuarioRole_(usuario) !== 'admin') {
    return jsonResponse_({
      ok: false,
      error: 'Acesso negado: recurso restrito a administradores.',
      code: 'ADMIN_REQUIRED'
    }, 403);
  }
  return null;
}

function handleAdminListPedidos_(params, usuario) {
  const denied = requireAdmin_(usuario);
  if (denied) return denied;
  return handleListPedidos_(params, usuario);
}

function handleAdminListMovimentacoes_(params, usuario) {
  const denied = requireAdmin_(usuario);
  if (denied) return denied;
  return handleListMovimentacoes_(params, usuario);
}

function handleAdminListUsuarios_(params, usuario) {
  const denied = requireAdmin_(usuario);
  if (denied) return denied;
  const rows = readSheetWithRowNumbers_(SHEETS_API.USUARIOS);
  const filtered = rows
    .filter(item => !isTruthy_(item.data['Desativado']))
    .map(item => Object.assign({ row: item.row }, item.data));
  return jsonResponse_({
    ok: true,
    recurso: 'usuarios',
    acao: 'list',
    count: filtered.length,
    data: filtered
  }, 200);
}

function getWebAppUrl_() {
  try {
    return ScriptApp.getService().getUrl() || '';
  } catch (e) {
    return '';
  }
}

function getLastDeploymentIdFromConfig_() {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName('_config');
    if (!sheet) return '';
    return String(sheet.getRange('A2').getDisplayValue() || '').trim();
  } catch (e) {
    return '';
  }
}

function handleGetDeployment_(params, usuario) {
  const deploymentId = getLastDeploymentIdFromConfig_();
  return jsonResponse_({
    ok: true,
    recurso: 'deployment',
    usuario: usuario['Nome'],
    deployment_id: deploymentId,
    deployment_url: deploymentId,
    has_deployment: !!deploymentId
  }, 200);
}

function buildInviteUrl_(baseUrl, deploymentId, accessToken) {
  const payload = String(deploymentId || '').trim() + ':' + String(accessToken || '').trim();
  const token = Utilities.base64EncodeWebSafe(payload).replace(/=+$/g, '');
  const normalized = String(baseUrl || '').trim().replace(/\/+$/, '');
  const base = normalized || 'https://lucas-campagna.github.io/escala/';
  const sep = base.indexOf('?') >= 0 ? '&' : '?';
  return base + sep + 'token=' + token;
}

function handleCreateUsuario_(body, e) {
  const nome = String(body.Nome || body.nome || '').trim();
  if (!nome) throw new Error('Campo "Nome" é obrigatório.');

  const escalado = body.Escalado !== undefined ? isTruthy_(body.Escalado) : isTruthy_(body.escalado);
  const admin = body.Admin !== undefined ? isTruthy_(body.Admin) : isTruthy_(body.admin);
  const desativado = body.Desativado !== undefined ? isTruthy_(body.Desativado) : isTruthy_(body.desativado);

  const requestedToken = String(body.token_novo || body.access_token || body.AccessToken || '').trim();

  const sheet = getRequiredSheet_(SHEETS_API.USUARIOS);
  const headers = getSheetHeaders_(sheet);
  const rows = readSheetWithRowNumbers_(SHEETS_API.USUARIOS);
  const normalizedName = normalizeOwnerName_(nome);

  const duplicate = rows.find(item => !isTruthy_(item.data['Desativado']) && normalizeOwnerName_(item.data['Nome']) === normalizedName);
  if (duplicate) {
    return jsonResponse_({
      ok: false,
      error: 'Já existe um usuário ativo com esse nome.',
      code: 'DUPLICATE_MEMBER_NAME',
      row: duplicate.row
    }, 409);
  }

  const membersByToken = Object.create(null);
  rows.forEach(item => {
    const existing = String(item.data['Access Token'] || '').trim();
    if (existing) membersByToken[existing] = { row: item.row, usuario: item.data };
  });
  if (requestedToken && membersByToken[requestedToken]) {
    return jsonResponse_({ ok: false, error: 'Access Token informado já está em uso.', code: 'DUPLICATE_ACCESS_TOKEN' }, 409);
  }

  const accessToken = requestedToken || generateUniqueAccessToken_(membersByToken);
  const rowMap = {
    'Nome': nome,
    'Access Token': accessToken,
    'Escalado': escalado,
    'Admin': admin,
    'Desativado': desativado
  };
  sheet.appendRow(headers.map(h => (rowMap[h] !== undefined ? rowMap[h] : '')));
  const insertedRow = sheet.getLastRow();

  const params = (e && e.parameter) || {};
  const deploymentTarget = String(
    body.deployment_id || body.deploymentId || body.script_url || body.scriptUrl ||
    params.deployment_id || params.deploymentId || params.script_url || ''
  ).trim() || getWebAppUrl_();
  const inviteBaseUrl = String(
    body.app_url || body.invite_base_url || body.frontend_url || body.frontendUrl ||
    params.app_url || params.invite_base_url || ''
  ).trim() || 'https://lucas-campagna.github.io/escala/';
  const inviteUrl = deploymentTarget ? buildInviteUrl_(inviteBaseUrl, deploymentTarget, accessToken) : '';

  return jsonResponse_({
    ok: true,
    recurso: 'usuarios',
    acao: 'create',
    message: 'Usuário criado com sucesso.',
    row: insertedRow,
    usuario: { Nome: nome, Escalado: escalado, Admin: admin, Desativado: desativado },
    access_token: accessToken,
    invite_url: inviteUrl,
    invite_base_url: inviteBaseUrl,
    deployment_target: deploymentTarget
  }, 201);
}

function handleAdminAction_(body, usuario) {
  const denied = requireAdmin_(usuario);
  if (denied) return denied;
  const acao = String(body.acao || body.action || '').trim().toLowerCase();
  return withRequestMutationLock_(function() {
    if (acao === 'approve_pedido' || acao === 'approve_pedidos') return handleAdminApprovePedido_(body);
    if (acao === 'reject_pedido' || acao === 'reject_pedidos') return handleAdminRejectPedido_(body);
    if (acao === 'approve_movimentacao' || acao === 'approve_movimentacoes') return handleAdminApproveMovimentacao_(body);
    if (acao === 'reject_movimentacao' || acao === 'reject_movimentacoes') return handleAdminRejectMovimentacao_(body);
    if (acao === 'get_invite') return handleAdminGetInvite_(body);
    if (acao === 'rotate_token') return handleAdminRotateUserToken_(body);
    return jsonResponse_({
      ok: false,
      error: 'Ação admin inválida: ' + acao + '.'
    }, 400);
  });
}

function handleAdminApprovePedido_(body) {
  const rowNum = parseRowNumber_(body.row !== undefined ? body.row : body.id);
  if (!rowNum) throw new Error('Campo "row" é obrigatório para aprovar pedido.');
  const sheet = getRequiredSheet_(SHEETS_API.PEDIDOS);
  const existing = readSingleRowAsObject_(sheet, rowNum);
  if (!existing) throw new Error('Pedido na linha ' + rowNum + ' não encontrado.');

  // Pedido não altera Escala automaticamente; aprovação = remove da fila após processamento admin.
  sheet.deleteRow(rowNum);
  return jsonResponse_({
    ok: true,
    recurso: 'admin',
    acao: 'approve_pedido',
    deletedRow: rowNum,
    item: existing
  }, 200);
}

function handleAdminRejectPedido_(body) {
  const rowNum = parseRowNumber_(body.row !== undefined ? body.row : body.id);
  if (!rowNum) throw new Error('Campo "row" é obrigatório para rejeitar pedido.');
  const sheet = getRequiredSheet_(SHEETS_API.PEDIDOS);
  const existing = readSingleRowAsObject_(sheet, rowNum);
  if (!existing) throw new Error('Pedido na linha ' + rowNum + ' não encontrado.');
  sheet.deleteRow(rowNum);
  return jsonResponse_({
    ok: true,
    recurso: 'admin',
    acao: 'reject_pedido',
    deletedRow: rowNum,
    item: existing
  }, 200);
}

function handleAdminRejectMovimentacao_(body) {
  const rowNum = parseRowNumber_(body.row !== undefined ? body.row : body.id);
  if (!rowNum) throw new Error('Campo "row" é obrigatório para rejeitar movimentação.');
  const sheet = getRequiredSheet_(SHEETS_API.MOVIMENTACOES);
  const existing = readSingleRowAsObject_(sheet, rowNum);
  if (!existing) throw new Error('Movimentação na linha ' + rowNum + ' não encontrada.');
  sheet.deleteRow(rowNum);
  return jsonResponse_({
    ok: true,
    recurso: 'admin',
    acao: 'reject_movimentacao',
    deletedRow: rowNum,
    item: existing
  }, 200);
}

function handleAdminApproveMovimentacao_(body) {
  const rowNum = parseRowNumber_(body.row !== undefined ? body.row : body.id);
  if (!rowNum) throw new Error('Campo "row" é obrigatório para aprovar movimentação.');

  const movSheet = getRequiredSheet_(SHEETS_API.MOVIMENTACOES);
  const mov = readSingleRowAsObject_(movSheet, rowNum);
  if (!mov) throw new Error('Movimentação na linha ' + rowNum + ' não encontrada.');

  const nome = String(mov['Nome'] || '').trim();
  const origemRef = parseScheduleRef_(mov['Origem']);
  const destinoRef = parseScheduleRef_(mov['Destino']);
  if (!nome || !origemRef || !destinoRef) {
    throw new Error('Movimentação inválida: Nome/Origem/Destino ausentes ou malformados.');
  }

  const escalaSheet = getRequiredSheet_(SHEETS_API.ESCALA);
  const origemRows = getScheduleRowsByRefFromSheet_(escalaSheet, origemRef);
  const destinoRows = getScheduleRowsByRefFromSheet_(escalaSheet, destinoRef);
  if (origemRows.length !== 1) throw new Error('Origem não encontrada ou ambígua na Escala.');
  if (destinoRows.length !== 1) throw new Error('Destino não encontrado ou ambíguo na Escala.');

  const origemRowNum = origemRows[0].row;
  const destinoRowNum = destinoRows[0].row;
  const origemObj = origemRows[0].data;
  const destinoObj = destinoRows[0].data;
  const slotCols = ['Mulher 1', 'Mulher 2', 'Homem 1', 'Homem 2'];
  const lowerNome = nome.toLowerCase();
  const origemSlot = slotCols.find(function(col) {
    return String(origemObj[col] || '').trim().toLowerCase() === lowerNome;
  });
  if (!origemSlot) {
    throw new Error('O solicitante não está mais escalado na origem informada.');
  }

  // Aplica troca na Escala: move o solicitante para o destino.
  // Se houver alguém no destino no mesmo slot, troca (swap). Caso contrário,
  // coloca no primeiro slot vazio do mesmo gênero quando possível, senão no slot da origem.
  const sexoSolicitante = getUsuarioSexoByNome_(nome);
  const destinoSlot = pickDestinoSlot_(destinoObj, origemSlot, sexoSolicitante);
  const destinoOcupante = String(destinoObj[destinoSlot] || '').trim();

  const origemUpdate = {};
  origemUpdate[origemSlot] = destinoOcupante; // swap or empty
  const destinoUpdate = {};
  destinoUpdate[destinoSlot] = nome;

  writeObjectToRow_(escalaSheet, origemRowNum, origemUpdate);
  if (destinoRowNum !== origemRowNum) {
    // refresh destination row object not needed; write only target slot
    writeObjectToRow_(escalaSheet, destinoRowNum, destinoUpdate);
  } else {
    // same row (should not happen due to validation) - merge
    writeObjectToRow_(escalaSheet, destinoRowNum, Object.assign({}, origemUpdate, destinoUpdate));
  }

  // Remove a movimentação aprovada e as demais opções do mesmo usuário/origem.
  const allMovs = readSheetWithRowNumbers_(SHEETS_API.MOVIMENTACOES);
  const sameGroupRows = allMovs
    .filter(function(item) {
      return normalizeOwnerName_(item.data['Nome']) === normalizeOwnerName_(nome) &&
        String(item.data['Origem'] || '').trim() === String(mov['Origem'] || '').trim();
    })
    .map(function(item) { return item.row; });
  const rowsToDelete = Array.from(new Set(sameGroupRows.concat([rowNum]))).sort(function(a,b){ return b-a; });
  rowsToDelete.forEach(function(r) { movSheet.deleteRow(r); });

  return jsonResponse_({
    ok: true,
    recurso: 'admin',
    acao: 'approve_movimentacao',
    message: 'Movimentação aprovada e escala atualizada.',
    deletedRows: rowsToDelete.slice().sort(function(a,b){ return a-b; }),
    applied: {
      nome: nome,
      origem: String(mov['Origem'] || '').trim(),
      destino: String(mov['Destino'] || '').trim(),
      origemSlot: origemSlot,
      destinoSlot: destinoSlot,
      swappedWith: destinoOcupante || null
    }
  }, 200);
}

function handleAdminGetInvite_(body) {
  const rowNum = parseRowNumber_(body.row !== undefined ? body.row : body.id);
  if (!rowNum) throw new Error('Campo "row" é obrigatório para obter link de convite.');

  const sheet = getRequiredSheet_(SHEETS_API.USUARIOS);
  const user = readSingleRowAsObject_(sheet, rowNum);
  if (!user) throw new Error('Usuário na linha ' + rowNum + ' não encontrado.');

  const accessToken = String(user['Access Token'] || '').trim();
  if (!accessToken) throw new Error('Usuário não possui Access Token.');

  const params = (body.params || {});
  const deploymentTarget = String(
    body.deployment_id || body.deploymentId || body.script_url || body.scriptUrl ||
    params.deployment_id || params.deploymentId || params.script_url || ''
  ).trim() || ScriptApp.getService().getUrl();
  const inviteBaseUrl = String(
    body.app_url || body.invite_base_url || body.frontend_url || body.frontendUrl ||
    params.app_url || params.invite_base_url || ''
  ).trim() || 'https://lucas-campagna.github.io/escala/';

  const payload = deploymentTarget + ':' + accessToken;
  const token = Utilities.base64EncodeWebSafe(payload).replace(/=+$/g, '');
  const normalized = String(inviteBaseUrl || '').trim().replace(/\/+$/, '');
  const base = normalized || 'https://lucas-campagna.github.io/escala/';
  const sep = base.indexOf('?') >= 0 ? '&' : '?';
  const inviteUrl = base + sep + 'token=' + token;

  return jsonResponse_({
    ok: true,
    recurso: 'admin',
    acao: 'get_invite',
    row: rowNum,
    usuario: { Nome: user['Nome'], Escalado: user['Escalado'], Admin: user['Admin'] },
    invite_url: inviteUrl,
    invite_base_url: inviteBaseUrl,
    deployment_target: deploymentTarget
  }, 200);
}

function handleAdminRotateUserToken_(body) {
  const rowNum = parseRowNumber_(body.row !== undefined ? body.row : body.id);
  if (!rowNum) throw new Error('Campo "row" é obrigatório para rotacionar token.');

  const sheet = getRequiredSheet_(SHEETS_API.USUARIOS);
  const user = readSingleRowAsObject_(sheet, rowNum);
  if (!user) throw new Error('Usuário na linha ' + rowNum + ' não encontrado.');

  const headers = getSheetHeaders_(sheet);
  const tokenColumnIndex = headers.indexOf('Access Token');
  if (tokenColumnIndex < 0) throw new Error('Coluna "Access Token" não encontrada.');

  const rows = readSheetWithRowNumbers_(SHEETS_API.USUARIOS);
  const membersByToken = Object.create(null);
  rows.forEach(item => {
    const existing = String(item.data['Access Token'] || '').trim();
    if (existing) membersByToken[existing] = { row: item.row, usuario: item.data };
  });
  delete membersByToken[String(user['Access Token'] || '').trim()];

  const newToken = generateUniqueAccessToken_(membersByToken);
  sheet.getRange(rowNum, tokenColumnIndex + 1).setValue(newToken);
  SpreadsheetApp.flush();

  const params = (body.params || {});
  const deploymentTarget = String(
    body.deployment_id || body.deploymentId || body.script_url || body.scriptUrl ||
    params.deployment_id || params.deploymentId || params.script_url || ''
  ).trim() || ScriptApp.getService().getUrl();
  const inviteBaseUrl = String(
    body.app_url || body.invite_base_url || body.frontend_url || body.frontendUrl ||
    params.app_url || params.invite_base_url || ''
  ).trim() || 'https://lucas-campagna.github.io/escala/';

  const payload = deploymentTarget + ':' + newToken;
  const token = Utilities.base64EncodeWebSafe(payload).replace(/=+$/g, '');
  const normalized = String(inviteBaseUrl || '').trim().replace(/\/+$/, '');
  const base = normalized || 'https://lucas-campagna.github.io/escala/';
  const sep = base.indexOf('?') >= 0 ? '&' : '?';
  const inviteUrl = base + sep + 'token=' + token;

  return jsonResponse_({
    ok: true,
    recurso: 'admin',
    acao: 'rotate_token',
    message: 'Token rotacionado com sucesso.',
    row: rowNum,
    usuario: { Nome: user['Nome'], Escalado: user['Escalado'], Admin: user['Admin'] },
    access_token: newToken,
    invite_url: inviteUrl,
    invite_base_url: inviteBaseUrl,
    deployment_target: deploymentTarget
  }, 200);
}

function getScheduleRowsByRefFromSheet_(sheet, ref) {
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0].map(function(h) { return String(h || '').trim(); });
  const result = [];
  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    const hasContent = row.some(function(cell) { return cell !== '' && cell !== null && cell !== undefined; });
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
    if (String(obj['Tipo'] || '').trim() === ref.Tipo && normalizeDate_(obj['Data']) === ref.Data) {
      result.push({ row: r + 1, data: obj });
    }
  }
  return result;
}

function getUsuarioSexoByNome_(nome) {
  const target = normalizeOwnerName_(nome);
  const rows = readSheetWithRowNumbers_(SHEETS_API.USUARIOS);
  const match = rows.find(function(item) {
    return !isTruthy_(item.data['Desativado']) && normalizeOwnerName_(item.data['Nome']) === target;
  });
  return match ? String(match.data['Sexo'] || '').trim().toLowerCase() : '';
}

function pickDestinoSlot_(destinoObj, origemSlot, sexo) {
  const isFemale = sexo === 'feminino' || sexo === 'f';
  const isMale = sexo === 'masculino' || sexo === 'm';
  const preferredGroup = isFemale ? ['Mulher 1', 'Mulher 2'] : (isMale ? ['Homem 1', 'Homem 2'] : [origemSlot]);
  // Prefer same slot name when compatible, then an empty slot in same gender group, then same slot/gender swap.
  if (preferredGroup.indexOf(origemSlot) >= 0) return origemSlot;
  for (let i = 0; i < preferredGroup.length; i++) {
    if (!String(destinoObj[preferredGroup[i]] || '').trim()) return preferredGroup[i];
  }
  return preferredGroup[0] || origemSlot;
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

  const matches = readSheetWithRowNumbers_(SHEETS_API.USUARIOS)
    .filter(item => {
      const usuario = item.data;
      if (isTruthy_(usuario['Desativado'])) return false;
      return String(usuario['Access Token'] || '').trim() === cleanToken;
    });

  // Tokens duplicados tornam a identidade ambígua; falhe fechado.
  return matches.length === 1 ? matches[0].data : null;
}

/**
 * Rotaciona o token atual do usuario autenticado.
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
        error: 'Access Token duplicado na aba Usuarios; solicite correção ao administrador.',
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

    const sheet = getRequiredSheet_(SHEETS_API.USUARIOS);
    const headers = getSheetHeaders_(sheet);
    const tokenColumnIndex = headers.indexOf('Access Token');
    if (tokenColumnIndex < 0) {
      return jsonResponse_({
        ok: false,
        error: 'A coluna "Access Token" não foi encontrada na aba Usuarios.'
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
  const rows = readSheetWithRowNumbers_(SHEETS_API.USUARIOS);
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
 * resources. The current sheet schema uses Usuarios.Nome as request ownership,
 * so duplicate active names are ambiguous and fail closed.
 */
function getUsuarioRole_(usuario) {
  if (isTruthy_(usuario['Admin'])) return 'admin';
  return isTruthy_(usuario['Escalado']) ? 'member' : 'support';
}

function validateRequestAccess_(usuario, recurso) {
  const role = getUsuarioRole_(usuario);
  const roleAllowed = role === 'admin'
    ? recurso === 'pedidos'
    : (recurso === 'pedidos' ? role === 'support' : role === 'member');
  if (!roleAllowed) {
    return jsonResponse_({
      ok: false,
      error: 'Acesso negado: recurso indisponível para este perfil.',
      code: 'ROLE_FORBIDDEN'
    }, 403);
  }

  const ownerName = normalizeOwnerName_(usuario['Nome']);
  if (!ownerName) {
    return jsonResponse_({
      ok: false,
      error: 'O usuário autenticado não possui um Nome válido.',
      code: 'MEMBER_NAME_MISSING'
    }, 409);
  }

  const matchingNames = readSheetWithRowNumbers_(SHEETS_API.USUARIOS)
    .filter(item => {
      const candidate = item.data;
      return !isTruthy_(candidate['Desativado']) &&
        normalizeOwnerName_(candidate['Nome']) === ownerName;
    });

  if (matchingNames.length !== 1) {
    return jsonResponse_({
      ok: false,
      error: 'Nome de usuario duplicado ou ambíguo em Usuarios; solicite correção ao administrador.',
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
