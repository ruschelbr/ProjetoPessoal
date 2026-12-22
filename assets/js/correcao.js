'use strict';

/* =========================================================
   Corrigir ou cancelar uma locacao lancada errada (somente administrador)
   locacao.cancelada = { motivo, por, em, retido } -> nao conta mais nos totais
   ========================================================= */

function abrirCorrecao(locacaoId) {
    if (!exigirAdmin('corrigir locações')) return;
    const loc = locacaoPorId(locacaoId);
    if (!loc) return;
    if (loc.cancelada) return toast('Esta locação foi cancelada.', 'erro');
    const itens = itensDe(loc);
    const periodos = periodosParaGravar(loc);
    const retrato = l => JSON.stringify([periodosParaGravar(l), itensDe(l), l.clienteId, l.ativo]);
    const original = retrato(loc);
    const clientes = [...dados.clientes].sort((a, b) => normalizar(a.nome).localeCompare(normalizar(b.nome)));
    const itensDoPeriodo = p => p.itens ? itens.filter(i => p.itens[i.chave] !== undefined) : itens;

    const modal = abrirModal({
        titulo: 'Corrigir locação',
        corpo: `
            <form class="form" novalidate>
                <p class="hint hint-solto">Use para arrumar algo digitado errado. A correção fica no histórico. Para trocar o equipamento, cancele esta locação e faça outra.</p>
                <div class="field">
                    <label>Cliente *</label>
                    <select name="clienteId">
                        ${clientePorId(loc.clienteId) ? '' : `<option value="${esc(loc.clienteId || '')}" selected>${esc(nomeClienteDe(loc))}</option>`}
                        ${clientes.map(c => `<option value="${esc(c.id)}"${c.id === loc.clienteId ? ' selected' : ''}>${esc(c.nome)}</option>`).join('')}
                    </select>
                </div>
                ${periodos.map((p, n) => `
                    <h3 class="secao-titulo">Preço ${n + 1}</h3>
                    <div class="form-grid">
                        <div class="field">
                            <label>Início${n ? '' : ' *'}</label>
                            <input type="date" name="inicio_${n}" value="${esc(p.inicio || '')}"${n ? ' readonly' : ''}>
                        </div>
                        <div class="field">
                            <label>Devolução prevista *</label>
                            <input type="date" name="fim_${n}" value="${esc(p.fim || '')}">
                        </div>
                        ${itensDoPeriodo(p).map(i => `
                            <div class="field">
                                <label>${itens.length > 1 ? esc(nomeItem(i)) : 'Valor do período'} (R$) *</label>
                                <input type="number" name="valor_${n}_${esc(i.chave)}" step="0.01" min="0" inputmode="decimal" value="${valorItemNoPeriodo(p, i.chave, loc).toFixed(2)}">
                            </div>`).join('')}
                    </div>`).join('')}
                <div class="field">
                    <label>Observações da locação</label>
                    <textarea name="observacoes" rows="2">${esc(loc.observacoes || '')}</textarea>
                </div>
                <div class="field">
                    <label>Motivo da correção *</label>
                    <input type="text" name="motivo" placeholder="Ex: digitei o valor errado">
                </div>
                <p class="hint" data-resumo></p>
                <div class="form-actions">
                    <button type="button" class="btn btn-ghost" data-fechar>Voltar</button>
                    <button type="submit" class="btn btn-primary">Salvar correção</button>
                </div>
            </form>`
    });
    const form = modal.corpo.querySelector('form');

    function lerPeriodos() {
        return periodos.map((p, n) => {
            const inicio = form['inicio_' + n].value;
            const fim = form['fim_' + n].value;
            const valores = {};
            itensDoPeriodo(p).forEach(i => { valores[i.chave] = arred(form['valor_' + n + '_' + i.chave].value); });
            const valor = arred(Object.values(valores).reduce((s, v) => s + v, 0));
            const dias = diasEntre(inicio, fim);
            return { ...p, inicio, fim, itens: valores, valor, valorDiario: dias > 0 ? arred(valor / dias) : valor };
        });
    }
    function corrigida(l, novos) {
        return { ...l, ...camposResumo(novos), ...ajusteAntigo(l) };
    }
    function atualizar() {
        /* Cada periodo comeca onde o anterior termina */
        periodos.forEach((p, n) => { if (n) form['inicio_' + n].value = form['fim_' + (n - 1)].value; });
        const total = totalDevido(corrigida(loc, lerPeriodos()));
        const saldo = arred(total - totalPago(loc));
        form.querySelector('[data-resumo]').innerHTML = `Total: ${dinheiro(totalDevido(loc))} → <strong>${dinheiro(total)}</strong> · ` +
            (saldo < 0 ? `crédito do cliente ${dinheiro(-saldo)}` : `a receber ${dinheiro(saldo)}`);
    }
    form.addEventListener('input', atualizar);
    atualizar();

    form.addEventListener('submit', async e => {
        e.preventDefault();
        const atual = locacaoPorId(locacaoId);
        if (!atual || atual.cancelada || retrato(atual) !== original) return toast('A locação foi alterada em outro lugar. Feche e abra de novo.', 'erro');
        const novos = lerPeriodos();
        for (let n = 0; n < novos.length; n++) {
            const p = novos[n];
            if (!p.inicio || !p.fim) return toast(`Preço ${n + 1}: informe as datas.`, 'erro');
            if (diasEntre(p.inicio, p.fim) <= 0) return toast(`Preço ${n + 1}: a devolução precisa ser depois do início.`, 'erro');
            if (Object.values(p.itens).some(v => !(v > 0))) return toast(`Preço ${n + 1}: informe todos os valores.`, 'erro');
        }
        const inicio = novos[0].inicio;
        const fim = novos[novos.length - 1].fim;
        const primeiraDev = devolucoesDe(atual)[0];
        if (primeiraDev && inicio > primeiraDev.data) return toast(`O início não pode ser depois da devolução de ${fmtData(primeiraDev.data)}.`, 'erro');
        if (atual.ativo && (inicio !== inicioDe(atual) || fim !== fimAtual(atual))) {
            for (const i of itensAtivosDe(atual)) {
                const r = conflitoReserva(i.produtoId, inicio, fim);
                if (r) return toast(`${nomeItem(i)} está reservado a partir de ${fmtData(r.inicio)} (${nomeClienteDe(r)}).`, 'erro');
            }
        }
        const nova = corrigida(atual, novos);
        if (totalDevido(nova) < 0) return toast('O desconto da devolução ficaria maior que o valor da locação.', 'erro');
        const motivo = form.motivo.value.trim();
        if (!motivo) return toast('Informe o motivo da correção.', 'erro');

        /* O que mudou, para o historico */
        const mudou = [];
        const base = 'locacoes/' + locacaoId + '/';
        const atualizacoes = {};
        const clienteId = form.clienteId.value;
        if (clienteId !== String(atual.clienteId || '')) {
            const novo = clientePorId(clienteId);
            if (!novo) return toast('Selecione o cliente.', 'erro');
            if (!confirmarCliente(novo)) return;
            mudou.push(`cliente: ${nomeClienteDe(atual)} → ${novo.nome}`);
            atualizacoes[base + 'clienteId'] = novo.id;
            atualizacoes[base + 'clienteNome'] = novo.nome;
            /* Se o equipamento estava no endereco do cliente errado, passa para o do certo */
            const enderecoAntigo = (clientePorId(atual.clienteId) || {}).endereco || '';
            if (atual.localUso && atual.localUso.endereco === enderecoAntigo && novo.endereco) {
                atualizacoes[base + 'localUso/endereco'] = novo.endereco;
                mudou.push('endereço: ' + novo.endereco);
            }
            if (novo.endereco) tarefasDe(atual).filter(t => t.status === 'pendente' && t.endereco === enderecoAntigo)
                .forEach(t => { atualizacoes[base + 'agenda/' + t.id + '/endereco'] = novo.endereco; });
        }
        let mudouPeriodo = false;
        novos.forEach((p, n) => {
            const a = periodos[n];
            const nome = novos.length > 1 ? `Preço ${n + 1} ` : '';
            if (a.inicio !== p.inicio || a.fim !== p.fim) {
                mudouPeriodo = true;
                mudou.push(`${nome}datas: ${fmtData(a.inicio)} → ${fmtData(a.fim)} para ${fmtData(p.inicio)} → ${fmtData(p.fim)}`);
            }
            itensDoPeriodo(a).forEach(i => {
                const antes = valorItemNoPeriodo(a, i.chave, atual);
                if (antes === p.itens[i.chave]) return;
                mudouPeriodo = true;
                mudou.push(`${nome}valor${itens.length > 1 ? ' de ' + nomeItem(i) : ''}: ${dinheiro(antes)} → ${dinheiro(p.itens[i.chave])}`);
            });
        });
        if (mudouPeriodo) {
            Object.assign(atualizacoes, prefixar(base, { ...camposResumo(novos), ...ajusteAntigo(atual) }));
            if (!atual.ativo) atualizacoes[base + 'valorFinal'] = totalDevido(nova);
        }
        const observacoes = form.observacoes.value.trim();
        if (observacoes !== (atual.observacoes || '')) {
            atualizacoes[base + 'observacoes'] = observacoes;
            mudou.push('observações');
        }
        if (!mudou.length) return toast('Nada foi mudado.', 'alerta');
        adicionarEvento(atualizacoes, 'locacao_corrigida', { ...atual, clienteId }, { detalhe: mudou.join(' · ') + ' · Motivo: ' + motivo });
        const ok = await salvarComBotao(form.querySelector('[type=submit]'), () => gravar(atualizacoes), 'Locação corrigida!');
        if (ok) modal.fechar();
    });
}

