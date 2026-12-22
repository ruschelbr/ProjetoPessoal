'use strict';

/* =========================================================
   Manutencao de equipamentos
   produtos/{id}/manutencao   = { id, inicio, motivo, responsavel, origem } enquanto estiver em manutencao
   produtos/{id}/manutencoes  = historico { id: { inicio, fim, motivo, servico, custo, responsavel, finalizadoPor } }
   Equipamento em manutencao nao aparece como livre para locar.
   ========================================================= */

function emManutencao(p) {
    return !!(p && p.manutencao);
}

function manutencoesDe(p) {
    return toArray(p && p.manutencoes).sort((a, b) => String(b.inicio || '').localeCompare(String(a.inicio || '')));
}

/* Evento do historico ligado a um equipamento (sem locacao). */
function adicionarEventoProduto(atualizacoes, tipo, produto, extras) {
    if (logBloqueado) return null;
    const id = novoId();
    const evento = {
        id,
        tipo,
        data: hojeISO(),
        registradoEm: Date.now(),
        responsavel: operadorAtual(),
        produtoId: produto.id,
        produtoNome: produto.nome + (produto.serie ? ' · ' + produto.serie : '')
    };
    Object.keys(extras || {}).forEach(k => {
        if (extras[k] !== undefined && extras[k] !== null && extras[k] !== '') evento[k] = extras[k];
    });
    atualizacoes['eventos/' + id] = evento;
    return evento;
}

/* Coloca os campos de "entrar em manutencao" no objeto de gravacao. */
function camposEntrarManutencao(atualizacoes, produto, motivo, extras) {
    extras = extras || {};
    const id = novoId();
    const registro = {
        id,
        inicio: extras.data || hojeISO(),
        motivo: motivo || '',
        responsavel: operadorAtual(),
        origem: extras.origem || '',
        locacaoId: extras.locacaoId || null
    };
    atualizacoes['produtos/' + produto.id + '/manutencao'] = registro;
    atualizacoes['produtos/' + produto.id + '/manutencoes/' + id] = { ...registro, fim: null };
    adicionarEventoProduto(atualizacoes, 'manutencao', produto, {
        data: registro.inicio,
        locacaoId: extras.locacaoId,
        clienteNome: extras.clienteNome,
        detalhe: 'Enviado para manutenção' + (motivo ? ': ' + motivo : '')
    });
    return atualizacoes;
}

function abrirEnviarManutencao(produtoId) {
    const p = produtoPorId(produtoId);
    if (!p) return;
    if (emManutencao(p)) return toast('Este equipamento já está em manutenção.', 'alerta');
    if (locacaoAtivaDoProduto(p.id)) return toast('O equipamento está locado. Registre a devolução primeiro.', 'erro');
    const reserva = typeof proximaReservaDo === 'function' ? proximaReservaDo(p.id) : null;

    const modal = abrirModal({
        titulo: 'Enviar para manutenção',
        tamanho: 'sm',
        corpo: `
            <form class="form" novalidate>
                <p><strong>${esc(p.nome)}</strong> <span class="muted">· Série ${esc(p.serie)}</span></p>
                ${reserva ? `<p class="hint texto-alerta">Atenção: reservado para ${esc(nomeClienteDe(reserva))} a partir de ${fmtData(reserva.inicio)}.</p>` : ''}
                <div class="field">
                    <label>Motivo / defeito *</label>
                    <input type="text" name="motivo" placeholder="Ex: tela trincada, não liga, limpeza..." required>
                </div>
                <div class="field">
                    <label>Data</label>
                    <input type="date" name="data" value="${hojeISO()}">
                </div>
                <div class="form-actions">
                    <button type="button" class="btn btn-ghost" data-fechar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">Enviar para manutenção</button>
                </div>
            </form>`
    });
    const form = modal.corpo.querySelector('form');
    form.motivo.focus();
    form.addEventListener('submit', async e => {
        e.preventDefault();
        const motivo = form.motivo.value.trim();
        if (!motivo) return toast('Informe o motivo.', 'erro');
        const atual = produtoPorId(produtoId);
        if (!atual || emManutencao(atual)) return toast('Este equipamento já está em manutenção.', 'erro');
        if (locacaoAtivaDoProduto(produtoId)) return toast('O equipamento está locado.', 'erro');
        if (form.data.value > hojeISO()) return toast('A data não pode ser no futuro.', 'erro');
        const atualizacoes = camposEntrarManutencao({}, atual, motivo, { data: form.data.value || hojeISO() });
        const ok = await salvarComBotao(form.querySelector('[type=submit]'), () => gravar(atualizacoes), 'Equipamento em manutenção.');
        if (ok) modal.fechar();
    });
}

