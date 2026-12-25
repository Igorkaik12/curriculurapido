// Só para teste na pré-visualização. Não vai para o site oficial.
import { redis } from "./_lib/banco.js";

export default async function handler(req, res) {
  if (process.env.VERCEL_ENV !== "preview") return res.status(404).end();
  if (req.method !== "POST") return res.status(200).send("teste");
  const codigo = "00000000-0000-4000-8000-000000000002";
  const mail = String(req.body?.mail || "");
  if (!mail) return res.status(400).json({ erro: "sem e-mail" });
  const dados = {
    nome: "Teste da Conceição", cid: "Parauapebas - PA", bai: "Centro", tel: "(94) 99999-9999",
    mail, obj: "Procuro uma oportunidade de trabalho em que eu possa aprender e colaborar com a equipe.",
    exp: "Atendente - Loja Central\n01/2022 a 12/2024\nAtendia os clientes\nOrganizava os produtos", lnk: "", ida: "22",
    cnh: "Categoria B", for: "Ensino Médio Completo\nEscola Estadual - 2021", cur: "Informática Básica\nSenac - 40h - 2023",
    hab: "Comunicação, Organização, Vendas", idi: "Português (nativo)", adc: "Disponibilidade de horário", foto: "",
  };
  await redis("SET", `pedido:${codigo}`, JSON.stringify({ pagamento: "0", modelo: 5, preco: 12.99, dados, pago: true }), "EX", 900);
  res.status(200).json({ ok: true });
}
