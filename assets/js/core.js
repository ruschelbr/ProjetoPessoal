'use strict';

/* =========================================================
   Configuracao geral
   ========================================================= */

const DIAS_AVISO = 3; // avisar no painel quando faltar ate X dias para vencer

const FORMAS_PAGAMENTO = ['Pix', 'Dinheiro', 'Cartão de crédito', 'Cartão de débito', 'Transferência', 'Boleto', 'Outro'];
const CONDICOES = ['Perfeito', 'Pequenos danos', 'Danificado'];
const TAMANHO_MAX_CONTRATO = 5 * 1024 * 1024; // 5 MB

const CATEGORIAS = {
    'Notebooks': ['I3', 'I5', 'I7', 'Ryzen', 'MacBook'],
    'Tablets': ['Samsung Tab A', 'Samsung S6', 'Samsung S10'],
    'Impressoras': ['Multifuncional Color Cânon 3110', 'Multifuncional Laser'],
    'Monitores': ['19"', '20"', '21"'],
    'TVs': ['43 polegadas', '55 polegadas'],
    'Celulares': ['iPhone 15 Pro Max', 'iPhone 15 Pro'],
    'Projetores': ['Epson'],
    'Telas de Projeção': []
};

/* =========================================================
   Utilitarios
   ========================================================= */

