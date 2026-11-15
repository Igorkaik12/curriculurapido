export default async function handler(req, res) {
  const { id } = req.query;
  if (!id) return res.status(400).json({ erro: "ID ausente." });

  try {
    const r = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}` },
    });
    const p = await r.json();
    if (p.status === "approved") {
      return res.status(200).json({ status: "entregue", codigo: id });
    }
    return res.status(200).json({ status: "pendente" });
  } catch (e) {
    return res.status(200).json({ status: "pendente" });
  }
}
