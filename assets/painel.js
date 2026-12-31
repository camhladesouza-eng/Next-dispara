/* ============================================================
   Next Dispara — Painel (modo de teste / demonstrativo local)
   ------------------------------------------------------------
   IMPORTANTE (produção):
   - Os dados aqui ficam no navegador (localStorage) só para testar.
   - Na versão real, login e dados vêm do Supabase (ver supabase/schema.sql).
   - A área do ADMINISTRADOR é exclusiva da dona e NUNCA aparece para o
     cliente. Em produção isso é garantido no SERVIDOR (Supabase Auth +
     regra "dona" nas políticas RLS), não apenas escondendo o botão na tela.
   - Nenhuma mensagem real é enviada e nenhuma cobrança real é feita aqui.
   ============================================================ */

"use strict";

/* ---------- Planos oficiais da Next Dispara (tabela de 25/12/2026) ---------- */
/* Cliente escolhe OU plano mensal OU pacote diário — são separados, não somam.
   Mensais: a diferença é por RECURSOS. Limite diário dos mensais ainda NÃO foi
   definido pela Nex, por isso limiteDia = null (sem trava do plano; no envio
   real vale o limite liberado pela Meta). Pacotes diários: limiteDia = volume
   daquele dia. Campanhas ilimitadas em tudo; tarifa da Meta à parte. */
const PLANOS = [
  { id: "teste",        tipo: "teste",  nome: "Teste grátis", preco: 0,     periodo: "3 dias", limiteDia: 100,   rotuloPreco: "Grátis por 3 dias", recursos: [] },
  { id: "basico",       tipo: "mensal", nome: "Básico",       preco: 99,    periodo: "mês",    limiteDia: null,  rotuloPreco: "R$ 99/mês",
    recursos: ["Disparo de mensagens em massa", "Importação de contatos por planilha/CSV", "Personalização básica das mensagens", "Agendamento de campanhas", "Relatório de envios"] },
  { id: "profissional", tipo: "mensal", nome: "Profissional", preco: 139,   periodo: "mês",    limiteDia: null,  rotuloPreco: "R$ 139/mês",
    recursos: ["Todos os recursos do Básico", "Personalização com nome do contato", "Campanhas segmentadas", "Agendamento de múltiplas campanhas", "Relatórios de desempenho", "Gerenciamento de listas", "Suporte prioritário"] },
  { id: "pacote-1000",  tipo: "pacote", nome: "Pacote diário — até 1.000 números",  preco: 10.90, periodo: "dia", limiteDia: 1000,  rotuloPreco: "R$ 10,90/dia", recursos: [] },
  { id: "pacote-3000",  tipo: "pacote", nome: "Pacote diário — até 3.000 números",  preco: 30.90, periodo: "dia", limiteDia: 3000,  rotuloPreco: "R$ 30,90/dia", recursos: [] },
  { id: "pacote-5000",  tipo: "pacote", nome: "Pacote diário — até 5.000 números",  preco: 50.90, periodo: "dia", limiteDia: 5000,  rotuloPreco: "R$ 50,90/dia", recursos: [] },
  { id: "pacote-10000", tipo: "pacote", nome: "Pacote diário — até 10.000 números", preco: 90.90, periodo: "dia", limiteDia: 10000, rotuloPreco: "R$ 90,90/dia", recursos: [] },
];
const CAPACIDADE_NUMEROS = 50; // total de números remetentes conectados na plataforma

const planoPorId = (id) => PLANOS.find((p) => p.id === id) || PLANOS[0];
const hoje = () => new Date().toISOString().slice(0, 10);
const fmtBRL = (v) => v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ---------- Estado (localStorage, só demonstração) ---------- */
const CHAVE = "next-dispara-demo-v1";
function estadoInicial() {
  return {
    sessao: null, // { nome, tipo: "cliente" | "dona" }
    verComoCliente: false,
    // Área da empresa logada (demonstração)
    minhaArea: {
      empresa: "Minha empresa",
      planoId: "teste",
      status: "teste", // teste | ativa | pausada | bloqueada
      diaTeste: 1,
      vencimento: null,
      usoHoje: 0,
      dataUso: hoje(),
    },
    contatos: [],        // { nome, telefone, origem, bloqueado }
    mensagem: { texto: "", imagemNome: "", imagemDataUrl: "" },
    campanhas: [],       // { id, nome, data, enviados, fila, texto }
    respostas: [],       // { telefone, texto, data }
    cobrancas: [],       // { id, empresa, plano, valor, forma, status, data }
    // Visão da dona (demonstração) — nunca aparece para o cliente
    empresas: [
      { id: 1, nome: "Next Leads", planoId: "teste", status: "teste", diaTeste: 1, vencimento: null, usoHoje: 0, numeros: 1 },
      { id: 2, nome: "Empresa Exemplo A", planoId: "profissional", status: "ativa", diaTeste: null, vencimento: "2027-01-23", usoHoje: 340, numeros: 2 },
      { id: 3, nome: "Empresa Exemplo B", planoId: "pacote-1000", status: "pausada", diaTeste: null, vencimento: null, usoHoje: 0, numeros: 1 },
    ],
    numerosConectados: 4, // contador X/50 (só visão da dona)
  };
}
let S;
try { S = JSON.parse(localStorage.getItem(CHAVE)) || estadoInicial(); }
catch { S = estadoInicial(); }
// Migração: quem testou com a tabela antiga cai no plano novo equivalente.
const MAPA_PLANOS_ANTIGOS = { diario: "pacote-1000", mensal: "profissional", premium: "profissional", "premium-plus": "profissional", enterprise: "profissional" };
if (MAPA_PLANOS_ANTIGOS[S.minhaArea.planoId]) S.minhaArea.planoId = MAPA_PLANOS_ANTIGOS[S.minhaArea.planoId];
(S.empresas || []).forEach((e) => { if (MAPA_PLANOS_ANTIGOS[e.planoId]) e.planoId = MAPA_PLANOS_ANTIGOS[e.planoId]; });
if (S.minhaArea.dataUso !== hoje()) { S.minhaArea.usoHoje = 0; S.minhaArea.dataUso = hoje(); }
const salvar = () => localStorage.setItem(CHAVE, JSON.stringify(S));

/* ---------- Regras do plano ---------- */
function limiteDoDia() { return planoPorId(S.minhaArea.planoId).limiteDia; } // null = sem trava do plano (mensais; vale o limite da Meta)
function restantesHoje() {
  const lim = limiteDoDia();
  return lim == null ? Infinity : Math.max(0, lim - S.minhaArea.usoHoje);
}
function areaLiberada() { return S.minhaArea.status === "teste" || S.minhaArea.status === "ativa"; }

