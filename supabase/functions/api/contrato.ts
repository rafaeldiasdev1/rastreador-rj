// RJ Domótica · Contratos com assinatura eletrônica
// - o texto vem de um modelo com cláusulas condicionais (microfone, bloqueio de emergência, coação):
//   quem não contratou o recurso recebe um contrato que simplesmente não o menciona;
// - o cliente assina por um link individual (desenho + nome + CPF/CNPJ), com registro de data, IP e aparelho;
// - o PDF assinado e a imagem da assinatura ficam em pasta privada, ligados ao cliente, aos veículos e à OS.
// deno-lint-ignore-file no-explicit-any
import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";
import { type Ctx, normalizar, validarPalavra } from "./emergencia.ts";
type Obj = Record<string, any>;

export const EMPRESA_PADRAO = { razao_social: "", cnpj: "", endereco: "", cidade_foro: "Rio de Janeiro", aviso_previo_dias: 30, multa_pct: 2, juros_pct: 1 };

// Modelo inicial. Pode ser editado no painel (Configurações → Modelo do contrato); o painel grava em configuracoes.contrato_modelo.
// condicao: sempre | escuta | emergencia | coacao
export const MODELO_PADRAO = {
  versao: "1.0",
  titulo: "CONTRATO DE PRESTAÇÃO DE SERVIÇO DE RASTREAMENTO VEICULAR",
  clausulas: [
    { id: "partes", condicao: "sempre", titulo: "DAS PARTES E DO OBJETO", texto:
      "CONTRATADA: {{empresa_razao}}, inscrita no CNPJ nº {{empresa_cnpj}}, com sede em {{empresa_endereco}}, que atua sob o nome RJ Domótica.\nCONTRATANTE: {{cliente_nome}}, CPF/CNPJ nº {{cliente_documento}}, com endereço em {{cliente_endereco}}, e-mail {{cliente_email}} e WhatsApp {{cliente_whatsapp}}.\nO objeto deste contrato é a prestação do serviço de rastreamento e monitoramento veicular, que compreende a instalação de equipamento rastreador e o acesso ao aplicativo e à plataforma de localização, para o(s) veículo(s) abaixo:\n{{veiculos}}" },
    { id: "equipamento", condicao: "sempre", titulo: "DO EQUIPAMENTO E DA INSTALAÇÃO", texto:
      "A instalação é feita por profissional da CONTRATADA ou por ela credenciado e registrada em Ordem de Serviço, assinada pelo responsável pelo veículo.\nAs condições de propriedade, garantia e devolução do equipamento são as da proposta comercial aceita pelo CONTRATANTE.\nO CONTRATANTE não deve remover, abrir ou permitir que terceiros manipulem o rastreador. A intervenção não autorizada pode causar a perda da garantia e falhas no serviço." },
    { id: "servico", condicao: "sempre", titulo: "DO SERVIÇO E DE SEUS LIMITES", texto:
      "A localização depende de sinal de satélite (GPS) e de rede de dados móvel. Pode haver atraso, imprecisão ou indisponibilidade em locais cobertos, túneis, áreas sem cobertura, uso de bloqueadores de sinal ou desconexão da alimentação do rastreador.\nO serviço é um meio de apoio à localização e à segurança do veículo. A CONTRATADA não garante a recuperação do veículo, e o serviço não substitui seguro nem a atuação das autoridades.\nEm caso de furto ou roubo, o CONTRATANTE deve registrar boletim de ocorrência e acionar a polícia. A CONTRATADA poderá fornecer informações de localização às autoridades quando requisitadas oficialmente." },
    { id: "preco", condicao: "sempre", titulo: "DO PREÇO E DO PAGAMENTO", texto:
      "O CONTRATANTE pagará à CONTRATADA a mensalidade de {{mensalidade}}, com vencimento todo dia {{dia_vencimento}}, por boleto ou Pix enviados por e-mail e WhatsApp.\nEm caso de atraso, incidirão multa de {{multa_pct}}% e juros de mora de {{juros_pct}}% ao mês. Se a mensalidade permanecer vencida por mais de {{dias_bloqueio}} dias úteis, a CONTRATADA poderá suspender o acesso do CONTRATANTE ao aplicativo até a regularização, que ocorre automaticamente após a confirmação do pagamento." },
    { id: "vigencia", condicao: "sempre", titulo: "DA VIGÊNCIA E DO CANCELAMENTO", texto:
      "Este contrato vale por prazo indeterminado, a partir da assinatura.\nQualquer das partes pode cancelá-lo a qualquer momento, mediante aviso por escrito (e-mail ou WhatsApp) com {{aviso_previo_dias}} dias de antecedência, sem multa por cancelamento. Os serviços prestados até o cancelamento serão pagos proporcionalmente, e os não prestados não serão cobrados." },
    { id: "lgpd", condicao: "sempre", titulo: "DA PROTEÇÃO DE DADOS (LGPD)", texto:
      "A CONTRATADA trata os dados pessoais e de localização do CONTRATANTE para executar este contrato, garantir a segurança do veículo, realizar a cobrança e cumprir obrigações legais, nos termos da Lei nº 13.709/2018.\nOs dados só são compartilhados com os fornecedores necessários ao serviço (hospedagem, pagamentos e mensagens) e com autoridades, mediante requisição legal. A localização do veículo é acessível ao CONTRATANTE e, para suporte, à equipe autorizada da CONTRATADA.\nO CONTRATANTE pode solicitar acesso, correção ou exclusão de seus dados pelos canais da CONTRATADA.\nO CONTRATANTE declara ser proprietário ou possuidor legítimo do veículo e se responsabiliza por informar os motoristas e usuários habituais de que o veículo é rastreado." },
    { id: "escuta", condicao: "escuta", titulo: "DO MICROFONE (ESCUTA AMBIENTE)", texto:
      "O CONTRATANTE contratou o recurso de escuta ambiente (microfone) do rastreador, que permite ouvir o som do interior do veículo.\nO recurso deve ser usado apenas para a segurança do veículo e de seus ocupantes, nunca para monitorar pessoas sem o seu conhecimento. O CONTRATANTE se compromete a avisar os usuários e passageiros habituais de que há dispositivo de áudio no veículo e responde por qualquer uso indevido, inclusive a captação de conversas de terceiros, que pode configurar ilícito civil e penal.\nQualquer áudio eventualmente registrado é dado pessoal e segue a cláusula de proteção de dados." },
    { id: "emergencia", condicao: "emergencia", titulo: "DO BLOQUEIO DE EMERGÊNCIA POR PALAVRA SECRETA", texto:
      "O CONTRATANTE optou pelo bloqueio de emergência. Em caso de furto, roubo ou perda, poderá solicitar o bloqueio do veículo pelo WhatsApp ou pela página da CONTRATADA, informando a placa e a palavra secreta que ele mesmo definiu no ato da assinatura.\nA palavra secreta é de conhecimento exclusivo do CONTRATANTE e fica guardada de forma criptografada: a CONTRATADA não consegue vê-la nem recuperá-la, apenas substituí-la mediante nova definição pelo CONTRATANTE. Quem informar a placa e a palavra corretas será considerado o CONTRATANTE, que responde pela guarda do sigilo.\nPor segurança, o bloqueio só é executado quando o veículo está em baixa velocidade (abaixo de 20 km/h) e pode levar alguns minutos, conforme o sinal do rastreador. O bloqueio é tentado automaticamente até a confirmação, por até 6 horas.\nO bloqueio de emergência não garante a imobilização do veículo nem substitui o acionamento da polícia. A CONTRATADA não responde por falha de comunicação, falta de sinal, desligamento ou violação do rastreador, nem por bloqueio solicitado por quem informou corretamente a palavra secreta, salvo dolo ou culpa grave.\nO desbloqueio é feito apenas pelo CONTRATANTE, no aplicativo, ou mediante confirmação de identidade junto à CONTRATADA." },
    { id: "coacao", condicao: "coacao", titulo: "DA PALAVRA DE COAÇÃO", texto:
      "O CONTRATANTE optou por definir, além da palavra secreta, uma palavra de coação, diferente da primeira, para usar quando estiver sendo forçado ou ameaçado.\nAo receber a palavra de coação, a CONTRATADA inicia o bloqueio como no caso da palavra secreta, mas responde ao solicitante com uma mensagem neutra, sem indicar que identificou a coação, e avisa em sigilo apenas a sua equipe, sem enviar mensagem ao telefone do CONTRATANTE, para não o expor.\nO CONTRATANTE reconhece que a palavra de coação não garante a sua segurança nem a atuação das autoridades, que não substitui o acionamento imediato da polícia (190) e que, em certas situações, o bloqueio do veículo pode aumentar o risco. A decisão de usar o recurso é exclusivamente dele." },
    { id: "gerais", condicao: "sempre", titulo: "DAS DISPOSIÇÕES GERAIS E DO FORO", texto:
      "As partes reconhecem como válida e suficiente a assinatura eletrônica deste contrato, feita por link individual enviado ao CONTRATANTE, com registro de data, hora, endereço de rede e aparelho, nos termos da Lei nº 14.063/2020 e da Medida Provisória nº 2.200-2/2001. O CONTRATANTE recebe uma cópia assinada em PDF.\nAs partes elegem o foro da comarca de {{cidade_foro}} para resolver controvérsias deste contrato, sem prejuízo do foro do domicílio do CONTRATANTE, quando este for consumidor." },
  ],
};

