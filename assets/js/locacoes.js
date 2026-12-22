'use strict';

/* =========================================================
   Pecas comuns dos formularios
   ========================================================= */

function htmlAtalhosPrazo() {
    return `
        <div class="atalhos" data-atalhos>
            <button type="button" class="chip" data-dias="7">7 dias</button>
            <button type="button" class="chip" data-dias="15">15 dias</button>
            <button type="button" class="chip" data-meses="1">1 mês</button>
            <button type="button" class="chip" data-meses="2">2 meses</button>
            <button type="button" class="chip" data-meses="3">3 meses</button>
        </div>`;
}

function ligarAtalhosPrazo(form, obterInicio, campoFim, aoMudar) {
    form.querySelector('[data-atalhos]').addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        const inicio = obterInicio();
        campoFim.value = b.dataset.dias ? somarDias(inicio, Number(b.dataset.dias)) : somarMeses(inicio, Number(b.dataset.meses));
        aoMudar();
    });
}

/* Equipamento livre para sair agora (nao locado e nao em manutencao). */
function produtoLivreAgora(p) {
    return !!p && p.disponivel !== false && !p.manutencao && !locacaoAtivaDoProduto(p.id);
}

/* =========================================================
   Lista de itens com preco (um valor por equipamento)
   O valor pode ser digitado por periodo ou por dia.
   ========================================================= */

function montarItensPreco(container, opcoes) {
    /* Modo 'fechado': um valor so para tudo (estado.fechado), dividido por igual entre as linhas ao gravar */
    const estado = {
        modo: 'periodo',
        fechado: '',
        itens: [] /* { chave, produtoId, nome, serie, qtd, valor (texto digitado), fixo } */
    };
    let modoEscolhido = false;
    let contador = 0;

    container.innerHTML = `
        <div class="itens-preco">
            <div class="itens-preco-topo">
                <div class="chips" data-modo>
                    <button type="button" class="chip active" data-m="periodo">Valor do período</button>
                    <button type="button" class="chip" data-m="dia">Valor por dia</button>
                    <button type="button" class="chip" data-m="fechado">Valor fechado</button>
                </div>
                <button type="button" class="btn btn-ghost btn-sm" data-igualar hidden>Mesmo valor para todos</button>
            </div>
            <div data-linhas></div>
            <div class="item-preco item-fechado" data-fechado hidden>
                <div class="item-preco-nome"><strong>Valor fechado de tudo</strong><small class="muted">Pelo período inteiro</small></div>
                <div class="item-preco-valor"><input type="number" step="0.01" min="0" inputmode="decimal" placeholder="R$ total" data-valor-fechado></div>
            </div>
        </div>`;

    const linhasEl = container.querySelector('[data-linhas]');
    const igualarEl = container.querySelector('[data-igualar]');

    function dias() { return opcoes.obterDias(); }

    const fechadoEl = container.querySelector('[data-fechado]');
    const campoFechado = container.querySelector('[data-valor-fechado]');
    campoFechado.addEventListener('input', () => { estado.fechado = campoFechado.value; atualizarCalculos(); });

    /* Divide o valor fechado; os centavos que sobram vao para a primeira linha */
    function parteFechada(item) {
        const total = arred(estado.fechado);
        const n = estado.itens.length;
        const parte = Math.floor(total * 100 / n + 1e-6) / 100;
        return estado.itens[0] === item ? arred(total - parte * (n - 1)) : parte;
    }

    function trocarModo(modo) {
        const d = dias();
        const soma = arred(estado.itens.reduce((s, i) => s + valorPeriodo(i), 0));
        if (modo === 'fechado') {
            if (soma > 0) estado.fechado = soma.toFixed(2);
        } else {
            const eraFechado = estado.modo === 'fechado';
            const temFechado = arred(estado.fechado) > 0;
            const novos = estado.itens.map(item => {
                const v = eraFechado ? (temFechado ? parteFechada(item) : NaN) : parseFloat(item.valor);
                if (isNaN(v)) return '';
                if (eraFechado) return modo === 'dia' && d > 0 ? arred(v / d).toFixed(2) : v.toFixed(2);
                if (d <= 0) return item.valor;
                return modo === 'dia' ? arred(v / d).toFixed(2) : arred(v * d).toFixed(2);
            });
            estado.itens.forEach((item, i) => { item.valor = novos[i]; });
        }
        estado.modo = modo;
        campoFechado.value = estado.fechado;
        container.querySelectorAll('[data-modo] .chip').forEach(c => c.classList.toggle('active', c.dataset.m === modo));
        render();
    }

    function valorPeriodo(item) {
        if (estado.modo === 'fechado') return parteFechada(item);
        const v = parseFloat(item.valor);
        if (isNaN(v)) return 0;
        return estado.modo === 'dia' ? arred(v * Math.max(0, dias())) : arred(v);
    }

    function valorDia(item) {
        if (estado.modo === 'fechado') return dias() > 0 ? arred(parteFechada(item) / dias()) : 0;
        const v = parseFloat(item.valor);
        if (isNaN(v)) return 0;
        const d = dias();
        return estado.modo === 'dia' ? arred(v) : (d > 0 ? arred(v / d) : 0);
    }

    function render() {
        const fechado = estado.modo === 'fechado';
        igualarEl.hidden = estado.itens.length < 2 || fechado;
        fechadoEl.hidden = !fechado || !estado.itens.length;
        if (!estado.itens.length) {
            linhasEl.innerHTML = `<p class="muted pad-sm">${esc(opcoes.textoVazio || 'Nenhum equipamento selecionado.')}</p>`;
            return;
        }
        linhasEl.innerHTML = estado.itens.map(item => `
            <div class="item-preco" data-chave="${esc(item.chave)}">
                <div class="item-preco-nome">
                    <strong>${item.qtd !== undefined && item.fixo ? esc(item.qtd) + '× ' : ''}${esc(item.nome)}</strong>
                    ${item.qtd === undefined ? `<small class="muted">Série ${esc(item.serie || '—')}</small>` : item.fixo ? '' : `
                    <label class="item-qtd">Quantidade <input type="number" min="1" step="1" inputmode="numeric" value="${esc(item.qtd)}" data-quantos></label>
                    <small data-livres></small>`}
                </div>
                <div class="item-preco-valor">
                    <input type="number" step="0.01" min="0" inputmode="decimal" placeholder="${estado.modo === 'dia' ? 'R$/dia' : 'R$ período'}" value="${esc(item.valor)}" data-valor${fechado ? ' hidden disabled' : ''}>
                    <small class="muted" data-calc></small>
                </div>
                ${item.fixo ? '<span></span>' : `<button type="button" class="icon-btn" title="Remover" data-remover>&times;</button>`}
            </div>`).join('');
        atualizarCalculos();
    }

    function atualizarCalculos() {
        linhasEl.querySelectorAll('.item-preco').forEach(linha => {
            const item = estado.itens.find(i => i.chave === linha.dataset.chave);
            if (!item) return;
            const livresEl = linha.querySelector('[data-livres]');
            if (livresEl && opcoes.livres) {
                const livres = opcoes.livres(item.produtoId);
                livresEl.textContent = `${Math.max(0, livres)} ${plural(livres, 'livre')} nestas datas`;
                livresEl.className = Number(item.qtd) > livres ? 'texto-perigo' : 'muted';
            }
            const calc = linha.querySelector('[data-calc]');
            if (estado.modo === 'fechado') { calc.textContent = ''; return; }
            if (item.valor === '' || isNaN(parseFloat(item.valor))) { calc.textContent = ''; return; }
            calc.textContent = estado.modo === 'dia'
                ? `= ${dinheiro(valorPeriodo(item))} no período`
                : (dias() > 0 ? `${dinheiro(valorDia(item))}/dia` : '');
        });
        if (opcoes.aoMudar) opcoes.aoMudar();
    }

    linhasEl.addEventListener('input', e => {
        const linha = e.target.closest('.item-preco');
        if (!linha || !e.target.matches('[data-valor], [data-quantos]')) return;
        const item = estado.itens.find(i => i.chave === linha.dataset.chave);
        if (item) item[e.target.matches('[data-quantos]') ? 'qtd' : 'valor'] = e.target.value;
        atualizarCalculos();
    });
    linhasEl.addEventListener('click', e => {
        if (!e.target.closest('[data-remover]')) return;
        const linha = e.target.closest('.item-preco');
        const item = estado.itens.find(i => i.chave === linha.dataset.chave);
        if (item) api.remover(item.produtoId);
    });
    container.querySelector('[data-modo]').addEventListener('click', e => {
        const b = e.target.closest('[data-m]');
        if (!b || b.dataset.m === estado.modo) return;
        modoEscolhido = true;
        trocarModo(b.dataset.m); /* converte os valores ja digitados */
    });
    igualarEl.addEventListener('click', () => {
        const primeiro = estado.itens.find(i => i.valor !== '' && !isNaN(parseFloat(i.valor)));
        if (!primeiro) return toast('Digite o valor do primeiro item.', 'alerta');
        estado.itens.forEach(i => { i.valor = primeiro.valor; });
        render();
    });

    const api = {
        adicionar(produto, valorInicial, chave, fixo, qtd) {
            if (estado.itens.some(i => i.produtoId === produto.id)) return;
            estado.itens.push({
                chave: chave || 'i' + (Date.now().toString(36)) + (contador++),
                produtoId: produto.id,
                nome: produto.nome,
                serie: produto.serie || '',
                valor: valorInicial !== undefined && valorInicial !== null && valorInicial !== '' ? arred(valorInicial).toFixed(2) : '',
                qtd: ehPorQuantidade(produto) || qtd ? String(qtd || '') : undefined,
                fixo: !!fixo
            });
            /* Cadeiras, mesas...: o normal e combinar um valor fechado */
            if (ehPorQuantidade(produto) && !modoEscolhido && !fixo && estado.itens.every(i => i.valor === '')) trocarModo('fechado');
            else render();
            const quantos = linhasEl.querySelectorAll('[data-quantos]');
            if (ehPorQuantidade(produto) && !qtd && quantos.length) return quantos[quantos.length - 1].focus();
            const inputs = linhasEl.querySelectorAll('[data-valor]');
            if (!fixo && inputs.length && valorInicial === undefined) inputs[inputs.length - 1].focus();
        },
        remover(produtoId) {
            estado.itens = estado.itens.filter(i => i.produtoId !== produtoId);
            render();
            if (opcoes.aoRemover) opcoes.aoRemover(produtoId);
        },
        tem(produtoId) { return estado.itens.some(i => i.produtoId === produtoId); },
        quantidade() { return estado.itens.length; },
        recalcular() { atualizarCalculos(); },
        modo() { return estado.modo; },
        tipoPreco() { return { dia: 'diaria', periodo: 'total', fechado: 'fechado' }[estado.modo]; },
        definirFechado(total) {
            modoEscolhido = true;
            trocarModo('fechado');
            estado.fechado = arred(total) > 0 ? arred(total).toFixed(2) : '';
            campoFechado.value = estado.fechado;
            atualizarCalculos();
        },
        quantos(produtoId) {
            const i = estado.itens.find(x => x.produtoId === produtoId);
            return i ? Number(i.qtd) || 0 : 0;
        },
        /* Itens por quantidade sem um numero inteiro valido */
        semQuantidade() { return estado.itens.filter(i => i.qtd !== undefined && !(inteiro(i.qtd) > 0)); },
        total() { return estado.modo === 'fechado' ? (estado.itens.length ? arred(estado.fechado) : 0) : arred(estado.itens.reduce((s, i) => s + valorPeriodo(i), 0)); },
        /* Itens que faltam valor */
        semValor() { return estado.modo === 'fechado' ? (arred(estado.fechado) > 0 ? [] : [{ nome: 'todos os itens (valor fechado)' }]) : estado.itens.filter(i => !(valorPeriodo(i) > 0)); },
        ler() {
            return estado.itens.map(i => ({
                chave: i.chave,
                produtoId: i.produtoId,
                nome: i.nome,
                rotulo: (i.qtd ? i.qtd + '× ' : '') + i.nome,
                serie: i.serie,
                qtd: i.qtd === undefined ? null : Number(i.qtd),
                valor: valorPeriodo(i),
                valorDiario: valorDia(i)
            }));
        }
    };
    render();
    return api;
}

