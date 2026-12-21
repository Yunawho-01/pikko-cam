/** Copies the current WebGL frame into a JPEG. Call right after rendering, in the same task. */
export async function captureFrame(stage: HTMLCanvasElement): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = stage.width;
  c.height = stage.height;
  c.getContext('2d')!.drawImage(stage, 0, 0);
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
