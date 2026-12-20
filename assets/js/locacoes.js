'use strict';

/* =========================================================
   Campos de valor: total do periodo <-> diaria
   O que for digitado por ultimo e mantido; o outro e calculado.
   ========================================================= */

function ligarCamposValor(form, obterDias) {
    const campoTotal = form.querySelector('[name=valorTotal]');
    const campoDiaria = form.querySelector('[name=valorDiaria]');
    let ultimo = 'total';

    function preencherDiaria() {
        const dias = obterDias();
        const total = parseFloat(campoTotal.value);
        campoDiaria.value = dias > 0 && !isNaN(total) ? arred(total / dias).toFixed(2) : '';
    }

    function preencherTotal() {
        const dias = obterDias();
        const diaria = parseFloat(campoDiaria.value);
        campoTotal.value = dias > 0 && !isNaN(diaria) ? arred(diaria * dias).toFixed(2) : '';
    }

    campoTotal.addEventListener('input', () => { ultimo = 'total'; preencherDiaria(); });
    campoDiaria.addEventListener('input', () => { ultimo = 'diaria'; preencherTotal(); });

    return {
        recalcular() { if (ultimo === 'diaria') preencherTotal(); else preencherDiaria(); },
        ler() {
            const total = arred(campoTotal.value);
            const dias = obterDias();
            return {
                valor: total,
                valorDiario: ultimo === 'diaria' ? arred(campoDiaria.value) : (dias > 0 ? arred(total / dias) : total),
                tipoPreco: ultimo
            };
        }
    };
}

function htmlCamposValor() {
    return `
        <div class="form-grid">
            <div class="field">
                <label>Valor do período (R$) *</label>
                <input type="number" name="valorTotal" step="0.01" min="0" inputmode="decimal" placeholder="0,00">
            </div>
            <div class="field">
                <label>ou valor por dia (R$)</label>
                <input type="number" name="valorDiaria" step="0.01" min="0" inputmode="decimal" placeholder="0,00">
            </div>
        </div>`;
}

function htmlAtalhosPrazo() {
    return `
        <div class="atalhos" data-atalhos>
            <button type="button" class="chip" data-dias="7">7 dias</button>
            <button type="button" class="chip" data-dias="15">15 dias</button>
            <button type="button" class="chip" data-meses="1">1 mês</button>
            <button type="button" class="chip" data-meses="2">2 meses</button>
            <button type="button" class="chip" data-meses="3">3 meses</button>
        </div>`;
}

function ligarAtalhosPrazo(form, obterInicio, campoFim, aoMudar) {
    form.querySelector('[data-atalhos]').addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        const inicio = obterInicio();
        campoFim.value = b.dataset.dias ? somarDias(inicio, Number(b.dataset.dias)) : somarMeses(inicio, Number(b.dataset.meses));
        aoMudar();
    });
}

/* =========================================================
   Nova locacao
   ========================================================= */

