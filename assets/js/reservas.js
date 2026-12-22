'use strict';

/* =========================================================
   Reservas
   O equipamento continua disponivel ate a data da reserva.
   Locacoes e renovacoes que passariam da data de inicio
   de uma reserva sao bloqueadas.
   reservas/{id} = { clienteId, clienteNome, inicio, fim, itens, valores,
                     observacoes, status: ativa|convertida|cancelada,
                     pagamentos (sinal), locacaoId, criadoEm, responsavel }
   ========================================================= */

const filtrosReserva = { status: 'ativa' };

function reservasAtivas() {
    return dados.reservas.filter(r => r.status === 'ativa')
        .sort((a, b) => String(a.inicio).localeCompare(String(b.inicio)));
}

/* Reserva ativa que usa o equipamento entre inicio e fim (ou null).
   Encostar na data (terminar no dia em que a reserva comeca) e permitido. */
function conflitoReserva(produtoId, inicio, fim, ignorarId) {
    return reservasAtivas().find(r =>
        r.id !== ignorarId &&
        itensDe(r).some(i => i.produtoId === produtoId) &&
        String(r.inicio) < String(fim) && String(r.fim) > String(inicio)) || null;
}

/* Proxima reserva ativa de um equipamento. */
function proximaReservaDo(produtoId) {
    return reservasAtivas().find(r => itensDe(r).some(i => i.produtoId === produtoId)) || null;
}

/* Por que um item reservado nao pode sair agora ('' = pode). */
function itemPreso(r, i) {
    if (i.qtd) {
        const fim = String(r.fim) > hojeISO() ? r.fim : somarDias(hojeISO(), 1);
        const livres = livresParaSair(i.produtoId, hojeISO(), fim, { reservaId: r.id });
        return livres >= i.qtd ? '' : `só ${Math.max(0, livres)} de ${i.qtd} livres`;
    }
    const p = produtoPorId(i.produtoId);
    if (produtoLivreAgora(p)) return '';
    const loc = locacaoAtivaDoProduto(i.produtoId);
    return loc ? `locado até ${fmtData(fimAtual(loc))}` : p && p.manutencao ? 'em manutenção' : 'indisponível';
}

function situacaoReserva(r) {
    if (r.status === 'convertida') return { chave: 'convertida', texto: 'Retirada', classe: 'ok' };
    if (r.status === 'cancelada') return { chave: 'cancelada', texto: 'Cancelada', classe: 'neutro' };
    const d = diasEntre(hojeISO(), r.inicio);
    if (d < 0) return { chave: 'atrasada', texto: `Retirada atrasada ${-d} ${plural(-d, 'dia')}`, classe: 'perigo' };
    if (d === 0) return { chave: 'hoje', texto: 'Retira hoje', classe: 'alerta' };
    if (d <= DIAS_AVISO) return { chave: 'breve', texto: `Retira em ${d} ${plural(d, 'dia')}`, classe: 'alerta' };
    return { chave: 'futura', texto: `Retira em ${d} dias`, classe: 'info' };
}

/* Valor combinado na reserva (soma dos itens). */
function valorReserva(r) {
    return arred(itensDe(r).reduce((s, i) => s + (Number(i.valor) || 0), 0));
}

/* =========================================================
   Aba Reservas
   ========================================================= */

