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
    if (termo) itens = itens.filter(l => normalizar([textoItensDe(l), nomeClienteDe(l), localDe(l).endereco].join(' ')).includes(termo));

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
   usando a diaria de cada periodo. Com "chaves", considera so esses itens. */
function valorPeriodoDosItens(p, loc, chaves) {
    if (!chaves) return Number(p.valor) || 0;
    return chaves.reduce((s, c) => s + valorItemNoPeriodo(p, c, loc), 0);
}

function valorProporcional(loc, dataFim, chaves) {
    let total = 0;
    periodosDe(loc).forEach(p => {
        const diasPeriodo = diasEntre(p.inicio, p.fim);
        if (diasPeriodo <= 0) return;
        const fimUsado = String(dataFim) < String(p.fim) ? dataFim : p.fim;
        const diasUsados = Math.max(0, diasEntre(p.inicio, fimUsado));
        total += (valorPeriodoDosItens(p, loc, chaves) / diasPeriodo) * diasUsados;
    });
    return arred(total);
}

function montarAjusteDevolucao(container, loc, obterData, aoMudar, obterChaves, obterQuantidades) {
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
        let html = '';

        /* Itens desta devolucao (todos, se a locacao tem um so) */
        const todos = itensDe(loc).map(i => i.chave);
        const chaves = obterChaves ? obterChaves() : todos;
        const qtds = obterQuantidades ? obterQuantidades() : null;
        const parcial = chaves.length < todos.length;
        /* Valor fechado nao depende dos dias; voltando so uma parte, nao da para sugerir desconto */
        const semSugestao = itensDe(loc).some(i => i.qtd && chaves.includes(i.chave) && qtds && somaDevolvida(qtds[i.chave]) < i.qtd) ||
            periodosDe(loc).some(p => p.tipoPreco === 'fechado');
        const listaChaves = todos.length > 1 ? chaves : null;
        const contratadoItens = arred(periodosDe(loc).reduce((s, p) => s + valorPeriodoDosItens(p, loc, listaChaves), 0));

        if (data && diff < 0 && chaves.length && !semSugestao) {
            /* Minimo de 1 dia cobrado, mesmo devolvendo no mesmo dia */
            const usados = Math.max(1, diasEntre(inicioDe(loc), data));
            const proporcional = valorProporcional(loc, somarDias(inicioDe(loc), usados), listaChaves);
            const desconto = arred(contratadoItens - proporcional);
            if (desconto > 0) {
                html += `<button type="button" class="sugestao" data-t="desconto" data-v="${desconto}" data-m="Devolução antecipada${parcial ? ' de ' + chaves.length + ' ' + plural(chaves.length, 'item', 'itens') : ''} (${usados} ${plural(usados, 'dia')} usados)">
                    Cobrar só os ${usados} ${plural(usados, 'dia')} usados${parcial ? ' destes itens' : ''}: <strong>desconto de ${dinheiro(desconto)}</strong>${parcial ? '' : ` <span class="muted">(total ${dinheiro(totalSemAjuste(loc) - desconto)})</span>`}
                </button>`;
            }
        }
        if (data && diff > 0 && chaves.length) {
            const { diaria, valor: extra } = calcularAtraso(loc, data, chaves, qtds);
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

async function desfazerDevolucao(locacaoId, devolucaoId) {
    if (!exigirAdmin('desfazer devoluções')) return;
    const loc = locacaoPorId(locacaoId);
    if (!loc) return;
    const dev = devolucoesDe(loc).find(d => d.id === devolucaoId);
    if (!dev) return toast('Devolução não encontrada.', 'erro');
    const maisRecente = devolucoesDe(loc).every(d => (d.registradoEm || 0) <= (dev.registradoEm || 0));
    if (!maisRecente) return toast('Desfaça primeiro a devolução mais recente.', 'erro');

    const itensDev = itensDe(loc).filter(i => dev.itens.includes(i.chave));
    for (const it of itensDev) {
        const produto = produtoPorId(it.produtoId);
        if (!produto) return toast(`O equipamento "${nomeItem(it)}" foi excluído.`, 'erro');
        if (it.qtd) {
            if (livresAgora(produto) < (dev.quantidades[it.chave].boas || 0)) return toast(`"${produto.nome}": as unidades devolvidas já saíram em outra locação.`, 'erro');
            continue;
        }
        const outra = locacaoAtivaDoProduto(produto.id);
        if ((outra && outra.id !== locacaoId) || (produto.locacaoId && produto.locacaoId !== locacaoId)) {
            return toast(`"${produto.nome}" já está em outra locação.`, 'erro');
        }
        if (produto.manutencao) return toast(`"${produto.nome}" está em manutenção. Finalize a manutenção antes.`, 'erro');
    }
    const nomes = itensDev.map(i => i.qtd ? `${nomeBase(i)}: ${textoQuantidades(dev.quantidades[i.chave])}` : nomeItem(i)).join(', ');
    if (!confirm(`Desfazer a devolução de ${fmtData(dev.data)} (${nomes} · ${nomeClienteDe(loc)})?\n\nOs itens voltam a ficar com o cliente e a taxa/ajuste dessa devolução são removidos.`)) return;

    const base = 'locacoes/' + locacaoId + '/';
    const atualizacoes = {
        [base + 'ativo']: true,
        [base + 'dataDevolucaoReal']: null,
        [base + 'valorFinal']: null,
        [base + 'devolvidoEm']: null
    };
    if (dev.legado) {
        Object.assign(atualizacoes, {
            [base + 'condicao']: null,
            [base + 'observacaoDevolucao']: null,
            [base + 'ajuste']: null,
            [base + 'ajusteMotivo']: null,
            [base + 'devolucaoRecebidaPor']: null,
            [base + 'taxaRetirada']: null
        });
        /* Sem periodos gravados, o valor antigo incluia a multa: grava os periodos antes */
        if (!loc.periodos) Object.assign(atualizacoes, prefixar(base, camposResumo(periodosParaGravar(loc))));
    } else {
        atualizacoes[base + 'devolucoes/' + dev.id] = null;
        dev.itens.forEach(c => { atualizacoes[base + 'itens/' + c + '/devolucaoId'] = null; });
    }
    itensDev.forEach(it => {
        if (it.qtd) {
            const q = dev.quantidades[it.chave];
            if (q.defeito) atualizacoes['produtos/' + it.produtoId + '/defeito'] = somarNoServidor(-q.defeito);
            if (q.perdidas) atualizacoes['produtos/' + it.produtoId + '/quantidade'] = somarNoServidor(q.perdidas);
            return;
        }
        atualizacoes['produtos/' + it.produtoId + '/disponivel'] = false;
        atualizacoes['produtos/' + it.produtoId + '/locacaoId'] = locacaoId;
    });
    adicionarEvento(atualizacoes, 'devolucao_desfeita', loc, {
        detalhe: `Devolução de ${fmtData(dev.data)} desfeita${itensDe(loc).length > 1 ? ': ' + nomes : ''}${dev.recebidoPor ? ' (tinha sido recebida por ' + dev.recebidoPor + ')' : ''}`
    });
    try {
        await gravar(atualizacoes);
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
