'use strict';

/* =========================================================
   Itens por quantidade (cadeiras, mesas...): um cadastro para o lote todo
   produto = { porQuantidade: true, quantidade, defeito, valorReposicao }
   locacao.itens[chave].qtd = quantas sairam
   devolucao.quantidades[chave] = { boas, defeito, perdidas }
   "Livres" nunca e gravado: e sempre calculado pelas locacoes e reservas.
   ========================================================= */

const CATEGORIA_QUANTIDADE = 'Itens por quantidade';

function ehPorQuantidade(p) { return !!(p && p.porQuantidade); }

function produtosComSerie() { return dados.produtos.filter(p => !ehPorQuantidade(p)); }
function produtosPorQuantidade() {
    return dados.produtos.filter(ehPorQuantidade).sort((a, b) => normalizar(a.nome).localeCompare(normalizar(b.nome)));
}

function inteiro(v) {
    const n = Number(v);
    return Number.isInteger(n) && n >= 0 ? n : NaN;
}

/* Texto que identifica o item: numero de serie ou nada (item por quantidade). */
function textoSerie(item) {
    return item.qtd || ehPorQuantidade(item) ? '' : 'Série ' + (item.serie || '—');
}

function somaDevolvida(q) {
    return q ? (Number(q.boas) || 0) + (Number(q.defeito) || 0) + (Number(q.perdidas) || 0) : 0;
}

/* Quantas unidades deste item ainda estao com o cliente. */
function pendenteDe(loc, item) {
    if (!item.qtd) return item.devolucaoId ? 0 : 1;
    return Math.max(0, item.qtd - devolucoesDe(loc).reduce((s, d) => s + somaDevolvida((d.quantidades || {})[item.chave]), 0));
}

/* Cobranca por itens perdidos ou quebrados, somada em todas as devolucoes. */
function cobrancaPerdasDe(loc) {
    return arred(devolucoesDe(loc).reduce((s, d) => s + (d.cobrancaPerda ? Number(d.cobrancaPerda.valor) || 0 : 0), 0));
}

/* Tudo que ocupa o item: [{ de, ate, qtd, loc | reserva }].
   Locacao ativa ocupa desde ja; se venceu e nao voltou, continua ocupando hoje. */
function ocupacoesDe(produtoId, ignorar) {
    ignorar = ignorar || {};
    const hoje = hojeISO();
    const lista = [];
    dados.locacoes.filter(l => l.ativo && l.id !== ignorar.locacaoId).forEach(loc => {
        itensAtivosDe(loc).filter(i => i.qtd && i.produtoId === produtoId).forEach(i => {
            const inicio = inicioDe(loc);
            const fim = fimAtual(loc);
            lista.push({ de: inicio < hoje ? inicio : hoje, ate: fim > hoje ? fim : somarDias(hoje, 1), qtd: pendenteDe(loc, i), loc });
        });
    });
    reservasAtivas().filter(r => r.id !== ignorar.reservaId).forEach(reserva => {
        itensDe(reserva).filter(i => i.qtd && i.produtoId === produtoId)
            .forEach(i => lista.push({ de: reserva.inicio, ate: reserva.fim, qtd: i.qtd, reserva }));
    });
    return lista;
}

/* Menor quantidade livre em qualquer dia entre inicio e fim.
   Quem termina no dia em que outro comeca nao se soma. */
function livresEntre(produtoId, inicio, fim, ignorar) {
    const p = produtoPorId(produtoId);
    if (!p) return 0;
    const ocup = ocupacoesDe(produtoId, ignorar).filter(o => o.de < fim && o.ate > inicio);
    const dias = [inicio, ...ocup.map(o => o.de).filter(d => d > inicio)];
    const pico = Math.max(0, ...dias.map(d => ocup.filter(o => o.de <= d && o.ate > d).reduce((s, o) => s + o.qtd, 0)));
    return (Number(p.quantidade) || 0) - (Number(p.defeito) || 0) - pico;
}

