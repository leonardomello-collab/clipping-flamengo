import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { startScheduler } from "../scheduler";
import { startBigQuerySyncJob } from "../bigquerySync";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  const app = express();
  const server = createServer(app);
  // Trust proxy headers (required for secure cookies behind Manus/nginx proxy)
  app.set('trust proxy', 1);
  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  // OAuth callback under /api/oauth/callback
  registerOAuthRoutes(app);

  // REST API: Send email
  app.post('/api/send-email', async (req, res) => {
    try {
      const { to, subject, html } = req.body;
      if (!to || !subject || !html) {
        return res.status(400).json({ success: false, error: 'Missing required fields: to, subject, html' });
      }

      const nodemailer = await import('nodemailer');
      const transporter = nodemailer.default.createTransport({
        service: 'gmail',
        auth: {
          user: process.env.GMAIL_USER || 'ascomflamengo@gmail.com',
          pass: process.env.GMAIL_APP_PASSWORD || 'rgfeiwutmbaxbsjb',
        },
      });

      const results = [];
      const emails = Array.isArray(to) ? to : [to];

      for (const email of emails) {
        try {
          await transporter.sendMail({
            from: `Comunicação Flamengo <${process.env.GMAIL_USER || 'ascomflamengo@gmail.com'}>`,
            to: email,
            subject,
            html,
          });
          results.push({ email, status: 'success', error: null });
          console.log(`✅ Email enviado para ${email}`);
        } catch (error: any) {
          results.push({ email, status: 'failed', error: error.message });
          console.error(`❌ Erro ao enviar para ${email}:`, error.message);
        }
      }

      const sentCount = results.filter(r => r.status === 'success').length;
      const failedCount = results.filter(r => r.status === 'failed').length;

      res.json({ success: sentCount > 0, sentCount, failedCount, results });
    } catch (error: any) {
      console.error('❌ Erro no envio de email:', error);
      res.status(500).json({ success: false, error: error.message });
    }
  });
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
    // Start the email scheduler cron job
    startScheduler();
    // Start the BigQuery → Supabase sync job (every 15 minutes)
    startBigQuerySyncJob();
  });
}

startServer().catch(console.error);