function novaLocacao(pre) {
    pre = pre || {};
    if (!dadosProntos()) { toast('Aguarde, carregando dados...'); return; }
    if (!dados.clientes.length) {
        toast('Cadastre um cliente primeiro.', 'alerta');
        abrirFormCliente();
        return;
    }

    const clientesOrdenados = [...dados.clientes].sort((a, b) => normalizar(a.nome).localeCompare(normalizar(b.nome)));
    const hoje = hojeISO();

    const modal = abrirModal({
        titulo: 'Nova locação',
        tamanho: 'lg',
        corpo: `
            <form class="form" novalidate>
                <div class="field">
                    <label>Cliente *</label>
                    <select name="clienteId" required>
                        <option value="">Selecione o cliente...</option>
                        ${clientesOrdenados.map(c => `<option value="${esc(c.id)}"${c.id === pre.clienteId ? ' selected' : ''}>${esc(c.nome)}${c.telefone ? ' — ' + esc(c.telefone) : ''}</option>`).join('')}
                    </select>
                </div>

                <div class="field">
                    <label>Equipamento *</label>
                    <div class="seletor-equip">
                        <div class="seletor-filtros">
                            <select name="filtroCategoria">
                                <option value="">Todas as categorias</option>
                                ${opcoesSelect(Object.keys(CATEGORIAS))}
                            </select>
                            <input type="search" name="filtroBusca" placeholder="Buscar equipamento disponível..." autocomplete="off">
                        </div>
                        <div class="seletor-lista" data-lista-equip></div>
                    </div>
                    <input type="hidden" name="produtoId" value="${esc(pre.produtoId || '')}">
                </div>

                <div class="form-grid">
                    <div class="field">
                        <label>Início *</label>
                        <input type="date" name="inicio" value="${hoje}" required>
                    </div>
                    <div class="field">
                        <label>Devolução prevista *</label>
                        <input type="date" name="fim" value="${somarDias(hoje, 7)}" required>
                    </div>
                </div>
                ${htmlAtalhosPrazo()}

                ${htmlCamposValor()}

                <label class="check check-linha"><input type="checkbox" name="comEntrega"> Com entrega (cobrar taxa de entrega)</label>
                <div class="entrega-box" data-entrega hidden>
                    <div class="form-grid">
                        <div class="field">
                            <label>Taxa de entrega (R$) *</label>
                            <input type="number" name="taxaEntrega" step="0.01" min="0" inputmode="decimal" placeholder="0,00">
                        </div>
                        <div class="field">
                            <label>Observação da entrega</label>
                            <input type="text" name="obsEntrega" placeholder="Horário, contato no local...">
                        </div>
                    </div>
                    <div class="field">
                        <label>Endereço de entrega</label>
                        <input type="text" name="enderecoEntrega" placeholder="Endereço onde o equipamento será entregue">
                    </div>
                </div>
                <p class="hint" data-resumo-valor></p>

                <div data-pagamento-inicial></div>

                <div class="field">
                    <label>Contrato (opcional)</label>
                    <input type="file" name="contrato" accept=".pdf,.doc,.docx,.txt,.jpg,.jpeg,.png">
                </div>

                <div class="field">
                    <label>Observações</label>
                    <textarea name="observacoes" rows="2" placeholder="Acessórios entregues, combinados..."></textarea>
                </div>

                <div class="form-actions">
                    <button type="button" class="btn btn-ghost" data-fechar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">Confirmar locação</button>
                </div>
            </form>`
    });

    const form = modal.corpo.querySelector('form');
    const campoInicio = form.inicio;
    const campoFim = form.fim;
    const listaEl = form.querySelector('[data-lista-equip]');
    const resumoEl = form.querySelector('[data-resumo-valor]');

    const preProduto = pre.produtoId ? produtoPorId(pre.produtoId) : null;
    if (preProduto) form.filtroCategoria.value = preProduto.categoria || '';

    const obterDias = () => diasEntre(campoInicio.value, campoFim.value);
    const valores = ligarCamposValor(form, obterDias);

    function atualizarResumo() {
        const dias = obterDias();
        const v = valores.ler();
        if (dias <= 0) {
            resumoEl.innerHTML = '<span class="texto-perigo">A devolução precisa ser depois do início.</span>';
        } else {
            const taxa = form.comEntrega.checked ? arred(form.taxaEntrega.value) : 0;
            const total = arred(v.valor + taxa);
            resumoEl.innerHTML = `${dias} ${plural(dias, 'dia')}` +
                (v.valor > 0 ? ` · Período ${dinheiro(v.valor)}` : '') +
                (taxa > 0 ? ` + entrega ${dinheiro(taxa)}` : '') +
                (total > 0 ? ` · Total <strong>${dinheiro(total)}</strong>` : '');
        }
    }

    function renderListaEquip() {
        const cat = form.filtroCategoria.value;
        const termo = normalizar(form.filtroBusca.value);
        const selecionado = form.produtoId.value;
        let lista = dados.produtos.filter(p => p.disponivel || p.id === selecionado);
        if (cat) lista = lista.filter(p => p.categoria === cat);
        if (termo) lista = lista.filter(p => normalizar(p.nome + ' ' + p.serie + ' ' + labelCategoria(p)).includes(termo));
        lista.sort((a, b) => normalizar(a.nome).localeCompare(normalizar(b.nome)));

        if (!lista.length) {
            listaEl.innerHTML = '<p class="muted pad">Nenhum equipamento disponível com esse filtro.</p>';
            return;
        }
        listaEl.innerHTML = lista.map(p => `
            <button type="button" class="item-escolha${p.id === selecionado ? ' selecionado' : ''}" data-id="${esc(p.id)}">
                <span class="item-titulo">${esc(p.nome)}</span>
                <span class="item-sub">${esc(labelCategoria(p))} · Série ${esc(p.serie)}${p.categoria === 'Notebooks' && p.temPlacaVideo ? ' · GPU' : ''}</span>
            </button>`).join('');
    }

    listaEl.addEventListener('click', e => {
        const b = e.target.closest('.item-escolha');
        if (!b) return;
        form.produtoId.value = b.dataset.id;
        listaEl.querySelectorAll('.item-escolha').forEach(x => x.classList.toggle('selecionado', x === b));
    });
    form.filtroCategoria.addEventListener('change', renderListaEquip);
    form.filtroBusca.addEventListener('input', renderListaEquip);

    const aoMudarDatas = () => { valores.recalcular(); atualizarResumo(); };
    campoInicio.addEventListener('change', aoMudarDatas);
    campoFim.addEventListener('change', aoMudarDatas);
    form.valorTotal.addEventListener('input', atualizarResumo);
    form.taxaEntrega.addEventListener('input', atualizarResumo);
    form.comEntrega.addEventListener('change', () => {
        form.querySelector('[data-entrega]').hidden = !form.comEntrega.checked;
        if (form.comEntrega.checked) {
            const cli = clientePorId(form.clienteId.value);
            if (!form.enderecoEntrega.value && cli && cli.endereco) form.enderecoEntrega.value = cli.endereco;
            form.taxaEntrega.focus();
        }
        atualizarResumo();
    });
    form.clienteId.addEventListener('change', () => {
        const cli = clientePorId(form.clienteId.value);
        if (form.comEntrega.checked && cli && cli.endereco) form.enderecoEntrega.value = cli.endereco;
    });
    form.valorDiaria.addEventListener('input', atualizarResumo);
    ligarAtalhosPrazo(form, () => campoInicio.value, campoFim, aoMudarDatas);

    if (typeof montarPagamentoInicial === 'function') montarPagamentoInicial(form.querySelector('[data-pagamento-inicial]'));

    renderListaEquip();
    atualizarResumo();

    form.addEventListener('submit', async e => {
        e.preventDefault();
        const clienteId = form.clienteId.value;
        const produtoId = form.produtoId.value;
        const produto = produtoPorId(produtoId);
        const cliente = clientePorId(clienteId);
        const dias = obterDias();
        const v = valores.ler();

        if (!cliente) return toast('Selecione o cliente.', 'erro');
        if (!produto) return toast('Selecione o equipamento.', 'erro');
        if (!produto.disponivel || dados.locacoes.some(l => l.ativo && l.produtoId === produtoId)) {
            return toast('Este equipamento já está locado.', 'erro');
        }
        if (dias <= 0) return toast('A data de devolução precisa ser depois do início.', 'erro');
        if (!(v.valor > 0)) return toast('Informe o valor do período.', 'erro');
        const taxa = form.comEntrega.checked ? arred(form.taxaEntrega.value) : 0;
        if (form.comEntrega.checked && !(taxa > 0)) return toast('Informe o valor da taxa de entrega.', 'erro');

        const arquivo = form.contrato.files[0];
        if (arquivo && arquivo.size > TAMANHO_MAX_CONTRATO) return toast('Contrato muito grande (máximo 5 MB).', 'erro');

        const id = novoId();
        const periodo = {
            inicio: campoInicio.value,
            fim: campoFim.value,
            valor: v.valor,
            valorDiario: v.valorDiario,
            tipoPreco: v.tipoPreco,
            criadoEm: Date.now()
        };
        const locacao = {
            id,
            produtoId,
            clienteId,
            produtoNome: produto.nome,
            produtoSerie: produto.serie || '',
            clienteNome: cliente.nome,
            ativo: true,
            criadoEm: Date.now(),
            observacoes: form.observacoes.value.trim(),
            temContrato: false,
            dataDevolucaoReal: null,
            ...camposResumo([periodo])
        };
        if (taxa > 0) {
            locacao.taxaEntrega = {
                valor: taxa,
                endereco: form.enderecoEntrega.value.trim(),
                observacao: form.obsEntrega.value.trim()
            };
        }

        if (typeof lerPagamentoInicial === 'function') {
            const pag = lerPagamentoInicial(form);
            if (pag === false) return;
            if (pag) locacao.pagamentos = { [pag.id]: pag };
        }

        const atualizacoes = {
            ['locacoes/' + id]: locacao,
            ['produtos/' + produtoId + '/disponivel']: false,
            ['produtos/' + produtoId + '/locacaoId']: id
        };
        adicionarEvento(atualizacoes, 'locacao', locacao, {
            data: periodo.inicio,
            valor: arred(periodo.valor + taxa),
            detalhe: `Preço 1: ${fmtData(periodo.inicio)} → ${fmtData(periodo.fim)} (${dinheiro(periodo.valor)})` +
                (taxa > 0 ? ` · entrega ${dinheiro(taxa)}${locacao.taxaEntrega.endereco ? ' em ' + locacao.taxaEntrega.endereco : ''}` : '')
        });
        toArray(locacao.pagamentos).forEach(pag => {
            adicionarEvento(atualizacoes, 'pagamento', locacao, {
                data: pag.data, valor: pag.valor, forma: pag.forma,
                recebidoPor: pag.recebidoPor, pagamentoId: pag.id, detalhe: pag.observacao
            });
        });

        const ok = await salvarComBotao(form.querySelector('[type=submit]'), () => gravar(atualizacoes), 'Locação criada!');
        if (!ok) return;
        modal.fechar();
        if (arquivo) salvarContrato(id, arquivo);
    });
}

