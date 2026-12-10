import React from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { UserSummary, useCommentSection } from "@sublay/react-native";
import UserAvatar from "~shared/react-native/user-avatar";
import { UserMentionSkeleton } from "~shared/react-native/skeleton";
import useUIState from "../../hooks/use-ui-state";
import { SECTION_PADDING_X } from "../comments-feed/comment-thread/single-comment/indentation-threading-lines";
import strings from "../../utils/strings";

interface MentionSuggestionsProps {
  isMentionActive: boolean;
  isLoadingMentions: boolean;
  mentionSuggestions: UserSummary[];
  handleMentionClick: (user: UserSummary) => void;
}

const MentionSuggestions: React.FC<MentionSuggestionsProps> = ({
  isMentionActive,
  isLoadingMentions,
  mentionSuggestions,
  handleMentionClick,
}) => {
  const { theme } = useUIState();
  const { callbacks } = useCommentSection();

  if (!isMentionActive) return null;

  return (
    // Part of the comment box, above the "Replying to" bar and the text field:
    // the box grows upward to hold the suggestions (at most 5)
    <View
      // 🎨 CUSTOMIZATION: Mention suggestions background
      className={`py-1 ${theme === 'dark' ? 'bg-neutral-800' : 'bg-white'}`}
      // Each row has 7px padding of its own: avatars line up with the comments
      style={{ paddingHorizontal: SECTION_PADDING_X - 7 }}
    >
      {isLoadingMentions ? (
        <View style={{ gap: 4 }}>
          {[1, 2, 3].map((item) => (
            <UserMentionSkeleton
              key={`loading-${item}`}
              theme={theme}
              avatarSize={32}
              gap={12}
              paddingVertical={8}
              paddingHorizontal={8}
            />
          ))}
        </View>
      ) : mentionSuggestions.length > 0 ? (
        <View style={{ gap: 4 }}>
          {mentionSuggestions.map((item) => (
            <TouchableOpacity
              key={item.id}
              // Dim only a little, so the pressed tint shows
              activeOpacity={0.6}
              onPress={() => {
                if (!item.username) {
                  callbacks?.userCantBeMentionedCallback?.();
                  return;
                }
                handleMentionClick(item);
              }}
              className={`flex-row items-center gap-3 p-2 rounded-lg ${
                theme === 'dark' ? 'active:bg-neutral-700' : 'active:bg-gray-50'
              }`}
            >
              <UserAvatar theme={theme} user={item} size={32} />
              <View className="flex-col gap-0.5">
                <Text
                  className={`text-sm font-medium ${
                    theme === 'dark' ? 'text-neutral-50' : 'text-gray-900'
                  }`}
                >
                  @{item.username}
                </Text>
                {item.name && (
                  <Text
                    className={`text-[13px] leading-[18px] font-normal ${
                      theme === 'dark' ? 'text-neutral-400' : 'text-gray-500'
                    }`}
                  >
                    {item.name}
                  </Text>
                )}
              </View>
            </TouchableOpacity>
          ))}
        </View>
      ) : (
        <View className="py-4 items-center justify-center">
          <Text
            className={`text-sm ${
              theme === 'dark' ? 'text-neutral-400' : 'text-gray-500'
            }`}
          >
            {strings.noUsersFound}
          </Text>
        </View>
      )}
    </View>
  );
};

export default MentionSuggestions;
