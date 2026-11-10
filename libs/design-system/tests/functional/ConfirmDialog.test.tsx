import { axe } from 'tools-test-isolated';
import { userEvent } from 'tools-test-isolated/browser';
import { render } from 'tools-test-isolated/react';
import { Button, ConfirmDialog, DesignSystemRoot, type Theme } from '../../src/index.ts';

function renderDialog(theme: Theme, onConfirm: () => void) {
  return render(
    <DesignSystemRoot theme={theme}>
      <ConfirmDialog title="Delete conversation?" message="This cannot be undone." confirmLabel="Delete" onConfirm={onConfirm}>
        <Button variant="secondary">Delete conversation</Button>
      </ConfirmDialog>
    </DesignSystemRoot>,
  );
}

describe.each<Theme>(['light', 'dark'])('ConfirmDialog (%s)', (theme) => {
  test('opens as a named alert dialog and confirms', async () => {
    const onConfirm = vi.fn();
    const screen = await renderDialog(theme, onConfirm);
    await screen.getByRole('button', { name: 'Delete conversation' }).click();
    const dialog = screen.getByRole('alertdialog', { name: 'Delete conversation?' });
    await expect.element(dialog).toHaveAccessibleDescription('This cannot be undone.');
    expect(await axe(document.body)).toHaveNoViolations();
    await screen.getByRole('button', { name: 'Delete', exact: true }).click();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await expect.element(dialog).not.toBeInTheDocument();
  });

  test('Escape closes it without acting and returns focus to the trigger', async () => {
    const onConfirm = vi.fn();
    const screen = await renderDialog(theme, onConfirm);
    const trigger = screen.getByRole('button', { name: 'Delete conversation' });
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    await expect.element(screen.getByRole('alertdialog')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect.element(screen.getByRole('alertdialog')).not.toBeInTheDocument();
    await expect.element(trigger).toHaveFocus();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
