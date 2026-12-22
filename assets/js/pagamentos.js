'use strict';

const filtrosPag = { visao: 'aberto', mes: '' };

/* =========================================================
   Aba Pagamentos
   ========================================================= */

function renderPagamentos() {
    const statsEl = document.getElementById('pagamentosStats');
    const listaEl = document.getElementById('listaPagamentos');
    const chipsEl = document.getElementById('filtroPagamentos');
    const mesEl = document.getElementById('mesRecebimentos');
    if (!listaEl) return;

    if (!filtrosPag.mes) filtrosPag.mes = hojeISO().slice(0, 7);
    if (mesEl && mesEl.value !== filtrosPag.mes) mesEl.value = filtrosPag.mes;

    if (!dadosProntos()) {
        listaEl.innerHTML = skeletonLinhas(5);
        return;
    }

    const todas = dados.locacoes;
    const emAberto = todas.filter(l => saldoDe(l) > 0);
    const aReceber = arred(emAberto.reduce((s, l) => s + saldoDe(l), 0));
    const vencidoNaoPago = arred(emAberto.filter(l => !l.ativo || diasParaVencer(l) < 0).reduce((s, l) => s + saldoDe(l), 0));
    const recebimentosMes = listaRecebimentos(filtrosPag.mes);
    const recebidoMes = arred(recebimentosMes.reduce((s, r) => s + r.pag.valor, 0));

    statsEl.innerHTML =
        cartaoStat('A receber', dinheiro(aReceber), `${emAberto.length} ${plural(emAberto.length, 'locação', 'locações')} em aberto`, aReceber > 0 ? 'alerta' : '') +
        cartaoStat('Atrasado', dinheiro(vencidoNaoPago), 'vencidas ou já devolvidas', vencidoNaoPago > 0 ? 'perigo' : '') +
        cartaoStat('Recebido no mês', dinheiro(recebidoMes), textoQtdRecebimentos(recebimentosMes), 'ok');

    const quitada = l => saldoDe(l) <= 0 && !l.cancelada;
    const contar = { aberto: emAberto.length, quitadas: todas.filter(quitada).length, todas: todas.length };
    chipsEl.innerHTML = [['aberto', 'Em aberto'], ['quitadas', 'Quitadas'], ['todas', 'Todas'], ['recebimentos', 'Recebimentos']]
        .map(([v, t]) => `<button class="chip${filtrosPag.visao === v ? ' active' : ''}" onclick="definirVisaoPag('${v}')">${t}${contar[v] !== undefined ? ` <small>${contar[v]}</small>` : ''}</button>`).join('');

    if (mesEl) mesEl.hidden = filtrosPag.visao !== 'recebimentos';

    const termo = normalizar(document.getElementById('buscaPagamentos').value);
    const casa = l => !termo || normalizar(nomeClienteDe(l) + ' ' + textoItensDe(l)).includes(termo);

    if (filtrosPag.visao === 'recebimentos') {
        listaEl.innerHTML = tabelaRecebimentos(recebimentosMes.filter(r => casa(r.loc)));
        return;
    }

    let itens = todas.filter(casa);
    if (filtrosPag.visao === 'aberto') itens = itens.filter(l => saldoDe(l) > 0);
    if (filtrosPag.visao === 'quitadas') itens = itens.filter(quitada);

    /* Em aberto: atrasados primeiro. Demais: mais recentes primeiro. */
    itens.sort((a, b) => {
        if (filtrosPag.visao === 'aberto') {
            const pa = !a.ativo || diasParaVencer(a) < 0 ? 0 : 1;
            const pb = !b.ativo || diasParaVencer(b) < 0 ? 0 : 1;
            if (pa !== pb) return pa - pb;
            return String(fimAtual(a)).localeCompare(String(fimAtual(b)));
        }
        return String(inicioDe(b)).localeCompare(String(inicioDe(a)));
    });

    if (!itens.length) {
        listaEl.innerHTML = vazio(filtrosPag.visao === 'aberto' ? 'Nenhum valor em aberto. Tudo recebido!' : 'Nenhuma locação encontrada.');
        return;
    }

    let html = `
        <div class="tabela-wrap"><table class="tabela">
            <thead><tr>
                <th>Cliente</th>
                <th>Equipamento</th>
                <th>Locação</th>
                <th class="num">Total</th>
                <th class="num">Pago</th>
                <th class="num">Saldo</th>
                <th></th>
            </tr></thead><tbody>`;
    itens.forEach(l => {
        const saldo = saldoDe(l);
        const pag = statusPagamento(l);
        const sit = situacaoDe(l);
        const id = esc(l.id);
        html += `
            <tr class="clicavel" onclick="abrirDetalhesLocacao('${id}')">
                <td data-label="Cliente"><strong>${esc(nomeClienteDe(l))}</strong></td>
                <td data-label="Equipamento">${esc(nomeProdutoDe(l))}</td>
                <td data-label="Locação"><span>${fmtDataCurta(inicioDe(l))} → ${fmtDataCurta(fimExibido(l))} ${badge(sit.chave === 'emdia' ? 'Ativa' : sit.texto, sit.classe)}</span></td>
                <td data-label="Total" class="num">${dinheiro(totalDevido(l))}</td>
                <td data-label="Pago" class="num texto-ok">${dinheiro(totalPago(l))}</td>
                <td data-label="Saldo" class="num">${saldo > 0 ? `<strong class="texto-perigo">${dinheiro(saldo)}</strong>` : l.cancelada && !saldo ? '—' : badge(pag.texto, pag.classe)}</td>
                <td class="acoes-celula" onclick="event.stopPropagation()">
                    <button class="btn btn-sm${saldo > 0 ? ' btn-primary' : ''}" onclick="abrirPagamento('${id}')">${saldo > 0 ? 'Registrar pagamento' : 'Pagamentos'}</button>
                </td>
            </tr>`;
    });
    listaEl.innerHTML = html + '</tbody></table></div>';
}

