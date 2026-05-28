const functions = require('firebase-functions');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { defineSecret } = require('firebase-functions/params');
const nodemailer = require('nodemailer');
const express = require('express');
const cors = require('cors');

const nodesRouter = require('./routes/nodes');
const searchRouter = require('./routes/search');
const visualizationsRouter = require('./routes/visualizations');
const conversationsRouter = require('./routes/conversations');
const essaysRouter = require('./routes/essays');
const pictorialsRouter = require('./routes/pictorials');
const jigsawsRouter = require('./routes/jigsaws');
const lineagesRouter = require('./routes/lineages');
const { getOrCreateDailyViz } = require('./services/dailyViz');

const app = express();
app.use(cors({ origin: true }));
app.use(express.json({ limit: '50mb' }));

app.use('/api/nodes', nodesRouter);
app.use('/api/search', searchRouter);
app.use('/api/visualizations', visualizationsRouter);
app.use('/api/conversations', conversationsRouter);
app.use('/api/essays', essaysRouter);
app.use('/api/pictorials', pictorialsRouter);
app.use('/api/jigsaws', jigsawsRouter);
app.use('/api/lineages', lineagesRouter);

app.get('/api/health', (_, res) => res.json({ ok: true }));

exports.api = functions
  .runWith({ timeoutSeconds: 300, memory: '512MB' })
  .https.onRequest(app);

// ─── Daily visualization email ──────────────────────────────────────────
const emailUser = defineSecret('EMAIL_USER');
const emailPass = defineSecret('EMAIL_PASS');

const CHAPEL_URL = 'https://chapel-59b48.web.app';
const RECIPIENT = 'rhea@rosebazaar.in';

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function buildEmailHtml({ date, word, spec }) {
  const title = escapeHtml(spec.title || word);
  const subtitle = spec.subtitle ? escapeHtml(spec.subtitle) : '';
  const seed = escapeHtml(word || '');
  const nodeList = (spec.nodes || []).slice(0, 8).map(n => {
    const author = n.author ? ` <span style="color:#888;">· ${escapeHtml(n.author)}</span>` : '';
    const year = n.year ? ` <span style="color:#888;">(${escapeHtml(n.year)})</span>` : '';
    return `<li style="margin:6px 0;"><strong>${escapeHtml(n.title)}</strong>${author}${year}</li>`;
  }).join('');
  const more = (spec.nodes || []).length > 8
    ? `<p style="color:#888;margin:8px 0 0;">+ ${spec.nodes.length - 8} more</p>`
    : '';

  return `<!DOCTYPE html>
<html><body style="margin:0;padding:24px;background:#f7f5f0;font-family:Georgia,serif;color:#222;">
  <div style="max-width:560px;margin:0 auto;background:#fff;padding:32px;border:1px solid #e5e2d9;">
    <p style="margin:0 0 8px;color:#888;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;">Chapel · ${escapeHtml(date)}</p>
    <h1 style="margin:0 0 8px;font-size:28px;line-height:1.2;font-weight:normal;">${title}</h1>
    ${subtitle ? `<p style="margin:0 0 16px;color:#555;font-style:italic;">${subtitle}</p>` : ''}
    ${seed ? `<p style="margin:0 0 24px;color:#999;font-size:13px;">seed word: ${seed}</p>` : ''}
    <ul style="padding-left:20px;margin:0 0 24px;">${nodeList}</ul>
    ${more}
    <div style="margin-top:32px;">
      <a href="${CHAPEL_URL}" style="display:inline-block;padding:12px 20px;background:#222;color:#fff;text-decoration:none;font-size:14px;letter-spacing:0.04em;">See today's visualization →</a>
    </div>
  </div>
</body></html>`;
}

exports.dailyVizEmail = onSchedule(
  {
    schedule: '0 9 * * *',
    timeZone: 'Asia/Kolkata',
    region: 'us-central1',
    timeoutSeconds: 540,
    memory: '1GiB',
    secrets: [emailUser, emailPass],
  },
  async () => {
    const result = await getOrCreateDailyViz();
    const spec = result && result.spec;
    const nodeCount = spec && spec.nodes ? spec.nodes.length : 0;

    if (!spec || nodeCount < 3) {
      console.log(`dailyVizEmail: skipping — viz blank or too small (nodes=${nodeCount}, date=${result && result.date})`);
      return;
    }

    const html = buildEmailHtml(result);
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: emailUser.value(), pass: emailPass.value() },
    });
    await transporter.sendMail({
      from: `Chapel <${emailUser.value()}>`,
      to: RECIPIENT,
      subject: `Chapel · ${spec.title || result.word}`,
      html,
    });
    console.log(`dailyVizEmail: sent for ${result.date} (word=${result.word}, nodes=${nodeCount})`);
  }
);
