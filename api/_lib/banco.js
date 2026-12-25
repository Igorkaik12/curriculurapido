// Banco de dados (Upstash Redis). As duas chaves entram sozinhas quando o banco
// é ligado ao projeto na aba Storage da Vercel.
export const temBanco = () => Boolean(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);

export async function redis(...comando) {
  const r = await fetch(process.env.KV_REST_API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.KV_REST_API_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(comando),
  });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(`Redis: ${j.error || r.status}`);
  return j.result;
}