/* Seletor de equipamentos (lista com filtro); clique adiciona/remove. */
function montarSeletorEquip(container, opcoes) {
    container.innerHTML = `
        <div class="seletor-equip">
            <div class="seletor-filtros">
                <select data-cat>
                    <option value="">Todas as categorias</option>
                    ${opcoesSelect([...Object.keys(CATEGORIAS), CATEGORIA_QUANTIDADE])}
                </select>
                <input type="search" data-busca placeholder="Buscar equipamento..." autocomplete="off">
            </div>
            <div class="seletor-lista" data-lista></div>
        </div>`;
    const cat = container.querySelector('[data-cat]');
    const busca = container.querySelector('[data-busca]');
    const lista = container.querySelector('[data-lista]');
    if (opcoes.categoriaInicial) cat.value = opcoes.categoriaInicial;

    function render() {
        const termo = normalizar(busca.value);
        let itens = dados.produtos;
        if (cat.value) itens = itens.filter(p => p.categoria === cat.value);
        if (termo) itens = itens.filter(p => normalizar(p.nome + ' ' + p.serie + ' ' + labelCategoria(p) + ' ' + textoSpecs(p)).includes(termo));
        const comStatus = itens.map(p => ({ p, bloqueio: opcoes.bloqueio(p) }))
            .filter(x => !x.bloqueio || opcoes.mostrarBloqueados || opcoes.selecionado(x.p.id))
            .sort((a, b) => (a.bloqueio ? 1 : 0) - (b.bloqueio ? 1 : 0) || normalizar(a.p.nome).localeCompare(normalizar(b.p.nome)));

        if (!comStatus.length) {
            lista.innerHTML = `<p class="muted pad">${esc(opcoes.textoVazio || 'Nenhum equipamento disponível com esse filtro.')}</p>`;
            return;
        }
        lista.innerHTML = comStatus.map(({ p, bloqueio }) => {
            const sel = opcoes.selecionado(p.id);
            return `
                <button type="button" class="item-escolha${sel ? ' selecionado' : ''}${bloqueio && !sel ? ' bloqueado' : ''}" data-id="${esc(p.id)}"${bloqueio && !sel ? ' disabled' : ''}>
                    <span class="item-titulo">${sel ? '✓ ' : ''}${esc(p.nome)}</span>
                    <span class="item-sub">${ehPorQuantidade(p) ? `${Math.max(0, opcoes.livres(p.id))} livres nestas datas` : `${esc(labelCategoria(p))} · Série ${esc(p.serie)}`}${resumoSpecs(p) ? ' · ' + esc(resumoSpecs(p)) : p.categoria === 'Notebooks' && p.temPlacaVideo ? ' · GPU' : ''}${bloqueio ? ` · <span class="texto-alerta">${esc(bloqueio)}</span>` : ''}</span>
                </button>`;
        }).join('');
    }

    lista.addEventListener('click', e => {
        const b = e.target.closest('.item-escolha');
        if (!b || b.disabled) return;
        opcoes.alternar(b.dataset.id);
        render();
    });
    cat.addEventListener('change', render);
    busca.addEventListener('input', render);
    render();
    return { render };
}

/* =========================================================
   Nova locacao (um ou varios equipamentos)
   ========================================================= */

