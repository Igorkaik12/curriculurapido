import crypto from "node:crypto";

const MODELOS = [
  { nome: "Primeiro Emprego", preco: 5.99 },
  { nome: "Jovem Aprendiz", preco: 6.99 },
  { nome: "Corporativo", preco: 7.99 },
  { nome: "Criativo", preco: 8.49 },
  { nome: "Moderno", preco: 9.49 },
  { nome: "Primeiro Emprego Clássico", preco: 9.99 },
];

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ erro: "Método não permitido." });
  try {
    const { modelo, dados, cpf } = req.body || {};
    const item = MODELOS[Number(modelo)];
    if (!item) return res.status(400).json({ erro: "Modelo inválido." });

    const partes = String(dados?.nome || "Cliente").trim().split(/\s+/);
    const mpRes = await fetch("https://api.mercadopago.com/v1/payments", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}`,
        "Content-Type": "application/json",
        "X-Idempotency-Key": crypto.randomUUID(),
      },
      body: JSON.stringify({
        transaction_amount: item.preco,
        description: `Currículo Rápido - ${item.nome}`,
        payment_method_id: "pix",
        payer: {
          email: (dados?.mail || "cliente@email.com").trim(),
          first_name: partes[0],
          last_name: partes.slice(1).join(" ") || partes[0],
          identification: { type: "CPF", number: String(cpf || "").replace(/\D/g, "") },
        },
      }),
    });

    const mpData = await mpRes.json();
    if (!mpRes.ok) return res.status(502).json({ erro: "Erro ao gerar Pix no Mercado Pago." });

    const pix = mpData.point_of_interaction?.transaction_data;
    return res.status(200).json({
      id: String(mpData.id),
      valor: item.preco,
      qr_code: pix.qr_code,
      qr_base64: pix.qr_code_base64 || "",
    });
  } catch (e) {
    return res.status(500).json({ erro: "Erro no servidor." });
  }
}
