/**
 * An image slot upload (`avatarFile`, `bannerFile`, `coverFile`). How the
 * image is processed (variants, format, quality) is set per project in the
 * dashboard, so only the file is sent.
 */
export interface ImageSlotUpload {
  file: Blob | File;
}