function novaLocacao(pre) {
    pre = pre || {};
    if (!dadosProntos()) { toast('Aguarde, carregando dados...'); return; }
    if (!dados.clientes.length) {
        toast('Cadastre um cliente primeiro.', 'alerta');
        abrirFormCliente();
        return;
    }

    const clientesOrdenados = [...dados.clientes].sort((a, b) => normalizar(a.nome).localeCompare(normalizar(b.nome)));
    const hoje = hojeISO();
    const reserva = pre.reservaId ? reservaPorId(pre.reservaId) : null;
    const inicioPadrao = pre.inicio || hoje;
    const fimPadrao = pre.fim && pre.fim > inicioPadrao ? pre.fim : somarDias(inicioPadrao, 7);
    const sinal = reserva ? totalPago(reserva) : 0;

    const modal = abrirModal({
        titulo: reserva ? 'Retirada da reserva' : 'Nova locação',
        tamanho: 'lg',
        corpo: `
            <form class="form" novalidate>
                ${reserva ? `<p class="hint">Reserva de ${fmtData(reserva.inicio)} → ${fmtData(reserva.fim)}. Confira os itens, datas e valores e confirme.${sinal > 0 ? ` O sinal de <strong>${dinheiro(sinal)}</strong> já recebido entra como pagamento desta locação.` : ''}</p>` : ''}
                <div class="field">
                    <label>Cliente *</label>
                    <select name="clienteId" required>
                        <option value="">Selecione o cliente...</option>
                        ${clientesOrdenados.map(c => `<option value="${esc(c.id)}"${c.id === pre.clienteId ? ' selected' : ''}>${esc(c.nome)}${c.telefone ? ' — ' + esc(c.telefone) : ''}</option>`).join('')}
                    </select>
                </div>
                <div data-aviso-cliente></div>

                <div class="form-grid">
                    <div class="field">
                        <label>Início *</label>
                        <input type="date" name="inicio" value="${inicioPadrao}" required>
                    </div>
                    <div class="field">
                        <label>Devolução prevista *</label>
                        <input type="date" name="fim" value="${fimPadrao}" required>
                    </div>
                </div>
                ${htmlAtalhosPrazo()}

                <div class="field">
                    <label>Equipamentos * <small class="muted">(clique para adicionar quantos quiser)</small></label>
                    <div data-seletor></div>
                </div>

                <div class="field">
                    <label>Itens e valores</label>
                    <div data-itens></div>
                </div>

                <div class="field">
                    <label>Onde o equipamento vai ficar *</label>
                    <input type="text" name="enderecoUso" placeholder="Rua, número, bairro, cidade" autocomplete="off">
                    <small class="muted">Vem do cadastro do cliente. Mude se for para outro lugar (evento, empresa...).</small>
                </div>

                <label class="check check-linha"><input type="checkbox" name="comEntrega"> Nós vamos entregar (entra na Agenda)</label>
                <div class="entrega-box" data-entrega hidden>
                    <div class="form-grid">
                        <div class="field">
                            <label>Data da entrega *</label>
                            <input type="date" name="dataEntrega" value="${inicioPadrao}">
                        </div>
                        <div class="field">
                            <label>Horário</label>
                            <input type="time" name="horaEntrega">
                        </div>
                        <div class="field">
                            <label>Taxa de entrega (R$)</label>
                            <input type="number" name="taxaEntrega" step="0.01" min="0" inputmode="decimal" placeholder="Vazio = sem taxa">
                        </div>
                        <div class="field">
                            <label>Quem vai</label>
                            <input type="text" name="quemEntrega" list="listaEquipeEntrega" placeholder="Opcional" autocomplete="off">
                            ${htmlListaEquipe('listaEquipeEntrega')}
                        </div>
                    </div>
                    <div class="field">
                        <label>Observação da entrega</label>
                        <input type="text" name="obsEntrega" placeholder="Ex: falar com a portaria">
                    </div>
                </div>
                ${reserva ? '<div data-restantes></div>' : ''}
                <p class="hint resumo-valor" data-resumo-valor></p>

                <div data-pagamento-inicial></div>

                <div class="field">
                    <label>Contrato (opcional)</label>
                    <input type="file" name="contrato" accept=".pdf,.doc,.docx,.txt,.jpg,.jpeg,.png">
                </div>

                <div class="field">
                    <label>Observações</label>
                    <textarea name="observacoes" rows="2" placeholder="Acessórios entregues, combinados..."></textarea>
                </div>

                <div class="form-actions">
                    <button type="button" class="btn btn-ghost" data-fechar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">${reserva ? 'Confirmar retirada' : 'Confirmar locação'}</button>
                </div>
            </form>`
    });

    const form = modal.corpo.querySelector('form');
    const campoInicio = form.inicio;
    const campoFim = form.fim;
    const resumoEl = form.querySelector('[data-resumo-valor]');
    const obterDias = () => diasEntre(campoInicio.value, campoFim.value);
    let manterReserva = true;

    /* Motivo pelo qual um equipamento nao pode sair nestas datas (ou ''). */
    const livres = id => livresParaSair(id, campoInicio.value, campoFim.value, { reservaId: pre.reservaId });
    function bloqueio(p, qtd) {
        if (ehPorQuantidade(p)) return motivoFalta(livres(p.id), qtd || 1);
        if (p.manutencao) return 'em manutenção';
        if (!produtoLivreAgora(p)) {
            const l = locacaoAtivaDoProduto(p.id);
            return l ? `locado até ${fmtDataCurta(fimAtual(l))}` : 'indisponível';
        }
        if (typeof conflitoReserva === 'function') {
            const r = conflitoReserva(p.id, campoInicio.value, campoFim.value, pre.reservaId);
            if (r) return `reservado a partir de ${fmtDataCurta(r.inicio)}`;
        }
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
        categoriaInicial: pre.produtoId && produtoPorId(pre.produtoId) ? produtoPorId(pre.produtoId).categoria : '',
        selecionado: id => itensCtl.tem(id),
        bloqueio: p => bloqueio(p),
        livres,
        mostrarBloqueados: true,
        alternar: id => {
            if (itensCtl.tem(id)) itensCtl.remover(id);
            else itensCtl.adicionar(produtoPorId(id));
        }
    });

    if (pre.produtoId && produtoPorId(pre.produtoId) && !bloqueio(produtoPorId(pre.produtoId))) {
        itensCtl.adicionar(produtoPorId(pre.produtoId));
        seletor.render();
    }
    /* Itens vindos de uma reserva (com o valor combinado, se houver) */
    (pre.itens || []).forEach(it => {
        const p = produtoPorId(it.produtoId);
        if (p && !bloqueio(p)) itensCtl.adicionar(p, it.valor > 0 ? it.valor : null, null, false, it.qtd ? Math.min(it.qtd, livres(p.id)) : null);
    });
    if (pre.precoFechado) itensCtl.definirFechado((pre.itens || []).filter(it => itensCtl.tem(it.produtoId)).reduce((s, it) => s + (it.valor || 0), 0));
    if (pre.itens) seletor.render();

    function taxaEntrega() {
        return form.comEntrega.checked ? arred(form.taxaEntrega.value) : 0;
    }

    /* Itens da reserva que nao estao indo nesta retirada */
    function restantesDaReserva() {
        const r = reserva ? reservaPorId(reserva.id) : null;
        if (!r) return [];
        return itensDe(r).map(i => {
            if (!itensCtl.tem(i.produtoId)) return i;
            const falta = i.qtd ? i.qtd - itensCtl.quantos(i.produtoId) : 0;
            return falta > 0 ? { ...i, qtd: falta, qtdReservada: i.qtd } : null;
        }).filter(Boolean);
    }
    function mostrarRestantes() {
        const el = form.querySelector('[data-restantes]');
        if (!el) return;
        const restantes = restantesDaReserva();
        el.innerHTML = restantes.length ? `
            <div class="entrega-box caixa-aviso">
                <p><strong>Ficam para depois:</strong> ${esc(restantes.map(nomeItem).join(', '))}</p>
                <label class="check"><input type="checkbox" name="manterReserva"${manterReserva ? ' checked' : ''}> Manter reservado para este cliente <small class="muted">(desmarque para liberar)</small></label>
            </div>` : '';
    }
    form.addEventListener('change', e => { if (e.target.name === 'manterReserva') manterReserva = e.target.checked; });

    function atualizarResumo() {
        mostrarRestantes();
        const dias = obterDias();
        if (dias <= 0) {
            resumoEl.innerHTML = '<span class="texto-perigo">A devolução precisa ser depois do início.</span>';
            return;
        }
        const subtotal = itensCtl.total();
        const taxa = taxaEntrega();
        const n = itensCtl.quantidade();
        resumoEl.innerHTML = `${dias} ${plural(dias, 'dia')}` +
            (n ? ` · ${n} ${plural(n, 'item', 'itens')}` : '') +
            (subtotal > 0 ? ` · ${dinheiro(subtotal)}` : '') +
            (taxa > 0 ? ` + entrega ${dinheiro(taxa)}` : '') +
            (subtotal + taxa > 0 ? ` · Total <strong>${dinheiro(subtotal + taxa)}</strong>` : '') +
            (campoInicio.value > hojeISO() ? '<br><span class="texto-alerta">O início é no futuro, mas o equipamento já fica como locado a partir de hoje. Se ele só sai nesse dia, prefira fazer uma reserva.</span>' : '');
    }
    /* usado pelo pagamento inicial para comparar com o total */
    form.totalLocacao = () => arred(itensCtl.total() + taxaEntrega());

    const aoMudarDatas = () => { itensCtl.recalcular(); seletor.render(); atualizarResumo(); };
    campoInicio.addEventListener('change', aoMudarDatas);
    campoFim.addEventListener('change', aoMudarDatas);
    form.taxaEntrega.addEventListener('input', atualizarResumo);
    form.comEntrega.addEventListener('change', () => {
        form.querySelector('[data-entrega]').hidden = !form.comEntrega.checked;
        if (form.comEntrega.checked) form.taxaEntrega.focus();
        atualizarResumo();
    });
    /* A data da entrega acompanha o inicio, ate ser mudada a mao */
    let dataEntregaManual = false;
    form.dataEntrega.addEventListener('change', () => { dataEntregaManual = true; });
    campoInicio.addEventListener('change', () => { if (!dataEntregaManual) form.dataEntrega.value = campoInicio.value; });

    /* Avisos do cliente e endereco do cadastro (sem apagar o que foi digitado) */
    let enderecoAutomatico = '';
    function atualizarCliente() {
        const cli = clientePorId(form.clienteId.value);
        form.querySelector('[data-aviso-cliente]').innerHTML = htmlAvisoCliente(cli);
        const doCadastro = (cli && cli.endereco) || '';
        if (form.enderecoUso.value === enderecoAutomatico) form.enderecoUso.value = doCadastro;
        enderecoAutomatico = doCadastro;
    }
    form.clienteId.addEventListener('change', atualizarCliente);
    modal.atualizar = atualizarCliente; /* cadastro completado em outra janela */
    atualizarCliente();
    ligarAtalhosPrazo(form, () => campoInicio.value, campoFim, aoMudarDatas);

    if (typeof montarPagamentoInicial === 'function') montarPagamentoInicial(form.querySelector('[data-pagamento-inicial]'));
    atualizarResumo();

    form.addEventListener('submit', async e => {
        e.preventDefault();
        const cliente = clientePorId(form.clienteId.value);
        const dias = obterDias();
        const itens = itensCtl.ler();

        if (!cliente) return toast('Selecione o cliente.', 'erro');
        if (dias <= 0) return toast('A data de devolução precisa ser depois do início.', 'erro');
        if (!itens.length) return toast('Selecione pelo menos um equipamento.', 'erro');
        const semQtd = itensCtl.semQuantidade();
        if (semQtd.length) return toast(`Informe a quantidade de: ${semQtd.map(i => i.nome).join(', ')}.`, 'erro');
        const semValor = itensCtl.semValor();
        if (semValor.length) return toast(`Informe o valor de: ${semValor.map(i => i.nome).join(', ')}.`, 'erro');
        for (const it of itens) {
            const motivo = bloqueio(produtoPorId(it.produtoId) || { id: it.produtoId, disponivel: false }, it.qtd);
            if (motivo) return toast(`${it.nome}: ${motivo}.`, 'erro');
        }
        const enderecoUso = form.enderecoUso.value.trim();
        if (!enderecoUso) return toast('Informe onde o equipamento vai ficar.', 'erro');
        const taxa = taxaEntrega();
        if (form.comEntrega.checked) {
            if (!form.dataEntrega.value) return toast('Informe a data da entrega.', 'erro');
            if (form.dataEntrega.value > campoFim.value) return toast('A entrega não pode ser depois da devolução.', 'erro');
            if (taxa < 0) return toast('Taxa de entrega inválida.', 'erro');
            if (!taxa && !confirm('Entrega sem taxa. Confirmar que não vai cobrar pela entrega?')) return;
        }
        if (!confirmarCliente(cliente)) return;

        const arquivo = form.contrato.files[0];
        if (arquivo && arquivo.size > TAMANHO_MAX_CONTRATO) return toast('Contrato muito grande (máximo 5 MB).', 'erro');

        const id = novoId();
        const total = arred(itens.reduce((s, i) => s + i.valor, 0));
        const periodo = {
            inicio: campoInicio.value,
            fim: campoFim.value,
            valor: total,
            valorDiario: arred(total / dias),
            tipoPreco: itensCtl.tipoPreco(),
            itens: {},
            criadoEm: Date.now()
        };
        const itensObj = {};
        itens.forEach((it, ordem) => {
            periodo.itens[it.chave] = it.valor;
            itensObj[it.chave] = { produtoId: it.produtoId, nome: it.nome, serie: it.serie || '', qtd: it.qtd, devolucaoId: null, ordem };
        });

        const locacao = {
            id,
            produtoId: itens[0].produtoId,
            produtoNome: itens[0].nome,
            produtoSerie: itens[0].serie || '',
            clienteId: cliente.id,
            clienteNome: cliente.nome,
            itens: itensObj,
            ativo: true,
            criadoEm: Date.now(),
            observacoes: form.observacoes.value.trim(),
            temContrato: false,
            dataDevolucaoReal: null,
            localUso: { endereco: enderecoUso, observacao: '' },
            ...camposResumo([periodo])
        };
        if (form.comEntrega.checked) {
            const entrega = novaTarefa('entrega', {
                data: form.dataEntrega.value,
                hora: form.horaEntrega.value,
                endereco: enderecoUso,
                responsavel: form.quemEntrega.value.trim(),
                observacao: form.obsEntrega.value.trim()
            });
            /* Locacao lancada depois: a entrega ja aconteceu */
            if (entrega.data < hojeISO()) Object.assign(entrega, { status: 'feito', fechadoEm: Date.now(), fechadoPor: operadorAtual() });
            locacao.agenda = { [entrega.id]: entrega };
        }
        if (taxa > 0) {
            locacao.taxaEntrega = {
                valor: taxa,
                endereco: enderecoUso,
                observacao: form.obsEntrega.value.trim()
            };
        }

        if (typeof lerPagamentoInicial === 'function') {
            const pag = lerPagamentoInicial(form);
            if (pag === false) return;
            if (pag) locacao.pagamentos = { [pag.id]: pag };
        }
        if (pre.observacoes && !locacao.observacoes) locacao.observacoes = pre.observacoes;
        if (pre.reservaId) {
            const r = reservaPorId(pre.reservaId);
            if (!r || r.status !== 'ativa') return toast('Esta reserva não está mais ativa.', 'erro');
            /* Sinal recebido na reserva passa a ser pagamento da locacao (mesmo id, sem duplicar no historico) */
            pagamentosDe(r).forEach(p => {
                locacao.pagamentos = locacao.pagamentos || {};
                locacao.pagamentos[p.id] = { ...p, observacao: p.observacao || 'Sinal da reserva' };
            });
            locacao.reservaId = r.id;
        }

        const atualizacoes = { ['locacoes/' + id]: locacao };
        let avisoRestantes = '';
        itens.filter(it => !it.qtd).forEach(it => {
            atualizacoes['produtos/' + it.produtoId + '/disponivel'] = false;
            atualizacoes['produtos/' + it.produtoId + '/locacaoId'] = id;
        });
        if (pre.reservaId) {
            const base = 'reservas/' + pre.reservaId + '/';
            const restantes = restantesDaReserva();
            if (restantes.length && manterReserva) {
                /* A reserva continua ativa so com o que ficou. O sinal ja foi para a locacao. */
                itensDe(reservaPorId(pre.reservaId)).forEach(i => {
                    const resto = restantes.find(x => x.chave === i.chave);
                    if (!resto) atualizacoes[base + 'itens/' + i.chave] = null;
                    else if (resto.qtdReservada) {
                        /* Levou so uma parte: fica reservado o que falta, valendo o que ainda nao foi cobrado */
                        atualizacoes[base + 'itens/' + i.chave + '/qtd'] = resto.qtd;
                        atualizacoes[base + 'itens/' + i.chave + '/valor'] = Math.max(0, arred((Number(i.valor) || 0) - itens.find(x => x.produtoId === i.produtoId).valor));
                    }
                });
                atualizacoes[base + 'pagamentos'] = null;
                atualizacoes[base + 'retiradas/' + id] = Date.now();
                atualizacoes[base + 'ultimaRetirada'] = id; /* conferido nas regras do Firebase */
            } else {
                atualizacoes[base + 'status'] = 'convertida';
                atualizacoes[base + 'locacaoId'] = id;
                atualizacoes[base + 'convertidaEm'] = Date.now();
            }
            if (restantes.length) avisoRestantes = ` · ${manterReserva ? 'continuam reservados' : 'liberados da reserva'}: ` + restantes.map(nomeItem).join(', ');
        }
        adicionarEvento(atualizacoes, 'locacao', locacao, {
            data: periodo.inicio,
            valor: arred(total + taxa),
            detalhe: `Preço 1: ${fmtData(periodo.inicio)} → ${fmtData(periodo.fim)} · ` +
                itens.map(i => i.rotulo + (periodo.tipoPreco === 'fechado' ? '' : ` (${dinheiro(i.valor)})`)).join(', ') +
                (periodo.tipoPreco === 'fechado' ? ` · valor fechado ${dinheiro(total)}` : '') +
                (taxa > 0 ? ` · entrega ${dinheiro(taxa)}${locacao.taxaEntrega.endereco ? ' em ' + locacao.taxaEntrega.endereco : ''}` : '') +
                (pre.reservaId ? ' · retirada da reserva' + avisoRestantes : '')
        });
        toArray(locacao.pagamentos).filter(pag => !pre.reservaId || !(reservaPorId(pre.reservaId).pagamentos || {})[pag.id]).forEach(pag => {
            adicionarEvento(atualizacoes, 'pagamento', locacao, {
                data: pag.data, valor: pag.valor, forma: pag.forma,
                recebidoPor: pag.recebidoPor, pagamentoId: pag.id, detalhe: pag.observacao
            });
        });

        const ok = await salvarComBotao(form.querySelector('[type=submit]'), () => gravar(atualizacoes), 'Locação criada!');
        if (!ok) return;
        modal.fechar();
        if (arquivo) salvarContrato(id, arquivo);
    });

    return { modal, form, itensCtl, seletor };
}

