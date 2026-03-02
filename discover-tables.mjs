import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://htkgbenpnguokdparzxh.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh0a2diZW5wbmd1b2tkcGFyenhoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzIyMTc3MjYsImV4cCI6MjA4Nzc5MzcyNn0.kf57WZD2rUmZlUT1EQGaYaYuCkDNxiZmuXRqEc7AC7c';

const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function discoverTables() {
  console.log('🔍 Descobrindo tabelas no Supabase...\n');
  
  const schemas = ['auth', 'realtime', 'storage', 'vault', 'public'];
  const tables = [
    'users',
    'news',
    'templates',
    'email_groups',
    'schedules',
    'clippings',
    'history',
    'profiles'
  ];
  
  for (const schema of schemas) {
    console.log(`\n📋 Schema: ${schema}`);
    console.log('─'.repeat(50));
    
    for (const tableName of tables) {
      try {
        const { data, error } = await supabase
          .from(`${schema}.${tableName}`)
          .select('*')
          .limit(1);
        
        if (!error) {
          console.log(`   ✅ ${tableName} encontrada`);
        }
      } catch (err) {
        // Silently skip errors
      }
    }
  }
  
  console.log('\n✨ Descoberta concluída!\n');
}

discoverTables();