function renderReservas() {
    const listaEl = document.getElementById('listaReservas');
    const chipsEl = document.getElementById('filtroReservas');
    if (!listaEl) return;
    if (!dadosProntos()) {
        listaEl.innerHTML = skeletonLinhas(4);
        return;
    }
    if (reservasBloqueadas) {
        chipsEl.innerHTML = '';
        listaEl.innerHTML = `<div class="pad"><p><strong>As reservas ainda não estão liberadas no Firebase.</strong></p>
            <p class="muted">Nas regras do Realtime Database, adicione a área <code>reservas</code> (com leitura e escrita liberadas, como as outras) e publique. Depois recarregue a página.</p></div>`;
        return;
    }

    const contar = st => dados.reservas.filter(r => r.status === st).length;
    chipsEl.innerHTML = [
        ['ativa', 'Ativas', contar('ativa')],
        ['convertida', 'Retiradas', contar('convertida')],
        ['cancelada', 'Canceladas', contar('cancelada')]
    ].map(([v, t, n]) => `<button class="chip${filtrosReserva.status === v ? ' active' : ''}" onclick="definirFiltroReserva('${v}')">${t} <small>${n}</small></button>`).join('');

    const termo = normalizar(document.getElementById('buscaReservas').value);
    let itens = dados.reservas.filter(r => r.status === filtrosReserva.status);
    if (termo) itens = itens.filter(r => normalizar(nomeClienteDe(r) + ' ' + textoItensDe(r)).includes(termo));
    itens.sort((a, b) => filtrosReserva.status === 'ativa'
        ? String(a.inicio).localeCompare(String(b.inicio))
        : String(b.inicio).localeCompare(String(a.inicio)));

    if (!itens.length) {
        listaEl.innerHTML = vazio(filtrosReserva.status === 'ativa' ? 'Nenhuma reserva ativa.' : 'Nada por aqui.',
            filtrosReserva.status === 'ativa' ? '<button class="btn btn-primary" onclick="abrirFormReserva()">Nova reserva</button>' : '');
        return;
    }

    listaEl.innerHTML = `
        <div class="tabela-wrap"><table class="tabela">
            <thead><tr>
                <th>Equipamentos</th>
                <th>Cliente</th>
                <th>Período</th>
                <th class="num">Valor</th>
                <th>Situação</th>
                <th></th>
            </tr></thead>
            <tbody>
                ${itens.map(r => {
                    const sit = situacaoReserva(r);
                    const id = esc(r.id);
                    const valor = valorReserva(r);
                    return `
                        <tr class="clicavel" onclick="abrirDetalhesReserva('${id}')">
                            <td data-label="Equipamentos"><strong>${esc(nomeProdutoDe(r))}</strong></td>
                            <td data-label="Cliente">${esc(nomeClienteDe(r))}</td>
                            <td data-label="Período">${fmtDataCurta(r.inicio)} → ${fmtDataCurta(r.fim)}</td>
                            <td data-label="Valor" class="num">${valor > 0 ? dinheiro(valor) : '—'}${totalPago(r) > 0 ? `<small class="${r.status === 'cancelada' && !r.sinalRetido ? 'texto-alerta' : 'muted'} bloco">sinal ${dinheiro(totalPago(r))}${r.status === 'cancelada' && !r.sinalRetido ? ' a devolver' : ''}</small>` : ''}</td>
                            <td data-label="Situação">${badge(sit.texto, sit.classe)}</td>
                            <td class="acoes-celula" onclick="event.stopPropagation()">
                                ${r.status === 'ativa' ? `<button class="btn btn-sm btn-primary" onclick="confirmarRetirada('${id}')">Retirar</button>` : ''}
                            </td>
                        </tr>`;
                }).join('')}
            </tbody>
        </table></div>`;
}

function definirFiltroReserva(status) {
    filtrosReserva.status = status;
    renderReservas();
}

/* Aviso no painel: retiradas de hoje, atrasadas e dos proximos dias */
function renderAlertasReservas(el) {
    const proximas = reservasAtivas().filter(r => diasEntre(hojeISO(), r.inicio) <= DIAS_AVISO);
    if (!proximas.length) {
        el.innerHTML = '';
        return;
    }
    el.innerHTML = `
        <div class="alertas">
            <h3 class="secao-titulo" style="margin-top:0">Reservas · ${proximas.length} ${plural(proximas.length, 'retirada')} ${proximas.length === 1 ? 'próxima' : 'próximas'}</h3>
            ${proximas.map(r => {
                const sit = situacaoReserva(r);
                const id = esc(r.id);
                const presos = itensDe(r).filter(i => i.qtd ? itemPreso(r, i) : locacaoAtivaDoProduto(i.produtoId));
                return `
                    <div class="alerta-item ${sit.chave === 'atrasada' ? 'perigo' : ''}">
                        <div class="alerta-texto" onclick="abrirDetalhesReserva('${id}')">
                            <strong>${esc(nomeProdutoDe(r))} · ${esc(nomeClienteDe(r))}</strong>
                            <span>${badge(sit.texto, sit.classe)} ${fmtData(r.inicio)} → ${fmtData(r.fim)}${presos.length ? ` · <span class="texto-perigo">${presos.length === 1 ? (presos[0].qtd ? `${esc(nomeItem(presos[0]))}: ${itemPreso(r, presos[0])}` : esc(nomeItem(presos[0])) + ' ainda está locado') : presos.length + ' itens ainda indisponíveis'}</span>` : ''}</span>
                        </div>
                        <div class="alerta-acoes">
                            <button class="btn btn-sm btn-primary" onclick="confirmarRetirada('${id}')">Retirar</button>
                        </div>
                    </div>`;
            }).join('')}
        </div>`;
}