/* ---------- Navegação ---------- */
let abaAtual = "inicio";
const ABAS_CLIENTE = [
  ["inicio", "🏠 Início"], ["contatos", "👥 Contatos"], ["mensagem", "✉️ Mensagem"],
  ["disparar", "🚀 Disparar"], ["respostas", "💬 Respostas"], ["pagamento", "💳 Pagamento"],
  ["minha-area", "🏢 Minha área"],
];
function ehDona() { return S.sessao && S.sessao.tipo === "dona" && !S.verComoCliente; }

function montarMenu() {
  const nav = document.getElementById("menu-lateral");
  let abas = [...ABAS_CLIENTE];
  if (ehDona()) abas.push(["admin", "🛡️ Administrador"]); // só a dona vê
  nav.innerHTML = abas.map(([id, rotulo]) =>
    `<button class="nav-btn ${abaAtual === id ? "ativo" : ""}" data-aba="${id}">${rotulo}</button>`).join("")
    + (S.sessao?.tipo === "dona"
      ? `<button class="nav-btn" id="btn-ver-cliente">${S.verComoCliente ? "↩️ Voltar à visão da dona" : "👀 Ver como cliente"}</button>`
      : "");
  nav.querySelectorAll("[data-aba]").forEach((b) => b.onclick = () => { abaAtual = b.dataset.aba; render(); });
  const vc = document.getElementById("btn-ver-cliente");
  if (vc) vc.onclick = () => { S.verComoCliente = !S.verComoCliente; if (S.verComoCliente && abaAtual === "admin") abaAtual = "inicio"; salvar(); render(); };
  document.getElementById("quem-esta").textContent =
    `${S.sessao.nome} · ${S.sessao.tipo === "dona" ? (S.verComoCliente ? "vendo como cliente" : "dona da plataforma") : "cliente"}`;
}

function render() {
  montarMenu();
  const el = document.getElementById("conteudo-aba");
  const telas = { inicio: telaInicio, contatos: telaContatos, mensagem: telaMensagem, disparar: telaDisparar, respostas: telaRespostas, pagamento: telaPagamento, "minha-area": telaMinhaArea, admin: telaAdmin };
  el.innerHTML = (telas[abaAtual] || telaInicio)();
  const ligar = { contatos: ligarContatos, mensagem: ligarMensagem, disparar: ligarDisparar, respostas: ligarRespostas, pagamento: ligarPagamento, admin: ligarAdmin }[abaAtual];
  if (ligar) ligar();
  window.scrollTo({ top: 0 });
}

function cabecalho(titulo, sub) { return `<h1>${titulo}</h1><p class="subtitulo">${sub}</p>`; }
function tagStatus(st) {
  const mapa = { teste: ["Teste grátis", "amarela"], ativa: ["Ativa", ""], pausada: ["Pausada", "cinza"], bloqueada: ["Bloqueada", "vermelha"] };
  const [rotulo, classe] = mapa[st] || [st, "cinza"];
  return `<span class="tag ${classe}">${rotulo}</span>`;
}

/* ---------- Início ---------- */
function telaInicio() {
  const plano = planoPorId(S.minhaArea.planoId);
  const lim = limiteDoDia();
  const pct = lim ? Math.min(100, Math.round((S.minhaArea.usoHoje / lim) * 100)) : 0;
  const elegiveis = S.contatos.filter((c) => !c.bloqueado).length;
  return cabecalho(`Olá, ${esc(S.sessao.nome)} 👋`, "Campanhas ilimitadas — o limite é só de números de disparo por dia.")
    + `<div class="cartoes">
        <div class="numero"><div class="rotulo">Seu plano</div><div class="valor" style="font-size:1.3rem">${plano.nome}</div>
          <div>${S.minhaArea.status === "teste" ? `Teste grátis — dia ${S.minhaArea.diaTeste} de 3` : plano.rotuloPreco} ${tagStatus(S.minhaArea.status)}</div></div>
        <div class="numero"><div class="rotulo">Disparos de hoje</div><div class="valor">${S.minhaArea.usoHoje}${lim ? ` <span style="font-size:1rem;color:var(--cinza)">/ ${lim.toLocaleString("pt-BR")}</span>` : ""}</div>
          ${lim ? `<div class="barra"><i style="width:${pct}%"></i></div><div style="font-size:.88rem;color:var(--cinza);margin-top:6px">Restam ${restantesHoje().toLocaleString("pt-BR")} números hoje</div>` : `<div style="font-size:.88rem;color:var(--cinza)">Sem limite de números do plano por enquanto (no envio real vale o limite liberado pela Meta)</div>`}</div>
        <div class="numero"><div class="rotulo">Contatos prontos</div><div class="valor">${elegiveis}</div><div style="font-size:.88rem;color:var(--cinza)">${S.contatos.filter((c) => c.bloqueado).length} bloqueado(s) por SAIR</div></div>
        <div class="numero"><div class="rotulo">Campanhas criadas</div><div class="valor">${S.campanhas.length}</div><div style="font-size:.88rem;color:var(--cinza)">Sem limite de campanhas</div></div>
      </div>
      <div class="bloco"><h2>Próximos passos</h2>
        <p>1️⃣ Importe os contatos (CSV ou números colados) &nbsp;·&nbsp; 2️⃣ Monte a mensagem &nbsp;·&nbsp; 3️⃣ Dispare em modo de teste &nbsp;·&nbsp; 4️⃣ Veja respostas e relatório.</p>
        ${!areaLiberada() ? `<div class="alerta erro">Sua área está pausada. Escolha um plano na aba Pagamento para voltar a disparar.</div>` : ""}
      </div>`;
}

/* ---------- Contatos ---------- */
let revisao = null; // { validos:[], repetidos:n, invalidos:[] }
function normalizarTelefone(bruto) {
  let d = String(bruto).replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) d = "55" + d; // DDD + número -> adiciona Brasil
  return d;
}
function telefoneValido(d) { return /^55\d{10,11}$/.test(d); }

