const SHEETS_API = {
  ESCALA: 'Escala',
  PEDIDOS: 'Pedidos',
  MOVIMENTACOES: 'Movimentações',
  EVENTOS_PADROES: 'Eventos Padrões',
  MEMBROS: 'Membros'
};

// A token anterior só pode ser usada para repetir a operação de rotação por
// alguns minutos caso a resposta da primeira chamada não chegue ao navegador.
const TOKEN_ROTATION_RETRY_TTL_SECONDS = 300;
