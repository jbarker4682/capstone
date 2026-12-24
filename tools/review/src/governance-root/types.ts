import type { Io } from '../types.ts';

export type GitIo = Pick<Io, 'run' | 'env'>;

export type Found<T> = ({ ok: true } & T) | { ok: false; problem: string };

// Where a spec's critique record lives: `dir` holds critique.md, its lock and critique-runs/, and `root` is the
// checkout that folder is in, which messages name paths from.
export type RecordFolder = { readonly capstoneRoot: string; readonly dir: string; readonly root: string };