/* =========================================================
   Detalhes da locacao
   ========================================================= */

function htmlPeriodos(loc) {
    const periodos = periodosDe(loc);
    const ajuste = ajusteDe(loc);
    let html = '<div class="periodos">';
    periodos.forEach((p, i) => {
        const dias = diasEntre(p.inicio, p.fim);
        html += `
            <div class="periodo">
                <span class="periodo-num">Preço ${i + 1}</span>
                <span class="periodo-datas">${fmtData(p.inicio)} → ${fmtData(p.fim)} <small class="muted">(${dias} ${plural(dias, 'dia')}${p.valorDiario ? ' · ' + dinheiro(p.valorDiario) + '/dia' : ''})</small></span>
                <strong class="periodo-valor">${dinheiro(p.valor)}</strong>
            </div>`;
    });
    if (taxaEntregaDe(loc) > 0) {
        html += `
            <div class="periodo">
                <span class="periodo-num">Entrega</span>
                <span class="periodo-datas">${esc((loc.taxaEntrega && loc.taxaEntrega.endereco) || 'Taxa de entrega')}</span>
                <strong class="periodo-valor">${dinheiro(taxaEntregaDe(loc))}</strong>
            </div>`;
    }
    if (taxaRetiradaDe(loc) > 0) {
        html += `
            <div class="periodo">
                <span class="periodo-num">Retirada</span>
                <span class="periodo-datas">${esc((loc.taxaRetirada && loc.taxaRetirada.endereco) || 'Taxa de retirada')}</span>
                <strong class="periodo-valor">${dinheiro(taxaRetiradaDe(loc))}</strong>
            </div>`;
    }
    if (ajuste !== 0) {
        html += `
            <div class="periodo periodo-ajuste">
                <span class="periodo-num">${ajuste < 0 ? 'Desconto' : 'Acréscimo'}</span>
                <span class="periodo-datas">${esc(loc.ajusteMotivo || (loc.periodos ? 'Ajuste na devolução' : 'Multa por atraso'))}</span>
                <strong class="periodo-valor">${ajuste < 0 ? '− ' : '+ '}${dinheiro(Math.abs(ajuste))}</strong>
            </div>`;
    }
    html += `
            <div class="periodo periodo-total">
                <span class="periodo-num">Total</span>
                <span></span>
                <strong class="periodo-valor">${dinheiro(totalDevido(loc))}</strong>
            </div>
        </div>`;
    return html;
}

