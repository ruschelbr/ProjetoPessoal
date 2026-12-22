'use strict';

/* =========================================================
   Acesso: cada funcionario entra com o proprio e-mail e senha
   (Firebase Authentication). Perfis em usuarios/{uid}:
   { nome, email, papel: 'admin' | 'funcionario', ativo, criadoEm }
   ========================================================= */

let auth = null;
let usuarioAtual = null;       /* { uid, nome, email, papel, ativo } */
let criandoConta = false;      /* evita sair enquanto o perfil do 1o admin e gravado */
let appIniciado = false;
let pararPerfil = null;

const PAPEIS = { admin: 'Administrador', funcionario: 'Funcionário' };

function ehAdmin() {
    return !!(usuarioAtual && usuarioAtual.papel === 'admin');
}

/* Bloqueia acoes restritas ao administrador. */
function exigirAdmin(acao) {
    if (ehAdmin()) return true;
    toast('Somente o administrador pode ' + acao + '.', 'erro');
    return false;
}

function mensagemErroAuth(err) {
    const codigo = (err && err.code) || '';
    const mapa = {
        'auth/invalid-email': 'E-mail inválido.',
        'auth/user-disabled': 'Este usuário foi desativado.',
        'auth/user-not-found': 'E-mail ou senha incorretos.',
        'auth/wrong-password': 'E-mail ou senha incorretos.',
        'auth/invalid-credential': 'E-mail ou senha incorretos.',
        'auth/invalid-login-credentials': 'E-mail ou senha incorretos.',
        'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos e tente de novo.',
        'auth/email-already-in-use': 'Já existe uma conta com este e-mail.',
        'auth/weak-password': 'A senha precisa ter pelo menos 6 caracteres.',
        'auth/network-request-failed': 'Sem conexão com a internet.',
        'auth/requires-recent-login': 'Por segurança, saia e entre de novo antes de trocar a senha.',
        'auth/operation-not-allowed': 'O login por e-mail e senha ainda não foi ativado no Firebase (Authentication › Sign-in method › E-mail/senha).',
        'auth/configuration-not-found': 'O Authentication ainda não foi ativado no Firebase (Authentication › Começar › E-mail/senha).'
    };
    return mapa[codigo] || ('Erro: ' + ((err && err.message) || codigo || 'desconhecido'));
}

/* =========================================================
   Telas de login
   ========================================================= */

function mostrarTela(tela) {
    /* tela: 'carregando' | 'login' | 'primeiro' | 'app' */
    const logado = tela === 'app';
    document.documentElement.classList.toggle('autenticado', logado);
    const login = document.getElementById('loginScreen');
    const app = document.getElementById('app');
    if (login) login.hidden = logado;
    if (app) app.hidden = !logado;
    document.querySelectorAll('[data-tela-login]').forEach(el => { el.hidden = el.dataset.telaLogin !== tela; });
    if (tela === 'login') setTimeout(() => {
        const email = document.getElementById('emailLogin');
        const senha = document.getElementById('senhaLogin');
        (email && !email.value ? email : senha).focus();
    }, 50);
    if (tela === 'primeiro') setTimeout(() => document.getElementById('nomeAdmin').focus(), 50);
}

/* Sem administrador cadastrado ainda: mostra o cadastro do primeiro. */
function verificarPrimeiroAcesso() {
    db.ref('meta/adminCriado').once('value')
        .then(snap => mostrarTela(snap.val() === true ? 'login' : 'primeiro'))
        .catch(() => mostrarTela('login'));
}

async function entrarSistema(e) {
    if (e) e.preventDefault();
    const email = document.getElementById('emailLogin').value.trim();
    const senha = document.getElementById('senhaLogin').value;
    if (!email || !senha) return toast('Informe e-mail e senha.', 'erro');
    const botao = e && e.submitter ? e.submitter : document.querySelector('#formLogin [type=submit]');
    botao.disabled = true;
    try {
        await auth.signInWithEmailAndPassword(email, senha);
        document.getElementById('senhaLogin').value = '';
    } catch (err) {
        toast(mensagemErroAuth(err), 'erro');
        document.getElementById('senhaLogin').select();
    } finally {
        botao.disabled = false;
    }
}