/* Locacao sai agora: conta de hoje (ou do inicio) ate o fim. */
function livresParaSair(produtoId, inicio, fim, ignorar) {
    const hoje = hojeISO();
    const amanha = somarDias(hoje, 1);
    return livresEntre(produtoId, inicio < hoje ? inicio : hoje, fim > amanha ? fim : amanha, ignorar);
}

function alugadasAgora(produtoId) {
    return ocupacoesDe(produtoId).filter(o => o.loc).reduce((s, o) => s + o.qtd, 0);
}

function livresAgora(p) {
    return (Number(p.quantidade) || 0) - (Number(p.defeito) || 0) - alugadasAgora(p.id);
}

function motivoFalta(livres, qtd) {
    if (livres <= 0) return 'nenhuma livre nestas datas';
    return qtd > livres ? `só ${livres} ${plural(livres, 'livre')} nestas datas` : '';
}

/* Unidades que ja deviam ter voltado e ainda estao com clientes. */
function atrasadasDe(produtoId) {
    return ocupacoesDe(produtoId).filter(o => o.loc && diasParaVencer(o.loc) < 0).reduce((s, o) => s + o.qtd, 0);
}

/* Soma direto no servidor: dois funcionarios ao mesmo tempo nao se atropelam. */
function somarNoServidor(n) {
    return firebase.database.ServerValue.increment(n);
}

/* =========================================================
   Aba Equipamentos > Por quantidade
   ========================================================= */

function htmlEstoque(termo) {
    const itens = produtosPorQuantidade().filter(p => !termo || normalizar(p.nome + ' ' + (p.descricao || '')).includes(termo));
    if (!itens.length) {
        return termo ? vazio('Nenhum item encontrado.')
            : vazio('Cadastre aqui cadeiras, mesas e outros itens que você controla só pela quantidade.', '<button class="btn btn-primary" onclick="abrirFormEstoque()">Cadastrar item</button>');
    }
    return `
        <div class="card"><div class="tabela-wrap"><table class="tabela">
            <thead><tr><th>Item</th><th class="num">Total</th><th class="num">Alugadas</th><th class="num">Com defeito</th><th class="num">Livres hoje</th><th>Próxima reserva</th></tr></thead>
            <tbody>${itens.map(p => {
                const livres = livresAgora(p);
                const r = proximaReservaDo(p.id);
                const item = r && itensDe(r).find(i => i.produtoId === p.id);
                return `
                    <tr class="clicavel" onclick="abrirDetalhesProduto('${esc(p.id)}')">
                        <td data-label="Item"><strong>${esc(p.nome)}</strong></td>
                        <td data-label="Total" class="num">${p.quantidade || 0}</td>
                        <td data-label="Alugadas" class="num">${alugadasAgora(p.id)}</td>
                        <td data-label="Com defeito" class="num ${p.defeito > 0 ? 'texto-alerta' : ''}">${p.defeito || 0}</td>
                        <td data-label="Livres hoje" class="num ${livres > 0 ? 'texto-ok' : 'texto-perigo'}"><strong>${livres}</strong></td>
                        <td data-label="Próxima reserva">${r ? `${item.qtd} em ${fmtDataCurta(r.inicio)}` : '—'}</td>
                    </tr>`;
            }).join('')}</tbody>
        </table></div></div>`;
}