function htmlResumoFinanceiro(loc) {
    const saldo = saldoDe(loc);
    return `
        <div class="resumo-fin">
            <div><span>Total</span><strong>${dinheiro(totalDevido(loc))}</strong></div>
            <div><span>Pago</span><strong class="texto-ok">${dinheiro(totalPago(loc))}</strong></div>
            <div><span>${saldo < 0 ? 'Crédito' : 'A receber'}</span><strong class="${saldo > 0 ? 'texto-perigo' : ''}">${dinheiro(Math.abs(saldo))}</strong></div>
        </div>`;
}

function abrirDetalhesLocacao(locacaoId) {
    abrirModal({
        titulo: 'Locação',
        tamanho: 'lg',
        atualizar(modal) {
            const loc = locacaoPorId(locacaoId);
            if (!loc) {
                modal.corpo.innerHTML = vazio('Locação não encontrada.');
                return;
            }
            const produto = produtoPorId(loc.produtoId);
            const cliente = clientePorId(loc.clienteId);
            const sit = situacaoDe(loc);
            const pag = statusPagamento(loc);
            modal.definirTitulo(nomeProdutoDe(loc));

            modal.corpo.innerHTML = `
                <div class="det-topo">
                    <div>
                        <div class="det-cliente">${esc(nomeClienteDe(loc))}</div>
                        <div class="muted">${cliente && cliente.telefone ? esc(cliente.telefone) : ''}${produto ? ' · ' + esc(labelCategoria(produto)) + ' · Série ' + esc(produto.serie) : ''}</div>
                    </div>
                    <div class="det-badges">${badge(sit.texto, sit.classe)} ${badge(pag.texto, pag.classe)}</div>
                </div>

                <h3 class="secao-titulo">Períodos e valores</h3>
                ${htmlPeriodos(loc)}

                <h3 class="secao-titulo">Financeiro</h3>
                ${htmlResumoFinanceiro(loc)}
                <div data-extra-pagamentos></div>

                ${!loc.ativo ? `
                    <h3 class="secao-titulo">Devolução</h3>
                    <div class="info-grid">
                        ${linhaInfo('Devolvido em', fmtData(loc.dataDevolucaoReal))}
                        ${linhaInfo('Condição', esc(loc.condicao || '—'))}
                        ${linhaInfo('Recebido por', esc(loc.devolucaoRecebidaPor || '—'))}
                    </div>` : ''}

                ${loc.observacoes || loc.observacaoDevolucao ? `
                    <h3 class="secao-titulo">Observações</h3>
                    ${loc.observacoes ? `<p class="obs">${esc(loc.observacoes)}</p>` : ''}
                    ${loc.observacaoDevolucao ? `<p class="obs"><strong>Na devolução:</strong> ${esc(loc.observacaoDevolucao)}</p>` : ''}` : ''}

                <h3 class="secao-titulo">Entrega</h3>
                <div class="linha-acoes">
                    ${taxaEntregaDe(loc) > 0
                        ? `<span>${dinheiro(taxaEntregaDe(loc))}${loc.taxaEntrega.endereco ? ' · ' + esc(loc.taxaEntrega.endereco) : ''}${loc.taxaEntrega.observacao ? ' <small class="muted">· ' + esc(loc.taxaEntrega.observacao) + '</small>' : ''}</span>
                           <button class="btn btn-ghost btn-sm" onclick="abrirTaxaEntrega('${esc(loc.id)}')">Alterar</button>`
                        : `<span class="muted">Sem entrega.</span>
                           <button class="btn btn-sm" onclick="abrirTaxaEntrega('${esc(loc.id)}')">Adicionar taxa de entrega</button>`}
                </div>

                <h3 class="secao-titulo">Contrato</h3>
                <div class="linha-acoes">
                    ${loc.temContrato
                        ? `<button class="btn btn-sm" onclick="baixarContrato('${esc(loc.id)}')">Baixar contrato</button>
                           <button class="btn btn-ghost btn-sm" onclick="abrirAnexarContrato('${esc(loc.id)}')">Substituir</button>`
                        : `<span class="muted">Nenhum contrato anexado.</span>
                           <button class="btn btn-sm" onclick="abrirAnexarContrato('${esc(loc.id)}')">Anexar contrato</button>`}
                </div>

                <div class="form-actions" data-acoes-locacao>
                    ${acoesLocacaoHtml(loc)}
                </div>`;

            const extra = modal.corpo.querySelector('[data-extra-pagamentos]');
            if (typeof renderPagamentosNaLocacao === 'function') renderPagamentosNaLocacao(extra, loc);
        }
    });
}

