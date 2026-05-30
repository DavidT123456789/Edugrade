import JSZip from "jszip";

/**
 * Checks if a file is an ODT file (based on extension or MIME type)
 */
export const isOdtFile = (
  file?: { name?: string; mimeType?: string; data?: string } | null,
): boolean => {
  if (!file) return false;
  if (file.mimeType === "text/html" || file.mimeType === "text/plain") {
    return false;
  }
  if (file.name?.toLowerCase().endsWith(".odt")) {
    return true;
  }
  if (file.mimeType === "application/vnd.oasis.opendocument.text" || file.mimeType === "application/x-odt") {
    return true;
  }
  if (file.data) {
    const trimmed = file.data.trim();
    // If it starts with the ZIP magic header (UEsDB) but has an .odt filename
    if (trimmed.substring(0, 15).startsWith("UEsDB") && file.name?.toLowerCase().endsWith(".odt")) {
      return true;
    }
  }
  return false;
};

/**
 * Helper to decode basic XML entities and strip nested tags
 */
function decodeXmlEntities(str: string): string {
  if (!str) return "";
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    // Keep space inside table cells, lists or line feeds
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parses and extracts text, headers/footers, and HTML from ODT files
 */
export async function extractTextFromOdt(arrayBuffer: ArrayBuffer): Promise<{
  text: string;
  html: string;
  headersAndFooters: string;
}> {
  try {
    const zip = await JSZip.loadAsync(arrayBuffer);
    
    // 1. Parse styles.xml for headers and footers
    let stylesXmlText = "";
    if (zip.files["styles.xml"]) {
      stylesXmlText = await zip.files["styles.xml"].async("text");
    }

    let headersAndFooters = "";
    const headerFooterRegex = /<style:(header|footer)[^>]*>([\s\S]*?)<\/style:\1>/g;
    let hfMatch;
    while ((hfMatch = headerFooterRegex.exec(stylesXmlText)) !== null) {
      const innerContent = hfMatch[2];
      const pRegex = /<text:(p|h)[^>]*>([\s\S]*?)<\/text:\1>/g;
      let pMatch;
      while ((pMatch = pRegex.exec(innerContent)) !== null) {
        const decoded = decodeXmlEntities(pMatch[2]);
        if (decoded) {
          headersAndFooters += decoded + "\n";
        }
      }
    }
    headersAndFooters = headersAndFooters.trim();

    // 2. Parse content.xml for body text and HTML preview representation
    let contentXmlText = "";
    if (zip.files["content.xml"]) {
      contentXmlText = await zip.files["content.xml"].async("text");
    }

    let rawText = "";
    let htmlContent = "";

    // Parse elements under content.xml. We capture paragraphs, headings, lists, and tables.
    // In content.xml, the elements we care about:
    // - text:p -> paragraphs
    // - text:h -> headings
    // - text:list -> bullet or numbered lists
    // - table:table -> tables (for comprehensive ODT structure)
    const elementRegex = /<(text:(p|h|list)|table:table)[^>]*>([\s\S]*?)<\/\1>/g;
    let match;
    while ((match = elementRegex.exec(contentXmlText)) !== null) {
      const tagWithNs = match[1];
      const innerContent = match[3];

      if (tagWithNs === "text:p") {
        const decoded = decodeXmlEntities(innerContent);
        if (decoded) {
          rawText += decoded + "\n";
          htmlContent += `<p>${decoded}</p>\n`;
        }
      } else if (tagWithNs === "text:h") {
        const levelMatch = match[0].match(/text:outline-level="(\d+)"/);
        const level = levelMatch ? parseInt(levelMatch[1], 10) : 1;
        const hTag = level >= 1 && level <= 6 ? `h${level}` : "h1";
        const decoded = decodeXmlEntities(innerContent);
        if (decoded) {
          rawText += decoded + "\n";
          htmlContent += `<${hTag}>${decoded}</${hTag}>\n`;
        }
      } else if (tagWithNs === "text:list") {
        let listText = "";
        let listHtml = "<ul>\n";
        const itemRegex = /<text:list-item[^>]*>([\s\S]*?)<\/text:list-item>/g;
        let itemMatch;
        let hasItems = false;
        while ((itemMatch = itemRegex.exec(innerContent)) !== null) {
          const itemInner = itemMatch[1];
          const pRegex = /<text:p[^>]*>([\s\S]*?)<\/text:p>/g;
          let pMatch;
          let itemText = "";
          while ((pMatch = pRegex.exec(itemInner)) !== null) {
            itemText += decodeXmlEntities(pMatch[1]) + " ";
          }
          if (!itemText) {
            itemText = decodeXmlEntities(itemInner);
          }
          itemText = itemText.trim();
          if (itemText) {
            hasItems = true;
            listText += "- " + itemText + "\n";
            listHtml += `  <li>${itemText}</li>\n`;
          }
        }
        listHtml += "</ul>\n";
        if (hasItems) {
          rawText += listText;
          htmlContent += listHtml;
        }
      } else if (tagWithNs === "table:table") {
        let tableText = "";
        let tableHtml = "<table>\n";
        const rowRegex = /<table:table-row[^>]*>([\s\S]*?)<\/table:table-row>/g;
        let rowMatch;
        let hasRows = false;
        while ((rowMatch = rowRegex.exec(innerContent)) !== null) {
          hasRows = true;
          tableHtml += "  <tr>\n";
          const cellRegex = /<table:table-cell[^>]*>([\s\S]*?)<\/table:table-cell>/g;
          let cellMatch;
          while ((cellMatch = cellRegex.exec(rowMatch[1])) !== null) {
            const cellInner = cellMatch[1];
            // Extract paragraphs from cells
            const cellPRegex = /<text:p[^>]*>([\s\S]*?)<\/text:p>/g;
            let cellPMatch;
            let cellText = "";
            while ((cellPMatch = cellPRegex.exec(cellInner)) !== null) {
              cellText += decodeXmlEntities(cellPMatch[1]) + " ";
            }
            if (!cellText) {
              cellText = decodeXmlEntities(cellInner);
            }
            cellText = cellText.trim();
            tableText += cellText + "\t";
            tableHtml += `    <td>${cellText}</td>\n`;
          }
          tableText += "\n";
          tableHtml += "  </tr>\n";
        }
        tableHtml += "</table>\n";
        if (hasRows) {
          rawText += tableText;
          htmlContent += tableHtml;
        }
      }
    }

    if (!htmlContent.trim()) {
      htmlContent = "<p>[Aucun contenu textuel descriptif détecté dans le document ODT]</p>";
    }

    return {
      text: rawText.trim(),
      html: htmlContent.trim(),
      headersAndFooters,
    };
  } catch (error) {
    console.error("Failed to parse ODT file:", error);
    return {
      text: "",
      html: "<p>[Erreur de chargement ou de parsing du document ODT]</p>",
      headersAndFooters: "",
    };
  }
}