function definirVisaoPag(visao) {
    filtrosPag.visao = visao;
    renderPagamentos();
}

function listaRecebimentos(mes) {
    const lista = todosRecebimentos().filter(r => !mes || String(r.pag.data).slice(0, 7) === mes);
    return lista.sort((a, b) => String(b.pag.data).localeCompare(String(a.pag.data)) || (b.pag.criadoEm || 0) - (a.pag.criadoEm || 0));
}

function textoQtdRecebimentos(lista) {
    const devolvidos = lista.filter(r => ehEstorno(r.pag)).length;
    const n = lista.length - devolvidos;
    return `${n} ${plural(n, 'pagamento')}` + (devolvidos ? ` − ${devolvidos} ${plural(devolvidos, 'devolvido')}` : '');
}

function tabelaRecebimentos(lista) {
    if (!lista.length) return vazio('Nenhum pagamento recebido neste mês.');
    const total = arred(lista.reduce((s, r) => s + r.pag.valor, 0));
    const porForma = {};
    lista.forEach(r => { porForma[r.pag.forma || 'Outro'] = arred((porForma[r.pag.forma || 'Outro'] || 0) + r.pag.valor); });

    let html = `
        <div class="card-header">
            <span class="muted">${Object.keys(porForma).map(f => `${esc(f)}: <strong>${dinheiro(porForma[f])}</strong>`).join(' · ')}</span>
            <strong>Total ${dinheiro(total)}</strong>
        </div>
        <div class="tabela-wrap"><table class="tabela">
            <thead><tr>
                <th>Data</th>
                <th>Cliente</th>
                <th>Equipamento</th>
                <th>Forma</th>
                <th class="num">Valor</th>
            </tr></thead><tbody>`;
    lista.forEach(({ loc, pag, reserva }) => {
        html += `
            <tr class="clicavel" onclick="${reserva ? 'abrirDetalhesReserva' : 'abrirDetalhesLocacao'}('${esc(loc.id)}')">
                <td data-label="Data">${fmtData(pag.data)}</td>
                <td data-label="Cliente"><strong>${esc(nomeClienteDe(loc))}</strong></td>
                <td data-label="Equipamento"><span>${esc(nomeProdutoDe(loc))}${reserva ? ' <small class="muted">· reserva</small>' : ''}</span></td>
                <td data-label="Forma"><span>${ehEstorno(pag) ? 'Devolvido ao cliente · ' : ''}${esc(pag.forma || '—')}${pag.observacao ? `<small class="muted bloco">${esc(pag.observacao)}</small>` : ''}</span></td>
                <td data-label="Valor" class="num ${ehEstorno(pag) ? 'texto-perigo' : 'texto-ok'}">${dinheiro(pag.valor)}</td>
            </tr>`;
    });
    return html + '</tbody></table></div>';
}

