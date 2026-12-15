import { axe } from 'tools-test-isolated';
import { render } from 'tools-test-isolated/react';
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DashIcon,
  DesignSystemRoot,
  ErrorIcon,
  InfoIcon,
  PlusIcon,
  TrashIcon,
  WarningIcon,
} from '../../src/index.ts';

const ICONS = [
  ['CheckIcon', CheckIcon],
  ['ChevronDownIcon', ChevronDownIcon],
  ['ChevronLeftIcon', ChevronLeftIcon],
  ['ChevronRightIcon', ChevronRightIcon],
  ['DashIcon', DashIcon],
  ['ErrorIcon', ErrorIcon],
  ['InfoIcon', InfoIcon],
  ['PlusIcon', PlusIcon],
  ['TrashIcon', TrashIcon],
  ['WarningIcon', WarningIcon],
] as const;

describe.each(['light', 'dark'] as const)('Icons (%s)', (theme) => {
  test('renders every exported icon as a decorative SVG with no accessibility violations', async () => {
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        {ICONS.map(([name, IconComponent]) => (
          <IconComponent key={name} />
        ))}
      </DesignSystemRoot>,
    );

    const svgs = screen.container.querySelectorAll('svg.ds-icon');
    expect(svgs).toHaveLength(ICONS.length);

    for (const svg of svgs) {
      expect(svg).toHaveAttribute('aria-hidden', 'true');
    }

    expect(await axe(screen.container)).toHaveNoViolations();
  });
});