/* =========================================================
   Detalhes da locacao
   ========================================================= */

function htmlPeriodos(loc) {
    const periodos = periodosDe(loc);
    const itens = itensDe(loc);
    const varios = itens.length > 1;
    let html = '<div class="periodos">';
    periodos.forEach((p, i) => {
        const dias = diasEntre(p.inicio, p.fim);
        let detalheItens = '';
        if (p.tipoPreco === 'fechado') detalheItens = '<div class="periodo-itens"><span>Valor fechado</span></div>';
        else if (varios && p.itens) {
            detalheItens = '<div class="periodo-itens">' + itens
                .filter(it => p.itens[it.chave] !== undefined)
                .map(it => `<span>${esc(nomeItem(it))} <strong>${dinheiro(p.itens[it.chave])}</strong></span>`).join('') + '</div>';
        }
        html += `
            <div class="periodo">
                <span class="periodo-num">Preço ${i + 1}</span>
                <span class="periodo-datas">${fmtData(p.inicio)} → ${fmtData(p.fim)} <small class="muted">(${dias} ${plural(dias, 'dia')}${p.valorDiario ? ' · ' + dinheiro(p.valorDiario) + '/dia' : ''})</small>${detalheItens}</span>
                <strong class="periodo-valor">${dinheiro(p.valor)}</strong>
            </div>`;
    });
    if (taxaEntregaDe(loc) > 0) {
        html += `
            <div class="periodo">
                <span class="periodo-num">Entrega</span>
                <span class="periodo-datas">${esc((loc.taxaEntrega && loc.taxaEntrega.endereco) || 'Taxa de entrega')}</span>
                <strong class="periodo-valor">${dinheiro(taxaEntregaDe(loc))}</strong>
            </div>`;
    }
    devolucoesDe(loc).forEach(d => {
        if (d.taxaRetirada && Number(d.taxaRetirada.valor) > 0) {
            html += `
                <div class="periodo">
                    <span class="periodo-num">Retirada</span>
                    <span class="periodo-datas">${esc(d.taxaRetirada.endereco || 'Taxa de retirada')} <small class="muted">(${fmtData(d.data)})</small></span>
                    <strong class="periodo-valor">${dinheiro(d.taxaRetirada.valor)}</strong>
                </div>`;
        }
        if (d.cobrancaPerda && Number(d.cobrancaPerda.valor) > 0) {
            html += `
                <div class="periodo periodo-ajuste">
                    <span class="periodo-num">Perda/quebra</span>
                    <span class="periodo-datas">${esc(d.cobrancaPerda.detalhe || '')} <small class="muted">(${fmtData(d.data)})</small></span>
                    <strong class="periodo-valor">+ ${dinheiro(d.cobrancaPerda.valor)}</strong>
                </div>`;
        }
        const ajuste = arred(d.ajuste);
        if (ajuste) {
            html += `
                <div class="periodo periodo-ajuste">
                    <span class="periodo-num">${ajuste < 0 ? 'Desconto' : 'Acréscimo'}</span>
                    <span class="periodo-datas">${esc(d.ajusteMotivo || 'Ajuste na devolução')} <small class="muted">(${fmtData(d.data)})</small></span>
                    <strong class="periodo-valor">${ajuste < 0 ? '− ' : '+ '}${dinheiro(Math.abs(ajuste))}</strong>
                </div>`;
        }
    });
    if (loc.cancelada && totalSemAjuste(loc) !== totalDevido(loc)) {
        html += `
            <div class="periodo periodo-ajuste">
                <span class="periodo-num">Cancelada</span>
                <span class="periodo-datas">${loc.cancelada.retido ? 'Só o valor já recebido foi mantido' : 'Nada será cobrado'}</span>
                <strong class="periodo-valor">${totalSemAjuste(loc) > totalDevido(loc) ? '− ' : '+ '}${dinheiro(Math.abs(totalSemAjuste(loc) - totalDevido(loc)))}</strong>
            </div>`;
    }
    html += `
            <div class="periodo periodo-total">
                <span class="periodo-num">Total</span>
                <span></span>
                <strong class="periodo-valor">${dinheiro(totalDevido(loc))}</strong>
            </div>
        </div>`;
    return html;
}

