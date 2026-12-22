'use strict';

const filtrosEquip = { visao: 'serie', categoria: null, subcategoria: null, gpu: null, disponibilidade: 'todos' };

function renderFiltrosEquipamentos() {
    const el = document.getElementById('filtrosEquipamentos');
    const dispEl = document.getElementById('filtroDisponibilidade');
    if (!el) return;

    const contar = filtro => produtosComSerie().filter(filtro).length;

    dispEl.innerHTML = [
        ['todos', 'Todos', contar(() => true)],
        ['disponivel', 'Disponíveis', contar(p => p.disponivel && !p.manutencao)],
        ['locado', 'Locados', contar(p => !p.disponivel)],
        ['manutencao', 'Em manutenção', contar(p => p.manutencao)]
    ].map(([v, t, n]) => `<button class="chip${filtrosEquip.disponibilidade === v ? ' active' : ''}" onclick="definirFiltroEquip('disponibilidade','${v}')">${t} <small>${n}</small></button>`).join('');

    let html = '<div class="chips">';
    html += `<button class="chip${!filtrosEquip.categoria ? ' active' : ''}" onclick="definirFiltroEquip('categoria',null)">Todas</button>`;
    Object.keys(CATEGORIAS).forEach(cat => {
        const n = contar(p => p.categoria === cat);
        html += `<button class="chip${filtrosEquip.categoria === cat ? ' active' : ''}" onclick="definirFiltroEquip('categoria', this.dataset.v)" data-v="${esc(cat)}">${esc(cat)} <small>${n}</small></button>`;
    });
    html += '</div>';

    const subs = filtrosEquip.categoria ? CATEGORIAS[filtrosEquip.categoria] || [] : [];
    if (subs.length) {
        html += '<div class="chips chips-sub">';
        html += `<button class="chip${!filtrosEquip.subcategoria ? ' active' : ''}" onclick="definirFiltroEquip('subcategoria',null)">Todas</button>`;
        subs.forEach(sub => {
            html += `<button class="chip${filtrosEquip.subcategoria === sub ? ' active' : ''}" onclick="definirFiltroEquip('subcategoria', this.dataset.v)" data-v="${esc(sub)}">${esc(sub)}</button>`;
        });
        html += '</div>';
    }

    if (filtrosEquip.categoria === 'Notebooks') {
        html += '<div class="chips chips-sub">';
        [[null, 'Com e sem GPU'], [true, 'Com placa de vídeo'], [false, 'Sem placa de vídeo']].forEach(([v, t]) => {
            html += `<button class="chip${filtrosEquip.gpu === v ? ' active' : ''}" onclick="definirFiltroEquip('gpu', ${v})">${t}</button>`;
        });
        html += '</div>';
    }
    el.innerHTML = html;
}

function definirFiltroEquip(chave, valor) {
    filtrosEquip[chave] = valor;
    if (chave === 'categoria') {
        filtrosEquip.subcategoria = null;
        filtrosEquip.gpu = null;
    }
    renderEquipamentos();
}