async function criarPrimeiroAdmin(e) {
    e.preventDefault();
    const nome = document.getElementById('nomeAdmin').value.trim();
    const email = document.getElementById('emailAdmin').value.trim();
    const senha = document.getElementById('senhaAdmin').value;
    const confirma = document.getElementById('senhaAdmin2').value;
    if (!nome || !email) return toast('Informe nome e e-mail.', 'erro');
    if (senha.length < 6) return toast('A senha precisa ter pelo menos 6 caracteres.', 'erro');
    if (senha !== confirma) return toast('As senhas não conferem.', 'erro');

    const botao = document.querySelector('#formPrimeiro [type=submit]');
    botao.disabled = true;
    criandoConta = true;
    try {
        const jaExiste = await db.ref('meta/adminCriado').once('value');
        if (jaExiste.val() === true) {
            toast('O administrador já foi criado. Entre com seu e-mail e senha.', 'alerta');
            mostrarTela('login');
            return;
        }
        const cred = await auth.createUserWithEmailAndPassword(email, senha);
        await db.ref().update({
            ['usuarios/' + cred.user.uid]: { nome, email, papel: 'admin', ativo: true, criadoEm: Date.now() },
            'meta/adminCriado': true
        });
        toast('Administrador criado. Bem-vindo, ' + nome + '!', 'ok');
    } catch (err) {
        toast(mensagemErroAuth(err), 'erro');
        /* Conta criada mas perfil nao gravado (ex: regras do banco): desfaz o login */
        if (auth.currentUser) auth.signOut();
    } finally {
        criandoConta = false;
        botao.disabled = false;
    }
}

async function esqueciSenha() {
    const email = document.getElementById('emailLogin').value.trim() || prompt('Seu e-mail:');
    if (!email) return;
    try {
        await auth.sendPasswordResetEmail(email.trim());
        toast('Se o e-mail estiver cadastrado, você vai receber um link para criar nova senha.', 'ok');
    } catch (err) {
        toast(mensagemErroAuth(err), 'erro');
    }
}

function sairSistema() {
    if (!confirm('Deseja sair do sistema?')) return;
    fecharTodosModais();
    sessionStorage.removeItem('sessaoAtiva');
    auth.signOut().then(() => location.reload());
}

/* =========================================================
   Sessao: perfil do usuario logado
   ========================================================= */

function aoMudarUsuario(user) {
    if (pararPerfil) { pararPerfil(); pararPerfil = null; }
    if (!user) {
        usuarioAtual = null;
        sessionStorage.removeItem('sessaoAtiva');
        if (appIniciado) { location.reload(); return; }
        verificarPrimeiroAcesso();
        return;
    }
    const ref = db.ref('usuarios/' + user.uid);
    const aoPerfil = snap => {
        const perfil = snap.val();
        if (!perfil) {
            if (criandoConta) return; /* perfil ainda sendo gravado */
            toast('Seu usuário não está cadastrado no sistema. Peça acesso ao administrador.', 'erro');
            auth.signOut();
            return;
        }
        if (perfil.ativo === false) {
            toast('Seu acesso foi desativado. Fale com o administrador.', 'erro');
            auth.signOut();
            return;
        }
        usuarioAtual = { ...perfil, uid: user.uid, email: perfil.email || user.email };
        localStorage.setItem('operadorNome', usuarioAtual.nome);
        sessionStorage.setItem('sessaoAtiva', '1');
        atualizarNomeOperador();
        document.documentElement.classList.toggle('admin', ehAdmin());
        mostrarTela('app');
        iniciarApp();
        aoMudarDados();
    };
    const aoErro = err => {
        console.error('Erro ao ler perfil:', err);
        toast('Não foi possível carregar seu perfil (' + (err.code || err.message) + '). Confira as regras do Firebase.', 'erro');
        auth.signOut();
    };
    ref.on('value', aoPerfil, aoErro);
    pararPerfil = () => ref.off('value', aoPerfil);
}

