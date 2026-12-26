import crypto from "node:crypto";
import { temBanco } from "./_lib/banco.js";
import { PASSE, sha } from "./_lib/passe.js";
import { limparCarta, limparDados, salvarPedido, siteUrl } from "./_lib/pedidos.js";

// Preço de cada modelo. A posição é o número do modelo no pedido: não mude a ordem, só some no fim.
// Para mudar um valor, altere aqui E também no index.html (lista T).
const MODELOS = [
  { nome: "Primeiro Emprego", preco: 8.99 },
  { nome: "Profissional", preco: 9.99 },
  { nome: "Corporativo", preco: 10.99 },
  { nome: "Criativo", preco: 11.99 },
  { nome: "Moderno", preco: 12.99 },
  { nome: "Currículo Premium", preco: 14.99 },
  { nome: "Básico", preco: 7.99 },
  { nome: "Criativo", preco: 11.99 },
];

// Carta de apresentação: sozinha, ou somada ao preço do currículo (combo).
// Para mudar, altere aqui E também no index.html (PCT e PCOMB).
const CARTA = 7.99;
const CARTA_JUNTO = 5;

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ erro: "Método não permitido." });
  try {
    const { modelo, carta: cartaRecebida, dados: recebidos, cpf, aceite, passe, chave } = req.body || {};
    const carta = cartaRecebida ? limparCarta(cartaRecebida) : null;
    if (cartaRecebida && !carta) return res.status(400).json({ erro: "Confira a vaga e o texto da carta." });

    // modelo null = só a carta. Currículo com carta = combo.
    const soCarta = modelo === null && carta !== null;
    const curriculo = Number.isInteger(modelo) ? MODELOS[modelo] : undefined;
    if (!soCarta && !curriculo) return res.status(400).json({ erro: "Modelo inválido." });
    // O passe precisa do banco e de uma chave que fica só no aparelho de quem compra.
    if (passe && !temBanco()) return res.status(503).json({ erro: "O passe está fora do ar. Escolha a compra única." });
    if (passe && !/^[\w-]{43}$/.test(String(chave || ""))) return res.status(400).json({ erro: "Pedido inválido." });
    const item = passe
      ? { nome: "Passe de 30 dias", preco: PASSE }
      : soCarta
      ? { nome: "Carta de apresentação", preco: CARTA }
      : {
          nome: carta ? `${curriculo.nome} + Carta` : curriculo.nome,
          preco: Math.round((curriculo.preco + (carta ? CARTA_JUNTO : 0)) * 100) / 100,
        };

    const cpfNum = String(cpf || "").replace(/\D/g, "");
    if (cpfNum.length !== 11) return res.status(400).json({ erro: "CPF inválido." });

    const dados = limparDados(recebidos);
    if (passe && !/^\S+@\S+\.\S+$/.test(dados.mail.trim())) return res.status(400).json({ erro: "Informe um e-mail válido." });
    const codigo = crypto.randomUUID();
    const partes = (dados.nome || "Cliente").trim().split(/\s+/);
    const mpRes = await fetch("https://api.mercadopago.com/v1/payments", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}`,
        "Content-Type": "application/json",
        "X-Idempotency-Key": codigo,
      },
      body: JSON.stringify({
        transaction_amount: item.preco,
        description: `Currículo Rápido - ${item.nome}`,
        payment_method_id: "pix",
        external_reference: codigo,
        // O Mercado Pago avisa aqui quando o Pix cai, mesmo que o cliente já tenha fechado o site.
        notification_url: `${siteUrl()}/api/entregar?pedido=${codigo}`,
        payer: {
          email: (dados.mail || "cliente@email.com").trim(),
          first_name: partes[0],
          last_name: partes.slice(1).join(" ") || partes[0],
          identification: { type: "CPF", number: cpfNum },
        },
      }),
    });

    const mpData = await mpRes.json();
    if (!mpRes.ok) {
      // Aparece na aba Logs da Vercel, para ajudar a achar o problema.
      console.error("Mercado Pago:", mpRes.status, mpData?.message, JSON.stringify(mpData?.cause));
      return res.status(502).json({ erro: "Erro ao gerar Pix no Mercado Pago." });
    }

    const pix = mpData.point_of_interaction?.transaction_data;
    if (!pix?.qr_code) {
      console.error("Mercado Pago respondeu sem QR Code. Status:", mpData?.status);
      return res.status(502).json({ erro: "O Mercado Pago não devolveu o QR Code. Tente de novo." });
    }

    // Sem banco (ou se ele falhar), a venda continua como antes: o cliente paga e
    // salva o PDF na própria tela. O id numérico do pagamento indica esse caso.
    let id = String(mpData.id);
    if (temBanco()) {
      try {
        await salvarPedido(codigo, {
          pagamento: id, modelo: soCarta ? null : modelo, carta, preco: item.preco, dados, pago: false,
          ...(passe && { passe: true, chave: sha(chave) }),
          // Prova de que o cliente aceitou os Termos, e quando.
          aceite: aceite === true ? new Date().toISOString() : null,
        });
        id = codigo;
      } catch (e) {
        console.error("Pedido não foi salvo:", e.message);
        // Sem o registro não dá para liberar o passe: melhor não cobrar.
        if (passe) return res.status(502).json({ erro: "Não consegui abrir o passe agora. Tente de novo." });
      }
    }

    return res.status(200).json({
      id,
      valor: item.preco,
      qr_code: pix.qr_code,
      qr_base64: pix.qr_code_base64 || "",
    });
  } catch (e) {
    console.error("Erro no servidor:", e?.message);
    return res.status(500).json({ erro: "Erro no servidor." });
  }
}