function telaContatos() {
  const linhas = S.contatos.map((c) => `<tr><td>${esc(c.nome || "—")}</td><td>${esc(c.telefone)}</td><td>${esc(c.origem || "—")}</td>
    <td>${c.bloqueado ? '<span class="tag vermelha">Bloqueado (SAIR)</span>' : '<span class="tag">Pronto</span>'}</td></tr>`).join("");
  return cabecalho("Contatos", "Importe só contatos que autorizaram receber suas mensagens. A plataforma revisa válidos, repetidos e inválidos.")
    + `<div class="bloco"><h2>Importar contatos</h2>
        <label>Arquivo CSV (colunas: nome,telefone,empresa,etiqueta,origem_autorizacao)</label>
        <input type="file" id="csv-arquivo" accept=".csv,text/csv">
        <label>Ou cole os números (um por linha, com DDD)</label>
        <textarea id="numeros-colados" placeholder="38 99999-0000&#10;38 98888-0000"></textarea>
        <label>Origem da autorização</label>
        <input id="origem" placeholder="Ex.: clientes que pediram orçamento e autorizaram">
        <div class="linha" style="margin-top:16px">
          <button class="btn btn-preto" id="btn-revisar">Revisar contatos</button>
          <a class="btn btn-claro" href="#" id="baixar-modelo">Baixar modelo CSV</a>
        </div>
        <div id="resultado-revisao"></div>
      </div>
      <div class="bloco"><h2>Contatos salvos (${S.contatos.length})</h2>
        ${S.contatos.length ? `<table><tr><th>Nome</th><th>Telefone</th><th>Origem da autorização</th><th>Status</th></tr>${linhas}</table>` : "<p>Nenhum contato ainda. Importe acima para começar.</p>"}
      </div>`;
}
function ligarContatos() {
  document.getElementById("baixar-modelo").onclick = (e) => {
    e.preventDefault();
    const csv = "nome,telefone,empresa,etiqueta,origem_autorizacao\nMaria Exemplo,5538999990000,Empresa Exemplo,cliente,autorizou no atendimento\n";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "modelo-importacao-contatos.csv"; a.click();
  };
  document.getElementById("btn-revisar").onclick = async () => {
    const origem = document.getElementById("origem").value.trim();
    let itens = [];
    const arquivo = document.getElementById("csv-arquivo").files[0];
    if (arquivo) {
      const texto = await arquivo.text();
      const linhasCsv = texto.split(/\r?\n/).filter((l) => l.trim());
      const cab = linhasCsv[0].toLowerCase();
      const inicio = cab.includes("telefone") ? 1 : 0;
      for (const linha of linhasCsv.slice(inicio)) {
        const cols = linha.split(/[;,]/).map((c) => c.trim());
        itens.push({ nome: cols[0] || "", telefone: cols[1] || cols[0], origem: cols[4] || origem });
      }
    }
    const colados = document.getElementById("numeros-colados").value.split(/\r?\n/).filter((l) => l.trim());
    for (const n of colados) itens.push({ nome: "", telefone: n, origem });

    const existentes = new Set(S.contatos.map((c) => c.telefone));
    const vistos = new Set(); const validos = []; const invalidos = []; let repetidos = 0;
    for (const item of itens) {
      const tel = normalizarTelefone(item.telefone);
      if (!telefoneValido(tel) || !item.origem) { invalidos.push(item.telefone); continue; }
      if (existentes.has(tel) || vistos.has(tel)) { repetidos++; continue; }
      vistos.add(tel);
      validos.push({ nome: item.nome, telefone: tel, origem: item.origem, bloqueado: false });
    }
    revisao = { validos, repetidos, invalidos };
    document.getElementById("resultado-revisao").innerHTML =
      `<div class="alerta info">✅ <strong>${validos.length}</strong> válido(s) · 🔁 <strong>${repetidos}</strong> repetido(s) barrado(s) · ⚠️ <strong>${invalidos.length}</strong> inválido(s) ou sem origem da autorização${invalidos.length ? `: ${esc(invalidos.join(", "))}` : ""}</div>`
      + (validos.length ? `<button class="btn btn-verde" id="btn-salvar-contatos">Salvar ${validos.length} contato(s)</button>` : "");
    const btn = document.getElementById("btn-salvar-contatos");
    if (btn) btn.onclick = async () => { btn.disabled = true; if (!(await gravarContatos(revisao.validos))) { btn.disabled = false; return; } S.contatos.push(...revisao.validos); salvar(); render(); };
  };
}

/* ---------- Mensagem ---------- */
function telaMensagem() {
  const m = S.mensagem;
  return cabecalho("Mensagem", "Monte o texto e, se quiser, uma imagem. No envio real, a mensagem vai como modelo aprovado pela Meta (imagem como cabeçalho de mídia).")
    + `<div class="bloco">
        <label>Texto da mensagem</label>
        <textarea id="msg-texto" placeholder="Olá! Temos uma novidade para você...">${esc(m.texto)}</textarea>
        <label>Imagem (JPG ou PNG, até 5 MB) — opcional</label>
        <input type="file" id="msg-imagem" accept="image/jpeg,image/png">
        <div id="msg-erro"></div>
        <div class="linha" style="margin-top:16px">
          <button class="btn btn-verde" id="btn-salvar-msg">Salvar mensagem</button>
          ${m.imagemDataUrl ? `<button class="btn btn-claro" id="btn-remover-img">Remover imagem</button>` : ""}
        </div>
      </div>
      <div class="bloco"><h2>Prévia estilo WhatsApp</h2>
        <div class="previa-wpp"><div class="balao">
          <div id="previa-img">${m.imagemDataUrl ? `<img src="${m.imagemDataUrl}" alt="Imagem da mensagem">` : ""}</div>
          <div class="texto" id="previa-texto">${esc(m.texto) || "Sua mensagem aparece aqui..."}</div>
        </div></div>
      </div>`;
}
function ligarMensagem() {
  const texto = document.getElementById("msg-texto");
  texto.oninput = () => document.getElementById("previa-texto").textContent = texto.value || "Sua mensagem aparece aqui...";
  document.getElementById("msg-imagem").onchange = (e) => {
    const arq = e.target.files[0]; const erro = document.getElementById("msg-erro");
    if (!arq) return;
    if (!["image/jpeg", "image/png"].includes(arq.type)) { erro.innerHTML = `<div class="alerta erro">Formato não aceito: envie JPG ou PNG.</div>`; return; }
    if (arq.size > 5 * 1024 * 1024) { erro.innerHTML = `<div class="alerta erro">Imagem maior que 5 MB. Escolha uma menor.</div>`; return; }
    erro.innerHTML = "";
    const leitor = new FileReader();
    leitor.onload = () => {
      S.mensagem.imagemDataUrl = leitor.result; S.mensagem.imagemNome = arq.name; salvar();
      document.getElementById("previa-img").innerHTML = `<img src="${leitor.result}" alt="Imagem da mensagem">`;
    };
    leitor.readAsDataURL(arq);
  };
  document.getElementById("btn-salvar-msg").onclick = async () => { S.mensagem.texto = texto.value.trim(); salvar(); await gravarMensagem(S.mensagem.texto); render(); };
  const remover = document.getElementById("btn-remover-img");
  if (remover) remover.onclick = () => { S.mensagem.imagemDataUrl = ""; S.mensagem.imagemNome = ""; salvar(); render(); };
}

