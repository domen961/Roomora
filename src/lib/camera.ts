/** Longest side of a room photo: as large as the image model draws, so nothing is lost or wasted. */
export const ROOM_PHOTO_SIZE = 2560;

/** Opens the back camera at the highest resolution the phone offers, or any camera if that fails. */
export async function openCamera(): Promise<MediaStream> {
  const sizes = [{ width: 3840, height: 2160 }, { width: 1920, height: 1080 }];
  for (const { width, height } of sizes) {
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: width }, height: { ideal: height } },
      });
    } catch (err) {
      // Asking again would only show the same refusal.
      if ((err as { name?: string })?.name === "NotAllowedError") throw err;
    }
  }
  return navigator.mediaDevices.getUserMedia({ video: true });
}

/** The current camera picture as a JPEG. Call it before stopping the stream. */
export function takePhoto(video: HTMLVideoElement, maxSide = ROOM_PHOTO_SIZE): string {
  const w = video.videoWidth || 1280, h = video.videoHeight || 720;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.92);
}
