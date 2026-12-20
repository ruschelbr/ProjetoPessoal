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
                ${htmlCamposValor()}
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
    const valores = ligarCamposValor(form, obterDias);

    function atualizar() {
        const dias = obterDias();
        const v = valores.ler();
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
            : `Período de ${dias} ${plural(dias, 'dia')}.`;
    }

    const aoMudarDatas = () => { valores.recalcular(); atualizar(); };
    form.fim.addEventListener('change', aoMudarDatas);
    form.valorTotal.addEventListener('input', atualizar);
    form.valorDiaria.addEventListener('input', atualizar);
    ligarAtalhosPrazo(form, () => inicio, form.fim, aoMudarDatas);
    atualizar();

    form.addEventListener('submit', async e => {
        e.preventDefault();
        const atual = locacaoPorId(locacaoId);
        if (!atual || !atual.ativo) return toast('Esta locação não está mais ativa.', 'erro');
        if (fimAtual(atual) !== inicio) return toast('A locação foi alterada em outro lugar. Feche e abra de novo.', 'erro');
        if (obterDias() <= 0) return toast('A nova devolução precisa ser depois de ' + fmtData(inicio) + '.', 'erro');
        const v = valores.ler();
        if (!(v.valor > 0)) return toast('Informe o valor do novo período.', 'erro');

        const novo = {
            inicio,
            fim: form.fim.value,
            valor: v.valor,
            valorDiario: v.valorDiario,
            tipoPreco: v.tipoPreco,
            criadoEm: Date.now()
        };
        const resumo = camposResumo([...periodosParaGravar(atual), novo]);
        const atualizacoes = prefixar('locacoes/' + locacaoId + '/', resumo);
        adicionarEvento(atualizacoes, 'renovacao', atual, {
            valor: novo.valor,
            detalhe: `Preço ${resumo.periodos.length}: ${fmtData(novo.inicio)} → ${fmtData(novo.fim)} · novo total ${dinheiro(resumo.valorTotal + taxaEntregaDe(atual))}`
        });

        const ok = await salvarComBotao(form.querySelector('[type=submit]'), () => gravar(atualizacoes),
            `Renovada até ${fmtData(novo.fim)} · total ${dinheiro(resumo.valorTotal + taxaEntregaDe(atual))}`);
        if (ok) modal.fechar();
    });
}

/* Desfaz a ultima renovacao (para corrigir um lancamento errado). */
async function removerUltimoPeriodo(locacaoId) {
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
                const id = esc(l.id);
                return `
                    <div class="alerta-item ${sit.chave === 'vencida' ? 'perigo' : ''}">
                        <div class="alerta-texto" onclick="abrirDetalhesLocacao('${id}')">
                            <strong>${esc(nomeProdutoDe(l))} · ${esc(nomeClienteDe(l))}</strong>
                            <span>${badge(sit.texto, sit.classe)} Devolução prevista ${fmtData(fimAtual(l))}${saldo > 0 ? ` · a receber ${dinheiro(saldo)}` : ''}</span>
                        </div>
                        <div class="alerta-acoes">
                            ${wpp ? `<a class="btn btn-sm btn-ghost" href="${wpp}" target="_blank" rel="noopener">Avisar no WhatsApp</a>` : ''}
                            <button class="btn btn-sm" onclick="abrirRenovacao('${id}')">Renovar</button>
                            <button class="btn btn-sm btn-primary" onclick="abrirDevolucao('${id}')">Devolver</button>
                        </div>
                    </div>`;
            }).join('')}
        </div>`;
}