function htmlResumoFinanceiro(loc) {
    const saldo = saldoDe(loc);
    return `
        <div class="resumo-fin">
            <div><span>Total</span><strong>${dinheiro(totalDevido(loc))}</strong></div>
            <div><span>Pago</span><strong class="texto-ok">${dinheiro(totalPago(loc))}</strong></div>
            <div><span>${saldo < 0 ? 'Crédito' : 'A receber'}</span><strong class="${saldo > 0 ? 'texto-perigo' : ''}">${dinheiro(Math.abs(saldo))}</strong></div>
        </div>`;
}

function htmlItensLocacao(loc) {
    const itens = itensDe(loc);
    const devs = devolucoesDe(loc);
    const ultimo = periodosDe(loc).slice(-1)[0];
    return '<div class="periodos">' + itens.map(it => {
        const p = produtoPorId(it.produtoId);
        const dev = it.devolucaoId ? devs.find(d => d.id === it.devolucaoId) : null;
        const cond = dev && dev.condicoes ? dev.condicoes[it.chave] : '';
        const status = loc.cancelada ? badge('Cancelado', 'neutro') : !it.devolucaoId
            ? badge(it.qtd ? pendenteDe(loc, it) + ' com o cliente' : 'Com o cliente', 'info')
            : badge('Devolvido' + (dev ? ' ' + fmtDataCurta(dev.data) : ''), cond === 'Danificado' ? 'perigo' : cond === 'Pequenos danos' ? 'alerta' : 'ok');
        return `
            <div class="periodo">
                <span class="periodo-num">${p && !it.qtd ? esc(p.categoria || 'Item') : 'Item'}</span>
                <span class="periodo-datas">${esc(nomeItem(it))} <small class="muted">${it.qtd ? '' : '· ' + esc(textoSerie({ serie: it.serie || (p && p.serie) }))}${cond ? ' · ' + esc(cond) : ''}</small></span>
                <span class="periodo-valor">${!it.devolucaoId && itens.length > 1 && ultimo.tipoPreco !== 'fechado' ? `<small class="muted">${dinheiro(valorItemNoPeriodo(ultimo, it.chave, loc))}</small> ` : ''}${status}</span>
            </div>`;
    }).join('') + '</div>';
}

/* Condicao na devolucao de uma locacao com um item so (com varios, aparece na lista de itens). */
function condicaoUnica(dev) {
    const cond = Object.values(dev.condicoes || {})[0];
    if (!cond) return '';
    return badge(cond, cond === 'Danificado' ? 'perigo' : cond === 'Pequenos danos' ? 'alerta' : 'ok') + ' ';
}

function htmlDevolucoes(loc) {
    const devs = devolucoesDe(loc);
    if (!devs.length) return '';
    const itens = itensDe(loc);
    /* So a devolucao mais recente pode ser desfeita, para nao bagunçar o que veio depois */
    const ultima = devs.reduce((a, b) => ((b.registradoEm || 0) >= (a.registradoEm || 0) ? b : a));
    return `<h3 class="secao-titulo">${devs.length > 1 ? 'Devoluções' : 'Devolução'}</h3>` + devs.map(d => {
        const nomes = d.itens.map(ch => {
            const it = itens.find(i => i.chave === ch);
            const q = (d.quantidades || {})[ch];
            return it ? (q ? `${nomeBase(it)}: ${textoQuantidades(q)}` : nomeItem(it)) : ch;
        });
        return `
            <div class="dev-bloco">
                <div class="dev-bloco-topo">
                    <strong>${fmtData(d.data)}</strong>
                    ${d === ultima && ehAdmin() ? `<button class="btn btn-ghost btn-sm" onclick="desfazerDevolucao('${esc(loc.id)}','${esc(d.id)}')">Desfazer</button>` : ''}
                </div>
                <div class="muted">${itens.length > 1 || d.quantidades ? esc(nomes.join(', ')) + ' · ' : condicaoUnica(d)}Recebido por ${esc(d.recebidoPor || '—')}${d.observacao ? ' · ' + esc(d.observacao) : ''}</div>
            </div>`;
    }).join('');
}

