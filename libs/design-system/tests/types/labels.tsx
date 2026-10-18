import { Button, RadioGroup, Select, TextField } from '../../src/index.ts';

// Typechecked by typecheck-functional: each directive asserts the line below IS a type error
// (labels are required; there is no className escape hatch), so removing a rule fails the check
export const rejected = [
  // @ts-expect-error label is required
  <TextField key="text" />,
  // @ts-expect-error label is required
  <Select key="select" items={[]} />,
  // @ts-expect-error label is required
  <RadioGroup key="radio" options={[]} />,
  // @ts-expect-error visuals come only from tokens
  <Button key="button" className="x">
    Go
  </Button>,
];
