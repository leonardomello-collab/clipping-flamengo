import express from "express";
import { createServer } from "http";
import path from "path";
import { fileURLToPath } from "url";
import nodemailer from "nodemailer";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configurar transporter do Nodemailer
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: 'ascomflamengo@gmail.com',
    pass: 'rgfeiwutmbaxbsjb',
  },
});

async function startServer() {
  const app = express();
  const server = createServer(app);

  // Middleware
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // API Routes
  app.post("/api/send-email", async (req, res) => {
    try {
      const { to, subject, html } = req.body;

      if (!to || !subject || !html) {
        return res.status(400).json({
          error: 'Faltam parâmetros: to, subject, html',
        });
      }

      // Converter para array se for string
      const recipients = Array.isArray(to) ? to : [to];

      console.log(`📧 Enviando email para ${recipients.length} destinatário(s)...`);

      const results = [];

      for (const email of recipients) {
        try {
          await transporter.sendMail({
            from: 'Comunicação Flamengo <ascomflamengo@gmail.com>',
            to: email,
            subject,
            html,
          });

          results.push({
            email,
            status: 'success',
          });

          console.log(`✅ Email enviado para ${email}`);
        } catch (error: any) {
          results.push({
            email,
            status: 'failed',
            error: error.message,
          });

          console.error(`❌ Erro ao enviar para ${email}:`, error.message);
        }
      }

      const sentCount = results.filter((r) => r.status === 'success').length;
      const failedCount = results.filter((r) => r.status === 'failed').length;

      res.json({
        success: sentCount > 0,
        sentCount,
        failedCount,
        results,
      });
    } catch (error: any) {
      console.error('Erro no servidor:', error);
      res.status(500).json({
        error: error.message,
      });
    }
  });

  // Health check
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // Serve static files from dist/public in production
  const staticPath =
    process.env.NODE_ENV === "production"
      ? path.resolve(__dirname, "public")
      : path.resolve(__dirname, "..", "dist", "public");

  app.use(express.static(staticPath));

  // Handle client-side routing - serve index.html for all routes
  app.get("*", (_req, res) => {
    res.sendFile(path.join(staticPath, "index.html"));
  });

  const port = process.env.PORT || 3000;

  server.listen(port, () => {
    console.log(`
╔════════════════════════════════════════════════════════════╗
║  🚀 Servidor Clipping Flamengo                             ║
║  Porta: ${port}                                            ║
║  Status: ✅ Rodando                                         ║
║  API: http://localhost:${port}/api/send-email              ║
╚════════════════════════════════════════════════════════════╝
    `);
  });
}

startServer().catch(console.error);