/* Liga os dados uma unica vez, depois do login. */
function iniciarApp() {
    if (appIniciado) return;
    appIniciado = true;
    let indexado = false;
    escutarDados(() => {
        aoMudarDados();
        if (!indexado && dadosProntos()) {
            indexado = true;
            indexarContratosUmaVez();
            migrarEventosUmaVez();
        }
    });
    if (ehAdmin()) {
        escutarUsuarios();
        carregarInfoBackup();
    }
    renderizarRota();
}

function atualizarNomeOperador() {
    const el = document.getElementById('nomeOperadorTopo');
    if (el) el.textContent = usuarioAtual ? usuarioAtual.nome : '';
}

function iniciarAcesso() {
    auth = firebase.auth();
    /* Com sessao aberta, mantem o sistema na tela enquanto o login e confirmado */
    if (!sessionStorage.getItem('sessaoAtiva')) mostrarTela('carregando');
    /* Sessao vale ate fechar o navegador, como antes */
    const pers = firebase.auth.Auth && firebase.auth.Auth.Persistence ? firebase.auth.Auth.Persistence.SESSION : null;
    (pers ? auth.setPersistence(pers) : Promise.resolve())
        .catch(() => {})
        .then(() => auth.onAuthStateChanged(aoMudarUsuario));

    document.getElementById('formLogin').addEventListener('submit', entrarSistema);
    document.getElementById('formPrimeiro').addEventListener('submit', criarPrimeiroAdmin);
}

/* =========================================================
   Minha conta (trocar senha)
   ========================================================= */

function abrirMinhaConta() {
    if (!usuarioAtual) return;
    const modal = abrirModal({
        titulo: 'Minha conta',
        tamanho: 'sm',
        corpo: `
            <div class="info-grid">
                ${linhaInfo('Nome', esc(usuarioAtual.nome))}
                ${linhaInfo('E-mail', esc(usuarioAtual.email || ''))}
                ${linhaInfo('Acesso', esc(PAPEIS[usuarioAtual.papel] || usuarioAtual.papel))}
            </div>
            <form class="form" novalidate>
                <h3 class="secao-titulo">Trocar senha</h3>
                <div class="field">
                    <label>Senha atual</label>
                    <input type="password" name="atual" autocomplete="current-password">
                </div>
                <div class="form-grid">
                    <div class="field">
                        <label>Nova senha</label>
                        <input type="password" name="nova" autocomplete="new-password" placeholder="Mínimo 6 caracteres">
                    </div>
                    <div class="field">
                        <label>Repita a nova senha</label>
                        <input type="password" name="nova2" autocomplete="new-password">
                    </div>
                </div>
                <div class="form-actions">
                    <button type="button" class="btn btn-ghost" onclick="sairSistema()">Sair do sistema</button>
                    <button type="submit" class="btn btn-primary">Trocar senha</button>
                </div>
            </form>`
    });
    const form = modal.corpo.querySelector('form');
    form.addEventListener('submit', async e => {
        e.preventDefault();
        if (!form.atual.value) return toast('Informe a senha atual.', 'erro');
        if (form.nova.value.length < 6) return toast('A nova senha precisa ter pelo menos 6 caracteres.', 'erro');
        if (form.nova.value !== form.nova2.value) return toast('As senhas não conferem.', 'erro');
        const user = auth.currentUser;
        const ok = await salvarComBotao(form.querySelector('[type=submit]'), async () => {
            const cred = firebase.auth.EmailAuthProvider.credential(user.email, form.atual.value);
            try {
                await user.reauthenticateWithCredential(cred);
                await user.updatePassword(form.nova.value);
            } catch (err) {
                throw new Error(mensagemErroAuth(err));
            }
        }, 'Senha alterada!');
        if (ok) modal.fechar();
    });
}

/* =========================================================
   Equipe (somente administrador)
   ========================================================= */

let usuarios = [];

