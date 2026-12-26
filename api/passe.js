import crypto from "node:crypto";
import { redis, temBanco } from "./_lib/banco.js";
import { enviarCodigo, temEmail } from "./_lib/email.js";
import {
  abrirSessao, apagarPerfil, dentroDoLimite, donoDe, fecharSessao, lerPasse, lerPerfil, salvarPerfil, sessao, sha,
} from "./_lib/passe.js";
import {
  codigoValido, conferirPedido, limparCarta, limparDados, mascararEmail, salvarPedido,
} from "./_lib/pedidos.js";

const MODELOS = 8;
const POR_DIA = 15;
const MIN = 60;

// Tudo do passe de 30 dias. O campo "acao" diz o que fazer.
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ erro: "Método não permitido." });
  if (!temBanco()) return res.status(503).json({ erro: "O passe está fora do ar. Tente mais tarde." });
  const corpo = req.body || {};
  const acao = Object.hasOwn(ACOES, corpo.acao) ? ACOES[corpo.acao] : null;
  if (!acao) return res.status(400).json({ erro: "Pedido inválido." });
  try {
    const [status, resposta] = await acao(corpo, req);
    return res.status(status).json(resposta);
  } catch (e) {
    console.error(`Passe (${corpo.acao}):`, e?.message);
    return res.status(500).json({ erro: "Não deu certo agora. Tente de novo em instantes." });
  }
}

const abrir = async (dono, passe) => ({
  token: await abrirSessao(dono, passe), ate: passe.ate, mail: mascararEmail(passe.mail), perfil: await lerPerfil(dono),
});

const comSessao = (fazer) => async (corpo) => {
  const s = await sessao(corpo.token);
  return s ? fazer(corpo, s) : [401, { erro: "Seu passe acabou ou a entrada venceu. Entre de novo com o seu e-mail." }];
};

const ACOES = {
  // Logo depois da compra. A chave só existe no aparelho de quem comprou: o link do PDF não abre o passe.
  async ativar({ pedido: codigo, chave, perfil }) {
    if (!codigoValido(String(codigo))) return [400, { erro: "Pedido inválido." }];
    const pedido = await conferirPedido(codigo);
    if (!pedido?.pago || !pedido.passe || pedido.chave !== sha(chave)) return [403, { erro: "Passe não encontrado." }];
    const dono = donoDe(pedido.dados.mail);
    const passe = await lerPasse(dono);
    if (!passe) return [403, { erro: "Este passe já acabou." }];
    if (perfil) await salvarPerfil(dono, passe, perfil);
    return [200, await abrir(dono, passe)];
  },

  // Manda o código de entrada. A resposta é igual com ou sem passe, para não revelar quem é cliente.
  async codigo({ mail }, req) {
    const ip = String(req.headers?.["x-forwarded-for"] || "").split(",")[0].trim();
    if (!(await dentroDoLimite(`limite:ip:${sha(ip)}`, 10, 10 * MIN))) {
      return [429, { erro: "Muitas tentativas. Espere 10 minutos." }];
    }
    if (!temEmail()) return [503, { erro: "O envio do código está fora do ar. Tente mais tarde." }];
    const dono = donoDe(mail);
    const passe = await lerPasse(dono);
    if (passe && (await redis("SET", `limite:codigo:${dono}`, "1", "NX", "EX", MIN)) === "OK") {
      const codigo = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
      await redis("SET", `codigo:${dono}`, sha(dono + codigo), "EX", 10 * MIN);
      await redis("DEL", `limite:entrar:${dono}`);
      await enviarCodigo(passe.mail, codigo);
    }
    return [200, { ok: true }];
  },

  async entrar({ mail, codigo }) {
    const dono = donoDe(mail);
    if (!(await dentroDoLimite(`limite:entrar:${dono}`, 5, 10 * MIN))) {
      return [429, { erro: "Muitas tentativas. Peça um código novo." }];
    }
    const certo = await redis("GET", `codigo:${dono}`);
    if (!certo || certo !== sha(dono + String(codigo || "").replace(/\D/g, ""))) {
      return [403, { erro: "Código errado ou vencido." }];
    }
    await redis("DEL", `codigo:${dono}`);
    const passe = await lerPasse(dono);
    if (!passe) return [403, { erro: "Este passe já acabou." }];
    return [200, await abrir(dono, passe)];
  },

  ver: comSessao(async (_, { dono, passe }) => [
    200, { ate: passe.ate, mail: mascararEmail(passe.mail), perfil: await lerPerfil(dono) },
  ]),

  salvar: comSessao(async ({ perfil }, { dono, passe }) => {
    await salvarPerfil(dono, passe, perfil);
    return [200, { ok: true }];
  }),

  // Cria um pedido já liberado. Daí em diante a entrega é a mesma de uma compra.
  gerar: comSessao(async ({ modelo, carta: c, dados: d, perfil }, { dono, passe }) => {
    const carta = c ? limparCarta(c) : null;
    if (c && !carta) return [400, { erro: "Confira a vaga e o texto da carta." }];
    const temModelo = Number.isInteger(modelo) && modelo >= 0 && modelo < MODELOS;
    if (!temModelo && !(modelo === null && carta)) return [400, { erro: "Modelo inválido." }];
    const dados = limparDados(d);
    if (!dados.nome.trim()) return [400, { erro: "Preencha seu nome completo." }];
    const dia = new Date().toISOString().slice(0, 10);
    if (!(await dentroDoLimite(`limite:gerar:${dono}:${dia}`, POR_DIA, 26 * 60 * MIN))) {
      return [429, { erro: `O passe faz até ${POR_DIA} PDFs por dia. Volte amanhã.` }];
    }
    if (perfil) await salvarPerfil(dono, passe, perfil);
    const id = crypto.randomUUID();
    await salvarPedido(id, { modelo, carta, preco: 0, dados, pago: true, entrega: passe.mail });
    return [200, { id }];
  }),

  apagar: comSessao(async (_, { dono }) => {
    await apagarPerfil(dono);
    return [200, { ok: true }];
  }),

  sair: async ({ token }) => {
    await fecharSessao(token);
    return [200, { ok: true }];
  },
};
