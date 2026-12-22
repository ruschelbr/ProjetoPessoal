'use strict';

/* =========================================================
   Renovacao: adiciona um novo periodo (preco 2, preco 3...)
   ========================================================= */

function abrirRenovacao(locacaoId) {
    const loc = locacaoPorId(locacaoId);
    if (!loc || !loc.ativo) return toast('Só é possível renovar locações ativas.', 'erro');

    const periodos = periodosDe(loc);
    const ultimo = periodos[periodos.length - 1];
    const inicio = fimAtual(loc);
    const duracaoAnterior = Math.max(1, diasEntre(ultimo.inicio, ultimo.fim));
    const numero = periodos.length + 1;
    const ativos = itensAtivosDe(loc);
    const varios = itensDe(loc).length > 1;
    if (!ativos.length) return toast('Nenhum item com o cliente para renovar.', 'erro');

    const modal = abrirModal({
        titulo: 'Renovar locação',
        corpo: `
            <form class="form" novalidate>
                <div class="det-topo">
                    <div>
                        <div class="det-cliente">${esc(nomeProdutoDe(loc))}</div>
                        <div class="muted">${esc(nomeClienteDe(loc))}</div>
                    </div>
                    <div>${badge(situacaoDe(loc).texto, situacaoDe(loc).classe)}</div>
                </div>

                <div class="periodos" data-preview></div>

                <h3 class="secao-titulo">Novo período · Preço ${numero}</h3>
                <div class="form-grid">
                    <div class="field">
                        <label>Início</label>
                        <input type="date" name="inicio" value="${esc(inicio)}" readonly>
                    </div>
                    <div class="field">
                        <label>Nova devolução prevista *</label>
                        <input type="date" name="fim" value="${somarDias(inicio, duracaoAnterior)}" required>
                    </div>
                </div>
                ${htmlAtalhosPrazo()}
                <div class="field">
                    <label>${varios ? 'Valor de cada equipamento neste período *' : 'Valor deste período *'}</label>
                    <div data-itens></div>
                </div>
                <p class="hint" data-resumo></p>

                <div class="form-actions">
                    <button type="button" class="btn btn-ghost" data-fechar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">Confirmar renovação</button>
                </div>
            </form>`
    });

    const form = modal.corpo.querySelector('form');
    const previewEl = form.querySelector('[data-preview]');
    const resumoEl = form.querySelector('[data-resumo]');
    const obterDias = () => diasEntre(inicio, form.fim.value);
    const valores = montarItensPreco(form.querySelector('[data-itens]'), {
        obterDias,
        aoMudar: () => atualizar()
    });

    function atualizar() {
        const dias = obterDias();
        const v = { valor: valores.total() };
        const totalAnterior = totalSemAjuste(loc);

        let html = '';
        periodos.forEach((p, i) => {
            html += `
                <div class="periodo">
                    <span class="periodo-num">Preço ${i + 1}</span>
                    <span class="periodo-datas">${fmtData(p.inicio)} → ${fmtData(p.fim)}</span>
                    <strong class="periodo-valor">${dinheiro(p.valor)}</strong>
                </div>`;
        });
        html += `
            <div class="periodo periodo-novo">
                <span class="periodo-num">Preço ${numero}</span>
                <span class="periodo-datas">${fmtData(inicio)} → ${dias > 0 ? fmtData(form.fim.value) : '—'} ${dias > 0 ? `<small class="muted">(${dias} ${plural(dias, 'dia')})</small>` : ''}</span>
                <strong class="periodo-valor">${v.valor > 0 ? dinheiro(v.valor) : '—'}</strong>
            </div>
            <div class="periodo periodo-total">
                <span class="periodo-num">Novo total</span>
                <span></span>
                <strong class="periodo-valor">${dinheiro(totalAnterior + (v.valor || 0))}</strong>
            </div>`;
        previewEl.innerHTML = html;

        resumoEl.innerHTML = dias <= 0
            ? '<span class="texto-perigo">A nova devolução precisa ser depois de ' + fmtData(inicio) + '.</span>'
            : `Período de ${dias} ${plural(dias, 'dia')}.` +
              (varios && ativos.length < itensDe(loc).length ? ` Renovando só os ${ativos.length} ${plural(ativos.length, 'item', 'itens')} que estão com o cliente.` : '');
    }

    const aoMudarDatas = () => { valores.recalcular(); atualizar(); };
    form.fim.addEventListener('change', aoMudarDatas);
    ligarAtalhosPrazo(form, () => inicio, form.fim, aoMudarDatas);
    /* Sugere o mesmo valor do periodo anterior para cada item */
    ativos.forEach(it => {
        const anterior = valorItemNoPeriodo(ultimo, it.chave, loc);
        valores.adicionar({ id: it.produtoId, nome: nomeBase(it), serie: it.serie }, anterior > 0 ? anterior : undefined, it.chave, true, it.qtd ? pendenteDe(loc, it) : null);
    });
    if (ultimo.tipoPreco === 'fechado') valores.definirFechado(valores.total());
    atualizar();

    form.addEventListener('submit', async e => {
        e.preventDefault();
        const atual = locacaoPorId(locacaoId);
        if (!atual || !atual.ativo) return toast('Esta locação não está mais ativa.', 'erro');
        if (fimAtual(atual) !== inicio) return toast('A locação foi alterada em outro lugar. Feche e abra de novo.', 'erro');
        if (obterDias() <= 0) return toast('A nova devolução precisa ser depois de ' + fmtData(inicio) + '.', 'erro');
        const ativosAgora = itensAtivosDe(atual).map(i => i.chave);
        const itens = valores.ler();
        if (itens.some(i => !ativosAgora.includes(i.chave))) return toast('Algum item foi devolvido enquanto isso. Feche e abra de novo.', 'erro');
        const semValor = valores.semValor();
        if (semValor.length) return toast(varios ? `Informe o valor de: ${semValor.map(i => i.nome).join(', ')}.` : 'Informe o valor do novo período.', 'erro');
        if (typeof conflitoReserva === 'function') {
            for (const it of itens) {
                if (it.qtd) {
                    const motivo = motivoFalta(livresEntre(it.produtoId, inicio, form.fim.value, { locacaoId }), it.qtd);
                    if (motivo) return toast(`${it.rotulo}: ${motivo}. Há outra reserva ou locação nesse período.`, 'erro');
                    continue;
                }
                const r = conflitoReserva(it.produtoId, inicio, form.fim.value);
                if (r) return toast(`${it.nome} está reservado a partir de ${fmtData(r.inicio)} (${r.clienteNome || 'outro cliente'}). Escolha uma data até ${fmtData(r.inicio)}.`, 'erro');
            }
        }

        const total = valores.total();
        const novo = {
            inicio,
            fim: form.fim.value,
            valor: total,
            valorDiario: arred(total / obterDias()),
            tipoPreco: valores.tipoPreco(),
            itens: {},
            criadoEm: Date.now()
        };
        itens.forEach(i => { novo.itens[i.chave] = i.valor; });
        const resumo = camposResumo([...periodosParaGravar(atual), novo]);
        const atualizacoes = prefixar('locacoes/' + locacaoId + '/', resumo);
        /* Grava so o periodo novo: os precos anteriores nao sao tocados */
        const gravados = toArray(atual.periodos).length;
        if (gravados) {
            delete atualizacoes['locacoes/' + locacaoId + '/periodos'];
            atualizacoes['locacoes/' + locacaoId + '/periodos/' + gravados] = novo;
        }
        if (!atual.itens) atualizacoes['locacoes/' + locacaoId + '/itens'] = itensParaGravar(atual);
        const novoTotal = totalDevido({ ...atual, ...resumo });
        adicionarEvento(atualizacoes, 'renovacao', atual, {
            valor: novo.valor,
            detalhe: `Preço ${resumo.periodos.length}: ${fmtData(novo.inicio)} → ${fmtData(novo.fim)}` +
                (varios ? ' · ' + itens.map(i => i.rotulo + (novo.tipoPreco === 'fechado' ? '' : ` (${dinheiro(i.valor)})`)).join(', ') : '') +
                ` · novo total ${dinheiro(novoTotal)}`
        });

        const ok = await salvarComBotao(form.querySelector('[type=submit]'), () => gravar(atualizacoes),
            `Renovada até ${fmtData(novo.fim)} · total ${dinheiro(novoTotal)}`);
        if (ok) modal.fechar();
    });
}