// ---------------- utilidades ----------------
const hex = (u: ArrayBuffer) => [...new Uint8Array(u)].map((b) => b.toString(16).padStart(2, "0")).join("");
export const sha256 = async (t: string | Uint8Array) => hex(await crypto.subtle.digest("SHA-256", (typeof t === "string" ? new TextEncoder().encode(t) : t) as BufferSource));
const b64url = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const so = (s: unknown) => String(s ?? "").replace(/\D/g, "");
const fmtDoc = (d: string) => { d = so(d); return d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : d.length === 14 ? d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5") : d; };
const mascaraDoc = (d: string) => { d = so(d); return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : fmtDoc(d); };
const fmtFone = (f: string) => { f = so(f).replace(/^55/, ""); return f.length === 11 ? f.replace(/(\d{2})(\d{5})(\d{4})/, "($1) $2-$3") : f.length === 10 ? f.replace(/(\d{2})(\d{4})(\d{4})/, "($1) $2-$3") : f; };
const brl = (v: number) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const TIPOS: Record<string, string> = { carro: "carro", moto: "moto", caminhao: "caminhão", outros: "veículo" };

export function montarContrato(cli: Obj, veics: Obj[], opcoes: Obj, cfg: Obj) {
  const emp = { ...EMPRESA_PADRAO, ...(cfg.empresa_contrato || {}) };
  if (!String(emp.razao_social).trim() || !so(emp.cnpj) || !String(emp.endereco).trim()) throw new Error("Preencha os dados da empresa (razão social, CNPJ e endereço) em Configurações → Dados do contrato antes de gerar contratos.");
  if (!so(cli.documento)) throw new Error("O cliente precisa ter CPF/CNPJ cadastrado para gerar o contrato.");
  if (!cli.logradouro || !cli.cidade) throw new Error("Complete o endereço do cliente para gerar o contrato.");
  if (!veics.length) throw new Error("Selecione pelo menos um veículo para o contrato.");
  const op = { escuta: !!opcoes.escuta, emergencia: !!(opcoes.emergencia || opcoes.coacao), coacao: !!opcoes.coacao };
  const modelo = cfg.contrato_modelo?.clausulas?.length ? cfg.contrato_modelo : MODELO_PADRAO;
  const V: Obj = {
    empresa_razao: emp.razao_social, empresa_cnpj: fmtDoc(emp.cnpj), empresa_endereco: emp.endereco, cidade_foro: emp.cidade_foro,
    aviso_previo_dias: String(emp.aviso_previo_dias), multa_pct: String(emp.multa_pct).replace(".", ","), juros_pct: String(emp.juros_pct).replace(".", ","),
    cliente_nome: cli.nome, cliente_documento: fmtDoc(cli.documento),
    cliente_endereco: `${cli.logradouro}, ${cli.numero || "s/n"}${cli.complemento ? " " + cli.complemento : ""}, ${cli.bairro || ""}, ${cli.cidade}/${cli.uf || ""}, CEP ${cli.cep || ""}`.replace(/,\s*,/g, ","),
    cliente_email: cli.email, cliente_whatsapp: fmtFone(cli.whatsapp),
    mensalidade: brl(cli.valor_mensal), dia_vencimento: String(cli.dia_vencimento), dias_bloqueio: String(cfg.dias_uteis_bloqueio ?? 2),
    veiculos: veics.map((v, i) => `${i + 1}) ${TIPOS[v.tipo] || "veículo"} ${v.marca} ${v.modelo}${v.ano ? " " + v.ano : ""}${v.cor ? ", cor " + String(v.cor).toLowerCase() : ""}, placa ${v.placa || "a informar"}${v.imei ? `, rastreador ${v.modelo_rastreador || ""} IMEI ${v.imei}` : ""}`).join("\n"),
  };
  const usa = (c: Obj) => c.condicao === "sempre" || (c.condicao === "escuta" && op.escuta) || (c.condicao === "emergencia" && op.emergencia) || (c.condicao === "coacao" && op.coacao);
  const ord = (n: number) => `${n}ª`;
  const clausulas = modelo.clausulas.filter(usa).map((c: Obj, i: number) => {
    const texto = String(c.texto).replace(/\{\{(\w+)\}\}/g, (_: string, k: string) => (k in V ? String(V[k]) : `{{${k}}}`));
    const falta = texto.match(/\{\{\w+\}\}/); if (falta) throw new Error(`O modelo usa um campo que não existe: ${falta[0]}`);
    return { n: ord(i + 1), titulo: String(c.titulo).toUpperCase(), texto };
  });
  const texto_final = modelo.titulo + "\n\n" + clausulas.map((c: Obj) => `CLÁUSULA ${c.n} · ${c.titulo}\n${c.texto}`).join("\n\n");
  const dados = {
    titulo: modelo.titulo, clausulas, empresa: { razao_social: emp.razao_social, cnpj: fmtDoc(emp.cnpj), endereco: emp.endereco },
    cliente: { id: cli.id, nome: cli.nome, documento: so(cli.documento), email: cli.email, whatsapp: cli.whatsapp },
    veiculos: veics.map((v) => ({ id: v.id, placa: v.placa, marca: v.marca, modelo: v.modelo, imei: v.imei })),
    valores: { mensalidade: Number(cli.valor_mensal), dia_vencimento: cli.dia_vencimento }, emitido_em: new Date().toISOString(),
  };
  return { versao: modelo.versao || "1.0", opcoes: op, clausulas, texto_final, dados };
}

// ---------------- PDF ----------------
const limpar = (t: string) => t.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, "-").replace(/…/g, "...").replace(/·/g, "-").replace(/ /g, " ").replace(/[^ -~¡-ÿ\n•]/g, "?");
export async function gerarPdf(ct: Obj, ass: { png: Uint8Array; nome: string; documento: string; quando: string; ip: string; agente: string }) {
  const pdf = await PDFDocument.create();
  const fonte = await pdf.embedFont(StandardFonts.Helvetica), negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 595, H = 842, M = 56, LARG = W - 2 * M, TAM = 10.5, LH = 14.5;
  let pag = pdf.addPage([W, H]), y = H - M;
  const nova = () => { pag = pdf.addPage([W, H]); y = H - M; };
  const quebrar = (txt: string, f: any, tam: number, larg: number) => {
    const linhas: string[] = [];
    for (const par of limpar(txt).split("\n")) {
      let atual = "";
      for (const p of par.split(" ")) {
        const t = atual ? atual + " " + p : p;
        if (f.widthOfTextAtSize(t, tam) > larg && atual) { linhas.push(atual); atual = p; } else atual = t;
      }
      linhas.push(atual);
    }
    return linhas;
  };
  const escrever = (txt: string, f = fonte, tam = TAM, extra = 0, cor = rgb(0.1, 0.1, 0.1)) => {
    for (const l of quebrar(txt, f, tam, LARG - extra)) { if (y < M + 30) nova(); pag.drawText(l, { x: M + extra, y, size: tam, font: f, color: cor }); y -= LH * (tam / TAM); }
  };
  const titulo = quebrar(ct.dados.titulo, negrito, 13, LARG);
  for (const l of titulo) { pag.drawText(l, { x: M + (LARG - negrito.widthOfTextAtSize(l, 13)) / 2, y, size: 13, font: negrito, color: rgb(0.05, 0.05, 0.05) }); y -= 18; }
  y -= 10;
  for (const c of ct.dados.clausulas) { y -= 6; escrever(`CLÁUSULA ${c.n} - ${c.titulo}`, negrito, 10.5); escrever(c.texto); }
  // página de assinatura
  nova();
  escrever("ASSINATURA ELETRÔNICA", negrito, 12); y -= 6;
  escrever(`${ct.dados.empresa.razao_social} (CNPJ ${ct.dados.empresa.cnpj}) emitiu este instrumento, e o CONTRATANTE o assinou eletronicamente, concordando com todas as cláusulas acima.`);
  y -= 10;
  try { const img = await pdf.embedPng(ass.png); const e = Math.min(240 / img.width, 100 / img.height); if (y < 160) nova(); pag.drawImage(img, { x: M, y: y - img.height * e, width: img.width * e, height: img.height * e }); y -= img.height * e + 6; } catch { /* sem imagem */ }
  pag.drawLine({ start: { x: M, y }, end: { x: M + 260, y }, thickness: 0.7, color: rgb(0.3, 0.3, 0.3) }); y -= 14;
  escrever(`${ass.nome} - CPF/CNPJ ${ass.documento}`, negrito); y -= 8;
  escrever("Registro da assinatura", negrito);
  escrever(`Data e hora (Brasília): ${ass.quando}`);
  escrever(`Endereço de rede (IP): ${ass.ip}`);
  escrever(`Aparelho: ${ass.agente.slice(0, 160)}`);
  escrever(`Código do contrato: ${ct.id}`);
  escrever(`Impressão digital (SHA-256) do texto e dos dados do contrato:`);
  escrever(ct.hash_documento, fonte, 9);
  const total = pdf.getPageCount();
  pdf.getPages().forEach((p, i) => p.drawText(limpar(`Contrato ${String(ct.id).slice(0, 8)} - página ${i + 1} de ${total}`), { x: M, y: 28, size: 8, font: fonte, color: rgb(0.45, 0.45, 0.45) }));
  return await pdf.save();
}

