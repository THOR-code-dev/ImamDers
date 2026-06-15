import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://iooiwgtpjyprctwtxbpm.supabase.co';
const supabaseAnonKey = 'sb_publishable_emNbr2Z5gG1cMTYXXKeVCQ_89-_lezb';

// Custom memory storage for SSR / static export environments where AsyncStorage/window is not available
class MemoryStorage {
  private store: Record<string, string> = {};
  async getItem(key: string): Promise<string | null> {
    return this.store[key] || null;
  }
  async setItem(key: string, value: string): Promise<void> {
    this.store[key] = value;
  }
  async removeItem(key: string): Promise<void> {
    delete this.store[key];
  }
}

const isServer = typeof window === 'undefined';
const storage = isServer ? new MemoryStorage() : AsyncStorage;

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: storage as any,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