/* Desfaz a ultima renovacao (para corrigir um lancamento errado). */
async function removerUltimoPeriodo(locacaoId) {
    if (!exigirAdmin('remover períodos')) return;
    const loc = locacaoPorId(locacaoId);
    if (!loc || !loc.ativo) return;
    const periodos = periodosParaGravar(loc);
    if (periodos.length < 2) return toast('A locação precisa ter pelo menos um período.', 'erro');
    const ultimo = periodos[periodos.length - 1];
    if (!confirm(`Remover o Preço ${periodos.length} (${fmtData(ultimo.inicio)} → ${fmtData(ultimo.fim)}, ${dinheiro(ultimo.valor)})?\n\nA devolução prevista volta para ${fmtData(ultimo.inicio)}.`)) return;

    try {
        const atualizacoes = prefixar('locacoes/' + locacaoId + '/', camposResumo(periodos.slice(0, -1)));
        adicionarEvento(atualizacoes, 'renovacao_removida', loc, {
            valor: ultimo.valor,
            detalhe: `Removido Preço ${periodos.length}: ${fmtData(ultimo.inicio)} → ${fmtData(ultimo.fim)}`
        });
        await gravar(atualizacoes);
        toast('Período removido.', 'ok');
    } catch (err) {
        toast('Erro ao remover período: ' + err.message, 'erro');
    }
}

