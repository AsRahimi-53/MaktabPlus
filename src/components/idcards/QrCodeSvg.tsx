import React, { useMemo } from 'react';
import QRCode from 'qrcode';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  fgColor?: string;
  bgColor?: string;
  className?: string;
}

export const QR_QUIET_ZONE = 3;

export function getQrMatrix(value: string): { size: number; data: Uint8Array } | null {
  try {
    const qr = QRCode.create(value || 'MPID:1', { errorCorrectionLevel: 'L' });
    return {
      size: qr.modules.size,
      data: qr.modules.data,
    };
  } catch {
    return null;
  }
}

export function buildQrMergedRowPath(matrix: { size: number; data: Uint8Array }, quiet = QR_QUIET_ZONE): string {
  const parts: string[] = [];
  for (let row = 0; row < matrix.size; row += 1) {
    let runStart = -1;
    for (let col = 0; col <= matrix.size; col += 1) {
      const isDark = col < matrix.size && Boolean(matrix.data[row * matrix.size + col]);
      if (isDark && runStart === -1) {
        runStart = col;
      } else if (!isDark && runStart !== -1) {
        const runLen = col - runStart;
        parts.push(`M${runStart + quiet},${row + quiet}h${runLen}v1h-${runLen}z`);
        runStart = -1;
      }
    }
  }
  return parts.join('');
}

export function drawQrModulesOnCanvas(
  ctx: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  boxSize: number,
  fgColor = '#000000',
  bgColor = '#FFFFFF',
): void {
  const matrix = getQrMatrix(value);
  const tr = ctx.getTransform();
  const scaleX = Math.hypot(tr.a, tr.b) || 1;
  const scaleY = Math.hypot(tr.c, tr.d) || 1;
  const devX = Math.round(tr.a * x + tr.c * y + tr.e);
  const devY = Math.round(tr.b * x + tr.d * y + tr.f);
  const devSize = Math.max(16, Math.round(boxSize * Math.min(scaleX, scaleY)));

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = bgColor;
  ctx.fillRect(devX, devY, devSize, devSize);

  if (!matrix) {
    ctx.restore();
    return;
  }

  const quiet = QR_QUIET_ZONE;
  const total = matrix.size + quiet * 2;
  const cellPx = Math.max(1, Math.floor(devSize / total));
  const gridPx = total * cellPx;
  const originX = devX + Math.floor((devSize - gridPx) / 2);
  const originY = devY + Math.floor((devSize - gridPx) / 2);

  ctx.fillStyle = fgColor;
  for (let row = 0; row < matrix.size; row += 1) {
    let runStart = -1;
    for (let col = 0; col <= matrix.size; col += 1) {
      const isDark = col < matrix.size && Boolean(matrix.data[row * matrix.size + col]);
      if (isDark && runStart === -1) {
        runStart = col;
      } else if (!isDark && runStart !== -1) {
        const runLen = col - runStart;
        ctx.fillRect(
          originX + (runStart + quiet) * cellPx,
          originY + (row + quiet) * cellPx,
          runLen * cellPx,
          cellPx,
        );
        runStart = -1;
      }
    }
  }
  ctx.restore();
}

export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size = 60,
  fgColor = '#000000',
  bgColor = '#FFFFFF',
  className = '',
}) => {
  const matrix = useMemo(() => getQrMatrix(value), [value]);

  const pathData = useMemo(() => (matrix ? buildQrMergedRowPath(matrix, QR_QUIET_ZONE) : ''), [matrix]);

  if (!matrix) return null;

  const total = matrix.size + QR_QUIET_ZONE * 2;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox={`0 0 ${total} ${total}`}
      role="img"
      aria-label={`QR ${value}`}
      className={className}
      shapeRendering="crispEdges"
      style={{ display: 'block', imageRendering: 'pixelated' }}
    >
      <rect width={total} height={total} fill={bgColor} />
      <path d={pathData} fill={fgColor} />
    </svg>
  );
};
