'use strict';

/* =========================================================
   Avisos (toasts)
   ========================================================= */

function toast(mensagem, tipo) {
    let raiz = document.getElementById('toastRoot');
    if (!raiz) {
        raiz = document.createElement('div');
        raiz.id = 'toastRoot';
        document.body.appendChild(raiz);
    }
    const el = document.createElement('div');
    el.className = 'toast' + (tipo ? ' toast-' + tipo : '');
    el.setAttribute('role', 'status');
    el.textContent = mensagem;
    raiz.appendChild(el);
    requestAnimationFrame(() => el.classList.add('visivel'));
    setTimeout(() => {
        el.classList.remove('visivel');
        setTimeout(() => el.remove(), 250);
    }, tipo === 'erro' ? 5000 : 3000);
}

/* =========================================================
   Modais (empilhaveis)
   ========================================================= */

const pilhaModais = [];

/* opcoes: { titulo, corpo (html), tamanho: 'sm'|'md'|'lg', atualizar: fn(modal) } */
function abrirModal(opcoes) {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `
        <div class="modal modal-${opcoes.tamanho || 'md'}" role="dialog" aria-modal="true">
            <div class="modal-header">
                <h2>${esc(opcoes.titulo)}</h2>
                <button type="button" class="icon-btn" data-fechar aria-label="Fechar">&times;</button>
            </div>
            <div class="modal-body"></div>
        </div>`;

    const modal = {
        overlay,
        corpo: overlay.querySelector('.modal-body'),
        atualizar: opcoes.atualizar || null,
        fechar() {
            const i = pilhaModais.indexOf(modal);
            if (i >= 0) pilhaModais.splice(i, 1);
            overlay.classList.remove('visivel');
            setTimeout(() => overlay.remove(), 150);
            if (!pilhaModais.length) document.body.classList.remove('com-modal');
        },
        definirTitulo(titulo) {
            overlay.querySelector('.modal-header h2').textContent = titulo;
        }
    };

    if (opcoes.corpo !== undefined) modal.corpo.innerHTML = opcoes.corpo;

    overlay.querySelector('[data-fechar]').addEventListener('click', () => modal.fechar());
    let cliqueComecouFora = false;
    overlay.addEventListener('mousedown', e => { cliqueComecouFora = e.target === overlay; });
    overlay.addEventListener('click', e => {
        if (e.target === overlay && cliqueComecouFora) modal.fechar();
    });
    modal.corpo.addEventListener('click', e => {
        if (e.target.closest('[data-fechar]')) modal.fechar();
    });

    document.getElementById('modalRoot').appendChild(overlay);
    document.body.classList.add('com-modal');
    pilhaModais.push(modal);
    requestAnimationFrame(() => overlay.classList.add('visivel'));

    if (typeof opcoes.atualizar === 'function') opcoes.atualizar(modal);

    const foco = overlay.querySelector('[autofocus]') || overlay.querySelector('input:not([type=hidden]):not([readonly]), select, textarea');
    if (foco) setTimeout(() => foco.focus(), 60);

    return modal;
}

function fecharTodosModais() {
    [...pilhaModais].forEach(m => m.fechar());
}

function atualizarModaisAbertos() {
    pilhaModais.forEach(m => {
        if (typeof m.atualizar === 'function') m.atualizar(m);
    });
}

document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && pilhaModais.length) {
        pilhaModais[pilhaModais.length - 1].fechar();
    }
});

/* Executa o salvamento travando o botao para evitar clique duplo. */
async function salvarComBotao(botao, acao, mensagemOk) {
    if (botao && botao.disabled) return false;
    const textoOriginal = botao ? botao.innerHTML : '';
    if (botao) {
        botao.disabled = true;
        botao.innerHTML = '<span class="spinner"></span> Salvando...';
    }
    try {
        const resultado = await acao();
        if (resultado && resultado.pendente) {
            toast('Sem conexão: salvo neste aparelho, será enviado quando a internet voltar.', 'alerta');
        } else if (mensagemOk) {
            toast(mensagemOk, 'ok');
        }
        return true;
    } catch (err) {
        console.error(err);
        toast('Erro ao salvar: ' + (err && err.message ? err.message : err), 'erro');
        if (botao) {
            botao.disabled = false;
            botao.innerHTML = textoOriginal;
        }
        return false;
    }
}

/* =========================================================
   Pecas de interface
   ========================================================= */

function badge(texto, classe) {
    return `<span class="badge badge-${classe || 'neutro'}">${esc(texto)}</span>`;
}

function vazio(texto, acaoHtml) {
    return `<div class="vazio"><p>${esc(texto)}</p>${acaoHtml || ''}</div>`;
}

function skeletonLinhas(n) {
    let html = '<div class="skeleton-lista">';
    for (let i = 0; i < n; i++) html += '<span class="skeleton"></span>';
    return html + '</div>';
}

function linhaInfo(rotulo, valor) {
    return `<div class="info-linha"><span>${esc(rotulo)}</span><strong>${valor}</strong></div>`;
}

function opcoesSelect(lista, selecionado) {
    return lista.map(v => `<option value="${esc(v)}"${v === selecionado ? ' selected' : ''}>${esc(v)}</option>`).join('');
}

function atualizarIndicadorConexao() {
    const el = document.getElementById('statusConexao');
    if (!el) return;
    el.classList.toggle('offline', !conectado);
    el.title = conectado ? 'Conectado' : 'Sem conexão — alterações serão sincronizadas depois';
    el.querySelector('span').textContent = conectado ? '' : 'Offline';
}

