/* Image compression for uploads: scales the picture down to a normal viewing size
   (longest side MAX_SIDE px) and re-encodes as JPEG, lowering quality until it is under TARGET bytes. */

const DEFAULT_SIDE = 1600; // documents: text on an ID card stays readable
const DEFAULT_TARGET = 350 * 1024;

export async function compressImage(file: File, opts: { maxSide?: number; target?: number; transparent?: boolean } = {}): Promise<{ blob: Blob; width: number; height: number }> {
  const MAX_SIDE = opts.maxSide ?? DEFAULT_SIDE, TARGET = opts.target ?? DEFAULT_TARGET;
  if (!file.type.startsWith("image/")) throw new Error("Please choose an image file (JPG or PNG).");
  const img = await loadImage(file); // reads the size; the full picture is decoded only when drawn
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * scale)), height = Math.max(1, Math.round(img.naturalHeight * scale));
  // very large photos (50–100 MB, 100+ megapixels): let the browser decode straight to the small size,
  // which needs far less memory than decoding full size and scaling afterwards
  let src: CanvasImageSource = img;
  if (scale < 1 && typeof createImageBitmap === "function") {
    try { src = await createImageBitmap(file, { resizeWidth: width, resizeHeight: height, resizeQuality: "high" }); } catch { /* fall back to the <img> */ }
  }
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  if (!opts.transparent) { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, width, height); } // photos: transparent areas become white
  ctx.drawImage(src, 0, 0, width, height);
  if (src !== img && "close" in src) (src as ImageBitmap).close();
  // already small and needs no resizing → keep the original file
  if (scale === 1 && file.size <= TARGET && (file.type === "image/jpeg" || file.type === "image/png")) return { blob: file, width, height };
  // logos keep transparency (WebP, or PNG where WebP encoding is not available); photos become JPEG
  const mime = opts.transparent ? "image/webp" : "image/jpeg";
  let q = 0.85, blob = await toBlob(canvas, q, mime);
  while (blob.size > TARGET && q > 0.45) { q -= 0.1; blob = await toBlob(canvas, q, mime); }
  return { blob, width, height };
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("This image could not be read. Please use a JPG or PNG photo.")); };
    img.src = url;
  });
}
const toBlob = (c: HTMLCanvasElement, q: number, mime = "image/jpeg") =>
  new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("Image compression failed."))), mime, q));

export const fileSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** Compressed image as a data URL, for small pictures kept inside the main data (photo, product image, logo). */
export async function compressToDataUrl(file: File, opts: { maxSide: number; target: number; transparent?: boolean }): Promise<string> {
  const { blob } = await compressImage(file, opts);
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("The image could not be read."));
    r.readAsDataURL(blob);
  });
}

/** Customer profile photo: about 480 px, under ~60 KB. */
export const compressPhoto = (file: File) => compressToDataUrl(file, { maxSide: 480, target: 60 * 1024 });
/** Product picture: about 800 px, under ~120 KB. */
export const compressProductImage = (file: File) => compressToDataUrl(file, { maxSide: 800, target: 120 * 1024 });
/** Company logo: about 512 px, transparency kept, under ~80 KB. */
export const compressLogo = (file: File) => compressToDataUrl(file, { maxSide: 512, target: 80 * 1024, transparent: true });

export const TOO_BIG = 250 * 1024 * 1024;
export const TOO_BIG_MSG = "This file is larger than 250 MB – it does not look like a normal photo.";
