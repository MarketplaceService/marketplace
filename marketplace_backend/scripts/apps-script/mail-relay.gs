/**
 * Relay gửi email cho backend Servigo.
 *
 * Render free chặn các cổng SMTP (25, 465, 587), nên backend production không gửi được qua Gmail SMTP.
 * Backend gọi Web App này bằng HTTPS; script gửi mail bằng MailApp từ chính tài khoản Google sở hữu
 * script, nên email có chữ ký DKIM của Gmail.
 *
 * Cài đặt (chi tiết ở docs/deploy.md, mục "Email qua Google Apps Script"):
 * 1. script.google.com > New project, dán toàn bộ file này vào Code.gs.
 * 2. Project Settings > Script Properties: thêm MAIL_SECRET là chuỗi ngẫu nhiên tối thiểu 32 ký tự.
 *    Giá trị này phải trùng APPS_SCRIPT_MAIL_SECRET trên Render.
 * 3. Deploy > New deployment > Web app: Execute as "Me", Who has access "Anyone".
 *    Cấp quyền gửi email khi Google hỏi, rồi copy URL kết thúc bằng /exec vào APPS_SCRIPT_MAIL_URL.
 * 4. Sửa code sau này thì Deploy > Manage deployments > Edit > Version: New version, để giữ nguyên URL.
 *
 * Giới hạn: tài khoản Gmail cá nhân gửi được khoảng 100 người nhận mỗi ngày.
 */

const MAX_SUBJECT_LENGTH = 200;
const MAX_BODY_LENGTH = 100000;
const MAX_NAME_LENGTH = 60;
// Mỗi lần chỉ nhận một địa chỉ, để relay không bị dùng gửi hàng loạt
const SINGLE_EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

function doPost(e) {
  try {
    const expected = PropertiesService.getScriptProperties().getProperty('MAIL_SECRET');
    if (!expected || expected.length < 32) {
      return reply({ ok: false, error: 'not_configured' });
    }

    const raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const payload = JSON.parse(raw);
    if (!safeEqual(String(payload.secret || ''), expected)) {
      return reply({ ok: false, error: 'unauthorized' });
    }

    const to = String(payload.to || '').trim();
    const subject = String(payload.subject || '').trim();
    const html = payload.html ? String(payload.html) : '';
    const text = payload.text ? String(payload.text) : '';
    const name = String(payload.name || 'Servigo').slice(0, MAX_NAME_LENGTH);

    if (!SINGLE_EMAIL.test(to)) return reply({ ok: false, error: 'invalid_recipient' });
    if (!subject || subject.length > MAX_SUBJECT_LENGTH) {
      return reply({ ok: false, error: 'invalid_subject' });
    }
    if (!html && !text) return reply({ ok: false, error: 'empty_body' });
    if (html.length + text.length > MAX_BODY_LENGTH) {
      return reply({ ok: false, error: 'body_too_large' });
    }
    if (MailApp.getRemainingDailyQuota() < 1) {
      return reply({ ok: false, error: 'quota_exceeded' });
    }

    const message = { to: to, subject: subject, name: name, body: text || stripTags(html) };
    if (html) message.htmlBody = html;
    MailApp.sendEmail(message);

    return reply({ ok: true, remaining: MailApp.getRemainingDailyQuota() });
  } catch (error) {
    const detail = error && error.message ? error.message : String(error);
    return reply({ ok: false, error: 'exception', message: detail.slice(0, 200) });
  }
}

// So sánh không dừng sớm, để thời gian phản hồi không lộ secret đúng được bao nhiêu ký tự
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function stripTags(html) {
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function reply(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(
    ContentService.MimeType.JSON,
  );
}
