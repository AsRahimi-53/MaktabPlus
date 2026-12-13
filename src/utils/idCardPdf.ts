import { jsPDF } from 'jspdf';
import { drawQrModulesOnCanvas } from '../components/idcards/QrCodeSvg';
import {
  ID_CARD_THEMES,
  paginateIdCardsForPrint,
  type IdCardTemplateOptions,
  type StudentIdCardRecord,
} from '../logic/idCard';

export interface IdCardPdfLabels {
  cardSubtitleSchool: string;
  cardSubtitleMadrasa: string;
  yearLabel: string;
  fatherLabel: string;
  classLabel: string;
  phoneLabel: string;
  birthLabel: string;
  idLabel: string;
  issuedLabel: string;
  expiryLabel: string;
  backPolicyTitle: string;
  defaultBackPolicy: string;
  signatureLabel: string;
  pageHeader: string;
}

function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (!text) return '';
  if (ctx.measureText(text).width <= maxW) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxW) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

function drawCutGuides(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  ctx.save();
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 0.7;
  ctx.setLineDash([3, 3]);
  ctx.strokeRect(x - 3, y - 3, w + 6, h + 6);
  ctx.restore();
}

function drawFrontCard(
  ctx: CanvasRenderingContext2D,
  card: StudentIdCardRecord,
  photoImg: HTMLImageElement | null,
  options: IdCardTemplateOptions,
  labels: IdCardPdfLabels,
  dir: 'rtl' | 'ltr',
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const palette = ID_CARD_THEMES[options.theme];
  const fontStack = "'Vazirmatn', 'Plus Jakarta Sans', system-ui, sans-serif";
  const isRtl = dir === 'rtl';
  const isPortrait = options.orientation === 'portrait';
  const subtitle =
    options.schoolMotto.trim() ||
    (card.institutionType === 'Madrasa' ? labels.cardSubtitleMadrasa : labels.cardSubtitleSchool);

  ctx.save();
  roundRectPath(ctx, x, y, w, h, 9);
  ctx.clip();

  // Base white card
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(x, y, w, h);

  // Header gradient band
  const headerH = isPortrait ? 38 : 34;
  const grad = ctx.createLinearGradient(x, y, x + w, y + headerH);
  grad.addColorStop(0, palette.primaryDarkHex);
  grad.addColorStop(1, palette.primaryHex);
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, headerH);

  ctx.direction = dir;
  const pad = 10;
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 10px ${fontStack}`;
  ctx.textAlign = isRtl ? 'right' : 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(
    fitText(ctx, card.schoolName, w - 68),
    isRtl ? x + w - pad : x + pad,
    y + 7,
  );

  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = `500 7.5px ${fontStack}`;
  ctx.fillText(
    fitText(ctx, subtitle, w - 68),
    isRtl ? x + w - pad : x + pad,
    y + 20,
  );

  // Year top opposite
  ctx.textAlign = isRtl ? 'left' : 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = `500 7px ${fontStack}`;
  ctx.fillText(labels.yearLabel, isRtl ? x + pad : x + w - pad, y + 7);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 9px ${fontStack}`;
  ctx.fillText(card.academicYearName, isRtl ? x + pad : x + w - pad, y + 17);

  // Footer band
  const footerH = 19;
  const footerY = y + h - footerH;
  ctx.fillStyle = palette.tintBgHex;
  ctx.fillRect(x, footerY, w, footerH);
  ctx.strokeStyle = palette.borderHex;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(x, footerY);
  ctx.lineTo(x + w, footerY);
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = `500 7.5px ${fontStack}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = isRtl ? 'right' : 'left';
  ctx.fillText(`${labels.issuedLabel}: ${card.issueDate}`, isRtl ? x + w - pad : x + pad, footerY + footerH / 2);

  ctx.fillStyle = palette.primaryDarkHex;
  ctx.font = `700 7.5px ${fontStack}`;
  ctx.textAlign = isRtl ? 'left' : 'right';
  ctx.fillText(`${labels.expiryLabel}: ${card.expiryDate}`, isRtl ? x + pad : x + w - pad, footerY + footerH / 2);

  const initials =
    `${card.firstName.trim().charAt(0) || ''}${card.fatherName.trim().charAt(0) || ''}`.trim() || 'S';

  if (isPortrait) {
    const centerX = x + w / 2;
    ctx.fillStyle = palette.primaryHex;
    ctx.font = `700 8.5px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(
      card.institutionType === 'Madrasa' ? labels.cardSubtitleMadrasa : labels.cardSubtitleSchool,
      centerX,
      y + headerH + 7,
    );

    const photoW = 68;
    const photoH = 82;
    const photoX = centerX - photoW / 2;
    const photoY = y + headerH + 22;
    drawPhotoBox(ctx, photoImg, initials, palette.primaryHex, photoX, photoY, photoW, photoH, fontStack);

    ctx.fillStyle = '#0F172A';
    ctx.font = `700 11px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.fillText(fitText(ctx, card.firstName, w - 20), centerX, photoY + photoH + 7);

    let nextY = photoY + photoH + 23;
    if (options.showFatherName) {
      ctx.fillStyle = '#475569';
      ctx.font = `500 8.5px ${fontStack}`;
      ctx.fillText(
        fitText(ctx, `${labels.fatherLabel}: ${card.fatherName || '—'}`, w - 20),
        centerX,
        nextY,
      );
      nextY += 15;
    }

    const rows: [string, string][] = [
      [labels.idLabel, card.studentCode],
      [labels.classLabel, card.classLabel],
    ];
    if (options.showPhone) rows.push([labels.phoneLabel, card.emergencyPhone]);
    if (options.showBirthDate && card.birthDate) rows.push([labels.birthLabel, card.birthDate]);

    const boxX = x + 10;
    const boxW = w - 20;
    const boxH = rows.length * 14 + 8;
    ctx.fillStyle = '#F8FAFC';
    roundRectPath(ctx, boxX, nextY, boxW, boxH, 6);
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 0.7;
    ctx.stroke();

    rows.forEach(([k, v], idx) => {
      const ry = nextY + 6 + idx * 14;
      ctx.font = `500 8px ${fontStack}`;
      ctx.fillStyle = '#64748B';
      ctx.textAlign = isRtl ? 'right' : 'left';
      ctx.fillText(k, isRtl ? boxX + boxW - 7 : boxX + 7, ry);
      ctx.font = `700 8px ${fontStack}`;
      ctx.fillStyle = '#0F172A';
      ctx.textAlign = isRtl ? 'left' : 'right';
      ctx.fillText(fitText(ctx, v, boxW * 0.55), isRtl ? boxX + 7 : boxX + boxW - 7, ry);
    });

    if (options.showQrCode) {
      const qrSize = 52;
      const qrX = isRtl ? x + 12 : x + w - 12 - qrSize;
      const qrY = footerY - qrSize - 5;
      drawQrModulesOnCanvas(ctx, card.qrPayload, qrX, qrY, qrSize);
      ctx.strokeStyle = palette.borderHex;
      ctx.lineWidth = 0.7;
      ctx.strokeRect(qrX, qrY, qrSize, qrSize);

      ctx.fillStyle = '#475569';
      ctx.font = `600 7.5px ${fontStack}`;
      ctx.textAlign = isRtl ? 'right' : 'left';
      ctx.fillText(card.schoolCode, isRtl ? x + w - 12 : x + 12, qrY + 14);
    }
  } else {
    // Landscape Front
    const photoW = 62;
    const photoH = 76;
    const photoX = isRtl ? x + w - pad - photoW : x + pad;
    const photoY = y + headerH + 14;
    drawPhotoBox(ctx, photoImg, initials, palette.primaryHex, photoX, photoY, photoW, photoH, fontStack);

    ctx.fillStyle = palette.primaryHex;
    ctx.font = `700 8px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(fitText(ctx, card.studentCode, photoW + 10), photoX + photoW / 2, photoY + photoH + 5);

    const qrSize = options.showQrCode ? 62 : 0;
    const qrX = isRtl ? x + pad : x + w - pad - qrSize;
    const qrY = footerY - qrSize - 8;
    if (options.showQrCode) {
      drawQrModulesOnCanvas(ctx, card.qrPayload, qrX, qrY, qrSize);
      ctx.strokeStyle = palette.borderHex;
      ctx.lineWidth = 0.8;
      ctx.strokeRect(qrX, qrY, qrSize, qrSize);
    }

    const textLeft = isRtl ? (options.showQrCode ? qrX + qrSize + 10 : x + pad) : photoX + photoW + 10;
    const textRight = isRtl ? photoX - 10 : (options.showQrCode ? qrX - 10 : x + w - pad);
    const textW = Math.max(80, textRight - textLeft);
    const anchorX = isRtl ? textRight : textLeft;

    ctx.textAlign = isRtl ? 'right' : 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 11.5px ${fontStack}`;
    ctx.fillText(fitText(ctx, card.firstName, textW), anchorX, y + headerH + 13);

    let lineY = y + headerH + 30;
    if (options.showFatherName) {
      ctx.fillStyle = '#475569';
      ctx.font = `500 8.5px ${fontStack}`;
      ctx.fillText(
        fitText(ctx, `${labels.fatherLabel}: ${card.fatherName || '—'}`, textW),
        anchorX,
        lineY,
      );
      lineY += 16;
    }

    const fields: [string, string][] = [[labels.classLabel, card.classLabel]];
    if (options.showPhone) fields.push([labels.phoneLabel, card.emergencyPhone]);
    if (options.showBirthDate && card.birthDate) fields.push([labels.birthLabel, card.birthDate]);

    fields.forEach(([k, v]) => {
      ctx.fillStyle = '#64748B';
      ctx.font = `500 8px ${fontStack}`;
      ctx.textAlign = isRtl ? 'right' : 'left';
      ctx.fillText(k, isRtl ? textRight : textLeft, lineY);

      ctx.fillStyle = '#0F172A';
      ctx.font = `700 8px ${fontStack}`;
      ctx.textAlign = isRtl ? 'left' : 'right';
      ctx.fillText(fitText(ctx, v, textW * 0.62), isRtl ? textLeft : textRight, lineY);

      ctx.strokeStyle = '#F1F5F9';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(textLeft, lineY + 12);
      ctx.lineTo(textRight, lineY + 12);
      ctx.stroke();

      lineY += 16;
    });
  }

  ctx.restore();

  // Card border
  ctx.save();
  roundRectPath(ctx, x, y, w, h, 9);
  ctx.strokeStyle = palette.borderHex;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
}

function drawBackCard(
  ctx: CanvasRenderingContext2D,
  card: StudentIdCardRecord,
  options: IdCardTemplateOptions,
  labels: IdCardPdfLabels,
  dir: 'rtl' | 'ltr',
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const palette = ID_CARD_THEMES[options.theme];
  const fontStack = "'Vazirmatn', 'Plus Jakarta Sans', system-ui, sans-serif";
  const isRtl = dir === 'rtl';
  const isPortrait = options.orientation === 'portrait';
  const pad = 10;

  ctx.save();
  roundRectPath(ctx, x, y, w, h, 9);
  ctx.clip();

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(x, y, w, h);

  const headerH = 26;
  const grad = ctx.createLinearGradient(x, y, x + w, y + headerH);
  grad.addColorStop(0, palette.primaryDarkHex);
  grad.addColorStop(1, palette.primaryHex);
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, headerH);

  ctx.direction = dir;
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 9px ${fontStack}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = isRtl ? 'right' : 'left';
  ctx.fillText(fitText(ctx, card.schoolName, w - 70), isRtl ? x + w - pad : x + pad, y + headerH / 2);

  ctx.font = `600 8px ${fontStack}`;
  ctx.textAlign = isRtl ? 'left' : 'right';
  ctx.fillText(card.schoolCode, isRtl ? x + pad : x + w - pad, y + headerH / 2);

  const footerH = 18;
  const footerY = y + h - footerH;
  ctx.fillStyle = palette.tintBgHex;
  ctx.fillRect(x, footerY, w, footerH);
  ctx.strokeStyle = palette.borderHex;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(x, footerY);
  ctx.lineTo(x + w, footerY);
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = `600 7.5px ${fontStack}`;
  ctx.textAlign = isRtl ? 'right' : 'left';
  ctx.fillText(card.studentCode, isRtl ? x + w - pad : x + pad, footerY + footerH / 2);
  ctx.textAlign = isRtl ? 'left' : 'right';
  ctx.fillText(`${labels.expiryLabel}: ${card.expiryDate}`, isRtl ? x + pad : x + w - pad, footerY + footerH / 2);

  // Back policy text (wrapped)
  ctx.textBaseline = 'top';
  ctx.textAlign = isRtl ? 'right' : 'left';
  ctx.fillStyle = '#334155';
  ctx.font = `700 8.5px ${fontStack}`;
  ctx.fillText(labels.backPolicyTitle, isRtl ? x + w - pad : x + pad, y + headerH + 10);

  const policy = options.backNotice.trim() || labels.defaultBackPolicy;
  ctx.fillStyle = '#475569';
  ctx.font = `400 7.8px ${fontStack}`;
  const words = policy.split(/\s+/);
  let line = '';
  let py = y + headerH + 24;
  const maxTextW = w - pad * 2;
  let lineCount = 0;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxTextW && line) {
      ctx.fillText(line, isRtl ? x + w - pad : x + pad, py);
      py += 11;
      lineCount += 1;
      line = word;
      if (lineCount >= 3) break;
    } else {
      line = test;
    }
  }
  if (line && lineCount < 3) {
    ctx.fillText(fitText(ctx, line, maxTextW), isRtl ? x + w - pad : x + pad, py);
  }

  const qrSize = isPortrait ? 76 : 62;
  if (options.showQrCode) {
    const qrX = isPortrait ? x + w / 2 - qrSize / 2 : isRtl ? x + pad : x + w - pad - qrSize;
    const qrY = isPortrait ? footerY - qrSize - 38 : footerY - qrSize - 8;
    drawQrModulesOnCanvas(ctx, card.qrPayload, qrX, qrY, qrSize);
    ctx.strokeStyle = palette.borderHex;
    ctx.lineWidth = 0.8;
    ctx.strokeRect(qrX, qrY, qrSize, qrSize);
  }

  const phoneText = options.schoolPhone.trim() || card.emergencyPhone || '—';
  ctx.fillStyle = '#0F172A';
  ctx.font = `600 8px ${fontStack}`;
  ctx.textAlign = isRtl ? 'right' : 'left';
  ctx.fillText(
    `${labels.phoneLabel}: ${phoneText}`,
    isRtl ? x + w - pad : x + pad,
    footerY - 34,
  );
  ctx.fillStyle = '#64748B';
  ctx.font = `500 7.5px ${fontStack}`;
  ctx.fillText(labels.signatureLabel, isRtl ? x + w - pad : x + pad, footerY - 18);

  ctx.restore();

  ctx.save();
  roundRectPath(ctx, x, y, w, h, 9);
  ctx.strokeStyle = palette.borderHex;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
}

function drawPhotoBox(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  initials: string,
  borderColor: string,
  x: number,
  y: number,
  w: number,
  h: number,
  fontStack: string,
): void {
  ctx.save();
  roundRectPath(ctx, x, y, w, h, 7);
  ctx.clip();
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(x, y, w, h);

  if (img && img.naturalWidth > 0) {
    const ratio = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const dw = img.naturalWidth * ratio;
    const dh = img.naturalHeight * ratio;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = borderColor;
    ctx.font = `700 18px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, x + w / 2, y + h / 2);
  }
  ctx.restore();

  ctx.save();
  roundRectPath(ctx, x, y, w, h, 7);
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
}

