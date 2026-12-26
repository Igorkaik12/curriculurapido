import { temEmail } from "./_lib/email.js";
import { codigoValido, conferirPedido, documentos, linkPdf, linkWhatsApp } from "./_lib/pedidos.js";
import { temWhatsApp } from "./_lib/whatsapp.js";

export default async function handler(req, res) {
  const id = String(req.query?.id || "");
  res.setHeader("Cache-Control", "no-store");
  try {
    if (codigoValido(id)) {
      const pedido = await conferirPedido(id);
      if (!pedido) return res.status(200).json({ status: "expirado" });
      if (!pedido.pago) return res.status(200).json({ status: "pendente" });
      return res.status(200).json({
        status: "pago", pdf: linkPdf(id), whatsapp: linkWhatsApp(id, pedido), envia: temEmail() || temWhatsApp(),
        ...(documentos(pedido).length > 1 && { carta: linkPdf(id, "carta") }),
      });
    }
    if (/^\d+$/.test(id)) return await statusAntigo(id, res);
    return res.status(400).json({ erro: "ID ausente ou inválido." });
  } catch (e) {
    console.error("Erro no status:", e?.message);
    return res.status(200).json({ status: "pendente" });
  }
}

// Pedido sem banco: só confirma o pagamento e libera o PDF na tela.
async function statusAntigo(id, res) {
  const r = await fetch(`https://api.mercadopago.com/v1/payments/${id}`, {
    headers: { Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}` },
  });
  const p = await r.json();
  if (!r.ok) console.error("Status Mercado Pago:", r.status, p?.message);
  if (r.ok && p.status === "approved") return res.status(200).json({ status: "entregue", codigo: id });
  return res.status(200).json({ status: "pendente" });
}