/* =========================================================
   Nova reserva / editar reserva
   ========================================================= */

function abrirFormReserva(reservaId, pre) {
    pre = pre || {};
    if (!dadosProntos()) { toast('Aguarde, carregando dados...'); return; }
    if (reservasBloqueadas) {
        toast('As reservas ainda não estão liberadas no Firebase. Veja a aba Reservas.', 'erro');
        return;
    }
    if (!dados.clientes.length) {
        toast('Cadastre um cliente primeiro.', 'alerta');
        abrirFormCliente();
        return;
    }
    const existente = reservaId ? reservaPorId(reservaId) : null;
    if (reservaId && (!existente || existente.status !== 'ativa')) return toast('Esta reserva não está mais ativa.', 'erro');

    const clientesOrdenados = [...dados.clientes].sort((a, b) => normalizar(a.nome).localeCompare(normalizar(b.nome)));
    const inicioPadrao = existente ? existente.inicio : somarDias(hojeISO(), 1);
    const fimPadrao = existente ? existente.fim : somarDias(inicioPadrao, 7);
    const clienteSel = existente ? existente.clienteId : pre.clienteId;

    const modal = abrirModal({
        titulo: existente ? 'Editar reserva' : 'Nova reserva',
        tamanho: 'lg',
        corpo: `
            <form class="form" novalidate>
                <p class="hint">O equipamento continua disponível até o dia da reserva. Locações que passariam dessa data ficam bloqueadas.</p>
                <div class="field">
                    <label>Cliente *</label>
                    <select name="clienteId" required>
                        <option value="">Selecione o cliente...</option>
                        ${clientesOrdenados.map(c => `<option value="${esc(c.id)}"${c.id === clienteSel ? ' selected' : ''}>${esc(c.nome)}${c.telefone ? ' — ' + esc(c.telefone) : ''}</option>`).join('')}
                    </select>
                </div>
                <div data-aviso-cliente></div>
                <div class="form-grid">
                    <div class="field">
                        <label>Retirada *</label>
                        <input type="date" name="inicio" value="${esc(inicioPadrao)}" required>
                    </div>
                    <div class="field">
                        <label>Devolução prevista *</label>
                        <input type="date" name="fim" value="${esc(fimPadrao)}" required>
                    </div>
                </div>
                ${htmlAtalhosPrazo()}
                <div class="field">
                    <label>Equipamentos *</label>
                    <div data-seletor></div>
                </div>
                <div class="field">
                    <label>Valores combinados <small class="muted">(opcional, pode definir na retirada)</small></label>
                    <div data-itens></div>
                </div>
                <p class="hint resumo-valor" data-resumo></p>
                ${existente ? '' : `
                <div class="form-grid">
                    <div class="field">
                        <label>Sinal recebido (R$)</label>
                        <input type="number" name="sinal" step="0.01" min="0" inputmode="decimal" placeholder="Opcional">
                    </div>
                    <div class="field">
                        <label>Forma de pagamento</label>
                        <select name="formaSinal">${opcoesSelect(FORMAS_PAGAMENTO, 'Pix')}</select>
                    </div>
                </div>`}
                <div class="field">
                    <label>Observações</label>
                    <textarea name="observacoes" rows="2" placeholder="Evento, local, combinados...">${esc(existente ? existente.observacoes || '' : '')}</textarea>
                </div>
                <div class="form-actions">
                    <button type="button" class="btn btn-ghost" data-fechar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">${existente ? 'Salvar alterações' : 'Confirmar reserva'}</button>
                </div>
            </form>`
    });

    const form = modal.corpo.querySelector('form');
    const resumoEl = form.querySelector('[data-resumo]');
    const obterDias = () => diasEntre(form.inicio.value, form.fim.value);

    const livres = id => livresEntre(id, form.inicio.value, form.fim.value, { reservaId });
    function bloqueio(p, qtd) {
        if (!p) return 'excluído';
        if (ehPorQuantidade(p)) return motivoFalta(livres(p.id), qtd || 1);
        const r = conflitoReserva(p.id, form.inicio.value, form.fim.value, reservaId);
        if (r) return `já reservado ${fmtDataCurta(r.inicio)} → ${fmtDataCurta(r.fim)}`;
        const loc = locacaoAtivaDoProduto(p.id);
        if (loc && String(fimAtual(loc)) > String(form.inicio.value)) return `locado até ${fmtDataCurta(fimAtual(loc))}`;
        return '';
    }

    const itensCtl = montarItensPreco(form.querySelector('[data-itens]'), {
        obterDias,
        livres,
        textoVazio: 'Selecione os equipamentos acima.',
        aoMudar: () => atualizarResumo(),
        aoRemover: () => seletor && seletor.render()
    });
    let seletor = null;
    seletor = montarSeletorEquip(form.querySelector('[data-seletor]'), {
        selecionado: id => itensCtl.tem(id),
        bloqueio: p => bloqueio(p),
        livres,
        mostrarBloqueados: true,
        alternar: id => {
            if (itensCtl.tem(id)) itensCtl.remover(id);
            else itensCtl.adicionar(produtoPorId(id));
        }
    });
    if (existente) {
        itensDe(existente).forEach(i => {
            const p = produtoPorId(i.produtoId) || { id: i.produtoId, nome: i.nome, serie: i.serie };
            itensCtl.adicionar(p, Number(i.valor) > 0 ? i.valor : null, i.chave, false, i.qtd);
        });
        if (existente.precoFechado) itensCtl.definirFechado(valorReserva(existente));
        seletor.render();
    } else if (pre.produtoId && produtoPorId(pre.produtoId)) {
        itensCtl.adicionar(produtoPorId(pre.produtoId));
        seletor.render();
    }

    const avisarCliente = () => {
        form.querySelector('[data-aviso-cliente]').innerHTML = htmlAvisoCliente(clientePorId(form.clienteId.value));
    };
    form.clienteId.addEventListener('change', avisarCliente);
    modal.atualizar = avisarCliente;
    avisarCliente();

    function atualizarResumo() {
        const dias = obterDias();
        if (dias <= 0) {
            resumoEl.innerHTML = '<span class="texto-perigo">A devolução precisa ser depois da retirada.</span>';
            return;
        }
        const total = itensCtl.total();
        const n = itensCtl.quantidade();
        resumoEl.innerHTML = `${dias} ${plural(dias, 'dia')}` + (n ? ` · ${n} ${plural(n, 'item', 'itens')}` : '') + (total > 0 ? ` · Total <strong>${dinheiro(total)}</strong>` : '');
    }
    const aoMudarDatas = () => { itensCtl.recalcular(); seletor.render(); atualizarResumo(); };
    form.inicio.addEventListener('change', aoMudarDatas);
    form.fim.addEventListener('change', aoMudarDatas);
    ligarAtalhosPrazo(form, () => form.inicio.value, form.fim, aoMudarDatas);
    atualizarResumo();

    form.addEventListener('submit', async e => {
        e.preventDefault();
        const cliente = clientePorId(form.clienteId.value);
        const itens = itensCtl.ler();
        if (!cliente) return toast('Selecione o cliente.', 'erro');
        if (!form.inicio.value) return toast('Informe a data de retirada.', 'erro');
        if (!existente && String(form.inicio.value) < hojeISO()) return toast('A retirada não pode ser antes de hoje.', 'erro');
        if (obterDias() <= 0) return toast('A devolução precisa ser depois da retirada.', 'erro');
        if (!itens.length) return toast('Selecione pelo menos um equipamento.', 'erro');
        const semQtd = itensCtl.semQuantidade();
        if (semQtd.length) return toast(`Informe a quantidade de: ${semQtd.map(i => i.nome).join(', ')}.`, 'erro');
        for (const it of itens) {
            const motivo = bloqueio(produtoPorId(it.produtoId), it.qtd);
            if (motivo) return toast(`${it.nome}: ${motivo}.`, 'erro');
        }

        const vencidos = itens.filter(it => {
            /* So avisa se precisar das que estao atrasadas para completar a quantidade */
            if (it.qtd) return form.inicio.value > hojeISO() && livres(it.produtoId) - atrasadasDe(it.produtoId) < it.qtd && atrasadasDe(it.produtoId) > 0;
            const l = locacaoAtivaDoProduto(it.produtoId);
            return l && diasParaVencer(l) < 0;
        });
        if (vencidos.length && !confirm(`Atenção: ${vencidos.map(i => i.qtd ? `${atrasadasDe(i.produtoId)}× ${i.nome}` : i.nome).join(', ')} já deveria ter voltado e ainda está com outro cliente. Reservar mesmo assim?`)) return;
        if (!existente && !confirmarCliente(cliente)) return;

        const id = existente ? existente.id : novoId();
        const itensObj = {};
        itens.forEach((it, ordem) => {
            itensObj[it.chave] = { produtoId: it.produtoId, nome: it.nome, serie: it.serie || '', qtd: it.qtd, valor: it.valor > 0 ? it.valor : 0, ordem };
        });
        const dadosReserva = {
            clienteId: cliente.id,
            clienteNome: cliente.nome,
            inicio: form.inicio.value,
            fim: form.fim.value,
            itens: itensObj,
            precoFechado: itensCtl.modo() === 'fechado' ? true : null,
            observacoes: form.observacoes.value.trim()
        };
        const detalhe = `${fmtData(dadosReserva.inicio)} → ${fmtData(dadosReserva.fim)} · ` +
            itens.map(i => i.rotulo + (i.valor > 0 && !dadosReserva.precoFechado ? ` (${dinheiro(i.valor)})` : '')).join(', ') +
            (dadosReserva.precoFechado && itensCtl.total() > 0 ? ` · valor fechado ${dinheiro(itensCtl.total())}` : '');

        const atualizacoes = {};
        if (existente) {
            Object.assign(atualizacoes, prefixar('reservas/' + id + '/', dadosReserva));
            adicionarEvento(atualizacoes, 'reserva_alterada', { ...existente, ...dadosReserva }, { reservaId: id, detalhe });
        } else {
            const reserva = {
                id, ...dadosReserva,
                status: 'ativa',
                criadoEm: Date.now(),
                responsavel: operadorAtual()
            };
            const sinal = form.sinal.value === '' ? 0 : arred(form.sinal.value);
            if (form.sinal.value !== '' && !(sinal > 0)) return toast('Valor do sinal inválido.', 'erro');
            if (sinal > 0) {
                const pag = {
                    id: novoId(), valor: sinal, data: hojeISO(), forma: form.formaSinal.value,
                    observacao: 'Sinal da reserva', recebidoPor: operadorAtual(), criadoEm: Date.now()
                };
                reserva.pagamentos = { [pag.id]: pag };
            }
            atualizacoes['reservas/' + id] = reserva;
            adicionarEvento(atualizacoes, 'reserva', reserva, { reservaId: id, data: hojeISO(), valor: valorReserva(reserva) || undefined, detalhe });
            pagamentosDe(reserva).forEach(pag => {
                adicionarEvento(atualizacoes, 'pagamento', reserva, {
                    reservaId: id, data: pag.data, valor: pag.valor, forma: pag.forma,
                    recebidoPor: pag.recebidoPor, pagamentoId: pag.id, detalhe: 'Sinal da reserva'
                });
            });
        }

        const ok = await salvarComBotao(form.querySelector('[type=submit]'), () => gravar(atualizacoes),
            existente ? 'Reserva atualizada!' : 'Reserva criada!');
        if (ok) modal.fechar();
    });
}

