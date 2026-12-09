/** Papel térmico de 80 mm, com área útil de 72 mm. */
export const ESTILO_CUPOM_80MM = `
  .cupom {
    box-sizing: border-box;
    width: 80mm;
    margin: 0;
    padding: 4mm;
    background: #fff;
    color: #000;
    font-family: "Courier New", monospace;
    font-size: 10.25pt;
    line-height: 1.35;
    overflow-wrap: anywhere;
    print-color-adjust: exact;
    -webkit-print-color-adjust: exact;
  }
  .cupom *, .cupom *::before, .cupom *::after { box-sizing: border-box; }
  .cupom .centro { text-align: center; }
  .cupom .linha { border-top: 1px dashed #000; margin: 1.8mm 0; }
  .cupom .tipo-entrega {
    margin: 2mm 0;
    padding: 1.3mm 0.5mm;
    border-top: 2px solid #000;
    border-bottom: 2px solid #000;
    text-align: center;
    font-size: 13.25pt;
    break-inside: avoid;
  }
  .cupom .item, .cupom .total {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 2mm;
    margin: 1.5mm 0;
    break-inside: avoid;
  }
  .cupom .item > div:first-child, .cupom .total > :first-child { min-width: 0; flex: 1; }
  .cupom .valor, .cupom .total > :last-child { flex-shrink: 0; white-space: nowrap; }
  .cupom .texto { white-space: pre-wrap; margin: 1.5mm 0; }
  .cupom .grande { font-size: 12.5pt; }
`;

export function tamanhoPaginaCupom(alturaPixels: number) {
  if (!Number.isFinite(alturaPixels) || alturaPixels <= 0) {
    throw new Error("Não foi possível medir o cupom.");
  }
  // A unidade CSS px equivale a 1/96 de polegada. Reserve 2 mm para arredondamento.
  const alturaMilimetros = Math.max(40, Math.ceil(alturaPixels * 25.4 / 96) + 2);
  return `@page { size: 80mm ${alturaMilimetros}mm; margin: 0; }`;
}

export async function imprimirCupom80mm(elemento: HTMLElement, numero: string) {
  const cupom = elemento.querySelector(".cupom");
  if (!cupom) throw new Error("Cupom indisponível. Abra o pedido novamente.");

  const frame = document.createElement("iframe");
  frame.title = "Impressão de pedido em papel de 80 mm";
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, {
    position: "fixed", left: "-10000px", top: "0", width: "80mm", height: "1px", border: "0",
  });
  document.body.appendChild(frame);
  const limpar = () => frame.remove();
  try {
    const doc = frame.contentDocument;
    const janela = frame.contentWindow;
    if (!doc || !janela) throw new Error("O navegador não conseguiu abrir a impressão.");

    doc.open();
    doc.write("<!doctype html><html><head></head><body></body></html>");
    doc.close();
    doc.title = `Pedido ${numero}`;
    const estilo = doc.createElement("style");
    estilo.textContent = `
      html, body { margin: 0; padding: 0; width: 80mm; background: #fff; }
      ${ESTILO_CUPOM_80MM}
    `;
    const pagina = doc.createElement("style");
    doc.head.append(estilo, pagina);
    doc.body.append(doc.importNode(cupom, true));
    await doc.fonts.ready;
    const impresso = doc.querySelector<HTMLElement>(".cupom");
    if (!impresso) throw new Error("Não foi possível preparar o cupom.");
    pagina.textContent = tamanhoPaginaCupom(impresso.getBoundingClientRect().height);

    janela.addEventListener("afterprint", limpar, { once: true });
    // Alguns navegadores móveis não disparam afterprint.
    window.setTimeout(limpar, 60000);
    janela.focus();
    janela.print();
  } catch (erro) {
    limpar();
    throw erro;
  }
}
