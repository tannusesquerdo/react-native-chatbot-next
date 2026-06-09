import React, { cloneElement, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutAnimation, Platform, StyleSheet, UIManager, View } from 'react-native';
import { KeyboardChatScrollView, KeyboardStickyView } from 'react-native-keyboard-controller';
import type { ChatBotProps } from './types/props';
import type { RenderedStep, Step, StepId } from './types/steps';
import { Bubble } from './components/Bubble';
import { InputBar } from './components/InputBar';
import { Options } from './components/Options';
import { AnimatedMessage } from './components/AnimatedMessage';
import { TypingBubble } from './components/TypingBubble';
import { createStepMap, isCustomStep, isOptionsStep, isTextStep, isUpdateStep, isUserStep, stepKey } from './engine/stepResolver';
import { nextStepId } from './engine/triggerResolver';
import { resolveStepDelay } from './engine/delayResolver';
import { applyUpdateStep, createEndPayload, toRenderedMap } from './engine/runtimeState';
import { shouldRenderCustomStep } from './engine/customStepRules';

type ScrollHandle = {
  scrollToEnd: (options?: { animated?: boolean }) => void;
};

function toRendered(step: Step, steps: Record<string, RenderedStep>, previousValue?: unknown): RenderedStep {
  if (isTextStep(step)) {
    const message = typeof step.message === 'function' ? step.message({ previousValue, steps }) : step.message;
    return { id: step.id, message, metadata: step.metadata };
  }

  if (isUserStep(step)) return { id: step.id, user: true, metadata: step.metadata };
  if (isOptionsStep(step)) return { id: step.id, options: step.options, metadata: step.metadata };
  if (isCustomStep(step)) return { id: step.id, component: step.component, metadata: step.metadata };

  return { id: step.id, metadata: step.metadata };
}

