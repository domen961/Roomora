/** A product has one main photo and up to three extra angles, stored in that order. */
export const MAX_PHOTOS = 4;

/** File names in storage. Which photo is the main one is decided by the order in the database. */
export const PHOTO_FILES = ["perspective", "front", "angle_2", "angle_3"] as const;

/** Files an earlier version made with AI. They are guesses, not photos, so they are never used. */
export const OLD_TOP_VIEW_FILES = ["topdown", "topdown_front"] as const;

export const isOldTopView = (url: string) => /\/topdown(_front)?\.jpg/.test(url);

/**
 * Leaves out photos that are the same file as an earlier one. Products with a single photo used
 * to get a copy of it as their second photo.
 */
export async function withoutCopies(photos: string[]): Promise<string[]> {
  if (photos.length < 2) return photos;
  const contents = await Promise.all(photos.map(async (src) => {
    try {
      const res = await fetch(src);
      if (!res.ok) return src;
      const hash = await crypto.subtle.digest("SHA-256", await res.arrayBuffer());
      return Array.from(new Uint8Array(hash)).join();
    } catch {
      return src;   // can't be read, so it counts as a photo of its own
    }
  }));
  return photos.filter((_, i) => contents.indexOf(contents[i]) === i);
}
