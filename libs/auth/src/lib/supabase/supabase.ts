import {
  EnvironmentProviders,
  inject,
  makeEnvironmentProviders,
  provideEnvironmentInitializer,
} from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { AccessSnapshot, NO_ACCESS } from '../access/access.model';
import { AccessLoader, provideAccess } from '../access/access.service';
import { AuthService } from './auth.service';
import { SUPABASE_CLIENT, SupabaseConfig } from './supabase-client';

export { SUPABASE_CLIENT } from './supabase-client';
export type { SupabaseConfig } from './supabase-client';

/**
 * Connects the app to Supabase. In the browser, access loads from the session
 * and reloads whenever the signed-in user changes.
 */
export function provideSupabase(config: SupabaseConfig): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: SUPABASE_CLIENT,
      useFactory: () => createClient(config.url, config.publishableKey),
    },
    provideAccess(() => supabaseAccessLoader(inject(SUPABASE_CLIENT))),
    // Starts listening to the session as soon as the app boots.
    provideEnvironmentInitializer(() => inject(AuthService)),
  ]);
}

export function supabaseAccessLoader(client: SupabaseClient): AccessLoader {
  return async () => {
    const { data: auth } = await client.auth.getSession();
    if (auth.session === null) {
      return NO_ACCESS;
    }
    const { data, error } = await client.rpc('my_access');
    if (error) {
      throw error;
    }
    return data as AccessSnapshot;
  };
}