/* ---------- Disparar ---------- */
function telaDisparar() {
  const elegiveis = S.contatos.filter((c) => !c.bloqueado);
  const lim = limiteDoDia();
  const relatorio = S.campanhas.slice().reverse().map((c) =>
    `<tr><td>${esc(c.nome)}</td><td>${esc(c.data)}</td><td>${c.enviados}</td><td>${c.fila}</td><td>${c.imagem ? "Com imagem" : "Só texto"}</td></tr>`).join("");
  return cabecalho("Disparar", "Campanhas ilimitadas — o limite é só de números por dia, somando todas as campanhas. O excedente fica na fila para o dia seguinte.")
    + `<div class="bloco">
        <p><strong>Público pronto:</strong> ${elegiveis.length} contato(s) · <strong>Uso de hoje:</strong> ${S.minhaArea.usoHoje}${lim ? ` de ${lim.toLocaleString("pt-BR")}` : " (sem limite do plano por enquanto)"} · <strong>Restam hoje:</strong> ${lim ? restantesHoje().toLocaleString("pt-BR") : "—"}</p>
        <p><strong>Mensagem:</strong> ${esc(S.mensagem.texto) || "<em>nenhuma mensagem salva ainda (aba Mensagem)</em>"}${S.mensagem.imagemDataUrl ? " · com imagem" : ""}</p>
        ${!areaLiberada() ? `<div class="alerta erro">Área pausada — fale com a Next Dispara ou escolha um plano na aba Pagamento.</div>` : ""}
        <label>Nome da campanha</label>
        <input id="campanha-nome" placeholder="Ex.: Promoção da semana">
        <div id="disparo-resultado"></div>
        <div class="linha" style="margin-top:16px">
          <button class="btn btn-verde" id="btn-disparar" ${!areaLiberada() ? "disabled style='opacity:.5'" : ""}>🚀 Disparar em modo de teste</button>
        </div>
        <p style="font-size:.88rem">No modo de teste nada sai no WhatsApp de verdade. No envio real, vale também o limite diário liberado pela Meta para a sua empresa, o menor dos dois.</p>
      </div>
      <div class="bloco"><h2>Relatório de campanhas</h2>
        ${S.campanhas.length ? `<table><tr><th>Campanha</th><th>Data</th><th>Enviados (teste)</th><th>Na fila</th><th>Mensagem</th></tr>${relatorio}</table>` : "<p>Nenhuma campanha ainda.</p>"}
      </div>`;
}
function ligarDisparar() {
  const btn = document.getElementById("btn-disparar");
  if (!btn) return;
  btn.onclick = () => {
    const resultado = document.getElementById("disparo-resultado");
    if (!areaLiberada()) { resultado.innerHTML = `<div class="alerta erro">Área pausada: disparo não realizado.</div>`; return; }
    if (!S.mensagem.texto) { resultado.innerHTML = `<div class="alerta erro">Salve uma mensagem na aba Mensagem antes de disparar.</div>`; return; }
    const elegiveis = S.contatos.filter((c) => !c.bloqueado);
    if (!elegiveis.length) { resultado.innerHTML = `<div class="alerta erro">Nenhum contato pronto. Importe contatos na aba Contatos.</div>`; return; }
    const cabem = Math.min(elegiveis.length, restantesHoje());
    const fila = elegiveis.length - cabem;
    S.minhaArea.usoHoje += cabem;
    S.campanhas.push({
      id: Date.now(), nome: document.getElementById("campanha-nome").value.trim() || `Campanha ${S.campanhas.length + 1}`,
      data: hoje(), enviados: cabem, fila, texto: S.mensagem.texto, imagem: !!S.mensagem.imagemDataUrl,
    });
    salvar(); render();
  };
}

/* ---------- Respostas ---------- */
function telaRespostas() {
  const linhas = S.respostas.slice().reverse().map((r) =>
    `<tr><td>${esc(r.telefone)}</td><td>${esc(r.texto)}</td><td>${esc(r.data)}</td>
     <td>${r.texto.trim().toUpperCase() === "SAIR" ? '<span class="tag vermelha">Bloqueado automaticamente</span>' : '<span class="tag">Recebida</span>'}</td></tr>`).join("");
  return cabecalho("Respostas", "Quem responder SAIR é bloqueado automaticamente das próximas campanhas.")
    + `<div class="bloco"><h2>Simular resposta (teste)</h2>
        <label>Telefone do contato</label>
        <input id="resp-telefone" placeholder="5538999990000">
        <label>Resposta recebida</label>
        <input id="resp-texto" placeholder="Ex.: Quero saber mais / SAIR">
        <div class="linha" style="margin-top:16px"><button class="btn btn-preto" id="btn-simular-resposta">Registrar resposta de teste</button></div>
      </div>
      <div class="bloco"><h2>Respostas recebidas</h2>
        ${S.respostas.length ? `<table><tr><th>Telefone</th><th>Resposta</th><th>Data</th><th>Status</th></tr>${linhas}</table>` : "<p>Nenhuma resposta ainda.</p>"}
      </div>`;
}
function ligarRespostas() {
  document.getElementById("btn-simular-resposta").onclick = () => {
    const tel = normalizarTelefone(document.getElementById("resp-telefone").value);
    const texto = document.getElementById("resp-texto").value.trim();
    if (!tel || !texto) return;
    S.respostas.push({ telefone: tel, texto, data: hoje() });
    if (texto.toUpperCase() === "SAIR") {
      const contato = S.contatos.find((c) => c.telefone === tel);
      if (contato) contato.bloqueado = true;
      if (sb && S.sessao.empresaId) sb.from("contatos").update({ bloqueado_sair: true }).eq("empresa_id", S.sessao.empresaId).eq("telefone", tel)
        .then(({ error }) => { if (error) alert("Não consegui salvar o bloqueio: " + error.message); });
    }
    salvar(); render();
  };
}