function abrirDetalhesLocacao(locacaoId) {
    abrirModal({
        titulo: 'Locação',
        tamanho: 'lg',
        atualizar(modal) {
            const loc = locacaoPorId(locacaoId);
            if (!loc) {
                modal.corpo.innerHTML = vazio('Locação não encontrada.');
                return;
            }
            const cliente = clientePorId(loc.clienteId);
            const itens = itensDe(loc);
            const sit = situacaoDe(loc);
            const pag = statusPagamento(loc);
            const local = localDe(loc);
            const atraso = atrasoDe(loc);
            modal.definirTitulo(nomeProdutoDe(loc));
            const produtoUnico = itens.length === 1 && !itens[0].qtd ? produtoPorId(itens[0].produtoId) : null;

            modal.corpo.innerHTML = `
                <div class="det-topo">
                    <div>
                        <div class="det-cliente">${esc(nomeClienteDe(loc))}</div>
                        <div class="muted">${cliente && cliente.telefone ? esc(cliente.telefone) : ''}${produtoUnico ? ' · ' + esc(labelCategoria(produtoUnico)) + ' · Série ' + esc(produtoUnico.serie) : ''}</div>
                    </div>
                    <div class="det-badges">${badge(sit.texto, sit.classe)} ${loc.cancelada && !saldoDe(loc) ? '' : badge(pag.texto, pag.classe)}</div>
                </div>

                ${loc.cancelada ? `<p class="obs">Cancelada em ${fmtData(isoDe(new Date(loc.cancelada.em)))} por ${esc(loc.cancelada.por || '—')}: ${esc(loc.cancelada.motivo)}</p>` : ''}
                ${cliente && cliente.naoAlugar ? htmlAvisoCliente(cliente) : ''}

                ${loc.ativo ? `
                    <h3 class="secao-titulo">Onde está</h3>
                    <div class="linha-acoes">
                        <span>${local.endereco ? esc(local.endereco) : '<span class="texto-alerta">Endereço não informado</span>'}${local.observacao ? ` <small class="muted">· ${esc(local.observacao)}</small>` : ''}${local.origem ? ` <small class="muted">(${esc(local.origem)})</small>` : ''}</span>
                        ${htmlLinkMapa(local.endereco)}
                        <button class="btn btn-ghost btn-sm" onclick="abrirLocal('${esc(loc.id)}')">${local.endereco ? 'Alterar' : 'Informar'}</button>
                    </div>` : ''}

                ${htmlAgendaLocacao(loc)}
                ${htmlContatosLocacao(loc)}

                ${itens.length > 1 || itens[0].qtd ? `<h3 class="secao-titulo">${itens.some(i => i.qtd) ? 'Itens' : 'Equipamentos'} (${itens.length})</h3>${htmlItensLocacao(loc)}` : ''}

                <h3 class="secao-titulo">Períodos e valores</h3>
                ${htmlPeriodos(loc)}

                <h3 class="secao-titulo">Financeiro</h3>
                ${htmlResumoFinanceiro(loc)}
                ${atraso.valor > 0 ? `<p class="hint hint-solto">${htmlAtraso(loc)} até hoje: ${atraso.dias} ${plural(atraso.dias, 'dia')} × ${dinheiro(atraso.diaria)}. É uma estimativa e ainda não está no total. Você decide se cobra ao registrar a devolução.</p>` : ''}
                <div data-extra-pagamentos></div>

                ${htmlDevolucoes(loc)}

                ${loc.observacoes ? `
                    <h3 class="secao-titulo">Observações</h3>
                    <p class="obs">${esc(loc.observacoes)}</p>` : ''}

                <h3 class="secao-titulo">Taxa de entrega</h3>
                <div class="linha-acoes">
                    ${loc.cancelada ? '<span class="muted">Locação cancelada.</span>' : taxaEntregaDe(loc) > 0
                        ? `<span>${dinheiro(taxaEntregaDe(loc))}${loc.taxaEntrega.endereco ? ' · ' + esc(loc.taxaEntrega.endereco) : ''}${loc.taxaEntrega.observacao ? ' <small class="muted">· ' + esc(loc.taxaEntrega.observacao) + '</small>' : ''}</span>
                           <button class="btn btn-ghost btn-sm" onclick="abrirTaxaEntrega('${esc(loc.id)}')">Alterar</button>`
                        : `<span class="muted">Sem taxa.</span>
                           <button class="btn btn-sm" onclick="abrirTaxaEntrega('${esc(loc.id)}')">Adicionar taxa de entrega</button>`}
                </div>

                <h3 class="secao-titulo">Contrato</h3>
                <div class="linha-acoes">
                    ${loc.temContrato
                        ? `<button class="btn btn-sm" onclick="baixarContrato('${esc(loc.id)}')">Baixar contrato</button>
                           <button class="btn btn-ghost btn-sm" onclick="abrirAnexarContrato('${esc(loc.id)}')">Substituir</button>`
                        : `<span class="muted">Nenhum contrato anexado.</span>
                           <button class="btn btn-sm" onclick="abrirAnexarContrato('${esc(loc.id)}')">Anexar contrato</button>`}
                </div>

                <div class="form-actions" data-acoes-locacao>
                    ${acoesLocacaoHtml(loc)}
                </div>`;

            const extra = modal.corpo.querySelector('[data-extra-pagamentos]');
            if (typeof renderPagamentosNaLocacao === 'function') renderPagamentosNaLocacao(extra, loc);
        }
    });
}

/* Botoes de acao de uma locacao (usado no detalhe). */
function acoesLocacaoHtml(loc) {
    const id = esc(loc.id);
    let html = '';
    if (ehAdmin() && loc.ativo && !devolucoesDe(loc).length) html += `<button class="btn btn-danger-ghost" onclick="abrirCancelarLocacao('${id}')">Cancelar locação</button>`;
    if (ehAdmin() && !loc.cancelada) html += `<button class="btn btn-ghost" onclick="abrirCorrecao('${id}')">Corrigir</button>`;
    if (loc.ativo) {
        if (ehAdmin() && periodosDe(loc).length > 1) {
            html += `<button class="btn btn-danger-ghost" onclick="removerUltimoPeriodo('${id}')">Remover último período</button>`;
        }
        if (typeof abrirRenovacao === 'function') html += `<button class="btn" onclick="abrirRenovacao('${id}')">Renovar</button>`;
        if (typeof abrirPagamento === 'function') html += `<button class="btn" onclick="abrirPagamento('${id}')">Registrar pagamento</button>`;
        const ativos = itensAtivosDe(loc).length;
        html += `<button class="btn btn-primary" onclick="abrirDevolucao('${id}')">${itensDe(loc).length > 1 && ativos > 0 ? 'Devolver itens' : 'Devolver'}</button>`;
    } else if (saldoDe(loc) < 0) {
        if (loc.cancelada && ehAdmin()) html += `<button class="btn btn-ghost" onclick="reterValorCancelada('${id}')">Ficou com a empresa</button>`;
        html += `<button class="btn btn-primary" onclick="abrirEstorno('locacoes','${id}')">Devolver ${dinheiro(-saldoDe(loc))} ao cliente</button>`;
    } else if (typeof abrirPagamento === 'function' && saldoDe(loc) > 0) {
        html += `<button class="btn btn-primary" onclick="abrirPagamento('${id}')">Registrar pagamento</button>`;
    }
    return html;
}

/* =========================================================
   Devolucao (total ou parcial)
   ========================================================= */

