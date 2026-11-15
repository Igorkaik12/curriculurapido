export default async function handler(req, res) {
  const id = String(req.query?.id || "");
  if (!/^\d+$/.test(id)) return res.status(400).json({ erro: "ID ausente ou inválido." });

  try {
    const r = await fetch(`https://api.mercadopago.com/v1/payments/${id}`, {
      headers: { Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}` },
    });
    const p = await r.json();
    if (!r.ok) {
      console.error("Status Mercado Pago:", r.status, p?.message);
      return res.status(200).json({ status: "pendente" });
    }
    if (p.status === "approved") {
      return res.status(200).json({ status: "entregue", codigo: id });
    }
    return res.status(200).json({ status: "pendente" });
  } catch (e) {
    console.error("Erro no status:", e?.message);
    return res.status(200).json({ status: "pendente" });
  }
}
