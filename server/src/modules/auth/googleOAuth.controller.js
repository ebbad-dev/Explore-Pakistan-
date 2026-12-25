import crypto from 'node:crypto';
import argon2 from 'argon2';
import { OAuth2Client } from 'google-auth-library';
import { User } from '../users/user.model.js';
import { env } from '../../config/env.js';
import { asyncHandler } from '../../middleware/errorHandler.js';
import { ok } from '../../utils/apiResponse.js';

const random = () => crypto.randomBytes(32).toString('base64url');
const persist = (session) => new Promise((resolve, reject) => session.save(err => err ? reject(err) : resolve()));
const regenerate = (req) => new Promise((resolve, reject) => req.session.regenerate(err => err ? reject(err) : resolve()));
const equal = (a,b) => typeof a === 'string' && typeof b === 'string' && Buffer.byteLength(a) === Buffer.byteLength(b) && crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));
const ttl = 10 * 60 * 1000;
const config = () => {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  const redirectUri = new URL('/api/v1/auth/google/callback', env.isProduction ? env.appPublicUrl : env.apiPublicUrl).toString();
  return { clientId, clientSecret, redirectUri };
};
const client = (c) => new OAuth2Client(c.clientId,c.clientSecret,c.redirectUri);
const redirect = (res, status) => res.redirect(303, new URL(status ? '/account?oauth='+status : '/account',env.appPublicUrl).toString());
const deny = () => { throw new Error('Google identity cannot be linked automatically.'); };

// Google is authoritative for Gmail and managed Workspace addresses. For other
// emails a separate ownership proof is required; do not offer automatic linking.
export function normalizeGoogleIdentity(payload, nonce) {
  if (!payload || !equal(payload.nonce,nonce) || payload.email_verified !== true ||
      typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 255 ||
      typeof payload.email !== 'string') deny();
  const email = payload.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) deny();
  if (!email.endsWith('@gmail.com') && !(typeof payload.hd === 'string' && payload.hd.toLowerCase() === email.split('@')[1])) deny();
  const name = typeof payload.name === 'string' ? payload.name.trim().slice(0,100) : '';
  return { sub: payload.sub, email, name: name.length >= 2 ? name : 'Google traveler' };
}

export async function resolveGoogleUser(identity) {
  let user = await User.findOne({googleSubject:identity.sub}).select('+googleSubject');
  if (user) {
    if (user.role !== 'traveler' || user.accountStatus !== 'active' || !user.emailVerified || user.email !== identity.email) deny();
    return user;
  }
  user = await User.findOne({email:identity.email}).select('+googleSubject');
  if (user) {
    // Never let a verified Google identity take over an unverified password
    // account, a privileged account, or an account linked to another subject.
    if (user.role !== 'traveler' || user.accountStatus !== 'active' || !user.emailVerified || user.googleSubject) deny();
    const linked = await User.findOneAndUpdate({_id:user._id, role:'traveler',accountStatus:'active',emailVerified:true,googleSubject:{$exists:false}},{$set:{googleSubject:identity.sub}},{returnDocument:'after'});
    if (!linked) deny();
    return linked;
  }
  // A random unknown password preserves the existing password schema and
  // allows the normal verified email password-reset flow if desired later.
  return User.create({name:identity.name,email:identity.email,emailVerified:true,googleSubject:identity.sub,passwordHash:await argon2.hash(random(),{type:argon2.argon2id})});
}

export const googleStatus = (_req,res) => { res.set('Cache-Control','no-store'); ok(res,{enabled:Boolean(config())}); };
export const startGoogle = asyncHandler(async (req,res) => {
  res.set('Cache-Control','no-store');
  const c = config();
  if (!c) return redirect(res,'unavailable');
  const state=random(), nonce=random(), verifier=random();
  req.session.googleOAuth={state,nonce,verifier,expires:Date.now()+ttl};
  await persist(req.session);
  const url=client(c).generateAuthUrl({access_type:'online',scope:['openid','email','profile'],response_type:'code',state,nonce,code_challenge:crypto.createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',prompt:'select_account'});
  res.redirect(302,url);
});

export const finishGoogle = asyncHandler(async (req,res) => {
  res.set('Cache-Control','no-store');
  const c=config(), pending=req.session.googleOAuth;
  if (!c) return redirect(res,'unavailable');
  if (!pending || pending.expires < Date.now() || !equal(req.query.state,pending.state)) return redirect(res,'failed');
  delete req.session.googleOAuth;
  await persist(req.session);
  if (req.query.error || typeof req.query.code !== 'string' || !req.query.code) return redirect(res,'cancelled');
  try {
    const oauth=client(c);
    const {tokens}=await oauth.getToken({code:req.query.code,codeVerifier:pending.verifier,redirect_uri:c.redirectUri});
    if (!tokens.id_token) deny();
    const ticket=await oauth.verifyIdToken({idToken:tokens.id_token,audience:c.clientId});
    const identity=normalizeGoogleIdentity(ticket.getPayload(),pending.nonce);
    const user=await resolveGoogleUser(identity);
    await regenerate(req);
    req.session.userId=user._id.toString();
    req.session.issuedAt=Date.now();
    await persist(req.session);
    return redirect(res);
  } catch (err) {
    // Never log authorization codes, tokens, email, or provider error objects.
    console.warn('[auth] Google sign-in failed', {category:err?.name || 'Error'});
    return redirect(res,'failed');
  }
});