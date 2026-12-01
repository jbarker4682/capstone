import type { ReactNode } from 'react';
import { Form as AriaForm, type FormProps as AriaFormProps } from 'react-aria-components';
import { vars } from './generated/tokens.ts';
import { useStyles } from './styles.ts';

export interface FormProps extends Omit<AriaFormProps, 'className' | 'style' | 'children'> {
  children: ReactNode;
}

export const formCss = `[data-ds] .ds-form { display: flex; flex-direction: column; gap: ${vars['space.4']}; }`;

/** react-aria's Form: fields read `validationErrors` (e.g. the server's field errors) by name. */
export function Form({ children, ...props }: FormProps) {
  useStyles('form', formCss);
  return (
    <AriaForm {...props} className="ds-form">
      {children}
    </AriaForm>
  );
}