/* =========================================================
   Registrar pagamento
   ========================================================= */

function htmlListaPagamentos(loc, permitirExcluir) {
    const lista = pagamentosDe(loc);
    if (!lista.length) return '<p class="muted">Nenhum pagamento registrado.</p>';
    return '<div class="periodos lista-pag">' + lista.map(p => `
        <div class="pag-item">
            <span>${fmtData(p.data)}</span>
            <span class="pag-forma">${ehEstorno(p) ? 'Devolvido ao cliente · ' : ''}${esc(p.forma || '—')}${p.recebidoPor ? ` <small class="muted">· ${ehEstorno(p) ? 'devolvido' : 'recebido'} por ${esc(p.recebidoPor)}</small>` : ''}${p.observacao ? ` <small class="muted">· ${esc(p.observacao)}</small>` : ''}</span>
            <strong class="${ehEstorno(p) ? 'texto-perigo' : 'texto-ok'} periodo-valor">${dinheiro(p.valor)}</strong>
            ${permitirExcluir && ehAdmin() ? `<button type="button" class="icon-btn" title="Excluir pagamento" onclick="excluirPagamento('${esc(loc.id)}','${esc(p.id)}')">&times;</button>` : '<span></span>'}
        </div>`).join('') + '</div>';
}

function renderPagamentosNaLocacao(el, loc) {
    const lista = pagamentosDe(loc);
    el.innerHTML = lista.length
        ? `<h3 class="secao-titulo">Pagamentos recebidos</h3>${htmlListaPagamentos(loc, true)}`
        : '';
}

function abrirPagamento(locacaoId) {
    const loc = locacaoPorId(locacaoId);
    if (!loc) return;
    const saldoInicial = saldoDe(loc);

    const modal = abrirModal({
        titulo: 'Pagamento',
        corpo: `
            <div class="det-topo">
                <div>
                    <div class="det-cliente">${esc(nomeClienteDe(loc))}</div>
                    <div class="muted">${esc(nomeProdutoDe(loc))}</div>
                </div>
            </div>
            <div data-resumo></div>
            <h3 class="secao-titulo">Novo pagamento</h3>
            <form class="form" novalidate>
                <div class="form-grid">
                    <div class="field">
                        <label>Valor recebido (R$) *</label>
                        <input type="number" name="valor" step="0.01" min="0" inputmode="decimal" value="${saldoInicial > 0 ? saldoInicial.toFixed(2) : ''}" autofocus>
                    </div>
                    <div class="field">
                        <label>Data *</label>
                        <input type="date" name="data" value="${hojeISO()}" max="${hojeISO()}">
                    </div>
                </div>
                <div class="form-grid">
                    <div class="field">
                        <label>Forma de pagamento *</label>
                        <select name="forma">${opcoesSelect(FORMAS_PAGAMENTO, 'Pix')}</select>
                    </div>
                    <div class="field">
                        <label>Recebido por *</label>
                        <input type="text" name="recebidoPor" value="${esc(operadorAtual())}" placeholder="Quem recebeu o pagamento">
                    </div>
                </div>
                <div class="field">
                    <label>Observação</label>
                    <input type="text" name="observacao" placeholder="Opcional">
                </div>
                <div class="form-actions">
                    <button type="button" class="btn btn-ghost" data-fechar>Fechar</button>
                    <button type="submit" class="btn btn-primary">Registrar pagamento</button>
                </div>
            </form>`,
        atualizar(m) {
            const atual = locacaoPorId(locacaoId);
            const alvo = m.corpo.querySelector('[data-resumo]');
            if (!atual || !alvo) return;
            alvo.innerHTML = `
                ${htmlPeriodos(atual)}
                <div style="height:10px"></div>
                ${htmlResumoFinanceiro(atual)}
                ${pagamentosDe(atual).length ? `<h3 class="secao-titulo">Pagamentos recebidos</h3>${htmlListaPagamentos(atual, true)}` : ''}`;
        }
    });

    const form = modal.corpo.querySelector('form');
    form.addEventListener('submit', async e => {
        e.preventDefault();
        const atual = locacaoPorId(locacaoId);
        if (!atual) return;
        if (atual.cancelada) return toast('Esta locação foi cancelada. Não é possível registrar pagamento.', 'erro');
        const valor = arred(form.valor.value);
        if (!(valor > 0)) return toast('Informe o valor recebido.', 'erro');
        if (!form.data.value) return toast('Informe a data do pagamento.', 'erro');
        if (form.data.value > hojeISO()) return toast('A data do pagamento não pode ser no futuro.', 'erro');
        const recebidoPor = form.recebidoPor.value.trim();
        if (!recebidoPor) return toast('Informe quem recebeu o pagamento.', 'erro');
        const saldo = saldoDe(atual);
        if (valor > saldo && !confirm(saldo > 0
            ? `O valor (${dinheiro(valor)}) é maior que o saldo (${dinheiro(saldo)}). Registrar mesmo assim?`
            : `Esta locação já está quitada. Registrar ${dinheiro(valor)} mesmo assim?`)) return;

        const id = novoId();
        const pagamento = {
            id,
            valor,
            data: form.data.value,
            forma: form.forma.value,
            observacao: form.observacao.value.trim(),
            recebidoPor,
            criadoEm: Date.now()
        };
        const atualizacoes = { ['locacoes/' + locacaoId + '/pagamentos/' + id]: pagamento };
        adicionarEvento(atualizacoes, 'pagamento', atual, {
            data: pagamento.data, valor, forma: pagamento.forma,
            recebidoPor, pagamentoId: id, detalhe: pagamento.observacao
        });
        const ok = await salvarComBotao(form.querySelector('[type=submit]'),
            () => gravar(atualizacoes),
            `Pagamento de ${dinheiro(valor)} registrado!`);
        if (ok) modal.fechar();
    });
}

