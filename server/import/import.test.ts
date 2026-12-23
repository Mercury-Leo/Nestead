// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkUrl, createImportHandler, decodeEntities, detectEquipment, isoMinutes, parseRecipeHtml } from '.';

const fixture = readFileSync(new URL('../../tests/fixtures/gnocchi.html', import.meta.url), 'utf8');
const URL_ = 'https://weeknightpan.co/recipes/crispy-skillet-gnocchi';

describe('parseRecipeHtml', () => {
  it('reads the gnocchi fixture from JSON-LD in an @graph', () => {
    const parsed = parseRecipeHtml(fixture, URL_);
    expect(parsed).not.toBeNull();
    const recipe = parsed?.recipe;
    expect(recipe).toMatchObject({
      site: 'weeknightpan.co',
      title: 'Crispy Skillet Gnocchi with Cherry Tomatoes',
      description: 'Shop-bought gnocchi roasted until crisp with jammy tomatoes & melting mozzarella.',
      image: 'https://weeknightpan.co/images/crispy-skillet-gnocchi.jpg',
      servings: 4,
      prepMin: 10,
      cookMin: 25,
      rating: 4.6,
      equipment: ['Large oven-safe skillet', 'Mixing bowl'],
    });
    expect(recipe?.ingredients).toHaveLength(9);
    expect(recipe?.ingredients[6]).toBe('½ tsp fine salt');
    expect(recipe?.steps).toHaveLength(5);
    expect(recipe?.kcal).toBeUndefined();
    expect(parsed?.report.missing).toEqual(['calories']);
  });

  it('splits an ingredient list packed into one entry, as older Mako recipes give it', () => {
    const recipe = {
      '@context': 'https://schema.org',
      '@type': 'Recipe',
      name: 'שקשוקה טריפוליטאית',
      recipeIngredient: ['<p align="right">½ כוס שמן<br>\r\n4 עגבניות חתוכות לקוביות<br>\r\nקורט כמון<br>\r\n</p>'],
      recipeInstructions: 'מטגנים את השום בשמן.',
    };
    const html = `<script type="application/ld+json">${JSON.stringify(recipe)}</script>`;
    const parsed = parseRecipeHtml(html, 'https://www.mako.co.il/food-recipes/recipes_column-special/Recipe-4e6c628ea499c11004.htm');
    expect(parsed?.recipe.ingredients).toEqual(['½ כוס שמן', '4 עגבניות חתוכות לקוביות', 'קורט כמון']);
  });

  it('splits a method packed into one step at its breaks, dropping the numbers', () => {
    const recipe = {
      '@type': 'Recipe',
      name: 'שקשוקה טריפוליטאית',
      recipeIngredient: ['4 ביצים'],
      recipeInstructions: [{ '@type': 'HowToStep', name: 'null 1', text: 'מטגנים את השום בשמן כשתי דקות.<br> 2. מוסיפים את רסק העגבניות.<br> 3. שוברים את הביצים.<br>' }],
    };
    const parsed = parseRecipeHtml(`<script type="application/ld+json">${JSON.stringify(recipe)}</script>`, 'https://www.mako.co.il/food-recipes/x/Recipe-1.htm');
    expect(parsed?.recipe.steps).toEqual(['מטגנים את השום בשמן כשתי דקות.', 'מוסיפים את רסק העגבניות.', 'שוברים את הביצים.']);
  });

  it('takes a list of several entries as it is', () => {
    const recipe = { '@type': 'Recipe', name: 'Toast', recipeIngredient: ['2 slices\n  bread', '1 tbsp butter'] };
    const parsed = parseRecipeHtml(`<script type="application/ld+json">${JSON.stringify(recipe)}</script>`, 'https://example.com/toast');
    expect(parsed?.recipe.ingredients).toEqual(['2 slices bread', '1 tbsp butter']);
  });

  it('falls back to microdata', () => {
    const html = `<div itemscope itemtype="https://schema.org/Recipe">
      <h1 itemprop="name">Toast</h1>
      <meta itemprop="prepTime" content="PT2M">
      <span itemprop="recipeYield">2 slices</span>
      <li itemprop="recipeIngredient">2 slices bread</li>
      <li itemprop="recipeIngredient">1 tbsp butter</li>
      <p itemprop="recipeInstructions">Toast the bread in a frying pan for 2 min.</p>
    </div>`;
    const parsed = parseRecipeHtml(html, 'https://toast.example/t');
    expect(parsed?.recipe).toMatchObject({
      title: 'Toast',
      prepMin: 2,
      servings: 2,
      servingUnit: 'slice',
      ingredients: ['2 slices bread', '1 tbsp butter'],
      equipment: ['Frying pan'],
    });
  });

  it('decodes character references, and leaves one past U+10FFFF as written instead of throwing', () => {
    expect(decodeEntities('&#x41;&#66;&#X43; &amp; &frac12; &#x1F600; &#x10FFFF;')).toBe('ABC & \u00bd \u{1F600} \u{10FFFF}');
    for (const ref of ['&#x110000;', '&#9999999;', '&#99999999999999999999;', '&#x10FFFFF;', `&#x${'f'.repeat(300)};`]) {
      expect(decodeEntities(`a ${ref} b`), ref).toBe(`a ${ref} b`);
    }
    const recipe = { '@type': 'Recipe', name: 'Soup &#x110000;', recipeIngredient: ['1 egg &#9999999;'] };
    const parsed = parseRecipeHtml(`<script type="application/ld+json">${JSON.stringify(recipe)}</script>`, 'https://example.com/soup');
    expect(parsed?.recipe).toMatchObject({ title: 'Soup &#x110000;', ingredients: ['1 egg &#9999999;'] });
  });

  it('takes the first image that is a web address, and imports without one when none is', () => {
    const imported = (image: unknown): ReturnType<typeof parseRecipeHtml> =>
      parseRecipeHtml(`<script type="application/ld+json">${JSON.stringify({ '@type': 'Recipe', name: 'Soup', image, recipeIngredient: ['1 egg'] })}</script>`, 'https://example.com/a/soup');

    for (const bad of ['https://', 'http://[bad', 'https://my site.com/soup.jpg', '', ' ', 'data:image/gif;base64,R0lGOD', 'javascript:alert(1)', { url: 'https://' }, ['https://', '']]) {
      const parsed = imported(bad);
      expect(parsed?.recipe.title, JSON.stringify(bad)).toBe('Soup');
      expect(parsed?.recipe.image, JSON.stringify(bad)).toBeUndefined();
      expect(parsed?.report.missing).toContain('photo');
      expect(parsed?.report.found).not.toContain('photo');
    }
    expect(imported(['https://', { url: '../img/soup 1.jpg' }])?.recipe.image).toBe('https://example.com/img/soup%201.jpg');
    expect(imported('//cdn.example.com/soup.jpg')?.recipe.image).toBe('https://cdn.example.com/soup.jpg');
  });

  it('returns null when there is no recipe', () => {
    expect(parseRecipeHtml('<html><body>Just a blog</body></html>', URL_)).toBeNull();
  });

  it('reads ISO-8601 durations and finds equipment in steps', () => {
    expect(isoMinutes('PT1H15M')).toBe(75);
    expect(isoMinutes('P0DT0H45M')).toBe(45);
    expect(detectEquipment(['Warm a large cast-iron skillet.', 'Whisk in a mixing bowl.'])).toEqual([
      'Large cast-iron skillet',
      'Mixing bowl',
      'Whisk',
    ]);
  });
});

