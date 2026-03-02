import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://htkgbenpnguokdparzxh.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh0a2diZW5wbmd1b2tkcGFyenhoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzIyMTc3MjYsImV4cCI6MjA4Nzc5MzcyNn0.kf57WZD2rUmZlUT1EQGaYaYuCkDNxiZmuXRqEc7AC7c';

const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function checkConnection() {
  console.log('🔍 Verificando conexão com Supabase...\n');
  
  try {
    // Test connection by getting user
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    
    if (userError) {
      console.log('❌ Erro ao verificar usuário:', userError.message);
    } else {
      console.log('✅ Conexão com Supabase estabelecida!');
      console.log('📊 Usuário atual:', user ? user.email : 'Nenhum usuário autenticado');
    }
    
    // List tables
    console.log('\n🗂️ Verificando tabelas disponíveis...\n');
    
    const { data: tables, error: tablesError } = await supabase
      .from('information_schema.tables')
      .select('table_name')
      .eq('table_schema', 'public');
    
    if (tablesError) {
      console.log('⚠️ Não foi possível listar tabelas via query:', tablesError.message);
      console.log('\n💡 Tentando listar tabelas de forma alternativa...\n');
      
      // Try to list common tables
      const commonTables = [
        'users',
        'news',
        'templates',
        'email_groups',
        'schedules',
        'clippings',
        'history',
        'profiles'
      ];
      
      for (const tableName of commonTables) {
        const { data, error } = await supabase
          .from(tableName)
          .select('*')
          .limit(1);
        
        if (!error) {
          console.log(`✅ Tabela encontrada: "${tableName}"`);
        }
      }
    } else {
      console.log('✅ Tabelas encontradas:');
      if (tables && tables.length > 0) {
        tables.forEach(table => {
          console.log(`   📋 ${table.table_name}`);
        });
      } else {
        console.log('   (Nenhuma tabela pública encontrada)');
      }
    }
    
    console.log('\n✨ Verificação concluída!');
    
  } catch (error) {
    console.error('❌ Erro durante verificação:', error);
  }
}

checkConnection();