function renderEquipamentos() {
    const lista = document.getElementById('listaEquipamentos');
    if (!lista) return;
    if (!dadosProntos()) {
        lista.innerHTML = skeletonLinhas(6);
        return;
    }
    const termo = normalizar(document.getElementById('buscaEquipamentos').value);
    const porQtd = filtrosEquip.visao === 'quantidade';
    document.getElementById('visaoEquipamentos').innerHTML = [
        ['serie', 'Com número de série', produtosComSerie().length],
        ['quantidade', 'Por quantidade', produtosPorQuantidade().length]
    ].map(([v, t, n]) => `<button class="chip${filtrosEquip.visao === v ? ' active' : ''}" onclick="definirFiltroEquip('visao','${v}')">${t} <small>${n}</small></button>`).join('');
    document.getElementById('botaoNovoEquipamento').textContent = porQtd ? 'Novo item' : 'Novo equipamento';
    document.getElementById('filtroDisponibilidade').hidden = porQtd;
    document.getElementById('filtrosEquipamentos').hidden = porQtd;
    if (porQtd) {
        lista.innerHTML = htmlEstoque(termo);
        return;
    }
    renderFiltrosEquipamentos();

    let itens = produtosComSerie();
    if (filtrosEquip.disponibilidade === 'disponivel') itens = itens.filter(p => p.disponivel && !p.manutencao);
    if (filtrosEquip.disponibilidade === 'manutencao') itens = itens.filter(p => p.manutencao);
    if (filtrosEquip.disponibilidade === 'locado') itens = itens.filter(p => !p.disponivel);
    if (filtrosEquip.categoria) itens = itens.filter(p => p.categoria === filtrosEquip.categoria);
    if (filtrosEquip.subcategoria) itens = itens.filter(p => p.subcategoria === filtrosEquip.subcategoria);
    if (filtrosEquip.gpu !== null) itens = itens.filter(p => !!p.temPlacaVideo === filtrosEquip.gpu);
    if (termo) itens = itens.filter(p => normalizar([p.nome, p.serie, p.descricao, labelCategoria(p), textoSpecs(p)].join(' ')).includes(termo));
    itens = [...itens].sort((a, b) => normalizar(a.nome).localeCompare(normalizar(b.nome)));

    if (!itens.length) {
        lista.innerHTML = produtosComSerie().length
            ? vazio('Nenhum equipamento encontrado com esses filtros.')
            : vazio('Nenhum equipamento cadastrado.', '<button class="btn btn-primary" onclick="abrirFormProduto()">Cadastrar equipamento</button>');
        return;
    }

    lista.innerHTML = '<div class="grid-cards">' + itens.map(p => {
        const loc = locacaoAtivaDoProduto(p.id);
        const sit = loc ? situacaoDe(loc) : null;
        const reserva = proximaReservaDo(p.id);
        return `
            <button class="card-item" onclick="abrirDetalhesProduto('${esc(p.id)}')">
                <div class="card-item-topo">
                    <span class="card-item-cat">${esc(labelCategoria(p))}</span>
                    ${p.manutencao ? badge('Manutenção', 'alerta') : p.disponivel ? badge('Disponível', 'ok') : badge('Locado', sit && sit.chave !== 'emdia' ? sit.classe : 'neutro')}
                </div>
                <strong class="card-item-titulo">${esc(p.nome)}</strong>
                <span class="card-item-sub">Série ${esc(p.serie)}</span>
                ${resumoSpecs(p) ? `<span class="card-item-sub">${esc(resumoSpecs(p))}</span>` : p.categoria === 'Notebooks' ? `<span class="card-item-sub">${p.temPlacaVideo ? 'Com placa de vídeo' : 'Vídeo integrado'}</span>` : ''}
                ${p.manutencao ? `<span class="card-item-rodape texto-alerta">${esc(p.manutencao.motivo || 'Em manutenção')} · desde ${fmtDataCurta(p.manutencao.inicio)}</span>` : ''}
                ${loc ? `<span class="card-item-rodape">${esc(nomeClienteDe(loc))} · até ${fmtDataCurta(fimAtual(loc))}</span>` : ''}
                ${reserva ? `<span class="card-item-rodape texto-info">Reservado ${fmtDataCurta(reserva.inicio)} → ${fmtDataCurta(reserva.fim)} · ${esc(nomeClienteDe(reserva))}</span>` : ''}
            </button>`;
    }).join('') + '</div>';
}