function renderDetalhesEstoque(modal, p) {
    const id = esc(p.id);
    const livres = livresAgora(p);
    const ocup = ocupacoesDe(p.id).sort((a, b) => String(a.de).localeCompare(String(b.de)));
    const historico = dados.locacoes.filter(l => !l.ativo && !l.cancelada && locacaoTemProduto(l, p.id))
        .sort((a, b) => String(b.dataDevolucaoReal).localeCompare(String(a.dataDevolucaoReal)));
    const qtdEm = l => itensDe(l).find(i => i.produtoId === p.id).qtd;
    modal.definirTitulo(p.nome);
    modal.corpo.innerHTML = `
        <div class="resumo-fin">
            <div><span>Total</span><strong>${p.quantidade || 0}</strong></div>
            <div><span>Alugadas</span><strong>${alugadasAgora(p.id)}</strong></div>
            <div><span>Com defeito</span><strong class="${p.defeito > 0 ? 'texto-alerta' : ''}">${p.defeito || 0}</strong></div>
            <div><span>Livres hoje</span><strong class="${livres > 0 ? 'texto-ok' : 'texto-perigo'}">${livres}</strong></div>
        </div>
        <p class="hint hint-solto">${Number(p.valorReposicao) > 0 ? `Cobrança por unidade perdida ou quebrada: ${dinheiro(p.valorReposicao)}.` : 'Valor para cobrar perda ou quebra não informado.'}</p>
        ${p.descricao ? `<p class="obs">${esc(p.descricao)}</p>` : ''}

        <h3 class="secao-titulo">Onde estão</h3>
        ${ocup.filter(o => o.loc).map(o => `
            <button class="linha-link" onclick="abrirDetalhesLocacao('${esc(o.loc.id)}')">
                <span><strong>${o.qtd}</strong> com ${esc(nomeClienteDe(o.loc))}<small class="muted bloco">${esc(localDe(o.loc).endereco || 'Endereço não informado')}</small></span>
                <span>até ${fmtData(fimAtual(o.loc))} ${badge(situacaoDe(o.loc).texto, situacaoDe(o.loc).classe)}</span>
            </button>`).join('') || '<p class="muted">Todas no estoque.</p>'}

        ${ocup.some(o => o.reserva) ? '<h3 class="secao-titulo">Reservas</h3>' + ocup.filter(o => o.reserva).map(o => `
            <button class="linha-link" onclick="abrirDetalhesReserva('${esc(o.reserva.id)}')">
                <span><strong>${o.qtd}</strong> para ${esc(nomeClienteDe(o.reserva))}</span>
                <span>${fmtData(o.de)} → ${fmtData(o.ate)}</span>
            </button>`).join('') : ''}

        ${historico.length ? `<h3 class="secao-titulo">Histórico (${historico.length})</h3>` + historico.slice(0, 10).map(l => `
            <button class="linha-link" onclick="abrirDetalhesLocacao('${esc(l.id)}')">
                <span><strong>${qtdEm(l)}</strong> para ${esc(nomeClienteDe(l))}</span>
                <span class="muted">${fmtData(inicioDe(l))} → ${fmtData(l.dataDevolucaoReal)}</span>
            </button>`).join('') : ''}

        <div class="form-actions">
            ${ehAdmin() ? `<button class="btn btn-danger-ghost" onclick="excluirProduto('${id}')">Excluir</button>` : ''}
            <button class="btn" onclick="abrirFormEstoque('${id}')">Editar quantidades</button>
            <button class="btn" onclick="abrirFormReserva(null, {produtoId:'${id}'})">Reservar</button>
            ${livres > 0 ? `<button class="btn btn-primary" onclick="novaLocacao({produtoId:'${id}'})">Locar</button>` : ''}
        </div>`;
}

