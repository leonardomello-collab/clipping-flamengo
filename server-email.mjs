#!/usr/bin/env node
/**
 * Servidor Express para enviar emails
 * Executa em paralelo com o Vite dev server
 * Porta: 3001
 */

import express from 'express';
import { spawn } from 'child_process';
import nodemailer from 'nodemailer';
import cors from 'cors';

const app = express();
const PORT = 3001;

// Middleware
app.use(cors());
app.use(express.json());

// Configurar transporter do Nodemailer
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: 'ascomflamengo@gmail.com',
    pass: 'rgfeiwutmbaxbsjb',
  },
});

/**
 * POST /api/send-email
 * Envia email de clipping
 */
app.post('/api/send-email', async (req, res) => {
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
      } catch (error) {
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
  } catch (error) {
    console.error('Erro no servidor:', error);
    res.status(500).json({
      error: error.message,
    });
  }
});

/**
 * GET /api/health
 * Verifica se o servidor está funcionando
 */
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Iniciar servidor
app.listen(PORT, () => {
  console.log(`
╔════════════════════════════════════════════════════════════╗
║  📧 Servidor de Emails - Clipping Flamengo                ║
║  Porta: ${PORT}                                            ║
║  Status: ✅ Rodando                                         ║
╚════════════════════════════════════════════════════════════╝
  `);
});
