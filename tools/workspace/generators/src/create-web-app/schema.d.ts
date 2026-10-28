export interface CreateWebAppSchema {
  name: string;
  title?: string;
  e2e?: boolean;
  skipInstall?: boolean;
}