/* =========================================================
   Dinheiro devolvido ao cliente (estorno)
   Fica junto dos pagamentos, com valor negativo: os totais se corrigem sozinhos.
   area: 'locacoes' (credito) ou 'reservas' (sinal de reserva cancelada)
   ========================================================= */

function adicionarEstorno(atualizacoes, area, registro, dadosEstorno) {
    const id = novoId();
    const valor = arred(dadosEstorno.valor);
    atualizacoes[area + '/' + registro.id + '/pagamentos/' + id] = {
        id,
        valor: -valor,
        data: dadosEstorno.data,
        forma: dadosEstorno.forma,
        observacao: dadosEstorno.observacao || '',
        recebidoPor: operadorAtual(),
        criadoEm: Date.now()
    };
    adicionarEvento(atualizacoes, 'estorno', registro, {
        ...(area === 'reservas' ? { reservaId: registro.id } : {}),
        data: dadosEstorno.data, valor, forma: dadosEstorno.forma,
        pagamentoId: id, detalhe: dadosEstorno.observacao
    });
}

function abrirEstorno(area, id) {
    const buscar = () => area === 'reservas' ? reservaPorId(id) : locacaoPorId(id);
    const maximoDe = r => area === 'reservas' ? totalPago(r) : arred(Math.max(0, -saldoDe(r)));
    const reg = buscar();
    if (!reg) return;
    if (!(maximoDe(reg) > 0)) return toast('Não há valor para devolver.', 'alerta');
    const modal = abrirModal({
        titulo: 'Devolver dinheiro ao cliente',
        tamanho: 'sm',
        corpo: `
            <form class="form" novalidate>
                <p><strong>${esc(nomeClienteDe(reg))}</strong> <span class="muted">· ${esc(nomeProdutoDe(reg))}</span></p>
                <p class="hint">Registre aqui o que você já devolveu. O valor sai do total recebido.</p>
                <div class="form-grid">
                    <div class="field">
                        <label>Valor devolvido (R$) *</label>
                        <input type="number" name="valor" step="0.01" min="0" inputmode="decimal" value="${maximoDe(reg).toFixed(2)}" autofocus>
                    </div>
                    <div class="field">
                        <label>Data *</label>
                        <input type="date" name="data" value="${hojeISO()}" max="${hojeISO()}">
                    </div>
                </div>
                <div class="field">
                    <label>Como foi devolvido</label>
                    <select name="forma">${opcoesSelect(FORMAS_PAGAMENTO, 'Pix')}</select>
                </div>
                <div class="field">
                    <label>Observação</label>
                    <input type="text" name="observacao" placeholder="Opcional">
                </div>
                <div class="form-actions">
                    <button type="button" class="btn btn-ghost" data-fechar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">Registrar</button>
                </div>
            </form>`
    });
    const form = modal.corpo.querySelector('form');
    form.addEventListener('submit', async e => {
        e.preventDefault();
        const atual = buscar();
        if (!atual) return;
        const valor = arred(form.valor.value);
        if (!(valor > 0)) return toast('Informe o valor devolvido.', 'erro');
        if (valor > maximoDe(atual)) return toast(`O máximo a devolver é ${dinheiro(maximoDe(atual))}.`, 'erro');
        if (!form.data.value) return toast('Informe a data.', 'erro');
        if (form.data.value > hojeISO()) return toast('A data não pode ser no futuro.', 'erro');
        const atualizacoes = {};
        adicionarEstorno(atualizacoes, area, atual, {
            valor, data: form.data.value, forma: form.forma.value, observacao: form.observacao.value.trim()
        });
        const ok = await salvarComBotao(form.querySelector('[type=submit]'), () => gravar(atualizacoes), 'Devolução de dinheiro registrada.');
        if (ok) modal.fechar();
    });
}