/* Botoes de acao de uma locacao (usado no detalhe). */
function acoesLocacaoHtml(loc) {
    const id = esc(loc.id);
    let html = '';
    if (loc.ativo) {
        if (typeof abrirRenovacao === 'function') html += `<button class="btn" onclick="abrirRenovacao('${id}')">Renovar</button>`;
        if (typeof abrirPagamento === 'function') html += `<button class="btn" onclick="abrirPagamento('${id}')">Registrar pagamento</button>`;
        html += `<button class="btn btn-primary" onclick="abrirDevolucao('${id}')">Devolver</button>`;
        if (typeof removerUltimoPeriodo === 'function' && periodosDe(loc).length > 1) {
            html = `<button class="btn btn-danger-ghost" onclick="removerUltimoPeriodo('${id}')">Remover último período</button>` + html;
        }
    } else {
        if (typeof abrirPagamento === 'function' && saldoDe(loc) > 0) html += `<button class="btn" onclick="abrirPagamento('${id}')">Registrar pagamento</button>`;
        if (typeof reabrirLocacao === 'function') html += `<button class="btn btn-ghost" onclick="reabrirLocacao('${id}')">Desfazer devolução</button>`;
    }
    return html;
}

/* =========================================================
   Devolucao
   ========================================================= */

function abrirDevolucao(locacaoId) {
    const loc = locacaoPorId(locacaoId);
    if (!loc || !loc.ativo) return toast('Locação não está ativa.', 'erro');

    const modal = abrirModal({
        titulo: 'Devolver equipamento',
        corpo: `
            <form class="form" novalidate>
                <div class="det-topo">
                    <div>
                        <div class="det-cliente">${esc(nomeProdutoDe(loc))}</div>
                        <div class="muted">${esc(nomeClienteDe(loc))} · previsto para ${fmtData(fimAtual(loc))}</div>
                    </div>
                </div>
                <div class="form-grid">
                    <div class="field">
                        <label>Data da devolução *</label>
                        <input type="date" name="data" value="${hojeISO()}" required>
                    </div>
                    <div class="field">
                        <label>Condição do equipamento *</label>
                        <select name="condicao" required>
                            ${opcoesSelect(CONDICOES, 'Perfeito')}
                        </select>
                    </div>
                </div>
                <div class="field">
                    <label>Recebido por *</label>
                    <input type="text" name="recebidoPor" value="${esc(operadorAtual())}" placeholder="Quem recebeu o equipamento">
                </div>
                <p class="hint" data-aviso-prazo></p>
                <label class="check check-linha"><input type="checkbox" name="comRetirada"> Com retirada (fomos buscar, cobrar taxa de retirada)</label>
                <div class="entrega-box" data-retirada hidden>
                    <div class="form-grid">
                        <div class="field">
                            <label>Taxa de retirada (R$) *</label>
                            <input type="number" name="taxaRetirada" step="0.01" min="0" inputmode="decimal" placeholder="0,00">
                        </div>
                        <div class="field">
                            <label>Endereço da retirada</label>
                            <input type="text" name="enderecoRetirada" value="${esc((loc.taxaEntrega && loc.taxaEntrega.endereco) || (clientePorId(loc.clienteId) || {}).endereco || '')}">
                        </div>
                    </div>
                </div>
                <div data-ajuste></div>
                <div class="field">
                    <label>Observação</label>
                    <textarea name="observacao" rows="2" placeholder="Opcional"></textarea>
                </div>
                <div data-resumo-devolucao></div>
                <div class="form-actions">
                    <button type="button" class="btn btn-ghost" data-fechar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">Confirmar devolução</button>
                </div>
            </form>`
    });

    const form = modal.corpo.querySelector('form');
    const avisoEl = form.querySelector('[data-aviso-prazo]');
    const resumoEl = form.querySelector('[data-resumo-devolucao]');
    const ajusteCtl = typeof montarAjusteDevolucao === 'function'
        ? montarAjusteDevolucao(form.querySelector('[data-ajuste]'), loc, () => form.data.value, atualizar)
        : null;

    function atualizar() {
        const diff = diasEntre(fimAtual(loc), form.data.value);
        if (diff < 0) avisoEl.innerHTML = `Devolução <strong>${-diff} ${plural(-diff, 'dia')} antes</strong> do previsto.`;
        else if (diff > 0) avisoEl.innerHTML = `<span class="texto-perigo">Devolução <strong>${diff} ${plural(diff, 'dia')} depois</strong> do previsto.</span>`;
        else avisoEl.textContent = 'Devolução na data prevista.';

        const ajuste = ajusteCtl ? ajusteCtl.valor() : 0;
        const total = arred(totalSemAjuste(loc) + taxaDaRetirada() + ajuste);
        const saldo = arred(total - totalPago(loc));
        resumoEl.innerHTML = `
            <div class="resumo-fin">
                <div><span>Total final</span><strong>${dinheiro(total)}</strong></div>
                <div><span>Pago</span><strong class="texto-ok">${dinheiro(totalPago(loc))}</strong></div>
                <div><span>${saldo < 0 ? 'Crédito' : 'A receber'}</span><strong class="${saldo > 0 ? 'texto-perigo' : ''}">${dinheiro(Math.abs(saldo))}</strong></div>
            </div>`;
    }

    function taxaDaRetirada() {
        return form.comRetirada.checked ? arred(form.taxaRetirada.value) : 0;
    }
    form.comRetirada.addEventListener('change', () => {
        form.querySelector('[data-retirada]').hidden = !form.comRetirada.checked;
        if (form.comRetirada.checked) form.taxaRetirada.focus();
        atualizar();
    });
    form.taxaRetirada.addEventListener('input', atualizar);
    form.data.addEventListener('change', () => { if (ajusteCtl) ajusteCtl.atualizarSugestoes(); atualizar(); });
    atualizar();

    form.addEventListener('submit', async e => {
        e.preventDefault();
        const atual = locacaoPorId(locacaoId);
        if (!atual || !atual.ativo) return toast('Esta locação já foi devolvida.', 'erro');
        if (!form.data.value) return toast('Informe a data da devolução.', 'erro');
        if (diasEntre(inicioDe(atual), form.data.value) < 0) return toast('A devolução não pode ser antes do início da locação.', 'erro');

        const ajuste = ajusteCtl ? ajusteCtl.valor() : 0;
        const motivo = ajusteCtl ? ajusteCtl.motivo() : '';
        const taxaRet = taxaDaRetirada();
        if (form.comRetirada.checked && !(taxaRet > 0)) return toast('Informe o valor da taxa de retirada.', 'erro');
        if (totalSemAjuste(atual) + taxaRet + ajuste < 0) return toast('O desconto não pode ser maior que o valor contratado.', 'erro');
        const recebidoPor = form.recebidoPor.value.trim();
        if (!recebidoPor) return toast('Informe quem recebeu o equipamento.', 'erro');
        const base = 'locacoes/' + locacaoId + '/';
        const atualizacoes = {
            [base + 'ativo']: false,
            [base + 'dataDevolucaoReal']: form.data.value,
            [base + 'condicao']: form.condicao.value,
            [base + 'observacaoDevolucao']: form.observacao.value.trim(),
            [base + 'ajuste']: ajuste,
            [base + 'ajusteMotivo']: motivo,
            [base + 'taxaRetirada']: taxaRet > 0 ? { valor: taxaRet, endereco: form.enderecoRetirada.value.trim() } : null,
            [base + 'valorFinal']: arred(totalSemAjuste(atual) + taxaRet + ajuste),
            [base + 'devolvidoEm']: Date.now(),
            [base + 'devolucaoRecebidaPor']: recebidoPor
        };
        if (!atual.periodos) Object.assign(atualizacoes, prefixar(base, camposResumo(periodosParaGravar(atual))));

        const produto = produtoPorId(atual.produtoId);
        if (produto && produto.locacaoId === locacaoId) {
            atualizacoes['produtos/' + produto.id + '/disponivel'] = true;
            atualizacoes['produtos/' + produto.id + '/locacaoId'] = null;
        }

        const partesDetalhe = ['Condição: ' + form.condicao.value];
        if (taxaRet > 0) partesDetalhe.push('retirada ' + dinheiro(taxaRet) + (form.enderecoRetirada.value.trim() ? ' em ' + form.enderecoRetirada.value.trim() : ''));
        if (ajuste) partesDetalhe.push((ajuste < 0 ? 'desconto ' : 'acréscimo ') + dinheiro(Math.abs(ajuste)) + (motivo ? ' (' + motivo + ')' : ''));
        if (form.observacao.value.trim()) partesDetalhe.push(form.observacao.value.trim());
        adicionarEvento(atualizacoes, 'devolucao', atual, {
            data: form.data.value,
            valor: arred(totalSemAjuste(atual) + taxaRet + ajuste),
            recebidoPor,
            detalhe: partesDetalhe.join(' · ')
        });

        const ok = await salvarComBotao(form.querySelector('[type=submit]'), () => gravar(atualizacoes), 'Devolução registrada!');
        if (ok) modal.fechar();
    });
}

