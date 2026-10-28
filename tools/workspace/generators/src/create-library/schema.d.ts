export interface CreateLibrarySchema {
  name: string;
  family: string;
  group: string;
  layer: string;
  skipInstall?: boolean;
}
