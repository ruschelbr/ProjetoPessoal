'use strict';

function linkWhatsApp(telefone, mensagem) {
    let numero = String(telefone || '').replace(/\D/g, '');
    if (!numero) return '';
    if (numero.length <= 11) numero = '55' + numero;
    return 'https://wa.me/' + numero + (mensagem ? '?text=' + encodeURIComponent(mensagem) : '');
}

function renderClientes() {
    const lista = document.getElementById('listaClientes');
    if (!lista) return;
    if (!dadosProntos()) {
        lista.innerHTML = skeletonLinhas(6);
        return;
    }

    const termo = normalizar(document.getElementById('buscaClientes').value);
    let itens = dados.clientes;
    if (termo) {
        const termoNum = termo.replace(/\D/g, '');
        itens = itens.filter(c =>
            normalizar([c.nome, c.email, c.endereco, c.documento].join(' ')).includes(termo) ||
            (termoNum && String(c.telefone || '').replace(/\D/g, '').includes(termoNum)));
    }
    itens = [...itens].sort((a, b) => normalizar(a.nome).localeCompare(normalizar(b.nome)));

    if (!itens.length) {
        lista.innerHTML = dados.clientes.length
            ? vazio('Nenhum cliente encontrado.')
            : vazio('Nenhum cliente cadastrado.', '<button class="btn btn-primary" onclick="abrirFormCliente()">Cadastrar cliente</button>');
        return;
    }

    lista.innerHTML = '<div class="grid-cards">' + itens.map(c => {
        const ativas = dados.locacoes.filter(l => l.ativo && l.clienteId === c.id);
        const saldo = arred(dados.locacoes.filter(l => l.clienteId === c.id).reduce((s, l) => s + Math.max(0, saldoDe(l)), 0));
        const comCliente = ativas.reduce((s, l) => s + itensAtivosDe(l).length, 0);
        const atrasada = ativas.some(l => diasParaVencer(l) < 0);
        return `
            <button class="card-item" onclick="abrirDetalhesCliente('${esc(c.id)}')">
                <div class="card-item-topo">
                    <span class="card-item-cat">${ativas.length ? comCliente + ' ' + plural(comCliente, 'equipamento') : 'Sem locação'}</span>
                    ${atrasada ? badge('Vencida', 'perigo') : ativas.length ? badge('Ativo', 'ok') : ''}
                </div>
                <strong class="card-item-titulo">${esc(c.nome)}</strong>
                ${c.telefone ? `<span class="card-item-sub">${esc(c.telefone)}</span>` : ''}
                ${c.email ? `<span class="card-item-sub">${esc(c.email)}</span>` : ''}
                ${saldo > 0 ? `<span class="card-item-rodape texto-perigo">A receber ${dinheiro(saldo)}</span>` : ''}
            </button>`;
    }).join('') + '</div>';
}

function abrirDetalhesCliente(clienteId) {
    abrirModal({
        titulo: 'Cliente',
        tamanho: 'lg',
        atualizar(modal) {
            const c = clientePorId(clienteId);
            if (!c) {
                modal.corpo.innerHTML = vazio('Cliente não encontrado.');
                return;
            }
            modal.definirTitulo(c.nome);
            const todas = dados.locacoes.filter(l => l.clienteId === c.id);
            const ativas = todas.filter(l => l.ativo).sort((a, b) => String(fimAtual(a)).localeCompare(String(fimAtual(b))));
            const anteriores = todas.filter(l => !l.ativo).sort((a, b) => String(b.dataDevolucaoReal || '').localeCompare(String(a.dataDevolucaoReal || '')));
            const saldo = arred(todas.reduce((s, l) => s + Math.max(0, saldoDe(l)), 0));
            const wpp = linkWhatsApp(c.telefone);
            const reservasCli = reservasAtivas().filter(r => r.clienteId === c.id);

            const linhaLoc = l => {
                const sit = situacaoDe(l);
                const pag = statusPagamento(l);
                return `
                    <button class="linha-link" onclick="abrirDetalhesLocacao('${esc(l.id)}')">
                        <span><strong>${esc(nomeProdutoDe(l))}</strong><small class="muted bloco">${fmtData(inicioDe(l))} → ${fmtData(l.ativo ? fimAtual(l) : l.dataDevolucaoReal)}</small></span>
                        <span class="linha-link-dir">${dinheiro(totalDevido(l))} ${l.ativo ? badge(sit.texto, sit.classe) : ''} ${badge(pag.texto, pag.classe)}</span>
                    </button>`;
            };

            modal.corpo.innerHTML = `
                <div class="info-grid">
                    ${linhaInfo('Telefone', c.telefone ? esc(c.telefone) + (wpp ? ` <a class="link" href="${wpp}" target="_blank" rel="noopener">WhatsApp</a>` : '') : '—')}
                    ${linhaInfo('E-mail', c.email ? esc(c.email) : '—')}
                    ${linhaInfo('CPF/CNPJ', c.documento ? esc(c.documento) : '—')}
                    ${linhaInfo('Endereço', c.endereco ? esc(c.endereco) : '—')}
                    ${linhaInfo('Cliente desde', esc(c.dataCriacao || '—'))}
                    ${linhaInfo('A receber', saldo > 0 ? `<span class="texto-perigo">${dinheiro(saldo)}</span>` : 'Nada pendente')}
                </div>

                <h3 class="secao-titulo">Locações ativas (${ativas.length})</h3>
                ${ativas.length ? ativas.map(linhaLoc).join('') : '<p class="muted">Nenhuma locação ativa.</p>'}

                ${reservasCli.length ? `
                    <h3 class="secao-titulo">Reservas (${reservasCli.length})</h3>
                    ${reservasCli.map(r => `
                        <button class="linha-link" onclick="abrirDetalhesReserva('${esc(r.id)}')">
                            <span><strong>${esc(nomeProdutoDe(r))}</strong><small class="muted bloco">${fmtData(r.inicio)} → ${fmtData(r.fim)}</small></span>
                            <span class="linha-link-dir">${badge(situacaoReserva(r).texto, situacaoReserva(r).classe)}</span>
                        </button>`).join('')}` : ''}

                ${anteriores.length ? `
                    <h3 class="secao-titulo">Locações anteriores (${anteriores.length})</h3>
                    ${anteriores.slice(0, 15).map(linhaLoc).join('')}` : ''}

                <div class="form-actions">
                    ${ehAdmin() && !todas.length && !dados.reservas.some(r => r.clienteId === c.id) ? `<button class="btn btn-danger-ghost" onclick="excluirCliente('${esc(c.id)}')">Excluir</button>` : ''}
                    <button class="btn" onclick="abrirFormCliente('${esc(c.id)}')">Editar</button>
                    <button class="btn" onclick="abrirFormReserva(null, {clienteId:'${esc(c.id)}'})">Nova reserva</button>
                    <button class="btn btn-primary" onclick="novaLocacao({clienteId:'${esc(c.id)}'})">Nova locação</button>
                </div>`;
        }
    });
}