/* Transforma { a: 1 } em { 'prefixo/a': 1 } para gravacao multi-caminho. */
function prefixar(prefixo, objeto) {
    const saida = {};
    Object.keys(objeto).forEach(k => { saida[prefixo + k] = objeto[k]; });
    return saida;
}

/* =========================================================
   Contratos
   ========================================================= */

function salvarContrato(locacaoId, arquivo) {
    if (arquivo.size > TAMANHO_MAX_CONTRATO) {
        toast('Contrato muito grande (máximo 5 MB).', 'erro');
        return Promise.resolve(false);
    }
    toast('Enviando contrato...');
    return new Promise(resolve => {
        const leitor = new FileReader();
        leitor.onload = () => {
            gravar({
                ['contratos/' + locacaoId]: {
                    nome: arquivo.name,
                    tamanho: arquivo.size,
                    tipo: arquivo.type,
                    data: leitor.result,
                    enviadoEm: Date.now()
                },
                ['locacoes/' + locacaoId + '/temContrato']: true
            }).then(r => {
                toast(r.pendente ? 'Contrato será enviado quando a conexão voltar.' : 'Contrato anexado!', r.pendente ? 'alerta' : 'ok');
                resolve(true);
            }).catch(err => {
                toast('Erro ao salvar contrato: ' + err.message, 'erro');
                resolve(false);
            });
        };
        leitor.onerror = () => {
            toast('Não foi possível ler o arquivo.', 'erro');
            resolve(false);
        };
        leitor.readAsDataURL(arquivo);
    });
}

