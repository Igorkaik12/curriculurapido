import { redis } from "./_lib/banco.js";
import { enviarEmail, temEmail } from "./_lib/email.js";
import { gerarPdf } from "./_lib/pdf.js";
import { codigoValido, conferirPedido, mascararEmail } from "./_lib/pedidos.js";

// Envia o currículo por e-mail depois do pagamento. Quem chama:
// 1) o Mercado Pago, quando o Pix cai (vale mesmo com o site fechado);
// 2) a página do cliente, assim que ela vê o pagamento.
// O pagamento é sempre conferido no Mercado Pago, e o e-mail sai uma vez só.
export default async function handler(req, res) {
  const codigo = String(req.query?.pedido || "");
  if (!codigoValido(codigo)) return res.status(400).json({ erro: "Pedido inválido." });

  const chave = `email:${codigo}`;
  let reservado = false;
  try {
    const pedido = await conferirPedido(codigo);
    if (!pedido?.pago) return res.status(200).json({ email: "aguardando" });
    if (!temEmail()) return res.status(200).json({ email: "desligado" });

    const para = mascararEmail(pedido.dados.mail.trim());
    reservado = (await redis("SET", chave, "enviando", "NX", "EX", 90)) === "OK";
    if (!reservado) {
      const enviado = (await redis("GET", chave)) === "enviado";
      // 409 faz o Mercado Pago tentar de novo mais tarde, caso o envio em andamento falhe.
      return res.status(enviado ? 200 : 409).json({ email: enviado ? "enviado" : "enviando", para });
    }

    await enviarEmail(codigo, pedido, await gerarPdf(pedido));
    reservado = false; // já saiu: um erro daqui para baixo não pode liberar um segundo envio
    await redis("SET", chave, "enviado", "EX", 60 * 60 * 24 * 30);
    return res.status(200).json({ email: "enviado", para });
  } catch (e) {
    console.error("Falha na entrega:", e?.message);
    if (reservado) await redis("DEL", chave).catch(() => {});
    return res.status(502).json({ email: "falhou" });
  }
}
