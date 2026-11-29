import { useState } from 'react';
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

// Opened by the caller, as a list with one dialog for every row's button does; generated text, since the dialog
// works for any title and message
describe.each<Theme>(['light', 'dark'])('ConfirmDialog opened by the caller (%s)', (theme) => {
  const word = () => crypto.randomUUID().slice(0, 8);

  function Opened({ title, onConfirm, onOpenChange }: { title: string; onConfirm(): void; onOpenChange(isOpen: boolean): void }) {
    const [open, setOpen] = useState(false);
    return (
      <DesignSystemRoot theme={theme}>
        <Button onPress={() => setOpen(true)}>{`Open ${title}`}</Button>
        <ConfirmDialog
          title={title}
          message={word()}
          confirmLabel="Confirm"
          cancelLabel="Keep it"
          onConfirm={onConfirm}
          isOpen={open}
          onOpenChange={(next) => {
            onOpenChange(next);
            setOpen(next);
          }}
        />
      </DesignSystemRoot>
    );
  }

  test('shows while isOpen; Cancel and Escape report the close without confirming, and focus returns', async () => {
    const title = word();
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();
    const screen = await render(<Opened title={title} onConfirm={onConfirm} onOpenChange={onOpenChange} />);
    const opener = screen.getByRole('button', { name: `Open ${title}` });
    await expect.element(screen.getByRole('alertdialog')).not.toBeInTheDocument();

    await opener.click();
    await expect.element(screen.getByRole('alertdialog', { name: title })).toBeVisible();
    expect(await axe(document.body)).toHaveNoViolations();
    await screen.getByRole('button', { name: 'Keep it' }).click();
    await expect.element(screen.getByRole('alertdialog')).not.toBeInTheDocument();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    await expect.element(opener).toHaveFocus();

    await opener.click();
    await expect.element(screen.getByRole('alertdialog')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect.element(screen.getByRole('alertdialog')).not.toBeInTheDocument();
    await expect.element(opener).toHaveFocus();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  test('confirming calls onConfirm once and closes', async () => {
    const title = word();
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();
    const screen = await render(<Opened title={title} onConfirm={onConfirm} onOpenChange={onOpenChange} />);
    await screen.getByRole('button', { name: `Open ${title}` }).click();
    await screen.getByRole('button', { name: 'Confirm' }).click();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    await expect.element(screen.getByRole('alertdialog')).not.toBeInTheDocument();
  });
});