function baixarContrato(locacaoId) {
    toast('Baixando contrato...');
    db.ref('contratos/' + locacaoId).once('value').then(snap => {
        const contrato = snap.val();
        if (!contrato || !contrato.data) return toast('Contrato não encontrado.', 'erro');
        const link = document.createElement('a');
        link.href = contrato.data;
        link.download = contrato.nome || 'contrato';
        document.body.appendChild(link);
        link.click();
        link.remove();
    }).catch(err => toast('Erro ao baixar contrato: ' + err.message, 'erro'));
}

function abrirAnexarContrato(locacaoId) {
    const loc = locacaoPorId(locacaoId);
    if (!loc) return;
    const modal = abrirModal({
        titulo: 'Anexar contrato',
        tamanho: 'sm',
        corpo: `
            <form class="form">
                <p class="muted">${esc(nomeProdutoDe(loc))} · ${esc(nomeClienteDe(loc))}</p>
                ${loc.temContrato ? '<p class="hint texto-alerta">O contrato atual será substituído.</p>' : ''}
                <div class="field">
                    <label>Arquivo (PDF, DOC, imagem — até 5 MB) *</label>
                    <input type="file" name="arquivo" accept=".pdf,.doc,.docx,.txt,.jpg,.jpeg,.png" required>
                </div>
                <div class="form-actions">
                    <button type="button" class="btn btn-ghost" data-fechar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">Anexar</button>
                </div>
            </form>`
    });
    const form = modal.corpo.querySelector('form');
    form.addEventListener('submit', async e => {
        e.preventDefault();
        const arquivo = form.arquivo.files[0];
        if (!arquivo) return toast('Selecione um arquivo.', 'erro');
        const botao = form.querySelector('[type=submit]');
        botao.disabled = true;
        const ok = await salvarContrato(locacaoId, arquivo);
        if (ok) modal.fechar();
        else botao.disabled = false;
    });
}

