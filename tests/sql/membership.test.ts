// @vitest-environment node
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

/*
 * Who may write to families and members, on an in-process Postgres: once with
 * supabase/schema.sql as a fresh project gets it, and once with the rules as
 * they were before 20261223120000_membership_rules.sql and that migration run
 * over them. Never against the real project, whose .env.test users live in
 * production.
 */

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');
const shim = read('./supabaseShim.sql');
const schema = read('../../supabase/schema.sql');
const migration = read('../../supabase/migrations/20261223120000_membership_rules.sql');

/** The rules before the migration, as production had them. */
const BEFORE = `
  grant insert, update, delete on families, members to anon, authenticated;
  drop policy members_read on members;
  drop policy members_write_self on members;
  create policy members_all on members
    for all to authenticated using (family_id = current_family_id())
    with check (family_id = current_family_id());
  grant execute on function generate_join_code(), pick_member_color(uuid) to anon, authenticated;
  grant execute on function create_family(text, text), join_family(text, text), rotate_join_code(), current_family_id() to anon;
`;

const FAMILY_A = 'aaaaaaaa-0000-4000-8000-000000000001';
const FAMILY_B = 'bbbbbbbb-0000-4000-8000-000000000001';
const user = (n: number): string => `00000000-0000-4000-8000-00000000000${n}`;
const [ANNA, ADAM, BELA, NEW] = [user(1), user(2), user(3), user(4)];

let db: PGlite;

/** Runs `sql` as someone signed in, or as a signed-out visitor, with RLS and privileges applied, as PostgREST does. */
async function as<T>(userId: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId ?? '']);
  await db.exec(`set role ${userId === null ? 'anon' : 'authenticated'}`);
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec('reset role');
  }
}
const codeOf = async (family: string): Promise<string> => (await db.query<{ join_code: string }>('select join_code from families where id = $1', [family])).rows[0]!.join_code;
const names = async (): Promise<string[]> => (await db.query<{ name: string }>('select name from members order by id')).rows.map((row) => row.name);

async function fill(): Promise<void> {
  await db.exec('truncate members, families cascade; delete from auth.users;');
  await db.query(`insert into families (id, name, join_code) values ($1, 'A', 'AAAAAAAA'), ($2, 'B', 'BBBBBBBB')`, [FAMILY_A, FAMILY_B]);
  await db.query('insert into auth.users (id) values ($1), ($2), ($3), ($4)', [ANNA, ADAM, BELA, NEW]);
  await db.query(`insert into members (id, family_id, name, color) values ($1, $4, 'Anna', '#000000'), ($2, $4, 'Adam', '#000000'), ($3, $5, 'Bela', '#000000')`, [ANNA, ADAM, BELA, FAMILY_A, FAMILY_B]);
}

describe('before the migration', () => {
  beforeAll(async () => {
    db = await PGlite.create({ extensions: { pgcrypto } });
    await db.exec(shim);
    await db.exec(schema);
    await db.exec(BEFORE);
    await fill();
  }, 60_000);
  afterAll(() => db.close());

  it('a member could set a one-letter code and remove the others, which is why it exists', async () => {
    await as(ANNA, `update families set join_code = 'A'`);
    expect(await codeOf(FAMILY_A)).toBe('A');
    await as(ANNA, 'delete from members where id = $1', [ADAM]);
    expect(await names()).toEqual(['Anna', 'Bela']);
    expect(await as(null, 'select generate_join_code()')).toHaveLength(1);
  });
});

describe.each([
  ['schema.sql', false],
  ['the migration, over the rules before it', true],
])('%s', (_name, migrated) => {
  beforeAll(async () => {
    db = await PGlite.create({ extensions: { pgcrypto } });
    await db.exec(shim);
    await db.exec(schema);
    if (migrated) {
      await db.exec(BEFORE);
      await db.exec(migration);
    }
  }, 60_000);
  afterAll(() => db.close());
  beforeEach(fill);

  it('changes a join code only through rotate_join_code()', async () => {
    await expect(as(ANNA, `update families set join_code = 'A'`)).rejects.toThrow(/permission denied/);
    expect(await codeOf(FAMILY_A)).toBe('AAAAAAAA');
    const [{ code }] = (await as<{ code: string }>(ANNA, 'select rotate_join_code() as code')) as [{ code: string }];
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(await codeOf(FAMILY_A)).toBe(code);
    expect(await codeOf(FAMILY_B)).toBe('BBBBBBBB');
  });

  it("still lets a member rename their own family, and only that one", async () => {
    await as(ANNA, `update families set name = 'The As'`);
    const { rows } = await db.query<{ name: string }>('select name from families order by id');
    expect(rows.map((row) => row.name)).toEqual(['The As', 'B']);
    await expect(as(ANNA, `insert into families (name, join_code) values ('C', 'C')`)).rejects.toThrow(/permission denied/);
    await expect(as(ANNA, 'delete from families')).rejects.toThrow(/permission denied/);
  });

  it('lets a member change their own name and colour, and nobody else', async () => {
    await as(ANNA, `update members set name = 'Ann', color = '#ffffff' where id = $1`, [ANNA]);
    await as(ANNA, `update members set name = 'Hacked' where id <> $1`, [ANNA]);
    expect(await names()).toEqual(['Ann', 'Adam', 'Bela']);
    await expect(as(ANNA, 'update members set family_id = $1 where id = $2', [FAMILY_B, ANNA])).rejects.toThrow(/permission denied/);
  });

  it('removes and adds nobody', async () => {
    await expect(as(ANNA, 'delete from members where id = $1', [ADAM])).rejects.toThrow(/permission denied/);
    await expect(as(NEW, `insert into members (id, family_id, name, color) values ($1, $2, 'Me', '#000000')`, [NEW, FAMILY_A])).rejects.toThrow(/permission denied/);
    expect(await names()).toEqual(['Anna', 'Adam', 'Bela']);
  });

  it('shows a member their own family and its members only', async () => {
    expect((await as<{ name: string }>(ANNA, 'select name from members order by id')).map((row) => row.name)).toEqual(['Anna', 'Adam']);
    expect(await as(ANNA, 'select join_code from families')).toEqual([{ join_code: 'AAAAAAAA' }]);
    expect(await as(NEW, 'select id from members')).toEqual([]);
  });

  it('still creates and joins families', async () => {
    await as(NEW, `select join_family('aaaaaaaa', 'Noa')`);
    expect(await names()).toEqual(['Anna', 'Adam', 'Bela', 'Noa']);
    await db.query('delete from members where id = $1', [NEW]);
    await as(NEW, `select create_family('The Ns', 'Noa')`);
    expect(await as<{ name: string }>(NEW, 'select name from families')).toEqual([{ name: 'The Ns' }]);
  });

  it('keeps the helpers to itself, and signed-out visitors to naming an invite', async () => {
    for (const helper of ['generate_join_code()', `pick_member_color('${FAMILY_A}')`]) {
      for (const who of [null, ANNA]) await expect(as(who, `select ${helper}`), `${helper} ${who}`).rejects.toThrow(/permission denied/);
    }
    for (const call of [`create_family('X', 'X')`, `join_family('AAAAAAAA', 'X')`, 'rotate_join_code()', 'current_family_id()']) {
      await expect(as(null, `select ${call}`), call).rejects.toThrow(/permission denied/);
    }
    expect(await as(null, `select invite_family_name('aaaaaaaa') as name`)).toEqual([{ name: 'A' }]);
  });
});
