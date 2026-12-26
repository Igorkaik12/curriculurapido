import { redis } from "./_lib/banco.js";
import { enviarEmail, temEmail } from "./_lib/email.js";
import { gerarPdfs } from "./_lib/pdf.js";
import { codigoValido, conferirPedido, documentos, mascararEmail } from "./_lib/pedidos.js";
import { enviarWhatsApp, temWhatsApp } from "./_lib/whatsapp.js";

// Envia a compra (currículo, carta ou os dois) por e-mail e WhatsApp depois do pagamento. Quem chama:
// 1) o Mercado Pago, quando o Pix cai (vale mesmo com o site fechado);
// 2) a página do cliente, assim que ela vê o pagamento.
// O pagamento é sempre conferido no Mercado Pago, e cada envio sai uma vez só.
export default async function handler(req, res) {
  const codigo = String(req.query?.pedido || "");
  if (!codigoValido(codigo)) return res.status(400).json({ erro: "Pedido inválido." });

  try {
    const pedido = await conferirPedido(codigo);
    if (!pedido?.pago) return res.status(200).json({ email: "aguardando", whatsapp: "aguardando" });

    const [email, whatsapp] = await Promise.all([
      temEmail()
        ? umaVez(`email:${codigo}`, async () => enviarEmail(codigo, pedido, await gerarPdfs(pedido, documentos(pedido))))
        : "desligado",
      temWhatsApp()
        ? umaVez(`whatsapp:${codigo}`, () => enviarWhatsApp(codigo, pedido))
        : "desligado",
    ]);

    // Resposta fora do 200 faz o Mercado Pago avisar de novo mais tarde, e o que faltou é reenviado.
    const estados = [email, whatsapp];
    const http = estados.includes("falhou") ? 502 : estados.includes("enviando") ? 409 : 200;
    return res.status(http).json({ email, whatsapp, para: mascararEmail(pedido.dados.mail.trim()) });
  } catch (e) {
    console.error("Falha na entrega:", e?.message);
    return res.status(502).json({ email: "falhou", whatsapp: "falhou" });
  }
}

// Reserva o envio no banco para que duas chamadas ao mesmo tempo não mandem em dobro.
async function umaVez(chave, enviar) {
  if ((await redis("SET", chave, "enviando", "NX", "EX", 90)) !== "OK") {
    return (await redis("GET", chave)) === "enviado" ? "enviado" : "enviando";
  }
  try {
    await enviar();
  } catch (e) {
    console.error(`Falha em ${chave.split(":")[0]}:`, e?.message);
    await redis("DEL", chave);
    return "falhou";
  }
  await redis("SET", chave, "enviado", "EX", 60 * 60 * 24 * 30);
  return "enviado";
}
