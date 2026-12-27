// =========================================================
// Configuração e estado inicial da aplicação
// =========================================================

// Chave usada na gaveta de memória do navegador (localStorage)
const STORAGE_KEY = 'calcmargem_history_v1';

// Estado atual da aplicação
let mode = 'B2B'; // 'B2B' (sem IVA) ou 'B2C' (PVP com IVA)
let lastValidResult = null;
let editingItemId = null; // Guarda o ID do produto em edição (null = novo produto)
let showFullList = false; // Controla se a lista completa está aberta manualmente
let historyItems = loadHistory();

// =========================================================
// Referências aos elementos do ecrã (DOM)
// =========================================================
const modeB2BBtn = document.getElementById('modeB2B');
const modeB2CBtn = document.getElementById('modeB2C');
const itemNameInput = document.getElementById('itemName');
const itemSuggestions = document.getElementById('itemSuggestions');
const costInput = document.getElementById('cost');
const priceInput = document.getElementById('price');
const priceLabel = document.getElementById('priceLabel');
const vatInput = document.getElementById('vat');
const saveBtn = document.getElementById('saveBtn');
const cancelEditBtn = document.getElementById('cancelEditBtn');
const clearBtn = document.getElementById('clearBtn');
const alertBox = document.getElementById('alertBox');
const resProfit = document.getElementById('resProfit');
const resMargin = document.getElementById('resMargin');
const resMarkup = document.getElementById('resMarkup');
const resVatTitle = document.getElementById('resVatTitle');
const resVatPrice = document.getElementById('resVatPrice');
const resVatHint = document.getElementById('resVatHint');
const profitChartCard = document.getElementById('profitChartCard');
const chartSummary = document.getElementById('chartSummary');
const chartCostBar = document.getElementById('chartCostBar');
const chartProfitBar = document.getElementById('chartProfitBar');
const chartCostLabel = document.getElementById('chartCostLabel');
const chartProfitLabel = document.getElementById('chartProfitLabel');
const chartProfitDot = document.getElementById('chartProfitDot');
const historySearch = document.getElementById('historySearch');
const toggleListBtn = document.getElementById('toggleListBtn');
const searchStatus = document.getElementById('searchStatus');
const historyTableWrapper = document.getElementById('historyTableWrapper');
const exportCsvBtn = document.getElementById('exportCsvBtn');
const exportJsonBtn = document.getElementById('exportJsonBtn');
const importJsonBtn = document.getElementById('importJsonBtn');
const importJsonInput = document.getElementById('importJsonInput');
const clearHistoryBtn = document.getElementById('clearHistoryBtn');
const historyTableBody = document.getElementById('historyTableBody');

// =========================================================
// Utilitários de formatação, conversão e alertas
// =========================================================

// Formata números em euros no padrão português (ex.: 12,50 €)
function formatCurrency(value) {
  return value.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });
}

// Formata percentagens com 2 casas decimais (ex.: 25,00 %)
function formatPercent(value) {
  return value.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' %';
}

// Converte texto com vírgula ou ponto para número decimal
function parseDecimal(raw) {
  if (raw === null || raw === undefined) return NaN;
  const cleaned = String(raw).trim().replace(',', '.');
  if (cleaned === '') return NaN;
  return Number(cleaned);
}

// Mostra uma mensagem de aviso, erro ou sucesso na interface
function showAlert(message, type = 'warning') {
  alertBox.textContent = message;
  alertBox.className = `alert show ${type}`;
}

// Esconde a caixa de alerta
function hideAlert() {
  alertBox.textContent = '';
  alertBox.className = 'alert';
}

// Repõe os cartões de resultado para o estado vazio
function resetResults() {
  resProfit.textContent = '—';
  resProfit.className = 'result-value';
  resMargin.textContent = '—';
  resMarkup.textContent = '—';
  resVatPrice.textContent = '—';
  if (profitChartCard) {
    profitChartCard.classList.remove('show');
  }
  lastValidResult = null;
}