/* ---------- Pagamento (Mercado Pago, modo de teste) ---------- */
function telaPagamento() {
  const atual = planoPorId(S.minhaArea.planoId);
  const cartao = (plano) => `
    <div class="plano ${S.minhaArea.planoId === plano.id ? "destaque" : ""}">
      <h3>${plano.nome}</h3>
      <div class="preco" style="font-size:1.45rem">${fmtBRL(plano.preco)}</div>
      <div class="periodo">${plano.tipo === "pacote" ? "naquele dia (avulso)" : "por mês"}</div>
      <ul>
        ${plano.tipo === "pacote" ? `<li>Até ${plano.limiteDia.toLocaleString("pt-BR")} números naquele dia</li>` : ""}
        ${(plano.recursos || []).map((r) => `<li>${r}</li>`).join("")}
        <li>Campanhas ilimitadas</li>
        <li>Tarifa da Meta à parte</li>
      </ul>
      <button class="btn ${S.minhaArea.planoId === plano.id ? "btn-verde" : "btn-claro"}" data-assinar="${plano.id}">${S.minhaArea.planoId === plano.id ? "Plano atual" : (plano.tipo === "pacote" ? "Comprar pacote" : "Assinar agora")}</button>
    </div>`;
  const mensais = PLANOS.filter((pl) => pl.tipo === "mensal").map(cartao).join("");
  const pacotes = PLANOS.filter((pl) => pl.tipo === "pacote").map(cartao).join("");
  const historico = S.cobrancas.slice().reverse().map((c) =>
    `<tr><td>${esc(c.data)}</td><td>${esc(c.plano)}</td><td>${fmtBRL(c.valor)}</td><td>${esc(c.forma)}</td><td>${c.status === "aprovada" ? '<span class="tag">Aprovada (teste)</span>' : '<span class="tag amarela">Pendente (teste)</span>'}</td></tr>`).join("");
  return cabecalho("Pagamento", "Pagamento via Mercado Pago — Pix, cartão de crédito ou boleto. Você escolhe OU um plano mensal OU um pacote diário: são separados, não somam. O pagamento acontece na página segura do Mercado Pago: você escolhe Pix, cartão de crédito ou boleto lá. Nenhum dado de cartão fica guardado aqui.")
    + `<div class="bloco">
        <p><strong>Status:</strong> ${S.minhaArea.status === "teste" ? `Teste grátis — dia ${S.minhaArea.diaTeste} de 3 (100 números/dia, sem cartão)` : `${atual.nome} · ${tagStatus(S.minhaArea.status)}`}
        ${S.minhaArea.vencimento ? ` · <strong>Próximo vencimento:</strong> ${esc(S.minhaArea.vencimento)}` : ""}</p>
        ${ehDona() ? `<div class="linha">
          <button class="btn btn-claro btn-pequeno" id="sim-aprovar">Simular pagamento aprovado</button>
          <button class="btn btn-claro btn-pequeno" id="sim-vencer">Simular vencimento sem pagamento</button>
        </div>` : ""}
      </div>
      <h2 style="margin:4px 0 12px">Planos mensais</h2>
      <div class="planos" style="margin-bottom:18px">${mensais}</div>
      <h2 style="margin:4px 0 12px">Pacotes de disparos diários (avulsos)</h2>
      <div class="planos" style="margin-bottom:18px">${pacotes}</div>
      <div class="bloco"><h2>Histórico de cobranças (teste)</h2>
        ${S.cobrancas.length ? `<table><tr><th>Data</th><th>Plano</th><th>Valor</th><th>Forma</th><th>Status</th></tr>${historico}</table>` : "<p>Nenhuma cobrança ainda.</p>"}
        <p style="font-size:.88rem">O pagamento real acontece na página segura do Mercado Pago quando a conta for conectada. A tarifa das mensagens da Meta é cobrada à parte em todos os planos e pacotes.</p>
      </div>`;
}
function ligarPagamento() {
  document.querySelectorAll("[data-assinar]").forEach((b) => b.onclick = async () => {
    const plano = planoPorId(b.dataset.assinar);
    if (!S.sessao || !S.sessao.empresaId || !S.sessao.email) {
      alert("Entre com sua conta para pagar. O pagamento é feito na página segura do Mercado Pago (Pix, cartão ou boleto).");
      return;
    }
    b.disabled = true; b.textContent = "Abrindo pagamento seguro...";
    try {
      const r = await fetch("/api/mercadopago-checkout", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planoId: plano.id, emailCliente: S.sessao.email, empresaId: S.sessao.empresaId }),
      });
      const dados = await r.json();
      if (!r.ok || !dados.urlPagamento) throw new Error(dados.erro || "Pagamento indisponível no momento.");
      location.href = dados.urlPagamento; // página segura do Mercado Pago: Pix, cartão ou boleto
    } catch (e) {
      alert(e.message + " Nenhuma cobrança foi feita.");
      b.disabled = false; render();
    }
  });
  const _sa=document.getElementById("sim-aprovar"); if(_sa) _sa.onclick = () => {
    const pendente = [...S.cobrancas].reverse().find((c) => c.status === "pendente");
    if (pendente) pendente.status = "aprovada";
    if (S.minhaArea.planoId === "teste") S.minhaArea.planoId = "basico";
    S.minhaArea.status = "ativa";
    const venc = new Date(); venc.setDate(venc.getDate() + (planoPorId(S.minhaArea.planoId).tipo === "pacote" ? 1 : 30)); // pacote vale aquele dia; mensal, 30 dias
    S.minhaArea.vencimento = venc.toISOString().slice(0, 10);
    salvar(); render();
  };
  const _sv=document.getElementById("sim-vencer"); if(_sv) _sv.onclick = () => { S.minhaArea.status = "pausada"; salvar(); render(); };
}

/* ---------- Minha área ---------- */
function telaMinhaArea() {
  const plano = planoPorId(S.minhaArea.planoId);
  return cabecalho("Minha área", "Os dados da sua empresa na Next Dispara.")
    + `<div class="bloco">
        <p><strong>Empresa:</strong> ${esc(S.minhaArea.empresa)}</p>
        <p><strong>Plano:</strong> ${plano.nome} (${plano.rotuloPreco}) — ${plano.limiteDia ? `até ${plano.limiteDia.toLocaleString("pt-BR")} números/dia` : "sem limite de números do plano por enquanto"}</p>
        <p><strong>Status:</strong> ${S.minhaArea.status === "teste" ? `Teste grátis — dia ${S.minhaArea.diaTeste} de 3` : tagStatus(S.minhaArea.status)}</p>
        ${S.minhaArea.vencimento ? `<p><strong>Próximo vencimento:</strong> ${esc(S.minhaArea.vencimento)}</p>` : ""}
        <p style="font-size:.9rem;color:var(--cinza)">Campanhas ilimitadas em todos os planos. Tarifa da Meta à parte. Envie apenas para contatos que autorizaram.</p>
      </div>`;
}