function abrirFormCliente(clienteId) {
    const c = clienteId ? clientePorId(clienteId) : null;
    const modal = abrirModal({
        titulo: c ? 'Editar cliente' : 'Novo cliente',
        corpo: `
            <form class="form" novalidate>
                <div class="field">
                    <label>Nome completo *</label>
                    <input type="text" name="nome" required value="${c ? esc(c.nome) : ''}">
                </div>
                <div class="form-grid">
                    <div class="field">
                        <label>Telefone *</label>
                        <input type="tel" name="telefone" required placeholder="(00) 00000-0000" value="${c ? esc(c.telefone || '') : ''}">
                    </div>
                    <div class="field">
                        <label>CPF/CNPJ</label>
                        <input type="text" name="documento" value="${c ? esc(c.documento || '') : ''}">
                    </div>
                </div>
                <div class="field">
                    <label>E-mail</label>
                    <input type="email" name="email" value="${c ? esc(c.email || '') : ''}">
                </div>
                <div class="field">
                    <label>Endereço</label>
                    <input type="text" name="endereco" value="${c ? esc(c.endereco || '') : ''}">
                </div>
                <div class="form-actions">
                    <button type="button" class="btn btn-ghost" data-fechar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">${c ? 'Salvar' : 'Cadastrar'}</button>
                </div>
            </form>`
    });

    const form = modal.corpo.querySelector('form');
    form.addEventListener('submit', async e => {
        e.preventDefault();
        const nome = form.nome.value.trim();
        const telefone = form.telefone.value.trim();
        const email = form.email.value.trim();
        if (!nome) return toast('Informe o nome do cliente.', 'erro');
        if (!telefone) return toast('Informe o telefone do cliente.', 'erro');
        if (email && !form.email.checkValidity()) return toast('E-mail inválido.', 'erro');

        const id = c ? c.id : novoId();
        const cliente = {
            ...(c || {}),
            id,
            nome,
            telefone,
            email,
            documento: form.documento.value.trim(),
            endereco: form.endereco.value.trim(),
            dataCriacao: c ? (c.dataCriacao || '') : new Date().toLocaleDateString('pt-BR')
        };
        const atualizacoes = { ['clientes/' + id]: cliente };
        /* Mantem o nome salvo nas locacoes atualizado */
        if (c && c.nome !== nome) {
            dados.locacoes.filter(l => l.clienteId === id).forEach(l => {
                atualizacoes['locacoes/' + l.id + '/clienteNome'] = nome;
            });
        }

        const ok = await salvarComBotao(form.querySelector('[type=submit]'),
            () => gravar(atualizacoes), c ? 'Cliente atualizado!' : 'Cliente cadastrado!');
        if (ok) modal.fechar();
    });
}

async function excluirCliente(clienteId) {
    if (!exigirAdmin('excluir clientes')) return;
    const c = clientePorId(clienteId);
    if (!c) return;
    if (dados.locacoes.some(l => l.clienteId === clienteId)) {
        return toast('Este cliente possui locações registradas e não pode ser excluído.', 'erro');
    }
    if (dados.reservas.some(r => r.clienteId === clienteId)) {
        return toast('Este cliente possui reservas registradas e não pode ser excluído.', 'erro');
    }
    if (!confirm(`Excluir o cliente "${c.nome}"?`)) return;
    try {
        await gravar({ ['clientes/' + clienteId]: null });
        toast('Cliente excluído.', 'ok');
        fecharTodosModais();
    } catch (err) {
        toast('Erro ao excluir: ' + err.message, 'erro');
    }
}

registrarPagina('clientes', { titulo: 'Clientes', render: renderClientes });

document.addEventListener('DOMContentLoaded', () => {
    const busca = document.getElementById('buscaClientes');
    if (busca) busca.addEventListener('input', renderClientes);
});