export default function ChatBot(props: ChatBotProps) {
  const {
    steps,
    style,
    headerComponent,
    handleEnd,
    placeholder,
    bubbleStyle,
    userBubbleStyle,
    avatarStyle,
    avatarWrapperStyle,
    botAvatar,
    userAvatar,
    hideUserAvatar,
    botBubbleColor,
    userBubbleColor,
    botFontColor,
    userFontColor,
    contentStyle,
    customStyle,
    optionStyle,
    optionElementStyle,
    optionFontColor,
    optionBubbleColor,
    footerStyle,
    inputStyle,
    submitButtonContent,
    submitButtonStyle,
    scrollViewProps,
    keyboardChatScrollViewProps,
    keyboardStickyViewProps,
    ScrollViewComponent = KeyboardChatScrollView,
    keyboardVerticalOffset = 0,
    animationMode = 'layout',
    showBotTyping = true,
    minTypingMs = 350,
    maxTypingMs = 1400,
    botMessageGapMs = 120,
    botDelay = 1000,
    userDelay = 1000,
    customDelay = 1000,
  } = props;

  const stepMap = useMemo(() => createStepMap(steps), [steps]);
  const firstStepId = steps[0]?.id;

  const [renderedSteps, setRenderedSteps] = useState<RenderedStep[]>(() => {
    if (firstStepId === undefined) return [];
    const first = stepMap[stepKey(firstStepId)];
    return first ? [toRendered(first, {})] : [];
  });
  const [values, setValues] = useState<unknown[]>([]);

  const renderedRef = useRef<RenderedStep[]>(renderedSteps);
  const valuesRef = useRef<unknown[]>(values);

  const renderedById = useMemo(() => toRenderedMap(renderedSteps), [renderedSteps]);
  const scrollRef = useRef<ScrollHandle | null>(null);
  const currentStep = useMemo(() => {
    for (let i = renderedSteps.length - 1; i >= 0; i -= 1) {
      const resolved = stepMap[stepKey(renderedSteps[i].id)];
      if (resolved) return resolved;
    }
    return undefined;
  }, [renderedSteps, stepMap]);

  useEffect(() => {
    renderedRef.current = renderedSteps;
  }, [renderedSteps]);

  useEffect(() => {
    valuesRef.current = values;
  }, [values]);

  const finish = (finalRendered: RenderedStep[], finalValues: unknown[]) => {
    handleEnd?.(createEndPayload(finalRendered, finalValues));
  };

  const animateNext = () => {
    if (animationMode !== 'layout') return;
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
  };

  const appendRendered = (entry: RenderedStep) => {
    const merged = [...renderedRef.current, entry];
    animateNext();
    renderedRef.current = merged;
    setRenderedSteps(merged);
    return merged;
  };

  const replaceRendered = (nextRendered: RenderedStep[]) => {
    animateNext();
    renderedRef.current = nextRendered;
    setRenderedSteps(nextRendered);
    return nextRendered;
  };

  const goTo = (id: StepId | undefined, value?: unknown, state?: { rendered: RenderedStep[]; values: unknown[] }) => {
    const baseRendered = state?.rendered ?? renderedRef.current;
    const baseValues = state?.values ?? valuesRef.current;
    const baseMap = toRenderedMap(baseRendered);

    if (id === undefined) {
      finish(baseRendered, baseValues);
      return;
    }

    const next = stepMap[stepKey(id)];
    if (!next) return;

    if (isUpdateStep(next)) {
      const updated = applyUpdateStep(baseRendered, next.update);
      replaceRendered(updated);
      goTo(nextStepId(next, { value, steps: toRenderedMap(updated) }), value, { rendered: updated, values: baseValues });
      return;
    }

    const rendered = toRendered(next, baseMap, value);
    const delay = resolveStepDelay(next, { botDelay, userDelay, customDelay });

    const isBotText = isTextStep(next);
    const shouldShowTyping = showBotTyping && isBotText && delay > 0;
    const typingId = shouldShowTyping ? `${String(next.id)}-typing-${Date.now()}` : null;
    const withTyping = shouldShowTyping ? [...baseRendered, { id: typingId!, typing: true } as RenderedStep] : baseRendered;

    const targetTypingMs = Math.max(minTypingMs, Math.min(maxTypingMs, delay));
    const revealDelay = shouldShowTyping ? targetTypingMs : delay;

    if (shouldShowTyping) {
      animateNext();
      renderedRef.current = withTyping;
      setRenderedSteps(withTyping);
    }

    setTimeout(() => {
      const withoutTyping = shouldShowTyping ? withTyping.filter((s) => String(s.id) !== String(typingId)) : withTyping;
      const merged = [...withoutTyping, rendered];
      animateNext();
      renderedRef.current = merged;
      setRenderedSteps(merged);

      const nextId = nextStepId(next, { value, steps: toRenderedMap(merged) });

      if (isUserStep(next) || isOptionsStep(next)) return;

      if (isCustomStep(next) && next.waitAction) return;

      if (next.end || nextId === undefined) {
        finish(merged, baseValues);
        return;
      }

      if (isBotText && botMessageGapMs > 0) {
        setTimeout(() => goTo(nextId, value, { rendered: merged, values: baseValues }), botMessageGapMs);
      } else {
        goTo(nextId, value, { rendered: merged, values: baseValues });
      }
    }, revealDelay);
  };

  const handleUserSubmit = (input: string) => {
    if (!currentStep || !isUserStep(currentStep)) return;

    const validation = currentStep.validator?.(input);
    if (validation !== undefined && validation !== true) {
      if (typeof validation === 'string') {
        appendRendered({ id: `${String(currentStep.id)}-validation`, message: validation });
      }
      return;
    }

    const nextValues = [...valuesRef.current, input];
    valuesRef.current = nextValues;
    setValues(nextValues);

    const currentId = String(currentStep.id);
    const withUserValue = renderedRef.current.map((entry) => (String(entry.id) === currentId ? { ...entry, value: input } : entry));
    renderedRef.current = withUserValue;
    setRenderedSteps(withUserValue);

    const userEcho: RenderedStep = { id: `${currentStep.id}-value`, message: input, value: input };
    const merged = [...withUserValue, userEcho];
    animateNext();
    renderedRef.current = merged;
    setRenderedSteps(merged);

    const nextId = nextStepId(currentStep, { value: input, steps: toRenderedMap(merged) });
    goTo(nextId, input, { rendered: merged, values: nextValues });
  };

  const handleOptionSelect = (value: unknown, trigger: StepId, label: string) => {
    if (!currentStep || !isOptionsStep(currentStep)) return;

    const nextValues = [...valuesRef.current, value];
    valuesRef.current = nextValues;
    setValues(nextValues);

    const optionsStepId = String(currentStep.id);
    const withSelected = renderedRef.current.map((entry) =>
      String(entry.id) === optionsStepId ? { ...entry, value, metadata: { ...(entry.metadata ?? {}), selectedLabel: label } } : entry,
    );

    const userEcho: RenderedStep = { id: `${optionsStepId}-value`, message: label, value };
    const merged = [...withSelected, userEcho];
    animateNext();
    renderedRef.current = merged;
    setRenderedSteps(merged);

    goTo(trigger, value, { rendered: merged, values: nextValues });
  };

  const triggerNextStep = ({ value, trigger }: { value?: unknown; trigger?: StepId } = {}) => {
    const nextValues = value !== undefined ? [...valuesRef.current, value] : valuesRef.current;
    if (value !== undefined) {
      valuesRef.current = nextValues;
      setValues(nextValues);

      if (currentStep) {
        const currentId = String(currentStep.id);
        const persisted = renderedRef.current.map((entry) => (String(entry.id) === currentId ? { ...entry, value } : entry));
        renderedRef.current = persisted;
        setRenderedSteps(persisted);
      }
    }

    const derived = trigger ?? (currentStep ? nextStepId(currentStep, { value, steps: renderedById }) : undefined);
    goTo(derived, value, { rendered: renderedRef.current, values: nextValues });
  };

  const currentInputAttributes = currentStep && isUserStep(currentStep) ? currentStep.inputAttributes : undefined;

  useEffect(() => {
    if (animationMode !== 'layout') return;
    if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
      UIManager.setLayoutAnimationEnabledExperimental(true);
    }
  }, [animationMode]);

  useEffect(() => {
    if (!steps.length) return;
    if (renderedSteps.length !== 1) return;
    const initial = stepMap[stepKey(steps[0].id)];
    if (!initial) return;
    if (isUserStep(initial) || isOptionsStep(initial) || (isCustomStep(initial) && initial.waitAction)) return;

    const nextId = nextStepId(initial, { value: undefined, steps: renderedById });
    if (initial.end || nextId === undefined) {
      finish(renderedSteps, values);
      return;
    }

    goTo(nextId, undefined, { rendered: renderedSteps, values });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resolvedScrollViewProps =
    ScrollViewComponent === KeyboardChatScrollView
      ? {
          automaticallyAdjustContentInsets: false,
          contentInsetAdjustmentBehavior: 'never',
          keyboardDismissMode: 'interactive',
          keyboardLiftBehavior: 'whenAtEnd',
          offset: keyboardVerticalOffset,
          ...keyboardChatScrollViewProps,
          ...scrollViewProps,
        }
      : scrollViewProps;

  const ChatScrollViewComponent = ScrollViewComponent as React.ComponentType<any>;

  return (
    <View style={[styles.container, style]}>
      {headerComponent}
      <View style={styles.scrollArea}>
        <ChatScrollViewComponent
          ref={scrollRef}
          style={[styles.content, contentStyle]}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
          {...(resolvedScrollViewProps as object)}
        >
          {renderedSteps.map((step, idx) => {
            const fullStep = stepMap[stepKey(step.id)];

            if (step.typing) {
              return (
                <AnimatedMessage key={`${String(step.id)}-${idx}`} mode={animationMode}>
                  <TypingBubble botBubbleColor={botBubbleColor} avatarUri={botAvatar} avatarStyle={avatarStyle} avatarWrapperStyle={avatarWrapperStyle} />
                </AnimatedMessage>
              );
            }

            if (step.message) {
              const isUser = String(step.id).includes('-value');
              return (
                <AnimatedMessage key={`${String(step.id)}-${idx}`} mode={animationMode}>
                  <Bubble
                    text={step.message}
                    isUser={isUser}
                    style={isUser ? userBubbleStyle : bubbleStyle}
                    botBubbleColor={botBubbleColor}
                    userBubbleColor={userBubbleColor}
                    botFontColor={botFontColor}
                    userFontColor={userFontColor}
                    avatarUri={isUser ? userAvatar : isTextStep(fullStep as Step) ? (fullStep as any).avatar ?? botAvatar : botAvatar}
                    hideAvatar={isUser ? hideUserAvatar : false}
                    avatarStyle={avatarStyle}
                    avatarWrapperStyle={avatarWrapperStyle}
                  />
                </AnimatedMessage>
              );
            }

            if (step.options) {
              return (
                <AnimatedMessage key={`${String(step.id)}-${idx}`} mode={animationMode}>
                  <Options
                    options={step.options}
                    onSelect={(option) => handleOptionSelect(option.value, option.trigger, option.label)}
                    optionStyle={optionStyle}
                    optionElementStyle={optionElementStyle}
                    optionFontColor={optionFontColor}
                    optionBubbleColor={optionBubbleColor}
                  />
                </AnimatedMessage>
              );
            }

            if (step.component) {
              const isCustom = fullStep && isCustomStep(fullStep);
              const previousStep = idx > 0 ? renderedSteps[idx - 1] : undefined;
              const enhanced = React.isValidElement(step.component)
                ? cloneElement(step.component, {
                    step,
                    steps: renderedById,
                    previousStep,
                    triggerNextStep,
                  } as Record<string, unknown>)
                : step.component;

              if (isCustom && fullStep.asMessage) {
                return (
                  <AnimatedMessage key={`${String(step.id)}-${idx}`} mode={animationMode}>
                    <View style={[styles.customAsMessage, customStyle]}>{enhanced}</View>
                  </AnimatedMessage>
                );
              }

              if (!shouldRenderCustomStep(fullStep, idx, renderedSteps.length)) return null;

              return (
                <AnimatedMessage key={`${String(step.id)}-${idx}`} mode={animationMode}>
                  <View style={customStyle}>{enhanced}</View>
                </AnimatedMessage>
              );
            }

            return null;
          })}
        </ChatScrollViewComponent>
      </View>

      {currentStep && isUserStep(currentStep) ? (
        <KeyboardStickyView
          style={styles.composer}
          offset={{ opened: keyboardVerticalOffset }}
          {...keyboardStickyViewProps}
        >
          <InputBar
            placeholder={placeholder}
            onSubmit={handleUserSubmit}
            inputStyle={inputStyle}
            submitButtonStyle={submitButtonStyle}
            submitButtonContent={submitButtonContent}
            footerStyle={footerStyle}
            inputAttributes={currentInputAttributes as Record<string, unknown>}
          />
        </KeyboardStickyView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  content: {
    flex: 1,
  },
  scrollArea: {
    flex: 1,
  },
  composer: {
    flexShrink: 0,
    width: '100%',
  },
  customAsMessage: {
    paddingHorizontal: 10,
    marginVertical: 4,
  },
});
