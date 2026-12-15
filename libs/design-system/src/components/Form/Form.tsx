import { Form as AriaForm } from 'react-aria-components';
import { useStyles } from '../../hooks/use-styles.ts';
import { FORM_CSS } from './styles.ts';
import type { FormProps } from './types.ts';

/** react-aria's Form: fields read `validationErrors` (e.g. the server's field errors) by name. */
export function Form({ children, ...props }: FormProps) {
  useStyles('form', FORM_CSS);

  return (
    <AriaForm {...props} className="ds-form">
      {children}
    </AriaForm>
  );
}