function abrirFormEstoque(produtoId) {
    const p = produtoId ? produtoPorId(produtoId) : null;
    const modal = abrirModal({
        titulo: p ? 'Editar item' : 'Novo item por quantidade',
        tamanho: 'sm',
        corpo: `
            <form class="form" novalidate>
                <div class="field">
                    <label>Nome *</label>
                    <input type="text" name="nome" placeholder="Ex: Cadeira de escritório" value="${p ? esc(p.nome) : ''}">
                </div>
                <div class="form-grid">
                    <div class="field">
                        <label>Quantas a empresa tem *</label>
                        <input type="number" name="quantidade" min="0" step="1" inputmode="numeric" value="${p ? esc(p.quantidade) : ''}">
                    </div>
                    <div class="field">
                        <label>Destas, com defeito</label>
                        <input type="number" name="defeito" min="0" step="1" inputmode="numeric" value="${p ? esc(p.defeito || 0) : 0}">
                    </div>
                </div>
                <p class="hint">${p ? 'Consertou alguma? Diminua as com defeito. Comprou ou jogou fora? Mude o total.' : 'Conte também as que estão com clientes. As com defeito não podem ser alugadas.'}</p>
                <div class="field">
                    <label>Valor para cobrar por perda ou quebra (R$ cada)</label>
                    <input type="number" name="valorReposicao" min="0" step="0.01" inputmode="decimal" placeholder="Opcional" value="${p && p.valorReposicao ? esc(p.valorReposicao) : ''}">
                </div>
                <div class="field">
                    <label>Descrição</label>
                    <input type="text" name="descricao" placeholder="Opcional" value="${p ? esc(p.descricao || '') : ''}">
                </div>
                <div class="form-actions">
                    <button type="button" class="btn btn-ghost" data-fechar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">${p ? 'Salvar' : 'Cadastrar'}</button>
                </div>
            </form>`
    });
    const form = modal.corpo.querySelector('form');
    form.addEventListener('submit', async e => {
        e.preventDefault();
        const nome = form.nome.value.trim();
        const quantidade = form.quantidade.value === '' ? NaN : inteiro(form.quantidade.value);
        const defeito = inteiro(form.defeito.value);
        const valorReposicao = arred(form.valorReposicao.value);
        if (!nome) return toast('Informe o nome.', 'erro');
        if (isNaN(quantidade) || isNaN(defeito)) return toast('As quantidades precisam ser números inteiros.', 'erro');
        if (valorReposicao < 0) return toast('Valor inválido.', 'erro');
        const atual = p ? produtoPorId(p.id) : null;
        if (p && !atual) return toast('Este item foi excluído enquanto você editava.', 'erro');
        if (p && (atual.quantidade !== p.quantidade || (atual.defeito || 0) !== (p.defeito || 0))) {
            return toast('As quantidades mudaram enquanto você editava. Feche e abra de novo.', 'erro');
        }
        const alugadas = p ? alugadasAgora(p.id) : 0;
        if (quantidade - defeito < alugadas) {
            return toast(alugadas ? `${alugadas} estão com clientes. O total menos as com defeito não pode ser menor que isso.` : 'As com defeito não podem passar do total.', 'erro');
        }
        if (dados.produtos.some(x => ehPorQuantidade(x) && x.id !== (p && p.id) && normalizar(x.nome) === normalizar(nome))) {
            return toast('Já existe um item com esse nome. Edite a quantidade dele.', 'erro');
        }
        const id = p ? p.id : novoId();
        const campos = {
            id, nome, porQuantidade: true, categoria: CATEGORIA_QUANTIDADE, serie: '',
            quantidade, defeito, valorReposicao: valorReposicao || null, descricao: form.descricao.value.trim()
        };
        const atualizacoes = p ? prefixar('produtos/' + id + '/', campos) : { ['produtos/' + id]: { ...campos, disponivel: true } };
        if (!p || quantidade !== atual.quantidade || defeito !== (atual.defeito || 0)) {
            adicionarEventoProduto(atualizacoes, 'estoque', campos, {
                detalhe: p ? `Total: ${atual.quantidade} → ${quantidade} · com defeito: ${atual.defeito || 0} → ${defeito}` : `Cadastrado com ${quantidade}${defeito ? ` (${defeito} com defeito)` : ''}`
            });
        }
        const ok = await salvarComBotao(form.querySelector('[type=submit]'), () => gravar(atualizacoes), p ? 'Item atualizado!' : 'Item cadastrado!');
        if (ok) modal.fechar();
    });
}

/* =========================================================
   Na devolucao: quantas voltaram, com defeito ou perdidas
   ========================================================= */

