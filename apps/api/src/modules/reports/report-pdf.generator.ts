import PDFDocument from 'pdfkit';

export interface ReportPdfInput {
  title: string;
  subtitle: string;
  generatedBy: string;
  generatedAtIso: string;
  filtersApplied: string[];
  summaryCards: Array<{ label: string; value: string }>;
  headers: string[];
  rows: Array<Array<string | number>>;
}

export async function generateReportPdfBuffer(input: ReportPdfInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: input.headers.length > 7 ? 'landscape' : 'portrait',
      margin: 34,
      bufferPages: true,
      info: {
        Title: `MAS Q TRADING — ${input.title}`,
        Author: 'MAS Q TRADING ERP',
        Subject: input.subtitle,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));

    const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const leftX = doc.page.margins.left;

    const drawHeaderBanner = () => {
      doc.save();
      doc.rect(leftX, 28, pageWidth, 48).fill('#0F172A');
      doc
        .fillColor('#F8FAFC')
        .font('Helvetica-Bold')
        .fontSize(13)
        .text('MAS Q TRADING — ANALYTICS & BI REPORT', leftX + 14, 38, { width: pageWidth * 0.68 });
      doc
        .fillColor('#94A3B8')
        .font('Helvetica')
        .fontSize(8.5)
        .text(input.subtitle, leftX + 14, 56, { width: pageWidth * 0.68 });
      doc
        .fillColor('#E2E8F0')
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .text(input.title, leftX + pageWidth * 0.65, 38, { width: pageWidth * 0.35 - 14, align: 'right' });
      doc
        .fillColor('#CBD5E1')
        .font('Helvetica')
        .fontSize(7.5)
        .text(`Generated: ${input.generatedAtIso.slice(0, 19).replace('T', ' ')} UTC`, leftX + pageWidth * 0.65, 55, {
          width: pageWidth * 0.35 - 14,
          align: 'right',
        });
      doc.restore();
    };

    drawHeaderBanner();
    let y = 86;

    // Metadata & Filter Strip
    doc
      .fillColor('#334155')
      .font('Helvetica')
      .fontSize(8)
      .text(
        `Exported by: ${input.generatedBy}  |  Filters: ${input.filtersApplied.join(' · ')}`,
        leftX,
        y,
        { width: pageWidth },
      );
    y = doc.y + 8;

    // Summary Cards
    if (input.summaryCards.length > 0) {
      const cardGap = 8;
      const cardCount = Math.min(4, input.summaryCards.length);
      const cardWidth = (pageWidth - cardGap * (cardCount - 1)) / cardCount;

      input.summaryCards.slice(0, 4).forEach((card, idx) => {
        const cx = leftX + idx * (cardWidth + cardGap);
        doc.save();
        doc.roundedRect(cx, y, cardWidth, 38, 4).fillAndStroke('#F8FAFC', '#CBD5E1');
        doc
          .fillColor('#64748B')
          .font('Helvetica-Bold')
          .fontSize(7)
          .text(card.label.toUpperCase(), cx + 8, y + 7, { width: cardWidth - 16, ellipsis: true });
        doc
          .fillColor('#0F172A')
          .font('Helvetica-Bold')
          .fontSize(10.5)
          .text(card.value, cx + 8, y + 19, { width: cardWidth - 16, ellipsis: true });
        doc.restore();
      });

      y += 48;
    }

    // Data Table
    const colCount = Math.max(1, input.headers.length);
    const colWidth = pageWidth / colCount;

    const drawTableHeader = (startY: number): number => {
      doc.save();
      doc.rect(leftX, startY, pageWidth, 22).fill('#1E293B');
      input.headers.forEach((h, idx) => {
        doc
          .fillColor('#F8FAFC')
          .font('Helvetica-Bold')
          .fontSize(7.5)
          .text(h, leftX + idx * colWidth + 4, startY + 7, {
            width: colWidth - 8,
            ellipsis: true,
            lineBreak: false,
          });
      });
      doc.restore();
      return startY + 22;
    };

    y = drawTableHeader(y);

    if (input.rows.length === 0) {
      doc
        .fillColor('#64748B')
        .font('Helvetica-Oblique')
        .fontSize(9)
        .text('No matching database records found for the selected filter criteria.', leftX + 6, y + 12, {
          width: pageWidth - 12,
        });
    } else {
      const bottomLimit = doc.page.height - doc.page.margins.bottom - 26;
      input.rows.forEach((row, rIdx) => {
        const rowHeight = 20;
        if (y + rowHeight > bottomLimit) {
          doc.addPage();
          y = drawTableHeader(doc.page.margins.top);
        }
        if (rIdx % 2 === 1) {
          doc.save();
          doc.rect(leftX, y, pageWidth, rowHeight).fill('#F8FAFC');
          doc.restore();
        }
        row.forEach((cell, cIdx) => {
          const textVal = cell === null || cell === undefined ? '' : String(cell);
          doc
            .fillColor('#0F172A')
            .font('Helvetica')
            .fontSize(7.2)
            .text(textVal, leftX + cIdx * colWidth + 4, y + 6, {
              width: colWidth - 8,
              ellipsis: true,
              lineBreak: false,
            });
        });
        doc
          .save()
          .moveTo(leftX, y + rowHeight)
          .lineTo(leftX + pageWidth, y + rowHeight)
          .lineWidth(0.4)
          .stroke('#E2E8F0')
          .restore();
        y += rowHeight;
      });
    }

    const pages = doc.bufferedPageRange();
    for (let i = 0; i < pages.count; i += 1) {
      doc.switchToPage(i);
      doc
        .fillColor('#64748B')
        .font('Helvetica')
        .fontSize(7.5)
        .text(
          `MAS Q TRADING Confidential Internal Report  ·  Page ${i + 1} of ${pages.count}`,
          leftX,
          doc.page.height - 24,
          { width: pageWidth, align: 'center' },
        );
    }

    doc.end();
  });
}
