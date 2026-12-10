import { useCallback, useState } from "react";
import useProject from "../projects/useProject";
import useAxiosPrivate from "../../config/useAxiosPrivate";
import { handleError } from "../../utils/handleError";
import type { FilesIncludeParam } from "../../interfaces/models/File";
import { User } from "../../interfaces/models/User";
import { SublayError, toSublayError } from "../../errors/SublayError";

export interface MatchFacetRef {
  id: string;
  hotness: number;
}

export interface SampleContent {
  sourceType: "entity" | "comment" | "message";
  recordId: string;
  content: string;
  similarity: number;
}

export interface MatchedFacet {
  similarity: number;
  askerFacet?: MatchFacetRef;
  candidateFacet: MatchFacetRef;
  sampleContent?: SampleContent[];
}

export interface UserMatchResult {
  user: User;
  score: number;
  matchedFacets: MatchedFacet[];
}

export interface UseMatchUsersCommonProps {
  /** 1–50. Defaults to 20. */
  limit?: number;
  spaceId?: string;
  /** With a `spaceId`, also match users active anywhere in its subtree. */
  includeChildSpaces?: boolean;
  includeSampleContent?: boolean;
  /** Defaults to true. */
  excludeSelf?: boolean;
  /** `"files"` adds each user's `avatarFile` and `bannerFile` (`null` when none or without the files-images bundle). */
  include?: FilesIncludeParam;
}

/**
 * `passive` matches on the asker's own interests and takes no `query`;
 * `directed` matches on a free-text `query`, which it requires.
 */
export type UseMatchUsersProps = UseMatchUsersCommonProps &
  (
    | { mode: "passive"; query?: never }
    | { mode: "directed"; query: string }
  );

export interface UseMatchUsersValues {
  results: UserMatchResult[];
  loading: boolean;
  error: SublayError | null;
  match: (props: UseMatchUsersProps) => Promise<void>;
  reset: () => void;
}

export default function useMatchUsers(): UseMatchUsersValues {
  const { projectId } = useProject();
  const axios = useAxiosPrivate();

  const [results, setResults] = useState<UserMatchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<SublayError | null>(null);

  const match = useCallback(
    async ({
      mode,
      query,
      limit,
      spaceId,
      includeChildSpaces,
      includeSampleContent,
      excludeSelf,
      include,
    }: UseMatchUsersProps) => {
      if (!projectId) return;
      if (mode === "directed" && !query?.trim()) return;

      setLoading(true);
      setError(null);
      try {
        const response = await axios.post<{ results: UserMatchResult[] }>(
          `/${projectId}/match/users`,
          {
            mode,
            query,
            limit,
            spaceId,
            includeChildSpaces,
            includeSampleContent,
            excludeSelf,
            include,
          }
        );
        setResults(response.data.results);
      } catch (err) {
        handleError(err, "Failed to match users");
        setError(toSublayError(err));
      } finally {
        setLoading(false);
      }
    },
    [projectId, axios]
  );

  const reset = useCallback(() => {
    setResults([]);
    setError(null);
  }, []);

  return { results, loading, error, match, reset };
}