/* ---------- Administrador (exclusivo da dona) ---------- */
let filtroAdmin = { busca: "", status: "todas" };
function telaAdmin() {
  if (!ehDona()) return cabecalho("Administrador", "Área exclusiva da dona da plataforma."); // cliente nunca chega aqui
  const empresas = S.empresas;
  const receita = S.cobrancas.filter((c) => c.status === "aprovada").reduce((s, c) => s + (c.valor || 0), 0);
  const disparosHoje = empresas.reduce((s, e) => s + e.usoHoje, 0) + S.minhaArea.usoHoje;
  const lista = empresas.filter((e) =>
    (filtroAdmin.status === "todas" || e.status === filtroAdmin.status) &&
    e.nome.toLowerCase().includes(filtroAdmin.busca.toLowerCase()));
  const linhas = lista.map((e) => {
    const p = planoPorId(e.planoId);
    return `<tr><td><strong>${esc(e.nome)}</strong></td><td>${p.nome}</td><td>${tagStatus(e.status)}${e.status === "teste" ? ` dia ${e.diaTeste}/3` : ""}</td>
      <td>${e.vencimento || "—"}</td><td>${e.usoHoje}${p.limiteDia ? ` / ${p.limiteDia.toLocaleString("pt-BR")}` : ""}</td><td>${e.numeros}</td>
      <td><div class="linha" style="gap:6px">
        <button class="btn btn-claro btn-pequeno" data-acao="liberar" data-id="${e.id}">Liberar</button>
        <button class="btn btn-claro btn-pequeno" data-acao="pausar" data-id="${e.id}">Pausar</button>
        <button class="btn btn-claro btn-pequeno" data-acao="bloquear" data-id="${e.id}">${e.status === "bloqueada" ? "Desbloquear" : "Bloquear"}</button>
        <button class="btn btn-claro btn-pequeno" data-acao="estender" data-id="${e.id}">Estender teste</button>
        <button class="btn btn-claro btn-pequeno" data-acao="pagamento-manual" data-id="${e.id}">Pagamento manual</button>
        <select data-trocar-plano="${e.id}" style="width:auto;padding:8px">${PLANOS.map((pp) => `<option value="${pp.id}" ${pp.id === e.planoId ? "selected" : ""}>${pp.nome}</option>`).join("")}</select>
      </div></td></tr>`;
  }).join("");
  const cobrancas = S.cobrancas.slice().reverse().map((c) =>
    `<tr><td>${esc(c.data)}</td><td>${esc(c.empresa)}</td><td>${esc(c.plano)}</td><td>${fmtBRL(c.valor)}</td><td>${esc(c.status)}</td></tr>`).join("");
  return cabecalho("Administrador", "Área exclusiva da dona — nunca aparece na plataforma do cliente. Use “Ver como cliente” no menu para conferir a visão dele.")
    + `<div class="cartoes">
        <div class="numero"><div class="rotulo">Empresas</div><div class="valor">${empresas.length}</div></div>
        <div class="numero"><div class="rotulo">Em teste grátis</div><div class="valor">${empresas.filter((e) => e.status === "teste").length}</div></div>
        <div class="numero"><div class="rotulo">Pagantes</div><div class="valor">${empresas.filter((e) => e.status === "ativa").length}</div></div>
        <div class="numero"><div class="rotulo">Pausadas/bloqueadas</div><div class="valor">${empresas.filter((e) => ["pausada", "bloqueada"].includes(e.status)).length}</div></div>
        <div class="numero"><div class="rotulo">Receita (teste)</div><div class="valor" style="font-size:1.3rem">${fmtBRL(receita)}</div></div>
        <div class="numero"><div class="rotulo">Números conectados</div><div class="valor">${S.numerosConectados}<span style="font-size:1rem;color:var(--cinza)"> / ${CAPACIDADE_NUMEROS}</span></div>
          <div class="barra"><i style="width:${Math.round((S.numerosConectados / CAPACIDADE_NUMEROS) * 100)}%"></i></div></div>
        <div class="numero"><div class="rotulo">Disparos de hoje (todas)</div><div class="valor">${disparosHoje}</div></div>
      </div>
      <div class="bloco"><h2>Empresas</h2>
        <div class="linha" style="margin-bottom:14px">
          <input id="admin-busca" placeholder="Buscar empresa..." value="${esc(filtroAdmin.busca)}" style="max-width:280px">
          <select id="admin-filtro" style="max-width:220px">
            ${["todas", "teste", "ativa", "pausada", "bloqueada"].map((st) => `<option value="${st}" ${filtroAdmin.status === st ? "selected" : ""}>${st === "todas" ? "Todos os status" : st}</option>`).join("")}
          </select>
        </div>
        <div style="overflow-x:auto"><table><tr><th>Empresa</th><th>Plano</th><th>Status</th><th>Vencimento</th><th>Uso hoje</th><th>Números</th><th>Ações da dona</th></tr>${linhas || '<tr><td colspan="7">Nenhuma empresa encontrada.</td></tr>'}</table></div>
        <p style="font-size:.88rem">Empresa bloqueada não dispara nem em teste até você desbloquear. Capacidade total da plataforma: ${CAPACIDADE_NUMEROS} números remetentes conectados.</p>
      </div>
      <div class="bloco"><h2>Cobranças de todas as empresas (Mercado Pago — teste)</h2>
        ${S.cobrancas.length ? `<table><tr><th>Data</th><th>Empresa</th><th>Plano</th><th>Valor</th><th>Status</th></tr>${cobrancas}</table>` : "<p>Nenhuma cobrança ainda.</p>"}
      </div>`;
}
function ligarAdmin() {
  const busca = document.getElementById("admin-busca");
  if (busca) busca.oninput = () => { filtroAdmin.busca = busca.value; render(); const b = document.getElementById("admin-busca"); b.focus(); b.setSelectionRange(b.value.length, b.value.length); };
  const filtro = document.getElementById("admin-filtro");
  if (filtro) filtro.onchange = () => { filtroAdmin.status = filtro.value; render(); };
  document.querySelectorAll("[data-acao]").forEach((b) => b.onclick = () => {
    const e = S.empresas.find((x) => x.id === Number(b.dataset.id));
    if (!e) return;
    if (b.dataset.acao === "liberar") e.status = e.planoId === "teste" ? "teste" : "ativa";
    if (b.dataset.acao === "pausar") e.status = "pausada";
    if (b.dataset.acao === "bloquear") e.status = e.status === "bloqueada" ? "pausada" : "bloqueada";
    if (b.dataset.acao === "estender") { e.status = "teste"; e.planoId = "teste"; e.diaTeste = 1; }
    if (b.dataset.acao === "pagamento-manual") {
      const p = planoPorId(e.planoId === "teste" ? "basico" : e.planoId);
      S.cobrancas.push({ id: Date.now(), empresa: e.nome, plano: p.nome, valor: p.preco, forma: "Manual (Pix)", status: "aprovada", data: hoje() });
      e.planoId = p.id; e.status = "ativa";
    }
    salvar(); render();
  });
  document.querySelectorAll("[data-trocar-plano]").forEach((sel) => sel.onchange = () => {
    const e = S.empresas.find((x) => x.id === Number(sel.dataset.trocarPlano));
    if (e) { e.planoId = sel.value; salvar(); render(); }
  });
}

