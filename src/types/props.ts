import type { ComponentType, ReactElement } from 'react';
import type { ScrollViewProps } from 'react-native';
import type { KeyboardChatScrollViewProps, KeyboardStickyViewProps } from 'react-native-keyboard-controller';
import type { Step, RenderedStep } from './steps';

export type ChatBotHandleEndPayload = {
  renderedSteps: RenderedStep[];
  steps: Record<string, RenderedStep>;
  values: unknown[];
};

export type ChatBotProps = {
  steps: Step[];
  placeholder?: string;
  botDelay?: number;
  userDelay?: number;
  customDelay?: number;
  headerComponent?: ReactElement;
  hideUserAvatar?: boolean;
  botAvatar?: string;
  userAvatar?: string;
  keyboardVerticalOffset?: number;
  animationMode?: 'none' | 'layout' | 'reanimated';
  showBotTyping?: boolean;
  minTypingMs?: number;
  maxTypingMs?: number;
  botMessageGapMs?: number;
  botBubbleColor?: string;
  userBubbleColor?: string;
  botFontColor?: string;
  userFontColor?: string;
  submitButtonContent?: string | ReactElement;
  handleEnd?: (payload: ChatBotHandleEndPayload) => void;

  // legacy style compatibility
  style?: object;
  bubbleStyle?: object;
  userBubbleStyle?: object;
  avatarStyle?: object;
  avatarWrapperStyle?: object;
  optionStyle?: object;
  optionElementStyle?: object;
  optionFontColor?: string;
  optionBubbleColor?: string;
  contentStyle?: object;
  customStyle?: object;
  footerStyle?: object;
  inputStyle?: object;
  submitButtonStyle?: object;
  scrollViewProps?: ScrollViewProps;
  keyboardChatScrollViewProps?: Omit<KeyboardChatScrollViewProps, 'children'>;
  keyboardStickyViewProps?: Omit<KeyboardStickyViewProps, 'children'>;
  ScrollViewComponent?: ComponentType<any>;
};