function escutarUsuarios() {
    db.ref('usuarios').on('value', snap => {
        const v = snap.val() || {};
        usuarios = Object.keys(v).map(uid => ({ ...v[uid], uid }));
        if (rotaAtual === 'equipe') renderEquipe();
        atualizarModaisAbertos();
    }, err => console.warn('Lista de usuários indisponível:', err.message));
}

function renderEquipe() {
    const el = document.getElementById('listaEquipe');
    if (!el) return;
    if (typeof renderInfoBackup === 'function') renderInfoBackup();
    if (!ehAdmin()) {
        el.innerHTML = vazio('Somente o administrador pode ver a equipe.');
        return;
    }
    const lista = [...usuarios].sort((a, b) => (b.ativo !== false) - (a.ativo !== false) || normalizar(a.nome).localeCompare(normalizar(b.nome)));
    if (!lista.length) {
        el.innerHTML = vazio('Nenhum usuário.');
        return;
    }
    el.innerHTML = `
        <div class="tabela-wrap"><table class="tabela">
            <thead><tr><th>Nome</th><th>E-mail</th><th>Telefone</th><th>Acesso</th><th>Situação</th><th></th></tr></thead>
            <tbody>
                ${lista.map(u => `
                    <tr class="clicavel" onclick="abrirFormUsuario('${esc(u.uid)}')">
                        <td data-label="Nome"><strong>${esc(u.nome)}</strong>${u.uid === usuarioAtual.uid ? ' <small class="muted">(você)</small>' : ''}</td>
                        <td data-label="E-mail">${esc(u.email || '')}</td>
                        <td data-label="Telefone">${esc(u.telefone || '—')}</td>
                        <td data-label="Acesso">${badge(PAPEIS[u.papel] || u.papel, u.papel === 'admin' ? 'info' : 'neutro')}</td>
                        <td data-label="Situação">${u.ativo === false ? badge('Desativado', 'perigo') : badge('Ativo', 'ok')}</td>
                        <td class="acoes-celula" onclick="event.stopPropagation()">
                            <button class="btn btn-sm btn-ghost" onclick="enviarRedefinicaoSenha('${esc(u.uid)}')">Redefinir senha</button>
                        </td>
                    </tr>`).join('')}
            </tbody>
        </table></div>`;
}

/* Cria a conta sem deslogar o administrador (usa uma segunda conexao). */
async function criarContaFuncionario(email, senha) {
    const nomeApp = 'cadastro-' + Date.now();
    const segundo = firebase.initializeApp(window.FIREBASE_CONFIG, nomeApp);
    ativarAppCheck(segundo);
    try {
        const cred = await segundo.auth().createUserWithEmailAndPassword(email, senha);
        const uid = cred.user.uid;
        await segundo.auth().signOut();
        return uid;
    } finally {
        segundo.delete().catch(() => {});
    }
}