/* ---------- Entrar / Cadastrar (Supabase Auth) ---------- */
// Cliente se cadastra com nome, empresa, e-mail, telefone/WhatsApp,
// senha e plano escolhido. Começa no teste grátis de 3 dias, sem cartão.
// Pagamento (Pix/cartão/boleto) acontece na página segura do Mercado
// Pago, na aba Pagamento — nunca guardamos dados de cartão.
// Nenhuma opção de administrador aparece nesta tela: a dona entra com
// o próprio e-mail e o sistema reconhece o papel dela no banco.
const CFG = window.NEXT_DISPARA_CONFIG || {};
const EH_RECUPERACAO = location.hash.includes("type=recovery");
const sb = (CFG.supabaseUrl && CFG.supabaseAnonKey && window.supabase)
  ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey)
  : null;

function avisoLogin(texto, tipo) {
  document.getElementById("login-aviso").innerHTML =
    texto ? `<div class="alerta ${tipo || "info"}" style="margin-top:14px">${esc(texto)}</div>` : "";
}
function mostrarForm(qual) {
  const entrar = qual === "entrar";
  document.getElementById("form-entrar").classList.toggle("oculto", !entrar);
  document.getElementById("form-cadastrar").classList.toggle("oculto", entrar);
  document.getElementById("aba-entrar").className = `btn btn-pequeno ${entrar ? "btn-verde" : "btn-claro"}`;
  document.getElementById("aba-cadastrar").className = `btn btn-pequeno ${entrar ? "btn-claro" : "btn-verde"}`;
  avisoLogin("");
}
document.getElementById("aba-entrar").onclick = () => mostrarForm("entrar");
document.getElementById("aba-cadastrar").onclick = () => mostrarForm("cadastrar");
document.getElementById("link-ir-cadastrar").onclick = (e) => { e.preventDefault(); mostrarForm("cadastrar"); };
document.getElementById("link-ir-entrar").onclick = (e) => { e.preventDefault(); mostrarForm("entrar"); };
if (new URLSearchParams(location.search).get("cadastro") === "1") mostrarForm("cadastrar");

function semSupabase() {
  avisoLogin("O cadastro está sendo ligado. Tente de novo em alguns minutos ou fale com a Next Dispara no WhatsApp.", "erro");
  return true;
}

/* ---------- Contatos e mensagem no Supabase ---------- */
async function gravarContatos(lista) {
  const id = S.sessao?.empresaId;
  if (!sb || !id) return true; // sem empresa (conta da dona): fica só no aparelho
  const linhas = lista.filter((c) => c.origem).map((c) => ({
    empresa_id: id, nome: c.nome || null, telefone: c.telefone,
    origem_autorizacao: c.origem, bloqueado_sair: !!c.bloqueado,
  }));
  for (let i = 0; i < linhas.length; i += 500) {
    const { error } = await sb.from("contatos")
      .upsert(linhas.slice(i, i + 500), { onConflict: "empresa_id,telefone", ignoreDuplicates: true });
    if (error) { alert("Não consegui salvar os contatos no servidor: " + error.message); return false; }
  }
  return true;
}
async function gravarMensagem(texto) {
  const id = S.sessao?.empresaId;
  if (!sb || !id || !texto) return;
  const { data, error } = await sb.from("modelos_mensagem").select("id").eq("empresa_id", id).eq("nome", "principal").limit(1);
  const r = error ? { error } : data.length
    ? await sb.from("modelos_mensagem").update({ texto }).eq("id", data[0].id)
    : await sb.from("modelos_mensagem").insert({ empresa_id: id, nome: "principal", texto });
  if (r.error) alert("Não consegui salvar a mensagem no servidor: " + r.error.message);
}
async function carregarDados() {
  const id = S.sessao?.empresaId;
  if (!id) return;
  // envia primeiro o que já estava só neste aparelho
  if (!(await gravarContatos(S.contatos))) return;
  const todos = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await sb.from("contatos")
      .select("nome,telefone,origem_autorizacao,bloqueado_sair")
      .eq("empresa_id", id).order("telefone").range(i, i + 999);
    if (error) return;
    todos.push(...data);
    if (data.length < 1000) break;
  }
  const semOrigem = S.contatos.filter((c) => !c.origem);
  S.contatos = todos.map((c) => ({ nome: c.nome || "", telefone: c.telefone, origem: c.origem_autorizacao, bloqueado: c.bloqueado_sair })).concat(semOrigem);
  const { data: msg } = await sb.from("modelos_mensagem").select("texto").eq("empresa_id", id).eq("nome", "principal").limit(1);
  if (msg?.length) S.mensagem.texto = msg[0].texto;
  else await gravarMensagem(S.mensagem.texto);
}

