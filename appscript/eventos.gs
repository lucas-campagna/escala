/**
 * Função vinculada ao clique do botão na planilha.
 * Abre um popup solicitando o ano e executa a geração da escala.
 */
function abrirPopupGerarEscala() {
  const ui = SpreadsheetApp.getUi();
  const resposta = ui.prompt(
    "Gerar Escala Anual",
    "Informe o ano para gerar a escala (ex.: 2027):",
    ui.ButtonSet.OK_CANCEL
  );

  if (resposta.getSelectedButton() !== ui.Button.OK) {
    return;
  }

  const textoAno = String(resposta.getResponseText() || "").trim();
  const ano = parseInt(textoAno, 10);

  if (!/^\d{4}$/.test(textoAno) || isNaN(ano) || ano < 1900 || ano > 2100) {
    ui.alert("Ano inválido", "Por favor, digite um ano válido com 4 dígitos (ex.: 2027).", ui.ButtonSet.OK);
    return;
  }

  try {
    gerarEscalaAnual(ano);
    ui.alert("Escala gerada", `A escala de ${ano} foi gerada com sucesso!`, ui.ButtonSet.OK);
  } catch (err) {
    ui.alert("Erro ao gerar escala", err.message || String(err), ui.ButtonSet.OK);
  }
}
