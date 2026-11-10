import { axe } from 'tools-test-isolated';
import { userEvent } from 'tools-test-isolated/browser';
import { render } from 'tools-test-isolated/react';
import { Alert, DesignSystemRoot, type Theme } from '../../src/index.ts';

describe.each<Theme>(['light', 'dark'])('Alert (%s)', (theme) => {
  test('announces errors as alerts with the tone in words, not colour alone', async () => {
    const onPress = vi.fn();
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <Alert tone="error" action={{ label: 'Try again', onPress }}>
          The model is not available.
        </Alert>
      </DesignSystemRoot>,
    );
    await expect.element(screen.getByRole('alert')).toHaveTextContent('Error: The model is not available.');
    await userEvent.tab();
    await expect.element(screen.getByRole('button', { name: 'Try again' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test.each([
    ['info', 'Information'],
    ['warning', 'Warning'],
  ] as const)('announces %s politely as a status', async (tone, word) => {
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <Alert tone={tone}>Saved offline.</Alert>
      </DesignSystemRoot>,
    );
    await expect.element(screen.getByRole('status')).toHaveTextContent(`${word}: Saved offline.`);
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});
