import { Checkbox, RadioGroup, Select, Switch, TextField } from '../../../../src/index.ts';

const fruit = [
  { id: 'apple', label: 'Apple' },
  { id: 'banana', label: 'Banana' },
];

const contact = [
  { value: 'email', label: 'Email' },
  { value: 'phone', label: 'Phone' },
];

export function Form() {
  return (
    <form aria-label="Preferences">
      <TextField label="Email" type="email" description="We never share it" />
      <Select label="Fruit" items={fruit} />
      <RadioGroup label="Contact" options={contact} defaultValue="email" />
      <Checkbox>Subscribe</Checkbox>
      <Switch>Notifications</Switch>
    </form>
  );
}