function htmlLinhaDevolucaoQtd(loc, it) {
    const pend = pendenteDe(loc, it);
    const campo = (nome, rotulo, valor) => `
        <label><small>${rotulo}</small><input type="number" min="0" step="1" inputmode="numeric" value="${valor}" data-qtd="${nome}"></label>`;
    return `
        <div class="dev-item dev-item-qtd" data-chave-qtd="${esc(it.chave)}">
            <span><strong>${esc(nomeItem(it))}</strong> <small class="muted">· ${pend} com o cliente</small><small class="bloco" data-falta></small></span>
            <div class="dev-qtds">${campo('boas', 'Voltaram boas', pend)}${campo('defeito', 'Quebradas', 0)}${campo('perdidas', 'Perdidas', 0)}</div>
        </div>`;
}

/* Le as quantidades da tela. invalido = texto do erro, se houver. */
function lerQuantidades(form, loc) {
    const quantidades = {};
    let invalido = '';
    form.querySelectorAll('[data-chave-qtd]').forEach(linha => {
        const chave = linha.dataset.chaveQtd;
        const it = itensDe(loc).find(i => i.chave === chave);
        const q = {};
        linha.querySelectorAll('[data-qtd]').forEach(c => { q[c.dataset.qtd] = inteiro(c.value); });
        const soma = q.boas + q.defeito + q.perdidas;
        const pend = pendenteDe(loc, it);
        const falta = linha.querySelector('[data-falta]');
        falta.className = 'bloco texto-alerta';
        falta.textContent = '';
        if (isNaN(soma)) invalido = `${nomeItem(it)}: use números inteiros.`;
        else if (soma > pend) {
            invalido = `${nomeItem(it)}: só ${pend} estão com o cliente.`;
            falta.className = 'bloco texto-perigo';
            falta.textContent = `Passou ${soma - pend}: só ${pend} estão com o cliente`;
        } else {
            if (soma < pend) falta.textContent = `${pend - soma} ${plural(pend - soma, 'continua', 'continuam')} com o cliente`;
            if (soma > 0) quantidades[chave] = q;
        }
    });
    return { quantidades, invalido };
}

/* "48 voltaram, 2 quebradas" */
function textoQuantidades(q) {
    return [[q.boas, 'boa'], [q.defeito, 'quebrada'], [q.perdidas, 'perdida']]
        .filter(([n]) => n > 0).map(([n, t]) => `${n} ${plural(n, t)}`).join(', ');
}

/* Campo de cobranca por perda/quebra, ja com o valor sugerido. */
function montarCobrancaPerda(container, loc, obterQuantidades, aoMudar) {
    let manual = false;
    container.innerHTML = `
        <div class="entrega-box">
            <div class="field" style="margin:0">
                <label>Cobrar por perda ou quebra (R$)</label>
                <input type="number" name="cobrancaPerda" step="0.01" min="0" inputmode="decimal" placeholder="Vazio = não cobrar">
                <small class="muted" data-conta></small>
            </div>
        </div>`;
    container.hidden = true;
    const campo = container.querySelector('input');
    campo.addEventListener('input', () => { manual = true; aoMudar(); });
    function ruins() {
        const q = obterQuantidades();
        return Object.keys(q).map(ch => {
            const it = itensDe(loc).find(i => i.chave === ch);
            const p = produtoPorId(it.produtoId);
            return { nome: nomeBase(it), n: q[ch].defeito + q[ch].perdidas, cada: arred(p && p.valorReposicao) };
        }).filter(x => x.n > 0);
    }
    return {
        atualizar() {
            const lista = ruins();
            container.hidden = !lista.length;
            const sugestao = arred(lista.reduce((s, x) => s + x.n * x.cada, 0));
            if (!manual) campo.value = sugestao > 0 ? sugestao.toFixed(2) : '';
            container.querySelector('[data-conta]').textContent = lista.map(x => `${x.n}× ${x.nome}` + (x.cada > 0 ? ` a ${dinheiro(x.cada)}` : ' (sem valor no cadastro)')).join(' · ');
        },
        houve: () => ruins().length > 0,
        valor: () => ruins().length ? arred(campo.value) : 0,
        detalhe: () => ruins().map(x => `${x.n}× ${x.nome}`).join(', ')
    };
}
