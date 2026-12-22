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
            (termoNum && [c.telefone, c.telefone2, c.documento].some(v => String(v || '').replace(/\D/g, '').includes(termoNum))));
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
        const comCliente = ativas.reduce((s, l) => s + itensAtivosDe(l).reduce((n, i) => n + pendenteDe(l, i), 0), 0);
        const atrasada = ativas.some(l => diasParaVencer(l) < 0);
        return `
            <button class="card-item" onclick="abrirDetalhesCliente('${esc(c.id)}')">
                <div class="card-item-topo">
                    <span class="card-item-cat">${ativas.length ? comCliente + ' ' + plural(comCliente, 'item', 'itens') : 'Sem locação'}</span>
                    ${c.naoAlugar ? badge('Não alugar', 'perigo') : atrasada ? badge('Vencida', 'perigo') : ativas.length ? badge('Ativo', 'ok') : ''}
                </div>
                <strong class="card-item-titulo">${esc(c.nome)}</strong>
                ${c.telefone ? `<span class="card-item-sub">${esc(c.telefone)}</span>` : ''}
                ${c.email ? `<span class="card-item-sub">${esc(c.email)}</span>` : ''}
                ${faltaNoCadastro(c).length ? '<span class="card-item-sub texto-alerta">Cadastro incompleto</span>' : ''}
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
                        <span><strong>${esc(nomeProdutoDe(l))}</strong><small class="muted bloco">${fmtData(inicioDe(l))} → ${fmtData(fimExibido(l))}</small></span>
                        <span class="linha-link-dir">${dinheiro(totalDevido(l))} ${l.ativo || l.cancelada ? badge(sit.texto, sit.classe) : ''} ${l.cancelada && !saldoDe(l) ? '' : badge(pag.texto, pag.classe)}</span>
                    </button>`;
            };

            const wpp2 = linkWhatsApp(c.telefone2);
            const ref = c.referencia;
            modal.corpo.innerHTML = `
                ${htmlAvisoCliente(c)}
                <div class="info-grid">
                    ${linhaInfo('Telefone', c.telefone ? esc(c.telefone) + (wpp ? ` <a class="link" href="${wpp}" target="_blank" rel="noopener">WhatsApp</a>` : '') : '—')}
                    ${c.telefone2 ? linhaInfo('Outro telefone', esc(c.telefone2) + (wpp2 ? ` <a class="link" href="${wpp2}" target="_blank" rel="noopener">WhatsApp</a>` : '')) : ''}
                    ${c.responsavel ? linhaInfo('Responsável na empresa', esc(c.responsavel)) : ''}
                    ${ref ? linhaInfo('Contato de referência', esc([ref.nome, ref.parentesco, ref.telefone].filter(Boolean).join(' · '))) : ''}
                    ${linhaInfo('E-mail', c.email ? esc(c.email) : '—')}
                    ${linhaInfo('CPF/CNPJ', c.documento ? esc(c.documento) : '—')}
                    ${linhaInfo('Endereço', c.endereco ? esc(c.endereco) + ' ' + htmlLinkMapa(c.endereco) : '—')}
                    ${linhaInfo('Cliente desde', esc(c.dataCriacao || '—'))}
                    ${linhaInfo('A receber', saldo > 0 ? `<span class="texto-perigo">${dinheiro(saldo)}</span>` : 'Nada pendente')}
                </div>
                ${c.observacoes ? `<p class="obs">${esc(c.observacoes)}</p>` : ''}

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
    const v = c || {};
    const end = v.enderecoPartes || {};
    const ref = v.referencia || {};
    const campo = (nome, rotulo, valor, extra) => `
        <div class="field">
            <label>${rotulo}</label>
            <input type="text" name="${nome}" value="${esc(valor || '')}" ${extra || ''}>
        </div>`;

    const modal = abrirModal({
        titulo: c ? 'Editar cliente' : 'Novo cliente',
        corpo: `
            <form class="form" novalidate>
                ${campo('nome', 'Nome completo ou empresa *', v.nome, 'autofocus')}
                <div class="form-grid">
                    ${campo('documento', 'CPF ou CNPJ *', v.documento, 'autocomplete="off"')}
                    <div data-empresa hidden>${campo('responsavel', 'Responsável na empresa', v.responsavel)}</div>
                </div>
                <div class="form-grid">
                    <div class="field">
                        <label>Telefone *</label>
                        <input type="tel" name="telefone" placeholder="(00) 00000-0000" value="${esc(v.telefone || '')}">
                    </div>
                    <div class="field">
                        <label>Outro telefone</label>
                        <input type="tel" name="telefone2" value="${esc(v.telefone2 || '')}">
                    </div>
                </div>
                <div class="field">
                    <label>E-mail</label>
                    <input type="email" name="email" value="${esc(v.email || '')}">
                </div>

                <h3 class="secao-titulo">Endereço *</h3>
                ${v.endereco && !v.enderecoPartes ? `<p class="hint hint-solto">Endereço salvo antes: <strong>${esc(v.endereco)}</strong>. Preencha os campos abaixo para completar.</p>` : ''}
                <div class="form-grid">
                    ${campo('cep', 'CEP *', end.cep, 'inputmode="numeric" placeholder="00000-000"')}
                    ${campo('rua', 'Rua *', end.rua)}
                    ${campo('numero', 'Número *', end.numero, 'placeholder="Ou s/n"')}
                    ${campo('complemento', 'Complemento', end.complemento, 'placeholder="Apto, bloco, sala..."')}
                    ${campo('bairro', 'Bairro *', end.bairro)}
                    ${campo('cidade', 'Cidade *', end.cidade)}
                    <div class="field">
                        <label>Estado *</label>
                        <select name="uf"><option value="">—</option>${opcoesSelect(ESTADOS_UF, end.uf || '')}</select>
                    </div>
                </div>

                <h3 class="secao-titulo">Contato de referência <small class="muted">(se não conseguir falar com o cliente)</small></h3>
                <div class="form-grid">
                    ${campo('refNome', 'Nome', ref.nome)}
                    ${campo('refTelefone', 'Telefone', ref.telefone)}
                    ${campo('refParentesco', 'Quem é', ref.parentesco, 'placeholder="Ex: mãe, sócio, colega"')}
                </div>

                <h3 class="secao-titulo">Anotações internas</h3>
                <div class="field">
                    <textarea name="observacoes" rows="2" placeholder="Só a equipe vê">${esc(v.observacoes || '')}</textarea>
                </div>
                <label class="check check-linha"><input type="checkbox" name="naoAlugar"${v.naoAlugar ? ' checked' : ''}> Não alugar para este cliente (mostra um alerta)</label>
                <div class="field" data-motivo-bloqueio${v.naoAlugar ? '' : ' hidden'}>
                    <label>Motivo *</label>
                    <input type="text" name="motivoNaoAlugar" value="${esc((v.naoAlugar || {}).motivo || '')}" placeholder="Ex: não devolveu na data, ficou devendo">
                </div>

                <div class="form-actions">
                    <button type="button" class="btn btn-ghost" data-fechar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">${c ? 'Salvar' : 'Cadastrar'}</button>
                </div>
            </form>`
    });

    const form = modal.corpo.querySelector('form');
    const mostrarEmpresa = () => {
        form.querySelector('[data-empresa]').hidden = !ehEmpresa(form.documento.value) && !form.responsavel.value;
    };
    form.documento.addEventListener('input', mostrarEmpresa);
    form.documento.addEventListener('blur', () => { form.documento.value = formatarDocumento(form.documento.value); });
    form.cep.addEventListener('blur', () => { form.cep.value = formatarCep(form.cep.value); });
    form.naoAlugar.addEventListener('change', () => {
        form.querySelector('[data-motivo-bloqueio]').hidden = !form.naoAlugar.checked;
        if (form.naoAlugar.checked) form.motivoNaoAlugar.focus();
    });
    mostrarEmpresa();

    form.addEventListener('submit', async e => {
        e.preventDefault();
        const texto = nome => form[nome].value.trim();
        const soNumeros = t => String(t || '').replace(/\D/g, '');
        const nome = texto('nome');
        const telefone = texto('telefone');
        const email = texto('email');
        const documento = formatarDocumento(texto('documento'));
        if (c && !clientePorId(c.id)) return toast('Este cliente foi excluído enquanto você editava.', 'erro');
        if (!nome) return toast('Informe o nome do cliente.', 'erro');
        if (!telefone) return toast('Informe o telefone do cliente.', 'erro');
        if (email && !form.email.checkValidity()) return toast('E-mail inválido.', 'erro');

        /* Documento: obrigatorio, valido e sem repetir (cliente antigo sem mudanca nao trava) */
        const mudouDocumento = !c || limparDocumento(c.documento) !== limparDocumento(documento);
        if (!documento && mudouDocumento) return toast('Informe o CPF ou CNPJ.', 'erro');
        if (documento && mudouDocumento) {
            if (!documentoValido(documento)) return toast('CPF ou CNPJ inválido. Confira os números.', 'erro');
            const igual = dados.clientes.find(x => x.id !== v.id && limparDocumento(x.documento) === limparDocumento(documento));
            if (igual) return toast(`Este CPF/CNPJ já está cadastrado: ${igual.nome}.`, 'erro');
        }

        /* Endereco: completo, ou como estava nos clientes antigos */
        const partes = {
            cep: formatarCep(texto('cep')), rua: texto('rua'), numero: texto('numero'),
            complemento: texto('complemento'), bairro: texto('bairro'), cidade: texto('cidade'), uf: form.uf.value
        };
        const semEndereco = !Object.values(partes).some(Boolean);
        const rotulos = { cep: 'CEP', rua: 'rua', numero: 'número', bairro: 'bairro', cidade: 'cidade', uf: 'estado' };
        const falta = Object.keys(rotulos).filter(k => !partes[k]).map(k => rotulos[k]);
        const manterAntigo = c && !v.enderecoPartes && semEndereco;
        if (!manterAntigo) {
            if (falta.length) return toast('Endereço incompleto. Falta: ' + falta.join(', ') + '.', 'erro');
            if (soNumeros(partes.cep).length !== 8) return toast('O CEP precisa ter 8 números.', 'erro');
        }
        if (form.naoAlugar.checked && !texto('motivoNaoAlugar')) return toast('Informe o motivo para não alugar.', 'erro');

        const pendencias = [];
        if (!documento) pendencias.push('CPF/CNPJ');
        if (manterAntigo) pendencias.push('endereço completo');
        if (pendencias.length && !confirm(`O cadastro continua incompleto (falta ${pendencias.join(' e ')}). Salvar assim mesmo?`)) return;

        const mudouTelefone = !c || soNumeros(c.telefone) !== soNumeros(telefone);
        const mesmoTelefone = mudouTelefone && dados.clientes.find(x => x.id !== v.id && soNumeros(telefone) &&
            [x.telefone, x.telefone2].some(t => soNumeros(t) === soNumeros(telefone)));
        if (mesmoTelefone && !confirm(`O telefone ${telefone} já é de ${mesmoTelefone.nome}. É outro cliente mesmo?`)) return;

        const id = c ? c.id : novoId();
        const referencia = { nome: texto('refNome'), telefone: texto('refTelefone'), parentesco: texto('refParentesco') };
        const motivo = texto('motivoNaoAlugar');
        const mesmoBloqueio = v.naoAlugar && v.naoAlugar.motivo === motivo;
        const campos = {
            id,
            nome,
            telefone,
            telefone2: texto('telefone2'),
            email,
            documento,
            responsavel: ehEmpresa(documento) ? texto('responsavel') : '',
            endereco: manterAntigo ? (v.endereco || '') : textoEndereco(partes),
            enderecoPartes: manterAntigo ? null : partes,
            referencia: Object.values(referencia).some(Boolean) ? referencia : null,
            observacoes: texto('observacoes'),
            naoAlugar: !form.naoAlugar.checked ? null : mesmoBloqueio ? v.naoAlugar : { motivo, por: operadorAtual(), em: Date.now() }
        };
        const atualizacoes = c
            ? prefixar('clientes/' + id + '/', campos)
            : { ['clientes/' + id]: { ...campos, dataCriacao: new Date().toLocaleDateString('pt-BR') } };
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
