import { Alert, Button, ProgressIndicator } from 'design-system';
import type { ReactNode } from 'react';
import { Surface } from '../../features/a2ui/components/Surface.tsx';
import { formatAsOf } from '../../features/a2ui/format-value.ts';
import { TEXT_BLOCK, TextResponse } from '../../features/turns/components/TextResponse.tsx';
import { PHASE_LABELS } from '../constants.ts';
import { recordedAt } from '../functions/recorded-at.ts';
import { QUESTION_BLOCK_STYLE, STACK_STYLE, STALE_NOTICE_STYLE, STALE_TEXT_STYLE } from '../styles.ts';
import type { TurnItemProps } from '../types.ts';
import { AnswerBlock } from './AnswerBlock.tsx';
import { TurnTime } from './TurnTime.tsx';

/**
 * Renders one conversation turn in order: the question, its status or A2UI answer block, and its timestamp.
 */
export function TurnItem({ entry, itemRef, loadHistory, onAction, onRefresh, onResend, pending }: TurnItemProps) {
  let body: ReactNode;

  switch (entry.state) {
    case 'pending': {
      const label = entry.phase === undefined
        ? 'Sending'
        : PHASE_LABELS[entry.phase];

      body = (
        <TextResponse>
          <div style={TEXT_BLOCK}>
            <ProgressIndicator label={label} />
          </div>
        </TextResponse>
      );
      break;
    }

    case 'answered': {
      const { turn } = entry;
      const staleCopy = turn.asOf === null
        ? 'This data may have changed.'
        : `This data may have changed since ${formatAsOf(turn.asOf)}.`;

      body = (
        <>
          {turn.stale && (
            // Said in words, not by colour alone (FR-007a)
            <TextResponse>
              <div style={{ ...TEXT_BLOCK, ...STALE_NOTICE_STYLE }}>
                <p style={STALE_TEXT_STYLE}>{staleCopy}</p>
                <Button
                  variant="secondary"
                  isDisabled={entry.refresh === 'pending'}
                  onPress={() => void onRefresh(entry.key, turn)}
                >
                  Refresh
                </Button>
              </div>
            </TextResponse>
          )}
          {entry.refresh === 'failed' && (
            <TextResponse>
              <Alert tone="error">The data couldn&apos;t be refreshed. Try again.</Alert>
            </TextResponse>
          )}
          {/* A saved turn with nothing left to show, such as a Form never acted on, comes with no messages
              and is its question alone (the chat service's historySurface); Surface reads no messages as invalid */}
          {turn.messages.length > 0 && (
            <AnswerBlock>
              <Surface
                messages={turn.messages}
                asOf={turn.asOf}
                onAction={(componentId, name, kind, context) =>
                  onAction({
                    componentId,
                    context,
                    key: entry.key,
                    kind,
                    name,
                    turn,
                  })
                }
                loadHistory={loadHistory}
              />
            </AnswerBlock>
          )}
        </>
      );
      break;
    }

    case 'failed': {
      body = (
        <TextResponse>
          <Alert
            tone="error"
            {...(!pending && {
              action: {
                label: 'Resend',
                onPress: () => void onResend(entry.prompt),
              },
            })}
          >
            {entry.message}
          </Alert>
        </TextResponse>
      );
      break;
    }
  }

  return (
    <li ref={itemRef} style={STACK_STYLE}>
      <p style={QUESTION_BLOCK_STYLE}>{entry.prompt}</p>
      {body}
      <TurnTime at={recordedAt(entry)} />
    </li>
  );
}