/* =========================================================
   Alertas do painel: vencidas e vencendo
   ========================================================= */

function mensagemAviso(loc) {
    const cliente = clientePorId(loc.clienteId);
    const primeiroNome = String(nomeClienteDe(loc)).split(' ')[0];
    const d = diasParaVencer(loc);
    const quando = d < 0 ? `venceu em ${fmtData(fimAtual(loc))}` : d === 0 ? 'vence hoje' : `vence em ${fmtData(fimAtual(loc))}`;
    const texto = `Olá ${primeiroNome}, tudo bem? A locação do equipamento ${nomeProdutoDe(loc)} ${quando}. Gostaria de renovar ou combinar a devolução?`;
    return cliente ? linkWhatsApp(cliente.telefone, texto) : '';
}

function renderAlertas(el, ativas) {
    const alertas = ativas
        .filter(l => diasParaVencer(l) <= DIAS_AVISO)
        .sort((a, b) => diasParaVencer(a) - diasParaVencer(b));

    if (!alertas.length) {
        el.innerHTML = '';
        return;
    }

    const vencidas = alertas.filter(l => diasParaVencer(l) < 0).length;
    const vencendo = alertas.length - vencidas;
    const partes = [];
    if (vencidas) partes.push(`${vencidas} ${plural(vencidas, 'vencida')}`);
    if (vencendo) partes.push(`${vencendo} ${plural(vencendo, 'vencendo', 'vencendo')} em até ${DIAS_AVISO} dias`);

    el.innerHTML = `
        <div class="alertas">
            <h3 class="secao-titulo" style="margin-top:0">Atenção · ${partes.join(' · ')}</h3>
            ${alertas.map(l => {
                const sit = situacaoDe(l);
                const saldo = saldoDe(l);
                const wpp = mensagemAviso(l);
                const busca = buscaPendente(l);
                const id = esc(l.id);
                return `
                    <div class="alerta-item ${sit.chave === 'vencida' ? 'perigo' : ''}">
                        <div class="alerta-texto" onclick="abrirDetalhesLocacao('${id}')">
                            <strong>${esc(nomeProdutoDe(l))} · ${esc(nomeClienteDe(l))}</strong>
                            <span>${badge(sit.texto, sit.classe)} Devolução prevista ${fmtData(fimAtual(l))}${saldo > 0 ? ` · a receber ${dinheiro(saldo)}` : ''} ${htmlAtraso(l)}</span>
                            <span class="bloco">${esc(localDe(l).endereco || 'Endereço não informado')}${busca ? ` · <span class="texto-info">busca marcada: ${esc(quandoTarefa(busca))}</span>` : ''}</span>
                            ${htmlUltimoContato(l)}
                        </div>
                        <div class="alerta-acoes">
                            ${wpp ? `<a class="btn btn-sm btn-ghost" href="${wpp}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
                            ${busca ? '' : `<button class="btn btn-sm btn-ghost" onclick="abrirTarefa('${id}', null, 'busca')">Marcar busca</button>`}
                            <button class="btn btn-sm" onclick="abrirRenovacao('${id}')">Renovar</button>
                            <button class="btn btn-sm btn-primary" onclick="abrirDevolucao('${id}')">Devolver</button>
                        </div>
                    </div>`;
            }).join('')}
        </div>`;
}
