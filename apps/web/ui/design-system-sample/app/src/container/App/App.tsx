import { DesignSystemPicker, DesignSystemRoot, Page, Stack } from 'design-system';
import { SampleGrid } from '../../components/SampleGrid/SampleGrid.tsx';
import { MUTED_STYLE } from '../../styles.ts';
import { HEADER_STYLE, HEADING_STYLE, SUBTITLE_STYLE } from './styles.ts';
import type { AppProps } from './types.ts';

export function App({ basePath, path }: AppProps) {
  return (
    <DesignSystemRoot>
      <Page>
        <Stack gap="space.4">
          <div style={HEADER_STYLE}>
            <div>
              <h1 style={HEADING_STYLE}>Design system</h1>
              <p style={SUBTITLE_STYLE}>The components every page uses, in the design system picked here.</p>
            </div>
            <DesignSystemPicker />
          </div>
          <p style={MUTED_STYLE}>
            Every component the design system exports, with sample values. Each reads the picked system&apos;s tokens; contrast is checked per
            system and theme at build time.
          </p>
          <SampleGrid />
          {/* host-e2e reads the mount props here */}
          <p style={MUTED_STYLE}>
            Mounted at {basePath} (path {path})
          </p>
        </Stack>
      </Page>
    </DesignSystemRoot>
  );
}
