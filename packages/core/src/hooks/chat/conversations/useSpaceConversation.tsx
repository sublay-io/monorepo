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

  // The id the space resolved to, tagged with the space it belongs to so a
  // spaceId change never shows the previous space's conversation.
  const [resolved, setResolved] = useState<{
    spaceId: string;
    conversationId: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);

  const conversationId =
    resolved && resolved.spaceId === spaceId ? resolved.conversationId : "";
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
        const response = await axios.get(
          `/${projectId}/spaces/${spaceId}/conversation`
        );
        const data = response.data as Conversation | null;
        if (cancelled) return;
        if (data) {
          dispatch(setConversation(data));
          setResolved({ spaceId, conversationId: data.id });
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
  }, [projectId, spaceId]); // eslint-disable-line react-hooks/exhaustive-deps

  return { conversation: conversationId ? conversation : null, loading };
}

export default useSpaceConversation;
