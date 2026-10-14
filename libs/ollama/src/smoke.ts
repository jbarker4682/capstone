import { Ollama } from 'ollama';
import { z } from 'zod';

// Catalog: the ONLY components the model may choose. Your React side maps type -> component.
const UiSpec = z.object({
  intent: z.string().describe('One-line summary of what the user wants'),
  components: z.array(z.object({
    type: z.enum(['Form', 'DataTable', 'Card']),
    title: z.string(),
    fields: z.array(z.object({
      name: z.string(),
      label: z.string(),
      kind: z.enum(['text', 'number', 'date', 'select']),
    })),
  })),
});
type UiSpec = z.infer<typeof UiSpec>;

const ollama = new Ollama({ host: process.env.OLLAMA_HOST ?? 'http://localhost:11434' });
const MODEL = process.env.UI_MODEL ?? 'qwen3.6:27b';

const SYSTEM = `You convert user requests into UI specs.
Choose components only from: Form (collect input), DataTable (show records), Card (summarize one item).
Return only what is needed for the request.`;

async function generateUi(prompt: string): Promise<UiSpec> {
  const res = await ollama.chat({
    model: MODEL,
    stream: false,
    think: false,
    options: { temperature: 0 },
    format: z.toJSONSchema(UiSpec),          // constrains generation
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: prompt },
    ],
  });
  return UiSpec.parse(JSON.parse(res.message.content)); // validate anyway
}

const t0 = Date.now();
const spec = await generateUi('Show my recent expenses and let me add a new one.');
console.log(JSON.stringify(spec, null, 2), `\n${Date.now() - t0} ms`);