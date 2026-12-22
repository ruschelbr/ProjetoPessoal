'use strict';

/* =========================================================
   Endereco do cliente e local onde o equipamento esta
   cliente.enderecoPartes = { cep, rua, numero, complemento, bairro, cidade, uf }
   cliente.endereco       = texto montado com as partes (usado na busca e nas locacoes)
   locacao.localUso       = { endereco, observacao } onde o equipamento ficou
   ========================================================= */

const ESTADOS_UF = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];

function textoEndereco(e) {
    const rua = [e.rua, e.numero].filter(Boolean).join(', ') + (e.complemento ? ' ' + e.complemento : '');
    const cidade = [e.cidade, e.uf].filter(Boolean).join('/');
    return [rua, e.bairro, cidade, e.cep ? 'CEP ' + e.cep : ''].filter(Boolean).join(' - ');
}

function formatarCep(valor) {
    const n = String(valor || '').replace(/\D/g, '');
    return n.length === 8 ? n.slice(0, 5) + '-' + n.slice(5) : String(valor || '').trim();
}

/* Onde o equipamento esta. Locacoes antigas usam o endereco de entrega ou o do cadastro. */
function localDe(loc) {
    if (loc.localUso && loc.localUso.endereco) return { endereco: loc.localUso.endereco, observacao: loc.localUso.observacao || '', origem: '' };
    if (loc.taxaEntrega && loc.taxaEntrega.endereco) return { endereco: loc.taxaEntrega.endereco, observacao: '', origem: 'endereço da entrega' };
    const c = clientePorId(loc.clienteId);
    if (c && c.endereco) return { endereco: c.endereco, observacao: '', origem: 'endereço do cadastro do cliente' };
    return { endereco: '', observacao: '', origem: '' };
}

function linkMapa(endereco) {
    return endereco ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(endereco) : '';
}

function htmlLinkMapa(endereco) {
    return endereco ? `<a class="link" href="${esc(linkMapa(endereco))}" target="_blank" rel="noopener">Ver no mapa</a>` : '';
}

/* =========================================================
   CPF e CNPJ
   ========================================================= */

/* So letras e numeros (o CNPJ novo pode ter letras). */
function limparDocumento(valor) {
    return String(valor || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
}

function digitoVerificador(texto, pesos) {
    const soma = pesos.reduce((s, peso, i) => s + (texto.charCodeAt(i) - 48) * peso, 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
}

function documentoValido(valor) {
    const d = limparDocumento(valor);
    if (/^(.)\1+$/.test(d)) return false;
    if (/^\d{11}$/.test(d)) {
        const d1 = digitoVerificador(d, [10, 9, 8, 7, 6, 5, 4, 3, 2]);
        const d2 = digitoVerificador(d, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
        return d.endsWith('' + d1 + d2);
    }
    if (/^[0-9A-Z]{12}\d{2}$/.test(d)) {
        const d1 = digitoVerificador(d, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
        const d2 = digitoVerificador(d, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
        return d.endsWith('' + d1 + d2);
    }
    return false;
}

function ehEmpresa(documento) {
    return limparDocumento(documento).length > 11;
}

function formatarDocumento(valor) {
    const d = limparDocumento(valor);
    if (/^\d{11}$/.test(d)) return d.replace(/(.{3})(.{3})(.{3})(.{2})/, '$1.$2.$3-$4');
    if (d.length === 14) return d.replace(/(.{2})(.{3})(.{3})(.{4})(.{2})/, '$1.$2.$3/$4-$5');
    return String(valor || '').trim();
}

/* O que falta no cadastro (para avisar nos clientes antigos). */
function faltaNoCadastro(c) {
    const falta = [];
    if (!c.telefone) falta.push('telefone');
    if (!c.documento) falta.push('CPF/CNPJ');
    if (!c.enderecoPartes) falta.push(c.endereco ? 'endereço completo' : 'endereço');
    return falta;
}

/* Avisos ao escolher o cliente em uma locacao ou reserva. */
function htmlAvisoCliente(c) {
    if (!c) return '';
    let html = '';
    if (c.naoAlugar) {
        html += `<div class="alerta-item perigo"><div class="alerta-texto"><strong>Cliente marcado como "não alugar"</strong><span>${esc(c.naoAlugar.motivo || 'Sem motivo informado')}${c.naoAlugar.por ? ' · por ' + esc(c.naoAlugar.por) : ''}</span></div></div>`;
    }
    const falta = faltaNoCadastro(c);
    if (falta.length) {
        html += `<p class="hint hint-solto texto-alerta">Cadastro incompleto: falta ${esc(falta.join(', '))}. <button type="button" class="link link-btn" onclick="abrirFormCliente('${esc(c.id)}')">Completar</button></p>`;
    }
    return html;
}

/* Pede confirmacao se o cliente estiver marcado como "nao alugar". */
function confirmarCliente(c) {
    return !c.naoAlugar || confirm(`ATENÇÃO: ${c.nome} está marcado como "não alugar".\nMotivo: ${c.naoAlugar.motivo || 'não informado'}\n\nContinuar mesmo assim?`);
}

/* =========================================================
   Alterar onde o equipamento esta
   ========================================================= */

function abrirLocal(locacaoId) {
    const loc = locacaoPorId(locacaoId);
    if (!loc) return;
    const atual = localDe(loc);
    const modal = abrirModal({
        titulo: 'Onde está o equipamento',
        tamanho: 'sm',
        corpo: `
            <form class="form" novalidate>
                <p class="muted">${esc(nomeProdutoDe(loc))} · ${esc(nomeClienteDe(loc))}</p>
                <div class="field">
                    <label>Endereço *</label>
                    <input type="text" name="endereco" value="${esc(atual.endereco)}" autofocus>
                </div>
                <div class="field">
                    <label>Observação do local</label>
                    <input type="text" name="observacao" value="${esc(atual.observacao)}" placeholder="Ex: sala 302, falar com a portaria">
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
        const endereco = form.endereco.value.trim();
        if (!endereco) return toast('Informe o endereço.', 'erro');
        const anterior = localDe(l).endereco;
        const atualizacoes = { ['locacoes/' + locacaoId + '/localUso']: { endereco, observacao: form.observacao.value.trim() } };
        /* Busca ainda marcada para o endereco antigo acompanha a mudanca */
        tarefasDe(l).filter(t => t.status === 'pendente' && t.tipo === 'busca' && t.endereco === anterior).forEach(t => {
            atualizacoes['locacoes/' + locacaoId + '/agenda/' + t.id + '/endereco'] = endereco;
        });
        if (endereco !== anterior) {
            adicionarEvento(atualizacoes, 'local', l, { detalhe: (anterior ? `De "${anterior}" para ` : '') + `"${endereco}"` });
        }
        const ok = await salvarComBotao(form.querySelector('[type=submit]'), () => gravar(atualizacoes), 'Endereço salvo!');
        if (ok) modal.fechar();
    });
}