/* =========================================================
   Detalhes, retirada e cancelamento
   ========================================================= */

function abrirDetalhesReserva(reservaId) {
    abrirModal({
        titulo: 'Reserva',
        atualizar(modal) {
            const r = reservaPorId(reservaId);
            if (!r) {
                modal.corpo.innerHTML = vazio('Reserva não encontrada.');
                return;
            }
            const cliente = clientePorId(r.clienteId);
            const sit = situacaoReserva(r);
            const dias = diasEntre(r.inicio, r.fim);
            const valor = valorReserva(r);
            const id = esc(r.id);
            modal.definirTitulo('Reserva · ' + nomeClienteDe(r));

            modal.corpo.innerHTML = `
                <div class="det-topo">
                    <div>
                        <div class="det-cliente">${esc(nomeClienteDe(r))}</div>
                        <div class="muted">${cliente && cliente.telefone ? esc(cliente.telefone) + ' · ' : ''}${fmtData(r.inicio)} → ${fmtData(r.fim)} (${dias} ${plural(dias, 'dia')})</div>
                    </div>
                    <div class="det-badges">${badge(sit.texto, sit.classe)}</div>
                </div>

                <h3 class="secao-titulo">Equipamentos</h3>
                <div class="periodos">
                    ${itensDe(r).map(i => {
                        const loc = r.status === 'ativa' && !i.qtd ? locacaoAtivaDoProduto(i.produtoId) : null;
                        return `
                            <div class="periodo">
                                <span class="periodo-num">${esc((produtoPorId(i.produtoId) || {}).categoria || 'Item')}</span>
                                <span class="periodo-datas">${esc(nomeItem(i))} <small class="muted">${i.qtd ? '' : '· ' + esc(textoSerie(i))}${loc ? ` · <span class="texto-alerta">locado até ${fmtDataCurta(fimAtual(loc))}</span>` : ''}</small></span>
                                <strong class="periodo-valor">${r.precoFechado ? '' : Number(i.valor) > 0 ? dinheiro(i.valor) : '—'}</strong>
                            </div>`;
                    }).join('')}
                    ${valor > 0 ? `<div class="periodo periodo-total"><span class="periodo-num">Total</span><span>${r.precoFechado ? 'Valor fechado' : ''}</span><strong class="periodo-valor">${dinheiro(valor)}</strong></div>` : ''}
                </div>

                <h3 class="secao-titulo">Sinal</h3>
                ${pagamentosDe(r).length ? htmlListaPagamentos(r, false) : '<p class="muted">Nenhum sinal recebido.</p>'}

                ${r.observacoes ? `<h3 class="secao-titulo">Observações</h3><p class="obs">${esc(r.observacoes)}</p>` : ''}
                ${r.status === 'cancelada' ? `<p class="hint">Cancelada${r.motivoCancelamento ? ': ' + esc(r.motivoCancelamento) : ''}${r.canceladaPor ? ' · por ' + esc(r.canceladaPor) : ''}</p>` : ''}

                ${r.status === 'cancelada' && totalPago(r) > 0 ? (r.sinalRetido
                    ? `<p class="hint">Sinal de ${dinheiro(totalPago(r))} ficou com a empresa.</p>`
                    : `<p class="hint texto-alerta">Falta devolver ${dinheiro(totalPago(r))} de sinal ao cliente.</p>`) : ''}

                <div class="form-actions">
                    ${r.status === 'cancelada' && totalPago(r) > 0 ? `<button class="btn" onclick="abrirEstorno('reservas','${id}')">Registrar sinal devolvido</button>` : ''}
                    ${r.status === 'cancelada' && totalPago(r) > 0 && !r.sinalRetido ? `<button class="btn btn-ghost" onclick="reterSinal('${id}')">Ficou com a empresa</button>` : ''}
                    ${r.status === 'ativa' ? `
                        <button class="btn btn-danger-ghost" onclick="cancelarReserva('${id}')">Cancelar reserva</button>
                        <button class="btn" onclick="abrirFormReserva('${id}')">Editar</button>
                        <button class="btn btn-primary" onclick="confirmarRetirada('${id}')">Confirmar retirada</button>` : ''}
                    ${r.status === 'convertida' && r.locacaoId ? `<button class="btn btn-primary" onclick="abrirDetalhesLocacao('${esc(r.locacaoId)}')">Ver locação</button>` : ''}
                </div>`;
        }
    });
}

