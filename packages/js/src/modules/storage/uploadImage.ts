import { SublayHttpClient } from "../../core/client";
import { File as SublayFile } from "../../interfaces/File";
import { appendFields, appendFile } from "../../core/multipart";

export interface UploadImageProps {
  /** The image to upload, as a browser `File` or `Blob`. */
  file: Blob | File;
  /** Optional filename for the multipart part (defaults to the `File.name` or `"upload"`). */
  filename?: string;
  /**
   * The sub-folder the image goes in, under the project's base folder for
   * standalone images, e.g. ["avatars", "q1"] (sent as the top-level
   * `pathParts` field). Refused when the project's settings turn client
   * sub-folders off for these uploads.
   */
  pathParts?: string[];
  /** Stored on the file, with the server's `originalFilename`, `originalFormat` and `originalDimensions` alongside. */
  metadata?: Record<string, any>;
}

/**
 * `POST /storage/images`: processes an image into its variants and stores
 * it. How it's processed (variants, format, quality) is set per project in
 * the dashboard. Resolves with the File, its `image` included.
 */
export async function uploadImage(
  client: SublayHttpClient,
  data: UploadImageProps
): Promise<SublayFile> {
  const { file, filename, pathParts, metadata } = data;

  const formData = new FormData();
  // The server's multer config reads the file from the `file` field.
  appendFile(formData, "file", file, { filename });
  // The folder and the metadata go as their own JSON fields.
  appendFields(formData, { pathParts, metadata });

  const response = await client.projectInstance.post<SublayFile>(
    "/storage/images",
    formData
  );
  return response.data;
}
