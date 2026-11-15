// POST /api/criar-pix  → cria o pedido e devolve o QR Code Pix. Não pede cadastro.
import crypto from "node:crypto";
import { MODELOS, cpfValido, limparDados, telefoneBR } from "./_lib/modelos.js";
import { criarPix } from "./_lib/mp.js";
import { salvarPedido } from "./_lib/redis.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ erro: "Método não permitido." });
  try {
    const b = req.body || {};
    const modelo = Number(b.modelo);
    if (!Number.isInteger(modelo) || !MODELOS[modelo]) return res.status(400).json({ erro: "Modelo inválido." });

    const dados = limparDados(b.dados);
    const email = dados.mail.trim();
    const whatsapp = telefoneBR(b.whatsapp);
    const cpf = String(b.cpf || "").replace(/\D/g, "");

    if (!dados.nome.trim()) return res.status(400).json({ erro: "Preencha seu nome completo." });
    if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ erro: "Informe um e-mail válido." });
    if (!whatsapp) return res.status(400).json({ erro: "Informe o WhatsApp com DDD." });
    if (!cpfValido(cpf)) return res.status(400).json({ erro: "CPF inválido." });
    if (b.aceite !== true) return res.status(400).json({ erro: "É preciso autorizar o envio pelo WhatsApp." });

    const id = crypto.randomBytes(12).toString("hex");
    const { preco, nome } = MODELOS[modelo];
    let pix;
    try {
      pix = await criarPix({ id, valor: preco, descricao: `Currículo Rápido - ${nome}`, email, nome: dados.nome, cpf });
    } catch {
      return res.status(502).json({ erro: "Não foi possível gerar o Pix agora. Confira o CPF e o e-mail e tente de novo." });
    }

    // O CPF não é guardado: foi só para o Mercado Pago.
    await salvarPedido({ id, modelo, dados, email, whatsapp, paymentId: pix.paymentId, criadoEm: Date.now() });
    return res.status(200).json({ id, valor: preco, qr_code: pix.qr_code, qr_base64: pix.qr_base64 });
  } catch (e) {
    console.error("criar-pix", e);
    return res.status(500).json({ erro: "Erro interno. Tente de novo em instantes." });
  }
}
