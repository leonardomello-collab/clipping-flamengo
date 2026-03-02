import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://htkgbenpnguokdparzxh.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh0a2diZW5wbmd1b2tkcGFyenhoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzIyMTc3MjYsImV4cCI6MjA4Nzc5MzcyNn0.kf57WZD2rUmZlUT1EQGaYaYuCkDNxiZmuXRqEc7AC7c';

const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function checkConnection() {
  console.log('🔍 Verificação Detalhada de Conexão com Supabase\n');
  console.log('URL:', supabaseUrl);
  console.log('Chave (primeiros 50 chars):', supabaseAnonKey.substring(0, 50) + '...\n');
  
  try {
    // Test basic connection
    console.log('1️⃣ Testando conexão básica...');
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    
    if (sessionError) {
      console.log('   ⚠️ Erro ao obter sessão:', sessionError.message);
    } else {
      console.log('   ✅ Conexão básica OK');
      console.log('   Sessão:', session ? 'Autenticado' : 'Não autenticado');
    }
    
    // Try to access each table
    console.log('\n2️⃣ Testando acesso às tabelas...\n');
    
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
    
    for (const tableName of tables) {
      try {
        const { data, error, status } = await supabase
          .from(tableName)
          .select('*')
          .limit(1);
        
        if (error) {
          console.log(`   ❌ ${tableName}: ${error.message} (Status: ${status})`);
        } else {
          console.log(`   ✅ ${tableName}: Acessível (${data ? data.length : 0} registros)`);
        }
      } catch (err) {
        console.log(`   ❌ ${tableName}: Erro ao acessar - ${err.message}`);
      }
    }
    
    // Check RLS policies
    console.log('\n3️⃣ Verificando Políticas de RLS...');
    console.log('   💡 Dica: Se as tabelas existem mas não são acessíveis,');
    console.log('   verifique se RLS está habilitado e se há políticas permitindo acesso anônimo.\n');
    
    // Try to authenticate with a test user
    console.log('4️⃣ Testando autenticação...');
    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email: 'test@example.com',
      password: 'test123'
    });
    
    if (authError) {
      console.log('   ⚠️ Erro ao fazer login:', authError.message);
    } else {
      console.log('   ✅ Autenticação funcionando');
    }
    
    console.log('\n✨ Verificação concluída!\n');
    
  } catch (error) {
    console.error('❌ Erro geral:', error);
  }
}

checkConnection();
