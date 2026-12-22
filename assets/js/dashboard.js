'use strict';

function cartaoStat(rotulo, valor, sub, classe) {
    return `
        <div class="stat${classe ? ' stat-' + classe : ''}">
            <span class="stat-rotulo">${esc(rotulo)}</span>
            <strong class="stat-valor">${valor}</strong>
            ${sub ? `<span class="stat-sub">${sub}</span>` : ''}
        </div>`;
}

function locacoesAtivasOrdenadas() {
    return dados.locacoes
        .filter(l => l.ativo)
        .sort((a, b) => String(fimAtual(a)).localeCompare(String(fimAtual(b))));
}

/* Tabela de locacoes reutilizada no painel e na aba de devolucoes. */
function tabelaLocacoesAtivas(lista, opcoes) {
    opcoes = opcoes || {};
    if (!lista.length) return vazio(opcoes.vazio || 'Nenhuma locação ativa.');
    let html = `
        <div class="tabela-wrap"><table class="tabela">
            <thead><tr>
                <th>Equipamento</th>
                <th>Cliente</th>
                <th>Vencimento</th>
                <th class="num">Total</th>
                <th class="num">Saldo</th>
                <th></th>
            </tr></thead><tbody>`;
    lista.forEach(loc => {
        const sit = situacaoDe(loc);
        const saldo = saldoDe(loc);
        const nPeriodos = periodosDe(loc).length;
        const id = esc(loc.id);
        html += `
            <tr class="clicavel" onclick="abrirDetalhesLocacao('${id}')">
                <td data-label="Equipamento"><strong>${esc(nomeProdutoDe(loc))}</strong></td>
                <td data-label="Cliente"><span>${esc(nomeClienteDe(loc))}<small class="muted bloco local-tabela">${esc(localDe(loc).endereco || 'Endereço não informado')}</small></span></td>
                <td data-label="Vencimento"><span>${fmtData(fimAtual(loc))} ${badge(sit.texto, sit.classe)}</span></td>
                <td data-label="Total" class="num"><span>${dinheiro(totalDevido(loc))}${nPeriodos > 1 ? `<small class="muted bloco">${nPeriodos} períodos</small>` : ''}</span></td>
                <td data-label="Saldo" class="num ${saldo > 0 ? 'texto-perigo' : 'texto-ok'}"><span>${saldo > 0 ? dinheiro(saldo) : 'Quitado'}${atrasoDe(loc).valor > 0 ? `<small class="bloco">${htmlAtraso(loc)}</small>` : ''}</span></td>
                <td class="acoes-celula" onclick="event.stopPropagation()">
                    ${typeof abrirRenovacao === 'function' ? `<button class="btn btn-sm" onclick="abrirRenovacao('${id}')">Renovar</button>` : ''}
                    <button class="btn btn-sm btn-primary" onclick="abrirDevolucao('${id}')">Devolver</button>
                </td>
            </tr>`;
    });
    return html + '</tbody></table></div>';
}

function renderDashboard() {
    const dataEl = document.getElementById('dashboardData');
    if (dataEl) {
        const txt = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
        dataEl.textContent = txt.charAt(0).toUpperCase() + txt.slice(1);
    }

    const statsEl = document.getElementById('dashboardStats');
    const listaEl = document.getElementById('dashboardLocacoes');
    const alertasEl = document.getElementById('dashboardAlertas');

    if (!dadosProntos()) {
        statsEl.innerHTML = cartaoStat('Carregando', '—') + cartaoStat('Carregando', '—') + cartaoStat('Carregando', '—') + cartaoStat('Carregando', '—');
        listaEl.innerHTML = skeletonLinhas(4);
        return;
    }

    const ativas = locacoesAtivasOrdenadas();
    const livres = produtosComSerie().filter(p => p.disponivel && !p.manutencao).length;
    const emManut = produtosComSerie().filter(p => p.manutencao).length;
    const emLocacao = arred(ativas.reduce((s, l) => s + totalDevido(l), 0));
    const aReceber = arred(dados.locacoes.reduce((s, l) => s + Math.max(0, saldoDe(l)), 0));
    const atraso = arred(ativas.reduce((s, l) => s + atrasoDe(l).valor, 0));
    const mesAtual = hojeISO().slice(0, 7);
    const recebidoMes = arred(todosRecebimentos().filter(r => String(r.pag.data).slice(0, 7) === mesAtual).reduce((s, r) => s + r.pag.valor, 0));

    statsEl.innerHTML =
        cartaoStat('Locações ativas', ativas.length, dinheiro(emLocacao) + ' contratados') +
        cartaoStat('Equipamentos livres', livres, `de ${produtosComSerie().length} cadastrados` + (emManut ? ` · ${emManut} em manutenção` : '')) +
        cartaoStat('A receber', dinheiro(aReceber), atraso > 0 ? `+ ${dinheiro(atraso)} de atraso estimado` : 'saldo em aberto', aReceber > 0 ? 'alerta' : '') +
        cartaoStat('Recebido no mês', dinheiro(recebidoMes), new Date().toLocaleDateString('pt-BR', { month: 'long' }));

    if (alertasEl && typeof renderAlertas === 'function') renderAlertas(alertasEl, ativas);
    const agendaEl = document.getElementById('dashboardAgenda');
    if (agendaEl) renderAgendaPainel(agendaEl);
    const backupEl = document.getElementById('dashboardBackup');
    if (backupEl && typeof htmlLembreteBackup === 'function') backupEl.innerHTML = htmlLembreteBackup();
    const reservasEl = document.getElementById('dashboardReservas');
    if (reservasEl && typeof renderAlertasReservas === 'function') renderAlertasReservas(reservasEl);

    listaEl.innerHTML = tabelaLocacoesAtivas(ativas, {
        vazio: 'Nenhuma locação ativa no momento.'
    });
}

registrarPagina('dashboard', { titulo: 'Painel', render: renderDashboard });