function abrirFinalizarManutencao(produtoId) {
    const p = produtoPorId(produtoId);
    if (!p || !emManutencao(p)) return;
    const m = p.manutencao;

    const modal = abrirModal({
        titulo: 'Finalizar manutenção',
        tamanho: 'sm',
        corpo: `
            <form class="form" novalidate>
                <p><strong>${esc(p.nome)}</strong> <span class="muted">· desde ${fmtData(m.inicio)}${m.motivo ? ' · ' + esc(m.motivo) : ''}</span></p>
                <div class="field">
                    <label>O que foi feito</label>
                    <input type="text" name="servico" placeholder="Ex: troca da tela, limpeza interna...">
                </div>
                <div class="form-grid">
                    <div class="field">
                        <label>Custo (R$)</label>
                        <input type="number" name="custo" step="0.01" min="0" inputmode="decimal" placeholder="Opcional">
                    </div>
                    <div class="field">
                        <label>Data</label>
                        <input type="date" name="data" value="${hojeISO()}">
                    </div>
                </div>
                <div class="form-actions">
                    <button type="button" class="btn btn-ghost" data-fechar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">Equipamento pronto</button>
                </div>
            </form>`
    });
    const form = modal.corpo.querySelector('form');
    form.addEventListener('submit', async e => {
        e.preventDefault();
        const atual = produtoPorId(produtoId);
        if (!atual || !emManutencao(atual)) return toast('A manutenção já foi finalizada.', 'erro');
        const data = form.data.value || hojeISO();
        if (data > hojeISO()) return toast('A data não pode ser no futuro.', 'erro');
        if (String(data) < String(atual.manutencao.inicio)) return toast('A data não pode ser antes do início da manutenção.', 'erro');
        const custo = form.custo.value === '' ? 0 : arred(form.custo.value);
        if (form.custo.value !== '' && !(custo >= 0)) return toast('Custo inválido.', 'erro');
        const servico = form.servico.value.trim();
        const mid = atual.manutencao.id || novoId();
        const base = 'produtos/' + produtoId + '/';

        const atualizacoes = {
            [base + 'manutencao']: null,
            [base + 'manutencoes/' + mid]: {
                ...atual.manutencao,
                id: mid,
                fim: data,
                servico,
                custo,
                finalizadoPor: operadorAtual()
            }
        };
        const dias = diasEntre(atual.manutencao.inicio, data);
        adicionarEventoProduto(atualizacoes, 'manutencao_fim', atual, {
            data,
            valor: custo > 0 ? custo : undefined,
            detalhe: `Manutenção finalizada (${dias} ${plural(dias, 'dia')})` + (servico ? ': ' + servico : '') + (atual.manutencao.motivo ? ' · motivo: ' + atual.manutencao.motivo : '')
        });
        const ok = await salvarComBotao(form.querySelector('[type=submit]'), () => gravar(atualizacoes), 'Equipamento disponível novamente!');
        if (ok) modal.fechar();
    });
}

/* Secao do detalhe do equipamento */
function htmlManutencaoProduto(p) {
    const lista = manutencoesDe(p).filter(m => m.fim);
    const custoTotal = arred(lista.reduce((s, m) => s + (Number(m.custo) || 0), 0));
    let html = '';
    if (emManutencao(p)) {
        const dias = diasEntre(p.manutencao.inicio, hojeISO());
        html += `
            <div class="alerta-item">
                <div class="alerta-texto">
                    <strong>Em manutenção desde ${fmtData(p.manutencao.inicio)} (${dias} ${plural(dias, 'dia')})</strong>
                    <span>${esc(p.manutencao.motivo || 'Sem motivo informado')}${p.manutencao.responsavel ? ' · enviado por ' + esc(p.manutencao.responsavel) : ''}</span>
                </div>
                <div class="alerta-acoes">
                    <button class="btn btn-sm btn-primary" onclick="abrirFinalizarManutencao('${esc(p.id)}')">Finalizar</button>
                </div>
            </div>`;
    }
    if (lista.length) {
        html += `<h3 class="secao-titulo">Manutenções anteriores (${lista.length})${custoTotal > 0 ? ' · ' + dinheiro(custoTotal) : ''}</h3>`;
        html += '<div class="periodos">' + lista.slice(0, 10).map(m => `
            <div class="periodo">
                <span class="periodo-num">${fmtDataCurta(m.inicio)}</span>
                <span class="periodo-datas">${esc(m.motivo || '—')}${m.servico ? ` <small class="muted">· ${esc(m.servico)}</small>` : ''} <small class="muted">· até ${fmtData(m.fim)}</small></span>
                <strong class="periodo-valor">${Number(m.custo) > 0 ? dinheiro(m.custo) : ''}</strong>
            </div>`).join('') + '</div>';
    }
    return html;
}

/* =========================================================
   Na devolucao: enviar itens com dano direto para manutencao
   ========================================================= */

function montarManutencaoNaDevolucao(container, loc, form, obterChaves) {
    const itens = itensDe(loc);
    const marcados = {};   /* chave -> true/false escolhido pelo usuario */

    function render() {
        const chaves = obterChaves();
        const comDano = itens.filter(i => chaves.includes(i.chave) && form['cond_' + i.chave] && form['cond_' + i.chave].value !== 'Perfeito');
        if (!comDano.length) {
            container.innerHTML = '';
            return;
        }
        container.innerHTML = `
            <div class="entrega-box">
                ${comDano.map(i => {
                    const cond = form['cond_' + i.chave].value;
                    const marcado = marcados[i.chave] !== undefined ? marcados[i.chave] : cond === 'Danificado';
                    return `<label class="check"><input type="checkbox" data-manut="${esc(i.chave)}"${marcado ? ' checked' : ''}> Enviar ${esc(nomeItem(i))} para manutenção <small class="muted">(${esc(cond)})</small></label>`;
                }).join('')}
                <div class="field" style="margin:8px 0 0">
                    <label>Defeito / motivo</label>
                    <input type="text" name="motivoManutencao" placeholder="Ex: tela trincada" value="${esc(container.dataset.motivo || '')}">
                </div>
            </div>`;
    }

    container.addEventListener('change', e => {
        const ch = e.target.dataset && e.target.dataset.manut;
        if (ch) marcados[ch] = e.target.checked;
    });
    container.addEventListener('input', e => {
        if (e.target.name === 'motivoManutencao') container.dataset.motivo = e.target.value;
    });
    render();

    return {
        atualizar: render,
        selecionados() {
            return [...container.querySelectorAll('[data-manut]:checked')].map(c => c.dataset.manut);
        },
        motivo(chave) {
            const digitado = (container.dataset.motivo || '').trim();
            const cond = form['cond_' + chave] ? form['cond_' + chave].value : '';
            return digitado || ('Devolvido com ' + cond.toLowerCase());
        }
    };
}
