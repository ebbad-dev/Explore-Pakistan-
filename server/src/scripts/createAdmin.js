// Local-only admin bootstrap CLI. There is no public endpoint that can
// create an admin account — this script is the only way, and it must be
// run on a machine with direct access to MONGODB_URI (a local dev box or
// an operator's machine with production DB access), never exposed over
// HTTP.
//
// Run: node src/scripts/createAdmin.js   (from server/, with MONGODB_URI set)

import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import mongoose from 'mongoose';
import argon2 from 'argon2';
import { env } from '../config/env.js';
import { User } from '../modules/users/user.model.js';

function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => rl.question(question, (answer) => { rl.close(); resolve(answer); }));
}

// Reads a line from stdin without echoing it, so the password never
// appears in the terminal's scrollback or a screen recording.
function askHidden(question) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    process.stdout.write(question);

    let input = '';
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    const onData = (char) => {
      if (char === '\u0003') { // Ctrl+C
        stdin.setRawMode(false);
        process.stdout.write('\n');
        process.exit(1);
      }
      if (char === '\r' || char === '\n') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        process.stdout.write('\n');
        resolve(input);
        return;
      }
      if (char === '\u007f' || char === '\b') { // backspace
        input = input.slice(0, -1);
        return;
      }
      input += char;
    };

    stdin.on('data', onData);
  });
}

// Exported for unit testing (see tests/createAdmin.test.js) — the same
// checks the interactive CLI flow applies before touching the database.
export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function isValidPassword(password) {
  return password.length >= 8 && /[a-zA-Z]/.test(password) && /[0-9]/.test(password);
}

// The actual account-creation logic, factored out of main() so it can be
// exercised against a real (test) database without going through the
// interactive stdin prompts. Mirrors main()'s duplicate-email handling.
export async function createAdminUser({ name, email, password }) {
  const normalizedEmail = email.trim().toLowerCase();
  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    throw new Error(`An account with email "${normalizedEmail}" already exists.`);
  }

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  return User.create({
    name,
    email: normalizedEmail,
    passwordHash,
    role: 'admin',
    emailVerified: true,
  });
}

async function main() {
  if (!env.mongoUri) {
    console.error('[createAdmin] MONGODB_URI is not set. Aborting — refusing to run without a target database.');
    process.exit(1);
  }

  console.log('[createAdmin] Create an administrator account.');
  console.log('[createAdmin] Target database:', env.mongoUri);

  const name = (await ask('Name: ')).trim();
  if (name.length < 2) {
    console.error('[createAdmin] Name must be at least 2 characters.');
    process.exit(1);
  }

  const emailInput = (await ask('Email: ')).trim();
  const email = emailInput.toLowerCase();
  if (!isValidEmail(email)) {
    console.error('[createAdmin] That does not look like a valid email address.');
    process.exit(1);
  }

  const password = await askHidden('Password (min 8 chars, letters + numbers): ');
  if (!isValidPassword(password)) {
    console.error('[createAdmin] Password must be at least 8 characters and include a letter and a number.');
    process.exit(1);
  }
  const confirmPassword = await askHidden('Confirm password: ');
  if (password !== confirmPassword) {
    console.error('[createAdmin] Passwords do not match.');
    process.exit(1);
  }

  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 5000 });
  console.log('[createAdmin] connected to database');

  try {
    const admin = await createAdminUser({ name, email, password });
    console.log(`[createAdmin] Admin account created: ${admin.email} (id ${admin._id}).`);
  } catch (err) {
    // Covers both the explicit pre-check in createAdminUser() and a
    // duplicate-key race from a concurrent run against the same database.
    if (err.code === 11000 || /already exists/.test(err.message)) {
      console.error(`[createAdmin] An account with email "${email}" already exists. Aborting.`);
      process.exitCode = 1;
      return;
    }
    throw err;
  } finally {
    await mongoose.connection.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((err) => {
    console.error('[createAdmin] failed:', err);
    process.exit(1);
  });
}