// Atualiza a barra visual de proporção entre Custo e Lucro
function updateProfitChart(cost, basePrice, profit, margin) {
  if (!profitChartCard || basePrice <= 0) return;
  profitChartCard.classList.add('show');

  if (profit < 0) {
    // Caso de prejuízo: barra 100% vermelha para alerta imediato
    chartCostBar.style.width = '100%';
    chartCostBar.className = 'chart-segment loss';
    chartProfitBar.style.width = '0%';
    chartProfitDot.style.background = '#ef4444';
    chartSummary.textContent = 'Venda com prejuízo';
    chartCostLabel.textContent = `Custo: ${formatCurrency(cost)}`;
    chartProfitLabel.textContent = `Prejuízo: ${formatCurrency(profit)}`;
    return;
  }

  const costPct = Math.min(100, Math.max(0, (cost / basePrice) * 100));
  const profitPct = Math.max(0, 100 - costPct);

  chartCostBar.className = 'chart-segment cost';
  chartCostBar.style.width = `${costPct.toFixed(1)}%`;
  chartProfitBar.className = 'chart-segment profit';
  chartProfitBar.style.width = `${profitPct.toFixed(1)}%`;
  chartProfitDot.style.background = '#10b981';

  chartSummary.textContent = `Total base: ${formatCurrency(basePrice)}`;
  chartCostLabel.textContent = `Custo: ${formatPercent(costPct)} (${formatCurrency(cost)})`;
  chartProfitLabel.textContent = `Lucro: ${formatPercent(margin)} (${formatCurrency(profit)})`;
}

// Evita que caracteres especiais no nome do produto partam o HTML da tabela
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// =========================================================
// Lógica de modos B2B / B2C e cálculos de margem
// =========================================================

// Alterna entre B2B e B2C sem recalcular os cartões até o utilizador editar um valor
function setPriceMode(newMode) {
  mode = newMode;
  modeB2BBtn.classList.toggle('active', mode === 'B2B');
  modeB2CBtn.classList.toggle('active', mode === 'B2C');
  if (mode === 'B2B') {
    priceLabel.innerHTML = 'Preço de venda <span class="label-hint">(€, sem IVA)</span>';
    resVatTitle.textContent = 'Preço final com IVA';
    resVatHint.textContent = 'Adiciona a taxa de IVA para ver o PVP';
  } else {
    priceLabel.innerHTML = 'PVP final <span class="label-hint">(€, com IVA)</span>';
    resVatTitle.textContent = 'Preço base sem IVA';
    resVatHint.textContent = 'PVP ÷ (1 + IVA/100)';
  }
}

// Função principal: lê os inputs, valida os números e atualiza os cartões
function calculate() {
  hideAlert();
  resetResults();

  const costRaw = costInput.value.trim();
  const priceRaw = priceInput.value.trim();
  const vatRaw = vatInput.value.trim();

  if (costRaw === '' && priceRaw === '') {
    return;
  }

  const cost = parseDecimal(costRaw);
  const enteredPrice = parseDecimal(priceRaw);
  const vat = vatRaw === '' ? NaN : parseDecimal(vatRaw);

  if (Number.isNaN(cost) || Number.isNaN(enteredPrice)) {
    showAlert('Introduz valores numéricos válidos para o custo e para o preço.', 'warning');
    return;
  }

  if (cost < 0 || enteredPrice < 0) {
    showAlert('Os valores de custo e preço não podem ser negativos.', 'error');
    return;
  }

  if (enteredPrice === 0) {
    showAlert('O preço de venda tem de ser superior a zero para calcular a margem.', 'error');
    return;
  }

  if (vatRaw !== '' && (Number.isNaN(vat) || vat < 0)) {
    showAlert('A taxa de IVA deve ser um número igual ou superior a zero.', 'error');
    return;
  }

  let basePrice = enteredPrice;
  let vatDisplayValue = null;

  if (mode === 'B2C') {
    if (Number.isNaN(vat)) {
      showAlert('No modo PVP com IVA (B2C), indica a taxa de IVA para calcular o preço base sem IVA.', 'warning');
      return;
    }
    basePrice = enteredPrice / (1 + vat / 100);
    vatDisplayValue = basePrice;
  } else if (!Number.isNaN(vat)) {
    vatDisplayValue = enteredPrice * (1 + vat / 100);
  }

  const profit = basePrice - cost;
  const margin = (profit / basePrice) * 100;
  const markup = cost === 0 ? null : (profit / cost) * 100;

  resProfit.textContent = formatCurrency(profit);
  resProfit.className = 'result-value ' + (profit < 0 ? 'negative' : 'positive');
  resMargin.textContent = formatPercent(margin);
  resMarkup.textContent = markup === null ? 'N/A (custo 0)' : formatPercent(markup);
  resVatPrice.textContent = vatDisplayValue === null ? '—' : formatCurrency(vatDisplayValue);

  if (profit < 0) {
    showAlert('Atenção: o preço base sem IVA é inferior ao custo. Estás a vender com prejuízo.', 'error');
  } else if (cost === 0) {
    showAlert('Custo igual a 0,00 €: o markup não pode ser calculado por divisão por zero.', 'warning');
  }

  updateProfitChart(cost, basePrice, profit, margin);

  lastValidResult = {
    name: itemNameInput.value.trim() || 'Sem nome',
    mode,
    cost,
    enteredPrice,
    vat: Number.isNaN(vat) ? '' : vat,
    basePrice,
    profit,
    margin,
    markup
  };
}

