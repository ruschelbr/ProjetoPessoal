'use strict';

const filtrosDev = { situacao: 'todas' };

/* =========================================================
   Aba Devolucoes
   ========================================================= */

function renderDevolucoes() {
    const listaEl = document.getElementById('listaDevolucoes');
    const chipsEl = document.getElementById('filtroDevolucoes');
    if (!listaEl) return;
    if (!dadosProntos()) {
        listaEl.innerHTML = skeletonLinhas(5);
        return;
    }

    const ativas = locacoesAtivasOrdenadas();
    const contar = chave => ativas.filter(l => situacaoDe(l).chave === chave).length;
    chipsEl.innerHTML = [
        ['todas', 'Todas', ativas.length],
        ['vencida', 'Vencidas', contar('vencida')],
        ['vencendo', 'Vencendo', contar('vencendo')],
        ['emdia', 'Em dia', contar('emdia')]
    ].map(([v, t, n]) => `<button class="chip${filtrosDev.situacao === v ? ' active' : ''}" onclick="definirFiltroDev('${v}')">${t} <small>${n}</small></button>`).join('');

    const termo = normalizar(document.getElementById('buscaDevolucoes').value);
    let itens = ativas;
    if (filtrosDev.situacao !== 'todas') itens = itens.filter(l => situacaoDe(l).chave === filtrosDev.situacao);
    if (termo) itens = itens.filter(l => normalizar(nomeProdutoDe(l) + ' ' + nomeClienteDe(l) + ' ' + (l.produtoSerie || '')).includes(termo));

    listaEl.innerHTML = tabelaLocacoesAtivas(itens, {
        vazio: ativas.length ? 'Nenhuma locação com esse filtro.' : 'Nenhum equipamento locado no momento.'
    });
}

function definirFiltroDev(situacao) {
    filtrosDev.situacao = situacao;
    renderDevolucoes();
}

/* =========================================================
   Ajuste de valor na devolucao
   ========================================================= */

/* Quanto seria cobrado se a locacao terminasse em dataFim,
   usando a diaria de cada periodo. */
function valorProporcional(loc, dataFim) {
    let total = 0;
    periodosDe(loc).forEach(p => {
        const diasPeriodo = diasEntre(p.inicio, p.fim);
        if (diasPeriodo <= 0) return;
        const fimUsado = String(dataFim) < String(p.fim) ? dataFim : p.fim;
        const diasUsados = Math.max(0, diasEntre(p.inicio, fimUsado));
        total += (p.valor / diasPeriodo) * diasUsados;
    });
    return arred(total);
}

