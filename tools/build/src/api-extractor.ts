import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  Extractor,
  ExtractorConfig,
  ExtractorLogLevel,
  ExtractorMessageCategory,
  type ExtractorMessage,
  type IConfigFile,
} from '@microsoft/api-extractor';

export const DECLARATIONS = '.out-tsc/index.d.ts';

export type ExtractorMode = { kind: 'rollup' } | { kind: 'report'; local: boolean };

export interface ExtractorOutcome {
  apiReportChanged: boolean;
  messages: string[];
}

/** `@jrb-capstone/demo` → `demo`: the report is `api/<name>.api.md`. */
export function reportName(packageName: string): string {
  return packageName.split('/').pop() ?? packageName;
}

// One config for the build's rollup and the check's report, so both read the API the same way (research R11)
export function extractorConfig(packageName: string, mode: ExtractorMode): IConfigFile {
  return {
    projectFolder: '.',
    mainEntryPointFilePath: `<projectFolder>/${DECLARATIONS}`,
    compiler: { tsconfigFilePath: '<projectFolder>/tsconfig.lib.json' },
    apiReport: {
      enabled: mode.kind === 'report',
      reportFolder: '<projectFolder>/api/',
      reportTempFolder: '<projectFolder>/.out-tsc/api/',
      reportFileName: `${reportName(packageName)}.api.md`,
    },
    docModel: { enabled: false },
    dtsRollup: { enabled: mode.kind === 'rollup', untrimmedFilePath: '<projectFolder>/dist/index.d.ts' },
    tsdocMetadata: { enabled: false },
    // API Extractor writes CRLF by default; the repository's text files are LF
    newlineKind: 'lf',
    // Starter packages have no release tags; the report still lists every export
    messages: { extractorMessageReporting: { 'ae-missing-release-tag': { logLevel: ExtractorLogLevel.None } } },
  };
}

// Console warnings narrate the report (copied, not copied); a changed report reaches the caller as apiReportChanged
function isProblem(message: ExtractorMessage): boolean {
  if (message.logLevel === ExtractorLogLevel.Error) {return true;}
  return message.logLevel === ExtractorLogLevel.Warning && message.category !== ExtractorMessageCategory.Console;
}

export function runExtractor(cwd: string, packageName: string, mode: ExtractorMode): ExtractorOutcome {
  if (!existsSync(join(cwd, DECLARATIONS))) {
    throw new Error(`${DECLARATIONS} is missing: run the package's typecheck first (its build target depends on it)`);
  }
  const config = ExtractorConfig.prepare({
    configObject: { ...extractorConfig(packageName, mode), projectFolder: cwd },
    configObjectFullPath: join(cwd, 'api-extractor.json'),
    packageJsonFullPath: join(cwd, 'package.json'),
  });
  const messages: string[] = [];
  const result = Extractor.invoke(config, {
    localBuild: mode.kind === 'report' && mode.local,
    showVerboseMessages: false,
    messageCallback: (message) => {
      if (isProblem(message)) {messages.push(message.formatMessageWithLocation(cwd));}
      message.handled = true;
    },
  });
  if (!result.succeeded && !result.apiReportChanged) {
    throw new Error(`API Extractor failed:\n${messages.join('\n')}`);
  }
  return { apiReportChanged: result.apiReportChanged, messages };
}