// =========================================================
// Persistência em localStorage
// =========================================================

// Lê o histórico guardado no navegador com proteção contra dados corrompidos
function loadHistory() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    return [];
  }
}

// Grava o histórico atual no navegador
function persistHistory() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(historyItems));
  } catch (err) {
    showAlert('Não foi possível guardar no armazenamento local do navegador.', 'warning');
  }
}

// =========================================================
// Renderização, pesquisa e gestão do histórico
// =========================================================

// Atualiza as sugestões automáticas (datalist) com os nomes únicos do histórico
function updateItemSuggestions() {
  // Desativado: removida a <datalist> nativa para evitar a barra preta do navegador ao editar
  if (!itemSuggestions) return;
  itemSuggestions.innerHTML = '';
}

// Desenha a tabela do histórico apenas quando o utilizador pesquisa ou abre a lista completa
function renderHistory() {
  const query = historySearch.value.trim().toLowerCase();
  const filtered = query
    ? historyItems.filter((item) => item.name.toLowerCase().includes(query))
    : historyItems;

  // Atualiza o texto do botão de abrir/fechar lista
  toggleListBtn.textContent = showFullList ? 'Fechar lista' : 'Ver lista completa';

  // Caso 1: Sem pesquisa ativa e lista completa fechada -> mantém a tabela escondida
  if (!query && !showFullList) {
    historyTableWrapper.classList.add('hidden');
    searchStatus.innerHTML = historyItems.length
      ? `<span>Escreve na barra de pesquisa para encontrar um artigo (${historyItems.length} guardados).</span>`
      : '<span>Ainda não há artigos guardados no histórico.</span>';
    return;
  }

  // Caso 2: Há pesquisa, mas não encontrou nenhum artigo (e a lista completa não está aberta)
  if (query && !filtered.length && !showFullList) {
    historyTableWrapper.classList.add('hidden');
    searchStatus.innerHTML = `
      <span>Nenhum artigo encontrado para "<strong>${escapeHtml(historySearch.value.trim())}</strong>".</span>
      <button type="button" class="btn-secondary btn-small" id="openListFromEmptyBtn">Abrir lista completa</button>
    `;
    const openBtn = document.getElementById('openListFromEmptyBtn');
    if (openBtn) {
      openBtn.addEventListener('click', () => {
        historySearch.value = '';
        showFullList = true;
        renderHistory();
      });
    }
    return;
  }

  // Caso 3: Mostrar a tabela (resultados da pesquisa ou lista completa)
  historyTableWrapper.classList.remove('hidden');
  const itemsToRender = (showFullList && !filtered.length) ? historyItems : filtered;

  if (showFullList && !query) {
    searchStatus.innerHTML = `<span>A mostrar todos os artigos (${historyItems.length}).</span>`;
  } else if (showFullList && query && !filtered.length) {
    searchStatus.innerHTML = `<span>Sem correspondência exata para "${escapeHtml(historySearch.value.trim())}". A mostrar lista completa.</span>`;
  } else {
    searchStatus.innerHTML = `<span>${itemsToRender.length} resultado(s) encontrado(s).</span>`;
  }

  if (!itemsToRender.length) {
    historyTableBody.innerHTML = '<tr><td colspan="7" class="empty-state">Ainda não há artigos guardados no histórico.</td></tr>';
    return;
  }

  historyTableBody.innerHTML = itemsToRender.map((item) => `
    <tr class="${item.id === editingItemId ? 'editing-row' : ''}">
      <td>${escapeHtml(item.name)}</td>
      <td>${escapeHtml(item.mode)}</td>
      <td>${formatCurrency(Number(item.cost))}</td>
      <td>${formatCurrency(Number(item.basePrice))}</td>
      <td>${formatCurrency(Number(item.profit))}</td>
      <td>${formatPercent(Number(item.margin))}</td>
      <td>
        <div class="row-actions">
          <button type="button" class="btn-secondary btn-small" data-edit-id="${item.id}">Editar</button>
          <button type="button" class="btn-danger btn-small" data-delete-id="${item.id}">Eliminar</button>
        </div>
      </td>
    </tr>
  `).join('');
}

