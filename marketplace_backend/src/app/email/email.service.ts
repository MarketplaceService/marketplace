import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { PinoLogger } from 'nestjs-pino';

export interface EmailOptions {
  to: string | string[];
  subject: string;
  text?: string;
  html?: string;
  from?: string;
}

type EmailProvider = 'smtp' | 'apps_script';

interface AppsScriptReply {
  ok?: boolean;
  error?: string;
  remaining?: number;
}

// Tên hiển thị khi gửi qua Apps Script; địa chỉ gửi luôn là tài khoản Google sở hữu script
const APPS_SCRIPT_SENDER_NAME = 'Servigo';
// Apps Script khởi động chậm, mỗi lần gửi thường mất 1 đến 3 giây
const APPS_SCRIPT_TIMEOUT_MS = 15_000;

@Injectable()
export class EmailService {
  private transporter: nodemailer.Transporter | null = null;
  private readonly provider: EmailProvider;

  constructor(
    private readonly configService: ConfigService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(EmailService.name);
    this.provider =
      this.configService.get<string>('EMAIL_PROVIDER') === 'apps_script'
        ? 'apps_script'
        : 'smtp';

    if (this.provider === 'smtp') {
      this.createTransporter();
    } else {
      this.logger.info({ msg: 'email.provider', provider: this.provider });
    }
  }

  private createTransporter() {
    this.transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: this.configService.get<string>('SMTP_USER'),
        pass: this.configService.get<string>('SMTP_PASS'),
      },
    });

    void this.verifyConnection();
  }

  private async verifyConnection() {
    if (!this.transporter) return;
    try {
      await this.transporter.verify();
      this.logger.info({ msg: 'email.smtp.connected' });
    } catch (error) {
      this.logger.error({
        msg: 'email.smtp.connectionFailed',
        error: (error as Error).message,
      });
    }
  }

  async sendEmail(options: EmailOptions): Promise<boolean> {
    if (this.provider === 'apps_script') {
      return this.sendViaAppsScript(options);
    }
    return this.sendViaSmtp(options);
  }

  /**
   * Render free chặn cổng SMTP, nên production gửi qua Web App của Google Apps Script bằng HTTPS
   * (mã ở scripts/apps-script/mail-relay.gs). Relay chỉ nhận một người nhận mỗi lần, để không bị
   * dùng gửi hàng loạt, nên mỗi địa chỉ là một request. `options.from` bị bỏ qua: Google luôn gửi
   * từ tài khoản sở hữu script.
   */
  private async sendViaAppsScript(options: EmailOptions): Promise<boolean> {
    const recipients = Array.isArray(options.to) ? options.to : [options.to];
    let allSent = true;
    for (const to of recipients) {
      const sent = await this.postToAppsScript(to, options);
      allSent = allSent && sent;
    }
    return allSent;
  }

  private async postToAppsScript(
    to: string,
    options: EmailOptions,
  ): Promise<boolean> {
    const url = this.configService.get<string>('APPS_SCRIPT_MAIL_URL');
    const secret = this.configService.get<string>('APPS_SCRIPT_MAIL_SECRET');
    if (!url || !secret) {
      this.logger.error({
        msg: 'email.sentFailed',
        provider: 'apps_script',
        subject: options.subject,
        error: 'not_configured',
      });
      return false;
    }

    try {
      // Google trả 302 sang script.googleusercontent.com để lấy kết quả; fetch tự đi theo bằng GET
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          secret,
          to,
          subject: options.subject,
          html: options.html ?? '',
          text: options.text ?? '',
          name: APPS_SCRIPT_SENDER_NAME,
        }),
        redirect: 'follow',
        signal: AbortSignal.timeout(APPS_SCRIPT_TIMEOUT_MS),
      });
      const reply = (await response
        .json()
        .catch(() => null)) as AppsScriptReply | null;

      if (!response.ok || reply?.ok !== true) {
        this.logger.error({
          msg: 'email.sentFailed',
          provider: 'apps_script',
          subject: options.subject,
          status: response.status,
          error: reply?.error ?? 'invalid_response',
        });
        return false;
      }

      this.logger.info({
        msg: 'email.sent',
        provider: 'apps_script',
        subject: options.subject,
        remainingQuota: reply.remaining ?? null,
      });
      return true;
    } catch (error) {
      this.logger.error({
        msg: 'email.sentFailed',
        provider: 'apps_script',
        subject: options.subject,
        error: (error as Error).message,
      });
      return false;
    }
  }

  private async sendViaSmtp(options: EmailOptions): Promise<boolean> {
    if (!this.transporter) return false;
    try {
      const mailOptions = {
        from: options.from || this.configService.get<string>('SMTP_FROM'),
        to: Array.isArray(options.to) ? options.to.join(', ') : options.to,
        subject: options.subject,
        text: options.text,
        html: options.html,
      };
      const info = (await this.transporter.sendMail(
        mailOptions,
      )) as unknown as { messageId: string };
      this.logger.info({
        msg: 'email.sent',
        messageId: info.messageId,
        subject: options.subject,
      });
      return true;
    } catch (error) {
      this.logger.error({
        msg: 'email.sentFailed',
        subject: options.subject,
        error: (error as Error).message,
      });
      return false;
    }
  }

  async sendVerificationEmail(
    to: string,
    name: string,
    url: string,
  ): Promise<boolean> {
    const subject = 'Xác thực email';
    const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #333;">Xác thực email</h2>
        <p>Xin chào ${name},</p>
        <p>Cảm ơn bạn đã đăng ký tài khoản! Vui lòng xác thực email để hoàn tất quá trình đăng ký.</p>
    
        <div style="background-color: #f4f4f4; padding: 20px; margin: 20px 0; border-radius: 5px; text-align: center;">
            <a href="${url}" style="background-color: #28a745; color: white; padding: 12px 24px; text-decoration: none; border-radius: 5px; display: inline-block;">
            Xác thực email
            </a>
        </div>

        <p>Nếu bạn không tạo tài khoản này, vui lòng bỏ qua email này.</p>

        <p>
            Trân trọng,<br>
            Đội ngũ Servigo
        </p>
    </div>
    `;
    return this.sendEmail({ to, subject, html });
  }

  async sendPasswordResetEmail(
    to: string,
    name: string,
    url: string,
  ): Promise<boolean> {
    const subject = 'Đặt lại mật khẩu';
    const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #333;">Đặt lại mật khẩu</h2>
            <p>Xin chào ${name},</p>
            <p>Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản của bạn.</p>
    
            <div style="background-color: #f4f4f4; padding: 20px; margin: 20px 0; border-radius: 5px; text-align: center;">
                <a href="${url}" style="background-color: #007bff; color: white; padding: 12px 24px; text-decoration: none; border-radius: 5px; display: inline-block;">
                Đặt lại mật khẩu
                </a>
            </div>

            <p>Nếu bạn không yêu cầu đặt lại mật khẩu, vui lòng bỏ qua email này.</p>
    
            <p><strong>Lưu ý:</strong> Link này sẽ hết hạn sau 1 giờ.</p>

            <p>
                Trân trọng,<br>
                Đội ngũ Servigo
            </p>
        </div>
    `;
    return this.sendEmail({ to, subject, html });
  }
}
