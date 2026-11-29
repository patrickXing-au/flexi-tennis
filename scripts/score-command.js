// Applies one admin command to docs/data.json.
//   GitHub Action: PAYLOAD='{"text":"/tour East beat Eric W 2-0","senderName":"Pat"}' node scripts/score-command.js
//   By hand:       node scripts/score-command.js "/tour East beat Eric W 2-0"
// In the Action (RUNNER_TEMP set) it also writes changed / reply.txt / commit-msg.txt for the next steps.
import fs from 'node:fs';
import path from 'node:path';
import { applyCommand, checkData, formatData, UserError } from '../docs/league.js';

const FILE = new URL('../docs/data.json', import.meta.url);
const payload = process.env.PAYLOAD ? JSON.parse(process.env.PAYLOAD) : { text: process.argv.slice(2).join(' '), senderName: 'cli' };
const text = String(payload.text ?? '').slice(0, 500);
const sender = String(payload.senderName ?? 'admin').replace(/[\r\n]+/g, ' ').trim().slice(0, 40) || 'admin';
const tmp = process.env.RUNNER_TEMP;

function emit(changed, reply, message = '') {
  if (tmp) {
    fs.writeFileSync(path.join(tmp, 'changed'), String(changed));
    fs.writeFileSync(path.join(tmp, 'reply.txt'), reply);
    fs.writeFileSync(path.join(tmp, 'commit-msg.txt'), `${message}\n\nVia Telegram bot.\n`);
  }
  console.log(reply);
}

try {
  const data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const r = applyCommand(data, text, { sender });
  if (r.changed) {
    const problems = checkData(r.data);
    if (problems.length) throw new UserError(`Not saved — it would break data.json: ${problems[0]}`);
    fs.writeFileSync(FILE, formatData(r.data));
  }
  emit(r.changed, r.reply, r.summary);
} catch (e) {
  if (e instanceof UserError) {
    emit(false, `⚠️ ${e.message}`);
  } else {
    console.error(e);
    emit(false, '⚠️ Something went wrong saving that. Please try again.');
    process.exitCode = 1;
  }
}
