// Saving generated images. Phone browsers can silently ignore <a download>
// on a data: URL, so the image is always handed over as a real file.

const isIOS =
  typeof navigator !== "undefined" &&
  (/iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

/** Synchronous on purpose: iOS only opens the share sheet directly from a tap. */
function dataUrlToFile(dataUrl: string, baseName: string): File {
  const comma  = dataUrl.indexOf(",");
  const mime   = /^data:([^;,]+)/.exec(dataUrl)?.[1] ?? "image/jpeg";
  const binary = atob(dataUrl.slice(comma + 1));
  const bytes  = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  return new File([bytes], `${baseName}.${ext}`, { type: mime });
}

function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Phones may ask before downloading, so keep the file available for a while
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function shareOrDownload(file: File, title?: string) {
  if (!navigator.canShare?.({ files: [file] })) { downloadFile(file); return; }
  try {
    await navigator.share({ files: [file], title });
  } catch (err) {
    // AbortError = the user closed the share sheet
    if (!(err instanceof DOMException && err.name === "AbortError")) downloadFile(file);
  }
}

/** Saves the image: share sheet ("Save Image") on iPhone/iPad, a download elsewhere. */
export async function saveImage(dataUrl: string, baseName: string) {
  const file = dataUrlToFile(dataUrl, baseName);
  if (isIOS) await shareOrDownload(file);
  else downloadFile(file);
}

/** Opens the share sheet, or downloads the image where sharing isn't available. */
export async function shareImage(dataUrl: string, baseName: string, title: string) {
  await shareOrDownload(dataUrlToFile(dataUrl, baseName), title);
}
