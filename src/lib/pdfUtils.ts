import * as pdfjsLib from 'pdfjs-dist';

// Configure the worker explicitly using a CDN to avoid Vite bundler issues with dynamic worker imports
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version || '5.6.205'}/build/pdf.worker.min.mjs`;

export async function extractTextFromPdf(pdfBase64: string): Promise<string> {
  const req = await fetch(`data:application/pdf;base64,${pdfBase64}`);
  const arrayBuffer = await req.arrayBuffer();

  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const numPages = pdf.numPages;
  let fullText = "";

  for (let i = 1; i <= numPages; i++) {
    const page = await pdf.getPage(i);
    const textContent = await page.getTextContent();
    const items = textContent.items as any[];

    // Sort items visually by position.
    // In PDF coordinates, (0,0) is bottom-left, so:
    // - Y (transform[5]) represents height. Higher values are at the top of the page.
    // - X (transform[4]) represents horizontal position. Smaller values are on the left.
    // Group items that are roughly on the same vertical height (Y) to form lines.
    const lines: { [key: number]: any[] } = {};
    const yTolerance = 5; // Tolerance threshold in PDF units to consider items on the same line

    items.forEach((item) => {
      if (!item.str || item.str.trim() === '') return;
      
      const y = item.transform ? item.transform[5] : 0;
      const x = item.transform ? item.transform[4] : 0;

      // Find an existing line where y is close to our current item's y coordinate
      const foundLineKey = Object.keys(lines)
        .map(Number)
        .find((lineY) => Math.abs(lineY - y) < yTolerance);

      if (foundLineKey !== undefined) {
        lines[foundLineKey].push({ item, x });
      } else {
        lines[y] = [{ item, x }];
      }
    });

    // Sort lines from top (highest Y) to bottom (lowest Y)
    const sortedYKeys = Object.keys(lines)
      .map(Number)
      .sort((a, b) => b - a);

    let pageText = "";
    for (const yKey of sortedYKeys) {
      // Sort items within the same line from left (lowest X) to right (highest X)
      const lineSorted = lines[yKey].sort((a, b) => a.x - b.x);
      const lineText = lineSorted.map((itemObj) => itemObj.item.str).join(" ");
      if (lineText.trim()) {
        pageText += lineText + "\n";
      }
    }

    fullText += pageText + "\n";
  }

  return fullText.trim();
}

export async function convertPdfToBase64Images(pdfBase64: string, onPageConverted?: (pageB64: string) => void): Promise<string[]> {
  const req = await fetch(`data:application/pdf;base64,${pdfBase64}`);
  const arrayBuffer = await req.arrayBuffer();

  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const numPages = pdf.numPages;
  const images: string[] = [];

  for (let i = 1; i <= numPages; i++) {
    const page = await pdf.getPage(i);
    // Set scale to 2.0 to ensure text is legible for OCR, balance quality vs file size
    const viewport = page.getViewport({ scale: 2.0 });

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) continue;

    canvas.height = viewport.height;
    canvas.width = viewport.width;

    await page.render({
      canvasContext: context,
      viewport: viewport,
      // @ts-ignore
      canvas: canvas
    }).promise;

    // Convert to base64 jpeg to save bandwidth (0.80 quality)
    const dataUrl = canvas.toDataURL('image/jpeg', 0.80);
    // Remove "data:image/jpeg;base64," prefix
    const base64 = dataUrl.split(',')[1];
    images.push(base64);
    if (onPageConverted) {
      onPageConverted(base64);
    }
  }

  return images;
}
