import { z } from 'zod';

// Deliberately only length + character-class checks, not a full entropy
// estimator — matches what the registration UI can realistically explain to
// a user, while still being stronger than the old frontend-only ">= 8 chars"
// check it replaces (see docs/AUTHENTICATION.md).
const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(200, 'Password is too long.')
  .refine((v) => /[a-zA-Z]/.test(v), { message: 'Password must contain at least one letter.' })
  .refine((v) => /[0-9]/.test(v), { message: 'Password must contain at least one number.' });

// No `role`/`accountStatus` field accepted here, by construction — the
// controller only ever reads name/email/password off this parsed object.
export const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter your name (at least 2 characters).').max(100),
    email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(200),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.'),
});

export const verifyEmailSchema = z.object({
  token: z.string().min(1, 'Verification token is required.'),
});

export const resendVerificationSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
});

export const resetPasswordSchema = z
  .object({
    token: z.string().min(1, 'Reset token is required.'),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password.'),
    newPassword: passwordSchema,
    confirmNewPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    message: 'Passwords do not match.',
    path: ['confirmNewPassword'],
  });