/* Locacoes bem antigas guardavam a multa dentro do valor final: ao gravar os
   periodos, a multa precisa ser gravada a parte para nao se perder. */
function ajusteAntigo(loc) {
    if (loc.ativo || loc.periodos || loc.devolucoes) return {};
    const d = devolucoesDe(loc)[0];
    return d ? { ajuste: arred(d.ajuste), ajusteMotivo: d.ajusteMotivo || '' } : {};
}

function abrirCancelarLocacao(locacaoId) {
    if (!exigirAdmin('cancelar locações')) return;
    const loc = locacaoPorId(locacaoId);
    if (!loc || !loc.ativo) return toast('Só é possível cancelar locações ativas.', 'erro');
    if (devolucoesDe(loc).length) return toast('Já houve devolução de itens. Use "Devolver itens" para encerrar.', 'erro');
    const pago = totalPago(loc);
    const modal = abrirModal({
        titulo: 'Cancelar locação',
        tamanho: 'sm',
        corpo: `
            <form class="form" novalidate>
                <p><strong>${esc(nomeClienteDe(loc))}</strong> <span class="muted">· ${esc(nomeProdutoDe(loc))}</span></p>
                <p class="hint hint-solto">Use quando a locação foi lançada por engano ou o cliente desistiu. Os equipamentos ficam livres e nada é cobrado. Se o cliente usou o equipamento, use Devolver.</p>
                <div class="field">
                    <label>Motivo *</label>
                    <input type="text" name="motivo" placeholder="Ex: cliente desistiu" autofocus>
                </div>
                ${pago > 0 ? `
                <div class="field">
                    <label>Já recebido: ${dinheiro(pago)} *</label>
                    <select name="destino">
                        <option value="">O que foi feito com o dinheiro?</option>
                        <option value="devolvido">Já devolvi ao cliente</option>
                        <option value="devolver">Ainda vou devolver</option>
                        <option value="retido">Fica com a empresa</option>
                    </select>
                </div>
                <div class="field" data-forma hidden>
                    <label>Como foi devolvido</label>
                    <select name="forma">${opcoesSelect(FORMAS_PAGAMENTO, 'Pix')}</select>
                </div>` : ''}
                <div class="form-actions">
                    <button type="button" class="btn btn-ghost" data-fechar>Voltar</button>
                    <button type="submit" class="btn btn-primary">Confirmar cancelamento</button>
                </div>
            </form>`
    });
    const form = modal.corpo.querySelector('form');
    if (form.destino) form.destino.addEventListener('change', () => {
        form.querySelector('[data-forma]').hidden = form.destino.value !== 'devolvido';
    });
    form.addEventListener('submit', async e => {
        e.preventDefault();
        const atual = locacaoPorId(locacaoId);
        if (!atual || !atual.ativo || devolucoesDe(atual).length || totalPago(atual) !== pago) {
            return toast('A locação foi alterada em outro lugar. Feche e abra de novo.', 'erro');
        }
        const motivo = form.motivo.value.trim();
        const destino = form.destino ? form.destino.value : '';
        if (!motivo) return toast('Informe o motivo.', 'erro');
        if (form.destino && !destino) return toast('Diga o que foi feito com o dinheiro.', 'erro');

        const base = 'locacoes/' + locacaoId + '/';
        const cancelada = { motivo, por: operadorAtual(), em: Date.now(), retido: destino === 'retido' };
        const atualizacoes = {
            [base + 'ativo']: false,
            [base + 'cancelada']: cancelada,
            [base + 'valorFinal']: destino === 'retido' ? pago : 0
        };
        itensDe(atual).forEach(i => {
            const p = produtoPorId(i.produtoId);
            if (!p || (p.locacaoId && p.locacaoId !== locacaoId)) return;
            atualizacoes['produtos/' + p.id + '/disponivel'] = true;
            atualizacoes['produtos/' + p.id + '/locacaoId'] = null;
        });
        tarefasDe(atual).filter(t => t.status === 'pendente').forEach(t => fecharTarefa(atualizacoes, locacaoId, t, 'cancelado'));
        const textoDinheiro = { devolvido: 'devolvido ao cliente', devolver: 'a devolver', retido: 'ficou com a empresa' }[destino];
        adicionarEvento(atualizacoes, 'locacao_cancelada', atual, {
            detalhe: `Era ${dinheiro(totalDevido(atual))} · Motivo: ${motivo}${textoDinheiro ? ` · ${dinheiro(pago)} ${textoDinheiro}` : ''}`
        });
        if (destino === 'devolvido') {
            adicionarEstorno(atualizacoes, 'locacoes', atual, { valor: pago, data: hojeISO(), forma: form.forma.value, observacao: 'Locação cancelada' });
        }
        const ok = await salvarComBotao(form.querySelector('[type=submit]'), () => gravar(atualizacoes), 'Locação cancelada.');
        if (ok) modal.fechar();
    });
}

