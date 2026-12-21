import { jsPDF } from "jspdf";

export async function downloadReport(format, name, brands, percent, rows) {
  const pdf = new jsPDF({ orientation: "landscape", unit: "pt", format: [960, 540] });
  const deck = format === "pptx" ? new (await import("pptxgenjs")).default() : null;
  if (deck) deck.layout = "LAYOUT_WIDE";
  const ink = "#111111", orange = "#FF6A3D", paper = "#F5F5F2";
  let slide, page = 0, y;

  // Use points for layout and convert to inches for PowerPoint.
  function line(text, top, size, color, bold = false) {
    if (deck) {
      slide.addText(text, {
        x: 48 / 72, y: top / 72, w: 12, h: size * 1.3 / 72,
        margin: 0, fontFace: "Arial", fontSize: size, bold,
        color: color.slice(1), valign: "top", fit: "shrink",
      });
    } else {
      pdf.setFont("helvetica", bold ? "bold" : "normal");
      pdf.setFontSize(size);
      pdf.setTextColor(color);
      pdf.text(text, 48, top + size);
    }
  }

  function wrap(text, size) {
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(size);
    return pdf.splitTextToSize(String(text).replaceAll("₹", "Rs. "), 824);
  }

  function start(title, dark = false) {
    const background = dark ? ink : paper;
    if (deck) {
      slide = deck.addSlide();
      slide.background = { color: background.slice(1) };
    } else {
      if (page) pdf.addPage();
      pdf.setFillColor(background);
      pdf.rect(0, 0, 960, 540, "F");
    }
    page++;
    line("COMPETITOR ANALYSIS   /   " + String(page).padStart(2, "0"), 32, 13, dark ? orange : "#B33D16", true);
    line(title, 66, 28, dark ? paper : ink, true);
    line("RESEARCH     /     " + percent + "% COMPLETE", 498, 11, dark ? paper : "#666666");
    y = 128;
  }

  start("Client research", true);
  let size = 52;
  while (size > 18 && wrap(name, size).length > 4) size -= 2;
  for (const part of wrap(name, size)) {
    line(part, y, size, paper, true);
    y += size * 1.25;
  }
  line(`${brands.length - 1} competitors   /   ${new Date().toLocaleDateString("en-GB")}`, 430, 19, orange);

  let section = "Businesses in this study";
  start(section);
  function block(value, heading = false) {
    const size = heading ? 17 : 15;
    for (const part of wrap(value, size)) {
      if (y + (heading ? 52 : 22) > 476) start(section);
      line(part, y, size, heading ? "#B33D16" : ink, heading);
      y += size + 7;
    }
    y += 5;
  }
  brands.forEach((brand, i) => block(brand.name + "  /  " + (i ? brand.type || "Competitor" : "Our client")));
  const findings = rows.filter((row) => String(row[5]).trim());
  if (!findings.length) block("No findings have been saved yet.");
  let previous;
  for (const [phase, checkpoint, business, status, field, value, source] of findings) {
    if (phase !== section) {
      section = phase;
      start(section);
    }
    const heading = checkpoint + "  /  " + business + "  /  " + status;
    const detail = field + "  ·  " + value;
    if (heading !== previous || y + 22 > 476) {
      if (previous && y > 128) y += 10;
      block(heading, true);
      previous = heading;
      if (source) block("Source  ·  " + source);
    }
    block(detail);
  }
  const file = name.replace(/[^\p{L}\p{N}-]+/gu, "_") + "_Competitor_Report." + format;
  if (deck) await deck.writeFile({ fileName: file });
  else pdf.save(file);
}
