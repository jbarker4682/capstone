import { SCOPE, tokens, useStyles } from '../styles.ts';

const cardCss = `[${SCOPE}] .card { border: 2px solid var(${tokens.colorPrimary}); padding: 8px; }`;

export function Card() {
  useStyles('sample-web:card', cardCss);
  return (
    <section className="card" aria-label="Catalog card">
      <p>Loaded on demand</p>
    </section>
  );
}
