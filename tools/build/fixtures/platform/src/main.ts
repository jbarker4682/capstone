import { greet } from 'sample-lib';

// The process reaches a model only through this interface; the sample is wired to a stub, so it never uses the network
interface ModelClient {
  complete(prompt: string): Promise<string>;
}

function createStubClient(env: NodeJS.ProcessEnv): ModelClient {
  return {
    complete(prompt) {
      if (env['STUB_FAIL']) {return Promise.reject(new Error('stub model unavailable'));}
      return Promise.resolve(`stubbed: ${prompt}`);
    },
  };
}

async function main(client: ModelClient): Promise<void> {
  console.log(await client.complete(greet('platform')));
}

main(createStubClient(process.env)).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
