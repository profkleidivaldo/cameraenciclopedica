"use strict";
/* ============================================================
   Câmera Enciclopédica — lógica do aplicativo (sem dependências)
   ============================================================ */

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const estado = {
  aba: "foto",      // "foto" | "enciclopedia"
  fluxo: "foto",    // "foto" | "carregando" | "revisao" | "sucesso"
  fotoBase64: null,
  fotoUrl: null,
  carimbo: null,    // aprovação da foto emitida pelo servidor
  verbeteIA: null,
  idEnvio: null,
  enviando: false,
  entradas: null,
};

/* ---------- utilidades ---------- */

// Cria elementos usando textContent (nunca innerHTML): textos vindos de
// estudantes ou da IA não conseguem injetar código na página.
function el(tag, props = {}, ...filhos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") n.className = v;
    else if (k === "text") n.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v === true ? "" : String(v));
  }
  for (const f of filhos.flat()) if (f !== null && f !== undefined) n.append(f);
  return n;
}

function normalizar(s) {
  return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function apiConfigurada() {
  return /^https:\/\/script\.google\.com\//.test((typeof CONFIG !== "undefined" && CONFIG.API_URL) || "");
}

function novoId() {
  if (window.crypto && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

function lerPref(chave) {
  try { return localStorage.getItem(chave) || ""; } catch (_) { return ""; }
}
function gravarPref(chave, valor) {
  try { localStorage.setItem(chave, valor); } catch (_) { /* tudo bem */ }
}

let temporizadorToast;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(temporizadorToast);
  temporizadorToast = setTimeout(() => { t.hidden = true; }, 5500);
}

function mostrarErro(msg) {
  const caixa = $("#erro-foto");
  caixa.textContent = msg;
  caixa.hidden = false;
  caixa.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
function limparErro() { $("#erro-foto").hidden = true; }

function urlImagem(id, largura) {
  return /^[\w-]{10,}$/.test(String(id || ""))
    ? "https://drive.google.com/thumbnail?id=" + id + "&sz=w" + largura
    : "";
}

function autoAltura(t) {
  t.style.height = "auto";
  if (!t.scrollHeight) return;                 // campo escondido: nada a medir
  t.style.height = (t.scrollHeight + 4) + "px"; // +4 = bordas
}

function ajustarCampos() {
  $$("#view-revisao textarea").forEach(autoAltura);
}

/* ---------- navegação ---------- */

function atualizarTela() {
  const ativa = estado.aba === "foto" ? estado.fluxo : "enciclopedia";
  $$(".view").forEach((v) => v.classList.toggle("ativa", v.id === "view-" + ativa));
  $$(".abas button").forEach((b) => b.classList.toggle("ativa", b.dataset.aba === estado.aba));
  window.scrollTo({ top: 0 });
  if (ativa === "revisao") ajustarCampos();
}

function irParaFluxo(nome) {
  estado.fluxo = nome;
  atualizarTela();
}

function irParaAba(aba) {
  estado.aba = aba;
  atualizarTela();
  if (aba === "enciclopedia") carregarEnciclopedia();
}

/* ---------- comunicação com o Apps Script ---------- */

function erroAmigavel(mensagem, codigo) {
  const e = new Error(mensagem);
  e.amigavel = true;
  e.codigo = codigo;
  return e;
}

async function chamarAPI({ metodo = "POST", corpo = null, consulta = "", limiteMs = 90000 } = {}) {
  if (!apiConfigurada()) {
    throw erroAmigavel("O aplicativo ainda não foi configurado. Avise o(a) professor(a)!", "config");
  }
  const ctrl = new AbortController();
  const cronometro = setTimeout(() => ctrl.abort(), limiteMs);
  try {
    const opcoes = { method: metodo, signal: ctrl.signal, redirect: "follow" };
    if (metodo === "POST") {
      // text/plain evita a "pré-verificação" de CORS, que o Apps Script não aceita.
      opcoes.headers = { "Content-Type": "text/plain;charset=utf-8" };
      opcoes.body = JSON.stringify(corpo);
    }
    const resp = await fetch(CONFIG.API_URL + consulta, opcoes);
    const dados = await resp.json();
    if (!dados || !dados.ok) {
      throw erroAmigavel((dados && dados.mensagem) || "Algo deu errado. Tente de novo.", dados && dados.codigo);
    }
    return dados;
  } catch (e) {
    if (e && e.amigavel) throw e;
    if (e && e.name === "AbortError") throw erroAmigavel("Está demorando demais. Tente de novo em instantes.", "tempo");
    throw erroAmigavel(
      navigator.onLine
        ? "Não consegui falar com a enciclopédia. Tente de novo daqui a pouco."
        : "Parece que você está sem internet. Conecte-se e tente de novo.",
      "rede"
    );
  } finally {
    clearTimeout(cronometro);
  }
}

/* ---------- foto: redução automática ---------- */

// O estudante não precisa saber de nada disso: qualquer foto do celular é
// girada corretamente, reduzida e convertida em JPEG leve automaticamente.
async function reduzirImagem(arquivo) {
  let fonte, largura, altura, limpar = () => {};
  try {
    fonte = await createImageBitmap(arquivo, { imageOrientation: "from-image" });
    largura = fonte.width;
    altura = fonte.height;
    limpar = () => { if (fonte.close) fonte.close(); };
  } catch (_) {
    const url = URL.createObjectURL(arquivo);
    fonte = await new Promise((ok, falha) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = () => falha(new Error("imagem"));
      img.src = url;
    });
    largura = fonte.naturalWidth;
    altura = fonte.naturalHeight;
    limpar = () => URL.revokeObjectURL(url);
  }

  try {
    let lado = CONFIG.TAMANHO_MAXIMO || 1024;
    let qualidade = CONFIG.QUALIDADE_JPEG || 0.8;
    let ultimo = null;
    for (let tentativa = 0; tentativa < 4; tentativa++) {
      const escala = Math.min(1, lado / Math.max(largura, altura));
      const cw = Math.max(1, Math.round(largura * escala));
      const ch = Math.max(1, Math.round(altura * escala));
      const tela = document.createElement("canvas");
      tela.width = cw;
      tela.height = ch;
      const ctx = tela.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, cw, ch);
      ctx.drawImage(fonte, 0, 0, cw, ch);
      const blob = await new Promise((ok) => tela.toBlob(ok, "image/jpeg", qualidade));
      if (!blob) throw new Error("imagem");
      ultimo = blob;
      if (blob.size <= 900 * 1024) break;   // leve o bastante
      lado = Math.round(lado * 0.8);
      qualidade = Math.max(0.5, qualidade - 0.1);
    }
    return ultimo;
  } finally {
    limpar();
  }
}

function blobParaBase64(blob) {
  return new Promise((ok, falha) => {
    const leitor = new FileReader();
    leitor.onload = () => ok(String(leitor.result).split(",")[1]);
    leitor.onerror = () => falha(new Error("leitura"));
    leitor.readAsDataURL(blob);
  });
}

async function aoEscolherFoto(ev) {
  const arquivo = ev.target.files && ev.target.files[0];
  ev.target.value = "";
  if (!arquivo) return;
  limparErro();
  try {
    const blob = await reduzirImagem(arquivo);
    estado.fotoBase64 = await blobParaBase64(blob);
    if (estado.fotoUrl) URL.revokeObjectURL(estado.fotoUrl);
    estado.fotoUrl = URL.createObjectURL(blob);
    $("#previa").src = estado.fotoUrl;
    $("#previa").hidden = false;
    $("#previa-vazia").hidden = true;
    $("#previa-area").classList.remove("vazia");
    atualizarBotaoCriar();
  } catch (_) {
    mostrarErro("Não consegui abrir essa foto. Tente tirar outra, por favor.");
  }
}

function atualizarBotaoCriar() {
  $("#btn-criar").disabled = !(estado.fotoBase64 && $("#campo-nome").value.trim());
}

/* ---------- gerar o verbete ---------- */

const FRASES = [
  "Olhando a foto com atenção…",
  "Descobrindo o que é isso…",
  "Procurando as características…",
  "Escrevendo o verbete…",
  "Quase pronto!",
];

function animarCarregando() {
  const msg = $("#carregando-msg");
  let i = 0;
  msg.textContent = FRASES[0];
  const relogio = setInterval(() => {
    i = Math.min(i + 1, FRASES.length - 1);
    msg.textContent = FRASES[i];
  }, 3500);
  return () => clearInterval(relogio);
}

async function criarVerbete(ev) {
  ev.preventDefault();
  if (!estado.fotoBase64 || !$("#campo-nome").value.trim()) return;

  gravarPref("nome", $("#campo-nome").value.trim());
  gravarPref("turma", $("#campo-turma").value.trim());
  limparErro();
  estado.idEnvio = novoId();
  irParaFluxo("carregando");
  const parar = animarCarregando();

  try {
    const r = await chamarAPI({
      corpo: {
        action: "gerar",
        imagem_base64: estado.fotoBase64,
        mime: "image/jpeg",
        dica: $("#campo-dica").value.trim(),
      },
    });
    parar();
    estado.carimbo = r.carimbo || null;
    prepararRevisao(r.verbete);
    irParaFluxo("revisao");
  } catch (e) {
    parar();
    irParaFluxo("foto");
    mostrarErro(e.message);
  }
}

/* ---------- revisão pelo estudante ---------- */

function prepararRevisao(v) {
  estado.verbeteIA = JSON.parse(JSON.stringify(v));

  $("#rev-foto").src = estado.fotoUrl;
  $("#rev-titulo").value = v.titulo || "";
  $("#rev-categoria").textContent = v.categoria ? "Categoria: " + v.categoria : "";
  $("#rev-definicao").value = v.definicao || "";

  $("#rev-cientifico").value = v.nome_cientifico || "";
  $("#rev-cientifico-box").hidden = !v.nome_cientifico;

  const incerto = $("#rev-incerteza");
  if ((v.confianca && v.confianca !== "alta") || v.aviso_identificacao) {
    incerto.textContent = "🤔 " + (v.aviso_identificacao || "A IA não tem certeza do que aparece na foto. Confira o título com cuidado!");
    incerto.hidden = false;
  } else {
    incerto.hidden = true;
  }

  const caixa = $("#rev-secoes");
  caixa.replaceChildren();
  (v.secoes || []).forEach((s) => {
    const area = el("textarea", { rows: 4 });
    area.value = s.texto || "";
    caixa.append(el("label", {}, el("span", { class: "rotulo", text: s.titulo }), area));
  });

  const tambem = $("#rev-vertambem");
  tambem.replaceChildren(...(v.ver_tambem || []).map((t) => el("span", { class: "chip", text: t })));
  $("#rev-vertambem-box").hidden = !(v.ver_tambem && v.ver_tambem.length);

  const conferir = $("#rev-conferir");
  conferir.replaceChildren(...(v.para_conferir || []).map((t) => el("li", { text: t })));
  $("#rev-conferir-box").hidden = !(v.para_conferir && v.para_conferir.length);

  $("#rev-ok").checked = false;
  $("#btn-enviar").disabled = true;
}

function coletarVerbete() {
  const base = estado.verbeteIA;
  const campos = $$("#rev-secoes textarea");
  return {
    titulo: $("#rev-titulo").value.trim(),
    categoria: base.categoria || "",
    nome_cientifico: $("#rev-cientifico-box").hidden ? "" : $("#rev-cientifico").value.trim(),
    definicao: $("#rev-definicao").value.trim(),
    secoes: (base.secoes || []).map((s, i) => ({
      titulo: s.titulo,
      texto: campos[i] ? campos[i].value.trim() : "",
    })),
    ver_tambem: base.ver_tambem || [],
    para_conferir: base.para_conferir || [],
  };
}

async function enviarVerbete() {
  if (estado.enviando || !estado.verbeteIA) return;
  const final = coletarVerbete();
  if (!final.titulo || !final.definicao) {
    toast("O título e a explicação não podem ficar vazios.");
    return;
  }

  const botao = $("#btn-enviar");
  const textoOriginal = botao.textContent;
  estado.enviando = true;
  botao.disabled = true;
  botao.textContent = "Enviando…";

  try {
    await chamarAPI({
      corpo: {
        action: "salvar",
        id_envio: estado.idEnvio,
        carimbo: estado.carimbo,
        autor: $("#campo-nome").value.trim(),
        turma: $("#campo-turma").value.trim(),
        dica: $("#campo-dica").value.trim(),
        imagem_base64: estado.fotoBase64,
        mime: "image/jpeg",
        verbete_ia: estado.verbeteIA,
        verbete_final: final,
      },
    });
    estado.entradas = null;   // a enciclopédia será recarregada
    irParaFluxo("sucesso");
  } catch (e) {
    toast(e.message);         // o texto continua na tela: nada se perde
  } finally {
    estado.enviando = false;
    botao.textContent = textoOriginal;
    botao.disabled = !$("#rev-ok").checked;
  }
}

function reiniciar({ manterFoto = false } = {}) {
  if (!manterFoto) {
    if (estado.fotoUrl) URL.revokeObjectURL(estado.fotoUrl);
    estado.fotoUrl = null;
    estado.fotoBase64 = null;
    $("#previa").hidden = true;
    $("#previa").removeAttribute("src");
    $("#previa-vazia").hidden = false;
    $("#previa-area").classList.add("vazia");
    $("#campo-dica").value = "";
  }
  estado.verbeteIA = null;
  estado.idEnvio = null;
  estado.carimbo = null;
  limparErro();
  atualizarBotaoCriar();
}

/* ---------- enciclopédia ---------- */

async function carregarEnciclopedia() {
  if (estado.entradas) { renderGrade(); return; }
  $("#grade").replaceChildren();
  $("#enc-status").textContent = "Carregando a enciclopédia…";
  try {
    const r = await chamarAPI({ metodo: "GET", consulta: "?action=listar", limiteMs: 45000 });
    estado.entradas = r.entradas || [];
    renderGrade();
  } catch (e) {
    $("#enc-status").textContent = e.message;
  }
}

function renderGrade() {
  const grade = $("#grade");
  grade.replaceChildren();
  const todas = estado.entradas || [];
  const q = normalizar($("#busca").value.trim());
  const lista = q
    ? todas.filter((e) => normalizar(e.titulo + " " + e.categoria + " " + e.autor).includes(q))
    : todas;

  const status = $("#enc-status");
  if (!todas.length) status.textContent = "A enciclopédia ainda está vazia. Que tal criar o primeiro verbete?";
  else if (!lista.length) status.textContent = "Nenhum verbete encontrado.";
  else status.textContent = lista.length + (lista.length === 1 ? " verbete" : " verbetes");

  for (const e of lista) {
    const url = urlImagem(e.imagem_id, 500);
    grade.append(
      el("button", { class: "item", type: "button", onclick: () => abrirDetalhe(e) },
        url
          ? el("img", { src: url, alt: "", loading: "lazy", referrerpolicy: "no-referrer" })
          : el("div", { class: "sem-foto", text: "📷" }),
        el("div", { class: "item-info" },
          el("h3", { text: e.titulo }),
          el("p", { class: "muted", text: "por " + e.autor })
        )
      )
    );
  }
}

// Compara termos ignorando maiúsculas, acentos, hífens e plural simples
// ("Lagartas" encontra o verbete "Lagarta").
function chaveTermo(s) {
  return normalizar(s)
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .map((p) => (p.length > 3 && p.endsWith("s") ? p.slice(0, -1) : p))
    .join(" ");
}

// Procura, entre os verbetes já publicados, um cujo título combine com o termo.
// A lista vem do mais novo para o mais antigo; vale o mais recente.
function acharVerbete(termo, atual) {
  const k = chaveTermo(termo);
  if (!k) return null;
  return (estado.entradas || []).find(
    (x) => x.id !== atual.id && chaveTermo((x.verbete && x.verbete.titulo) || x.titulo) === k
  ) || null;
}

function abrirDetalhe(e, { voltando = false } = {}) {
  if (!voltando) estado.historico = estado.historico || [];
  const v = e.verbete || {};
  const corpo = $("#detalhe-corpo");
  corpo.replaceChildren();

  if (estado.historico && estado.historico.length) {
    const anterior = estado.historico[estado.historico.length - 1];
    corpo.append(
      el("button", {
        class: "btn btn-secundario btn-pequeno voltar",
        type: "button",
        onclick: () => {
          estado.historico.pop();
          abrirDetalhe(anterior, { voltando: true });
        },
      }, "← Voltar para " + ((anterior.verbete && anterior.verbete.titulo) || anterior.titulo))
    );
  }

  const url = urlImagem(e.imagem_id, 1000);
  if (url) corpo.append(el("img", { class: "detalhe-img", src: url, alt: "Foto: " + (v.titulo || e.titulo), referrerpolicy: "no-referrer" }));

  corpo.append(el("h2", { class: "verbete-titulo", text: v.titulo || e.titulo }));

  const sub = [e.categoria].filter(Boolean).join(" · ");
  const linhaSub = el("p", { class: "categoria" }, sub);
  if (v.nome_cientifico) linhaSub.append(sub ? " · " : "", el("span", { class: "cientifico", text: v.nome_cientifico }));
  corpo.append(linhaSub);

  String(v.definicao || "").split(/\n+/).filter(Boolean)
    .forEach((p) => corpo.append(el("p", { class: "definicao", text: p })));

  for (const s of v.secoes || []) {
    corpo.append(el("h3", { class: "secao-titulo", text: s.titulo }));
    String(s.texto || "").split(/\n+/).filter(Boolean)
      .forEach((p) => corpo.append(el("p", { text: p })));
  }

  if (v.ver_tambem && v.ver_tambem.length) {
    const chips = v.ver_tambem.map((t) => {
      const destino = acharVerbete(t, e);
      if (!destino) return el("span", { class: "chip", text: t });
      return el("button", {
        class: "chip chip-link",
        type: "button",
        title: "Abrir o verbete " + ((destino.verbete && destino.verbete.titulo) || destino.titulo),
        onclick: () => {
          estado.historico.push(e);
          abrirDetalhe(destino);
        },
      }, "🔗 " + t);
    });
    corpo.append(
      el("h3", { class: "secao-titulo", text: "Ver também" }),
      el("div", { class: "chips" }, chips)
    );
  }

  const data = e.data ? new Date(e.data) : null;
  const dataTexto = data && !isNaN(data) ? data.toLocaleDateString("pt-BR") : "";
  corpo.append(
    el("p", {
      class: "credito",
      text:
        "Verbete escrito por " + e.autor + (e.turma ? " (" + e.turma + ")" : "") +
        ", com ajuda de inteligência artificial, e revisado pelo(a) estudante." +
        (dataTexto ? " " + dataTexto + "." : ""),
    })
  );

  const janela = $("#detalhe");
  if (!janela.hasAttribute("open")) janela.showModal();
  $("#detalhe .dialog-corpo").scrollTop = 0;
}

/* ---------- inicialização ---------- */

function atualizarRede() {
  $("#offline").hidden = navigator.onLine;
}

function iniciar() {
  $("#campo-nome").value = lerPref("nome");
  $("#campo-turma").value = lerPref("turma");

  $("#input-camera").addEventListener("change", aoEscolherFoto);
  $("#input-galeria").addEventListener("change", aoEscolherFoto);
  $("#campo-nome").addEventListener("input", atualizarBotaoCriar);
  $("#form-foto").addEventListener("submit", criarVerbete);

  $("#rev-ok").addEventListener("change", (ev) => {
    $("#btn-enviar").disabled = !ev.target.checked || estado.enviando;
  });
  $("#btn-enviar").addEventListener("click", enviarVerbete);
  $("#btn-refazer").addEventListener("click", () => {
    irParaFluxo("foto");
    $("#campo-dica").focus();
    toast("Escreva o que você acha que é e crie de novo.");
  });
  $("#btn-descartar").addEventListener("click", () => {
    if (confirm("Descartar este verbete e começar de novo?")) {
      reiniciar();
      irParaFluxo("foto");
    }
  });
  $("#btn-novo").addEventListener("click", () => {
    reiniciar();
    irParaFluxo("foto");
  });
  $("#btn-ver").addEventListener("click", () => irParaAba("enciclopedia"));

  $$(".abas button").forEach((b) => b.addEventListener("click", () => irParaAba(b.dataset.aba)));
  $("#busca").addEventListener("input", renderGrade);
  $("#btn-atualizar").addEventListener("click", () => {
    estado.entradas = null;
    carregarEnciclopedia();
  });

  document.addEventListener("input", (ev) => {
    if (ev.target.matches && ev.target.matches("#view-revisao textarea")) autoAltura(ev.target);
  });

  const janela = $("#detalhe");
  janela.addEventListener("close", () => { estado.historico = []; });
  $("#detalhe-fechar").addEventListener("click", () => janela.close());
  janela.addEventListener("click", (ev) => { if (ev.target === janela) janela.close(); });

  // se a tela mudar de largura (girar o celular, fontes carregando), refaz a altura dos campos
  window.addEventListener("resize", () => { if (estado.aba === "foto" && estado.fluxo === "revisao") ajustarCampos(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (estado.fluxo === "revisao") ajustarCampos(); });

  window.addEventListener("online", atualizarRede);
  window.addEventListener("offline", atualizarRede);

  if (!apiConfigurada()) $("#aviso-config").hidden = false;
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

  atualizarRede();
  atualizarBotaoCriar();
  atualizarTela();
}

document.addEventListener("DOMContentLoaded", iniciar);