/* Transforma a reserva em locacao (abre o formulario ja preenchido). */
function confirmarRetirada(reservaId) {
    const r = reservaPorId(reservaId);
    if (!r || r.status !== 'ativa') return toast('Esta reserva não está mais ativa.', 'erro');
    const presos = itensDe(r).filter(i => itemPreso(r, i));
    if (presos.length) {
        const nomes = presos.map(i => `${nomeItem(i)} (${itemPreso(r, i)})`);
        /* De um item por quantidade da para levar so uma parte */
        const nada = i => !i.qtd || itemPreso(r, i).startsWith('só 0 ');
        if (presos.length === itensDe(r).length && presos.every(nada)) return toast('Ainda indisponível: ' + nomes.join(', ') + '. Registre a devolução antes.', 'erro');
        if (!confirm(`Estes itens ainda não estão livres:\n${nomes.join('\n')}\n\nContinuar a retirada só com o que está livre? Você escolhe na próxima tela se estes continuam reservados.`)) return;
    }
    const hoje = hojeISO();
    fecharTodosModais();
    novaLocacao({
        reservaId: r.id,
        clienteId: r.clienteId,
        inicio: hoje,
        fim: String(r.fim) > hoje ? r.fim : somarDias(hoje, Math.max(1, diasEntre(r.inicio, r.fim))),
        itens: itensDe(r).map(i => ({ produtoId: i.produtoId, valor: Number(i.valor) || 0, qtd: i.qtd })),
        precoFechado: !!r.precoFechado,
        observacoes: r.observacoes || ''
    });
}

