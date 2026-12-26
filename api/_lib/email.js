import nodemailer from "nodemailer";
import { compra, documentos, emailDe, linkPdf, nomeArquivo, siteUrl } from "./pedidos.js";

export const temEmail = () => Boolean(process.env.GMAIL_CONTA && process.env.GMAIL_APP_PASSWORD);

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

async function enviar(mensagem) {
  const conta = process.env.GMAIL_CONTA.trim();
  const correio = nodemailer.createTransport({
    service: "gmail",
    auth: { user: conta, pass: process.env.GMAIL_APP_PASSWORD.replace(/\s/g, "") },
  });
  await correio.sendMail({ from: { name: "Currículo Rápido", address: conta }, ...mensagem });
}

export const enviarCodigo = (para, codigo) =>
  enviar({
    to: para,
    subject: `${codigo} é o seu código de entrada`,
    text: `Seu código para entrar no passe do Currículo Rápido é ${codigo}.

Ele vale por 10 minutos. Não passe para ninguém: a gente nunca pede esse código.

Se não foi você que pediu, ignore este e-mail.`,
  });

export async function enviarEmail(codigo, pedido, recebidos) {
  const pdfs = [recebidos].flat();
  const { nome } = pedido.dados;
  const primeiro = nome.trim().split(/\s+/)[0];
  const docs = documentos(pedido);
  const c = compra(pedido);
  const links = docs.map((doc) => ({
    texto: doc === "carta" ? "Baixar minha carta" : "Baixar meu currículo",
    url: linkPdf(codigo, docs.length > 1 ? doc : undefined),
  }));
  // Quem comprou o passe agora recebe também como entrar. Quem está usando o passe não pagou nada.
  const abre = pedido.entrega ? `Pronto: ${c.nome} ${c.anexo}, em PDF.` : `Seu pagamento foi confirmado e ${c.nome} ${c.anexo}, em PDF.`;
  const passe = pedido.passe
    ? "Seu passe de 30 dias está ativo. Para mudar e baixar de novo, abra o site, toque em Meu passe e entre com este e-mail."
    : "";
  const desiste = pedido.entrega ? "" : "Mudou de ideia? Você tem 7 dias para desistir e receber o dinheiro de volta. É só responder este e-mail.";

  await enviar({
    to: emailDe(pedido),
    subject: `${primeiro}, ${c.nome} ${c.pronto}`,
    text: `Olá, ${primeiro}!

${abre}${passe && `\n\n${passe}`}

Se o anexo não abrir, baixe por aqui (vale por 30 dias):
${links.map((l) => `${l.texto}: ${l.url}`).join("\n")}

Precisa corrigir alguma coisa? Fale com a gente no WhatsApp: (94) 99211-2600.

${desiste && `${desiste}\n`}Termos de Uso: ${siteUrl()}/#termos

Boa sorte na sua vaga!
Currículo Rápido`,
    html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#12182b;max-width:520px">
<p>Olá, ${esc(primeiro)}!</p>
<p>${abre}</p>${passe && `\n<p>${passe}</p>`}
${links.map((l) => `<p><a href="${l.url}" style="display:inline-block;background:#0b4fe0;color:#fff;text-decoration:none;font-weight:bold;padding:14px 24px;border-radius:10px">${l.texto}</a></p>`).join("\n")}
<p style="font-size:14px;color:#5b6477">O link vale por 30 dias. Precisa corrigir alguma coisa? Fale com a gente no WhatsApp: <a href="https://wa.me/5594992112600">(94) 99211-2600</a>.</p>
<p style="font-size:13px;color:#5b6477">${desiste} <a href="${siteUrl()}/#termos">Termos de Uso</a></p>
<p>Boa sorte na sua vaga!<br>Currículo Rápido</p></div>`,
    attachments: docs.map((doc, i) => ({
      filename: nomeArquivo(nome, doc), content: pdfs[i], contentType: "application/pdf",
    })),
  });
}
