'use strict';

/* =========================================================
   Backup (somente administrador)
   Baixa um arquivo .json com todos os dados e contratos, no mesmo
   formato do banco: pode ser importado direto no console do Firebase
   (Realtime Database > menu ⋮ > Importar JSON) para restaurar.
   ========================================================= */

const AREAS_BACKUP = ['produtos', 'clientes', 'locacoes', 'reservas', 'eventos', 'usuarios', 'contratos', 'config', 'meta'];
const DIAS_LEMBRETE_BACKUP = 7;

let ultimoBackup = null; /* { em, por } */

function carregarInfoBackup() {
    if (!ehAdmin()) return;
    db.ref('meta/ultimoBackup').on('value', snap => {
        ultimoBackup = snap.val();
        renderInfoBackup();
        if (rotaAtual === 'dashboard') renderizarPaginaAtual();
    }, () => {});
}

function diasDesdeBackup() {
    if (!ultimoBackup || !ultimoBackup.em) return null;
    return Math.floor((Date.now() - ultimoBackup.em) / 86400000);
}

/* Aviso no painel quando o ultimo backup tem mais de 7 dias. */
function htmlLembreteBackup() {
    if (!ehAdmin()) return '';
    const dias = diasDesdeBackup();
    if (dias !== null && dias < DIAS_LEMBRETE_BACKUP) return '';
    return `
        <div class="alertas">
            <div class="alerta-item">
                <div class="alerta-texto">
                    <strong>${dias === null ? 'Nenhum backup feito ainda' : `Último backup há ${dias} dias`}</strong>
                    <span>Baixe uma cópia de segurança dos dados e contratos e guarde em local seguro.</span>
                </div>
                <div class="alerta-acoes">
                    <button class="btn btn-sm btn-primary" onclick="baixarBackup(this)">Baixar backup</button>
                </div>
            </div>
        </div>`;
}

function renderInfoBackup() {
    const el = document.getElementById('infoBackup');
    if (!el) return;
    const dias = diasDesdeBackup();
    el.innerHTML = ultimoBackup && ultimoBackup.em
        ? `Último backup: <strong>${new Date(ultimoBackup.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</strong>${ultimoBackup.por ? ' por ' + esc(ultimoBackup.por) : ''}${dias >= DIAS_LEMBRETE_BACKUP ? ' <span class="texto-alerta">· faça um novo</span>' : ''}`
        : '<span class="texto-alerta">Nenhum backup feito ainda.</span>';
}

function nomeArquivoBackup() {
    const d = new Date();
    const dois = n => String(n).padStart(2, '0');
    return `backup-locacao-${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}_${dois(d.getHours())}h${dois(d.getMinutes())}.json`;
}

async function baixarBackup(botao) {
    if (!exigirAdmin('baixar o backup')) return;
    if (!conectado) return toast('Sem conexão. Conecte-se à internet para baixar o backup completo.', 'erro');
    const texto = botao ? botao.innerHTML : '';
    if (botao) { botao.disabled = true; botao.innerHTML = '<span class="spinner"></span> Gerando...'; }
    try {
        const copia = {};
        const falhas = [];
        for (const area of AREAS_BACKUP) {
            try {
                const snap = await db.ref(area).once('value');
                if (snap.val() !== null) copia[area] = snap.val();
            } catch (err) {
                falhas.push(area);
            }
        }
        if (!copia.locacoes && !copia.produtos) throw new Error('Não foi possível ler os dados.');

        const conteudo = JSON.stringify(copia, null, 1);
        const blob = new Blob([conteudo], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = nomeArquivoBackup();
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);

        await gravar({ 'meta/ultimoBackup': { em: Date.now(), por: operadorAtual(), tamanho: conteudo.length } });
        const mb = (conteudo.length / 1048576).toFixed(1).replace('.', ',');
        toast(`Backup baixado (${mb} MB).` + (falhas.length ? ' Não incluído: ' + falhas.join(', ') + '.' : ''), falhas.length ? 'alerta' : 'ok');
    } catch (err) {
        toast('Erro ao gerar backup: ' + err.message, 'erro');
    } finally {
        if (botao) { botao.disabled = false; botao.innerHTML = texto; }
    }
}