function esc(valor) {
    return String(valor === undefined || valor === null ? '' : valor).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

function arred(valor) {
    return Math.round((Number(valor) || 0) * 100) / 100;
}

const formatoMoeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
function dinheiro(valor) {
    return formatoMoeda.format(arred(valor));
}

function normalizar(texto) {
    return String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function toArray(valor) {
    if (!valor) return [];
    const lista = Array.isArray(valor) ? valor : Object.values(valor);
    return lista.filter(Boolean);
}

/* Datas sempre no formato 'AAAA-MM-DD' e tratadas no fuso local.
   (new Date('2026-01-10') interpreta como UTC e no Brasil mostra o dia anterior.) */

function isoDe(data) {
    const y = data.getFullYear();
    const m = String(data.getMonth() + 1).padStart(2, '0');
    const d = String(data.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function hojeISO() {
    return isoDe(new Date());
}

function dataDe(iso) {
    if (!iso) return null;
    const partes = String(iso).slice(0, 10).split('-').map(Number);
    if (partes.length !== 3 || partes.some(isNaN)) return null;
    return new Date(partes[0], partes[1] - 1, partes[2]);
}

function fmtData(iso) {
    const d = dataDe(iso);
    return d ? d.toLocaleDateString('pt-BR') : '—';
}

function fmtDataCurta(iso) {
    const d = dataDe(iso);
    return d ? d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '—';
}

function somarDias(iso, dias) {
    const d = dataDe(iso) || new Date();
    d.setDate(d.getDate() + dias);
    return isoDe(d);
}

function somarMeses(iso, meses) {
    const d = dataDe(iso) || new Date();
    const dia = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + meses);
    const ultimoDia = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(dia, ultimoDia));
    return isoDe(d);
}

function diasEntre(isoA, isoB) {
    const a = dataDe(isoA);
    const b = dataDe(isoB);
    if (!a || !b) return 0;
    const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
    const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((utcB - utcA) / 86400000);
}

function plural(n, singular, pluralTxt) {
    return n === 1 ? singular : (pluralTxt || singular + 's');
}

/* =========================================================
   Dados em memoria
   ========================================================= */

const dados = {
    produtos: [],
    clientes: [],
    locacoes: [],
    eventos: [],
    reservas: [],
    carregado: { produtos: false, clientes: false, locacoes: false, eventos: false, reservas: false }
};

function dadosProntos() {
    return Object.keys(dados.carregado).every(k => dados.carregado[k]);
}

function produtoPorId(id) { return dados.produtos.find(p => p.id === id) || null; }
function clientePorId(id) { return dados.clientes.find(c => c.id === id) || null; }
function locacaoPorId(id) { return dados.locacoes.find(l => l.id === id) || null; }
function reservaPorId(id) { return dados.reservas.find(r => r.id === id) || null; }

/* =========================================================
   Regras da locacao (periodos, valores, pagamentos)
   ========================================================= */

/* Cada locacao tem uma lista de periodos: { inicio, fim, valor, valorDiario }.
   Locacoes antigas (antes dos periodos) viram um unico periodo automaticamente. */
function periodosDe(loc) {
    const lista = toArray(loc.periodos).map(p => ({ ...p, valor: arred(p.valor) }));
    if (lista.length) {
        return lista.sort((a, b) => String(a.inicio || '').localeCompare(String(b.inicio || '')));
    }
    return [{
        inicio: loc.dataLocacao,
        fim: loc.dataDevolucao,
        valor: arred(loc.valorTotal),
        valorDiario: loc.valorDiario || null,
        legado: true
    }];
}

/* Periodos prontos para salvar (sem marcacoes internas e sem campos vazios). */
function periodosParaGravar(loc) {
    return periodosDe(loc).map(p => {
        const limpo = {};
        Object.keys(p).forEach(k => {
            if (k !== 'legado' && p[k] !== undefined) limpo[k] = p[k];
        });
        return limpo;
    });
}

function inicioDe(loc) {
    return periodosDe(loc)[0].inicio || loc.dataLocacao;
}

function fimAtual(loc) {
    const p = periodosDe(loc);
    return p[p.length - 1].fim || loc.dataDevolucao;
}

/* Fim para mostrar na tela: previsto (ativa ou cancelada) ou real (devolvida). */
function fimExibido(loc) {
    return loc.ativo || loc.cancelada ? fimAtual(loc) : loc.dataDevolucaoReal;
}

function totalContratado(loc) {
    return arred(periodosDe(loc).reduce((s, p) => s + (Number(p.valor) || 0), 0));
}

/* =========================================================
   Itens da locacao (varios equipamentos)
   Formato novo: loc.itens = { chave: { produtoId, nome, serie, devolucaoId } }
   Formato antigo: um unico equipamento em loc.produtoId (chave 'principal').
   ========================================================= */

const CHAVE_ITEM_UNICO = 'principal';

function itensDe(loc) {
    if (loc.itens) {
        return Object.keys(loc.itens).map(chave => ({ ...loc.itens[chave], chave }))
            .sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
    }
    const p = produtoPorId(loc.produtoId);
    return [{
        chave: CHAVE_ITEM_UNICO,
        produtoId: loc.produtoId,
        nome: p ? p.nome : (loc.produtoNome || 'Equipamento removido'),
        serie: p ? p.serie : (loc.produtoSerie || ''),
        devolucaoId: loc.ativo ? null : 'legado',
        ordem: 0
    }];
}

function itensAtivosDe(loc) {
    return itensDe(loc).filter(i => !i.devolucaoId);
}

/* Nome para mostrar: "50× Cadeira" nos itens por quantidade. */
function nomeItem(item) {
    return (item.qtd ? item.qtd + '× ' : '') + nomeBase(item);
}

function nomeBase(item) {
    const p = produtoPorId(item.produtoId);
    return p ? p.nome : (item.nome || 'Equipamento removido');
}

/* Itens prontos para gravar (sem a chave repetida dentro). */
function itensParaGravar(loc) {
    const saida = {};
    itensDe(loc).forEach((i, ordem) => {
        saida[i.chave] = {
            produtoId: i.produtoId || '',
            nome: nomeBase(i),
            serie: i.serie || '',
            qtd: i.qtd || null,
            devolucaoId: i.devolucaoId && i.devolucaoId !== 'legado' ? i.devolucaoId : null,
            ordem
        };
    });
    return saida;
}

/* Valor de um item dentro de um periodo. */
function valorItemNoPeriodo(periodo, chave, loc) {
    if (periodo.itens) return arred(periodo.itens[chave] || 0);
    /* Periodo antigo sem divisao: o valor e do item unico */
    return itensDe(loc).length === 1 ? arred(periodo.valor) : 0;
}

/* Locacao ativa que esta com o equipamento agora (ou null). */
function locacaoAtivaDoProduto(produtoId) {
    return dados.locacoes.find(l => l.ativo && itensAtivosDe(l).some(i => i.produtoId === produtoId)) || null;
}

function locacaoTemProduto(loc, produtoId) {
    return itensDe(loc).some(i => i.produtoId === produtoId);
}

/* =========================================================
   Devolucoes (pode haver varias: devolucao parcial)
   loc.devolucoes = { id: { data, itens: [chaves], condicoes, recebidoPor,
                            observacao, ajuste, ajusteMotivo, taxaRetirada } }
   ========================================================= */

function devolucoesDe(loc) {
    if (loc.devolucoes) {
        return toArray(loc.devolucoes).map(d => ({ ...d, itens: toArray(d.itens) }))
            .sort((a, b) => String(a.data).localeCompare(String(b.data)) || (a.registradoEm || 0) - (b.registradoEm || 0));
    }
    if (loc.ativo || !loc.dataDevolucaoReal) return [];
    /* Devolucao no formato antigo (gravada direto na locacao) */
    let ajuste = 0;
    if (loc.ajuste !== undefined && loc.ajuste !== null) ajuste = arred(loc.ajuste);
    else if (!loc.periodos && loc.valorFinal !== undefined && loc.valorFinal !== null) {
        ajuste = arred(Number(loc.valorFinal) - Number(loc.valorTotal || 0));
    }
    return [{
        id: 'legado',
        legado: true,
        data: loc.dataDevolucaoReal,
        itens: [CHAVE_ITEM_UNICO],
        condicoes: { [CHAVE_ITEM_UNICO]: loc.condicao || '' },
        recebidoPor: loc.devolucaoRecebidaPor || '',
        observacao: loc.observacaoDevolucao || '',
        ajuste,
        ajusteMotivo: loc.ajusteMotivo || (loc.periodos ? '' : (ajuste ? 'Multa por atraso' : '')),
        taxaRetirada: loc.taxaRetirada || null,
        registradoEm: loc.devolvidoEm || 0
    }];
}

/* Soma dos ajustes de todas as devolucoes (desconto negativo, acrescimo positivo). */
function ajusteDe(loc) {
    return arred(devolucoesDe(loc).reduce((s, d) => s + (Number(d.ajuste) || 0), 0));
}

/* Taxa de entrega cobrada a parte dos periodos. */
function taxaEntregaDe(loc) {
    return loc.taxaEntrega ? arred(loc.taxaEntrega.valor) : 0;
}

/* Taxa de retirada (buscar o equipamento na devolucao). */
function taxaRetiradaDe(loc) {
    return arred(devolucoesDe(loc).reduce((s, d) => s + (d.taxaRetirada ? Number(d.taxaRetirada.valor) || 0 : 0), 0));
}

/* Periodos + taxas (antes de desconto/acrescimo da devolucao). */
function totalSemAjuste(loc) {
    return arred(totalContratado(loc) + taxaEntregaDe(loc) + taxaRetiradaDe(loc) + cobrancaPerdasDe(loc));
}

function totalDevido(loc) {
    /* Cancelada: nada e cobrado, a nao ser o que a empresa decidiu reter */
    if (loc.cancelada) return loc.cancelada.retido ? totalPago(loc) : 0;
    return arred(totalSemAjuste(loc) + ajusteDe(loc));
}

function pagamentosDe(loc) {
    return toArray(loc.pagamentos).sort((a, b) =>
        String(a.data || '').localeCompare(String(b.data || '')) || (a.criadoEm || 0) - (b.criadoEm || 0));
}

/* Dinheiro devolvido ao cliente fica nos pagamentos com valor negativo. */
function ehEstorno(pag) {
    return Number(pag.valor) < 0;
}

function totalPago(loc) {
    return arred(pagamentosDe(loc).reduce((s, p) => s + (Number(p.valor) || 0), 0));
}

function saldoDe(loc) {
    return arred(totalDevido(loc) - totalPago(loc));
}

/* Todos os valores recebidos: pagamentos das locacoes e sinais de reservas
   (o sinal de uma reserva retirada ja foi copiado para a locacao). */
function todosRecebimentos() {
    const lista = [];
    dados.locacoes.forEach(loc => pagamentosDe(loc).forEach(pag => lista.push({ loc, pag: { ...pag, valor: arred(pag.valor) } })));
    dados.reservas.filter(r => r.status !== 'convertida').forEach(r =>
        pagamentosDe(r).forEach(pag => lista.push({ loc: r, reserva: true, pag: { ...pag, valor: arred(pag.valor) } })));
    return lista;
}

function diasParaVencer(loc) {
    return diasEntre(hojeISO(), fimAtual(loc));
}

function situacaoDe(loc) {
    if (loc.cancelada) return { chave: 'cancelada', texto: 'Cancelada', classe: 'neutro' };
    if (!loc.ativo) return { chave: 'devolvida', texto: 'Devolvida', classe: 'neutro' };
    const d = diasParaVencer(loc);
    if (d < 0) return { chave: 'vencida', texto: `Vencida há ${-d} ${plural(-d, 'dia')}`, classe: 'perigo' };
    if (d === 0) return { chave: 'vencendo', texto: 'Vence hoje', classe: 'alerta' };
    if (d <= DIAS_AVISO) return { chave: 'vencendo', texto: `Vence em ${d} ${plural(d, 'dia')}`, classe: 'alerta' };
    return { chave: 'emdia', texto: `Faltam ${d} dias`, classe: 'ok' };
}

function statusPagamento(loc) {
    const saldo = saldoDe(loc);
    if (saldo < 0) return { chave: 'quitado', texto: 'Crédito ' + dinheiro(-saldo), classe: 'info' };
    if (saldo === 0) return { chave: 'quitado', texto: 'Quitado', classe: 'ok' };
    if (totalPago(loc) > 0) return { chave: 'parcial', texto: 'Parcial', classe: 'alerta' };
    return { chave: 'pendente', texto: 'Pendente', classe: 'perigo' };
}

/* Nome resumido: "Notebook X" ou "Notebook X + 4 itens". */
function nomeProdutoDe(loc) {
    const itens = itensDe(loc);
    const primeiro = nomeItem(itens[0]);
    return itens.length > 1 ? `${primeiro} + ${itens.length - 1} ${plural(itens.length - 1, 'item', 'itens')}` : primeiro;
}

/* Todos os nomes e series, para busca. */
function textoItensDe(loc) {
    return itensDe(loc).map(i => nomeItem(i) + ' ' + (i.serie || '')).join(' ');
}

function nomeClienteDe(loc) {
    const c = clientePorId(loc.clienteId);
    return c ? c.nome : (loc.clienteNome || 'Cliente removido');
}

function labelCategoria(p) {
    if (!p) return '';
    let label = p.categoria || '';
    if (p.subcategoria && p.subcategoria !== p.categoria) label += ' · ' + p.subcategoria;
    return label;
}

/* =========================================================
   Especificacoes dos equipamentos (produto.specs)
   tipo: texto | numero | lista | sim
   ========================================================= */

const ESTADOS_CONSERVACAO = ['Novo', 'Ótimo', 'Bom', 'Com marcas de uso'];
const RESOLUCOES = ['HD', 'Full HD', '2K', '4K'];

const SPECS_COMUNS = [
    { chave: 'marca', rotulo: 'Marca', tipo: 'texto', exemplo: 'Ex: Lenovo, Samsung, Apple' },
    { chave: 'estado', rotulo: 'Estado de conservação', tipo: 'lista', opcoes: ESTADOS_CONSERVACAO },
    { chave: 'acessorios', rotulo: 'Acessórios que acompanham', tipo: 'texto', exemplo: 'Ex: carregador, mouse, mochila', largo: true }
];

const SPECS_CATEGORIA = {
    'Notebooks': [
        { chave: 'processador', rotulo: 'Processador', tipo: 'texto', exemplo: 'Ex: i5-1135G7, Ryzen 5 5500U' },
        { chave: 'velocidade', rotulo: 'Velocidade (GHz)', tipo: 'numero', passo: '0.1', exemplo: 'Ex: 2.4', sufixo: ' GHz' },
        { chave: 'armazenamentoTipo', rotulo: 'Armazenamento', tipo: 'lista', opcoes: ['SSD', 'HD', 'SSD + HD', 'eMMC'] },
        { chave: 'armazenamentoGB', rotulo: 'Capacidade (GB)', tipo: 'numero', exemplo: 'Ex: 256', sufixo: ' GB' },
        { chave: 'tela', rotulo: 'Tela (polegadas)', tipo: 'numero', passo: '0.1', exemplo: 'Ex: 15.6', sufixo: '"' },
        { chave: 'videoModelo', rotulo: 'Modelo da placa de vídeo', tipo: 'texto', exemplo: 'Ex: RTX 3050, Iris Xe', soComGpu: false },
        { chave: 'videoMemoria', rotulo: 'Memória de vídeo (GB)', tipo: 'numero', exemplo: 'Ex: 4', sufixo: ' GB', soComGpu: true },
        { chave: 'sistema', rotulo: 'Sistema operacional', tipo: 'texto', exemplo: 'Ex: Windows 11' }
    ],
    'Tablets': [
        { chave: 'armazenamentoGB', rotulo: 'Armazenamento (GB)', tipo: 'numero', exemplo: 'Ex: 64', sufixo: ' GB' },
        { chave: 'ramGB', rotulo: 'RAM (GB)', tipo: 'numero', exemplo: 'Ex: 4', sufixo: ' GB' },
        { chave: 'tela', rotulo: 'Tela (polegadas)', tipo: 'numero', passo: '0.1', exemplo: 'Ex: 10.4', sufixo: '"' },
        { chave: 'sistema', rotulo: 'Sistema', tipo: 'texto', exemplo: 'Ex: Android 13' },
        { chave: 'chip', rotulo: 'Chip de celular (4G/5G)', tipo: 'sim' }
    ],
    'Celulares': [
        { chave: 'armazenamentoGB', rotulo: 'Armazenamento (GB)', tipo: 'numero', exemplo: 'Ex: 128', sufixo: ' GB' },
        { chave: 'cor', rotulo: 'Cor', tipo: 'texto' },
        { chave: 'bateria', rotulo: 'Saúde da bateria (%)', tipo: 'numero', exemplo: 'Ex: 92', sufixo: '%' },
        { chave: 'sistema', rotulo: 'Sistema', tipo: 'texto', exemplo: 'Ex: iOS 18' }
    ],
    'Monitores': [
        { chave: 'tela', rotulo: 'Tela (polegadas)', tipo: 'numero', passo: '0.1', sufixo: '"' },
        { chave: 'resolucao', rotulo: 'Resolução', tipo: 'lista', opcoes: RESOLUCOES },
        { chave: 'entradas', rotulo: 'Entradas', tipo: 'texto', exemplo: 'Ex: HDMI, VGA, DisplayPort' }
    ],
    'TVs': [
        { chave: 'tela', rotulo: 'Tela (polegadas)', tipo: 'numero', sufixo: '"' },
        { chave: 'resolucao', rotulo: 'Resolução', tipo: 'lista', opcoes: RESOLUCOES },
        { chave: 'smart', rotulo: 'Smart TV', tipo: 'sim' },
        { chave: 'suporte', rotulo: 'Acompanha pedestal/suporte', tipo: 'sim' }
    ],
    'Impressoras': [
        { chave: 'tipoImpressao', rotulo: 'Tipo', tipo: 'lista', opcoes: ['Jato de tinta', 'Tanque de tinta', 'Laser'] },
        { chave: 'colorida', rotulo: 'Imprime colorido', tipo: 'sim' },
        { chave: 'conexao', rotulo: 'Conexão', tipo: 'texto', exemplo: 'Ex: USB, Wi-Fi' }
    ],
    'Projetores': [
        { chave: 'lumens', rotulo: 'Brilho (lumens)', tipo: 'numero', exemplo: 'Ex: 3300', sufixo: ' lm' },
        { chave: 'resolucao', rotulo: 'Resolução', tipo: 'lista', opcoes: RESOLUCOES },
        { chave: 'entradas', rotulo: 'Entradas', tipo: 'texto', exemplo: 'Ex: HDMI, VGA' }
    ],
    'Telas de Projeção': [
        { chave: 'tamanho', rotulo: 'Tamanho', tipo: 'texto', exemplo: 'Ex: 100 polegadas, 2x1,5 m' },
        { chave: 'tipoTela', rotulo: 'Tipo', tipo: 'lista', opcoes: ['Tripé', 'Retrátil', 'Fixa'] }
    ]
};

function camposSpecDe(categoria) {
    return [...(SPECS_CATEGORIA[categoria] || []), ...SPECS_COMUNS];
}

function valorSpecTexto(campo, v) {
    if (v === undefined || v === null || v === '') return '';
    if (campo.tipo === 'sim') return v ? 'Sim' : 'Não';
    if (campo.tipo === 'numero') return String(v).replace('.', ',') + (campo.sufixo || '');
    return String(v);
}

/* Lista { rotulo, valor } das especificacoes preenchidas. */
function specsDe(p) {
    const specs = (p && p.specs) || {};
    const lista = [];
    if (p && p.categoria === 'Notebooks') {
        if (p.ram) lista.push({ rotulo: 'RAM', valor: p.ram + ' GB' });
        lista.push({ rotulo: 'Placa de vídeo', valor: p.temPlacaVideo ? 'Dedicada' : 'Integrada' });
    }
    camposSpecDe(p && p.categoria).forEach(c => {
        const t = valorSpecTexto(c, specs[c.chave]);
        if (t) lista.push({ rotulo: c.rotulo.replace(/ \(.*\)$/, ''), valor: t });
    });
    return lista;
}

/* Resumo curto para cartoes e listas. Ex: "i5-1135G7 2,4GHz · 8 GB · SSD 256GB · RTX 3050 4GB · 15,6"" */
function resumoSpecs(p) {
    const s = (p && p.specs) || {};
    const partes = [];
    const n = (v, suf) => (v || v === 0) && v !== '' ? String(v).replace('.', ',') + suf : '';
    switch (p && p.categoria) {
        case 'Notebooks':
            partes.push([s.processador, n(s.velocidade, 'GHz')].filter(Boolean).join(' '));
            if (p.ram) partes.push(p.ram + 'GB RAM');
            if (s.armazenamentoGB || s.armazenamentoTipo) partes.push([s.armazenamentoTipo, n(s.armazenamentoGB, 'GB')].filter(Boolean).join(' '));
            if (p.temPlacaVideo) partes.push([s.videoModelo || 'GPU dedicada', n(s.videoMemoria, 'GB')].filter(Boolean).join(' '));
            partes.push(n(s.tela, '"'));
            break;
        case 'Tablets':
        case 'Celulares':
            partes.push(n(s.armazenamentoGB, 'GB'), n(s.ramGB, 'GB RAM'), n(s.tela, '"'), s.chip ? '4G/5G' : '', s.cor || '');
            break;
        case 'Monitores':
        case 'TVs':
            partes.push(n(s.tela, '"'), s.resolucao || '', s.smart ? 'Smart' : '');
            break;
        case 'Impressoras':
            partes.push(s.tipoImpressao || '', s.colorida === true ? 'Colorida' : s.colorida === false ? 'Preto e branco' : '');
            break;
        case 'Projetores':
            partes.push(n(s.lumens, ' lm'), s.resolucao || '');
            break;
        case 'Telas de Projeção':
            partes.push(s.tamanho || '', s.tipoTela || '');
            break;
    }
    return partes.filter(Boolean).join(' · ');
}

/* Texto com todas as especificacoes, para a busca. */
function textoSpecs(p) {
    return specsDe(p).map(x => x.valor).join(' ') + ' ' + resumoSpecs(p);
}

/* Campos normalizados gravados junto com os periodos, para manter compatibilidade. */
function camposResumo(periodos) {
    const ordenados = [...periodos].sort((a, b) => String(a.inicio).localeCompare(String(b.inicio)));
    const total = arred(ordenados.reduce((s, p) => s + (Number(p.valor) || 0), 0));
    const dias = diasEntre(ordenados[0].inicio, ordenados[ordenados.length - 1].fim);
    return {
        periodos: ordenados,
        dataLocacao: ordenados[0].inicio,
        dataDevolucao: ordenados[ordenados.length - 1].fim,
        valorTotal: total,
        valorDiario: dias > 0 ? arred(total / dias) : total
    };
}

/* =========================================================
   Firebase
   ========================================================= */

let db = null;
let conectado = true;

/* App Check (Fraud Defense / reCAPTCHA Enterprise): garante ao Firebase que os pedidos vem do site verdadeiro.
   Precisa ser ligado em cada conexao (inclusive a usada para criar funcionarios). */
function ativarAppCheck(app) {
    const chave = window.APP_CHECK_SITE_KEY;
    if (!chave || typeof firebase.appCheck !== 'function') return;
    try {
        const provedor = new firebase.appCheck.ReCaptchaEnterpriseProvider(chave);
        (app ? firebase.appCheck(app) : firebase.appCheck()).activate(provedor, true);
    } catch (err) {
        console.warn('App Check nao ativado:', err.message);
    }
}

function iniciarFirebase() {
    if (!window.FIREBASE_CONFIG || typeof firebase === 'undefined') {
        console.warn('Configuracao do Firebase nao encontrada.');
        return false;
    }
    if (!firebase.apps.length) firebase.initializeApp(window.FIREBASE_CONFIG);
    ativarAppCheck();
    db = firebase.database();
    return true;
}

function novoId() {
    return db.ref().push().key;
}

/* Escuta produtos, clientes e locacoes em tempo real. O SDK baixa uma vez
   e depois recebe apenas as alteracoes. Contratos (arquivos) nunca sao baixados aqui. */
/* Fica true quando as regras do Firebase nao liberam a area 'eventos'.
   Nesse caso o sistema continua funcionando normalmente, so sem gravar o log. */
let logBloqueado = false;
/* Fica true quando as regras do Firebase ainda nao liberam a area 'reservas'. */
let reservasBloqueadas = false;

function erroDePermissao(err) {
    return /permission/i.test(String((err && (err.code || err.message)) || ''));
}

function escutarDados(aoMudar) {
    ['produtos', 'clientes', 'locacoes', 'eventos', 'reservas'].forEach(chave => {
        db.ref(chave).on('value', snap => {
            const valor = snap.val() || {};
            dados[chave] = Object.keys(valor).map(id => ({ ...valor[id], id: valor[id].id || id }));
            dados.carregado[chave] = true;
            aoMudar(chave);
        }, err => {
            console.error('Erro ao ler ' + chave + ':', err);
            if (chave === 'eventos') {
                logBloqueado = true;
                dados.eventos = [];
                dados.carregado.eventos = true;
                aoMudar(chave);
                return;
            }
            if (chave === 'reservas') {
                reservasBloqueadas = true;
                dados.reservas = [];
                dados.carregado.reservas = true;
                aoMudar(chave);
                return;
            }
            toast('Sem permissão para ler os dados (' + chave + ').', 'erro');
        });
    });

    db.ref('.info/connected').on('value', snap => {
        conectado = snap.val() === true;
        atualizarIndicadorConexao();
    });
}

/* Grava varios caminhos de uma vez (tudo ou nada).
   Se estiver offline, o Firebase guarda localmente e sincroniza depois. */
function gravar(atualizacoes) {
    if (logBloqueado) atualizacoes = semLog(atualizacoes);
    return gravarDireto(atualizacoes).catch(err => {
        /* Se a falha foi so por causa do log, salva o resto sem ele */
        const semEventos = semLog(atualizacoes);
        if (erroDePermissao(err) && Object.keys(semEventos).length < Object.keys(atualizacoes).length) {
            /* So desliga o historico se era ele mesmo o problema */
            return gravarDireto(semEventos).then(r => {
                logBloqueado = true;
                return r;
            });
        }
        throw err;
    });
}

function semLog(atualizacoes) {
    const saida = {};
    Object.keys(atualizacoes).forEach(k => {
        if (!k.startsWith('eventos/') && !k.startsWith('meta/')) saida[k] = atualizacoes[k];
    });
    return saida;
}

function gravarDireto(atualizacoes) {
    return new Promise((resolve, reject) => {
        let finalizado = false;
        const timer = setTimeout(() => {
            if (finalizado) return;
            finalizado = true;
            resolve({ pendente: true });
        }, 8000);

        db.ref().update(atualizacoes).then(() => {
            if (finalizado) return;
            finalizado = true;
            clearTimeout(timer);
            resolve({ pendente: false });
        }).catch(err => {
            clearTimeout(timer);
            if (finalizado) {
                toast('Uma alteração não foi salva: ' + err.message, 'erro');
                return;
            }
            finalizado = true;
            reject(err);
        });
    });
}

/* =========================================================
   Log de eventos (historico permanente)
   Cada acao grava um evento junto com a alteracao, na mesma gravacao.
   Eventos nunca sao alterados nem apagados.
   ========================================================= */

const TIPOS_EVENTO = {
    locacao: { texto: 'Locação', classe: 'info' },
    locacao_corrigida: { texto: 'Locação corrigida', classe: 'neutro' },
    locacao_cancelada: { texto: 'Locação cancelada', classe: 'perigo' },
    renovacao: { texto: 'Renovação', classe: 'info' },
    renovacao_removida: { texto: 'Renovação removida', classe: 'neutro' },
    pagamento: { texto: 'Pagamento', classe: 'ok' },
    estorno: { texto: 'Dinheiro devolvido', classe: 'alerta' },
    pagamento_excluido: { texto: 'Pagamento excluído', classe: 'perigo' },
    devolucao: { texto: 'Devolução', classe: 'alerta' },
    devolucao_desfeita: { texto: 'Devolução desfeita', classe: 'neutro' },
    taxa_entrega: { texto: 'Taxa de entrega', classe: 'info' },
    reserva: { texto: 'Reserva', classe: 'info' },
    reserva_alterada: { texto: 'Reserva alterada', classe: 'neutro' },
    reserva_cancelada: { texto: 'Reserva cancelada', classe: 'neutro' },
    agenda: { texto: 'Agenda', classe: 'info' },
    contato: { texto: 'Contato', classe: 'neutro' },
    local: { texto: 'Mudança de endereço', classe: 'neutro' },
    estoque: { texto: 'Estoque alterado', classe: 'neutro' },
    manutencao: { texto: 'Manutenção', classe: 'alerta' },
    manutencao_fim: { texto: 'Manutenção finalizada', classe: 'ok' }
};

function operadorAtual() {
    if (typeof usuarioAtual !== 'undefined' && usuarioAtual) return usuarioAtual.nome;
    return localStorage.getItem('operadorNome') || '';
}

/* Adiciona um evento ao objeto de gravacao (multi-caminho). */
function adicionarEvento(atualizacoes, tipo, loc, extras) {
    if (logBloqueado) return null;
    const id = novoId();
    const evento = {
        id,
        tipo,
        data: hojeISO(),
        registradoEm: Date.now(),
        responsavel: operadorAtual(),
        locacaoId: loc.id,
        clienteId: loc.clienteId || '',
        clienteNome: nomeClienteDe(loc),
        produtoId: loc.produtoId || '',
        produtoNome: nomeProdutoDe(loc)
    };
    Object.keys(extras || {}).forEach(k => {
        if (extras[k] !== undefined && extras[k] !== null && extras[k] !== '') evento[k] = extras[k];
    });
    atualizacoes['eventos/' + id] = evento;
    return evento;
}

/* Cria uma unica vez os eventos das locacoes que ja existiam antes do log.
   IDs fixos evitam duplicar se dois computadores rodarem ao mesmo tempo. */
function migrarEventosUmaVez() {
    if (logBloqueado) return;
    db.ref('meta/eventosMigrados').once('value').then(snap => {
        if (snap.val() === true) return;
        const jaRegistrado = new Set(dados.eventos.map(e => e.tipo + ':' + (e.pagamentoId || e.locacaoId)));
        const atualizacoes = { 'meta/eventosMigrados': true };
        const base = loc => ({
            locacaoId: loc.id,
            clienteId: loc.clienteId || '',
            clienteNome: nomeClienteDe(loc),
            produtoId: loc.produtoId || '',
            produtoNome: nomeProdutoDe(loc),
            responsavel: '',
            importado: true
        });
        dados.locacoes.forEach(loc => {
            const periodos = periodosDe(loc);
            if (!jaRegistrado.has('locacao:' + loc.id)) {
                atualizacoes['eventos/mig_' + loc.id + '_loc'] = {
                    ...base(loc), id: 'mig_' + loc.id + '_loc', tipo: 'locacao',
                    data: periodos[0].inicio || '', registradoEm: loc.criadoEm || 0,
                    valor: arred(periodos[0].valor),
                    detalhe: `Preço 1: ${fmtData(periodos[0].inicio)} → ${fmtData(periodos[0].fim)}`
                };
            }
            periodos.slice(1).forEach((p, i) => {
                const id = 'mig_' + loc.id + '_ren' + (i + 2);
                atualizacoes['eventos/' + id] = {
                    ...base(loc), id, tipo: 'renovacao',
                    data: p.criadoEm ? isoDe(new Date(p.criadoEm)) : (p.inicio || ''), registradoEm: p.criadoEm || 0,
                    valor: arred(p.valor),
                    detalhe: `Preço ${i + 2}: ${fmtData(p.inicio)} → ${fmtData(p.fim)}`
                };
            });
            pagamentosDe(loc).forEach(pag => {
                if (jaRegistrado.has('pagamento:' + pag.id)) return;
                const id = 'mig_' + loc.id + '_pag_' + pag.id;
                atualizacoes['eventos/' + id] = {
                    ...base(loc), id, tipo: 'pagamento', pagamentoId: pag.id,
                    data: pag.data || '', registradoEm: pag.criadoEm || 0,
                    valor: arred(pag.valor), forma: pag.forma || '',
                    detalhe: pag.observacao || ''
                };
            });
            if (!loc.ativo && loc.dataDevolucaoReal && !jaRegistrado.has('devolucao:' + loc.id)) {
                const id = 'mig_' + loc.id + '_dev';
                atualizacoes['eventos/' + id] = {
                    ...base(loc), id, tipo: 'devolucao',
                    data: loc.dataDevolucaoReal, registradoEm: loc.devolvidoEm || 0,
                    valor: totalDevido(loc),
                    detalhe: 'Condição: ' + (loc.condicao || '—')
                };
            }
        });
        return db.ref().update(atualizacoes);
    }).catch(err => console.warn('Migracao do historico nao realizada:', err.message));
}

/* Indexa uma unica vez quais locacoes possuem contrato,
   para nao precisar baixar todos os arquivos em cada acesso. */
function indexarContratosUmaVez() {
    db.ref('meta/contratosIndexados').once('value').then(snap => {
        if (snap.val() === true) return;
        return db.ref('contratos').once('value').then(contratosSnap => {
            const existentes = contratosSnap.val() || {};
            const atualizacoes = { 'meta/contratosIndexados': true };
            dados.locacoes.forEach(loc => {
                const tem = !!existentes[loc.id];
                if (!!loc.temContrato !== tem) atualizacoes['locacoes/' + loc.id + '/temContrato'] = tem;
            });
            return db.ref().update(atualizacoes);
        });
    }).catch(err => console.warn('Indexacao de contratos nao realizada:', err.message));
}
