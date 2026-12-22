'use strict';

/* =========================================================
   Agenda de entregas e buscas
   locacoes/{id}/agenda/{tarefaId}   = { id, tipo: entrega|busca, data, hora, endereco, responsavel,
                                         observacao, status: pendente|feito|cancelado, criadoEm, criadoPor }
   locacoes/{id}/contatos/{contatoId} = { id, data, texto, promessa, por, criadoEm }
   ========================================================= */

const TIPOS_TAREFA = {
    entrega: { texto: 'Entrega', classe: 'info' },
    busca: { texto: 'Busca', classe: 'alerta' }
};
const filtrosAgenda = { visao: 'pendente' };

function tarefasDe(loc) {
    return toArray(loc.agenda).sort(ordemTarefa);
}

function ordemTarefa(a, b) {
    return (String(a.data) + (a.hora || '99')).localeCompare(String(b.data) + (b.hora || '99'));
}

function buscaPendente(loc) {
    return tarefasDe(loc).find(t => t.tipo === 'busca' && t.status === 'pendente') || null;
}

/* Todas as tarefas, com a locacao junto. */
function todasTarefas(status) {
    const lista = [];
    dados.locacoes.forEach(loc => tarefasDe(loc).forEach(t => { if (t.status === status) lista.push({ loc, t }); }));
    return lista.sort((a, b) => ordemTarefa(a.t, b.t));
}

/* Locacoes vencidas ou vencendo que ainda nao tem busca marcada. */
function semBuscaMarcada() {
    return locacoesAtivasOrdenadas().filter(l => diasParaVencer(l) <= DIAS_AVISO && !buscaPendente(l));
}

function quandoTarefa(t) {
    const d = diasEntre(hojeISO(), t.data);
    const dia = d === 0 ? 'Hoje' : d === 1 ? 'Amanhã' : fmtData(t.data);
    return dia + (t.hora ? ' às ' + t.hora : '');
}

function badgeAtraso(t) {
    const d = -diasEntre(hojeISO(), t.data);
    return d > 0 ? badge(`Atrasada ${d} ${plural(d, 'dia')}`, 'perigo') : '';
}

function linkAvisoTarefa(loc, t) {
    const c = clientePorId(loc.clienteId);
    if (!c) return '';
    const d = diasEntre(hojeISO(), t.data);
    const dia = d === 0 ? 'hoje' : d === 1 ? 'amanhã' : 'no dia ' + fmtData(t.data);
    const acao = t.tipo === 'busca' ? 'a retirada' : 'a entrega';
    /* Tarefa atrasada: a data ja passou, entao a mensagem pede uma nova */
    const texto = d < 0
        ? `Olá ${String(c.nome).split(' ')[0]}, tudo bem? Precisamos combinar ${acao} do equipamento ${nomeProdutoDe(loc)}, que estava marcada para ${fmtData(t.data)}. Qual o melhor horário?`
        : `Olá ${String(c.nome).split(' ')[0]}, tudo bem? Confirmando ${acao} do equipamento ${nomeProdutoDe(loc)} ${dia}${t.hora ? ' às ' + t.hora : ''}${t.endereco ? ', no endereço ' + t.endereco : ''}. Podemos confirmar?`;
    return linkWhatsApp(c.telefone, texto);
}

