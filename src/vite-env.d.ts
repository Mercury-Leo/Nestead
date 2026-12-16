/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Which backend SessionProvider (src/auth/session.tsx) uses. Defaults to "local" when unset. */
  readonly VITE_BACKEND?: 'local' | 'supabase';
  readonly VITE_SUPABASE_URL?: string;
  /** Publishable key only. A secret key must never reach a VITE_* variable. */
  readonly VITE_SUPABASE_ANON_KEY?: string;

  // Contract-test credentials, from the gitignored .env.test. Test mode only.
  readonly SUPABASE_TEST_URL?: string;
  readonly SUPABASE_TEST_ANON_KEY?: string;
  readonly SUPABASE_TEST_A_EMAIL?: string;
  readonly SUPABASE_TEST_A_PASSWORD?: string;
  readonly SUPABASE_TEST_B_EMAIL?: string;
  readonly SUPABASE_TEST_B_PASSWORD?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** This build's id, set by `buildVersion()` in vite.config.ts on a build only; read it through `BUILD` (src/app/update.ts). */
declare const __APP_VERSION__: string | undefined;

/** A fingerprint of src/domain/types.ts, set by `rowShape()` in vite.config.ts; read it through `ROW_SHAPE` (src/data/offline/savedCopy.ts). */
declare const __ROW_SHAPE__: string;
