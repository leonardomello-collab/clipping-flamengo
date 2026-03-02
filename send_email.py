#!/usr/bin/env python3
"""
Script para enviar emails de clipping usando Gmail
"""

import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from datetime import datetime

# Configurações Gmail
GMAIL_ADDRESS = "ascomflamengo@gmail.com"
GMAIL_APP_PASSWORD = "rgfeiwutmbaxbsjb"
SMTP_SERVER = "smtp.gmail.com"
SMTP_PORT = 587
SENDER_NAME = "Comunicação Flamengo"
DEFAULT_CONTENT = "Clipping de Notícias"

def send_clipping_email(recipient_email, recipient_name, articles, template_subject, template_content):
    """
    Envia um email de clipping para um destinatário
    
    Args:
        recipient_email: Email do destinatário
        recipient_name: Nome do destinatário
        articles: Lista de artigos (dicts com title, description, url, source, published_at)
        template_subject: Assunto do email (template)
        template_content: Conteúdo do email (template)
    """
    
    try:
        # Criar conexão SMTP
        print(f"📧 Conectando ao Gmail...")
        server = smtplib.SMTP(SMTP_SERVER, SMTP_PORT)
        server.starttls()
        server.login(GMAIL_ADDRESS, GMAIL_APP_PASSWORD)
        
        # Preparar conteúdo do email
        articles_html = ""
        for i, article in enumerate(articles, 1):
            articles_html += f"""
            <div style="margin-bottom: 30px; border-bottom: 1px solid #ddd; padding-bottom: 20px;">
                <h3 style="color: #0066cc; margin: 0 0 10px 0;">
                    <a href="{article.get('url', '#')}" style="text-decoration: none; color: #0066cc;">
                        {article.get('title', 'Sem título')}
                    </a>
                </h3>
                <p style="color: #666; margin: 5px 0; font-size: 12px;">
                    <strong>Fonte:</strong> {article.get('source', 'Desconhecida')} | 
                    <strong>Data:</strong> {article.get('published_at', 'N/A')}
                </p>
                <p style="color: #333; margin: 10px 0; line-height: 1.6;">
                    {article.get('description', 'Sem descrição')}
                </p>
                <a href="{article.get('url', '#')}" style="color: #0066cc; text-decoration: none; font-weight: bold;">
                    Ler mais →
                </a>
            </div>
            """
        
        # Preparar email
        msg = MIMEMultipart('alternative')
        msg['Subject'] = template_subject or "Clipping de Notícias do Flamengo"
        msg['From'] = f"{SENDER_NAME} <{GMAIL_ADDRESS}>"
        msg['To'] = recipient_email
        
        # Conteúdo HTML do email
        html_content = f"""
        <html>
            <head>
                <meta charset="utf-8">
                <style>
                    body {{ font-family: Arial, sans-serif; color: #333; }}
                    .container {{ max-width: 600px; margin: 0 auto; padding: 20px; }}
                    .header {{ background-color: #0066cc; color: white; padding: 20px; text-align: center; border-radius: 5px; margin-bottom: 30px; }}
                    .header h1 {{ margin: 0; font-size: 24px; }}
                    .content {{ color: #333; }}
                    .footer {{ color: #999; font-size: 12px; margin-top: 40px; padding-top: 20px; border-top: 1px solid #ddd; text-align: center; }}
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="header">
                        <h1>📰 Clipping de Notícias</h1>
                        <p>Flamengo - {datetime.now().strftime('%d/%m/%Y')}</p>
                    </div>
                    
                    <div class="content">
                        <p>Olá <strong>{recipient_name}</strong>,</p>
                        
                        <p>{template_content or 'Aqui estão as notícias selecionadas para você:'}</p>
                        
                        <div style="background-color: #f5f5f5; padding: 20px; border-radius: 5px; margin: 20px 0;">
                            {articles_html}
                        </div>
                        
                        <p>Atenciosamente,<br><strong>Clipping Flamengo</strong></p>
                    </div>
                    
                    <div class="footer">
                        <p>Este é um email automático. Não responda diretamente.</p>
                    </div>
                </div>
            </body>
        </html>
        """
        
        # Anexar conteúdo HTML
        msg.attach(MIMEText(html_content, 'html'))
        
        # Enviar email
        print(f"📤 Enviando email para {recipient_email}...")
        server.send_message(msg)
        server.quit()
        
        print(f"✅ Email enviado com sucesso para {recipient_email}!")
        return True
        
    except Exception as e:
        print(f"❌ Erro ao enviar email: {e}")
        return False

def main():
    """Teste do envio de email"""
    print("=" * 60)
    print("📧 Testador de Envio de Emails - Clipping Flamengo")
    print("=" * 60)
    
    # Dados de teste
    test_articles = [
        {
            "title": "Flamengo vence clássico com gol no final",
            "description": "O Flamengo conseguiu uma vitória importante contra o rival em partida emocionante.",
            "url": "https://example.com/noticia1",
            "source": "ESPN",
            "published_at": "2026-03-02 15:30"
        },
        {
            "title": "Novo reforço chega ao Ninho do Urubu",
            "description": "O clube anuncia a chegada de novo jogador para reforçar o elenco.",
            "url": "https://example.com/noticia2",
            "source": "Globo Esporte",
            "published_at": "2026-03-02 14:00"
        }
    ]
    
    # Enviar email de teste
    success = send_clipping_email(
        recipient_email="leonardo.mello@flamengo.com.br",
        recipient_name="Leonardo Mello",
        articles=test_articles,
        template_subject="Clipping de Notícias - Flamengo",
        template_content=DEFAULT_CONTENT
    )
    
    if success:
        print("\n✨ Teste concluído com sucesso!")
    else:
        print("\n❌ Erro no teste. Verifique as configurações.")

if __name__ == "__main__":
    main()