function abrirFormUsuario(uid) {
    if (!exigirAdmin('gerenciar a equipe')) return;
    const u = uid ? usuarios.find(x => x.uid === uid) : null;
    const proprio = u && u.uid === usuarioAtual.uid;

    const modal = abrirModal({
        titulo: u ? 'Editar usuário' : 'Novo funcionário',
        tamanho: 'sm',
        corpo: `
            <form class="form" novalidate>
                <div class="field">
                    <label>Nome *</label>
                    <input type="text" name="nome" value="${esc(u ? u.nome : '')}" required>
                </div>
                <div class="field">
                    <label>E-mail *</label>
                    <input type="email" name="email" value="${esc(u ? u.email || '' : '')}"${u ? ' readonly' : ''} required>
                </div>
                <div class="field">
                    <label>Telefone</label>
                    <input type="tel" name="telefone" value="${esc(u ? u.telefone || '' : '')}" placeholder="(00) 00000-0000">
                </div>
                ${u ? '' : `
                <div class="field">
                    <label>Senha inicial *</label>
                    <input type="text" name="senha" placeholder="Mínimo 6 caracteres" autocomplete="off">
                    <small class="muted">Passe para o funcionário; ele pode trocar em "Minha conta".</small>
                </div>`}
                <div class="field">
                    <label>Acesso</label>
                    <select name="papel"${proprio ? ' disabled' : ''}>
                        <option value="funcionario"${!u || u.papel !== 'admin' ? ' selected' : ''}>Funcionário</option>
                        <option value="admin"${u && u.papel === 'admin' ? ' selected' : ''}>Administrador</option>
                    </select>
                    <small class="muted">Administrador pode excluir pagamentos, desfazer devoluções, excluir clientes e equipamentos e gerenciar a equipe.</small>
                </div>
                <div class="form-actions">
                    ${u && !proprio ? `<button type="button" class="btn ${u.ativo === false ? '' : 'btn-danger-ghost'}" data-ativo>${u.ativo === false ? 'Reativar acesso' : 'Desativar acesso'}</button>` : ''}
                    <button type="button" class="btn btn-ghost" data-fechar>Cancelar</button>
                    <button type="submit" class="btn btn-primary">${u ? 'Salvar' : 'Criar acesso'}</button>
                </div>
            </form>`
    });
    const form = modal.corpo.querySelector('form');

    const botaoAtivo = form.querySelector('[data-ativo]');
    if (botaoAtivo) botaoAtivo.addEventListener('click', async () => {
        const ativar = u.ativo === false;
        if (!ativar && !confirm(`Desativar o acesso de ${u.nome}? Ele não vai conseguir mais entrar no sistema.`)) return;
        try {
            await gravar({ ['usuarios/' + u.uid + '/ativo']: ativar });
            toast(ativar ? 'Acesso reativado.' : 'Acesso desativado.', 'ok');
            modal.fechar();
        } catch (err) {
            toast('Erro: ' + err.message, 'erro');
        }
    });

    form.addEventListener('submit', async e => {
        e.preventDefault();
        const nome = form.nome.value.trim();
        const email = form.email.value.trim();
        const papel = proprio ? u.papel : form.papel.value;
        if (!nome) return toast('Informe o nome.', 'erro');
        if (u) {
            const ok = await salvarComBotao(form.querySelector('[type=submit]'), () => gravar({
                ['usuarios/' + u.uid + '/nome']: nome,
                ['usuarios/' + u.uid + '/papel']: papel,
                ['usuarios/' + u.uid + '/telefone']: form.telefone.value.trim()
            }), 'Usuário atualizado!');
            if (ok) modal.fechar();
            return;
        }
        if (!email || !/^\S+@\S+\.\S+$/.test(email)) return toast('Informe um e-mail válido.', 'erro');
        if (usuarios.some(x => normalizar(x.email) === normalizar(email))) return toast('Já existe um usuário com este e-mail.', 'erro');
        const senha = form.senha.value;
        if (senha.length < 6) return toast('A senha precisa ter pelo menos 6 caracteres.', 'erro');

        const ok = await salvarComBotao(form.querySelector('[type=submit]'), async () => {
            let novoUid;
            try {
                novoUid = await criarContaFuncionario(email, senha);
            } catch (err) {
                throw new Error(mensagemErroAuth(err));
            }
            return gravar({
                ['usuarios/' + novoUid]: { nome, email, telefone: form.telefone.value.trim(), papel, ativo: true, criadoEm: Date.now(), criadoPor: usuarioAtual.nome }
            });
        }, 'Acesso criado para ' + nome + '!');
        if (ok) modal.fechar();
    });
}

async function enviarRedefinicaoSenha(uid) {
    const u = usuarios.find(x => x.uid === uid);
    if (!u || !u.email) return;
    if (!confirm(`Enviar para ${u.email} um link para criar nova senha?`)) return;
    try {
        await auth.sendPasswordResetEmail(u.email);
        toast('Link enviado para ' + u.email + '.', 'ok');
    } catch (err) {
        toast(mensagemErroAuth(err), 'erro');
    }
}

registrarPagina('equipe', {
    titulo: 'Equipe',
    render: renderEquipe
});
