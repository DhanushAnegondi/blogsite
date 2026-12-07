import { suggestionsEnabled } from '../../../src/lib/flags';
import { Rejected, writeSuggestion } from '../../../src/suggestions/writer';

const MAX_CHARS = 10_000;
const MAX_IMAGES = 4;

const refuse = (reason: string, status = 400) => Response.json({ ok: false, reason }, { status });

export async function POST(request: Request) {
  // AD-15 defence in depth: the proxy gates too, this keeps the route safe on its own.
  if (!suggestionsEnabled()) return new Response(null, { status: 404 });

  let data: FormData;
  try {
    data = await request.formData();
  } catch {
    return refuse('the note could not be read');
  }
  const field = data.get('text');
  const text = typeof field === 'string' ? field : '';
  const files = data.getAll('image').filter((v): v is File => typeof v !== 'string');

  if (text.trim() === '' && files.length === 0) return refuse('write a note or attach an image');
  if (text.length > MAX_CHARS) return refuse('the note is over 10,000 characters');
  if (files.length > MAX_IMAGES) return refuse('attach at most 4 images');

  try {
    const images = await Promise.all(files.map(async (f) => ({ bytes: new Uint8Array(await f.arrayBuffer()), name: f.name })));
    return Response.json({ ok: true, ...(await writeSuggestion({ text, images })) });
  } catch (error) {
    if (error instanceof Rejected) return refuse(error.message);
    console.error('suggestions: write failed', error);
    return refuse('the file could not be written', 500);
  }
}