// =========================================================
// Edição, gravação e eliminação de artigos
// =========================================================

// Sai do modo de edição e repõe o texto dos botões
function exitEditMode() {
  editingItemId = null;
  saveBtn.textContent = 'Guardar no histórico';
  cancelEditBtn.style.display = 'none';
  renderHistory();
}

// Limpa os campos do formulário e os resultados
function clearForm() {
  itemNameInput.value = '';
  costInput.value = '';
  priceInput.value = '';
  vatInput.value = '';
  resetResults();
}

// Carrega os dados de um produto da lista para o formulário para edição
function startEditHistoryItem(id) {
  const item = historyItems.find((entry) => entry.id === id);
  if (!item) return;

  editingItemId = item.id;
  itemNameInput.value = item.name === 'Sem nome' ? '' : item.name;
  costInput.value = String(item.cost).replace('.', ',');
  priceInput.value = String(item.enteredPrice ?? item.basePrice).replace('.', ',');
  vatInput.value = (item.vat !== undefined && item.vat !== '') ? String(item.vat).replace('.', ',') : '';
  setPriceMode(item.mode === 'B2C' ? 'B2C' : 'B2B');
  calculate();

  saveBtn.textContent = 'Atualizar produto';
  cancelEditBtn.style.display = 'inline-block';
  renderHistory();
  showAlert(`A editar "${item.name}". Altera os valores e clica em "Atualizar produto".`, 'warning');
  itemNameInput.focus();
}

// Guarda o cálculo atual no histórico (ou atualiza se estiver em modo de edição)
function saveCurrentToHistory() {
  // Recalcula sempre antes de guardar para garantir que o nome e os números estão atualizados
  calculate();
  if (!lastValidResult) {
    showAlert('Preenche primeiro um custo e um preço válidos antes de guardar.', 'warning');
    return;
  }

  if (editingItemId !== null) {
    const index = historyItems.findIndex((item) => Number(item.id) === Number(editingItemId));
    if (index !== -1) {
      historyItems[index] = { ...lastValidResult, id: editingItemId };
      const updatedName = lastValidResult.name;
      persistHistory();
      updateItemSuggestions();
      exitEditMode();
      clearForm();
      showAlert(`"${updatedName}" atualizado no histórico!`, 'success');
      return;
    }
    // Se por algum motivo o ID em edição já não existir, sai do modo de edição para evitar estados inconsistentes
    editingItemId = null;
  }

  historyItems.unshift({ ...lastValidResult, id: Date.now() });
  persistHistory();
  renderHistory();
  updateItemSuggestions();
  showAlert(`"${lastValidResult.name}" guardado no histórico!`, 'success');
}

// Remove uma linha específica do histórico
function deleteHistoryItem(id) {
  if (editingItemId === id) {
    exitEditMode();
  }
  historyItems = historyItems.filter((item) => item.id !== id);
  persistHistory();
  renderHistory();
  updateItemSuggestions();
}

// =========================================================
// Exportação CSV e cópia de segurança (JSON)
// =========================================================

