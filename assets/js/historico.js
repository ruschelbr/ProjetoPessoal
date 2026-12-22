'use strict';

/* Historico: log permanente de tudo que aconteceu (pagamentos, devolucoes,
   locacoes, renovacoes e correcoes), do mais recente para o mais antigo. */

const GRUPOS_HISTORICO = [
    ['todos', 'Tudo', null],
    ['pagamento', 'Pagamentos', ['pagamento', 'estorno']],
    ['devolucao', 'Devoluções', ['devolucao']],
    ['locacao', 'Locações', ['locacao', 'taxa_entrega']],
    ['renovacao', 'Renovações', ['renovacao']],
    ['reserva', 'Reservas', ['reserva', 'reserva_alterada', 'reserva_cancelada']],
    ['agenda', 'Agenda e contatos', ['agenda', 'contato', 'local']],
    ['manutencao', 'Manutenção', ['manutencao', 'manutencao_fim']],
    ['estoque', 'Estoque', ['estoque']],
    ['correcao', 'Correções', ['locacao_corrigida', 'locacao_cancelada', 'pagamento_excluido', 'renovacao_removida', 'devolucao_desfeita']]
];

const filtrosHist = { grupo: 'todos', limite: 150 };

function horaDe(timestamp) {
    if (!timestamp) return '';
    const d = new Date(timestamp);
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' ' +
        d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function eventosFiltrados() {
    const grupo = GRUPOS_HISTORICO.find(g => g[0] === filtrosHist.grupo);
    const mes = document.getElementById('mesHistorico').value;
    const termo = normalizar(document.getElementById('buscaHistorico').value);

    let lista = dados.eventos;
    if (grupo && grupo[2]) lista = lista.filter(e => grupo[2].includes(e.tipo));
    if (mes) lista = lista.filter(e => String(e.data).slice(0, 7) === mes);
    if (termo) {
        lista = lista.filter(e => normalizar([
            e.clienteNome, e.produtoNome, e.responsavel, e.recebidoPor, e.forma, e.detalhe,
            (TIPOS_EVENTO[e.tipo] || {}).texto
        ].join(' ')).includes(termo));
    }
    return [...lista].sort((a, b) =>
        String(b.data || '').localeCompare(String(a.data || '')) || (b.registradoEm || 0) - (a.registradoEm || 0));
}

function renderHistorico() {
    const lista = document.getElementById('listaHistorico');
    const chipsEl = document.getElementById('filtroHistorico');
    const resumoEl = document.getElementById('resumoHistorico');
    if (!lista) return;
    if (!dadosProntos()) {
        lista.innerHTML = skeletonLinhas(6);
        return;
    }
    if (logBloqueado) {
        chipsEl.innerHTML = '';
        resumoEl.textContent = '';
        lista.innerHTML = `<div class="vazio"><p><strong>O histórico ainda não está liberado no Firebase.</strong></p>
            <p>As regras do banco de dados não permitem ler nem gravar a área <code>eventos</code>.
            O sistema continua funcionando normalmente, mas os registros do histórico não estão sendo salvos.
            Libere <code>eventos</code> e <code>meta</code> nas regras do Realtime Database e recarregue a página.</p></div>`;
        return;
    }

    chipsEl.innerHTML = GRUPOS_HISTORICO.map(([v, t]) =>
        `<button class="chip${filtrosHist.grupo === v ? ' active' : ''}" onclick="definirGrupoHist('${v}')">${t}</button>`).join('');

    const itens = eventosFiltrados();

    /* Resumo do que esta filtrado */
    const pagamentos = itens.filter(e => e.tipo === 'pagamento');
    const estornado = arred(itens.filter(e => e.tipo === 'estorno').reduce((s, e) => s + (Number(e.valor) || 0), 0));
    const devolucoes = itens.filter(e => e.tipo === 'devolucao');
    const partes = [`${itens.length} ${plural(itens.length, 'registro')}`];
    if (pagamentos.length) partes.push(`${pagamentos.length} ${plural(pagamentos.length, 'pagamento')} · <strong class="texto-ok">${dinheiro(pagamentos.reduce((s, e) => s + (Number(e.valor) || 0), 0))}</strong> recebidos`);
    if (estornado) partes.push(`<strong class="texto-perigo">${dinheiro(estornado)}</strong> devolvidos a clientes`);
    if (devolucoes.length) partes.push(`${devolucoes.length} ${plural(devolucoes.length, 'devolução', 'devoluções')}`);
    resumoEl.innerHTML = partes.join(' · ');

    if (!itens.length) {
        lista.innerHTML = vazio(dados.eventos.length ? 'Nenhum registro com esses filtros.' : 'Nenhum registro ainda.');
        return;
    }

    let html = `
        <div class="tabela-wrap"><table class="tabela tabela-log">
            <thead><tr>
                <th>Data</th>
                <th>Evento</th>
                <th>Equipamento / Cliente</th>
                <th>Detalhes</th>
                <th class="num">Valor</th>
                <th>Quem</th>
            </tr></thead><tbody>`;

    itens.slice(0, filtrosHist.limite).forEach(e => {
        const tipo = TIPOS_EVENTO[e.tipo] || { texto: e.tipo, classe: 'neutro' };
        const existe = !!locacaoPorId(e.locacaoId);
        const negativo = e.tipo === 'pagamento_excluido' || e.tipo === 'renovacao_removida';
        const detalhes = [e.forma, e.detalhe].filter(Boolean).map(esc).join(' · ');

        let quem = '';
        if (e.recebidoPor) quem += `<span>Recebido por <strong>${esc(e.recebidoPor)}</strong></span>`;
        if (e.responsavel && e.responsavel !== e.recebidoPor) quem += `<small class="muted bloco">${e.recebidoPor ? 'registrado por ' : ''}${esc(e.responsavel)}</small>`;
        if (!quem) quem = e.importado ? '<small class="muted">Antes do histórico</small>' : '—';

        html += `
            <tr${existe ? ` class="clicavel" onclick="abrirDetalhesLocacao('${esc(e.locacaoId)}')"` : e.reservaId && reservaPorId(e.reservaId) ? ` class="clicavel" onclick="abrirDetalhesReserva('${esc(e.reservaId)}')"` : e.produtoId && !e.locacaoId && produtoPorId(e.produtoId) ? ` class="clicavel" onclick="abrirDetalhesProduto('${esc(e.produtoId)}')"` : ''}>
                <td data-label="Data"><span><strong>${fmtData(e.data)}</strong>${e.registradoEm ? `<small class="muted bloco">lançado ${horaDe(e.registradoEm)}</small>` : ''}</span></td>
                <td data-label="Evento">${badge(tipo.texto, tipo.classe)}</td>
                <td data-label="Equipamento"><span><strong>${esc(e.produtoNome || '—')}</strong><small class="muted bloco">${esc(e.clienteNome || '')}</small></span></td>
                <td data-label="Detalhes" class="log-detalhe">${detalhes || '<span class="muted">—</span>'}</td>
                <td data-label="Valor" class="num">${e.valor !== undefined ? `<span class="${e.tipo === 'pagamento' ? 'texto-ok' : negativo ? 'texto-perigo riscado' : e.tipo === 'estorno' ? 'texto-perigo' : ''}">${e.tipo === 'estorno' ? '− ' : ''}${dinheiro(e.valor)}</span>` : '—'}</td>
                <td data-label="Quem"><span>${quem}</span></td>
            </tr>`;
    });
    html += '</tbody></table></div>';

    if (itens.length > filtrosHist.limite) {
        html += `<div class="pad" style="text-align:center"><button class="btn" onclick="filtrosHist.limite += 150; renderHistorico()">Mostrar mais (${itens.length - filtrosHist.limite} restantes)</button></div>`;
    }
    lista.innerHTML = html;
}

function definirGrupoHist(grupo) {
    filtrosHist.grupo = grupo;
    filtrosHist.limite = 150;
    renderHistorico();
}

registrarPagina('historico', { titulo: 'Histórico', render: renderHistorico });

document.addEventListener('DOMContentLoaded', () => {
    const busca = document.getElementById('buscaHistorico');
    if (busca) busca.addEventListener('input', () => { filtrosHist.limite = 150; renderHistorico(); });
    const mes = document.getElementById('mesHistorico');
    if (mes) mes.addEventListener('change', () => { filtrosHist.limite = 150; renderHistorico(); });
});
