import { CloudFrontClient, CreateInvalidationCommand } from '@aws-sdk/client-cloudfront';
import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, NoSuchKey, NotFound, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

/** How an object is served: the headers S3 stores with it and CloudFront passes on. */
export interface ObjectHeaders {
  readonly cacheControl: string;
  readonly contentType: string;
}

/**
 * The CDN bucket as the deploy commands use it. Keys have no leading slash (`registry.json`,
 * `capstone/index.html`, `<app-id>/<version>/main.js`); only CloudFront paths start with `/`.
 */
export interface CdnStore {
  /** The object's text, or undefined when there is none. */
  readonly get: (key: string) => Promise<string | undefined>;
  readonly exists: (key: string) => Promise<boolean>;
  readonly put: (key: string, body: string | Uint8Array, headers: ObjectHeaders) => Promise<void>;
  /** Copies with new headers (MetadataDirective REPLACE, critique R4-C16), so the copy is not served immutable. */
  readonly copy: (fromKey: string, toKey: string, headers: ObjectHeaders) => Promise<void>;
  readonly delete: (key: string) => Promise<void>;
}

/** The CloudFront side: invalidating paths, and what the edge serves for one path. */
export interface Edge {
  readonly invalidate: (paths: readonly string[]) => Promise<void>;
  readonly fetch: (path: string) => Promise<{ status: number; body: string }>;
}

export const IMMUTABLE = 'public, max-age=31536000, immutable';
export const REVALIDATE = 'public, max-age=0, must-revalidate';

const CONTENT_TYPES: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
};

/** The Content-Type for a published file, from its extension. */
export function contentTypeOf(key: string): string {
  const dot = key.lastIndexOf('.');
  const type = dot === -1 ? undefined : CONTENT_TYPES[key.slice(dot)];
  if (type === undefined) {throw new Error(`no content type for ${key}`);}
  return type;
}

export function s3CdnStore(client: S3Client, bucket: string): CdnStore {
  return {
    get: async (key) => {
      try {
        const object = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        return object.Body === undefined ? '' : await object.Body.transformToString('utf-8');
      } catch (error) {
        if (error instanceof NoSuchKey) {return undefined;}
        throw error;
      }
    },
    exists: async (key) => {
      try {
        await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        return true;
      } catch (error) {
        if (error instanceof NotFound) {return false;}
        throw error;
      }
    },
    put: async (key, body, headers) => {
      await client.send(
        new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, CacheControl: headers.cacheControl, ContentType: headers.contentType }),
      );
    },
    copy: async (fromKey, toKey, headers) => {
      await client.send(
        new CopyObjectCommand({
          Bucket: bucket,
          Key: toKey,
          CopySource: `${bucket}/${fromKey}`,
          MetadataDirective: 'REPLACE',
          CacheControl: headers.cacheControl,
          ContentType: headers.contentType,
        }),
      );
    },
    delete: async (key) => {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
  };
}

export function cloudFrontEdge(client: CloudFrontClient, distributionId: string, url: string): Edge {
  return {
    invalidate: async (paths) => {
      await client.send(
        new CreateInvalidationCommand({
          DistributionId: distributionId,
          InvalidationBatch: { Paths: { Quantity: paths.length, Items: [...paths] }, CallerReference: `release-s3-${Date.now()}` },
        }),
      );
    },
    fetch: async (path) => {
      const response = await fetch(`${url}${path}`, { cache: 'no-store' });
      return { status: response.status, body: await response.text() };
    },
  };
}