// Exporta o histórico para CSV compatível com Excel em pt-PT (separador ;)
function exportHistoryCsv() {
  if (!historyItems.length) {
    showAlert('Não há itens no histórico para exportar.', 'warning');
    return;
  }

  const header = ['Nome', 'Modo', 'Custo (€)', 'Preço s/ IVA (€)', 'Lucro (€)', 'Margem (%)'];
  const rows = historyItems.map((item) => [
    `"${String(item.name).replace(/"/g, '""')}"`,
    item.mode,
    Number(item.cost).toFixed(2).replace('.', ','),
    Number(item.basePrice).toFixed(2).replace('.', ','),
    Number(item.profit).toFixed(2).replace('.', ','),
    Number(item.margin).toFixed(2).replace('.', ',')
  ].join(';'));

  const csvContent = '\uFEFF' + [header.join(';'), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'calcmargem-historico.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  showAlert('Ficheiro CSV descarregado com sucesso!', 'success');
}

// Exporta o histórico em formato JSON para cópia de segurança (ex.: Google Drive)
function exportHistoryJson() {
  if (!historyItems.length) {
    showAlert('Não há itens no histórico para exportar.', 'warning');
    return;
  }

  const dataStr = JSON.stringify(historyItems, null, 2);
  const blob = new Blob([dataStr], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'calcmargem-historico.json';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  showAlert('Backup JSON descarregado! Podes guardá-lo no Google Drive.', 'success');
}

// Importa um ficheiro JSON exportado anteriormente
function importHistoryJson(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(e.target.result);
      if (!Array.isArray(parsed)) throw new Error('Formato inválido');

      const validItems = parsed.filter((item) => item && typeof item === 'object' && 'name' in item);
      if (!validItems.length) {
        showAlert('O ficheiro JSON não contém registos válidos.', 'error');
        return;
      }

      historyItems = validItems;
      persistHistory();
      renderHistory();
      updateItemSuggestions();
      showAlert(`Importados ${validItems.length} artigos com sucesso!`, 'success');
    } catch (err) {
      showAlert('Erro ao ler o ficheiro JSON. Verifica se escolheste o backup correto.', 'error');
    } finally {
      importJsonInput.value = '';
    }
  };
  reader.readAsText(file);
}

// =========================================================
// Eventos de interação do utilizador
// =========================================================
modeB2BBtn.addEventListener('click', () => setPriceMode('B2B'));
modeB2CBtn.addEventListener('click', () => setPriceMode('B2C'));

[costInput, priceInput, vatInput].forEach((input) => {
  input.addEventListener('input', calculate);
});

// Quando o utilizador escolhe um nome já existente nas sugestões, preenche os últimos valores guardados
// Nota: não interfere se o utilizador estiver a editar uma linha existente (editingItemId !== null)
itemNameInput.addEventListener('change', () => {
  if (editingItemId !== null) return;
  const typed = itemNameInput.value.trim().toLowerCase();
  const match = historyItems.find((item) => item.name.toLowerCase() === typed);
  if (match) {
    costInput.value = String(match.cost).replace('.', ',');
    priceInput.value = String(match.enteredPrice ?? match.basePrice).replace('.', ',');
    if (match.vat !== undefined && match.vat !== '') {
      vatInput.value = String(match.vat).replace('.', ',');
    }
    setPriceMode(match.mode === 'B2C' ? 'B2C' : 'B2B');
    calculate();
  }
});

saveBtn.addEventListener('click', saveCurrentToHistory);

cancelEditBtn.addEventListener('click', () => {
  exitEditMode();
  hideAlert();
});

clearBtn.addEventListener('click', () => {
  clearForm();
  exitEditMode();
  hideAlert();
});

historySearch.addEventListener('input', () => {
  if (historySearch.value.trim() !== '') {
    showFullList = false;
  }
  renderHistory();
});

toggleListBtn.addEventListener('click', () => {
  showFullList = !showFullList;
  if (showFullList) {
    historySearch.value = '';
  }
  renderHistory();
});

exportCsvBtn.addEventListener('click', exportHistoryCsv);
exportJsonBtn.addEventListener('click', exportHistoryJson);
importJsonBtn.addEventListener('click', () => importJsonInput.click());
importJsonInput.addEventListener('change', importHistoryJson);

clearHistoryBtn.addEventListener('click', () => {
  historyItems = [];
  editingItemId = null;
  saveBtn.textContent = 'Guardar no histórico';
  cancelEditBtn.style.display = 'none';
  persistHistory();
  renderHistory();
  updateItemSuggestions();
  showAlert('Histórico limpo.', 'warning');
});

historyTableBody.addEventListener('click', (event) => {
  const editBtn = event.target.closest('button[data-edit-id]');
  if (editBtn) {
    startEditHistoryItem(Number(editBtn.dataset.editId));
    return;
  }
  const deleteBtn = event.target.closest('button[data-delete-id]');
  if (deleteBtn) {
    deleteHistoryItem(Number(deleteBtn.dataset.deleteId));
  }
});

// =========================================================
// Inicialização ao abrir a página
// =========================================================
renderHistory();
updateItemSuggestions();