async function reterValorCancelada(locacaoId) {
    if (!exigirAdmin('decidir o destino do valor')) return;
    const loc = locacaoPorId(locacaoId);
    if (!loc || !loc.cancelada) return;
    if (!confirm(`Confirmar que ${dinheiro(totalPago(loc))} ficou com a empresa e não será devolvido?`)) return;
    try {
        await gravar({
            ['locacoes/' + locacaoId + '/cancelada/retido']: true,
            ['locacoes/' + locacaoId + '/valorFinal']: totalPago(loc)
        });
        toast('Registrado.', 'ok');
    } catch (err) {
        toast('Erro ao salvar: ' + err.message, 'erro');
    }
}

/* =========================================================
   Valor estimado do atraso (nao entra no total ate a devolucao)
   ========================================================= */

/* Atraso ate uma data, pela diaria do ultimo periodo. */
function calcularAtraso(loc, data, chaves) {
    const dias = diasEntre(fimAtual(loc), data);
    const ult = periodosDe(loc).slice(-1)[0];
    const varios = itensDe(loc).length > 1;
    const valor = valorPeriodoDosItens(ult, loc, varios ? chaves : null);
    const diaria = arred(varios || !ult.valorDiario ? valor / Math.max(1, diasEntre(ult.inicio, ult.fim)) : ult.valorDiario);
    return { dias: Math.max(0, dias), diaria, valor: dias > 0 ? arred(diaria * dias) : 0 };
}

/* Atraso de hoje, so dos itens que ainda estao com o cliente. */
function atrasoDe(loc) {
    if (!loc.ativo) return { dias: 0, diaria: 0, valor: 0 };
    return calcularAtraso(loc, hojeISO(), itensAtivosDe(loc).map(i => i.chave));
}

function htmlAtraso(loc) {
    const a = atrasoDe(loc);
    return a.valor > 0 ? `<span class="texto-perigo">+ ${dinheiro(a.valor)} de atraso</span>` : '';
}
