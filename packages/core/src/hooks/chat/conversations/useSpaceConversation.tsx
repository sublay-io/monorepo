import { useEffect, useState } from "react";
import { useSublayDispatch, useSublaySelector } from "../../../store/hooks";
import {
  selectConversation,
  setConversation,
} from "../../../store/slices/chatSlice";
import { Conversation } from "../../../interfaces/models/Conversation";
import useAxiosPrivate from "../../../config/useAxiosPrivate";
import useProject from "../../projects/useProject";
import { handleError } from "../../../utils/handleError";
import { useViewerKey } from "../../list/useViewerKey";

export interface UseSpaceConversationProps {
  spaceId: string;
}

export interface UseSpaceConversationValues {
  conversation: Conversation | null;
  loading: boolean;
}

/**
 * Resolves a space's conversation and reads it from the chat store, so live
 * updates (socket events, edits made through other hooks) show up here too.
 */
function useSpaceConversation({
  spaceId,
}: UseSpaceConversationProps): UseSpaceConversationValues {
  const dispatch = useSublayDispatch();
  const { projectId } = useProject();
  const axios = useAxiosPrivate();
  // Signing in, out or switching accounts clears the chat store: resolve the
  // conversation again for the new viewer.
  const viewerKey = useViewerKey();

  // The id the space resolved to, tagged with the space and viewer it belongs
  // to, so a spaceId or account change never shows a stale conversation.
  const [resolved, setResolved] = useState<{
    spaceId: string;
    viewerKey: string;
    conversationId: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);

  const conversationId =
    resolved && resolved.spaceId === spaceId && resolved.viewerKey === viewerKey
      ? resolved.conversationId
      : "";
  const conversation = useSublaySelector(selectConversation(conversationId));

  useEffect(() => {
    if (!projectId || !spaceId) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    const fetch = async () => {
      setLoading(true);
      try {
        // Always with files: the conversation's `avatarFile`.
        const response = await axios.get(
          `/${projectId}/spaces/${spaceId}/conversation`,
          { params: { include: "files" } }
        );
        const data = response.data as Conversation | null;
        if (cancelled) return;
        if (data) {
          dispatch(setConversation(data));
          setResolved({ spaceId, viewerKey, conversationId: data.id });
        } else {
          setResolved(null);
        }
      } catch (err) {
        if (!cancelled) handleError(err, "Failed to load space conversation");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetch();
    return () => {
      cancelled = true;
    };
  }, [projectId, spaceId, viewerKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return { conversation: conversationId ? conversation : null, loading };
}

export default useSpaceConversation;