export function criarContrato(c: Ctx, palavras: { definirPalavras: (id: string, p: string, co?: string | null) => Promise<void>; emailSimples: any }) {
  const { db, env } = c;
  const ipDe = (req: Request) => (req.headers.get("cf-connecting-ip") || (req.headers.get("x-forwarded-for") || "").split(",")[0] || "").trim() || "desconhecido";
  const URL_PAGINA = "https://app.rjdomotica.com/contrato/";

  async function novoLink(tipo: "contrato" | "palavras", cliente_id: string, contrato_id: string | null, autor: string, dias = 7) {
    const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
    const { error } = await db.from("links_cliente").insert({ token_hash: await sha256(token), tipo, cliente_id, contrato_id, expira_em: new Date(Date.now() + dias * 864e5).toISOString(), criado_por: autor });
    if (error) throw new Error(error.message);
    return `${URL_PAGINA}#t=${token}`;
  }
  async function enviarLink(cli: Obj, link: string, assunto: string, texto: string, cfg: Obj) {
    const empresa = cfg.nome_empresa || "RJ Domótica";
    const okEmail = await palavras.emailSimples([cli.email], `${empresa} · ${assunto}`, `Olá, ${String(cli.nome).split(" ")[0]}!\n\n${texto}\n\n${link}\n\nO link é individual e vale por 7 dias.`);
    let okZap = false;
    const modelo = (cfg.whatsapp_templates || {}).contrato;
    if (modelo && env("WHATSAPP_TOKEN") && env("WHATSAPP_PHONE_ID")) okZap = await (async () => {
      try {
        const r = await fetch(`https://graph.facebook.com/v21.0/${env("WHATSAPP_PHONE_ID")}/messages`, { method: "POST", headers: { Authorization: "Bearer " + env("WHATSAPP_TOKEN"), "Content-Type": "application/json" },
          body: JSON.stringify({ messaging_product: "whatsapp", to: so(cli.whatsapp), type: "template", template: { name: modelo, language: { code: "pt_BR" }, components: [{ type: "body", parameters: [{ type: "text", text: String(cli.nome).split(" ")[0] }, { type: "text", text: link }] }] } }) });
        return r.ok;
      } catch { return false; }
    })();
    return { email: okEmail, whatsapp: okZap };
  }

  // ---------- ações do painel ----------
  async function selecionarVeiculos(cliente_id: string, ids?: string[]) {
    let q = db.from("veiculos").select("*").eq("cliente_id", cliente_id).eq("ativo", true);
    if (ids?.length) q = q.in("id", ids);
    return (await q).data || [];
  }
  async function previa(b: Obj, cfg: Obj) {
    const { data: cli } = await db.from("clientes").select("*").eq("id", b.cliente_id).single();
    const m = montarContrato(cli, await selecionarVeiculos(b.cliente_id, b.veiculo_ids), b, cfg);
    return { versao: m.versao, opcoes: m.opcoes, clausulas: m.clausulas };
  }
  async function criar(b: Obj, autor: string, cfg: Obj) {
    const { data: cli } = await db.from("clientes").select("*").eq("id", b.cliente_id).single();
    if (!cli) throw new Error("Cliente não encontrado.");
    const veics = await selecionarVeiculos(cli.id, b.veiculo_ids);
    const m = montarContrato(cli, veics, b, cfg);
    const { data: ct, error } = await db.from("contratos").insert({
      cliente_id: cli.id, os_id: b.os_id || null, veiculo_ids: veics.map((v: Obj) => v.id), modelo_versao: m.versao, opcoes: m.opcoes,
      texto_final: m.texto_final, dados: m.dados, hash_documento: await sha256(m.texto_final + JSON.stringify(m.dados)), criado_por: autor,
    }).select().single();
    if (error) throw new Error(error.message);
    // contratos pendentes antigos do mesmo cliente deixam de valer
    await db.from("contratos").update({ status: "cancelado" }).eq("cliente_id", cli.id).eq("status", "pendente").neq("id", ct.id);
    const link = await novoLink("contrato", cli.id, ct.id, autor);
    let enviado = { email: false, whatsapp: false };
    if (b.enviar) enviado = await enviarLink(cli, link, "Seu contrato para assinar", "Preparamos o contrato do seu serviço de rastreamento. Leia e assine pelo celular, é rápido:", cfg);
    await c.registrar(cli.id, "contrato", `Contrato gerado para assinatura (versão ${m.versao})${b.enviar ? "; link enviado" : ""}`, autor);
    return { ok: true, contrato_id: ct.id, link, enviado };
  }
  async function reenviar(contrato_id: string, autor: string, cfg: Obj, enviar: boolean) {
    const { data: ct } = await db.from("contratos").select("*").eq("id", contrato_id).single();
    if (!ct || ct.status !== "pendente") throw new Error("Só dá para gerar novo link de contratos pendentes.");
    const { data: cli } = await db.from("clientes").select("*").eq("id", ct.cliente_id).single();
    const link = await novoLink("contrato", cli.id, ct.id, autor);
    const enviado = enviar ? await enviarLink(cli, link, "Seu contrato para assinar", "Aqui está o link para assinar o seu contrato:", cfg) : { email: false, whatsapp: false };
    return { ok: true, link, enviado };
  }
  async function linkPalavras(cliente_id: string, autor: string, cfg: Obj, enviar: boolean) {
    const { data: cli } = await db.from("clientes").select("*").eq("id", cliente_id).single();
    if (!cli?.emergencia_ativa) throw new Error("O bloqueio de emergência não está ativo para este cliente. Ele é ativado quando o cliente assina um contrato com essa opção.");
    const link = await novoLink("palavras", cli.id, null, autor);
    const enviado = enviar ? await enviarLink(cli, link, "Defina sua palavra secreta", "Use o link abaixo para definir (ou trocar) a sua palavra secreta de emergência. Nem a nossa equipe consegue ver essa palavra:", cfg) : { email: false, whatsapp: false };
    await c.registrar(cli.id, "emergencia_palavras", "Link para o cliente definir as palavras de emergência gerado", autor);
    return { ok: true, link, enviado };
  }
  async function cancelar(id: string, autor: string) {
    const { data: ct } = await db.from("contratos").select("*").eq("id", id).single();
    if (!ct) throw new Error("Contrato não encontrado.");
    if (ct.status === "assinado") throw new Error("Contrato já assinado não pode ser cancelado aqui. Para encerrar o serviço, cancele o cliente.");
    await db.from("contratos").update({ status: "cancelado" }).eq("id", id);
    await db.from("links_cliente").update({ usado_em: new Date().toISOString() }).eq("contrato_id", id).is("usado_em", null);
    await c.registrar(ct.cliente_id, "contrato", "Contrato pendente cancelado", autor);
  }
  async function urlPdf(id: string) {
    const { data: ct } = await db.from("contratos").select("pdf_path, status").eq("id", id).single();
    if (!ct?.pdf_path) throw new Error("Este contrato ainda não foi assinado.");
    const { data, error } = await db.storage.from("contratos").createSignedUrl(ct.pdf_path, 300);
    if (error) throw new Error(error.message);
    return data.signedUrl;
  }

  // ---------- rota pública (a página do cliente) ----------
  async function achar(token: string) {
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(token || "")) return null;
    const { data: l } = await db.from("links_cliente").select("*").eq("token_hash", await sha256(token)).maybeSingle();
    if (!l || l.usado_em || Date.parse(l.expira_em) < Date.now()) return null;
    return l;
  }
  const INVALIDO = "Este link não é mais válido. Peça um novo link à RJ Domótica.";
  async function publico(req: Request) {
    const b: Obj = await req.json().catch(() => ({}));
    const l = await achar(String(b.token || ""));
    if (!l) return c.json({ erro: INVALIDO }, 410);
    const { data: cli } = await db.from("clientes").select("*").eq("id", l.cliente_id).single();
    if (b.acao === "ver") {
      if (l.tipo === "palavras") return c.json({ ok: true, tipo: "palavras", nome: cli.nome, coacao: !!cli.coacao_ativa });
      const { data: ct } = await db.from("contratos").select("*").eq("id", l.contrato_id).single();
      if (!ct || ct.status !== "pendente") return c.json({ erro: INVALIDO }, 410);
      return c.json({ ok: true, tipo: "contrato", nome: cli.nome, titulo: ct.dados.titulo, clausulas: ct.dados.clausulas, emergencia: !!ct.opcoes.emergencia, coacao: !!ct.opcoes.coacao });
    }
    if (b.acao === "definir" && l.tipo === "palavras") {
      await palavras.definirPalavras(cli.id, String(b.palavra || ""), b.coacao ? String(b.coacao) : null);
      await db.from("links_cliente").update({ usado_em: new Date().toISOString() }).eq("id", l.id);
      return c.json({ ok: true });
    }
    if (b.acao === "assinar" && l.tipo === "contrato") return await assinar(req, b, l, cli);
    return c.json({ erro: "Pedido inválido." }, 400);
  }

  async function assinar(req: Request, b: Obj, l: Obj, cli: Obj) {
    const { data: ct } = await db.from("contratos").select("*").eq("id", l.contrato_id).single();
    if (!ct || ct.status !== "pendente") return c.json({ erro: INVALIDO }, 410);
    const nome = String(b.nome || "").replace(/\s+/g, " ").trim().slice(0, 120), doc = so(b.documento);
    if (nome.length < 5 || !/\S+\s+\S+/.test(nome)) return c.json({ erro: "Digite seu nome completo." }, 400);
    if (doc !== so(cli.documento)) return c.json({ erro: "O CPF/CNPJ digitado não confere com o do cadastro." }, 400);
    if (b.aceite !== true) return c.json({ erro: "Marque que leu e concorda com o contrato." }, 400);
    const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(b.assinatura || ""));
    if (!m || m[1].length < 400 || m[1].length > 600000) return c.json({ erro: "Desenhe sua assinatura no quadro." }, 400);
    const png = Uint8Array.from(atob(m[1]), (x) => x.charCodeAt(0));
    if (png[0] !== 0x89 || png[1] !== 0x50) return c.json({ erro: "Assinatura inválida." }, 400);
    // valida as palavras antes de gastar o link
    if (ct.opcoes.emergencia) {
      try {
        validarPalavra(String(b.palavra || ""));
        if (ct.opcoes.coacao) { validarPalavra(String(b.coacao || ""), "A palavra de coação"); if (normalizar(b.coacao) === normalizar(b.palavra)) throw new Error("A palavra de coação precisa ser diferente da palavra secreta."); }
      } catch (e) { return c.json({ erro: (e as Error).message }, 400); }
    }
    const quando = new Date(), ip = ipDe(req), agente = String(req.headers.get("user-agent") || "").slice(0, 300);
    const base = `${cli.id}/${ct.id}`;
    const up1 = await db.storage.from("contratos").upload(`${base}-assinatura.png`, png, { contentType: "image/png", upsert: true });
    if (up1.error) throw new Error("Não foi possível guardar a assinatura: " + up1.error.message);
    const pdf = await gerarPdf(ct, { png, nome, documento: mascaraDoc(doc), quando: quando.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }), ip, agente });
    const up2 = await db.storage.from("contratos").upload(`${base}.pdf`, pdf, { contentType: "application/pdf", upsert: true });
    if (up2.error) throw new Error("Não foi possível guardar o contrato: " + up2.error.message);
    // opções contratadas passam a valer
    await db.from("clientes").update({ emergencia_ativa: !!ct.opcoes.emergencia, coacao_ativa: !!ct.opcoes.coacao, ...(ct.opcoes.escuta ? { escuta_liberada: true } : {}) }).eq("id", cli.id);
    if (ct.opcoes.emergencia) await palavras.definirPalavras(cli.id, String(b.palavra), ct.opcoes.coacao ? String(b.coacao) : null);
    await db.from("contratos").update({ status: "assinado", assinado_em: quando.toISOString(), assinante_nome: nome, assinante_documento: doc, assinatura_path: `${base}-assinatura.png`, assinatura_ip: ip, assinatura_agente: agente, pdf_path: `${base}.pdf`, hash_pdf: await sha256(pdf) }).eq("id", ct.id);
    await db.from("links_cliente").update({ usado_em: quando.toISOString() }).eq("id", l.id);
    await c.registrar(cli.id, "contrato", `Contrato assinado eletronicamente por ${nome} (IP ${ip})`, "cliente");
    // cópia por e-mail
    if (env("RESEND_API_KEY") && env("EMAIL_REMETENTE")) {
      let bin = ""; for (let i = 0; i < pdf.length; i += 0x8000) bin += String.fromCharCode(...pdf.subarray(i, i + 0x8000));
      try { await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + env("RESEND_API_KEY"), "Content-Type": "application/json" },
        body: JSON.stringify({ from: env("EMAIL_REMETENTE"), to: [cli.email], subject: "RJ Domótica · Seu contrato assinado", html: `<p style="font-family:Arial,sans-serif">Olá, ${String(cli.nome).split(" ")[0]}! Segue em anexo a sua cópia do contrato assinado. Guarde este e-mail.</p>`, attachments: [{ filename: "contrato-rj-domotica.pdf", content: btoa(bin) }], ...(env("EMAIL_RESPOSTA") ? { reply_to: env("EMAIL_RESPOSTA") } : {}) }) }); } catch (_) { /* a cópia também fica disponível no painel */ }
    }
    const { data: u } = await db.storage.from("contratos").createSignedUrl(`${base}.pdf`, 900);
    return c.json({ ok: true, copia_url: u?.signedUrl || null });
  }
  return { criar, previa, reenviar, linkPalavras, cancelar, urlPdf, publico };
}