/* =========================================================
   Login
   ========================================================= */

let operadorAutenticado = sessionStorage.getItem('operadorAutenticado') === 'true';

function entrarSistema(e) {
    if (e) e.preventDefault();
    const campo = document.getElementById('senhaOperador');
    const campoNome = document.getElementById('nomeOperador');
    const nome = campoNome ? campoNome.value.trim() : '';
    if (!nome) {
        toast('Informe seu nome para entrar.', 'erro');
        if (campoNome) campoNome.focus();
        return;
    }
    if (campo && campo.value === SENHA_PADRAO) {
        localStorage.setItem('operadorNome', nome);
        operadorAutenticado = true;
        sessionStorage.setItem('operadorAutenticado', 'true');
        campo.value = '';
        aplicarEstadoLogin();
        renderizarRota();
    } else {
        toast('Senha incorreta.', 'erro');
        if (campo) { campo.select(); campo.focus(); }
    }
}

function sairSistema() {
    if (!confirm('Deseja sair do sistema?')) return;
    operadorAutenticado = false;
    sessionStorage.removeItem('operadorAutenticado');
    fecharTodosModais();
    aplicarEstadoLogin();
}

function trocarOperador() {
    const nome = prompt('Quem está usando o sistema agora?', operadorAtual());
    if (nome === null) return;
    if (!nome.trim()) return toast('O nome não pode ficar vazio.', 'erro');
    localStorage.setItem('operadorNome', nome.trim());
    atualizarNomeOperador();
    toast('Agora as ações serão registradas como ' + nome.trim() + '.', 'ok');
}

function atualizarNomeOperador() {
    const el = document.getElementById('nomeOperadorTopo');
    if (el) el.textContent = operadorAtual() || 'Informar nome';
    const campo = document.getElementById('nomeOperador');
    if (campo && !campo.value) campo.value = operadorAtual();
}

function aplicarEstadoLogin() {
    atualizarNomeOperador();
    /* Sessao antiga sem nome: pede o nome antes de continuar */
    if (operadorAutenticado && !operadorAtual()) {
        operadorAutenticado = false;
        sessionStorage.removeItem('operadorAutenticado');
    }
    document.documentElement.classList.toggle('autenticado', operadorAutenticado);
    const login = document.getElementById('loginScreen');
    if (login) login.hidden = operadorAutenticado;
    const app = document.getElementById('app');
    if (app) app.hidden = !operadorAutenticado;
    if (!operadorAutenticado) {
        const campo = operadorAtual() ? document.getElementById('senhaOperador') : document.getElementById('nomeOperador');
        if (campo) setTimeout(() => campo.focus(), 50);
    }
}

/* =========================================================
   Navegacao (pagina unica com #rotas)
   ========================================================= */

const paginas = {};
let rotaAtual = null;

function registrarPagina(nome, definicao) {
    paginas[nome] = definicao;
}

function irPara(rota) {
    if (location.hash !== '#' + rota) location.hash = rota;
    else renderizarRota();
}

function renderizarRota() {
    const nome = location.hash.replace('#', '') || 'dashboard';
    const rota = paginas[nome] ? nome : 'dashboard';
    const mudou = rota !== rotaAtual;
    rotaAtual = rota;

    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + rota));
    document.querySelectorAll('.nav-tab').forEach(a => a.classList.toggle('active', a.dataset.rota === rota));
    document.title = (paginas[rota].titulo || 'Painel') + ' · Locação de Equipamentos';

    if (mudou) {
        window.scrollTo(0, 0);
        if (typeof paginas[rota].aoEntrar === 'function') paginas[rota].aoEntrar();
    }
    renderizarPaginaAtual();
}

function renderizarPaginaAtual() {
    if (!operadorAutenticado || !rotaAtual) return;
    const pagina = paginas[rotaAtual];
    if (pagina && typeof pagina.render === 'function') pagina.render();
}

function aoMudarDados() {
    renderizarPaginaAtual();
    atualizarModaisAbertos();
    atualizarContadoresNav();
}

function atualizarContadoresNav() {
    const alertas = dados.locacoes.filter(l => l.ativo && diasParaVencer(l) <= DIAS_AVISO).length;
    const el = document.getElementById('navContadorAlertas');
    if (el) {
        el.textContent = alertas;
        el.hidden = alertas === 0;
    }
    const proximas = dados.reservas.filter(r => r.status === 'ativa' && diasEntre(hojeISO(), r.inicio) <= DIAS_AVISO).length;
    const elR = document.getElementById('navContadorReservas');
    if (elR) {
        elR.textContent = proximas;
        elR.hidden = proximas === 0;
    }
}

window.addEventListener('hashchange', renderizarRota);

document.addEventListener('DOMContentLoaded', () => {
    aplicarEstadoLogin();

    const formLogin = document.getElementById('formLogin');
    if (formLogin) formLogin.addEventListener('submit', entrarSistema);

    if (iniciarFirebase()) {
        let indexado = false;
        escutarDados(() => {
            aoMudarDados();
            if (!indexado && dadosProntos()) {
                indexado = true;
                indexarContratosUmaVez();
                migrarEventosUmaVez();
            }
        });
    } else {
        toast('Configure o Firebase para carregar os dados.', 'erro');
    }

    renderizarRota();

    /* Quando a data vira (sistema aberto de um dia para o outro), atualiza os avisos */
    let diaAtual = hojeISO();
    setInterval(() => {
        if (hojeISO() !== diaAtual) {
            diaAtual = hojeISO();
            aoMudarDados();
        }
    }, 60000);
});
