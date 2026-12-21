/** Copies the current WebGL frame into a JPEG, adding the digicam date stamp when needed. */
export async function captureFrame(stage: HTMLCanvasElement, opts: { dateStamp: boolean }): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = stage.width;
  c.height = stage.height;
  const g = c.getContext('2d')!;
  g.drawImage(stage, 0, 0);
  if (opts.dateStamp) {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const text = `'03 ${pad(now.getMonth() + 1)} ${pad(now.getDate())}  ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const size = Math.round(Math.min(c.width, c.height) * 0.045);
    g.font = `700 ${size}px "Galmuri11", monospace`;
    g.textAlign = 'right';
    g.textBaseline = 'bottom';
    g.shadowColor = 'rgba(255,120,20,0.9)';
    g.shadowBlur = size * 0.5;
    g.fillStyle = '#ffb347';
    g.fillText(text, c.width - size * 1.2, c.height - size * 4.2);
  }
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('capture failed'))), 'image/jpeg', 0.92));
}

export function fileName() {
  const n = new Date();
  const pad = (x: number) => String(x).padStart(2, '0');
  return `pikko-${n.getFullYear()}${pad(n.getMonth() + 1)}${pad(n.getDate())}-${pad(n.getHours())}${pad(n.getMinutes())}${pad(n.getSeconds())}.jpg`;
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function share(blob: Blob, name: string): Promise<boolean> {
  const file = new File([blob], name, { type: 'image/jpeg' });
  if (!navigator.canShare?.({ files: [file] })) return false;
  try {
    await navigator.share({ files: [file], title: '삐코캠' });
  } catch {
    // user closed the share sheet
  }
  return true;
}
