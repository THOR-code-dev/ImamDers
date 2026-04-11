import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://iooiwgtpjyprctwtxbpm.supabase.co';
const supabaseAnonKey = 'sb_publishable_emNbr2Z5gG1cMTYXXKeVCQ_89-_lezb';

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
