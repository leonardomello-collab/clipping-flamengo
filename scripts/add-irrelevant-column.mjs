/**
 * Adds is_irrelevant column to the news table in Supabase
 */
import "dotenv/config";

const supabaseUrl = process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceKey) {
  console.error("Missing VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}

// Try using the management API via pg REST
const sql = "ALTER TABLE news ADD COLUMN IF NOT EXISTS is_irrelevant BOOLEAN DEFAULT false;";

// Use Supabase SQL endpoint (available via service role)
const res = await fetch(`${supabaseUrl}/rest/v1/rpc/exec_sql`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "Authorization": `Bearer ${serviceKey}`,
    "apikey": serviceKey,
  },
  body: JSON.stringify({ sql }),
});

const text = await res.text();
console.log("Status:", res.status, text);

if (res.status === 404) {
  // exec_sql not available, try direct query approach
  console.log("exec_sql not available, trying direct insert to test column existence...");
  
  // Test if column already exists by trying to select it
  const testRes = await fetch(`${supabaseUrl}/rest/v1/news?select=is_irrelevant&limit=1`, {
    headers: {
      "Authorization": `Bearer ${serviceKey}`,
      "apikey": serviceKey,
    },
  });
  
  if (testRes.ok) {
    console.log("Column is_irrelevant already exists!");
  } else {
    const testText = await testRes.text();
    console.log("Column test result:", testRes.status, testText);
    console.log("\nYou need to run this SQL in Supabase SQL Editor:");
    console.log(sql);
  }
}