/* =========================================================
   Taxa de entrega (adicionar ou alterar depois)
   ========================================================= */

function abrirTaxaEntrega(locacaoId) {
    const loc = locacaoPorId(locacaoId);
    if (!loc) return;
    const atual = loc.taxaEntrega || {};
    const cliente = clientePorId(loc.clienteId);
    const modal = abrirModal({
        titulo: 'Taxa de entrega',
        tamanho: 'sm',
        corpo: `
            <form class="form" novalidate>
                <p class="muted">${esc(nomeProdutoDe(loc))} · ${esc(nomeClienteDe(loc))}</p>
                <div class="field">
                    <label>Valor da taxa (R$) *</label>
                    <input type="number" name="valor" step="0.01" min="0" inputmode="decimal" value="${atual.valor ? arred(atual.valor).toFixed(2) : ''}" placeholder="0,00" autofocus>
                </div>
                <div class="field">
                    <label>Endereço de entrega</label>
                    <input type="text" name="endereco" value="${esc(atual.endereco || (cliente && cliente.endereco) || '')}">
                </div>
                <div class="field">
                    <label>Observação</label>
                    <input type="text" name="observacao" value="${esc(atual.observacao || '')}">
                </div>
                ${atual.valor ? '<p class="hint">Para remover a taxa, deixe o valor em branco ou zero.</p>' : ''}
                <div class="form-actions">
                    <button type="button" class="btn btn-ghost" data-fechar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">Salvar</button>
                </div>
            </form>`
    });
    const form = modal.corpo.querySelector('form');
    form.addEventListener('submit', async e => {
        e.preventDefault();
        const valor = arred(form.valor.value);
        if (valor < 0) return toast('Valor inválido.', 'erro');
        const anterior = taxaEntregaDe(loc);
        if (!valor && !anterior) return toast('Informe o valor da taxa.', 'erro');
        const novo = valor > 0 ? { valor, endereco: form.endereco.value.trim(), observacao: form.observacao.value.trim() } : null;
        const atualizacoes = { ['locacoes/' + locacaoId + '/taxaEntrega']: novo };
        adicionarEvento(atualizacoes, 'taxa_entrega', loc, {
            valor,
            detalhe: !novo ? `Taxa de entrega removida (era ${dinheiro(anterior)})`
                : anterior ? `Taxa alterada de ${dinheiro(anterior)} para ${dinheiro(valor)}${novo.endereco ? ' · ' + novo.endereco : ''}`
                : `Taxa de entrega adicionada${novo.endereco ? ' · ' + novo.endereco : ''}`
        });
        const ok = await salvarComBotao(form.querySelector('[type=submit]'), () => gravar(atualizacoes),
            novo ? 'Taxa de entrega salva!' : 'Taxa de entrega removida.');
        if (ok) modal.fechar();
    });
}