describe('SSRF guard', () => {
  it.each([
    ['ftp://example.com/x', 'invalid-url'],
    ['not a url', 'invalid-url'],
    ['http://localhost:5173/', 'blocked'],
    ['http://127.0.0.1/', 'blocked'],
    ['http://10.0.0.8/', 'blocked'],
    ['http://192.168.1.1/', 'blocked'],
    ['http://169.254.169.254/latest/meta-data', 'blocked'],
    ['http://[::1]/', 'blocked'],
    ['http://printer.local/', 'blocked'],
    ['http://localhost./', 'blocked'],
    ['http://printer.local./', 'blocked'],
    ['http://intranet./', 'blocked'],
    ['http://127.1/', 'blocked'],
    ['http://0x7f.0.0.1/', 'blocked'],
    ['http://[::]/', 'blocked'],
    ['http://[::ffff:127.0.0.1]/', 'blocked'],
    ['http://[::ffff:169.254.169.254]/latest/meta-data', 'blocked'],
    ['http://[::ffff:0:10.0.0.8]/', 'blocked'],
    ['http://[::192.168.1.1]/', 'blocked'],
    ['http://[64:ff9b::7f00:1]/', 'blocked'],
    ['http://[64:ff9b:1::1]/', 'blocked'],
    ['http://[2002:7f00:1::]/', 'blocked'],
    ['http://[2001:0:4136:e378::1]/', 'blocked'],
    ['http://[fd00::1]/', 'blocked'],
    ['http://[fe80::1]/', 'blocked'],
    ['http://[febf::1]/', 'blocked'],
    ['http://[ff02::1]/', 'blocked'],
    ['http://user:pw@example.com/', 'blocked'],
    ['https://weeknightpan.co/recipes/x', null],
    ['https://weeknightpan.co./recipes/x', null],
    ['http://93.184.216.34/', null],
    ['http://[2606:4700::6810:84e5]/', null],
    ['http://[::ffff:93.184.216.34]/', null],
    ['http://[64:ff9b::93.184.216.34]/', null],
  ])('%s -> %s', async (url, expected) => {
    expect(await checkUrl(url)).toBe(expected);
  });

  it('blocks names that resolve to private addresses', async () => {
    expect(await checkUrl('https://sneaky.example.com/', async () => ['10.1.2.3'])).toBe('blocked');
    for (const address of ['::ffff:10.1.2.3', '::ffff:a01:203', 'fe80::1%eth0', '::1', 'fd12:3456::1', 'not:an:address']) {
      expect(await checkUrl('https://sneaky.example.com/', async () => ['93.184.216.34', address]), address).toBe('blocked');
    }
    expect(await checkUrl('https://fine.example.com/', async () => ['93.184.216.34', '2606:4700::6810:84e5'])).toBeNull();
  });
});