async function carregarSessao(user) {
  const buscar = () => sb.from("perfis")
    .select("nome,papel,empresa_id,empresas(nome,status)")
    .eq("id", user.id).maybeSingle();
  let { data: perfil, error } = await buscar();
  if (!error && !perfil) {
    // primeiro acesso (inclusive depois de confirmar o e-mail): cria a área
    const m = user.user_metadata || {};
    ({ error } = await sb.rpc("cadastrar_empresa", {
      p_nome: m.nome || "", p_empresa: m.empresa || "", p_telefone: m.telefone || "", p_plano: m.plano || "teste",
    }));
    if (!error) ({ data: perfil, error } = await buscar());
  }
  if (error || !perfil) {
    S.sessao = null; mostrarPainel();
    return avisoLogin("Não consegui abrir sua área. Tente de novo ou fale com a Next Dispara.", "erro");
  }
  // não mistura dados de contas diferentes no mesmo aparelho
  if (S.donoId !== user.id) { S = estadoInicial(); S.donoId = user.id; }
  const tipo = perfil && perfil.papel === "dona" ? "dona" : "cliente";
  const empresaNome = (perfil && perfil.empresas && perfil.empresas.nome) || (perfil && perfil.nome) || user.email;
  S.sessao = { nome: empresaNome, tipo, email: user.email, empresaId: perfil ? perfil.empresa_id : null };
  S.verComoCliente = false;
  S.minhaArea.empresa = empresaNome;
  if (perfil && perfil.empresas && perfil.empresas.status) S.minhaArea.status = perfil.empresas.status;
  abaAtual = "inicio";
  await carregarDados();
  salvar(); mostrarPainel();
}

document.getElementById("btn-cadastrar").onclick = async () => {
  if (!sb) return semSupabase();
  const nome = document.getElementById("cad-nome").value.trim();
  const empresa = document.getElementById("cad-empresa").value.trim();
  const email = document.getElementById("cad-email").value.trim().toLowerCase();
  const telefone = document.getElementById("cad-telefone").value.replace(/\D/g, "");
  const plano = document.getElementById("cad-plano").value;
  const senha = document.getElementById("cad-senha").value;
  const senha2 = document.getElementById("cad-senha2").value;
  if (!nome || !empresa) return avisoLogin("Preencha seu nome e o nome da empresa.", "erro");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return avisoLogin("Confira o e-mail: ele será seu login.", "erro");
  if (telefone.length < 10) return avisoLogin("Preencha o telefone/WhatsApp com DDD.", "erro");
  if (senha.length < 6) return avisoLogin("A senha precisa ter pelo menos 6 caracteres.", "erro");
  if (senha !== senha2) return avisoLogin("As senhas não conferem. Digite a mesma senha nos dois campos.", "erro");
  avisoLogin("Criando sua conta...", "info");
  const { data, error } = await sb.auth.signUp({
    email, password: senha,
    options: { data: { nome, empresa, telefone, plano } },
  });
  if (error) return avisoLogin("Não deu para cadastrar: " + error.message, "erro");
  if (!data.session) {
    mostrarForm("entrar");
    return avisoLogin("Conta criada! Confirme o e-mail que enviamos para " + email + " e depois entre aqui com sua senha.", "ok");
  }
  avisoLogin("");
  await carregarSessao(data.user);
  if (plano !== "teste") { abaAtual = "pagamento"; render(); }
};

document.getElementById("btn-entrar").onclick = async () => {
  if (!sb) return semSupabase();
  const email = document.getElementById("entrar-email").value.trim().toLowerCase();
  const senha = document.getElementById("entrar-senha").value;
  if (!email || !senha) return avisoLogin("Preencha e-mail e senha.", "erro");
  avisoLogin("Entrando...", "info");
  const { data, error } = await sb.auth.signInWithPassword({ email, password: senha });
  if (error) return avisoLogin("E-mail ou senha incorretos. Confira e tente de novo.", "erro");
  avisoLogin("");
  await carregarSessao(data.user);
};

document.getElementById("link-esqueci").onclick = async (e) => {
  e.preventDefault();
  if (!sb) return semSupabase();
  const email = document.getElementById("entrar-email").value.trim().toLowerCase();
  if (!email) return avisoLogin("Digite seu e-mail no campo acima e toque em “Esqueci minha senha”.", "erro");
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  avisoLogin(error ? "Não deu para enviar: " + error.message
                   : "Enviamos um link para trocar a senha para " + email + ".", error ? "erro" : "ok");
};

function mostrarPainel() {
  document.getElementById("tela-login").classList.toggle("oculto", !!S.sessao);
  document.getElementById("painel").classList.toggle("oculto", !S.sessao);
  if (S.sessao) render();
}
document.getElementById("btn-sair").onclick = async () => {
  if (sb) await sb.auth.signOut();
  S.sessao = null; S.verComoCliente = false; salvar(); mostrarPainel();
};
(async () => {
  if (sb) {
    const { data } = await sb.auth.getSession();
    if (EH_RECUPERACAO) { mostrarNovaSenha(); return; }
    if (data.session) return carregarSessao(data.session.user);
    S.sessao = null;
  }
  mostrarPainel();
})();

// Olhinho: mostrar/esconder senha
document.querySelectorAll(".olhinho").forEach((btn) => {
  btn.addEventListener("click", () => {
    const input = btn.parentElement.querySelector("input");
    const mostrar = input.type === "password";
    input.type = mostrar ? "text" : "password";
    btn.setAttribute("aria-label", mostrar ? "Esconder senha" : "Mostrar senha");
    btn.title = mostrar ? "Esconder senha" : "Mostrar senha";
    btn.style.opacity = mostrar ? ".45" : "1";
    input.focus();
  });
});

// Recuperação de senha: link do e-mail abre esta tela
function mostrarNovaSenha() {
  document.getElementById("form-entrar").classList.add("oculto");
  document.getElementById("form-cadastrar").classList.add("oculto");
  document.getElementById("form-nova-senha").classList.remove("oculto");
  document.getElementById("tela-login").classList.remove("oculto");
  document.getElementById("painel").classList.add("oculto");
}
if (sb) sb.auth.onAuthStateChange((evento) => { if (evento === "PASSWORD_RECOVERY") mostrarNovaSenha(); });
document.getElementById("btn-nova-senha").onclick = async () => {
  const s1 = document.getElementById("nova-senha").value;
  const s2 = document.getElementById("nova-senha2").value;
  if (s1.length < 6) return avisoLogin("A senha precisa ter pelo menos 6 caracteres.", "erro");
  if (s1 !== s2) return avisoLogin("As duas senhas não são iguais. Confira e tente de novo.", "erro");
  const { data, error } = await sb.auth.updateUser({ password: s1 });
  if (error) return avisoLogin("Não consegui salvar a nova senha: " + error.message, "erro");
  history.replaceState(null, "", location.pathname);
  avisoLogin("Senha trocada com sucesso! Entrando…");
  await carregarSessao(data.user);
};
