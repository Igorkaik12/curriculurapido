import { gerarPdfs } from "./_lib/pdf.js";
import { codigoValido, conferirPedido, documentos, nomeArquivo } from "./_lib/pedidos.js";

// Abre ou baixa o PDF de um pedido pago. No combo, &doc=carta traz a carta.
export default async function handler(req, res) {
  const codigo = String(req.query?.pedido || "");
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  const aviso = (n, texto) =>
    res.status(n).setHeader("Content-Type", "text/plain; charset=utf-8").send(texto);

  if (!codigoValido(codigo)) return aviso(400, "Link inválido.");
  try {
    const pedido = await conferirPedido(codigo);
    if (!pedido) return aviso(404, "Este link venceu. Fale com a gente no WhatsApp (94) 99211-2600.");
    if (!pedido.pago) return aviso(402, "O pagamento ainda não foi confirmado. Tente de novo em instantes.");

    const docs = documentos(pedido);
    const doc = docs.includes(req.query.doc) ? req.query.doc : docs[0];
    const [pdf] = await gerarPdfs(pedido, [doc]);
    const modo = req.query.baixar ? "attachment" : "inline";
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `${modo}; filename="${nomeArquivo(pedido.dados.nome, doc)}"`);
    return res.status(200).send(pdf);
  } catch (e) {
    console.error("Falha ao gerar o PDF:", e?.message);
    return aviso(500, "Não consegui gerar o PDF agora. Tente de novo ou fale no WhatsApp (94) 99211-2600.");
  }
}