function montarAjusteDevolucao(container, loc, obterData, aoMudar) {
    container.innerHTML = `
        <div class="ajuste-box">
            <div class="form-grid">
                <div class="field">
                    <label>Ajuste no valor</label>
                    <select name="ajusteTipo">
                        <option value="">Sem ajuste</option>
                        <option value="desconto">Desconto</option>
                        <option value="acrescimo">Acréscimo (multa, dano...)</option>
                    </select>
                </div>
                <div class="field" data-ajuste-campos hidden>
                    <label>Valor do ajuste (R$)</label>
                    <input type="number" name="ajusteValor" step="0.01" min="0" inputmode="decimal" placeholder="0,00">
                </div>
            </div>
            <div class="field" data-ajuste-campos hidden>
                <label>Motivo</label>
                <input type="text" name="ajusteMotivo" placeholder="Ex: devolução antecipada, atraso, dano na tela...">
            </div>
            <div class="sugestoes" data-sugestoes></div>
        </div>`;

    const tipo = container.querySelector('[name=ajusteTipo]');
    const valor = container.querySelector('[name=ajusteValor]');
    const motivo = container.querySelector('[name=ajusteMotivo]');
    const sugestoesEl = container.querySelector('[data-sugestoes]');

    function mostrarCampos() {
        container.querySelectorAll('[data-ajuste-campos]').forEach(el => { el.hidden = !tipo.value; });
    }

    function aplicar(t, v, m) {
        tipo.value = t;
        valor.value = arred(v).toFixed(2);
        motivo.value = m;
        mostrarCampos();
        aoMudar();
    }

    function atualizarSugestoes() {
        const data = obterData();
        const diff = diasEntre(fimAtual(loc), data);
        const contratado = totalContratado(loc);
        let html = '';

        if (data && diff < 0) {
            /* Minimo de 1 dia cobrado, mesmo devolvendo no mesmo dia */
            const usados = Math.max(1, diasEntre(inicioDe(loc), data));
            const proporcional = valorProporcional(loc, somarDias(inicioDe(loc), usados));
            const desconto = arred(contratado - proporcional);
            if (desconto > 0) {
                html += `<button type="button" class="sugestao" data-t="desconto" data-v="${desconto}" data-m="Devolução antecipada (${usados} ${plural(usados, 'dia')} usados)">
                    Cobrar só os ${usados} ${plural(usados, 'dia')} usados: <strong>${dinheiro(totalSemAjuste(loc) - desconto)}</strong> <span class="muted">(desconto de ${dinheiro(desconto)})</span>
                </button>`;
            }
        }
        if (data && diff > 0) {
            const periodos = periodosDe(loc);
            const ult = periodos[periodos.length - 1];
            const diasUlt = Math.max(1, diasEntre(ult.inicio, ult.fim));
            const diaria = arred(ult.valorDiario || ult.valor / diasUlt);
            const extra = arred(diaria * diff);
            if (extra > 0) {
                html += `<button type="button" class="sugestao" data-t="acrescimo" data-v="${extra}" data-m="${diff} ${plural(diff, 'dia')} de atraso">
                    Cobrar ${diff} ${plural(diff, 'dia')} de atraso pela diária (${dinheiro(diaria)}): <strong>+ ${dinheiro(extra)}</strong>
                </button>`;
            }
        }
        sugestoesEl.innerHTML = html ? '<span class="muted">Sugestão (opcional):</span>' + html : '';
    }

    sugestoesEl.addEventListener('click', e => {
        const b = e.target.closest('.sugestao');
        if (b) aplicar(b.dataset.t, Number(b.dataset.v), b.dataset.m);
    });
    tipo.addEventListener('change', () => {
        mostrarCampos();
        if (tipo.value) valor.focus();
        aoMudar();
    });
    valor.addEventListener('input', aoMudar);

    atualizarSugestoes();

    return {
        valor() {
            const v = arred(valor.value);
            if (!tipo.value || !(v > 0)) return 0;
            return tipo.value === 'desconto' ? -v : v;
        },
        motivo() {
            return tipo.value ? motivo.value.trim() : '';
        },
        atualizarSugestoes
    };
}

/* =========================================================
   Desfazer devolucao (para corrigir um engano)
   ========================================================= */

async function reabrirLocacao(locacaoId) {
    const loc = locacaoPorId(locacaoId);
    if (!loc || loc.ativo) return;
    const produto = produtoPorId(loc.produtoId);
    if (!produto) return toast('O equipamento desta locação foi excluído.', 'erro');
    const outra = dados.locacoes.find(l => l.ativo && l.produtoId === produto.id);
    if (!produto.disponivel || outra) return toast('O equipamento já está em outra locação.', 'erro');
    if (!confirm(`Desfazer a devolução de "${produto.nome}" (${nomeClienteDe(loc)})?\n\nA locação volta a ficar ativa e o ajuste de valor da devolução é removido.`)) return;

    const base = 'locacoes/' + locacaoId + '/';
    const evento = {};
    adicionarEvento(evento, 'devolucao_desfeita', loc, {
        detalhe: `Devolução de ${fmtData(loc.dataDevolucaoReal)} desfeita${loc.devolucaoRecebidaPor ? ' (tinha sido recebida por ' + loc.devolucaoRecebidaPor + ')' : ''}`
    });
    try {
        await gravar({
            ...evento,
            [base + 'ativo']: true,
            [base + 'dataDevolucaoReal']: null,
            [base + 'condicao']: null,
            [base + 'observacaoDevolucao']: null,
            [base + 'ajuste']: null,
            [base + 'ajusteMotivo']: null,
            [base + 'valorFinal']: null,
            [base + 'devolvidoEm']: null,
            [base + 'devolucaoRecebidaPor']: null,
            [base + 'taxaRetirada']: null,
            ['produtos/' + produto.id + '/disponivel']: false,
            ['produtos/' + produto.id + '/locacaoId']: locacaoId
        });
        toast('Devolução desfeita. Locação ativa novamente.', 'ok');
    } catch (err) {
        toast('Erro ao desfazer: ' + err.message, 'erro');
    }
}

registrarPagina('devolucoes', { titulo: 'Devoluções', render: renderDevolucoes });

document.addEventListener('DOMContentLoaded', () => {
    const busca = document.getElementById('buscaDevolucoes');
    if (busca) busca.addEventListener('input', renderDevolucoes);
});
