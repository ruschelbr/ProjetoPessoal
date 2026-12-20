'use strict';

function renderHistorico() {
    const lista = document.getElementById('listaHistorico');
    if (!lista) return;
    if (!dadosProntos()) {
        lista.innerHTML = skeletonLinhas(6);
        return;
    }

    const termo = normalizar(document.getElementById('buscaHistorico').value);
    let itens = dados.locacoes.filter(l => !l.ativo);
    if (termo) itens = itens.filter(l => normalizar(nomeProdutoDe(l) + ' ' + nomeClienteDe(l) + ' ' + (l.produtoSerie || '')).includes(termo));
    itens.sort((a, b) => String(b.dataDevolucaoReal || '').localeCompare(String(a.dataDevolucaoReal || '')));

    if (!itens.length) {
        lista.innerHTML = vazio(termo ? 'Nenhum resultado encontrado.' : 'Nenhuma devolução registrada.');
        return;
    }

    let html = `
        <div class="tabela-wrap"><table class="tabela">
            <thead><tr>
                <th>Equipamento</th>
                <th>Cliente</th>
                <th>Período</th>
                <th>Devolvido</th>
                <th class="num">Total</th>
                <th>Pagamento</th>
                <th>Condição</th>
            </tr></thead><tbody>`;
    itens.forEach(l => {
        const pag = statusPagamento(l);
        const condClasse = l.condicao === 'Perfeito' ? 'ok' : l.condicao === 'Danificado' ? 'perigo' : l.condicao ? 'alerta' : 'neutro';
        const nPeriodos = periodosDe(l).length;
        html += `
            <tr class="clicavel" onclick="abrirDetalhesLocacao('${esc(l.id)}')">
                <td data-label="Equipamento"><strong>${esc(nomeProdutoDe(l))}</strong></td>
                <td data-label="Cliente">${esc(nomeClienteDe(l))}</td>
                <td data-label="Período"><span>${fmtData(inicioDe(l))} → ${fmtData(fimAtual(l))}${nPeriodos > 1 ? `<small class="muted bloco">${nPeriodos} períodos</small>` : ''}</span></td>
                <td data-label="Devolvido">${fmtData(l.dataDevolucaoReal)}</td>
                <td data-label="Total" class="num">${dinheiro(totalDevido(l))}</td>
                <td data-label="Pagamento">${badge(pag.texto, pag.classe)}</td>
                <td data-label="Condição">${badge(l.condicao || '—', condClasse)}</td>
            </tr>`;
    });
    lista.innerHTML = html + '</tbody></table></div>';
}

registrarPagina('historico', { titulo: 'Histórico', render: renderHistorico });

document.addEventListener('DOMContentLoaded', () => {
    const busca = document.getElementById('buscaHistorico');
    if (busca) busca.addEventListener('input', renderHistorico);
});