export async function exportIdCardsToPdf(params: {
  cards: StudentIdCardRecord[];
  options: IdCardTemplateOptions;
  labels: IdCardPdfLabels;
  dir: 'rtl' | 'ltr';
  filename: string;
}): Promise<void> {
  const { cards, options, labels, dir, filename } = params;
  if (cards.length === 0) return;

  // Load any student photos upfront
  const photoMap = new Map<string, HTMLImageElement | null>();
  await Promise.all(
    cards.map(async (c) => {
      photoMap.set(c.studentId, await loadHtmlImage(c.photoPath));
    }),
  );

  const pageW = 794;
  const pageH = 1122;
  const isPortrait = options.orientation === 'portrait';

  // Physical CR-80 ratios scaled onto A4 794x1122
  const cardW = isPortrait ? 204 : 324;
  const cardH = isPortrait ? 324 : 204;

  const cols = options.includeBackSide ? (isPortrait ? 1 : 2) : isPortrait ? 3 : 2;
  const cardsPerPage = options.includeBackSide ? (isPortrait ? 3 : 4) : isPortrait ? 9 : 8;
  const pages = paginateIdCardsForPrint(cards, cardsPerPage);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });
  const pdfW = doc.internal.pageSize.getWidth();
  const pdfH = doc.internal.pageSize.getHeight();
  const fontStack = "'Vazirmatn', 'Plus Jakarta Sans', system-ui, sans-serif";

  pages.forEach((pageCards, pageIdx) => {
    const canvas = document.createElement('canvas');
    const scale = 4;
    canvas.width = pageW * scale;
    canvas.height = pageH * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(scale, scale);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, pageW, pageH);

    // Subtle sheet header
    ctx.direction = dir;
    ctx.fillStyle = '#475569';
    ctx.font = `600 9.5px ${fontStack}`;
    ctx.textAlign = dir === 'rtl' ? 'right' : 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(
      `${labels.pageHeader} · ${cards[0]?.schoolName || ''}`,
      dir === 'rtl' ? pageW - 44 : 44,
      20,
    );
    ctx.textAlign = dir === 'rtl' ? 'left' : 'right';
    ctx.fillText(`${pageIdx + 1} / ${pages.length}`, dir === 'rtl' ? 44 : pageW - 44, 20);

    const gapX = 24;
    const gapY = 22;
    const visualCols = options.includeBackSide ? 2 : cols;
    const totalGridW = visualCols * cardW + (visualCols - 1) * gapX;
    const startX = (pageW - totalGridW) / 2;
    const startY = 48;

    if (options.includeBackSide) {
      pageCards.forEach((card, idx) => {
        const y = startY + idx * (cardH + gapY);
        const frontX = startX;
        const backX = startX + cardW + gapX;
        drawCutGuides(ctx, frontX, y, cardW, cardH);
        drawFrontCard(ctx, card, photoMap.get(card.studentId) || null, options, labels, dir, frontX, y, cardW, cardH);

        drawCutGuides(ctx, backX, y, cardW, cardH);
        drawBackCard(ctx, card, options, labels, dir, backX, y, cardW, cardH);
      });
    } else {
      pageCards.forEach((card, idx) => {
        const col = idx % visualCols;
        const row = Math.floor(idx / visualCols);
        const x = startX + col * (cardW + gapX);
        const y = startY + row * (cardH + gapY);
        drawCutGuides(ctx, x, y, cardW, cardH);
        drawFrontCard(ctx, card, photoMap.get(card.studentId) || null, options, labels, dir, x, y, cardW, cardH);
      });
    }

    const imgData = canvas.toDataURL('image/png');
    if (pageIdx > 0) doc.addPage();
    doc.addImage(imgData, 'PNG', 0, 0, pdfW, pdfH, undefined, 'FAST');
  });

  const finalName = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  doc.save(finalName);
}