function cancelarReserva(reservaId) {
    const r = reservaPorId(reservaId);
    if (!r || r.status !== 'ativa') return;
    const sinal = totalPago(r);
    const modal = abrirModal({
        titulo: 'Cancelar reserva',
        tamanho: 'sm',
        corpo: `
            <form class="form" novalidate>
                <p><strong>${esc(nomeClienteDe(r))}</strong> <span class="muted">· ${fmtData(r.inicio)} → ${fmtData(r.fim)}</span></p>
                <div class="field">
                    <label>Motivo</label>
                    <input type="text" name="motivo" placeholder="Opcional">
                </div>
                ${sinal > 0 ? `
                <div class="field">
                    <label>Sinal recebido: ${dinheiro(sinal)} *</label>
                    <select name="destinoSinal">
                        <option value="">O que foi feito com o sinal?</option>
                        <option value="devolvido">Já devolvi ao cliente</option>
                        <option value="devolver">Ainda vou devolver</option>
                        <option value="retido">Fica com a empresa</option>
                    </select>
                </div>
                <div class="field" data-forma-sinal hidden>
                    <label>Como foi devolvido</label>
                    <select name="formaSinal">${opcoesSelect(FORMAS_PAGAMENTO, 'Pix')}</select>
                </div>` : ''}
                <div class="form-actions">
                    <button type="button" class="btn btn-ghost" data-fechar>Voltar</button>
                    <button type="submit" class="btn btn-primary">Confirmar cancelamento</button>
                </div>
            </form>`
    });
    const form = modal.corpo.querySelector('form');
    if (form.destinoSinal) form.destinoSinal.addEventListener('change', () => {
        form.querySelector('[data-forma-sinal]').hidden = form.destinoSinal.value !== 'devolvido';
    });
    form.addEventListener('submit', async e => {
        e.preventDefault();
        const atual = reservaPorId(reservaId);
        if (!atual || atual.status !== 'ativa') return toast('Esta reserva não está mais ativa.', 'erro');
        const destino = form.destinoSinal ? form.destinoSinal.value : '';
        if (form.destinoSinal && !destino) return toast('Diga o que foi feito com o sinal.', 'erro');
        const motivo = form.motivo.value.trim();
        const base = 'reservas/' + reservaId + '/';
        const atualizacoes = {
            [base + 'status']: 'cancelada',
            [base + 'canceladaEm']: Date.now(),
            [base + 'canceladaPor']: operadorAtual(),
            [base + 'motivoCancelamento']: motivo,
            [base + 'sinalRetido']: destino === 'retido' ? true : null
        };
        const textoSinal = { devolvido: 'devolvido ao cliente', devolver: 'a devolver', retido: 'ficou com a empresa' }[destino];
        adicionarEvento(atualizacoes, 'reserva_cancelada', atual, {
            reservaId,
            detalhe: `${fmtData(atual.inicio)} → ${fmtData(atual.fim)}${motivo ? ' · ' + motivo : ''}${textoSinal ? ` · sinal de ${dinheiro(totalPago(atual))} ${textoSinal}` : ''}`
        });
        if (destino === 'devolvido') {
            adicionarEstorno(atualizacoes, 'reservas', atual, {
                valor: totalPago(atual), data: hojeISO(), forma: form.formaSinal.value, observacao: 'Sinal de reserva cancelada'
            });
        }
        const ok = await salvarComBotao(form.querySelector('[type=submit]'), () => gravar(atualizacoes), 'Reserva cancelada.');
        if (ok) modal.fechar();
    });
}

async function reterSinal(reservaId) {
    if (!confirm('Confirmar que o sinal ficou com a empresa e não será devolvido?')) return;
    try {
        await gravar({ ['reservas/' + reservaId + '/sinalRetido']: true });
        toast('Registrado.', 'ok');
    } catch (err) {
        toast('Erro ao salvar: ' + err.message, 'erro');
    }
}

registrarPagina('reservas', { titulo: 'Reservas', render: renderReservas });

document.addEventListener('DOMContentLoaded', () => {
    const busca = document.getElementById('buscaReservas');
    if (busca) busca.addEventListener('input', renderReservas);
});
