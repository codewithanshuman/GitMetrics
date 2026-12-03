export const sourceFile = /\.(?:[cm]?[jt]s|[jt]sx)$/i;

export interface Snapshot {
  files: Set<string>;
  read(file: string): string | undefined;
}