async function excluirPagamento(locacaoId, pagamentoId) {
    if (!exigirAdmin('excluir pagamentos')) return;
    const loc = locacaoPorId(locacaoId);
    const pag = loc ? pagamentosDe(loc).find(p => p.id === pagamentoId) : null;
    if (!pag) return;
    const motivo = prompt(`Excluir ${ehEstorno(pag) ? 'o registro de dinheiro devolvido' : 'o pagamento'} de ${dinheiro(Math.abs(pag.valor))} em ${fmtData(pag.data)} (${pag.forma})?\n\nA exclusão fica registrada no histórico. Informe o motivo:`, '');
    if (motivo === null) return;
    const atualizacoes = { ['locacoes/' + locacaoId + '/pagamentos/' + pagamentoId]: null };
    adicionarEvento(atualizacoes, 'pagamento_excluido', loc, {
        valor: arred(pag.valor), forma: pag.forma, pagamentoId,
        detalhe: `${ehEstorno(pag) ? 'Dinheiro devolvido ao cliente' : 'Pagamento'} de ${fmtData(pag.data)}${pag.recebidoPor ? ' recebido por ' + pag.recebidoPor : ''}${motivo.trim() ? ' · Motivo: ' + motivo.trim() : ''}`
    });
    try {
        await gravar(atualizacoes);
        toast('Pagamento excluído.', 'ok');
    } catch (err) {
        toast('Erro ao excluir pagamento: ' + err.message, 'erro');
    }
}

/* =========================================================
   Pagamento na criacao da locacao (opcional)
   ========================================================= */

function montarPagamentoInicial(container) {
    container.innerHTML = `
        <div class="form-grid">
            <div class="field">
                <label>Recebido agora (R$)</label>
                <input type="number" name="pagoAgora" step="0.01" min="0" inputmode="decimal" placeholder="Opcional">
            </div>
            <div class="field">
                <label>Forma de pagamento</label>
                <select name="formaPagoAgora">${opcoesSelect(FORMAS_PAGAMENTO, 'Pix')}</select>
            </div>
        </div>`;
}

/* Retorna o pagamento, null (sem pagamento) ou false (invalido). */
function lerPagamentoInicial(form) {
    const campo = form.pagoAgora;
    if (!campo || campo.value === '') return null;
    const valor = arred(campo.value);
    if (!(valor > 0)) {
        toast('Valor recebido inválido.', 'erro');
        return false;
    }
    const total = typeof form.totalLocacao === 'function' ? form.totalLocacao() : 0;
    if (valor > total && !confirm(`O valor recebido (${dinheiro(valor)}) é maior que o total (${dinheiro(total)}). Continuar?`)) return false;
    return {
        id: novoId(),
        valor,
        data: hojeISO(),
        forma: form.formaPagoAgora.value,
        observacao: 'Recebido na locação',
        recebidoPor: operadorAtual(),
        criadoEm: Date.now()
    };
}

registrarPagina('pagamentos', { titulo: 'Pagamentos', render: renderPagamentos });

document.addEventListener('DOMContentLoaded', () => {
    const busca = document.getElementById('buscaPagamentos');
    if (busca) busca.addEventListener('input', renderPagamentos);
    const mes = document.getElementById('mesRecebimentos');
    if (mes) mes.addEventListener('change', () => { filtrosPag.mes = mes.value || hojeISO().slice(0, 7); renderPagamentos(); });
});