/* Um item da agenda (usado na aba, no painel e na locacao). */
function htmlTarefa(loc, t, opcoes) {
    const tipo = TIPOS_TAREFA[t.tipo] || TIPOS_TAREFA.entrega;
    const l = esc(loc.id);
    const id = esc(t.id);
    const pendente = t.status === 'pendente';
    const wpp = pendente ? linkAvisoTarefa(loc, t) : '';
    const nomes = opcoes && opcoes.naLocacao ? '' : `${esc(nomeProdutoDe(loc))} · ${esc(nomeClienteDe(loc))}`;
    const equipe = [t.responsavel ? 'Quem vai: ' + esc(t.responsavel) : '', t.observacao ? esc(t.observacao) : ''].filter(Boolean).join(' · ');
    return `
        <div class="alerta-item ${!pendente ? 'feita' : diasEntre(hojeISO(), t.data) < 0 ? 'perigo' : ''}">
            <div class="alerta-texto" ${nomes ? `onclick="abrirDetalhesLocacao('${l}')"` : ''}>
                <strong>${badge(tipo.texto, tipo.classe)} ${quandoTarefa(t)}${nomes ? ' · ' + nomes : ''}</strong>
                <span class="bloco">${pendente ? badgeAtraso(t) + ' ' : ''}${esc(t.endereco || 'Sem endereço')} <span onclick="event.stopPropagation()">${htmlLinkMapa(t.endereco)}</span></span>
                ${equipe ? `<span class="bloco">${equipe}</span>` : ''}
                ${!pendente ? `<span class="bloco">${t.status === 'feito' ? 'Feita' : 'Cancelada'}${t.fechadoPor ? ' por ' + esc(t.fechadoPor) : ''}${t.fechadoEm ? ' em ' + fmtData(isoDe(new Date(t.fechadoEm))) : ''}</span>` : ''}
            </div>
            ${pendente ? `
            <div class="alerta-acoes">
                ${wpp ? `<a class="btn btn-sm btn-ghost" href="${esc(wpp)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
                <button type="button" class="btn btn-sm" onclick="abrirTarefa('${l}','${id}')">Alterar</button>
                <button type="button" class="btn btn-sm btn-primary" onclick="concluirTarefa('${l}','${id}')">${t.tipo === 'busca' ? 'Buscado' : 'Entregue'}</button>
            </div>` : ''}
        </div>`;
}

/* =========================================================
   Aba Agenda
   ========================================================= */

function renderAgenda() {
    const el = document.getElementById('listaAgenda');
    const chipsEl = document.getElementById('filtroAgenda');
    if (!el) return;
    if (!dadosProntos()) {
        el.innerHTML = skeletonLinhas(4);
        return;
    }
    const pendentes = todasTarefas('pendente');
    chipsEl.innerHTML = [['pendente', 'A fazer', pendentes.length], ['feito', 'Feitas', todasTarefas('feito').length]]
        .map(([v, t, n]) => `<button class="chip${filtrosAgenda.visao === v ? ' active' : ''}" onclick="filtrosAgenda.visao='${v}'; renderAgenda()">${t} <small>${n}</small></button>`).join('');

    const termo = normalizar(document.getElementById('buscaAgenda').value);
    const casa = (loc, t) => !termo || normalizar([nomeClienteDe(loc), textoItensDe(loc), t ? t.endereco : localDe(loc).endereco, t ? t.responsavel : ''].join(' ')).includes(termo);

    if (filtrosAgenda.visao === 'feito') {
        const feitas = todasTarefas('feito').filter(x => casa(x.loc, x.t)).sort((a, b) => (b.t.fechadoEm || 0) - (a.t.fechadoEm || 0));
        el.innerHTML = feitas.length ? feitas.slice(0, 100).map(x => htmlTarefa(x.loc, x.t)).join('') : vazio('Nenhuma entrega ou busca feita ainda.');
        return;
    }

    const hoje = hojeISO();
    const amanha = somarDias(hoje, 1);
    const visiveis = pendentes.filter(x => casa(x.loc, x.t));
    const semBusca = semBuscaMarcada().filter(l => casa(l));
    let html = '';
    [
        ['Atrasadas', x => x.t.data < hoje],
        ['Hoje', x => x.t.data === hoje],
        ['Amanhã', x => x.t.data === amanha],
        ['Próximos dias', x => x.t.data > amanha]
    ].forEach(([titulo, filtro]) => {
        const grupo = visiveis.filter(filtro);
        if (grupo.length) html += `<h3 class="secao-titulo">${titulo} (${grupo.length})</h3>` + grupo.map(x => htmlTarefa(x.loc, x.t)).join('');
    });
    if (!visiveis.length) html += vazio(termo ? 'Nada na agenda com essa busca.' : 'Nenhuma entrega ou busca marcada.');

    if (semBusca.length) {
        html += `<h3 class="secao-titulo">Vencidas ou vencendo, sem busca marcada (${semBusca.length})</h3>` + semBusca.map(l => {
            const sit = situacaoDe(l);
            const local = localDe(l);
            const id = esc(l.id);
            return `
                <div class="alerta-item ${sit.chave === 'vencida' ? 'perigo' : ''}">
                    <div class="alerta-texto" onclick="abrirDetalhesLocacao('${id}')">
                        <strong>${esc(nomeProdutoDe(l))} · ${esc(nomeClienteDe(l))}</strong>
                        <span class="bloco">${badge(sit.texto, sit.classe)} ${htmlAtraso(l)} ${esc(local.endereco || 'Sem endereço')}</span>
                        ${htmlUltimoContato(l)}
                    </div>
                    <div class="alerta-acoes">
                        <button class="btn btn-sm" onclick="abrirContato('${id}')">Registrar contato</button>
                        <button class="btn btn-sm btn-primary" onclick="abrirTarefa('${id}', null, 'busca')">Marcar busca</button>
                    </div>
                </div>`;
        }).join('');
    }
    el.innerHTML = html;
}

/* No painel: so o que e para hoje ou esta atrasado. */
function renderAgendaPainel(el) {
    const lista = todasTarefas('pendente').filter(x => x.t.data <= hojeISO());
    el.innerHTML = lista.length ? `
        <div class="alertas">
            <h3 class="secao-titulo" style="margin-top:0">Entregas e buscas de hoje · ${lista.length}</h3>
            ${lista.map(x => htmlTarefa(x.loc, x.t)).join('')}
        </div>` : '';
}

/* =========================================================
   Marcar, alterar, concluir e cancelar
   ========================================================= */

function nomesDaEquipe() {
    const nomes = new Set([operadorAtual()]);
    if (typeof usuarios !== 'undefined') usuarios.filter(u => u.ativo !== false).forEach(u => nomes.add(u.nome));
    dados.locacoes.forEach(l => toArray(l.agenda).forEach(t => nomes.add(t.responsavel)));
    return [...nomes].filter(Boolean).sort();
}

function htmlListaEquipe(id) {
    return `<datalist id="${id}">${nomesDaEquipe().map(n => `<option value="${esc(n)}"></option>`).join('')}</datalist>`;
}

function novaTarefa(tipo, campos) {
    return {
        id: novoId(),
        tipo,
        data: campos.data,
        hora: campos.hora || '',
        endereco: campos.endereco || '',
        responsavel: campos.responsavel || '',
        observacao: campos.observacao || '',
        status: 'pendente',
        criadoEm: Date.now(),
        criadoPor: operadorAtual()
    };
}

function resumoTarefa(t) {
    return `${TIPOS_TAREFA[t.tipo].texto} ${fmtData(t.data)}${t.hora ? ' às ' + t.hora : ''}${t.endereco ? ' · ' + t.endereco : ''}${t.responsavel ? ' · ' + t.responsavel : ''}`;
}

function abrirTarefa(locacaoId, tarefaId, tipoInicial) {
    const loc = locacaoPorId(locacaoId);
    if (!loc) return;
    const t = tarefaId ? tarefasDe(loc).find(x => x.id === tarefaId) : null;
    if (tarefaId && (!t || t.status !== 'pendente')) return toast('Esta tarefa já foi concluída ou cancelada.', 'alerta');
    if (!t && !loc.ativo) return toast('Esta locação já foi devolvida.', 'erro');
    const tipo = t ? t.tipo : (tipoInicial || 'busca');
    const vencimento = fimAtual(loc);
    const dataPadrao = t ? t.data : tipo === 'busca' && vencimento > hojeISO() ? vencimento : hojeISO();

    const modal = abrirModal({
        titulo: (t ? 'Alterar ' : 'Marcar ') + TIPOS_TAREFA[tipo].texto.toLowerCase(),
        corpo: `
            <form class="form" novalidate>
                <p><strong>${esc(nomeClienteDe(loc))}</strong> <span class="muted">· ${esc(nomeProdutoDe(loc))} · devolução prevista ${fmtData(vencimento)}</span></p>
                <div class="form-grid">
                    <div class="field">
                        <label>Data *</label>
                        <input type="date" name="data" value="${esc(dataPadrao)}" required>
                    </div>
                    <div class="field">
                        <label>Horário</label>
                        <input type="time" name="hora" value="${esc(t ? t.hora || '' : '')}">
                    </div>
                </div>
                <div class="field">
                    <label>Endereço *</label>
                    <input type="text" name="endereco" value="${esc(t ? t.endereco || '' : localDe(loc).endereco)}">
                </div>
                <div class="form-grid">
                    <div class="field">
                        <label>Quem vai</label>
                        <input type="text" name="responsavel" list="listaEquipeTarefa" value="${esc(t ? t.responsavel || '' : '')}" placeholder="Opcional" autocomplete="off">
                        ${htmlListaEquipe('listaEquipeTarefa')}
                    </div>
                    <div class="field">
                        <label>Observação</label>
                        <input type="text" name="observacao" value="${esc(t ? t.observacao || '' : (loc.localUso || {}).observacao || '')}" placeholder="Ex: falar com a portaria">
                    </div>
                </div>
                <div class="form-actions">
                    ${t ? `<button type="button" class="btn btn-danger-ghost" data-cancelar-tarefa>Cancelar esta ${TIPOS_TAREFA[tipo].texto.toLowerCase()}</button>` : ''}
                    <button type="button" class="btn btn-ghost" data-fechar>Voltar</button>
                    <button type="submit" class="btn btn-primary">${t ? 'Salvar' : 'Marcar'}</button>
                </div>
            </form>`
    });
    const form = modal.corpo.querySelector('form');
    const base = 'locacoes/' + locacaoId + '/agenda/';
    const tarefaAtual = () => tarefasDe(locacaoPorId(locacaoId) || {}).find(x => x.id === tarefaId);

    const botaoCancelar = form.querySelector('[data-cancelar-tarefa]');
    if (botaoCancelar) botaoCancelar.addEventListener('click', async () => {
        const atual = tarefaAtual();
        if (!atual || atual.status !== 'pendente') return toast('Esta tarefa já foi concluída ou cancelada.', 'alerta');
        if (!confirm(`Cancelar esta ${TIPOS_TAREFA[tipo].texto.toLowerCase()}?`)) return;
        const atualizacoes = fecharTarefa({}, locacaoId, atual, 'cancelado');
        adicionarEvento(atualizacoes, 'agenda', locacaoPorId(locacaoId), { detalhe: 'Cancelada: ' + resumoTarefa(atual) });
        const ok = await salvarComBotao(botaoCancelar, () => gravar(atualizacoes), 'Cancelada.');
        if (ok) modal.fechar();
    });

    form.addEventListener('submit', async e => {
        e.preventDefault();
        const l = locacaoPorId(locacaoId);
        if (!l || (!t && !l.ativo)) return toast('Esta locação já foi devolvida.', 'erro');
        const campos = {
            data: form.data.value,
            hora: form.hora.value,
            endereco: form.endereco.value.trim(),
            responsavel: form.responsavel.value.trim(),
            observacao: form.observacao.value.trim()
        };
        if (!campos.data) return toast('Informe a data.', 'erro');
        if (campos.data < hojeISO() && !(t && t.data === campos.data)) return toast('A data não pode ser no passado.', 'erro');
        if (!campos.endereco) return toast('Informe o endereço.', 'erro');

        const atualizacoes = {};
        if (t) {
            const atual = tarefaAtual();
            if (!atual || atual.status !== 'pendente') return toast('Esta tarefa já foi concluída ou cancelada.', 'erro');
            Object.assign(atualizacoes, prefixar(base + t.id + '/', campos));
            adicionarEvento(atualizacoes, 'agenda', l, { detalhe: 'Alterada: ' + resumoTarefa({ ...atual, ...campos }) });
        } else {
            const outra = tipo === 'busca' ? buscaPendente(l) : null;
            if (outra && !confirm(`Já existe uma busca marcada para ${fmtData(outra.data)}. Marcar outra?`)) return;
            const nova = novaTarefa(tipo, campos);
            atualizacoes[base + nova.id] = nova;
            adicionarEvento(atualizacoes, 'agenda', l, { detalhe: 'Marcada: ' + resumoTarefa(nova) });
        }
        const ok = await salvarComBotao(form.querySelector('[type=submit]'), () => gravar(atualizacoes),
            t ? 'Agenda atualizada!' : TIPOS_TAREFA[tipo].texto + ' marcada!');
        if (ok) modal.fechar();
    });
}

/* Coloca no objeto de gravacao o fechamento da tarefa. */
function fecharTarefa(atualizacoes, locacaoId, t, status) {
    return Object.assign(atualizacoes, prefixar('locacoes/' + locacaoId + '/agenda/' + t.id + '/', {
        status, fechadoEm: Date.now(), fechadoPor: operadorAtual()
    }));
}

/* Busca feita abre a devolucao (e la que a tarefa e concluida). Entrega so confirma. */
async function concluirTarefa(locacaoId, tarefaId) {
    const loc = locacaoPorId(locacaoId);
    const t = loc ? tarefasDe(loc).find(x => x.id === tarefaId) : null;
    if (!t || t.status !== 'pendente') return toast('Esta tarefa já foi concluída ou cancelada.', 'alerta');
    if (t.tipo === 'busca' && loc.ativo) return abrirDevolucao(locacaoId, tarefaId);
    if (!confirm(`Confirmar: ${nomeProdutoDe(loc)} entregue para ${nomeClienteDe(loc)}?`)) return;
    const atualizacoes = fecharTarefa({}, locacaoId, t, 'feito');
    adicionarEvento(atualizacoes, 'agenda', loc, { detalhe: 'Feita: ' + resumoTarefa(t) });
    try {
        await gravar(atualizacoes);
        toast('Entrega concluída!', 'ok');
    } catch (err) {
        toast('Erro ao salvar: ' + err.message, 'erro');
    }
}

function htmlAgendaLocacao(loc) {
    const tarefas = tarefasDe(loc).filter(t => t.status !== 'cancelado');
    if (!tarefas.length && !loc.ativo) return '';
    return `
        <h3 class="secao-titulo">Entregas e buscas</h3>
        ${tarefas.map(t => htmlTarefa(loc, t, { naLocacao: true })).join('')}
        ${loc.ativo ? `<div class="linha-acoes">
            ${tarefas.length ? '' : '<span class="muted">Nada marcado.</span>'}
            <button class="btn btn-sm" onclick="abrirTarefa('${esc(loc.id)}', null, 'entrega')">Marcar entrega</button>
            <button class="btn btn-sm" onclick="abrirTarefa('${esc(loc.id)}', null, 'busca')">Marcar busca</button>
        </div>` : ''}`;
}

/* =========================================================
   Contatos com o cliente (cobranca)
   ========================================================= */

function contatosDe(loc) {
    return toArray(loc.contatos).sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0));
}

function textoPromessa(c) {
    if (!c.promessa) return '';
    const passou = c.promessa < hojeISO();
    return ` · <span class="${passou ? 'texto-perigo' : 'texto-alerta'}">prometeu devolver ${fmtData(c.promessa)}</span>`;
}

function htmlUltimoContato(loc) {
    const c = contatosDe(loc)[0];
    return c ? `<span class="bloco">Último contato ${fmtDataCurta(c.data)}: ${esc(c.texto)}${textoPromessa(c)}</span>` : '';
}

function htmlContatosLocacao(loc) {
    const lista = contatosDe(loc);
    if (!lista.length && !loc.ativo) return '';
    return `
        <h3 class="secao-titulo">Contatos com o cliente</h3>
        ${lista.map(c => `
            <div class="dev-bloco">
                <strong>${fmtData(c.data)}</strong> <small class="muted">· ${esc(c.por || '—')}</small>
                <div>${esc(c.texto)}${loc.ativo ? textoPromessa(c) : c.promessa ? ` · prometeu devolver ${fmtData(c.promessa)}` : ''}</div>
            </div>`).join('')}
        ${loc.ativo ? `<div class="linha-acoes">
            ${lista.length ? '' : '<span class="muted">Nenhum contato registrado.</span>'}
            <button class="btn btn-sm" onclick="abrirContato('${esc(loc.id)}')">Registrar contato</button>
        </div>` : ''}`;
}

function abrirContato(locacaoId) {
    const loc = locacaoPorId(locacaoId);
    if (!loc) return;
    const cliente = clientePorId(loc.clienteId) || {};
    const telefones = [cliente.telefone, cliente.telefone2].filter(Boolean).map(esc);
    const r = cliente.referencia;
    if (r && r.telefone) telefones.push(`${esc(r.telefone)} (${esc([r.nome, r.parentesco].filter(Boolean).join(', ') || 'referência')})`);
    const modal = abrirModal({
        titulo: 'Registrar contato',
        tamanho: 'sm',
        corpo: `
            <form class="form" novalidate>
                <p><strong>${esc(nomeClienteDe(loc))}</strong>${telefones.length ? ` <span class="muted">· ${telefones.join(' · ')}</span>` : ''}</p>
                <div class="field">
                    <label>O que foi combinado *</label>
                    <textarea name="texto" rows="3" placeholder="Ex: liguei, disse que devolve na sexta" autofocus></textarea>
                </div>
                <div class="form-grid">
                    <div class="field">
                        <label>Data do contato *</label>
                        <input type="date" name="data" value="${hojeISO()}" max="${hojeISO()}">
                    </div>
                    <div class="field">
                        <label>Prometeu devolver em</label>
                        <input type="date" name="promessa">
                    </div>
                </div>
                <div class="form-actions">
                    <button type="button" class="btn btn-ghost" data-fechar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">Salvar</button>
                </div>
            </form>`
    });
    const form = modal.corpo.querySelector('form');
    form.addEventListener('submit', async e => {
        e.preventDefault();
        const l = locacaoPorId(locacaoId);
        if (!l) return;
        const texto = form.texto.value.trim();
        const data = form.data.value;
        const promessa = form.promessa.value;
        if (!texto) return toast('Escreva o que foi combinado.', 'erro');
        if (!data) return toast('Informe a data do contato.', 'erro');
        if (data > hojeISO()) return toast('A data do contato não pode ser no futuro.', 'erro');
        if (promessa && promessa < data) return toast('A promessa não pode ser antes do contato.', 'erro');
        const id = novoId();
        const atualizacoes = { ['locacoes/' + locacaoId + '/contatos/' + id]: { id, data, texto, promessa, por: operadorAtual(), criadoEm: Date.now() } };
        adicionarEvento(atualizacoes, 'contato', l, { data, detalhe: texto + (promessa ? ` · prometeu devolver ${fmtData(promessa)}` : '') });
        const ok = await salvarComBotao(form.querySelector('[type=submit]'), () => gravar(atualizacoes), 'Contato registrado!');
        if (ok) modal.fechar();
    });
}

registrarPagina('agenda', { titulo: 'Agenda', render: renderAgenda });

document.addEventListener('DOMContentLoaded', () => {
    const busca = document.getElementById('buscaAgenda');
    if (busca) busca.addEventListener('input', renderAgenda);
});
