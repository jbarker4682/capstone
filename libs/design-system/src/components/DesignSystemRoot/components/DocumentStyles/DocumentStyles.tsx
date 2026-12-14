import { useStyles } from '../../../../hooks/use-styles.ts';
import { DOCUMENT_CSS } from '../../styles.ts';

export function DocumentStyles() {
  useStyles('document', DOCUMENT_CSS);

  return null;
}