function abrirDevolucao(locacaoId, tarefaId) {
    const loc = locacaoPorId(locacaoId);
    if (!loc || !loc.ativo) return toast('Locação não está ativa.', 'erro');
    const ativos = itensAtivosDe(loc);
    const varios = itensDe(loc).length > 1;
    /* Aberta pela agenda ("Buscado"): ja vem marcado que fomos buscar */
    const busca = tarefaId ? tarefasDe(loc).find(t => t.id === tarefaId) : null;

    const linhasItens = ativos.map(it => it.qtd ? htmlLinhaDevolucaoQtd(loc, it) : `
        <div class="dev-item">
            <label class="check">${varios ? `<input type="checkbox" name="item" value="${esc(it.chave)}" checked>` : ''} <span><strong>${esc(nomeItem(it))}</strong> <small class="muted">· Série ${esc(it.serie || '—')}</small></span></label>
            <select name="cond_${esc(it.chave)}">${opcoesSelect(CONDICOES, 'Perfeito')}</select>
        </div>`).join('');

    const modal = abrirModal({
        titulo: ativos.some(i => i.qtd) ? 'Devolver itens' : varios ? 'Devolver equipamentos' : 'Devolver equipamento',
        corpo: `
            <form class="form" novalidate>
                <div class="det-topo">
                    <div>
                        <div class="det-cliente">${esc(nomeClienteDe(loc))}</div>
                        <div class="muted">Devolução prevista para ${fmtData(fimAtual(loc))}</div>
                    </div>
                </div>
                <div class="field">
                    <label>${varios ? 'Itens devolvidos agora e condição de cada um *' : ativos[0].qtd ? 'Quantas voltaram *' : 'Condição do equipamento *'}</label>
                    <div class="dev-itens">${linhasItens}</div>
                    ${varios && ativos.some(i => !i.qtd) ? '<p class="hint" style="margin:6px 0 0">Desmarque os itens que continuam com o cliente.</p>' : ''}
                </div>
                <div class="form-grid">
                    <div class="field">
                        <label>Data da devolução *</label>
                        <input type="date" name="data" value="${hojeISO()}" max="${hojeISO()}" required>
                    </div>
                    <div class="field">
                        <label>Recebido por *</label>
                        <input type="text" name="recebidoPor" value="${esc(operadorAtual())}" placeholder="Quem recebeu o equipamento">
                    </div>
                </div>
                <p class="hint" data-aviso-prazo></p>
                <label class="check check-linha"><input type="checkbox" name="comRetirada"${busca ? ' checked' : ''}> Nós fomos buscar</label>
                <div class="entrega-box" data-retirada${busca ? '' : ' hidden'}>
                    <div class="form-grid">
                        <div class="field">
                            <label>Taxa de retirada (R$)</label>
                            <input type="number" name="taxaRetirada" step="0.01" min="0" inputmode="decimal" placeholder="Vazio = sem taxa">
                        </div>
                        <div class="field">
                            <label>Endereço da retirada</label>
                            <input type="text" name="enderecoRetirada" value="${esc((busca && busca.endereco) || localDe(loc).endereco)}">
                        </div>
                    </div>
                </div>
                <div data-perda></div>
                <div data-ajuste></div>
                <div data-manutencao></div>
                <div class="field">
                    <label>Observação</label>
                    <textarea name="observacao" rows="2" placeholder="Opcional"></textarea>
                </div>
                <div data-resumo-devolucao></div>
                <div class="form-actions">
                    <button type="button" class="btn btn-ghost" data-fechar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">Confirmar devolução</button>
                </div>
            </form>`
    });

    const form = modal.corpo.querySelector('form');
    const avisoEl = form.querySelector('[data-aviso-prazo]');
    const resumoEl = form.querySelector('[data-resumo-devolucao]');

    const quantidades = () => lerQuantidades(form, loc).quantidades;
    function chavesSelecionadas() {
        const comSerie = varios ? [...form.querySelectorAll('[name=item]:checked')].map(c => c.value) : ativos.filter(i => !i.qtd).map(i => i.chave);
        return [...comSerie, ...Object.keys(quantidades())];
    }
    /* Itens que continuam (inteiros ou em parte) com o cliente depois desta devolucao */
    function queContinuam() {
        const chaves = chavesSelecionadas();
        const q = quantidades();
        return ativos.filter(i => !chaves.includes(i.chave) || (i.qtd && somaDevolvida(q[i.chave]) < pendenteDe(loc, i)));
    }
    function taxaDaRetirada() {
        return form.comRetirada.checked ? arred(form.taxaRetirada.value) : 0;
    }

    const ajusteCtl = typeof montarAjusteDevolucao === 'function'
        ? montarAjusteDevolucao(form.querySelector('[data-ajuste]'), loc, () => form.data.value, atualizar, chavesSelecionadas, quantidades)
        : null;
    const manutCtl = typeof montarManutencaoNaDevolucao === 'function'
        ? montarManutencaoNaDevolucao(form.querySelector('[data-manutencao]'), loc, form, chavesSelecionadas)
        : null;

    const perdaCtl = montarCobrancaPerda(form.querySelector('[data-perda]'), loc, quantidades, () => atualizar());

    function atualizar() {
        perdaCtl.atualizar();
        const diff = diasEntre(fimAtual(loc), form.data.value);
        if (diff < 0) avisoEl.innerHTML = `Devolução <strong>${-diff} ${plural(-diff, 'dia')} antes</strong> do previsto.`;
        else if (diff > 0) avisoEl.innerHTML = `<span class="texto-perigo">Devolução <strong>${diff} ${plural(diff, 'dia')} depois</strong> do previsto.</span>`;
        else avisoEl.textContent = 'Devolução na data prevista.';

        const ajuste = ajusteCtl ? ajusteCtl.valor() : 0;
        const total = arred(totalDevido(loc) + taxaDaRetirada() + perdaCtl.valor() + ajuste);
        const saldo = arred(total - totalPago(loc));
        const restantes = queContinuam().length;
        resumoEl.innerHTML = `
            ${restantes > 0 ? `<p class="hint">${varios ? `${restantes} ${plural(restantes, 'item', 'itens')} ${restantes === 1 ? 'continua' : 'continuam'}` : 'Uma parte continua'} com o cliente e a locação segue ativa.</p>` : ''}
            <div class="resumo-fin">
                <div><span>Total da locação</span><strong>${dinheiro(total)}</strong></div>
                <div><span>Pago</span><strong class="texto-ok">${dinheiro(totalPago(loc))}</strong></div>
                <div><span>${saldo < 0 ? 'Crédito' : 'A receber'}</span><strong class="${saldo > 0 ? 'texto-perigo' : ''}">${dinheiro(Math.abs(saldo))}</strong></div>
            </div>`;
    }

    form.comRetirada.addEventListener('change', () => {
        form.querySelector('[data-retirada]').hidden = !form.comRetirada.checked;
        if (form.comRetirada.checked) form.taxaRetirada.focus();
        atualizar();
    });
    form.taxaRetirada.addEventListener('input', atualizar);
    form.data.addEventListener('change', () => { if (ajusteCtl) ajusteCtl.atualizarSugestoes(); atualizar(); });
    form.addEventListener('input', e => {
        if (!e.target.dataset.qtd) return;
        if (ajusteCtl) ajusteCtl.atualizarSugestoes();
        atualizar();
    });
    form.addEventListener('change', e => {
        if (e.target.name === 'item' || (e.target.name || '').startsWith('cond_')) {
            if (ajusteCtl) ajusteCtl.atualizarSugestoes();
            if (manutCtl) manutCtl.atualizar();
            atualizar();
        }
    });
    atualizar();

    form.addEventListener('submit', async e => {
        e.preventDefault();
        const atual = locacaoPorId(locacaoId);
        if (!atual || !atual.ativo) return toast('Esta locação já foi devolvida.', 'erro');
        const lido = lerQuantidades(form, atual);
        if (lido.invalido) return toast(lido.invalido, 'erro');
        const chaves = chavesSelecionadas();
        const ativosAgora = itensAtivosDe(atual).map(i => i.chave);
        if (!chaves.length) return toast(varios ? 'Marque pelo menos um item para devolver.' : 'Informe quantas voltaram.', 'erro');
        if (chaves.some(c => !ativosAgora.includes(c))) return toast('Algum item já foi devolvido. Feche e abra de novo.', 'erro');
        if (!form.data.value) return toast('Informe a data da devolução.', 'erro');
        if (form.data.value > hojeISO()) return toast('A data da devolução não pode ser no futuro.', 'erro');
        if (diasEntre(inicioDe(atual), form.data.value) < 0) return toast('A devolução não pode ser antes do início da locação.', 'erro');

        const ajuste = ajusteCtl ? ajusteCtl.valor() : 0;
        const motivo = ajusteCtl ? ajusteCtl.motivo() : '';
        const taxaRet = taxaDaRetirada();
        if (taxaRet < 0) return toast('Taxa de retirada inválida.', 'erro');
        const perda = perdaCtl.valor();
        if (perda < 0) return toast('Cobrança por perda inválida.', 'erro');
        if (totalDevido(atual) + taxaRet + perda + ajuste < 0) return toast('O desconto não pode ser maior que o valor contratado.', 'erro');
        const recebidoPor = form.recebidoPor.value.trim();
        if (!recebidoPor) return toast('Informe quem recebeu o equipamento.', 'erro');
        if (form.comRetirada.checked && !taxaRet && !confirm('Busca sem taxa. Confirmar que não vai cobrar pela retirada?')) return;

        if (perdaCtl.houve() && !perda && !confirm('Confirmar que não vai cobrar pela perda ou quebra?')) return;

        const devId = novoId();
        const qtds = lido.quantidades;
        const condicoes = {};
        chaves.filter(c => !qtds[c]).forEach(c => { condicoes[c] = form['cond_' + c].value; });
        const devolucao = {
            id: devId,
            data: form.data.value,
            itens: chaves,
            condicoes,
            quantidades: Object.keys(qtds).length ? qtds : null,
            cobrancaPerda: perda > 0 ? { valor: perda, detalhe: perdaCtl.detalhe() } : null,
            recebidoPor,
            observacao: form.observacao.value.trim(),
            ajuste,
            ajusteMotivo: motivo,
            taxaRetirada: taxaRet > 0 ? { valor: taxaRet, endereco: form.enderecoRetirada.value.trim() } : null,
            registradoEm: Date.now(),
            responsavel: operadorAtual()
        };

        const base = 'locacoes/' + locacaoId + '/';
        const itensObj = itensParaGravar(atual);
        /* Item por quantidade so conta como devolvido quando nao falta nenhum */
        itensDe(atual).filter(i => chaves.includes(i.chave) && (!i.qtd || somaDevolvida(qtds[i.chave]) === pendenteDe(atual, i)))
            .forEach(i => { itensObj[i.chave].devolucaoId = devId; });
        const encerra = Object.values(itensObj).every(i => i.devolucaoId);

        const atualizacoes = {
            [base + 'itens']: itensObj,
            [base + 'devolucoes/' + devId]: devolucao
        };
        if (!atual.periodos) Object.assign(atualizacoes, prefixar(base, camposResumo(periodosParaGravar(atual))));

        const futura = { ...atual, itens: itensObj, devolucoes: { ...(atual.devolucoes || {}), [devId]: devolucao } };
        if (encerra) {
            Object.assign(atualizacoes, {
                [base + 'ativo']: false,
                [base + 'dataDevolucaoReal']: form.data.value,
                [base + 'devolvidoEm']: Date.now(),
                [base + 'valorFinal']: totalDevido({ ...futura, ativo: false })
            });
        }

        /* Tudo devolvido: nada mais a entregar ou buscar. Parcial: conclui so a busca que abriu esta tela. */
        tarefasDe(atual).filter(t => t.status === 'pendente' && (encerra || t.id === tarefaId))
            .forEach(t => fecharTarefa(atualizacoes, locacaoId, t, t.tipo === 'busca' && !form.comRetirada.checked ? 'cancelado' : 'feito'));

        const paraManutencao = manutCtl ? manutCtl.selecionados() : [];
        itensDe(atual).filter(i => chaves.includes(i.chave)).forEach(i => {
            const produto = produtoPorId(i.produtoId);
            if (i.qtd) {
                /* Quebradas ficam no estoque como defeito; perdidas saem do total */
                const q = qtds[i.chave];
                if (produto && q.defeito) atualizacoes['produtos/' + produto.id + '/defeito'] = somarNoServidor(q.defeito);
                if (produto && q.perdidas) atualizacoes['produtos/' + produto.id + '/quantidade'] = somarNoServidor(-q.perdidas);
                return;
            }
            if (!produto || (produto.locacaoId && produto.locacaoId !== locacaoId)) return;
            atualizacoes['produtos/' + produto.id + '/locacaoId'] = null;
            atualizacoes['produtos/' + produto.id + '/disponivel'] = true;
            if (paraManutencao.includes(i.chave) && typeof camposEntrarManutencao === 'function' && !produto.manutencao) {
                camposEntrarManutencao(atualizacoes, produto, manutCtl.motivo(i.chave), {
                    data: form.data.value, origem: 'devolucao', locacaoId, clienteNome: nomeClienteDe(atual)
                });
            }
        });

        const nomes = itensDe(atual).filter(i => chaves.includes(i.chave)).map(i => qtds[i.chave] ? `${nomeBase(i)}: ${textoQuantidades(qtds[i.chave])}` : nomeItem(i) + ' (' + condicoes[i.chave] + ')');
        const partesDetalhe = [varios || qtds[chaves[0]] ? (encerra ? 'Devolução final: ' : 'Devolução parcial: ') + nomes.join(', ') : 'Condição: ' + condicoes[chaves[0]]];
        if (perda > 0) partesDetalhe.push('cobrança por perda/quebra ' + dinheiro(perda));
        if (taxaRet > 0) partesDetalhe.push('retirada ' + dinheiro(taxaRet) + (devolucao.taxaRetirada.endereco ? ' em ' + devolucao.taxaRetirada.endereco : ''));
        if (ajuste) partesDetalhe.push((ajuste < 0 ? 'desconto ' : 'acréscimo ') + dinheiro(Math.abs(ajuste)) + (motivo ? ' (' + motivo + ')' : ''));
        if (paraManutencao.length) partesDetalhe.push('enviado para manutenção');
        if (devolucao.observacao) partesDetalhe.push(devolucao.observacao);
        adicionarEvento(atualizacoes, 'devolucao', atual, {
            data: form.data.value,
            valor: totalDevido(futura),
            recebidoPor,
            devolucaoId: devId,
            detalhe: partesDetalhe.join(' · ')
        });

        const ok = await salvarComBotao(form.querySelector('[type=submit]'), () => gravar(atualizacoes),
            encerra ? 'Devolução registrada!' : 'Devolução parcial registrada!');
        if (ok) modal.fechar();
    });
}

