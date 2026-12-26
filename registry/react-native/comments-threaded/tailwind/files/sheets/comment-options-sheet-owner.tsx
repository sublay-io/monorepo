import { View, Text, Pressable, Alert } from "react-native";
import { useCallback, useMemo } from "react";
import { useCommentSection } from "@sublay/react-native";
import TrashIcon from "~shared/react-native/trash-icon";
import BottomSheet, {
  BottomSheetBackdrop,
  BottomSheetBackdropProps,
  BottomSheetView,
} from "@gorhom/bottom-sheet";
import useUIState from "../../hooks/use-ui-state";
import strings from "../../utils/strings";

const CommentOptionsSheetOwner = () => {
  const { deleteComment } = useCommentSection();
  const {
    commentOptionsSheetOwnerRef,
    setOptionsComment,
    closeCommentOptionsSheetOwner,
    optionsComment,
    theme,
  } = useUIState();

  const snapPoints = useMemo(() => ["100%"], []);

  const handleDeleteComment = () => {
    Alert.alert(
      strings.deleteCommentTitle,
      strings.confirmDelete,
      [
        {
          text: strings.cancel,
          style: "cancel",
          onPress: () => {
            closeCommentOptionsSheetOwner?.();
          },
        },
        {
          text: strings.delete,
          style: "destructive",
          onPress: () => {
            deleteComment?.({ commentId: optionsComment!.id })?.catch(() => {
              // The delete failed: the comment is put back in the list.
            });
            closeCommentOptionsSheetOwner?.();
          },
        },
      ],
      { cancelable: false }
    );
  };

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        disappearsOnIndex={-1}
        appearsOnIndex={0}
      />
    ),
    []
  );

  return (
    <BottomSheet
      ref={commentOptionsSheetOwnerRef}
      index={-1}
      snapPoints={snapPoints}
      enablePanDownToClose
      backdropComponent={renderBackdrop}
      onChange={(state) => {
        if (state === -1) {
          setOptionsComment?.(null);
        }
      }}
      backgroundStyle={{
        backgroundColor: theme === 'dark' ? '#262626' : '#FFFFFF',
      }}
      handleIndicatorStyle={{
        backgroundColor: theme === 'dark' ? '#A3A3A3' : '#D1D5DB',
      }}
      handleComponent={() => (
        <View
          className={`px-8 py-4 flex-row border-b ${
            theme === 'dark' ? 'border-neutral-600' : 'border-gray-200'
          }`}
        >
          <Text
            className={`uppercase text-sm ${
              theme === 'dark' ? 'text-neutral-400' : 'text-gray-500'
            }`}
          >
            comment options
          </Text>
        </View>
      )}
    >
      <BottomSheetView className="p-4">
        <Pressable
          onPress={handleDeleteComment}
          className="flex-row items-center gap-4 p-3"
        >
          <TrashIcon
            size={20}
            color={theme === 'dark' ? '#F87171' : '#DC2626'}
          />
          <Text
            className={`text-base flex-1 ${
              theme === 'dark' ? 'text-red-400' : 'text-red-600'
            }`}
          >
            {strings.delete}
          </Text>
        </Pressable>
      </BottomSheetView>
    </BottomSheet>
  );
};

export default CommentOptionsSheetOwner;