describe('import handler', () => {
  const page = (body: string, init: ResponseInit = {}): Response => new Response(body, { status: 200, ...init });

  it('fetches and parses a page', async () => {
    const handler = createImportHandler({ fetch: async () => page(fixture) });
    const response = await handler(new Request('http://app/api/import', { method: 'POST', body: JSON.stringify({ url: URL_ }) }));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { recipe: { title: string } };
    expect(body.recipe.title).toBe('Crispy Skillet Gnocchi with Cherry Tomatoes');
  });

  describe('a page not in UTF-8', () => {
    /** Hebrew as windows-1255 and ISO-8859-8 both write it: alef to tav from 0xE0. */
    const hebrewBytes = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(text, (char) => (char >= 'א' && char <= 'ת' ? char.charCodeAt(0) - 0x5d0 + 0xe0 : char.charCodeAt(0)));
    const recipe = '<script type="application/ld+json">{"@type":"Recipe","name":"מרק עדשים","recipeIngredient":["2 כוסות עדשים"]}</script>';
    const titleOf = async (body: Uint8Array<ArrayBuffer> | string, contentType: string): Promise<unknown> => {
      const handler = createImportHandler({ fetch: async () => new Response(body, { headers: { 'content-type': contentType } }) });
      const response = await handler(new Request(`http://app/api/import?url=${encodeURIComponent(URL_)}`));
      return ((await response.json()) as { recipe?: { title: string } }).recipe?.title;
    };

    it('is read in the charset its header names', async () => {
      expect(await titleOf(hebrewBytes(recipe), 'text/html; charset=windows-1255')).toBe('מרק עדשים');
      expect(await titleOf(hebrewBytes(recipe), 'text/html;charset="ISO-8859-8-I"')).toBe('מרק עדשים');
    });

    it('is read in the charset its meta tag names when the header names none', async () => {
      const old = '<html><head><META http-equiv="Content-Type" content="text/html; charset=windows-1255">';
      expect(await titleOf(hebrewBytes(old + recipe), 'text/html')).toBe('מרק עדשים');
      expect(await titleOf(hebrewBytes(`<meta charset=windows-1255>${recipe}`), 'text/html')).toBe('מרק עדשים');
    });

    it('is read as UTF-8 when that is what it is, whatever it says, and when it names no charset known', async () => {
      expect(await titleOf(`<meta charset="windows-1255">${recipe}`, 'text/html; charset=iso-8859-1')).toBe('מרק עדשים');
      const ascii = '<script type="application/ld+json">{"@type":"Recipe","name":"Cr\u00eape","recipeIngredient":["1 egg"]}</script><p>';
      const broken = new Uint8Array([...new TextEncoder().encode(ascii), 0xff]);
      expect(await titleOf(broken, 'text/html; charset=no-such-charset')).toBe('Crêpe');
    });
  });

  it('re-checks every redirect', async () => {
    const handler = createImportHandler({
      fetch: async () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/admin' } }),
    });
    const response = await handler(new Request(`http://app/api/import?url=${encodeURIComponent(URL_)}`));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'blocked' });
  });

  it('refuses pages over the size cap', async () => {
    const handler = createImportHandler({ maxBytes: 100, fetch: async () => page('x'.repeat(1000)) });
    const response = await handler(new Request(`http://app/api/import?url=${encodeURIComponent(URL_)}`));
    expect(await response.json()).toEqual({ error: 'too-large' });
  });

  it('says so when a page has no recipe', async () => {
    const handler = createImportHandler({ fetch: async () => page('<p>hello</p>') });
    const response = await handler(new Request(`http://app/api/import?url=${encodeURIComponent(URL_)}`));
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: 'not-found' });
  });

  it('times out', async () => {
    const handler = createImportHandler({
      timeoutMs: 50,
      fetch: (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
        }),
    });
    const response = await handler(new Request(`http://app/api/import?url=${encodeURIComponent(URL_)}`));
    expect(await response.json()).toEqual({ error: 'timeout' });
  });
});