function abrirDetalhesProduto(produtoId) {
    abrirModal({
        titulo: 'Equipamento',
        atualizar(modal) {
            const p = produtoPorId(produtoId);
            if (!p) {
                modal.corpo.innerHTML = vazio('Equipamento não encontrado.');
                return;
            }
            if (ehPorQuantidade(p)) return renderDetalhesEstoque(modal, p);
            modal.definirTitulo(p.nome);
            const ativa = locacaoAtivaDoProduto(p.id);
            const reservas = reservasAtivas().filter(r => itensDe(r).some(i => i.produtoId === p.id));
            /* Locacoes em que este equipamento ja foi devolvido (inclusive devolucao parcial) */
            const historico = dados.locacoes.filter(l => !l.cancelada).map(l => {
                const item = itensDe(l).find(i => i.produtoId === p.id && i.devolucaoId);
                if (!item) return null;
                const dev = devolucoesDe(l).find(d => d.id === item.devolucaoId || (item.devolucaoId === 'legado' && d.legado));
                return { l, dataDev: dev ? dev.data : (l.dataDevolucaoReal || '') };
            }).filter(Boolean).sort((a, b) => String(b.dataDev).localeCompare(String(a.dataDev)));

            modal.corpo.innerHTML = `
                <div class="det-topo">
                    <div>
                        <div class="muted">${esc(labelCategoria(p))}</div>
                    </div>
                    <div>${p.manutencao ? badge('Em manutenção', 'alerta') : p.disponivel ? badge('Disponível', 'ok') : badge('Locado', 'neutro')}</div>
                </div>
                <div class="info-grid">
                    ${linhaInfo('Número de série', esc(p.serie))}
                    ${specsDe(p).map(x => linhaInfo(x.rotulo, esc(x.valor))).join('')}
                </div>
                ${p.descricao ? `<p class="obs">${esc(p.descricao)}</p>` : ''}

                ${ativa ? `
                    <h3 class="secao-titulo">Locação atual</h3>
                    <button class="linha-link" onclick="abrirDetalhesLocacao('${esc(ativa.id)}')">
                        <span>${esc(nomeClienteDe(ativa))}</span>
                        <span>até ${fmtData(fimAtual(ativa))} ${badge(situacaoDe(ativa).texto, situacaoDe(ativa).classe)}</span>
                    </button>
                    <p class="hint hint-solto">Onde está: ${esc(localDe(ativa).endereco || 'endereço não informado')} ${htmlLinkMapa(localDe(ativa).endereco)}</p>` : ''}

                ${htmlManutencaoProduto(p)}

                ${reservas.length ? `
                    <h3 class="secao-titulo">Reservas</h3>
                    ${reservas.map(r => `
                        <button class="linha-link" onclick="abrirDetalhesReserva('${esc(r.id)}')">
                            <span>${esc(nomeClienteDe(r))}</span>
                            <span>${fmtData(r.inicio)} → ${fmtData(r.fim)} ${badge(situacaoReserva(r).texto, situacaoReserva(r).classe)}</span>
                        </button>`).join('')}` : ''}

                <h3 class="secao-titulo">Histórico (${historico.length})</h3>
                ${historico.length ? historico.slice(0, 10).map(({ l, dataDev }) => `
                    <button class="linha-link" onclick="abrirDetalhesLocacao('${esc(l.id)}')">
                        <span>${esc(nomeClienteDe(l))}</span>
                        <span class="muted">${fmtData(inicioDe(l))} → ${fmtData(dataDev)}</span>
                    </button>`).join('') : '<p class="muted">Ainda não foi locado.</p>'}

                <div class="form-actions">
                    ${ehAdmin() && p.disponivel ? `<button class="btn btn-danger-ghost" onclick="excluirProduto('${esc(p.id)}')">Excluir</button>` : ''}
                    <button class="btn" onclick="abrirFormProduto('${esc(p.id)}')">Editar</button>
                    ${p.disponivel && !p.manutencao ? `<button class="btn" onclick="abrirEnviarManutencao('${esc(p.id)}')">Manutenção</button>` : ''}
                    <button class="btn" onclick="abrirFormReserva(null, {produtoId:'${esc(p.id)}'})">Reservar</button>
                    ${p.disponivel && !p.manutencao ? `<button class="btn btn-primary" onclick="novaLocacao({produtoId:'${esc(p.id)}'})">Locar</button>` : ''}
                </div>`;
        }
    });
}

