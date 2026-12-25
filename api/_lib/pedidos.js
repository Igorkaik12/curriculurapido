import { redis } from "./banco.js";

const DIA = 60 * 60 * 24;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const codigoValido = (codigo) => UUID.test(codigo);

export const siteUrl = () =>
  `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || "curriculurapido.vercel.app"}`;

// Só entram os campos do formulário, com limite de tamanho.
// A foto só é aceita como imagem em base64, do jeito que o site gera.
const CAMPOS = {
  nome: 120, cid: 120, bai: 120, tel: 20, mail: 160, obj: 3000, exp: 8000, lnk: 200,
  ida: 3, cnh: 60, for: 4000, cur: 4000, hab: 2000, idi: 400, adc: 2000,
};
const FOTO = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export function limparDados(dados) {
  const limpo = {};
  for (const [campo, max] of Object.entries(CAMPOS)) {
    limpo[campo] = String(dados?.[campo] ?? "").slice(0, max);
  }
  const foto = String(dados?.foto || "");
  limpo.foto = foto.length < 600_000 && FOTO.test(foto) ? foto : "";
  return limpo;
}

export const salvarPedido = (codigo, pedido) =>
  redis("SET", `pedido:${codigo}`, JSON.stringify(pedido), "EX", pedido.pago ? 30 * DIA : 2 * DIA);

// Busca o pedido e, se ainda não estiver marcado como pago, confere no Mercado Pago.
export async function conferirPedido(codigo) {
  const bruto = await redis("GET", `pedido:${codigo}`);
  if (!bruto) return null;
  const pedido = JSON.parse(bruto);
  if (pedido.pago) return pedido;

  const r = await fetch(`https://api.mercadopago.com/v1/payments/${pedido.pagamento}`, {
    headers: { Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}` },
  });
  const p = await r.json();
  if (!r.ok) {
    console.error("Status Mercado Pago:", r.status, p?.message);
    return pedido;
  }
  const pago =
    p.status === "approved" &&
    p.external_reference === codigo &&
    Number(p.transaction_amount) >= pedido.preco;
  if (!pago) return pedido;

  pedido.pago = true;
  await salvarPedido(codigo, pedido);
  return pedido;
}

export const linkPdf = (codigo) => `${siteUrl()}/api/pdf?pedido=${codigo}`;

export function numeroWhatsApp(tel) {
  return `55${tel.replace(/\D/g, "")}`;
}

// Abre a conversa do cliente com a loja, com o link do PDF já escrito. Ele só toca em enviar.
const LOJA = "5594992112600";

export function linkWhatsApp(codigo) {
  const texto = `Oi! Comprei meu currículo no site Currículo Rápido. Meu PDF: ${linkPdf(codigo)}`;
  return `https://wa.me/${LOJA}?text=${encodeURIComponent(texto)}`;
}

export const mascararEmail = (mail) => mail.replace(/^(.{1,2})[^@]*(@.+)$/, "$1***$2");

export const nomeArquivo = (nome) =>
  `Curriculo ${nome.normalize("NFD").replace(/[^A-Za-z0-9 ]/g, "").replace(/\s+/g, " ").trim() || "Rapido"}.pdf`;
