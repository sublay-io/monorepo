import { useCallback, useState } from "react";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import useProject from "../projects/useProject";
import type { File as SublayFile } from "../../interfaces/models/File";
import { SublayError } from "../../errors/SublayError";

// Type guard to detect browser File vs React Native file object
function isBrowserFile(file: UniversalFile): file is BrowserFile {
  return typeof File !== "undefined" && file instanceof File;
}

type BrowserFile = File;

interface RNFile {
  uri: string;
  name: string;
  type?: string;
}

type UniversalFile = BrowserFile | RNFile;

/**
 * What `uploadImage` takes besides the file. How the image is processed
 * (variants, format, quality) is set per project in the dashboard.
 */
export type UseUploadImageOptions = {
  /**
   * The sub-folder the image goes in, under the project's base folder for
   * standalone images (sent as the top-level `pathParts` field). Refused when
   * the project's settings turn client sub-folders off for these uploads.
   */
  pathParts?: string[];
  onProgress?: (progress: number) => void; // Callback for upload progress
  /** Stored on the file. */
  metadata?: Record<string, any>;
};

/** What `uploadImage` takes: the `file`, plus its {@link UseUploadImageOptions}. */
export type UploadImageProps = UseUploadImageOptions & {
  file: UniversalFile;
};

export interface UseUploadImageValues {
  uploadImage: (props: UploadImageProps) => Promise<SublayFile>;
  uploading: boolean;
  progress: number;
}

function useUploadImage(): UseUploadImageValues {
  const axios = useAxiosPrivate();
  const { projectId } = useProject();
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);

  const uploadImage = useCallback(
    async ({
      file,
      pathParts,
      onProgress,
      metadata,
    }: UploadImageProps): Promise<SublayFile> => {
      // Validate required inputs
      if (!projectId) {
        throw new SublayError("No projectId available.");
      }

      if (!file) {
        throw new SublayError("No file provided.");
      }
      if (pathParts !== undefined && !Array.isArray(pathParts)) {
        throw new SublayError("Invalid arguments. pathParts must be an array.");
      }

      setUploading(true);
      setProgress(0);

      try {
        const formData = new FormData();

        // Append file (handle both browser and React Native)
        if (isBrowserFile(file)) {
          formData.append("file", file, file.name);
        } else {
          formData.append("file", {
            uri: file.uri,
            type: file.type || "image/jpeg",
            name: file.name,
          } as any);
        }

        // The folder and `metadata` go as their own JSON fields.
        if (pathParts !== undefined) {
          formData.append("pathParts", JSON.stringify(pathParts));
        }
        if (metadata) {
          formData.append("metadata", JSON.stringify(metadata));
        }

        // Make request with progress tracking
        const response = await axios.post(
          `/${projectId}/storage/images`,
          formData,
          {
            headers: {
              "Content-Type": "multipart/form-data",
            },
            onUploadProgress: (progressEvent) => {
              if (progressEvent.total) {
                const percentCompleted = Math.round(
                  (progressEvent.loaded * 100) / progressEvent.total
                );
                setProgress(percentCompleted);
                onProgress?.(percentCompleted);
              }
            },
          }
        );

        return response.data as SublayFile;
      } finally {
        setUploading(false);
        setProgress(0);
      }
    },
    [projectId, axios]
  );

  return {
    uploadImage,
    uploading,
    progress,
  };
}

export default useUploadImage;
