import { axe } from 'tools-test-isolated';
import { userEvent } from 'tools-test-isolated/browser';
import { render } from 'tools-test-isolated/react';
import { DesignSystemRoot, Form, NumberField, TextField, type Theme } from '../../src/index.ts';

describe.each<Theme>(['light', 'dark'])('Form, NumberField and date TextField (%s)', (theme) => {
  test('formats money in the number field and accepts a date', async () => {
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <Form>
          <NumberField label="Amount" name="amount" currency="USD" />
          <TextField label="Date" name="date" type="date" />
        </Form>
      </DesignSystemRoot>,
    );
    const amount = screen.getByRole('textbox', { name: 'Amount' });
    await userEvent.tab();
    await expect.element(amount).toHaveFocus();
    await userEvent.keyboard('12.5');
    await userEvent.tab();
    await expect.element(amount).toHaveValue('$12.50');
    const date = screen.getByLabelText('Date');
    await userEvent.fill(date, '2026-03-14');
    await expect.element(date).toHaveValue('2026-03-14');
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('shows field errors from the server by field name', async () => {
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <Form validationErrors={{ amount: 'Enter an amount above zero' }}>
          <NumberField label="Amount" name="amount" currency="USD" />
        </Form>
      </DesignSystemRoot>,
    );
    const amount = screen.getByRole('textbox', { name: 'Amount' });
    await expect.element(amount).toHaveAttribute('aria-invalid', 'true');
    await expect.element(amount).toHaveAccessibleDescription('Enter an amount above zero');
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});