function abrirFormProduto(produtoId) {
    const p = produtoId ? produtoPorId(produtoId) : null;
    const modal = abrirModal({
        titulo: p ? 'Editar equipamento' : 'Novo equipamento',
        corpo: `
            <form class="form" novalidate>
                <div class="form-grid">
                    <div class="field">
                        <label>Categoria *</label>
                        <select name="categoria" required>
                            <option value="">Selecione...</option>
                            ${opcoesSelect(Object.keys(CATEGORIAS), p ? p.categoria : '')}
                        </select>
                    </div>
                    <div class="field">
                        <label>Subcategoria *</label>
                        <select name="subcategoria" required></select>
                    </div>
                </div>
                <div class="form-grid">
                    <div class="field">
                        <label>Nome *</label>
                        <input type="text" name="nome" required placeholder="Ex: Notebook Lenovo i5 8GB" value="${p ? esc(p.nome) : ''}">
                    </div>
                    <div class="field">
                        <label>Número de série *</label>
                        <input type="text" name="serie" required value="${p ? esc(p.serie) : ''}">
                    </div>
                </div>
                <div class="form-grid" data-notebook hidden>
                    <div class="field">
                        <label>RAM (GB) *</label>
                        <input type="number" name="ram" min="1" step="1" placeholder="Ex: 8" value="${p && p.ram ? esc(p.ram) : ''}">
                    </div>
                    <div class="field">
                        <label>Placa de vídeo</label>
                        <label class="check"><input type="checkbox" name="temPlacaVideo"${p && p.temPlacaVideo ? ' checked' : ''}> Dedicada (ex: RTX, GTX, Radeon)</label>
                    </div>
                </div>
                <div data-specs></div>
                <div class="field">
                    <label>Descrição</label>
                    <textarea name="descricao" rows="2">${p ? esc(p.descricao || '') : ''}</textarea>
                </div>
                <div class="form-actions">
                    <button type="button" class="btn btn-ghost" data-fechar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">${p ? 'Salvar' : 'Cadastrar'}</button>
                </div>
            </form>`
    });

    const form = modal.corpo.querySelector('form');
    const blocoNotebook = form.querySelector('[data-notebook]');
    const blocoSpecs = form.querySelector('[data-specs]');
    /* Guarda o que ja foi digitado, para nao perder ao trocar de categoria */
    const rascunho = { ...((p && p.specs) || {}) };

    function lerSpecsDoForm() {
        blocoSpecs.querySelectorAll('[data-spec]').forEach(el => {
            rascunho[el.dataset.spec] = el.type === 'checkbox' ? el.checked : el.value;
        });
    }

    function htmlCampoSpec(c) {
        const v = rascunho[c.chave];
        const extra = c.soComGpu ? ' data-so-gpu' : '';
        if (c.tipo === 'sim') {
            return `<div class="field"${extra}><label>&nbsp;</label><label class="check"><input type="checkbox" data-spec="${c.chave}"${v ? ' checked' : ''}> ${esc(c.rotulo)}</label></div>`;
        }
        let campo;
        if (c.tipo === 'lista') {
            campo = `<select data-spec="${c.chave}"><option value="">—</option>${opcoesSelect(c.opcoes, v || '')}</select>`;
        } else {
            campo = `<input type="${c.tipo === 'numero' ? 'number' : 'text'}" data-spec="${c.chave}"${c.tipo === 'numero' ? ` min="0" step="${c.passo || '1'}" inputmode="decimal"` : ''} placeholder="${esc(c.exemplo || '')}" value="${esc(v === undefined || v === null ? '' : v)}">`;
        }
        return `<div class="field${c.largo ? ' field-largo' : ''}"${extra}><label>${esc(c.rotulo)}</label>${campo}</div>`;
    }

    function renderSpecs() {
        lerSpecsDoForm();
        const cat = form.categoria.value;
        if (!cat) { blocoSpecs.innerHTML = ''; return; }
        blocoSpecs.innerHTML = `<h3 class="secao-titulo">Especificações <small class="muted">(opcional)</small></h3>
            <div class="form-grid">${camposSpecDe(cat).map(htmlCampoSpec).join('')}</div>`;
        atualizarGpu();
    }

    function atualizarGpu() {
        const comGpu = form.temPlacaVideo.checked;
        blocoSpecs.querySelectorAll('[data-so-gpu]').forEach(el => { el.hidden = !comGpu; });
    }
    form.temPlacaVideo.addEventListener('change', atualizarGpu);

    function atualizarSubcategorias(selecionada) {
        const cat = form.categoria.value;
        const subs = cat ? (CATEGORIAS[cat] && CATEGORIAS[cat].length ? CATEGORIAS[cat] : [cat]) : [];
        form.subcategoria.innerHTML = '<option value="">Selecione...</option>' + opcoesSelect(subs, selecionada);
        if (subs.length === 1) form.subcategoria.value = subs[0];
        blocoNotebook.hidden = cat !== 'Notebooks';
        renderSpecs();
    }
    form.categoria.addEventListener('change', () => atualizarSubcategorias());
    atualizarSubcategorias(p ? p.subcategoria : '');

    form.addEventListener('submit', async e => {
        e.preventDefault();
        const categoria = form.categoria.value;
        const nome = form.nome.value.trim();
        const serie = form.serie.value.trim();
        const ram = parseInt(form.ram.value, 10);
        if (!categoria || !form.subcategoria.value) return toast('Selecione categoria e subcategoria.', 'erro');
        if (!nome || !serie) return toast('Preencha nome e número de série.', 'erro');
        if (categoria === 'Notebooks' && !(ram > 0)) return toast('Informe a RAM do notebook.', 'erro');

        const duplicado = produtosComSerie().find(x => x.id !== (p && p.id) && normalizar(x.serie) === normalizar(serie));
        if (duplicado && !confirm(`Já existe um equipamento com a série "${serie}" (${duplicado.nome}). Salvar mesmo assim?`)) return;

        /* So grava as especificacoes da categoria escolhida, ja limpas */
        lerSpecsDoForm();
        const specs = {};
        camposSpecDe(categoria).forEach(c => {
            let v = rascunho[c.chave];
            if (c.soComGpu && !form.temPlacaVideo.checked) return;
            if (c.tipo === 'sim') { if (v) specs[c.chave] = true; return; }
            if (v === undefined || v === null || String(v).trim() === '') return;
            if (c.tipo === 'numero') {
                v = Number(String(v).replace(',', '.'));
                if (!(v >= 0)) return;
            } else {
                v = String(v).trim();
            }
            specs[c.chave] = v;
        });

        if (p && !produtoPorId(p.id)) return toast('Este equipamento foi excluído enquanto você editava.', 'erro');
        const id = p ? p.id : novoId();
        const campos = {
            id,
            nome,
            serie,
            descricao: form.descricao.value.trim(),
            categoria,
            subcategoria: form.subcategoria.value,
            temPlacaVideo: categoria === 'Notebooks' ? form.temPlacaVideo.checked : null,
            ram: categoria === 'Notebooks' ? ram : null,
            specs: Object.keys(specs).length ? specs : null
        };
        /* Ao editar, grava so os campos do formulario: se o equipamento foi locado ou
           enviado para manutencao enquanto a janela estava aberta, isso nao e perdido. */
        const atualizacoes = p
            ? prefixar('produtos/' + id + '/', campos)
            : { ['produtos/' + id]: { ...campos, disponivel: true, locacaoId: null } };

        const ok = await salvarComBotao(form.querySelector('[type=submit]'),
            () => gravar(atualizacoes), p ? 'Equipamento atualizado!' : 'Equipamento cadastrado!');
        if (ok) modal.fechar();
    });
}

