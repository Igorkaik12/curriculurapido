import crypto from "node:crypto";
import { redis } from "./banco.js";
import { FOTO, limparDados } from "./pedidos.js";

// Passe de 30 dias. Não renova sozinho. Para mudar o preço, altere aqui E no index.html (PPASSE).
export const PASSE = 19.99;
const DIA = 60 * 60 * 24;
const VALIDADE = 30 * DIA;
// Depois que o passe acaba, os dados ficam mais 30 dias, para a pessoa poder voltar.
const GUARDA = 30 * DIA;

export const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
export const donoDe = (mail) => sha(String(mail || "").trim().toLowerCase());
const agora = () => Math.floor(Date.now() / 1000);

export async function lerPasse(dono) {
  const bruto = await redis("GET", `passe:${dono}`);
  const p = bruto ? JSON.parse(bruto) : null;
  return p && p.ate > agora() ? p : null;
}

// Soma 30 dias ao passe do e-mail da compra. Cada pedido só vale uma vez.
export async function ativarPasse(codigo, pedido) {
  const feito = `passeok:${codigo}`;
  if ((await redis("SET", feito, "1", "NX", "EX", 90 * DIA)) !== "OK") return;
  try {
    const mail = pedido.dados.mail.trim();
    const dono = donoDe(mail);
    const ate = Math.max((await lerPasse(dono))?.ate || 0, agora()) + VALIDADE;
    await redis("SET", `passe:${dono}`, JSON.stringify({ mail, ate }), "EX", ate - agora() + GUARDA);
  } catch (e) {
    await redis("DEL", feito);
    throw e;
  }
}

export async function abrirSessao(dono, passe) {
  const token = crypto.randomBytes(32).toString("base64url");
  await redis("SET", `sessao:${sha(token)}`, dono, "EX", passe.ate - agora());
  return token;
}

// Devolve { dono, passe } se a entrada for válida e o passe estiver no prazo.
export async function sessao(token) {
  if (!/^[\w-]{43}$/.test(String(token || ""))) return null;
  const dono = await redis("GET", `sessao:${sha(token)}`);
  const passe = dono && (await lerPasse(dono));
  return passe ? { dono, passe } : null;
}

export const fecharSessao = (token) => redis("DEL", `sessao:${sha(token)}`);

// Conta usos num período. Devolve false quando passa do limite.
export async function dentroDoLimite(chave, limite, segundos) {
  const n = await redis("INCR", chave);
  if (n === 1) await redis("EXPIRE", chave, segundos);
  return n <= limite;
}

// O que a pessoa preencheu, para continuar em qualquer aparelho.
const texto = (v, max) => String(v ?? "").slice(0, max);
export function limparPerfil(p) {
  const { foto: _, ...c } = limparDados(p?.c);
  const foto = String(p?.foto || "");
  return {
    sel: Number.isInteger(p?.sel) ? p.sel : 1,
    c,
    foto: foto.length < 600_000 && FOTO.test(foto) ? foto : "",
    jobs: (Array.isArray(p?.jobs) ? p.jobs : []).slice(0, 15).map((j) => ({
      cargo: texto(j?.cargo, 120), emp: texto(j?.emp, 120), faz: texto(j?.faz, 1500),
      tipo: texto(j?.tipo, 20), ini: texto(j?.ini, 20), fi: texto(j?.fi, 20),
    })),
    ct: {
      prod: p?.ct?.prod === "carta" ? "carta" : "cv", comb: p?.ct?.comb === true,
      cm: [0, 1, 2].includes(p?.ct?.cm) ? p.ct.cm : 1, ctxMao: p?.ct?.ctxMao === true,
      quais: (Array.isArray(p?.ct?.quais) ? p.ct.quais : []).slice(0, 10).map((q) => texto(q, 30)),
      v: [0, 1, 2, 3].map((i) => texto(p?.ct?.v?.[i], i === 3 ? 1800 : 140)),
    },
  };
}

export const salvarPerfil = (dono, passe, perfil) =>
  redis("SET", `perfil:${dono}`, JSON.stringify(limparPerfil(perfil)), "EX", passe.ate - agora() + GUARDA);

export async function lerPerfil(dono) {
  const bruto = await redis("GET", `perfil:${dono}`);
  return bruto ? JSON.parse(bruto) : null;
}

export const apagarPerfil = (dono) => redis("DEL", `perfil:${dono}`);