/* Transforma { a: 1 } em { 'prefixo/a': 1 } para gravacao multi-caminho. */
function prefixar(prefixo, objeto) {
    const saida = {};
    Object.keys(objeto).forEach(k => { saida[prefixo + k] = objeto[k]; });
    return saida;
}

/* =========================================================
   Contratos
   ========================================================= */

function salvarContrato(locacaoId, arquivo) {
    if (arquivo.size > TAMANHO_MAX_CONTRATO) {
        toast('Contrato muito grande (máximo 5 MB).', 'erro');
        return Promise.resolve(false);
    }
    toast('Enviando contrato...');
    return new Promise(resolve => {
        const leitor = new FileReader();
        leitor.onload = () => {
            gravar({
                ['contratos/' + locacaoId]: {
                    nome: arquivo.name,
                    tamanho: arquivo.size,
                    tipo: arquivo.type,
                    data: leitor.result,
                    enviadoEm: Date.now()
                },
                ['locacoes/' + locacaoId + '/temContrato']: true
            }).then(r => {
                toast(r.pendente ? 'Contrato será enviado quando a conexão voltar.' : 'Contrato anexado!', r.pendente ? 'alerta' : 'ok');
                resolve(true);
            }).catch(err => {
                toast('Erro ao salvar contrato: ' + err.message, 'erro');
                resolve(false);
            });
        };
        leitor.onerror = () => {
            toast('Não foi possível ler o arquivo.', 'erro');
            resolve(false);
        };
        leitor.readAsDataURL(arquivo);
    });
}

function baixarContrato(locacaoId) {
    toast('Baixando contrato...');
    db.ref('contratos/' + locacaoId).once('value').then(snap => {
        const contrato = snap.val();
        if (!contrato || !contrato.data) return toast('Contrato não encontrado.', 'erro');
        const link = document.createElement('a');
        link.href = contrato.data;
        link.download = contrato.nome || 'contrato';
        document.body.appendChild(link);
        link.click();
        link.remove();
    }).catch(err => toast('Erro ao baixar contrato: ' + err.message, 'erro'));
}

function abrirAnexarContrato(locacaoId) {
    const loc = locacaoPorId(locacaoId);
    if (!loc) return;
    const modal = abrirModal({
        titulo: 'Anexar contrato',
        tamanho: 'sm',
        corpo: `
            <form class="form">
                <p class="muted">${esc(nomeProdutoDe(loc))} · ${esc(nomeClienteDe(loc))}</p>
                ${loc.temContrato ? '<p class="hint texto-alerta">O contrato atual será substituído.</p>' : ''}
                <div class="field">
                    <label>Arquivo (PDF, DOC, imagem — até 5 MB) *</label>
                    <input type="file" name="arquivo" accept=".pdf,.doc,.docx,.txt,.jpg,.jpeg,.png" required>
                </div>
                <div class="form-actions">
                    <button type="button" class="btn btn-ghost" data-fechar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">Anexar</button>
                </div>
            </form>`
    });
    const form = modal.corpo.querySelector('form');
    form.addEventListener('submit', async e => {
        e.preventDefault();
        const arquivo = form.arquivo.files[0];
        if (!arquivo) return toast('Selecione um arquivo.', 'erro');
        const botao = form.querySelector('[type=submit]');
        botao.disabled = true;
        const ok = await salvarContrato(locacaoId, arquivo);
        if (ok) modal.fechar();
        else botao.disabled = false;
    });
}

/* =========================================================
   Taxa de entrega (adicionar ou alterar depois)
   ========================================================= */

function abrirTaxaEntrega(locacaoId) {
    const loc = locacaoPorId(locacaoId);
    if (!loc) return;
    const atual = loc.taxaEntrega || {};
    const modal = abrirModal({
        titulo: 'Taxa de entrega',
        tamanho: 'sm',
        corpo: `
            <form class="form" novalidate>
                <p class="muted">${esc(nomeProdutoDe(loc))} · ${esc(nomeClienteDe(loc))}</p>
                <div class="field">
                    <label>Valor da taxa (R$) *</label>
                    <input type="number" name="valor" step="0.01" min="0" inputmode="decimal" value="${atual.valor ? arred(atual.valor).toFixed(2) : ''}" placeholder="0,00" autofocus>
                </div>
                <div class="field">
                    <label>Observação</label>
                    <input type="text" name="observacao" value="${esc(atual.observacao || '')}">
                </div>
                ${atual.valor ? '<p class="hint">Para remover a taxa, deixe o valor em branco ou zero.</p>' : ''}
                <div class="form-actions">
                    <button type="button" class="btn btn-ghost" data-fechar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">Salvar</button>
                </div>
            </form>`
    });
    const form = modal.corpo.querySelector('form');
    form.addEventListener('submit', async e => {
        e.preventDefault();
        const valor = arred(form.valor.value);
        if (valor < 0) return toast('Valor inválido.', 'erro');
        const anterior = taxaEntregaDe(loc);
        if (!valor && !anterior) return toast('Informe o valor da taxa.', 'erro');
        const novo = valor > 0 ? { valor, endereco: atual.endereco || localDe(loc).endereco, observacao: form.observacao.value.trim() } : null;
        const atualizacoes = { ['locacoes/' + locacaoId + '/taxaEntrega']: novo };
        adicionarEvento(atualizacoes, 'taxa_entrega', loc, {
            valor,
            detalhe: !novo ? `Taxa de entrega removida (era ${dinheiro(anterior)})`
                : anterior ? `Taxa alterada de ${dinheiro(anterior)} para ${dinheiro(valor)}${novo.endereco ? ' · ' + novo.endereco : ''}`
                : `Taxa de entrega adicionada${novo.endereco ? ' · ' + novo.endereco : ''}`
        });
        const ok = await salvarComBotao(form.querySelector('[type=submit]'), () => gravar(atualizacoes),
            novo ? 'Taxa de entrega salva!' : 'Taxa de entrega removida.');
        if (ok) modal.fechar();
    });
}
