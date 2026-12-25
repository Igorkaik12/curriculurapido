import { linkPdf, nomeArquivo, numeroWhatsApp } from "./pedidos.js";

// API oficial do WhatsApp (Meta). A mensagem usa o modelo "curriculo_pronto",
// aprovado no Gerenciador do WhatsApp: cabeçalho com documento e o nome em {{1}}.
export const temWhatsApp = () => Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_NUMERO_ID);

export async function enviarWhatsApp(codigo, pedido) {
  const { nome, tel } = pedido.dados;
  const r = await fetch(`https://graph.facebook.com/v25.0/${process.env.WHATSAPP_NUMERO_ID}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: numeroWhatsApp(tel),
      type: "template",
      template: {
        name: "curriculo_pronto",
        language: { code: "pt_BR" },
        components: [
          {
            type: "header",
            parameters: [{ type: "document", document: { link: linkPdf(codigo), filename: nomeArquivo(nome) } }],
          },
          { type: "body", parameters: [{ type: "text", text: nome.trim().split(/\s+/)[0] }] },
        ],
      },
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`WhatsApp ${r.status}: ${j.error?.code || ""} ${j.error?.message || ""}`);
}