async function excluirProduto(produtoId) {
    if (!exigirAdmin('excluir equipamentos')) return;
    const p = produtoPorId(produtoId);
    if (!p) return;
    if (!p.disponivel || locacaoAtivaDoProduto(produtoId)) {
        return toast('Não é possível excluir um equipamento locado.', 'erro');
    }
    if (proximaReservaDo(produtoId)) {
        return toast('Este equipamento tem reserva ativa. Cancele ou altere a reserva antes.', 'erro');
    }
    if (!confirm(`Excluir o equipamento "${p.nome}"? O histórico de locações será mantido.`)) return;
    /* Guarda nome e serie nas locacoes antigas para o historico continuar legivel */
    const atualizacoes = { ['produtos/' + produtoId]: null };
    dados.locacoes.filter(l => locacaoTemProduto(l, produtoId)).forEach(l => {
        if (l.itens) {
            Object.keys(l.itens).forEach(ch => {
                if (l.itens[ch].produtoId !== produtoId) return;
                if (!l.itens[ch].nome) atualizacoes['locacoes/' + l.id + '/itens/' + ch + '/nome'] = p.nome;
                if (!l.itens[ch].serie) atualizacoes['locacoes/' + l.id + '/itens/' + ch + '/serie'] = p.serie || '';
            });
        }
        if (l.produtoId !== produtoId) return;
        if (!l.produtoNome) atualizacoes['locacoes/' + l.id + '/produtoNome'] = p.nome;
        if (!l.produtoSerie) atualizacoes['locacoes/' + l.id + '/produtoSerie'] = p.serie || '';
    });
    try {
        await gravar(atualizacoes);
        toast('Equipamento excluído.', 'ok');
        fecharTodosModais();
    } catch (err) {
        toast('Erro ao excluir: ' + err.message, 'erro');
    }
}

registrarPagina('equipamentos', { titulo: 'Equipamentos', render: renderEquipamentos });

document.addEventListener('DOMContentLoaded', () => {
    const busca = document.getElementById('buscaEquipamentos');
    if (busca) busca.addEventListener('input', renderEquipamentos);
});
