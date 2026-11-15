// GET /api/status?id=...  → a página consulta a cada poucos segundos.
// Se o Pix já foi pago e o currículo ainda não saiu, esta chamada também faz a entrega.
import { verificarEEntregar } from "./_lib/entrega.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const id = String(req.query?.id || "");
    if (!/^[a-f0-9]{24}$/.test(id)) return res.status(400).json({ erro: "Pedido inválido." });
    const r = await verificarEEntregar(id);
    if (!r) return res.status(404).json({ erro: "Pedido não encontrado." });
    return res.status(200).json(r);
  } catch (e) {
    console.error("status", e);
    return res.status(500).json({ erro: "Erro ao consultar o pagamento." });
  }
}
