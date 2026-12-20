import { SublayHttpClient } from "../../core/client";
import { appendFile, appendFields } from "../../core/formData";
import { File } from "../../interfaces/File";

export interface UploadImageProps {
  file: Uint8Array | Blob;
  filename?: string;
  mimeType?: string;
  /**
   * The sub-folder the image goes in, under the project's base folder for
   * standalone images (sent as the top-level `pathParts` field). Refused when
   * the project's settings turn client sub-folders off for these uploads.
   */
  pathParts?: string[];
  /** Stored on the file, with the server's `originalFilename`, `originalFormat` and `originalDimensions` alongside. */
  metadata?: Record<string, any>;
  /**
   * The user the service key acts as, who owns the upload. Omit for an
   * app-owned file.
   */
  actingUserId?: string;
}

/**
 * `POST /storage/images`: processes an image into its variants and stores
 * it. How it's processed (variants, format, quality) is set per project in
 * the dashboard. Resolves with the File, its `image` included.
 */
export async function uploadImage(
  client: SublayHttpClient,
  data: UploadImageProps
): Promise<File> {
  const { file, filename, mimeType, pathParts, metadata, actingUserId } = data;

  const formData = new FormData();
  appendFile(formData, "file", file, filename, mimeType);
  // The folder and the metadata go as their own JSON fields.
  appendFields(formData, {
    pathParts,
    metadata,
    actingUserId,
  });

  const response = await client.projectInstance.post<File>(
    "/storage/images",
    formData
  );
  return response.data;
}
