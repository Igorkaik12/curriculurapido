import { readFile } from "node:fs/promises";
import path from "node:path";
import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";

const FONTES = new Set(["fonts.googleapis.com", "fonts.gstatic.com"]);

// Monta os PDFs com os mesmos modelos do site: abre o index.html num navegador sem tela
// e usa as funções que já desenham a prévia, cv() e ct(). Devolve um PDF por documento pedido.
export async function gerarPdfs({ dados, modelo, carta }, docs) {
  const html = await readFile(path.join(process.cwd(), "index.html"), "utf8");
  const navegador = await puppeteer.launch({
    args: await puppeteer.defaultArgs({ args: chromium.args, headless: "shell" }),
    executablePath: await chromium.executablePath(),
    headless: "shell",
  });
  try {
    const pagina = await navegador.newPage();
    await pagina.setRequestInterception(true);
    pagina.on("request", (req) => {
      const url = new URL(req.url());
      const pode = url.protocol === "data:" || url.protocol === "about:" || FONTES.has(url.hostname);
      return pode ? req.continue() : req.abort();
    });
    await pagina.setContent(html, { waitUntil: "load", timeout: 20_000 });
    await pagina.emulateMediaType("print");
    const pdfs = [];
    for (const doc of docs) {
      const [d, n] = doc === "carta" ? [{ ...dados, foto: "", carta }, carta.m] : [dados, modelo];
      await pagina.evaluate(async (d, n, doc) => {
        document.title = `${doc === "carta" ? "Carta" : "Currículo"} - ${d.nome}`;
        document.body.innerHTML = `<div id="printarea">${doc === "carta" ? ct(d, n) : cv(d, n)}</div>`;
        await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
        await document.fonts.ready;
      }, d, n, doc);
      pdfs.push(Buffer.from(await pagina.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true })));
    }
    return pdfs;
  } finally {
    await navegador.close();
  }
}

export const gerarPdf = async (pedido) => (await gerarPdfs(pedido, ["curriculo"]))[0];
